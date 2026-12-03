import type { FontMetadata, GlyphData, PathContour, PixelFontProjectSettings } from '../types';
import { getContoursBoundingBox } from './path/bounds';
import { pixelGridToContours, normalizePixelGrid } from './pixelFontUtils';
import { DEFAULT_UPM } from './font/constants';

/** pixelData のみを持つグリフに塗りつぶしピクセルがあるか判定する。 */
export function hasFilledPixelData(glyph: GlyphData | undefined | null): boolean {
  return Boolean(
    glyph?.pixelData &&
      Array.isArray(glyph.pixelData.data) &&
      glyph.pixelData.data.some((d) => d !== 0 && d === 1)
  );
}

/** contours が空で pixelData のみに字形があるグリフか判定する。 */
export function isPixelOnlyGlyph(glyph: GlyphData | undefined | null): boolean {
  if (!glyph) return false;
  if (Array.isArray(glyph.contours) && glyph.contours.length > 0) return false;
  return hasFilledPixelData(glyph);
}

/**
 * The single definition of "this glyph has been created", shared by the
 * creation grid, the character list tab, and the JIS progress summary.
 * A glyph counts as completed when it has at least one vector contour
 * or at least one filled pixel cell, so a character drawn only as a
 * pixel font counts the same everywhere.
 */
export function isGlyphCompleted(glyph: GlyphData | undefined | null): boolean {
  if (!glyph) return false;
  if (Array.isArray(glyph.contours) && glyph.contours.length > 0) return true;
  return hasFilledPixelData(glyph);
}

/**
 * pixelData のみを持つグリフの輪郭を返す。contours がある場合はそれを
 * そのまま返す。品質チェック（checker.ts）とコンパイラと同じ方法で
 * pixelGridToContours により変換する。upm / ascender / descender は
 * 正規化した値を渡す（未指定時は upm の 80% / -20% を既定値とする）。
 */
export function resolveSourceContours(
  glyph: GlyphData,
  upm: number,
  ascender?: number,
  descender?: number,
  pixelFontSettings?: PixelFontProjectSettings
): PathContour[] {
  const contours = glyph.contours || [];
  if (contours.length > 0) return contours;
  const pixelData = glyph.pixelData;
  if (!pixelData || !pixelData.width || !pixelData.height) return [];
  if (!Array.isArray(pixelData.data) || !pixelData.data.some((d) => d !== 0)) return [];
  const normalizedUpm = Number.isFinite(upm) && upm > 0 ? upm : DEFAULT_UPM;
  const normalizedAscender =
    typeof ascender === 'number' && Number.isFinite(ascender) && ascender > 0
      ? ascender
      : Math.round(normalizedUpm * 0.8);
  const normalizedDescender =
    typeof descender === 'number' && Number.isFinite(descender)
      ? descender
      : Math.round(-normalizedUpm * 0.2);
  const advWidth = Math.round(
    Number.isFinite(glyph.advanceWidth) && (glyph.advanceWidth ?? 0) > 0
      ? (glyph.advanceWidth ?? DEFAULT_UPM)
      : glyph.unicode > 255
        ? normalizedUpm
        : Math.round(normalizedUpm / 2)
  );
  const pGrid = normalizePixelGrid(pixelData.data);
  if (!pGrid.some((val) => val === 1)) return [];
  return pixelGridToContours(
    pGrid,
    pixelData.width,
    pixelData.height,
    normalizedUpm,
    normalizedAscender,
    normalizedDescender,
    advWidth,
    pixelData.shape || pixelFontSettings?.dotShape || 'square',
    pixelFontSettings?.mergeContours !== false
  );
}

/**
 * FontMetadata を受け取る汎用ラッパー。自動化・プレビュー・診断・比較ツール全体で
 * ベクター輪郭およびピクセル専用グリフの描画輪郭解決を統一する。
 */
export function resolveGlyphContoursForTools(
  glyph: GlyphData | undefined | null,
  metadata?: Partial<FontMetadata> | null,
  pixelFontSettings?: PixelFontProjectSettings
): PathContour[] {
  if (!glyph) return [];
  const upm =
    typeof metadata?.unitsPerEm === 'number' &&
    Number.isFinite(metadata.unitsPerEm) &&
    metadata.unitsPerEm > 0
      ? metadata.unitsPerEm
      : DEFAULT_UPM;
  return resolveSourceContours(
    glyph,
    upm,
    metadata?.ascender,
    metadata?.descender,
    pixelFontSettings
  );
}

/** 輪郭座標の最小Xから LSB を再計算する。空輪郭時は fallback を返す。 */
export function computeLsbFromContours(
  contours: PathContour[] | undefined | null,
  fallback: number = 0
): number {
  if (!contours || contours.length === 0) return fallback;
  const bbox = getContoursBoundingBox(contours);
  if (bbox.width <= 0 && bbox.height <= 0 && bbox.minX === 0) return fallback;
  return Math.round(bbox.minX);
}

