import { PathContour, Point } from '../types';
import { vectorizeImage } from './imageVectorizer';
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

/**
 * Detect the 4 black corner fiducial markers in a scanned image via connected-component
 * square-blob analysis so title text, cell headers, and handwritten ink do not skew centroids.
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

  const minDim = Math.min(width, height);
  const step = Math.max(1, Math.floor(minDim / 450));
  const rx = Math.round(width * 0.25);
  const ry = Math.round(height * 0.22);

  const findCornerMarkerBlob = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    cornerTarget: Point
  ): Point | null => {
    const startX = Math.max(0, Math.floor(x0));
    const startY = Math.max(0, Math.floor(y0));
    const endX = Math.min(width, Math.ceil(x1));
    const endY = Math.min(height, Math.ceil(y1));
    const gw = Math.floor((endX - startX) / step);
    const gh = Math.floor((endY - startY) / step);
    if (gw < 4 || gh < 4) return null;

    // Build luminance histogram in corner region to adapt to slightly dimmed phone photos
    const hist = new Int32Array(256);
    let sampleCount = 0;
    for (let gy = 0; gy < gh; gy++) {
      const py = startY + gy * step;
      for (let gx = 0; gx < gw; gx++) {
        const px = startX + gx * step;
        const idx = (py * width + px) * 4;
        if (data[idx + 3] < 128) continue;
        const lum = Math.round(0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]);
        hist[lum]++;
        sampleCount++;
      }
    }
    if (sampleCount === 0) return null;

    let acc = 0;
    let paperLum = 255;
    const targetRank = Math.floor(sampleCount * 0.85);
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= targetRank) {
        paperLum = v;
        break;
      }
    }
    const darkThreshold = Math.min(135, Math.max(85, Math.round(paperLum * 0.55)));

    const isDarkNeutral = (px: number, py: number): boolean => {
      const idx = (py * width + px) * 4;
      const a = data[idx + 3];
      if (a < 128) return false;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      if (spread > 60) return false;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      return lum < darkThreshold;
    };

    const mask = new Uint8Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) {
      const py = startY + gy * step;
      for (let gx = 0; gx < gw; gx++) {
        if (isDarkNeutral(startX + gx * step, py)) {
          mask[gy * gw + gx] = 1;
        }
      }
    }

    const visited = new Uint8Array(gw * gh);
    const queue = new Int32Array(gw * gh);
    const regionDiag = Math.max(1, Math.hypot(rx, ry));
    const minMarkerPx = minDim * 0.012;
    const maxMarkerPx = minDim * 0.12;

    let bestScore = -Infinity;
    let bestBox: { minX: number; minY: number; maxX: number; maxY: number } | null = null;

    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        const startIdx = gy * gw + gx;
        if (!mask[startIdx] || visited[startIdx]) continue;

        let head = 0;
        let tail = 0;
        queue[tail++] = startIdx;
        visited[startIdx] = 1;

        let count = 0;
        let minGx = gx;
        let maxGx = gx;
        let minGy = gy;
        let maxGy = gy;
        let sumGx = 0;
        let sumGy = 0;

        while (head < tail) {
          const curr = queue[head++];
          const cx = curr % gw;
          const cy = Math.floor(curr / gw);
          count++;
          sumGx += cx;
          sumGy += cy;
          if (cx < minGx) minGx = cx;
          if (cx > maxGx) maxGx = cx;
          if (cy < minGy) minGy = cy;
          if (cy > maxGy) maxGy = cy;

          const neighbors = [
            cx > 0 ? curr - 1 : -1,
            cx + 1 < gw ? curr + 1 : -1,
            cy > 0 ? curr - gw : -1,
            cy + 1 < gh ? curr + gw : -1,
          ];
          for (const nb of neighbors) {
            if (nb >= 0 && mask[nb] && !visited[nb]) {
              visited[nb] = 1;
              queue[tail++] = nb;
            }
          }
        }

        if (count < 6) continue;
        const bwPx = (maxGx - minGx + 1) * step;
        const bhPx = (maxGy - minGy + 1) * step;
        if (bwPx < minMarkerPx || bhPx < minMarkerPx) continue;
        if (bwPx > maxMarkerPx || bhPx > maxMarkerPx) continue;

        const aspect = Math.max(bwPx, bhPx) / Math.max(1, Math.min(bwPx, bhPx));
        if (aspect > 1.85) continue;

        const fillRatio = (count * step * step) / (bwPx * bhPx);
        if (fillRatio < 0.48) continue;

        const centroidX = startX + (sumGx / count) * step;
        const centroidY = startY + (sumGy / count) * step;
        const dist = Math.hypot(centroidX - cornerTarget.x, centroidY - cornerTarget.y);
        const score = fillRatio * 2.2 + (1 / aspect) * 1.1 - (dist / regionDiag) * 2.6;

        if (score > bestScore) {
          bestScore = score;
          bestBox = {
            minX: Math.max(startX, startX + minGx * step - step),
            minY: Math.max(startY, startY + minGy * step - step),
            maxX: Math.min(endX - 1, startX + (maxGx + 1) * step + step),
            maxY: Math.min(endY - 1, startY + (maxGy + 1) * step + step),
          };
        }
      }
    }

    if (!bestBox) return null;

    // Refine centroid at 1px precision within ONLY the selected marker bounding box
    let sumX = 0;
    let sumY = 0;
    let fineCount = 0;
    for (let py = bestBox.minY; py <= bestBox.maxY; py++) {
      for (let px = bestBox.minX; px <= bestBox.maxX; px++) {
        if (isDarkNeutral(px, py)) {
          sumX += px;
          sumY += py;
          fineCount++;
        }
      }
    }

    if (fineCount === 0) return null;
    return { x: sumX / fineCount, y: sumY / fineCount };
  };

  const tl = findCornerMarkerBlob(0, 0, rx, ry, { x: 0, y: 0 });
  const tr = findCornerMarkerBlob(width - rx, 0, width, ry, { x: width, y: 0 });
  const br = findCornerMarkerBlob(width - rx, height - ry, width, height, { x: width, y: height });
  const bl = findCornerMarkerBlob(0, height - ry, rx, height, { x: 0, y: height });

  if (tl && tr && br && bl) {
    // Sanity check: quad must span a realistic upright page fraction without inverted corners
    const topW = tr.x - tl.x;
    const botW = br.x - bl.x;
    const leftH = bl.y - tl.y;
    const rightH = br.y - tr.y;
    if (
      topW > width * 0.4 &&
      botW > width * 0.4 &&
      leftH > height * 0.4 &&
      rightH > height * 0.4
    ) {
      return {
        quad: { tl, tr, br, bl },
        detected: true,
      };
    }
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
 * normalize lighting against local cell paper luminance, and vectorize directly from the
 * canvas while preserving character scale and baseline placement.
 */
export async function sliceAndVectorizeSheet(
  sourceCanvas: HTMLCanvasElement,
  quad: SheetQuad,
  chars: string[],
  options: {
    cols?: number;
    rows?: number;
    threshold?: number;
    contrast?: number;
    minArea?: number;
    unitsPerEm?: number;
    ascender?: number;
    smoothness?: number;
    cropInsetPct?: number;
    onProgress?: (done: number, total: number) => void;
  } = {}
): Promise<SlicedHandwritingCell[]> {
  const cols = options.cols ?? DEFAULT_SHEET_COLS;
  const rows = options.rows ?? DEFAULT_SHEET_ROWS;
  const threshold = options.threshold ?? 160;
  const contrast =
    typeof options.contrast === 'number' && Number.isFinite(options.contrast)
      ? Math.max(0.5, Math.min(2.5, options.contrast))
      : 1.0;
  const minArea =
    typeof options.minArea === 'number' && Number.isFinite(options.minArea)
      ? Math.max(2, Math.min(40, Math.round(options.minArea)))
      : 10;
  const upm = options.unitsPerEm ?? 1000;
  const smoothness = options.smoothness ?? 1.2;
  const cropInsetPct = options.cropInsetPct ?? 0.04;
  const layout = computeHandwritingSheetLayout(cols, rows);
  const fitCanvasRect = computeCellFitCanvasRect(upm, options.ascender, cropInsetPct);

  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) return [];
  const srcImage = srcCtx.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
  const srcData = srcImage.data;
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;

  const cellPx = 220;
  const totalPixels = cellPx * cellPx;
  const cellLums = new Uint8Array(totalPixels);
  const hist = new Int32Array(256);
  const workCanvas = document.createElement('canvas');
  workCanvas.width = cellPx;
  workCanvas.height = cellPx;
  const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!wCtx) return [];
  const out = wCtx.createImageData(cellPx, cellPx);
  const outData = out.data;

  const activeCells = layout.cells.filter((c) => Boolean(chars[c.index]));
  const totalCells = activeCells.length;
  const results: SlicedHandwritingCell[] = [];

  for (let i = 0; i < totalCells; i++) {
    const cell = activeCells[i];
    const ch = chars[cell.index];
    const unicode = ch.codePointAt(0) ?? 0;

    // Yield periodically to keep browser UI responsive during 30-cell vectorization
    if (i > 0 && i % 5 === 0) {
      options.onProgress?.(i, totalCells);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    hist.fill(0);

    const u0 = cell.nx + cell.nw * cropInsetPct;
    const v0 = cell.ny + cell.nh * cropInsetPct;
    const uw = cell.nw * (1 - cropInsetPct * 2);
    const vh = cell.nh * (1 - cropInsetPct * 2);

    // Pass 1: sample pixels, strip cyan/blue guide lines, and gather cell brightness histogram
    let pIdx = 0;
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

        // Drop pale cyan/blue guide lines even under slightly dimmed/warm indoor lighting
        const isCyanGuide = b - r > 18 && g > 110 && b > 125 && g >= r - 5;
        const lum = isCyanGuide ? 255 : Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        cellLums[pIdx++] = lum;
        hist[lum]++;
      }
    }

    // Adaptive local paper white reference (85th percentile luminance)
    let acc = 0;
    let paperLum = 255;
    const paperRank = Math.floor(totalPixels * 0.85);
    for (let lv = 0; lv < 256; lv++) {
      acc += hist[lv];
      if (acc >= paperRank) {
        paperLum = lv;
        break;
      }
    }
    const effectiveThreshold =
      paperLum >= 120 ? Math.round(threshold * (paperLum / 255)) : threshold;

    // Pass 2: apply contrast around local mid-tone and binarize into workCanvas ImageData
    const contrastPivot = paperLum >= 120 ? paperLum * 0.72 : 128;
    let inkPixels = 0;
    for (let k = 0; k < totalPixels; k++) {
      const rawLum = cellLums[k];
      const adjustedLum =
        contrast === 1.0
          ? rawLum
          : Math.max(0, Math.min(255, contrastPivot + (rawLum - contrastPivot) * contrast));
      const isInk = adjustedLum < effectiveThreshold;
      if (isInk) inkPixels++;
      const dIdx = k * 4;
      const val = isInk ? 0 : 255;
      outData[dIdx] = val;
      outData[dIdx + 1] = val;
      outData[dIdx + 2] = val;
      outData[dIdx + 3] = 255;
    }

    const inkRatio = inkPixels / totalPixels;

    if (inkRatio < 0.002) {
      results.push({
        index: cell.index,
        char: ch,
        unicode,
        previewDataUrl: '',
        contours: [],
        nodeCount: 0,
        inkRatio,
        isEmpty: true,
      });
      continue;
    }

    wCtx.putImageData(out, 0, 0);

    try {
      const vec = await vectorizeImage(workCanvas, {
        threshold: 140,
        contrast: 1.0,
        brightness: 0,
        invert: false,
        smoothing: smoothness,
        minArea,
        unitsPerEm: upm,
        fitCanvasRect,
      });
      const nodeCount = vec.contours.reduce((sum, c) => sum + (c.nodes?.length ?? 0), 0);
      results.push({
        index: cell.index,
        char: ch,
        unicode,
        previewDataUrl: '',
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
        previewDataUrl: '',
        contours: [],
        nodeCount: 0,
        inkRatio,
        isEmpty: true,
      });
    }
  }

  options.onProgress?.(totalCells, totalCells);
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
