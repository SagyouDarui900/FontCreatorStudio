import { PathContour, Point } from '../../types';
import { contoursToSvgPath, getContourSvgPath } from './svg';
import { getContoursBoundingBox } from './boundsBbox';
import {
  doPolygonsCross,
  getContourSignedArea,
  isPointInPolygon,
  reverseContour,
  sampleContourPoints,
} from './boundsSampling';

function findInteriorPointOfPolygon(
  poly: Point[],
  bbox: { minX: number; maxX: number; minY: number; maxY: number; centerX: number; centerY: number }
): Point | null {
  const centerPt = { x: bbox.centerX, y: bbox.centerY };
  if (isPointInPolygon(centerPt, poly)) return centerPt;

  const h = bbox.maxY - bbox.minY;
  const w = bbox.maxX - bbox.minX;
  const fractions = [0.5, 0.25, 0.75, 0.375, 0.625, 0.125, 0.875];

  if (h > 0) {
    for (const frac of fractions) {
      const scanY = bbox.minY + h * frac;
      const xs: number[] = [];
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const yi = poly[i].y;
        const yj = poly[j].y;
        if ((yi > scanY) !== (yj > scanY)) {
          xs.push(((poly[j].x - poly[i].x) * (scanY - yi)) / (yj - yi) + poly[i].x);
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        if (xs[k + 1] - xs[k] > 1e-3) {
          const cand = { x: (xs[k] + xs[k + 1]) * 0.5, y: scanY };
          if (isPointInPolygon(cand, poly)) return cand;
        }
      }
    }
  }

  if (w > 0) {
    for (const frac of fractions) {
      const scanX = bbox.minX + w * frac;
      const ys: number[] = [];
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i].x;
        const xj = poly[j].x;
        if ((xi > scanX) !== (xj > scanX)) {
          ys.push(((poly[j].y - poly[i].y) * (scanX - xi)) / (xj - xi) + poly[i].y);
        }
      }
      ys.sort((a, b) => a - b);
      for (let k = 0; k + 1 < ys.length; k += 2) {
        if (ys[k + 1] - ys[k] > 1e-3) {
          const cand = { x: scanX, y: (ys[k] + ys[k + 1]) * 0.5 };
          if (isPointInPolygon(cand, poly)) return cand;
        }
      }
    }
  }

  return null;
}

function isPointOnPolygonBoundary(pt: Point, poly: Point[], tolerance: number = 0.5): boolean {
  const tolSq = tolerance * tolerance;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const p1 = poly[j];
    const p2 = poly[i];
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-9) {
      if ((pt.x - p1.x) * (pt.x - p1.x) + (pt.y - p1.y) * (pt.y - p1.y) <= tolSq) return true;
      continue;
    }
    const t = Math.max(0, Math.min(1, ((pt.x - p1.x) * dx + (pt.y - p1.y) * dy) / lenSq));
    const projX = p1.x + t * dx;
    const projY = p1.y + t * dy;
    if ((pt.x - projX) * (pt.x - projX) + (pt.y - projY) * (pt.y - projY) <= tolSq) {
      return true;
    }
  }
  return false;
}

export function isPrecomputedContourContained(
  innerBbox: ReturnType<typeof getContoursBoundingBox>,
  innerArea: number,
  innerPoly: Point[],
  outerBbox: ReturnType<typeof getContoursBoundingBox>,
  outerArea: number,
  outerPoly: Point[]
): boolean {
  if (
    innerBbox.minX < outerBbox.minX - 2 ||
    innerBbox.maxX > outerBbox.maxX + 2 ||
    innerBbox.minY < outerBbox.minY - 2 ||
    innerBbox.maxY > outerBbox.maxY + 2
  ) {
    return false;
  }
  if (innerArea >= outerArea) return false;
  if (innerPoly.length === 0 || outerPoly.length < 3) return false;

  const interiorPt = findInteriorPointOfPolygon(innerPoly, innerBbox);
  if (interiorPt && !isPointInPolygon(interiorPt, outerPoly)) return false;

  const requiredInside = Math.ceil(innerPoly.length * 0.92);
  let insideCount = 0;
  for (let i = 0; i < innerPoly.length; i++) {
    const pt = innerPoly[i];
    if (isPointInPolygon(pt, outerPoly) || isPointOnPolygonBoundary(pt, outerPoly)) {
      insideCount++;
    } else if (innerPoly.length - (i + 1) + insideCount < requiredInside) {
      return false;
    }
  }
  return insideCount >= requiredInside;
}

/**
 * Per-contour precomputation shared by hole grouping, winding
 * normalisation, containment checks and snap bbox lookups.
 *
 * Cached by contour object identity. This is safe because state
 * contours are never mutated in place: every edit replaces the
 * contour object (and its node/handle objects) with a new one, so
 * the bbox, area and sampled polygons of an unchanged object never
 * change. The places that do write coordinates in place (grid
 * fitting, stroke modules) work on fresh clones, never on state
 * contours. A drag therefore pays the sampling cost once per contour
 * object — for the dragged contour, on the frame it changes — instead
 * of once per contour per frame.
 */
export interface ContourPrecompute {
  bbox: ReturnType<typeof getContoursBoundingBox>;
  absArea: number;
  signedArea: number;
  sampledPoly: Point[];
  hitPoly: Point[];
}

const CONTOUR_PRECOMPUTE_CACHE = new WeakMap<PathContour, ContourPrecompute>();

export function getContourPrecompute(contour: PathContour): ContourPrecompute {
  const cached = CONTOUR_PRECOMPUTE_CACHE.get(contour);
  if (cached !== undefined) return cached;
  const sampledPoly =
    contour.nodes && contour.nodes.length > 0 ? sampleContourPoints(contour, 8) : [];
  // getContourPolygon(c, 8) returns sampleContourPoints(c, 8) for curved
  // contours, i.e. exactly the array computed above: reuse it instead of
  // sampling the same curves a second time. Straight contours keep their
  // node-only polygon (cheaper for doPolygonsCross).
  const hasCurves = contour.nodes
    ? contour.nodes.some((nd) => nd.handleIn != null || nd.handleOut != null)
    : false;
  const hitPoly: Point[] =
    hasCurves && contour.nodes.length >= 3
      ? sampledPoly
      : contour.nodes && contour.nodes.length >= 3
        ? contour.nodes
        : [];
  const signedArea = getContourSignedArea(contour);
  const precomputed: ContourPrecompute = {
    bbox: getContoursBoundingBox([contour]),
    absArea: Math.abs(signedArea),
    signedArea,
    sampledPoly,
    hitPoly,
  };
  CONTOUR_PRECOMPUTE_CACHE.set(contour, precomputed);
  return precomputed;
}

/**
 * Pairwise containment / crossing results, cached by contour object
 * pair. Containment and crossing are pure functions of the two
 * contour objects (via their precomputed data), so a pair decided once
 * stays decided until either contour is replaced by an edit — exactly
 * the drag case, where only the dragged contour is a new object and
 * every pair not involving it is reused.
 */
const CONTAINMENT_CACHE = new WeakMap<PathContour, WeakMap<PathContour, boolean>>();
const CROSSING_CACHE = new WeakMap<PathContour, WeakMap<PathContour, boolean>>();

function getPairCached(
  cache: WeakMap<PathContour, WeakMap<PathContour, boolean>>,
  a: PathContour,
  b: PathContour
): boolean | undefined {
  return cache.get(a)?.get(b);
}

function setPairCached(
  cache: WeakMap<PathContour, WeakMap<PathContour, boolean>>,
  a: PathContour,
  b: PathContour,
  value: boolean
): void {
  let inner = cache.get(a);
  if (inner === undefined) {
    inner = new WeakMap<PathContour, boolean>();
    cache.set(a, inner);
  }
  inner.set(b, value);
}

function getCachedContainment(
  inner: PathContour,
  outer: PathContour,
  innerPre: ContourPrecompute,
  outerPre: ContourPrecompute
): boolean {
  const cached = getPairCached(CONTAINMENT_CACHE, inner, outer);
  if (cached !== undefined) return cached;
  const result = isPrecomputedContourContained(
    innerPre.bbox,
    innerPre.absArea,
    innerPre.sampledPoly,
    outerPre.bbox,
    outerPre.absArea,
    outerPre.hitPoly
  );
  setPairCached(CONTAINMENT_CACHE, inner, outer, result);
  return result;
}

function getCachedCrossing(
  a: PathContour,
  b: PathContour,
  aPre: ContourPrecompute,
  bPre: ContourPrecompute
): boolean {
  const cached = getPairCached(CROSSING_CACHE, a, b);
  if (cached !== undefined) return cached;
  // Crossing is symmetric: store under both orders so a later lookup
  // from either side hits.
  const result = doPolygonsCross(aPre.hitPoly, bPre.hitPoly);
  setPairCached(CROSSING_CACHE, a, b, result);
  setPairCached(CROSSING_CACHE, b, a, result);
  return result;
}

/**
 * Check if inner contour is entirely enclosed by outer contour
 */
export function isContourContained(inner: PathContour, outer: PathContour): boolean {
  if (!inner?.nodes?.length || !outer?.nodes || outer.nodes.length < 3) return false;
  return getCachedContainment(
    inner,
    outer,
    getContourPrecompute(inner),
    getContourPrecompute(outer)
  );
}

/**
 * Group contours so that outer contours and their enclosed inner holes (e.g. inside of 日, 口, O, あ)
 * are kept together in the same group, while independent overlapping strokes (e.g. stroke 1 and stroke 2 of あ)
 * remain in separate groups.
 *
 * When each group is rendered with evenodd fillRule:
 * 1. Independent overlapping strokes paint additively on top of each other without creating white cutout defects!
 * 2. Nested inner holes punch out clean transparent windows!
 */
const HOLE_GROUPS_CACHE = new WeakMap<PathContour[], PathContour[][]>();

export function groupContoursWithHoles(
  contours: PathContour[],
  options?: { solidIds?: Set<string> }
): PathContour[][] {
  if (!contours || contours.length === 0) return [];
  if (contours.length === 1) return [[contours[0]]];

  const solidIds = options?.solidIds;
  const hasSolidIds = Boolean(solidIds && solidIds.size > 0);
  if (!hasSolidIds) {
    const cached = HOLE_GROUPS_CACHE.get(contours);
    if (cached !== undefined) return cached;
  }

  const n = contours.length;
  // Per-contour bbox / area / sampled polygons come from the
  // object-keyed cache, so a drag frame that reuses the contour
  // objects pays no sampling cost at all — only the dragged contour
  // (a new object) is precomputed. Pairwise containment and crossing
  // results are likewise cached per contour pair below.
  const precomputed = contours.map((c) => getContourPrecompute(c));

  // Identify which contours are holes contained inside another contour
  // Map child contour index -> parent contour index
  const parentMap = new Map<number, number>();

  for (let i = 0; i < n; i++) {
    const childPre = precomputed[i];

    // Every contour that contains this child, smallest area first.
    const candidates: number[] = [];
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      // Caller-marked solid ink strokes must never adopt existing holes
      // or disqualify a real outer contour from keeping its counter.
      if (hasSolidIds && solidIds!.has(contours[j].id)) continue;
      // A parent contour must have strictly larger area than its child
      if (precomputed[j].absArea <= childPre.absArea) continue;

      if (getCachedContainment(contours[i], contours[j], childPre, precomputed[j])) {
        candidates.push(j);
      }
    }
    candidates.sort((a, b) => precomputed[a].absArea - precomputed[b].absArea);

    // Pick the smallest containing contour whose boundary does not cross
    // the boundary of a larger containing contour. A newly drawn outline
    // that encloses a counter but crosses the outer contour (e.g. a thick
    // stroke across the counter, or a loop around it sticking out of the
    // glyph) must not steal the counter from the outer contour: the
    // crossing outline becomes its own root group instead, so the outer
    // contour keeps the hole and the counter stays empty on screen.
    // Only a larger *containing* candidate disqualifies: an independent
    // overlapping stroke that crosses the outer contour but does not
    // contain the hole (e.g. stroke 2 of あ crossing stroke 1) must not
    // break the hole grouping. Crossing is symmetric, so disqualifying on
    // any crossing candidate would also remove the outer contour itself
    // and leave the hole parentless. Mere contact (shared endpoints,
    // collinear overlap) is not a crossing, so nested structures that
    // touch at a boundary point (e.g. 回) keep working.
    for (const candidate of candidates) {
      const candidateArea = precomputed[candidate].absArea;
      let crossesLargerCandidate = false;
      for (const other of candidates) {
        if (other === candidate || precomputed[other].absArea <= candidateArea) continue;
        if (
          getCachedCrossing(
            contours[candidate],
            contours[other],
            precomputed[candidate],
            precomputed[other]
          )
        ) {
          crossesLargerCandidate = true;
          break;
        }
      }
      if (!crossesLargerCandidate) {
        parentMap.set(i, candidate);
        break;
      }
    }
  }

  // Root outer groups
  const rootGroups = new Map<number, PathContour[]>();
  for (let i = 0; i < n; i++) {
    if (!parentMap.has(i)) {
      rootGroups.set(i, [contours[i]]);
    }
  }

  for (const [childIdx, parentIdx] of parentMap.entries()) {
    let root = parentIdx;
    const visited = new Set<number>([childIdx]);
    while (parentMap.has(root) && !visited.has(root)) {
      visited.add(root);
      root = parentMap.get(root)!;
    }
    if (!rootGroups.has(root)) {
      rootGroups.set(root, [contours[root]]);
    }
    rootGroups.get(root)!.push(contours[childIdx]);
  }

  const result = Array.from(rootGroups.values());
  if (!hasSolidIds) {
    HOLE_GROUPS_CACHE.set(contours, result);
  }
  return result;
}

export interface RenderGroup {
  id: string;
  d: string;
  fillRule: 'nonzero' | 'evenodd';
}

const RENDER_GROUP_CACHE = new WeakMap<PathContour[], RenderGroup[]>();

/**
 * Group contours for safe SVG/canvas rendering:
 * Nested counter-holes stay with their parent contour (rendered with evenodd),
 * while independent overlapping strokes remain in separate groups (each rendered with nonzero).
 * This eliminates white holes at stroke crossings while keeping character holes (日, 口, O, あ) transparent!
 */
export function groupContoursForRendering(contours: PathContour[]): RenderGroup[] {
  if (!contours || contours.length === 0) return [];

  const cached = RENDER_GROUP_CACHE.get(contours);
  if (cached !== undefined) return cached;

  if (contours.length === 1) {
    const single = [
      {
        id: contours[0].id || 'contour-0',
        d: contoursToSvgPath(contours),
        fillRule: 'nonzero' as const,
      },
    ];
    RENDER_GROUP_CACHE.set(contours, single);
    return single;
  }

  const groups = groupContoursWithHoles(contours);

  // Each group's `d` is the join of the per-contour cached path
  // strings, so a drag frame reuses every unchanged contour's
  // formatting and only formats the dragged contour.
  const result: RenderGroup[] = groups.map((group, idx) => ({
    id: group.map((c) => c.id).join('-') || `group-${idx}`,
    d: group
      .map((c) => getContourSvgPath(c))
      .filter((fragment) => fragment.length > 0)
      .join(' '),
    fillRule: group.length > 1 ? 'evenodd' : 'nonzero',
  }));

  RENDER_GROUP_CACHE.set(contours, result);
  return result;
}

/**
 * Normalize contour winding for TrueType format standard:
 * - Outer contours: Clockwise in font space = Clockwise in screen space (Area > 0)
 * - Inner holes (e.g. inside of O, 日, 口): Counter-Clockwise in screen space (Area < 0)
 * 
 * Crucially, all overlapping strokes that are NOT nested holes are guaranteed to have the
 * identical positive winding, so Non-Zero Winding rasterizers add them together (+1 + 1 = 2)
 * and NEVER cancel them out into white holes!
 */
export function normalizeGlyphContoursWinding(
  contours: PathContour[],
  solidIds?: Set<string>
): PathContour[] {
  if (!contours || contours.length === 0) return [];

  const n = contours.length;
  // Bounding boxes, signed areas and sampled polygons come from the
  // object-keyed cache (see getContourPrecompute), so repeated calls
  // with the same contour objects do no sampling at all; pairwise
  // containment results are likewise cached per contour pair.
  const precomputed = contours.map((c) => getContourPrecompute(c));

  return contours.map((c, i) => {
    if (!c.closed || !c.nodes || c.nodes.length < 3) return c;
    const preI = precomputed[i];
    const isSolidInk = Boolean(solidIds?.has(c.id));

    let isHole = false;
    if (!isSolidInk) {
      let enclosingCount = 0;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const cj = contours[j];
        if (!cj.closed || !cj.nodes || cj.nodes.length < 3) continue;
        if (solidIds?.has(cj.id)) continue;

        if (getCachedContainment(c, cj, preI, precomputed[j])) {
          enclosingCount++;
        }
      }
      isHole = enclosingCount % 2 === 1;
    }

    const targetClockwise = !isHole;
    const isCurrentlyClockwise = preI.signedArea > 0;

    if (isCurrentlyClockwise !== targetClockwise) {
      return reverseContour(c);
    }
    return c;
  });
}
