import {
  GlyphComponentRef,
  PathContour,
  Point,
} from '../types';
import { compensateAnisotropicStrokeWidth, generateId, getContoursBoundingBox } from './path';

const EPSILON = 1e-3;
const round2 = (v: number): number => Math.round(v * 100) / 100;
const round4 = (v: number): number => Math.round(v * 10000) / 10000;

export const COMPONENT_SOURCE_UPDATED_EVENT = 'font_component_source_updated';

export interface ComponentSourceUpdatedDetail {
  sourceType: 'customPart' | 'glyph';
  sourceId: string;
  contours: PathContour[];
  name?: string;
}

export function dispatchComponentSourceUpdated(detail: ComponentSourceUpdatedDetail): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(COMPONENT_SOURCE_UPDATED_EVENT, { detail }));
  }
}

export function cloneComponentRef(ref: GlyphComponentRef): GlyphComponentRef {
  return {
    id: ref.id,
    sourceType: ref.sourceType,
    sourceId: ref.sourceId,
    contourIds: [...ref.contourIds],
    offset: { x: ref.offset.x, y: ref.offset.y },
    scale: { x: ref.scale.x, y: ref.scale.y },
    ...(ref.rotationDeg !== undefined ? { rotationDeg: ref.rotationDeg } : {}),
    ...(ref.preserveStrokeWidth ? { preserveStrokeWidth: true } : {}),
  };
}

export function areComponentRefsEqual(
  a?: GlyphComponentRef[],
  b?: GlyphComponentRef[]
): boolean {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i++) {
    const ra = listA[i];
    const rb = listB[i];
    if (
      ra.id !== rb.id ||
      ra.sourceType !== rb.sourceType ||
      ra.sourceId !== rb.sourceId ||
      Boolean(ra.preserveStrokeWidth) !== Boolean(rb.preserveStrokeWidth) ||
      ra.contourIds.length !== rb.contourIds.length ||
      Math.abs(ra.offset.x - rb.offset.x) > EPSILON ||
      Math.abs(ra.offset.y - rb.offset.y) > EPSILON ||
      Math.abs(ra.scale.x - rb.scale.x) > EPSILON ||
      Math.abs(ra.scale.y - rb.scale.y) > EPSILON ||
      Math.abs((ra.rotationDeg ?? 0) - (rb.rotationDeg ?? 0)) > EPSILON
    ) {
      return false;
    }
    for (let j = 0; j < ra.contourIds.length; j++) {
      if (ra.contourIds[j] !== rb.contourIds[j]) return false;
    }
  }
  return true;
}

/**
 * Compute affine mapping `{ offset, scale }` from `sourceContours` bbox
 * to `placedContours` bbox so `x' = x * scale.x + offset.x`, `y' = y * scale.y + offset.y`.
 */
export function computeComponentRefTransform(
  sourceContours: PathContour[],
  placedContours: PathContour[]
): { offset: { x: number; y: number }; scale: { x: number; y: number } } {
  if (
    !sourceContours ||
    sourceContours.length === 0 ||
    !placedContours ||
    placedContours.length === 0
  ) {
    return { offset: { x: 0, y: 0 }, scale: { x: 1, y: 1 } };
  }

  const srcBox = getContoursBoundingBox(sourceContours);
  const dstBox = getContoursBoundingBox(placedContours);

  const scaleX = srcBox.width > 1e-4 ? dstBox.width / srcBox.width : 1;
  const scaleY = srcBox.height > 1e-4 ? dstBox.height / srcBox.height : 1;

  const offsetX = dstBox.minX - srcBox.minX * scaleX;
  const offsetY = dstBox.minY - srcBox.minY * scaleY;

  return {
    offset: { x: round2(offsetX), y: round2(offsetY) },
    scale: { x: round4(scaleX), y: round4(scaleY) },
  };
}

/**
 * Clone `sourceContours` with new contour/node IDs and transform using `ref`.
 */
export function applyComponentRefTransform(
  sourceContours: PathContour[],
  ref: Pick<GlyphComponentRef, 'offset' | 'scale' | 'rotationDeg' | 'preserveStrokeWidth'>,
  options?: { referenceHalfStroke?: number }
): PathContour[] {
  if (!sourceContours || sourceContours.length === 0) return [];
  const sx = Number.isFinite(ref.scale.x) && ref.scale.x !== 0 ? ref.scale.x : 1;
  const sy = Number.isFinite(ref.scale.y) && ref.scale.y !== 0 ? ref.scale.y : 1;
  const ox = Number.isFinite(ref.offset.x) ? ref.offset.x : 0;
  const oy = Number.isFinite(ref.offset.y) ? ref.offset.y : 0;
  const rotDeg = Number.isFinite(ref.rotationDeg) ? (ref.rotationDeg as number) : 0;
  const hasRot = Math.abs(rotDeg) > 1e-4;

  const scaled: PathContour[] = sourceContours.map((c) => ({
    ...c,
    id: generateId(),
    nodes: c.nodes.map((n) => ({
      ...n,
      id: generateId(),
      x: n.x * sx,
      y: n.y * sy,
      handleIn: n.handleIn ? { x: n.handleIn.x * sx, y: n.handleIn.y * sy } : null,
      handleOut: n.handleOut ? { x: n.handleOut.x * sx, y: n.handleOut.y * sy } : null,
    })),
  }));

  const compensatedScaled = ref.preserveStrokeWidth
    ? compensateAnisotropicStrokeWidth(scaled, sx, sy, {
        referenceHalfStroke: options?.referenceHalfStroke,
      })
    : scaled;

  if (!hasRot) {
    return compensatedScaled.map((c) => ({
      ...c,
      nodes: c.nodes.map((n) => ({
        ...n,
        x: round2(n.x + ox),
        y: round2(n.y + oy),
        handleIn: n.handleIn
          ? { x: round2(n.handleIn.x + ox), y: round2(n.handleIn.y + oy) }
          : null,
        handleOut: n.handleOut
          ? { x: round2(n.handleOut.x + ox), y: round2(n.handleOut.y + oy) }
          : null,
      })),
    }));
  }

  const bbox = getContoursBoundingBox(compensatedScaled);
  const cx = bbox.centerX;
  const cy = bbox.centerY;
  const rad = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const rotateAndTranslate = (p: Point): Point => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    return {
      x: round2(cx + dx * cos - dy * sin + ox),
      y: round2(cy + dx * sin + dy * cos + oy),
    };
  };

  return compensatedScaled.map((c) => ({
    ...c,
    nodes: c.nodes.map((n) => {
      const pt = rotateAndTranslate({ x: n.x, y: n.y });
      return {
        ...n,
        x: pt.x,
        y: pt.y,
        handleIn: n.handleIn ? rotateAndTranslate(n.handleIn) : null,
        handleOut: n.handleOut ? rotateAndTranslate(n.handleOut) : null,
      };
    }),
  }));
}

export function buildGlyphComponentRef(
  sourceType: 'customPart' | 'glyph',
  sourceId: string,
  sourceContours: PathContour[],
  placedContours: PathContour[],
  rotationDeg?: number,
  preserveStrokeWidth?: boolean,
  overrideTransform?: { offset: { x: number; y: number }; scale: { x: number; y: number } }
): GlyphComponentRef {
  const { offset, scale } =
    overrideTransform ?? computeComponentRefTransform(sourceContours, placedContours);
  return {
    id: generateId(),
    sourceType,
    sourceId,
    contourIds: placedContours.map((c) => c.id),
    offset,
    scale,
    ...(rotationDeg !== undefined && Number.isFinite(rotationDeg) && Math.abs(rotationDeg) > 1e-4
      ? { rotationDeg }
      : {}),
    ...(preserveStrokeWidth ? { preserveStrokeWidth: true } : {}),
  };
}

function arePointsExact(a?: Point | null, b?: Point | null): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return Math.abs(a.x - b.x) <= EPSILON && Math.abs(a.y - b.y) <= EPSILON;
}

function areSingleContoursExact(a?: PathContour, b?: PathContour): boolean {
  if (!a || !b) return false;
  if (a.id !== b.id || a.closed !== b.closed || a.nodes.length !== b.nodes.length) {
    return false;
  }
  for (let i = 0; i < a.nodes.length; i++) {
    const na = a.nodes[i];
    const nb = b.nodes[i];
    if (
      na.id !== nb.id ||
      Math.abs(na.x - nb.x) > EPSILON ||
      Math.abs(na.y - nb.y) > EPSILON ||
      (na.type || 'corner') !== (nb.type || 'corner') ||
      !arePointsExact(na.handleIn, nb.handleIn) ||
      !arePointsExact(na.handleOut, nb.handleOut)
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Check `componentRefs` against `prevContours` -> `nextContours`.
 * Any ref whose linked contour IDs were deleted, split, or modified
 * on the canvas is automatically detached so manual edits are preserved.
 */
export function detachModifiedComponentRefs(
  prevContours: PathContour[],
  nextContours: PathContour[],
  refs?: GlyphComponentRef[]
): { componentRefs: GlyphComponentRef[] | undefined; detachedCount: number } {
  if (!refs || refs.length === 0) {
    return { componentRefs: undefined, detachedCount: 0 };
  }

  const prevById = new Map<string, PathContour>();
  for (const c of prevContours || []) prevById.set(c.id, c);

  const nextById = new Map<string, PathContour>();
  for (const c of nextContours || []) nextById.set(c.id, c);

  const kept: GlyphComponentRef[] = [];
  let detachedCount = 0;

  for (const ref of refs) {
    if (!ref.contourIds || ref.contourIds.length === 0) {
      detachedCount++;
      continue;
    }
    const intact = ref.contourIds.every((cid) =>
      areSingleContoursExact(prevById.get(cid), nextById.get(cid))
    );
    if (intact) {
      kept.push(ref);
    } else {
      detachedCount++;
    }
  }

  return {
    componentRefs: kept.length > 0 ? kept : undefined,
    detachedCount,
  };
}

/**
 * Detach a single componentRef entry while preserving the placed contours as independent paths.
 */
export function detachSingleComponentRef(
  refs: GlyphComponentRef[] | undefined,
  refId: string
): GlyphComponentRef[] | undefined {
  if (!refs || refs.length === 0) return undefined;
  const next = refs.filter((r) => r.id !== refId);
  return next.length > 0 ? next : undefined;
}

/**
 * Resync a single componentRef entry against updated source contours, keeping layer position intact.
 */
export function resyncSingleComponentRef(
  contours: PathContour[],
  refs: GlyphComponentRef[] | undefined,
  refId: string,
  sourceContours: PathContour[],
  options?: { unitsPerEm?: number }
): { contours: PathContour[]; componentRefs: GlyphComponentRef[] | undefined } | null {
  if (!refs || refs.length === 0 || !sourceContours || sourceContours.length === 0) {
    return null;
  }
  const target = refs.find((r) => r.id === refId);
  if (!target) return null;

  const projectUpm =
    options?.unitsPerEm && Number.isFinite(options.unitsPerEm) && options.unitsPerEm > 0
      ? options.unitsPerEm
      : 1000;
  const referenceHalfStroke = target.sourceType === 'glyph' ? 32 * (projectUpm / 1000) : 32;

  const oldIds = new Set(target.contourIds);
  const replacementContours = applyComponentRefTransform(sourceContours, target, {
    referenceHalfStroke,
  });
  const firstOldIdx = contours.findIndex((c) => oldIds.has(c.id));
  const filtered = contours.filter((c) => !oldIds.has(c.id));
  if (firstOldIdx >= 0) {
    filtered.splice(Math.min(firstOldIdx, filtered.length), 0, ...replacementContours);
  } else {
    filtered.push(...replacementContours);
  }

  const nextRefs = refs.map((r) =>
    r.id === refId
      ? { ...r, contourIds: replacementContours.map((c) => c.id) }
      : r
  );

  return { contours: filtered, componentRefs: nextRefs };
}
