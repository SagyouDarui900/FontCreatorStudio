import { PathContour } from '../../types';
import { RenderingMode } from './types';

function parseHexRgb(hex?: string): [number, number, number] | null {
  if (!hex) return null;
  const normalized = hex.trim().replace(/^#/, '');
  const full =
    normalized.length === 3
      ? normalized
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : normalized;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

/**
 * Render low-res raster pixel simulation onto HTML5 canvas
 */
export function renderRasterPreviewToCanvas(
  canvas: HTMLCanvasElement,
  contoursToRender: PathContour[],
  selectedPpem: number,
  upm: number,
  renderingMode: RenderingMode,
  isLight: boolean,
  accentHex?: string
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const width = canvas.width;
  const height = canvas.height;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = isLight ? '#f8faf9' : '#111315';
  ctx.fillRect(0, 0, width, height);

  if (!contoursToRender || contoursToRender.length === 0) {
    ctx.fillStyle = isLight ? '#a8a29e' : '#525252';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('輪郭パスが存在しません', width / 2, height / 2);
    return;
  }

  if (!Number.isFinite(selectedPpem) || selectedPpem <= 0 || !Number.isFinite(upm) || upm <= 0) {
    return;
  }

  const isSubpixel = renderingMode === 'subpixel_lcd';
  const offWidth = isSubpixel ? selectedPpem * 3 : selectedPpem;
  const off = document.createElement('canvas');
  off.width = offWidth;
  off.height = selectedPpem;
  const offCtx = off.getContext('2d');
  if (!offCtx) return;

  offCtx.fillStyle = '#ffffff';
  offCtx.fillRect(0, 0, offWidth, selectedPpem);

  if (isSubpixel) {
    offCtx.save();
    offCtx.scale(3, 1);
  }

  offCtx.fillStyle = '#000000';
  offCtx.beginPath();

  const scale = selectedPpem / upm;

  for (const c of contoursToRender) {
    if (!c.nodes || c.nodes.length === 0) continue;
    const start = c.nodes[0];
    offCtx.moveTo(start.x * scale, start.y * scale);

    for (let i = 0; i < c.nodes.length; i++) {
      const curr = c.nodes[i];
      const nextIndex = (i + 1) % c.nodes.length;
      if (nextIndex === 0 && !c.closed) break;
      const next = c.nodes[nextIndex];

      if (curr.handleOut || next.handleIn) {
        const h1 = curr.handleOut || curr;
        const h2 = next.handleIn || next;
        offCtx.bezierCurveTo(
          h1.x * scale,
          h1.y * scale,
          h2.x * scale,
          h2.y * scale,
          next.x * scale,
          next.y * scale
        );
      } else {
        offCtx.lineTo(next.x * scale, next.y * scale);
      }
    }
    if (c.closed) {
      offCtx.closePath();
    }
  }

  offCtx.fill('evenodd');
  if (isSubpixel) {
    offCtx.restore();
  }

  const imgData = offCtx.getImageData(0, 0, offWidth, selectedPpem);
  const data = imgData.data;

  const cellSize = width / selectedPpem;
  ctx.imageSmoothingEnabled = false;

  const bgRgb = isLight ? [248, 250, 249] : [17, 19, 21];
  const darkInkRgb = parseHexRgb(accentHex) ?? [52, 211, 153];
  const inkRgb = isLight ? [20, 30, 25] : darkInkRgb;

  for (let py = 0; py < selectedPpem; py++) {
    const y0 = Math.round(py * cellSize);
    const y1 = Math.round((py + 1) * cellSize);
    const cellH = Math.max(1, y1 - y0);

    for (let px = 0; px < selectedPpem; px++) {
      const x0 = Math.round(px * cellSize);
      const x1 = Math.round((px + 1) * cellSize);
      const cellW = Math.max(1, x1 - x0);

      if (isSubpixel) {
        const rIdx = (py * offWidth + px * 3) * 4;
        const gIdx = (py * offWidth + px * 3 + 1) * 4;
        const bIdx = (py * offWidth + px * 3 + 2) * 4;
        const inkR = (255 - (data[rIdx] + data[rIdx + 1] + data[rIdx + 2]) / 3) / 255;
        const inkG = (255 - (data[gIdx] + data[gIdx + 1] + data[gIdx + 2]) / 3) / 255;
        const inkB = (255 - (data[bIdx] + data[bIdx + 1] + data[bIdx + 2]) / 3) / 255;

        if (inkR <= 0 && inkG <= 0 && inkB <= 0) continue;

        const sx0 = x0;
        const sx1 = Math.round(x0 + cellW / 3);
        const sx2 = Math.round(x0 + (cellW * 2) / 3);
        const sx3 = x1;

        const outR = Math.round(bgRgb[0] + (inkRgb[0] - bgRgb[0]) * inkR);
        const outG = Math.round(bgRgb[1] + (inkRgb[1] - bgRgb[1]) * inkG);
        const outB = Math.round(bgRgb[2] + (inkRgb[2] - bgRgb[2]) * inkB);

        if (Math.abs(inkR - inkG) < 0.02 && Math.abs(inkG - inkB) < 0.02) {
          ctx.fillStyle = `rgb(${outR}, ${outG}, ${outB})`;
          ctx.fillRect(x0, y0, cellW, cellH);
        } else {
          const avg = (inkR + inkG + inkB) / 3;
          const blend = (ch: number, weight: number) =>
            Math.round(bgRgb[ch] + (inkRgb[ch] - bgRgb[ch]) * weight);
          ctx.fillStyle = `rgb(${outR}, ${blend(1, avg * 0.7 + inkR * 0.3)}, ${blend(2, avg * 0.7 + inkR * 0.3)})`;
          ctx.fillRect(sx0, y0, Math.max(1, sx1 - sx0), cellH);
          ctx.fillStyle = `rgb(${blend(0, avg * 0.7 + inkG * 0.3)}, ${outG}, ${blend(2, avg * 0.7 + inkG * 0.3)})`;
          ctx.fillRect(sx1, y0, Math.max(1, sx2 - sx1), cellH);
          ctx.fillStyle = `rgb(${blend(0, avg * 0.7 + inkB * 0.3)}, ${blend(1, avg * 0.7 + inkB * 0.3)}, ${outB})`;
          ctx.fillRect(sx2, y0, Math.max(1, sx3 - sx2), cellH);
        }
      } else {
        const idx = (py * offWidth + px) * 4;
        const gray = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
        const alpha = renderingMode === 'mono' ? (gray < 128 ? 1 : 0) : (255 - gray) / 255;
        if (alpha <= 0) continue;

        ctx.fillStyle = isLight
          ? `rgba(20, 30, 25, ${alpha})`
          : `rgba(${darkInkRgb[0]}, ${darkInkRgb[1]}, ${darkInkRgb[2]}, ${alpha * 0.9})`;
        ctx.fillRect(x0, y0, cellW, cellH);
      }
    }
  }

  ctx.strokeStyle = isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= selectedPpem; i++) {
    const p = Math.round(i * cellSize) + 0.5;
    ctx.moveTo(p, 0);
    ctx.lineTo(p, height);
    ctx.moveTo(0, p);
    ctx.lineTo(width, p);
  }
  ctx.stroke();
}
