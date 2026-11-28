import type { GlyphData } from '../types';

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
  return Boolean(
    glyph.pixelData &&
      Array.isArray(glyph.pixelData.data) &&
      glyph.pixelData.data.some((d) => d === 1)
  );
}
