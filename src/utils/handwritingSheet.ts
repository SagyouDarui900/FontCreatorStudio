import { PathContour, Point } from '../types';
import { vectorizeImage } from './imageVectorizer';

export const SHEET_WIDTH = 1240;
export const SHEET_HEIGHT = 1754;
export const DEFAULT_SHEET_COLS = 5;
export const DEFAULT_SHEET_ROWS = 6;
export const CELLS_PER_SHEET = DEFAULT_SHEET_COLS * DEFAULT_SHEET_ROWS;

export interface SheetQuad {
  tl: Point;
  tr: Point;
  br: Point;
  bl: Point;
}

export interface SheetCellRect {
  index: number;
  row: number;
  col: number;
  /** Normalized 0..1 coordinates inside the 4-corner marker quad */
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  /** Sheet pixel coordinates */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Drawing box (excluding label header above the square) */
  drawX: number;
  drawY: number;
  drawSize: number;
}

export interface HandwritingSheetLayout {
  width: number;
  height: number;
  cols: number;
  rows: number;
  markerMargin: number;
  markerSize: number;
  /** Canonical quad centers of the 4 corner fiducial markers in sheet coordinates */
  markerCenters: SheetQuad;
  cells: SheetCellRect[];
}

export interface HandwritingSheetPreset {
  id: string;
  label: string;
  chars: string;
}

export const HANDWRITING_SHEET_PRESETS: HandwritingSheetPreset[] = [
  { id: 'hiragana_basic', label: 'ひらがな 清音 (46字)', chars: 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん' },
  { id: 'hiragana_extra', label: 'ひらがな 濁音・小書き', chars: 'がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽぁぃぅぇぉゃゅょっゎ' },
  { id: 'katakana_basic', label: 'カタカナ 清音 (46字)', chars: 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン' },
  { id: 'latin_upper', label: '英大文字 A-Z', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
  { id: 'latin_lower', label: '英小文字 a-z', chars: 'abcdefghijklmnopqrstuvwxyz' },
  { id: 'digits_punct', label: '数字・基本記号', chars: '0123456789、。！？ー・〜「」（）.,!?' },
];

export function computeHandwritingSheetLayout(
  cols: number = DEFAULT_SHEET_COLS,
  rows: number = DEFAULT_SHEET_ROWS
): HandwritingSheetLayout {
  const width = SHEET_WIDTH;
  const height = SHEET_HEIGHT;
  const markerMargin = 62;
  const markerSize = 44;

  const markerCenters: SheetQuad = {
    tl: { x: markerMargin, y: markerMargin },
    tr: { x: width - markerMargin, y: markerMargin },
    br: { x: width - markerMargin, y: height - markerMargin },
    bl: { x: markerMargin, y: height - markerMargin },
  };

  const quadW = markerCenters.tr.x - markerCenters.tl.x;
  const quadH = markerCenters.bl.y - markerCenters.tl.y;

  const innerPadX = 36;
  const headerTopPad = 116;
  const innerPadBottom = 30;
  const areaX = markerCenters.tl.x + innerPadX;
  const areaY = markerCenters.tl.y + headerTopPad;
  const areaW = quadW - innerPadX * 2;
  const areaH = quadH - headerTopPad - innerPadBottom;

  const gapX = 22;
  const gapY = 20;
  const cellW = (areaW - gapX * (cols - 1)) / cols;
  const cellH = (areaH - gapY * (rows - 1)) / rows;
  const labelBand = 34;
  const drawSize = Math.min(cellW - 8, cellH - labelBand - 8);

  const cells: SheetCellRect[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const index = row * cols + col;
      const x = areaX + col * (cellW + gapX);
      const y = areaY + row * (cellH + gapY);
      const drawX = x + (cellW - drawSize) / 2;
      const drawY = y + labelBand + (cellH - labelBand - drawSize) / 2;
      cells.push({
        index,
        row,
        col,
        nx: (drawX - markerCenters.tl.x) / quadW,
        ny: (drawY - markerCenters.tl.y) / quadH,
        nw: drawSize / quadW,
        nh: drawSize / quadH,
        x,
        y,
        w: cellW,
        h: cellH,
        drawX,
        drawY,
        drawSize,
      });
    }
  }

  return { width, height, cols, rows, markerMargin, markerSize, markerCenters, cells };
}

export function normalizeSheetChars(input: string): string[] {
  const seen = new Set<string>();
  const chars: string[] = [];
  for (const ch of Array.from(input)) {
    if (!ch || ch === '\n' || ch === '\r' || ch === '\t' || ch === ' ' || ch === '　') {
      continue;
    }
    if (seen.has(ch)) continue;
    seen.add(ch);
    chars.push(ch);
  }
  return chars;
}

export function splitCharsIntoPages(chars: string[], pageSize: number = CELLS_PER_SHEET): string[][] {
  if (chars.length === 0) return [];
  const pages: string[][] = [];
  for (let i = 0; i < chars.length; i += pageSize) {
    pages.push(chars.slice(i, i + pageSize));
  }
  return pages;
}

/**
 * Bilinear interpolation inside a quad (tl, tr, br, bl) for normalized coordinates (u, v) in [0, 1].
 */
export function mapQuadPoint(quad: SheetQuad, u: number, v: number): Point {
  const topX = quad.tl.x + (quad.tr.x - quad.tl.x) * u;
  const topY = quad.tl.y + (quad.tr.y - quad.tl.y) * u;
  const botX = quad.bl.x + (quad.br.x - quad.bl.x) * u;
  const botY = quad.bl.y + (quad.br.y - quad.bl.y) * u;
  return {
    x: topX + (botX - topX) * v,
    y: topY + (botY - topY) * v,
  };
}

/**
 * Render a single A4 printable handwriting sheet onto an HTMLCanvasElement.
 * Guide lines use pale cyan so red-channel / darkness thresholding during scan import ignores them.
 */
export function renderHandwritingSheetCanvas(
  chars: string[],
  options: {
    title?: string;
    pageIndex?: number;
    totalPages?: number;
    cols?: number;
    rows?: number;
  } = {}
): HTMLCanvasElement {
  const cols = options.cols ?? DEFAULT_SHEET_COLS;
  const rows = options.rows ?? DEFAULT_SHEET_ROWS;
  const layout = computeHandwritingSheetLayout(cols, rows);

  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // White paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, layout.width, layout.height);

  // 4 corner fiducial markers (solid black squares with small white center ring for clarity)
  const drawMarker = (cx: number, cy: number) => {
    const half = layout.markerSize / 2;
    ctx.fillStyle = '#000000';
    ctx.fillRect(cx - half, cy - half, layout.markerSize, layout.markerSize);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 5, cy - 5, 10, 10);
  };
  drawMarker(layout.markerCenters.tl.x, layout.markerCenters.tl.y);
  drawMarker(layout.markerCenters.tr.x, layout.markerCenters.tr.y);
  drawMarker(layout.markerCenters.br.x, layout.markerCenters.br.y);
  drawMarker(layout.markerCenters.bl.x, layout.markerCenters.bl.y);

  // Title header (positioned inside top margin, between markers)
  const title = options.title || '手書きフォント原稿シート';
  const pageText =
    options.totalPages && options.totalPages > 1
      ? ` (${(options.pageIndex ?? 0) + 1} / ${options.totalPages})`
      : '';
  ctx.fillStyle = '#1f2937';
  ctx.font = 'bold 28px "Hiragino Sans", "Noto Sans JP", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${title}${pageText}`, layout.markerCenters.tl.x + 56, layout.markerCenters.tl.y + 40);

  ctx.fillStyle = '#64748b';
  ctx.font = '15px "Hiragino Sans", "Noto Sans JP", sans-serif';
  ctx.fillText(
    '黒いペンで水色の枠内に記入してください（四隅の黒四角が入るようにスキャン・撮影）',
    layout.markerCenters.tl.x + 56,
    layout.markerCenters.tl.y + 74
  );

  // Cells
  layout.cells.forEach((cell) => {
    const ch = chars[cell.index];
    if (!ch) return;
    const codePoint = ch.codePointAt(0) ?? 0;
    const hex = `U+${codePoint.toString(16).toUpperCase().padStart(4, '0')}`;

    // Header label OUTSIDE the drawing box
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px "Hiragino Sans", "Noto Sans JP", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(ch, cell.drawX + 2, cell.drawY - 6);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '12px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(hex, cell.drawX + cell.drawSize - 2, cell.drawY - 8);

    // Light cyan outer frame (dropped cleanly by red-channel ink detection)
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 2;
    ctx.strokeRect(cell.drawX, cell.drawY, cell.drawSize, cell.drawSize);

    // Inner safe box guide (80% body guide)
    const pad = cell.drawSize * 0.12;
    ctx.save();
    ctx.strokeStyle = '#bfdbfe';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 5]);
    ctx.strokeRect(cell.drawX + pad, cell.drawY + pad, cell.drawSize - pad * 2, cell.drawSize - pad * 2);

    // Crosshair center lines
    ctx.beginPath();
    ctx.moveTo(cell.drawX + cell.drawSize / 2, cell.drawY);
    ctx.lineTo(cell.drawX + cell.drawSize / 2, cell.drawY + cell.drawSize);
    ctx.moveTo(cell.drawX, cell.drawY + cell.drawSize / 2);
    ctx.lineTo(cell.drawX + cell.drawSize, cell.drawY + cell.drawSize / 2);
    ctx.stroke();
    ctx.restore();
  });

  return canvas;
}

/**
 * Detect the 4 black corner fiducial markers in a scanned image.
 * Returns normalized-safe pixel coordinates in source image space, or falls back to inset defaults.
 */
export function detectCornerMarkers(imageData: ImageData): { quad: SheetQuad; detected: boolean } {
  const { width, height, data } = imageData;
  const defaultQuad: SheetQuad = {
    tl: { x: width * 0.05, y: height * 0.035 },
    tr: { x: width * 0.95, y: height * 0.035 },
    br: { x: width * 0.95, y: height * 0.965 },
    bl: { x: width * 0.05, y: height * 0.965 },
  };

  if (width < 100 || height < 100) {
    return { quad: defaultQuad, detected: false };
  }

  // Downsampled darkness scan per corner quadrant (outer 22% x 18%)
  const findCornerCentroid = (
    x0: number,
    y0: number,
    x1: number,
    y1: number
  ): { point: Point; count: number } | null => {
    const step = Math.max(1, Math.floor(Math.min(width, height) / 400));
    let sumX = 0;
    let sumY = 0;
    let count = 0;

    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(height, Math.floor(y1)); y += step) {
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(width, Math.floor(x1)); x += step) {
        const idx = (y * width + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const a = data[idx + 3];
        if (a < 128) continue;
        // Neutral dark ink/marker (ignore blue/cyan lines)
        if (r < 95 && g < 95 && b < 95) {
          sumX += x;
          sumY += y;
          count++;
        }
      }
    }

    if (count < 4) return null;
    return { point: { x: sumX / count, y: sumY / count }, count };
  };

  const rx = width * 0.22;
  const ry = height * 0.18;

  const tl = findCornerCentroid(0, 0, rx, ry);
  const tr = findCornerCentroid(width - rx, 0, width, ry);
  const br = findCornerCentroid(width - rx, height - ry, width, height);
  const bl = findCornerCentroid(0, height - ry, rx, height);

  if (tl && tr && br && bl) {
    return {
      quad: {
        tl: tl.point,
        tr: tr.point,
        br: br.point,
        bl: bl.point,
      },
      detected: true,
    };
  }

  return { quad: defaultQuad, detected: false };
}

export interface SlicedHandwritingCell {
  index: number;
  char: string;
  unicode: number;
  previewDataUrl: string;
  contours: PathContour[];
  nodeCount: number;
  inkRatio: number;
  isEmpty: boolean;
}

/**
 * Sample a cell region from source image using bilinear mapping, strip cyan guide lines,
 * and convert ink to vector contours using `vectorizeImage`.
 */
export async function sliceAndVectorizeSheet(
  sourceCanvas: HTMLCanvasElement,
  quad: SheetQuad,
  chars: string[],
  options: {
    cols?: number;
    rows?: number;
    threshold?: number;
    unitsPerEm?: number;
    smoothness?: number;
    cropInsetPct?: number;
  } = {}
): Promise<SlicedHandwritingCell[]> {
  const cols = options.cols ?? DEFAULT_SHEET_COLS;
  const rows = options.rows ?? DEFAULT_SHEET_ROWS;
  const threshold = options.threshold ?? 160;
  const upm = options.unitsPerEm ?? 1000;
  const smoothness = options.smoothness ?? 1.2;
  const cropInsetPct = options.cropInsetPct ?? 0.04;
  const layout = computeHandwritingSheetLayout(cols, rows);

  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) return [];
  const srcImage = srcCtx.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
  const srcData = srcImage.data;
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;

  const cellPx = 220;
  const results: SlicedHandwritingCell[] = [];

  for (const cell of layout.cells) {
    const ch = chars[cell.index];
    if (!ch) continue;
    const unicode = ch.codePointAt(0) ?? 0;

    const workCanvas = document.createElement('canvas');
    workCanvas.width = cellPx;
    workCanvas.height = cellPx;
    const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
    if (!wCtx) continue;
    const out = wCtx.createImageData(cellPx, cellPx);
    const outData = out.data;

    let inkPixels = 0;

    const u0 = cell.nx + cell.nw * cropInsetPct;
    const v0 = cell.ny + cell.nh * cropInsetPct;
    const uw = cell.nw * (1 - cropInsetPct * 2);
    const vh = cell.nh * (1 - cropInsetPct * 2);

    for (let py = 0; py < cellPx; py++) {
      const v = v0 + (py / (cellPx - 1)) * vh;
      for (let px = 0; px < cellPx; px++) {
        const u = u0 + (px / (cellPx - 1)) * uw;
        const pt = mapQuadPoint(quad, u, v);
        const sx = Math.max(0, Math.min(sw - 1, Math.round(pt.x)));
        const sy = Math.max(0, Math.min(sh - 1, Math.round(pt.y)));
        const sIdx = (sy * sw + sx) * 4;
        const r = srcData[sIdx];
        const g = srcData[sIdx + 1];
        const b = srcData[sIdx + 2];

        // Drop pale cyan/blue guide lines cleanly (blue significantly brighter than red)
        const isCyanGuide = b - r > 22 && g > 140;
        const lum = isCyanGuide ? 255 : Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        const isInk = lum < threshold;
        if (isInk) inkPixels++;

        const dIdx = (py * cellPx + px) * 4;
        const val = isInk ? 0 : 255;
        outData[dIdx] = val;
        outData[dIdx + 1] = val;
        outData[dIdx + 2] = val;
        outData[dIdx + 3] = 255;
      }
    }

    wCtx.putImageData(out, 0, 0);
    const inkRatio = inkPixels / (cellPx * cellPx);
    const previewDataUrl = workCanvas.toDataURL('image/png');

    if (inkRatio < 0.002) {
      results.push({
        index: cell.index,
        char: ch,
        unicode,
        previewDataUrl,
        contours: [],
        nodeCount: 0,
        inkRatio,
        isEmpty: true,
      });
      continue;
    }

    try {
      const vec = await vectorizeImage(previewDataUrl, {
        threshold: 140,
        invert: false,
        smoothing: smoothness,
        minArea: 6,
        fitMargin: Math.round(upm * 0.08),
        unitsPerEm: upm,
      });
      const nodeCount = vec.contours.reduce((sum, c) => sum + (c.nodes?.length ?? 0), 0);
      results.push({
        index: cell.index,
        char: ch,
        unicode,
        previewDataUrl,
        contours: vec.contours,
        nodeCount,
        inkRatio,
        isEmpty: vec.contours.length === 0,
      });
    } catch {
      results.push({
        index: cell.index,
        char: ch,
        unicode,
        previewDataUrl,
        contours: [],
        nodeCount: 0,
        inkRatio,
        isEmpty: true,
      });
    }
  }

  return results;
}

export function buildPrintableSheetHtml(
  pngDataUrls: string[],
  title: string
): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const pagesHtml = pngDataUrls
    .map(
      (url, i) =>
        `<div class="page"><img src="${url}" alt="${esc(title)} ${i + 1}" /></div>`
    )
    .join('\n');
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8" />
<title>${esc(title)}</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  html, body { margin: 0; padding: 0; background: #fff; }
  .page { width: 210mm; height: 297mm; page-break-after: always; display: flex; align-items: center; justify-content: center; overflow: hidden; }
  .page:last-child { page-break-after: auto; }
  .page img { width: 100%; height: 100%; object-fit: contain; display: block; }
  @media screen {
    body { background: #e5e7eb; padding: 16px; display: flex; flex-direction: column; align-items: center; gap: 16px; }
    .page { box-shadow: 0 4px 24px rgba(0,0,0,0.18); background: #fff; }
  }
</style>
</head>
<body>
${pagesHtml}
</body>
</html>`;
}
