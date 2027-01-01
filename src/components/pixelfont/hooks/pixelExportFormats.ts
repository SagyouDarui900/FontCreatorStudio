import JSZip from 'jszip';
import {
  downloadBlob,
  downloadUrl,
  reduceScaleToFitCanvasArea,
  fitsCanvasArea,
  MAX_CANVAS_AREA_PX,
} from '../../../utils/download';
import { FontProject, GlyphData, PixelDotShape } from '../../../types';
import {
  rasterizeGlyphToPixelGrid,
  resamplePixelGrid,
  normalizePixelGrid,
  drawPixelDotShape,
} from '../../../utils/pixelFontUtils';
import { charFromCodePoint, codePointFallbackLabel } from '../pixelCodePoints';

type ToastFn = (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;

function getGlyphBitmapAtStudioSize(
  g: GlyphData,
  project: FontProject,
  gridWidth: number,
  gridHeight: number
): Uint8Array {
  if (g.pixelData && g.pixelData.data && g.pixelData.data.length > 0) {
    const pw = g.pixelData.width || gridWidth;
    const ph = g.pixelData.height || gridHeight;
    const normalized = normalizePixelGrid(g.pixelData.data);
    return pw === gridWidth && ph === gridHeight && normalized.length === gridWidth * gridHeight
      ? normalized
      : resamplePixelGrid(normalized, pw, ph, gridWidth, gridHeight);
  }
  return rasterizeGlyphToPixelGrid(
    g,
    gridWidth,
    gridHeight,
    project.metadata.unitsPerEm || 1000,
    project.metadata.ascender ?? 800,
    project.metadata.descender ?? -200
  );
}

export function exportSinglePixelPng(params: {
  activeGrid: Uint8Array;
  gridWidth: number;
  gridHeight: number;
  pngScale: number;
  dotShape: PixelDotShape;
  currentUnicode: number;
  currentGlyph: GlyphData;
  onShowToast: ToastFn;
}): void {
  const { activeGrid, gridWidth, gridHeight, pngScale, dotShape, currentUnicode, currentGlyph, onShowToast } = params;
  const requestedScale = Math.max(1, Math.min(32, pngScale || 8));
  // 2-6(a): a 128x128 grid at 32x is exactly 4096x4096, i.e. the canvas
  // area limit; lower the scale instead of producing an oversized canvas.
  const scale = reduceScaleToFitCanvasArea(gridWidth, gridHeight, requestedScale);
  const outW = gridWidth * scale;
  const outH = gridHeight * scale;
  const offCanvas = document.createElement('canvas');
  offCanvas.width = outW;
  offCanvas.height = outH;
  const oCtx = offCanvas.getContext('2d');
  if (!oCtx) return;

  oCtx.clearRect(0, 0, outW, outH);
  oCtx.fillStyle = '#000000';
  for (let gy = 0; gy < gridHeight; gy++) {
    for (let gx = 0; gx < gridWidth; gx++) {
      if (activeGrid[gy * gridWidth + gx] === 1) {
        drawPixelDotShape(oCtx, gx * scale, gy * scale, scale, scale, dotShape);
      }
    }
  }

  const codeHex = (currentUnicode || 0).toString(16).toUpperCase().padStart(4, '0');
  const safeChar = (currentGlyph.char || '').replace(/[\\/:*?"<>|\s]/g, '') || `U_${codeHex}`;
  let url: string;
  try {
    url = offCanvas.toDataURL('image/png');
  } catch {
    onShowToast('PNG画像の生成に失敗しました。グリッドサイズまたは倍率を下げてください。', 'error');
    return;
  }
  downloadUrl(url, `pixel_${safeChar}_U${codeHex}_${gridWidth}x${gridHeight}_x${scale}.png`);
  const scaleNote = scale < requestedScale ? `（Canvasの面積上限のため倍率を${requestedScale}倍から${scale}倍に下げました）` : '';
  onShowToast(`「${currentGlyph.char}」の単体PNG画像 (${outW}×${outH}、${scale}倍) をダウンロードしました${scaleNote}`, 'success');
}

export async function exportPixelSpritesheetZip(params: {
  project: FontProject;
  effectiveGlyphs: Record<number, GlyphData>;
  gridWidth: number;
  gridHeight: number;
  pngScale: number;
  dotShape: PixelDotShape;
  onShowToast: ToastFn;
}): Promise<void> {
  const { project, effectiveGlyphs, gridWidth, gridHeight, pngScale, dotShape, onShowToast } = params;
  const entries = (Object.entries(effectiveGlyphs) as [string, GlyphData][])
    .filter(
      ([_, g]) => (g.pixelData && g.pixelData.data.some((d) => d === 1)) || (g.contours && g.contours.length > 0)
    )
    .sort(([a], [b]) => parseInt(a, 10) - parseInt(b, 10));

  if (entries.length === 0) {
    onShowToast('作成済みのドット文字がありません', 'warning');
    return;
  }

  const cols = Math.ceil(Math.sqrt(entries.length));
  const rows = Math.ceil(entries.length / cols);
  const requestedCellScale = dotShape === 'square' ? 1 : Math.max(4, Math.min(16, pngScale || 8));
  // 2-6(a): lower the cell scale instead of producing a sheet past the
  // canvas area limit (16,777,216 px).
  const cellScale = reduceScaleToFitCanvasArea(cols * gridWidth, rows * gridHeight, requestedCellScale);
  if (!fitsCanvasArea(cols * gridWidth, rows * gridHeight, cellScale)) {
    onShowToast(
      `スプライトシートがCanvasの面積上限（${MAX_CANVAS_AREA_PX.toLocaleString()}px）を超えるため出力できません。収録文字数を減らすか、グリッドサイズを小さくしてください。`,
      'error'
    );
    return;
  }
  const cellBoxW = gridWidth * cellScale;
  const cellBoxH = gridHeight * cellScale;
  const sheetCanvas = document.createElement('canvas');
  sheetCanvas.width = cols * cellBoxW;
  sheetCanvas.height = rows * cellBoxH;
  const sCtx = sheetCanvas.getContext('2d');
  if (!sCtx) return;

  sCtx.clearRect(0, 0, sheetCanvas.width, sheetCanvas.height);
  const atlasJson: Record<string, { char: string; unicode: number; x: number; y: number; w: number; h: number }> = {};

  entries.forEach(([uStr, g], idx) => {
    const u = parseInt(uStr, 10);
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const startX = col * cellBoxW;
    const startY = row * cellBoxH;

    const gGrid = getGlyphBitmapAtStudioSize(g, project, gridWidth, gridHeight);
    const glyphShape = g.pixelData?.shape || dotShape;

    sCtx.fillStyle = '#ffffff';
    for (let gy = 0; gy < gridHeight; gy++) {
      for (let gx = 0; gx < gridWidth; gx++) {
        if (gGrid[gy * gridWidth + gx] === 1) {
          drawPixelDotShape(
            sCtx,
            startX + gx * cellScale,
            startY + gy * cellScale,
            cellScale,
            cellScale,
            cellScale === 1 ? 'square' : glyphShape
          );
        }
      }
    }

    const keyChar = g.char || charFromCodePoint(u) || codePointFallbackLabel(u);
    atlasJson[keyChar] = {
      char: keyChar,
      unicode: Number.isInteger(u) ? u : 0,
      x: startX,
      y: startY,
      w: cellBoxW,
      h: cellBoxH,
    };
  });

  const safeFileBase = (project.name || 'pixel_font').replace(/[\\/:*?"<>|]/g, '_');
  let pngUrl: string;
  try {
    pngUrl = sheetCanvas.toDataURL('image/png');
  } catch {
    onShowToast('スプライトシート画像の生成に失敗しました。収録文字数またはグリッドサイズを減らしてください。', 'error');
    return;
  }

  const pngName = `${safeFileBase}_spritesheet_${gridWidth}x${gridHeight}.png`;
  const zip = new JSZip();
  zip.file(pngName, pngUrl.slice(pngUrl.indexOf(',') + 1), { base64: true });
  zip.file(
    `${safeFileBase}_atlas.json`,
    JSON.stringify({ fontName: project.name, gridWidth, gridHeight, dotShape, cellScale, glyphs: atlasJson }, null, 2)
  );
  let zipBlob: Blob;
  try {
    zipBlob = await zip.generateAsync({ type: 'blob' });
  } catch {
    onShowToast('スプライトシートのZIP生成に失敗しました', 'error');
    return;
  }
  downloadBlob(zipBlob, `${safeFileBase}_spritesheet_${gridWidth}x${gridHeight}.zip`);

  const scaleNote = cellScale < requestedCellScale ? `（Canvasの面積上限のためセル倍率を${requestedCellScale}倍から${cellScale}倍に下げました）` : '';
  onShowToast(`全 ${entries.length} 文字のスプライトシート (PNG + atlas.json をZIPにまとめて) を出力しました${scaleNote}`, 'success');
}

export function exportPixelCHeader(params: {
  project: FontProject;
  effectiveGlyphs: Record<number, GlyphData>;
  gridWidth: number;
  gridHeight: number;
  onShowToast: ToastFn;
}): void {
  const { project, effectiveGlyphs, gridWidth, gridHeight, onShowToast } = params;
  const entries = (Object.entries(effectiveGlyphs) as [string, GlyphData][])
    .filter(
      ([_, g]) => (g.pixelData && g.pixelData.data.some((d) => d === 1)) || (g.contours && g.contours.length > 0)
    )
    .sort(([a], [b]) => parseInt(a, 10) - parseInt(b, 10));

  if (entries.length === 0) {
    onShowToast('作成済みのドット文字がありません', 'warning');
    return;
  }

  const macroId =
    (project.name || 'FONT')
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, '_')
      .replace(/^_+|_+$/g, '') || 'FONT';

  let code = `// Pixel Font: ${project.name || 'PixelFont'}\n`;
  code += `// Resolution: ${gridWidth}x${gridHeight}\n`;
  code += `// Total Glyphs: ${entries.length}\n\n`;
  code += `#ifndef PIXEL_FONT_${macroId}_H\n`;
  code += `#define PIXEL_FONT_${macroId}_H\n\n`;
  code += `#include <stdint.h>\n\n`;
  code += `const uint8_t FONT_WIDTH = ${gridWidth};\n`;
  code += `const uint8_t FONT_HEIGHT = ${gridHeight};\n\n`;

  entries.forEach(([uStr, g]) => {
    const u = parseInt(uStr, 10);
    const safeU = Number.isInteger(u) && u >= 0 ? u : 0;
    const uHex = safeU.toString(16).toUpperCase().padStart(4, '0');
    const gGrid = getGlyphBitmapAtStudioSize(g, project, gridWidth, gridHeight);
    const commentChar = (g.char || charFromCodePoint(u) || codePointFallbackLabel(u)).replace(/[\r\n]/g, ' ');

    code += `// Character: '${commentChar}' (U+${uHex})\n`;
    code += `const uint8_t glyph_0x${uHex}[] = {\n`;

    const bytesPerRow = Math.ceil(gridWidth / 8);
    for (let y = 0; y < gridHeight; y++) {
      code += '  ';
      for (let b = 0; b < bytesPerRow; b++) {
        let byteVal = 0;
        for (let bit = 0; bit < 8; bit++) {
          const gx = b * 8 + bit;
          if (gx < gridWidth && gGrid[y * gridWidth + gx] === 1) {
            byteVal |= 1 << (7 - bit);
          }
        }
        code += `0x${byteVal.toString(16).padStart(2, '0')}, `;
      }
      code += `// Row ${y}\n`;
    }
    code += `};\n\n`;
  });

  code += `#endif // PIXEL_FONT_${macroId}_H\n`;

  const safeFileBase = (project.name || 'pixel_font').replace(/[\\/:*?"<>|]/g, '_');
  downloadBlob(new Blob([code], { type: 'text/x-c' }), `${safeFileBase}_${gridWidth}x${gridHeight}.h`);
  onShowToast('C言語ヘッダー形式ビットマップ配列を出力しました', 'success');
}
