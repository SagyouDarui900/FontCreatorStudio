import { GlyphData, PathContour, BezierNode, Point } from '../../types';
import { GridFittingConfig, StemInfo } from './types';
import { CanvasMetricsMetadataInput, resolveCanvasMetrics } from '../../utils/font/constants';
import { isPointInPolygon, sampleContourPoints } from '../../utils/path/bounds';
import { computeLsbFromContours } from '../../utils/glyphCompletion';

/**
 * Convert contour set to SVG Path 'd' attribute string
 */
export function contourToSvgPath(contour: PathContour): string {
  if (!contour.nodes || contour.nodes.length === 0) return '';
  let d = '';
  const nodes = contour.nodes;
  const start = nodes[0];
  d += `M ${start.x} ${start.y} `;

  for (let i = 0; i < nodes.length; i++) {
    const curr = nodes[i];
    const nextIndex = (i + 1) % nodes.length;
    if (nextIndex === 0 && !contour.closed) break;
    const next = nodes[nextIndex];

    if (curr.handleOut || next.handleIn) {
      const h1 = curr.handleOut || curr;
      const h2 = next.handleIn || next;
      d += `C ${h1.x} ${h1.y}, ${h2.x} ${h2.y}, ${next.x} ${next.y} `;
    } else {
      d += `L ${next.x} ${next.y} `;
    }
  }

  if (contour.closed) {
    d += ' Z';
  }
  return d;
}

export function contoursToSvgPath(contours: PathContour[]): string {
  if (!contours || contours.length === 0) return '';
  return contours.map(contourToSvgPath).filter(Boolean).join(' ');
}

function isPointFilledEvenOdd(pt: Point, closedPolygons: Point[][]): boolean {
  if (closedPolygons.length === 0) return true;
  let parity = 0;
  for (const poly of closedPolygons) {
    if (poly.length >= 3 && isPointInPolygon(pt, poly)) {
      parity++;
    }
  }
  return parity % 2 === 1;
}

/**
 * Detect vertical and horizontal stems from contour nodes
 */
export function detectGlyphStems(contours: PathContour[], ppem: number, upm: number = 1000): StemInfo[] {
  const stems: StemInfo[] = [];
  if (!contours || contours.length === 0 || ppem <= 0) return stems;

  const normalizedUpm = upm > 0 ? upm : 1000;
  const nodes: BezierNode[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const c of contours) {
    if (c.nodes) {
      for (const n of c.nodes) {
        nodes.push(n);
        if (Number.isFinite(n.x)) {
          if (n.x < minX) minX = n.x;
          if (n.x > maxX) maxX = n.x;
        }
        if (Number.isFinite(n.y)) {
          if (n.y < minY) minY = n.y;
          if (n.y > maxY) maxY = n.y;
        }
      }
    }
  }

  if (nodes.length < 2 || !Number.isFinite(minX) || !Number.isFinite(minY)) return stems;

  const pxUnit = normalizedUpm / ppem;
  const minStemU = Math.max(10, normalizedUpm * 0.015);
  const maxStemU = Math.max(minStemU + 1, normalizedUpm * 0.25);

  // Sample closed polygons to distinguish filled stem interiors from empty counter gaps
  const closedPolygons: Point[][] = contours
    .filter((c) => c.closed && c.nodes && c.nodes.length >= 3)
    .map((c) => sampleContourPoints(c, 8))
    .filter((pts) => pts.length >= 3);

  // Group nodes by X coordinate (for vertical stems)
  const xThreshold = Math.max(normalizedUpm * 0.012, pxUnit * 0.25);
  const xGroups: { x: number; count: number; minY: number; maxY: number }[] = [];

  for (const n of nodes) {
    const existing = xGroups.find((g) => Math.abs(g.x - n.x) < xThreshold);
    if (existing) {
      existing.count++;
      existing.minY = Math.min(existing.minY, n.y);
      existing.maxY = Math.max(existing.maxY, n.y);
    } else {
      xGroups.push({ x: n.x, count: 1, minY: n.y, maxY: n.y });
    }
  }

  const significantX = xGroups.filter((g) => g.count >= 2).sort((a, b) => a.x - b.x);
  for (let i = 0; i < significantX.length - 1; i++) {
    const left = significantX[i];
    const right = significantX[i + 1];
    const dist = right.x - left.x;
    if (dist >= minStemU && dist <= maxStemU) {
      const center = (left.x + right.x) / 2;
      if (closedPolygons.length > 0) {
        const overlapMinY = Math.max(left.minY, right.minY);
        const overlapMaxY = Math.min(left.maxY, right.maxY);
        const spanLow = overlapMaxY > overlapMinY ? overlapMinY : minY;
        const spanHigh = overlapMaxY > overlapMinY ? overlapMaxY : maxY;
        const hasFilledSample = [0.25, 0.5, 0.75].some((t) =>
          isPointFilledEvenOdd({ x: center, y: spanLow + (spanHigh - spanLow) * t }, closedPolygons)
        );
        if (!hasFilledSample) continue;
      }
      const roundedGridCenter = Math.round(center / pxUnit) * pxUnit;
      stems.push({
        id: `vstem_${i}_${Math.round(left.x)}`,
        type: 'v',
        pos: Math.round(center),
        width: Math.round(dist),
        alignedPos: Math.round(roundedGridCenter),
        shiftDelta: Math.round(roundedGridCenter - center),
      });
    }
  }

  // Group nodes by Y coordinate (for horizontal stems)
  const yThreshold = Math.max(normalizedUpm * 0.012, pxUnit * 0.25);
  const yGroups: { y: number; count: number; minX: number; maxX: number }[] = [];

  for (const n of nodes) {
    const existing = yGroups.find((g) => Math.abs(g.y - n.y) < yThreshold);
    if (existing) {
      existing.count++;
      existing.minX = Math.min(existing.minX, n.x);
      existing.maxX = Math.max(existing.maxX, n.x);
    } else {
      yGroups.push({ y: n.y, count: 1, minX: n.x, maxX: n.x });
    }
  }

  const significantY = yGroups.filter((g) => g.count >= 2).sort((a, b) => a.y - b.y);
  for (let i = 0; i < significantY.length - 1; i++) {
    const top = significantY[i];
    const bottom = significantY[i + 1];
    const dist = bottom.y - top.y;
    if (dist >= minStemU && dist <= maxStemU) {
      const center = (top.y + bottom.y) / 2;
      if (closedPolygons.length > 0) {
        const overlapMinX = Math.max(top.minX, bottom.minX);
        const overlapMaxX = Math.min(top.maxX, bottom.maxX);
        const spanLow = overlapMaxX > overlapMinX ? overlapMinX : minX;
        const spanHigh = overlapMaxX > overlapMinX ? overlapMaxX : maxX;
        const hasFilledSample = [0.25, 0.5, 0.75].some((t) =>
          isPointFilledEvenOdd({ x: spanLow + (spanHigh - spanLow) * t, y: center }, closedPolygons)
        );
        if (!hasFilledSample) continue;
      }
      const roundedGridCenter = Math.round(center / pxUnit) * pxUnit;
      stems.push({
        id: `hstem_${i}_${Math.round(top.y)}`,
        type: 'h',
        pos: Math.round(center),
        width: Math.round(dist),
        alignedPos: Math.round(roundedGridCenter),
        shiftDelta: Math.round(roundedGridCenter - center),
      });
    }
  }

  return stems;
}

/**
 * Apply stem grid-fitting and hinting transformation to a glyph contour set
 */
export function applyGridFittingToGlyph(
  glyph: GlyphData,
  ppem: number,
  upm: number = 1000,
  config: GridFittingConfig,
  metrics?: CanvasMetricsMetadataInput
): GlyphData {
  if (!glyph.contours || glyph.contours.length === 0 || ppem <= 0) return glyph;

  const normalizedUpm = upm > 0 ? upm : 1000;
  const pixelSizeInUnits = normalizedUpm / ppem;
  const strength = Math.max(
    0,
    Math.min(1, Number.isFinite(config.snapStrength) ? config.snapStrength : 1)
  );
  const snapTolerance = Math.max(
    0.1,
    Math.min(
      1.0,
      typeof config.snapTolerance === 'number' && Number.isFinite(config.snapTolerance)
        ? config.snapTolerance
        : 1.0
    )
  );
  const maxSnapDist = snapTolerance >= 0.999 ? Infinity : pixelSizeInUnits * 0.5 * snapTolerance + 1e-6;
  const safeMinStemPx =
    typeof config.minStemWidthPx === 'number' &&
    Number.isFinite(config.minStemWidthPx) &&
    config.minStemWidthPx > 0
      ? config.minStemWidthPx
      : 0;
  const minStrokeUnits = safeMinStemPx * pixelSizeInUnits;
  const resolvedMetrics = config.snapMetrics ? resolveCanvasMetrics(metrics, normalizedUpm) : null;
  const roundCoord = (v: number) => Math.round(v * 10) / 10;

  const newContours: PathContour[] = glyph.contours.map((c) => ({
    ...c,
    ...(c.spiroMeta ? { spiroMeta: undefined } : {}),
    nodes: c.nodes.map((n) => {
      let targetX = n.x;
      let targetY = n.y;

      if (config.snapVertical) {
        const roundedX = Math.round(n.x / pixelSizeInUnits) * pixelSizeInUnits;
        if (Math.abs(roundedX - n.x) <= maxSnapDist) {
          targetX = n.x + (roundedX - n.x) * strength;
        }
      }

      if (config.snapHorizontal) {
        const roundedY = Math.round(n.y / pixelSizeInUnits) * pixelSizeInUnits;
        if (Math.abs(roundedY - n.y) <= maxSnapDist) {
          targetY = n.y + (roundedY - n.y) * strength;
        }
      }

      if (config.snapMetrics && resolvedMetrics) {
        const { baselineY, capHeightY, xHeightY, ascenderY, descenderY } = resolvedMetrics;
        const threshold = pixelSizeInUnits * 0.5 * snapTolerance;

        if (Math.abs(n.y - baselineY) < threshold) {
          targetY = n.y + (baselineY - n.y) * strength;
        } else if (Math.abs(n.y - capHeightY) < threshold) {
          targetY = n.y + (capHeightY - n.y) * strength;
        } else if (Math.abs(n.y - xHeightY) < threshold) {
          targetY = n.y + (xHeightY - n.y) * strength;
        } else if (Math.abs(n.y - ascenderY) < threshold) {
          targetY = n.y + (ascenderY - n.y) * strength;
        } else if (Math.abs(n.y - 0) < threshold) {
          targetY = n.y + (0 - n.y) * strength;
        } else if (Math.abs(n.y - descenderY) < threshold) {
          targetY = n.y + (descenderY - n.y) * strength;
        }
      }

      const finalX = roundCoord(targetX);
      const finalY = roundCoord(targetY);
      const dx = finalX - n.x;
      const dy = finalY - n.y;

      const handleIn = n.handleIn ? { ...n.handleIn } : null;
      const handleOut = n.handleOut ? { ...n.handleOut } : null;

      if (config.adjustHandles) {
        if (handleIn) {
          handleIn.x = roundCoord(handleIn.x + dx);
          handleIn.y = roundCoord(handleIn.y + dy);
        }
        if (handleOut) {
          handleOut.x = roundCoord(handleOut.x + dx);
          handleOut.y = roundCoord(handleOut.y + dy);
        }
      }

      return {
        ...n,
        x: finalX,
        y: finalY,
        handleIn,
        handleOut,
      };
    }),
  }));

  if (minStrokeUnits > 0 && strength > 0) {
    const stems = detectGlyphStems(newContours, ppem, normalizedUpm);
    const vStems = stems.filter((s) => s.type === 'v').sort((a, b) => a.pos - b.pos);
    const hStems = stems.filter((s) => s.type === 'h').sort((a, b) => a.pos - b.pos);
    const preExpandCoords = new Map<BezierNode, { x: number; y: number }>();
    for (const c of newContours) {
      for (const node of c.nodes) {
        preExpandCoords.set(node, { x: node.x, y: node.y });
      }
    }

    const minGap = Math.max(2, pixelSizeInUnits * 0.25);

    const expandAxisStems = (axisStems: StemInfo[], axis: 'v' | 'h') => {
      for (let i = 0; i < axisStems.length; i++) {
        const s = axisStems[i];
        if (s.width <= 0 || s.width >= minStrokeUnits) continue;

        const desiredExpand = ((minStrokeUnits - s.width) / 2) * strength;
        const wallTol = Math.min(s.width * 0.4, Math.max(6, pixelSizeInUnits * 0.25));
        const lowWall = s.pos - s.width / 2;
        const highWall = s.pos + s.width / 2;

        const prevStem = i > 0 ? axisStems[i - 1] : null;
        const nextStem = i < axisStems.length - 1 ? axisStems[i + 1] : null;
        const maxLowExpand = prevStem
          ? Math.max(0, (lowWall - (prevStem.pos + prevStem.width / 2) - minGap) * 0.5)
          : desiredExpand;
        const maxHighExpand = nextStem
          ? Math.max(0, (nextStem.pos - nextStem.width / 2 - highWall - minGap) * 0.5)
          : desiredExpand;

        const lowExpand = Math.min(desiredExpand, maxLowExpand);
        const highExpand = Math.min(desiredExpand, maxHighExpand);
        if (lowExpand <= 0 && highExpand <= 0) continue;

        for (const c of newContours) {
          for (const node of c.nodes) {
            const orig = preExpandCoords.get(node);
            if (!orig) continue;
            const coord = axis === 'v' ? orig.x : orig.y;
            let shift = 0;
            if (lowExpand > 0 && Math.abs(coord - lowWall) <= wallTol) {
              shift = -lowExpand;
            } else if (highExpand > 0 && Math.abs(coord - highWall) <= wallTol) {
              shift = highExpand;
            }
            if (shift !== 0) {
              if (axis === 'v') {
                node.x = roundCoord(node.x + shift);
                if (config.adjustHandles) {
                  if (node.handleIn) node.handleIn.x = roundCoord(node.handleIn.x + shift);
                  if (node.handleOut) node.handleOut.x = roundCoord(node.handleOut.x + shift);
                }
              } else {
                node.y = roundCoord(node.y + shift);
                if (config.adjustHandles) {
                  if (node.handleIn) node.handleIn.y = roundCoord(node.handleIn.y + shift);
                  if (node.handleOut) node.handleOut.y = roundCoord(node.handleOut.y + shift);
                }
              }
            }
          }
        }
      }
    };

    expandAxisStems(vStems, 'v');
    expandAxisStems(hStems, 'h');
  }

  let nextAdvanceWidth = glyph.advanceWidth;
  if (config.snapMetrics && config.snapVertical && glyph.advanceWidth > 0 && strength > 0) {
    const roundedAdv = Math.round(glyph.advanceWidth / pixelSizeInUnits) * pixelSizeInUnits;
    nextAdvanceWidth = Math.max(
      Math.round(pixelSizeInUnits),
      Math.round(glyph.advanceWidth + (roundedAdv - glyph.advanceWidth) * strength)
    );
  }

  const {
    pixelData: _pixelData,
    vectorContoursBackup: _vectorContoursBackup,
    componentRefs: _componentRefs,
    ...glyphRest
  } = glyph;
  return {
    ...glyphRest,
    contours: newContours,
    advanceWidth: nextAdvanceWidth,
    lsb: computeLsbFromContours(newContours, glyph.lsb ?? 0),
    modified: true,
  };
}

export { renderRasterPreviewToCanvas } from './gridFittingRasterPreview';
