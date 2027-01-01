import { BezierNode, PathContour } from '../types';
import {
  generateId,
  getContoursBoundingBox,
  transformContours,
} from './pathUtils';
import { SCREEN_BASELINE_Y } from './font/constants';
import { parseSvgNumbers as parseNumbers } from './svgTransform';
import {
  createEllipseContourDirect,
  createRectContourDirect,
  parseSvgPathData,
} from './svgPathData';

/** Placement of parsed contours inside the EM box (size from unitsPerEm, default 1000). */
export type SvgFitMode = 'center' | 'baseline' | 'viewbox';

/** Margin kept around fitted contours inside the EM box, at the 1000 basis (scaled with unitsPerEm). */
export const SVG_FIT_MARGIN = 80;
/** Baseline Y used by the 'baseline' fit mode. */
export const SVG_BASELINE_Y = SCREEN_BASELINE_Y;

export interface ViewBoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function isShapeElement(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  return (
    tag === 'path' ||
    tag === 'rect' ||
    tag === 'circle' ||
    tag === 'ellipse' ||
    tag === 'polygon' ||
    tag === 'polyline'
  );
}

export function parseShapeElement(el: Element, warnings: string[]): PathContour[] | null {
  const tag = el.tagName.toLowerCase();
  switch (tag) {
    case 'path': {
      const d = el.getAttribute('d');
      if (!d) return null;
      return parseSvgPathData(d, warnings);
    }
    case 'rect': {
      const x = parseFloat(el.getAttribute('x') || '0');
      const y = parseFloat(el.getAttribute('y') || '0');
      const width = parseFloat(el.getAttribute('width') || '0');
      const height = parseFloat(el.getAttribute('height') || '0');
      const rxAttr = el.getAttribute('rx');
      const ryAttr = el.getAttribute('ry');
      const parsedRx = rxAttr !== null ? parseFloat(rxAttr) : null;
      const parsedRy = ryAttr !== null ? parseFloat(ryAttr) : null;
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        (parsedRx !== null && !Number.isFinite(parsedRx)) ||
        (parsedRy !== null && !Number.isFinite(parsedRy))
      ) {
        warnings.push('非有限の数値を含む rect 要素を除外しました。');
        return null;
      }
      if (width > 0 && height > 0) {
        let rx = parsedRx ?? parsedRy ?? 0;
        let ry = parsedRy ?? parsedRx ?? 0;
        if (rx < 0) rx = 0;
        if (ry < 0) ry = 0;
        rx = Math.min(rx, width / 2);
        ry = Math.min(ry, height / 2);
        return [createRectContourDirect(x, y, width, height, rx, ry)];
      }
      return null;
    }
    case 'circle': {
      const cx = parseFloat(el.getAttribute('cx') || '0');
      const cy = parseFloat(el.getAttribute('cy') || '0');
      const r = parseFloat(el.getAttribute('r') || '0');
      if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(r)) {
        warnings.push('非有限の数値を含む circle 要素を除外しました。');
        return null;
      }
      if (r > 0) {
        return [createEllipseContourDirect(cx, cy, r, r)];
      }
      return null;
    }
    case 'ellipse': {
      const cx = parseFloat(el.getAttribute('cx') || '0');
      const cy = parseFloat(el.getAttribute('cy') || '0');
      const rx = parseFloat(el.getAttribute('rx') || '0');
      const ry = parseFloat(el.getAttribute('ry') || '0');
      if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(rx) || !Number.isFinite(ry)) {
        warnings.push('非有限の数値を含む ellipse 要素を除外しました。');
        return null;
      }
      if (rx > 0 && ry > 0) {
        return [createEllipseContourDirect(cx, cy, rx, ry)];
      }
      return null;
    }
    case 'polygon':
    case 'polyline': {
      const pointsAttr = el.getAttribute('points');
      if (!pointsAttr) return null;
      const nums = parseNumbers(pointsAttr);
      if (nums.length === 0) return null;
      if (nums.some((v) => !Number.isFinite(v))) {
        warnings.push(`非有限の数値を含む ${tag} 要素を除外しました。`);
        return null;
      }
      const isClosed = tag === 'polygon';
      const nodes: BezierNode[] = [];
      for (let i = 0; i + 1 < nums.length; i += 2) {
        nodes.push({
          id: generateId(),
          x: nums[i],
          y: nums[i + 1],
          type: 'corner',
        });
      }
      if (nodes.length > 1) {
        return [{
          id: generateId(),
          closed: isClosed,
          nodes,
        }];
      }
      return null;
    }
    default:
      return null;
  }
}

/**
 * Fits contours into the EM box (margin 8% on each side, size unitsPerEm).
 * - center: scale to fit, centered.
 * - baseline: scale to fit, bottom edge aligned to the baseline (y=80% of the EM box).
 * - viewbox: map the viewBox rect itself into the EM box, keeping its
 *   origin and margins.
 * A zero width fits height only (x centered); a zero height fits
 * width only (y centered). Both zero skips fitting with a notice.
 */
export function fitContoursToEmBox(
  contours: PathContour[],
  fitMode: SvgFitMode,
  viewBox: ViewBoxRect,
  warnings?: string[],
  unitsPerEm: number = 1000
): PathContour[] {
  if (contours.length === 0) return contours;
  const emSize = Number.isFinite(unitsPerEm) && unitsPerEm > 0 ? unitsPerEm : 1000;
  const margin = (SVG_FIT_MARGIN * emSize) / 1000;
  const targetSize = emSize - margin * 2;
  const center = emSize / 2;
  const baselineY = (SVG_BASELINE_Y * emSize) / 1000;

  if (fitMode === 'viewbox') {
    const scale = Math.min(targetSize / viewBox.width, targetSize / viewBox.height);
    const offsetX = margin + (targetSize - viewBox.width * scale) / 2;
    const offsetY = margin + (targetSize - viewBox.height * scale) / 2;
    return transformContours(contours, (p) => ({
      x: Math.round(offsetX + (p.x - viewBox.x) * scale),
      y: Math.round(offsetY + (p.y - viewBox.y) * scale),
    }));
  }

  const bbox = getContoursBoundingBox(contours);
  if (bbox.width <= 0 && bbox.height <= 0) {
    warnings?.push('境界ボックスの幅と高さが 0 のため、フィットを省略しました。');
    return contours;
  }
  if (bbox.width <= 0) {
    warnings?.push('境界ボックスの幅が 0 のため、高さ方向だけフィットしました。');
    const scale = targetSize / bbox.height;
    return transformContours(contours, (p) => ({
      x: Math.round(center),
      y: Math.round(margin + (p.y - bbox.minY) * scale),
    }));
  }
  if (bbox.height <= 0) {
    warnings?.push('境界ボックスの高さが 0 のため、幅方向だけフィットしました。');
    const scale = targetSize / bbox.width;
    return transformContours(contours, (p) => ({
      x: Math.round(margin + (p.x - bbox.minX) * scale),
      y: Math.round(center),
    }));
  }

  const scale = Math.min(targetSize / bbox.width, targetSize / bbox.height);
  if (fitMode === 'baseline') {
    return transformContours(contours, (p) => ({
      x: Math.round(center + (p.x - bbox.centerX) * scale),
      y: Math.round(baselineY - (bbox.maxY - p.y) * scale),
    }));
  }
  const targetX = margin + (targetSize - bbox.width * scale) / 2;
  const targetY = margin + (targetSize - bbox.height * scale) / 2;
  return transformContours(contours, (p) => ({
    x: Math.round(targetX + (p.x - bbox.minX) * scale),
    y: Math.round(targetY + (p.y - bbox.minY) * scale),
  }));
}

/**
 * Merges the last node of a closed contour into its first node when the two
 * are closer than `threshold` in the given (already fitted) coordinates.
 */
export function mergeClosedContourEndpoints(
  contours: PathContour[],
  threshold: number
): PathContour[] {
  return contours.map((contour) => {
    if (!contour.closed || contour.nodes.length <= 2) return contour;
    const first = contour.nodes[0];
    const last = contour.nodes[contour.nodes.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) < threshold) {
      const mergedFirst: BezierNode = { ...first };
      if (last.handleIn && !mergedFirst.handleIn) {
        mergedFirst.handleIn = last.handleIn;
      }
      return {
        ...contour,
        nodes: [mergedFirst, ...contour.nodes.slice(1, -1)],
      };
    }
    return contour;
  });
}
