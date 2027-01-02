import { GlyphData, PixelDotShape } from '../types';
import { groupContoursWithHoles } from './path/bounds';
import {
  resamplePixelGrid,
  normalizePixelDataValues,
  normalizePixelGrid,
  isPixelDataLengthValid,
  getBresenhamLine,
  getMidpointCircle,
  getPixelTriangle,
  getPixelDiamond,
  floodFill,
} from './pixelGridOperations';
import {
  type PixelGridMapping,
  computePixelGridMapping,
  pixelGridToContours,
} from './pixelGridVectorizer';

export type { PixelGridMapping };
export {
  resamplePixelGrid,
  normalizePixelDataValues,
  normalizePixelGrid,
  isPixelDataLengthValid,
  getBresenhamLine,
  getMidpointCircle,
  getPixelTriangle,
  getPixelDiamond,
  floodFill,
  computePixelGridMapping,
  pixelGridToContours,
};

/**
 * Rasterize Vector Contours (stored in editor Screen Coordinates) onto a Binary Pixel Grid
 */
export function rasterizeGlyphToPixelGrid(
  glyph: GlyphData,
  width: number,
  height: number,
  _unitsPerEm: number = 1000,
  ascender: number = 800,
  descender: number = -200,
  marginPercent: number = 0.08
): Uint8Array {
  if (width <= 0 || height <= 0) return new Uint8Array(0);
  const grid = new Uint8Array(width * height);
  if (!glyph.contours || glyph.contours.length === 0) return grid;

  if (typeof document === 'undefined') return grid;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return grid;

  // M15: use the same square-cell, centred mapping as
  // pixelGridToContours (computePixelGridMapping). Previously this
  // stretched X and Y separately from the margins, so a grid ->
  // contours -> grid round trip moved pixels for narrow glyphs.
  const advWidth = Math.max(10, glyph.advanceWidth || 1000);
  const { cell, originX, topY } = computePixelGridMapping(
    width,
    height,
    advWidth,
    ascender,
    descender,
    marginPercent
  );

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#000000';

  const groups = groupContoursWithHoles(glyph.contours);

  for (const group of groups) {
    ctx.beginPath();
    for (const contour of group) {
      if (!contour.nodes || contour.nodes.length === 0) continue;
      const nodes = contour.nodes;
      const toPxX = (x: number) => (x - originX) / cell;
      const toPxY = (y: number) => (y - topY) / cell;

      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        const px = toPxX(node.x);
        const py = toPxY(node.y);

        if (i === 0) {
          ctx.moveTo(px, py);
        } else {
          const prev = nodes[i - 1];
          if (prev.handleOut || node.handleIn) {
            const cp1 = prev.handleOut || prev;
            const cp2 = node.handleIn || node;
            ctx.bezierCurveTo(toPxX(cp1.x), toPxY(cp1.y), toPxX(cp2.x), toPxY(cp2.y), px, py);
          } else {
            ctx.lineTo(px, py);
          }
        }
      }

      if (contour.closed !== false && nodes.length > 1) {
        const last = nodes[nodes.length - 1];
        const first = nodes[0];
        if (last.handleOut || first.handleIn) {
          const cp1 = last.handleOut || last;
          const cp2 = first.handleIn || first;
          ctx.bezierCurveTo(
            toPxX(cp1.x),
            toPxY(cp1.y),
            toPxX(cp2.x),
            toPxY(cp2.y),
            toPxX(first.x),
            toPxY(first.y)
          );
        }
        ctx.closePath();
      }
    }
    ctx.fill('evenodd');
  }

  const imgData = ctx.getImageData(0, 0, width, height).data;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const brightness = imgData[idx]; // 0 is black (filled), 255 is white
      if (brightness < 128) {
        grid[y * width + x] = 1;
      }
    }
  }

  return grid;
}

/**
 * Draw a single pixel dot cell onto a 2D canvas context honoring the chosen PixelDotShape.
 */
export function drawPixelDotShape(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  cellW: number,
  cellH: number,
  shape: PixelDotShape
): void {
  if (shape === 'round') {
    ctx.beginPath();
    ctx.arc(px + cellW / 2, py + cellH / 2, Math.min(cellW, cellH) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (shape === 'squircle') {
    const inset = Math.min(cellW, cellH) * 0.04;
    const rw = Math.max(1, cellW - inset * 2);
    const rh = Math.max(1, cellH - inset * 2);
    const cr = Math.min(rw, rh) * 0.28;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(px + inset, py + inset, rw, rh, cr);
    } else {
      const r = Math.min(cr, rw / 2, rh / 2);
      const sx = px + inset;
      const sy = py + inset;
      ctx.moveTo(sx + r, sy);
      ctx.lineTo(sx + rw - r, sy);
      ctx.arcTo(sx + rw, sy, sx + rw, sy + r, r);
      ctx.lineTo(sx + rw, sy + rh - r);
      ctx.arcTo(sx + rw, sy + rh, sx + rw - r, sy + rh, r);
      ctx.lineTo(sx + r, sy + rh);
      ctx.arcTo(sx, sy + rh, sx, sy + rh - r, r);
      ctx.lineTo(sx, sy + r);
      ctx.arcTo(sx, sy, sx + r, sy, r);
      ctx.closePath();
    }
    ctx.fill();
  } else if (shape === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(px + cellW / 2, py);
    ctx.lineTo(px + cellW, py + cellH / 2);
    ctx.lineTo(px + cellW / 2, py + cellH);
    ctx.lineTo(px, py + cellH / 2);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillRect(px, py, cellW, cellH);
  }
}

/**
 * Fit a content rectangle (e.g. uploaded trace image) inside a container while preserving aspect ratio.
 */
export function fitRectWithAspect(
  containerW: number,
  containerH: number,
  contentW: number,
  contentH: number,
  scale: number = 1
): { x: number; y: number; w: number; h: number } {
  const safeW = contentW > 0 ? contentW : containerW;
  const safeH = contentH > 0 ? contentH : containerH;
  const boxW = containerW * scale;
  const boxH = containerH * scale;
  const contentAspect = safeW / Math.max(1e-6, safeH);
  const boxAspect = boxW / Math.max(1e-6, boxH);
  let drawW = boxW;
  let drawH = boxH;
  if (contentAspect > boxAspect) {
    drawH = boxW / contentAspect;
  } else {
    drawW = boxH * contentAspect;
  }
  return {
    x: (containerW - drawW) / 2,
    y: (containerH - drawH) / 2,
    w: drawW,
    h: drawH,
  };
}

