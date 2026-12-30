import { PathContour, Point } from '../../types';
import { getContoursBoundingBox } from './bounds';
import { transformSpiroMeta } from './stroke_modules/spiro';

export function smoothAndFixTransformedContours(contours: PathContour[]): PathContour[] {
  return contours.map((contour) => {
    if (!contour.nodes || contour.nodes.length === 0) return contour;

    const nodes = contour.nodes.map((node) => {
      // Preserve subpixel precision
      const x = Math.round(node.x * 100) / 100;
      const y = Math.round(node.y * 100) / 100;
      let handleIn = node.handleIn
        ? { x: Math.round(node.handleIn.x * 100) / 100, y: Math.round(node.handleIn.y * 100) / 100 }
        : null;
      let handleOut = node.handleOut
        ? { x: Math.round(node.handleOut.x * 100) / 100, y: Math.round(node.handleOut.y * 100) / 100 }
        : null;

      // Re-align collinearity for smooth or symmetric Bezier nodes
      if ((node.type === 'smooth' || node.type === 'symmetric') && handleIn && handleOut) {
        const dxIn = handleIn.x - x;
        const dyIn = handleIn.y - y;
        const lenIn = Math.hypot(dxIn, dyIn);

        const dxOut = handleOut.x - x;
        const dyOut = handleOut.y - y;
        const lenOut = Math.hypot(dxOut, dyOut);

        if (lenIn > 0.05 && lenOut > 0.05) {
          const angle = Math.atan2(dyOut, dxOut);
          if (node.type === 'symmetric') {
            const avgLen = (lenIn + lenOut) / 2;
            handleOut = {
              x: Math.round((x + Math.cos(angle) * avgLen) * 100) / 100,
              y: Math.round((y + Math.sin(angle) * avgLen) * 100) / 100,
            };
            handleIn = {
              x: Math.round((x - Math.cos(angle) * avgLen) * 100) / 100,
              y: Math.round((y - Math.sin(angle) * avgLen) * 100) / 100,
            };
          } else {
            handleIn = {
              x: Math.round((x - Math.cos(angle) * lenIn) * 100) / 100,
              y: Math.round((y - Math.sin(angle) * lenIn) * 100) / 100,
            };
          }
        }
      }

      return {
        ...node,
        x,
        y,
        handleIn,
        handleOut,
      };
    });

    return {
      ...contour,
      spiroMeta: undefined,
      nodes,
    };
  });
}

/**
 * Transform contours by matrix/function with subpixel precision and smooth handle protection
 */
export function transformContours(
  contours: PathContour[],
  transformFn: (p: Point) => Point
): PathContour[] {
  const round2 = (v: number) => Math.round(v * 100) / 100;
  const transformed = contours.map((contour) => ({
    ...contour,
    nodes: contour.nodes.map((node) => {
      const newPt = transformFn({ x: node.x, y: node.y });
      let handleIn: Point | null = null;
      if (node.handleIn) {
        if (Math.abs(node.handleIn.x - node.x) < 0.01 && Math.abs(node.handleIn.y - node.y) < 0.01) {
          handleIn = { x: newPt.x, y: newPt.y };
        } else {
          handleIn = transformFn(node.handleIn);
        }
      }
      let handleOut: Point | null = null;
      if (node.handleOut) {
        if (Math.abs(node.handleOut.x - node.x) < 0.01 && Math.abs(node.handleOut.y - node.y) < 0.01) {
          handleOut = { x: newPt.x, y: newPt.y };
        } else {
          handleOut = transformFn(node.handleOut);
        }
      }
      return {
        ...node,
        x: round2(newPt.x),
        y: round2(newPt.y),
        handleIn: handleIn ? { x: round2(handleIn.x), y: round2(handleIn.y) } : null,
        handleOut: handleOut ? { x: round2(handleOut.x), y: round2(handleOut.y) } : null,
      };
    }),
    ...(contour.spiroMeta?.enabled
      ? { spiroMeta: transformSpiroMeta(contour.spiroMeta, transformFn, round2) }
      : {}),
  }));

  return transformed;
}

/**
 * Flip contours horizontally
 */
export function flipContoursHorizontal(contours: PathContour[]): PathContour[] {
  const bbox = getContoursBoundingBox(contours);
  const cx = bbox.centerX;
  return transformContours(contours, (p) => ({
    x: 2 * cx - p.x,
    y: p.y,
  }));
}

/**
 * Flip contours vertically
 */
export function flipContoursVertical(contours: PathContour[]): PathContour[] {
  const bbox = getContoursBoundingBox(contours);
  const cy = bbox.centerY;
  return transformContours(contours, (p) => ({
    x: p.x,
    y: 2 * cy - p.y,
  }));
}

/**
 * Slant / Italicize contours with high subpixel precision
 */
export function slantContours(contours: PathContour[], angleDeg: number = 12): PathContour[] {
  const rad = (angleDeg * Math.PI) / 180;
  const tan = Math.tan(rad);
  const bbox = getContoursBoundingBox(contours);
  const cy = bbox.centerY;

  return transformContours(contours, (p) => ({
    x: p.x + (p.y - cy) * tan,
    y: p.y,
  }));
}

/**
 * Scale contours around center
 */
export function scaleContours(contours: PathContour[], scaleX: number, scaleY: number = scaleX): PathContour[] {
  const bbox = getContoursBoundingBox(contours);
  const cx = bbox.centerX;
  const cy = bbox.centerY;

  return transformContours(contours, (p) => ({
    x: Math.round((cx + (p.x - cx) * scaleX) * 100) / 100,
    y: Math.round((cy + (p.y - cy) * scaleY) * 100) / 100,
  }));
}

/**
 * Center contours inside em-box (horizontally and vertically)
 */
export function centerContoursInBox(
  contours: PathContour[],
  boxWidth: number = 1000,
  _targetBaseline: number = 800,
  boxHeight: number = boxWidth
): PathContour[] {
  if (!contours || contours.length === 0) return [];
  const bbox = getContoursBoundingBox(contours);
  const dx = Math.round(boxWidth / 2 - bbox.centerX);
  const dy = Math.round(boxHeight / 2 - bbox.centerY);
  if (dx === 0 && dy === 0) return contours;
  return transformContours(contours, (p) => ({
    x: p.x + dx,
    y: p.y + dy,
  }));
}

/**
 * Auto-fit contours safely inside the standard Em-box (e.g. 85% for Kanji, or custom target ratio)
 * Pulls overflowing contours back inside the canvas boundaries with proportional scaling.
 */
export function fitContoursToEmBox(
  contours: PathContour[],
  boxWidth: number = 1000,
  boxHeight: number = 1000,
  targetRatio: number = 0.85
): PathContour[] {
  if (!contours || contours.length === 0) return [];
  const bbox = getContoursBoundingBox(contours);
  if (bbox.width <= 0 && bbox.height <= 0) return contours;

  const targetW = boxWidth * targetRatio;
  const targetH = boxHeight * targetRatio;

  // Scale down if contours exceed the target box
  const scaleX = bbox.width > targetW ? targetW / bbox.width : 1.0;
  const scaleY = bbox.height > targetH ? targetH / bbox.height : 1.0;
  const scale = Math.min(scaleX, scaleY);

  const targetCenterX = boxWidth / 2;
  const targetCenterY = boxHeight / 2;

  const currentCenterX = bbox.centerX;
  const currentCenterY = bbox.centerY;

  return transformContours(contours, (p) => ({
    x: Math.round((targetCenterX + (p.x - currentCenterX) * scale) * 10) / 10,
    y: Math.round((targetCenterY + (p.y - currentCenterY) * scale) * 10) / 10,
  }));
}

/**
 * Rotate contours around a center point (default center of em box: 500, 500)
 */
export function rotateContours(
  contours: PathContour[],
  angleDeg: number = 90,
  cx: number = 500,
  cy: number = 500
): PathContour[] {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  return transformContours(contours, (p) => {
    const rx = p.x - cx;
    const ry = p.y - cy;
    return {
      x: Math.round(cx + rx * cos - ry * sin),
      y: Math.round(cy + rx * sin + ry * cos),
    };
  });
}
