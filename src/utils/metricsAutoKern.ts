import { GlyphData, PixelFontProjectSettings, Point } from '../types';
import { getContoursBoundingBox, sampleContourPoints } from './path/bounds';
import { resolveSourceContours } from './glyphCompletion';

function getScanlineExtremumX(
  polylines: { pts: Point[]; closed: boolean }[],
  sampleY: number,
  bandTolerance: number,
  mode: 'max' | 'min',
  xOffset: number = 0
): number | null {
  let best = mode === 'max' ? -Infinity : Infinity;
  const record = (x: number) => {
    const shifted = x + xOffset;
    if (mode === 'max') {
      if (shifted > best) best = shifted;
    } else if (shifted < best) {
      best = shifted;
    }
  };

  for (const { pts, closed } of polylines) {
    if (pts.length === 0) continue;
    const segCount = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < segCount; i++) {
      const p1 = pts[i];
      const p2 = pts[(i + 1) % pts.length];
      const y1 = p1.y;
      const y2 = p2.y;
      if ((y1 <= sampleY && y2 >= sampleY) || (y2 <= sampleY && y1 >= sampleY)) {
        if (Math.abs(y2 - y1) < 1e-6) {
          record(p1.x);
          record(p2.x);
        } else {
          const t = (sampleY - y1) / (y2 - y1);
          record(p1.x + (p2.x - p1.x) * t);
        }
      } else if (Math.abs(y1 - sampleY) <= bandTolerance) {
        record(p1.x);
      }
    }
    if (!closed) {
      const last = pts[pts.length - 1];
      if (Math.abs(last.y - sampleY) <= bandTolerance) {
        record(last.x);
      }
    }
  }

  return Number.isFinite(best) ? best : null;
}

/**
 * Calculate optical kerning offset between two glyphs (FontForge AutoKern Algorithm)
 */
export function calculateAutoKernOffset(
  leftGlyph: GlyphData,
  rightGlyph: GlyphData,
  targetGap?: number,
  unitsPerEm: number = 1000,
  pixelOptions?: {
    ascender?: number;
    descender?: number;
    pixelFontSettings?: PixelFontProjectSettings;
  }
): number {
  if (!leftGlyph || !rightGlyph) return 0;

  const upm = unitsPerEm > 0 ? unitsPerEm : 1000;
  const leftContours = resolveSourceContours(
    leftGlyph,
    upm,
    pixelOptions?.ascender,
    pixelOptions?.descender,
    pixelOptions?.pixelFontSettings
  );
  const rightContours = resolveSourceContours(
    rightGlyph,
    upm,
    pixelOptions?.ascender,
    pixelOptions?.descender,
    pixelOptions?.pixelFontSettings
  );

  if (leftContours.length === 0 || rightContours.length === 0) {
    return 0;
  }

  const emScale = upm / 1000;
  const resolvedTargetGap = targetGap !== undefined ? targetGap : Math.round(40 * emScale);
  const advanceX = leftGlyph.advanceWidth > 0 ? leftGlyph.advanceWidth : upm;

  const leftBbox = getContoursBoundingBox(leftContours);
  const rightBbox = getContoursBoundingBox(rightContours);

  if (leftBbox.width <= 0 || rightBbox.width <= 0) return 0;

  const minY = Math.max(leftBbox.minY, rightBbox.minY);
  const maxY = Math.min(leftBbox.maxY, rightBbox.maxY);

  const minBound = Math.round(-350 * emScale);
  const maxBound = Math.round(200 * emScale);

  if (maxY <= minY) {
    const bboxGap = advanceX + rightBbox.minX - leftBbox.maxX;
    const kerningDelta = Math.round(resolvedTargetGap - bboxGap);
    return Math.max(minBound, Math.min(maxBound, kerningDelta));
  }

  const leftPolylines = leftContours
    .filter((c) => c.nodes && c.nodes.length > 0)
    .map((c) => ({ pts: sampleContourPoints(c, 16), closed: c.closed }));
  const rightPolylines = rightContours
    .filter((c) => c.nodes && c.nodes.length > 0)
    .map((c) => ({ pts: sampleContourPoints(c, 16), closed: c.closed }));

  const steps = 16;
  const stepY = (maxY - minY) / steps;
  const bandTolerance = stepY * 0.75;

  let minGap = Infinity;
  let totalGap = 0;
  let validSamples = 0;

  for (let i = 0; i <= steps; i++) {
    const sampleY = minY + i * stepY;

    const maxLeftX = getScanlineExtremumX(leftPolylines, sampleY, bandTolerance, 'max', 0);
    const minRightX = getScanlineExtremumX(rightPolylines, sampleY, bandTolerance, 'min', advanceX);

    if (maxLeftX !== null && minRightX !== null) {
      const gap = minRightX - maxLeftX;
      if (gap < minGap) minGap = gap;
      totalGap += gap;
      validSamples++;
    }
  }

  if (validSamples === 0 || !Number.isFinite(minGap)) {
    const bboxGap = advanceX + rightBbox.minX - leftBbox.maxX;
    const kerningDelta = Math.round(resolvedTargetGap - bboxGap);
    return Math.max(minBound, Math.min(maxBound, kerningDelta));
  }

  const avgGap = totalGap / validSamples;
  const opticalGap = minGap * 0.6 + avgGap * 0.4;
  const kerningDelta = Math.round(resolvedTargetGap - opticalGap);

  return Math.max(minBound, Math.min(maxBound, kerningDelta));
}
