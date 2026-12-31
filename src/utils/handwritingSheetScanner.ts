import { PathContour, Point } from '../types';
import { vectorizeImage } from './imageVectorizer';
import {
  DEFAULT_SHEET_COLS,
  DEFAULT_SHEET_ROWS,
  SheetQuad,
  computeCellFitCanvasRect,
  computeHandwritingSheetLayout,
  mapQuadPoint,
} from './handwritingSheetLayout';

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
