import React, { useEffect, useMemo, useRef } from 'react';
import { FontProject, GlyphData, PixelDotShape } from '../../types';
import { ExportOutputFormat } from '../../utils/font';
import { rasterizeGlyphToPixelGrid, resamplePixelGrid, normalizePixelGrid } from '../../utils/pixelFontUtils';

export const PIXEL_FONT_FORMAT_OPTIONS: Array<{
  id: ExportOutputFormat;
  label: string;
  badge: string;
  buttonLabel: string;
}> = [
  { id: 'otf', label: 'OTF', badge: '.otf', buttonLabel: 'OTFフォント書き出し' },
  { id: 'ttf', label: 'TTF', badge: '.ttf', buttonLabel: 'TTFフォント書き出し' },
  { id: 'woff2', label: 'WOFF2', badge: '.woff2', buttonLabel: 'WOFF2フォント書き出し' },
  { id: 'web_kit_zip', label: 'Webキット', badge: '.zip', buttonLabel: 'Webフォントキット (.zip)' },
];

export interface PixelTextPreviewCanvasProps {
  text: string;
  project: FontProject;
  currentGrid: Uint8Array;
  currentUnicode: number;
  gridWidth: number;
  gridHeight: number;
  dotShape: PixelDotShape;
  tall?: boolean;
}

export const PixelTextPreviewCanvas = React.memo<PixelTextPreviewCanvasProps>(({
  text,
  project,
  currentGrid,
  currentUnicode,
  gridWidth,
  gridHeight,
  dotShape,
  tall = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Cache rasterized/resampled grids for every character other than the one
  // actively being drawn so stroke updates only repaint without re-rasterizing.
  const staticCharGrids = useMemo(() => {
    const str = text || 'ABC 123';
    const chars = Array.from(str);
    const upm = project.metadata.unitsPerEm || 1000;
    const asc = project.metadata.ascender ?? 800;
    const desc = project.metadata.descender ?? -200;
    const cache = new Map<number, { grid: Uint8Array | null; shape: PixelDotShape }>();

    for (const ch of chars) {
      if (ch === ' ' || ch === '\u3000') continue;
      const cp = ch.codePointAt(0) || 0;
      if (cp === currentUnicode || cache.has(cp)) continue;
      const g: GlyphData | undefined = project.glyphs[cp];
      let charGrid: Uint8Array | null = null;
      let charShape: PixelDotShape = dotShape;
      if (g?.pixelData?.data && g.pixelData.data.length > 0) {
        const pw = g.pixelData.width || gridWidth;
        const ph = g.pixelData.height || gridHeight;
        const normalized = normalizePixelGrid(g.pixelData.data);
        charGrid =
          pw === gridWidth && ph === gridHeight && normalized.length === gridWidth * gridHeight
            ? normalized
            : resamplePixelGrid(normalized, pw, ph, gridWidth, gridHeight);
        charShape = g.pixelData.shape || dotShape;
      } else if (g?.contours && g.contours.length > 0) {
        charGrid = rasterizeGlyphToPixelGrid(g, gridWidth, gridHeight, upm, asc, desc);
      }
      cache.set(cp, { grid: charGrid, shape: charShape });
    }
    return cache;
  }, [text, project.glyphs, project.metadata.unitsPerEm, project.metadata.ascender, project.metadata.descender, currentUnicode, gridWidth, gridHeight, dotShape]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const str = text || 'ABC 123';
    const chars = Array.from(str);
    const maxDim = Math.max(1, gridWidth, gridHeight);
    const cellPx = Math.max(2, Math.min(4, Math.floor((tall ? 44 : 36) / maxDim)));
    const gapPx = Math.max(cellPx, 2);
    const pad = 8;

    const glyphW = gridWidth * cellPx;
    const glyphH = gridHeight * cellPx;
    const totalW = Math.max(200, pad * 2 + chars.length * glyphW + Math.max(0, chars.length - 1) * gapPx);
    const totalH = pad * 2 + glyphH;

    if (canvas.width !== totalW || canvas.height !== totalH) {
      canvas.width = totalW;
      canvas.height = totalH;
    }

    ctx.clearRect(0, 0, totalW, totalH);

    chars.forEach((ch, idx) => {
      const cp = ch.codePointAt(0) || 0;
      const offsetX = pad + idx * (glyphW + gapPx);
      const offsetY = pad;

      if (ch === ' ' || ch === '\u3000') {
        return;
      }

      let charGrid: Uint8Array | null = null;
      let charShape: PixelDotShape = dotShape;
      if (cp === currentUnicode) {
        charGrid = currentGrid;
        charShape = dotShape;
      } else {
        const cached = staticCharGrids.get(cp);
        if (cached) {
          charGrid = cached.grid;
          charShape = cached.shape;
        }
      }

      let hasPixels = false;
      if (charGrid) {
        for (let i = 0; i < charGrid.length; i++) {
          if (charGrid[i] === 1) {
            hasPixels = true;
            break;
          }
        }
      }

      if (!charGrid || !hasPixels) {
        ctx.save();
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = '#94a3b8';
        ctx.font = `bold ${Math.round(glyphH * 0.8)}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ch, offsetX + glyphW / 2, offsetY + glyphH / 2);
        ctx.restore();
        return;
      }

      ctx.fillStyle = '#34d399';
      for (let gy = 0; gy < gridHeight; gy++) {
        for (let gx = 0; gx < gridWidth; gx++) {
          if (charGrid[gy * gridWidth + gx] !== 1) continue;
          const px = offsetX + gx * cellPx;
          const py = offsetY + gy * cellPx;
          if (charShape === 'round') {
            ctx.beginPath();
            ctx.arc(px + cellPx / 2, py + cellPx / 2, cellPx * 0.45, 0, Math.PI * 2);
            ctx.fill();
          } else if (charShape === 'diamond') {
            ctx.beginPath();
            ctx.moveTo(px + cellPx / 2, py);
            ctx.lineTo(px + cellPx, py + cellPx / 2);
            ctx.lineTo(px + cellPx / 2, py + cellPx);
            ctx.lineTo(px, py + cellPx / 2);
            ctx.closePath();
            ctx.fill();
          } else if (charShape === 'squircle') {
            const r = cellPx * 0.28;
            ctx.beginPath();
            ctx.moveTo(px + r, py);
            ctx.lineTo(px + cellPx - r, py);
            ctx.arcTo(px + cellPx, py, px + cellPx, py + r, r);
            ctx.lineTo(px + cellPx, py + cellPx - r);
            ctx.arcTo(px + cellPx, py + cellPx, px + cellPx - r, py + cellPx, r);
            ctx.lineTo(px + r, py + cellPx);
            ctx.arcTo(px, py + cellPx, px, py + cellPx - r, r);
            ctx.lineTo(px, py + r);
            ctx.arcTo(px, py, px + r, py, r);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.fillRect(px, py, cellPx, cellPx);
          }
        }
      }
    });
  }, [text, staticCharGrids, currentGrid, currentUnicode, gridWidth, gridHeight, dotShape, tall]);

  return (
    <canvas
      ref={canvasRef}
      className="block mx-auto"
      style={{ imageRendering: 'pixelated' }}
    />
  );
});
PixelTextPreviewCanvas.displayName = 'PixelTextPreviewCanvas';
