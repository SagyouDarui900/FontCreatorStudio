import { Point } from '../types';
import { resolveBaselineY } from './font/constants';

export const SHEET_WIDTH = 1240;
export const SHEET_HEIGHT = 1754;
export const DEFAULT_SHEET_COLS = 5;
export const DEFAULT_SHEET_ROWS = 6;
export const CELLS_PER_SHEET = DEFAULT_SHEET_COLS * DEFAULT_SHEET_ROWS;
export const CELL_INNER_GUIDE_PAD_RATIO = 0.12;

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

/**
 * Compute target EM-box rectangle matching the cropped cell canvas `(0..cellPx)` so that
 * characters preserve relative size, stroke balance, and baseline alignment across cells.
 * Specifically, the inner dotted body guide (`12% .. 88%` of `drawSize`) aligns to
 * `[baselineY * 0.15 .. baselineY]`, leaving room below `baselineY` for descenders.
 */
export function computeCellFitCanvasRect(
  unitsPerEm: number = 1000,
  ascender?: number,
  cropInsetPct: number = 0.04
): { x: number; y: number; width: number; height: number } {
  const upm = Number.isFinite(unitsPerEm) && unitsPerEm > 0 ? unitsPerEm : 1000;
  const baselineY = resolveBaselineY(ascender, upm);
  const padRatio = CELL_INNER_GUIDE_PAD_RATIO;
  const innerSpanRatio = 1 - padRatio * 2; // 0.76
  const bodyTop = baselineY * 0.15;
  const fullSpan = Math.min((baselineY - bodyTop) / innerSpanRatio, upm * 0.94);
  const fullLeft = (upm - fullSpan) / 2;
  const fullTop = baselineY - (1 - padRatio) * fullSpan;

  const croppedScale = Math.max(0.1, 1 - cropInsetPct * 2);
  return {
    x: fullLeft + fullSpan * cropInsetPct,
    y: fullTop + fullSpan * cropInsetPct,
    width: fullSpan * croppedScale,
    height: fullSpan * croppedScale,
  };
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
export type HandwritingGuidePattern = 'cross' | 'jiugong' | 'none';

export function renderHandwritingSheetCanvas(
  chars: string[],
  options: {
    title?: string;
    pageIndex?: number;
    totalPages?: number;
    cols?: number;
    rows?: number;
    guidePattern?: HandwritingGuidePattern;
    showTraceChar?: boolean;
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

    // Light cyan outer frame (dropped cleanly by cyan/luminance ink detection)
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 2;
    ctx.strokeRect(cell.drawX, cell.drawY, cell.drawSize, cell.drawSize);

    // Inner safe box guide + center / jiugong guides + optional cyan trace character
    const guidePattern = options.guidePattern ?? 'cross';
    const pad = cell.drawSize * CELL_INNER_GUIDE_PAD_RATIO;
    if (guidePattern !== 'none') {
      ctx.save();
      ctx.strokeStyle = '#bfdbfe';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 5]);
      ctx.strokeRect(cell.drawX + pad, cell.drawY + pad, cell.drawSize - pad * 2, cell.drawSize - pad * 2);

      ctx.beginPath();
      if (guidePattern === 'jiugong') {
        const innerSize = cell.drawSize - pad * 2;
        for (const ratio of [1 / 3, 2 / 3]) {
          const xPos = cell.drawX + pad + innerSize * ratio;
          const yPos = cell.drawY + pad + innerSize * ratio;
          ctx.moveTo(xPos, cell.drawY);
          ctx.lineTo(xPos, cell.drawY + cell.drawSize);
          ctx.moveTo(cell.drawX, yPos);
          ctx.lineTo(cell.drawX + cell.drawSize, yPos);
        }
      } else {
        ctx.moveTo(cell.drawX + cell.drawSize / 2, cell.drawY);
        ctx.lineTo(cell.drawX + cell.drawSize / 2, cell.drawY + cell.drawSize);
        ctx.moveTo(cell.drawX, cell.drawY + cell.drawSize / 2);
        ctx.lineTo(cell.drawX + cell.drawSize, cell.drawY + cell.drawSize / 2);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (options.showTraceChar) {
      // Drawn in pale cyan (#cfe2fe) so ink detection cleanly strips it out
      ctx.save();
      ctx.fillStyle = '#cfe2fe';
      ctx.font = `${Math.round((cell.drawSize - pad * 2) * 0.88)}px "Hiragino Sans", "Noto Sans JP", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch, cell.drawX + cell.drawSize / 2, cell.drawY + cell.drawSize / 2);
      ctx.restore();
    }
  });

  return canvas;
}

/**
 * Rotate a canvas clockwise by 90 degrees.
 */
export function rotateCanvas90Clockwise(sourceCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const rotated = document.createElement('canvas');
  rotated.width = sourceCanvas.height;
  rotated.height = sourceCanvas.width;
  const ctx = rotated.getContext('2d', { willReadFrequently: true });
  if (!ctx) return sourceCanvas;
  ctx.translate(rotated.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(sourceCanvas, 0, 0);
  return rotated;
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
  const safeImageUrlRe = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i;
  const pagesHtml = pngDataUrls
    .map((url, i) => {
      const trimmedUrl = typeof url === 'string' ? url.trim() : '';
      if (!safeImageUrlRe.test(trimmedUrl)) return '';
      return `<div class="page"><img src="${esc(trimmedUrl)}" alt="${esc(title)} ${i + 1}" /></div>`;
    })
    .filter(Boolean)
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
