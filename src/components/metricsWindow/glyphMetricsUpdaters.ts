import type { FontProject, GlyphData } from '../../types';
import { isPixelOnlyGlyph } from '../../utils/glyphCompletion';
import {
  adjustContoursWeight,
  getContoursBoundingBox,
  transformContours,
} from '../../utils/path';

function patchProjectGlyph(
  prev: FontProject,
  unicode: number,
  nextGlyph: GlyphData
): FontProject {
  const now = Date.now();
  return {
    ...prev,
    glyphs: {
      ...prev.glyphs,
      [unicode]: {
        ...nextGlyph,
        modified: true,
        updatedAt: now,
      },
    },
    updatedAt: now,
  };
}

/** Shift a vector glyph's outlines so its left side bearing matches `roundedLsb`. */
export function updateProjectGlyphLsb(
  prev: FontProject,
  unicode: number,
  roundedLsb: number
): FontProject {
  const existing = prev.glyphs?.[unicode];
  if (!existing || existing.locked || isPixelOnlyGlyph(existing)) return prev;
  const contours = existing.contours || [];
  let nextContours = contours;
  if (contours.length > 0) {
    const bbox = getContoursBoundingBox(contours);
    const dx = roundedLsb - Math.round(bbox.minX);
    if (dx !== 0) {
      nextContours = transformContours(contours, (p) => ({
        x: Math.round(p.x + dx),
        y: p.y,
      }));
    }
  }
  return patchProjectGlyph(prev, unicode, {
    ...existing,
    lsb: roundedLsb,
    contours: nextContours,
    ...(nextContours !== existing.contours
      ? {
          componentRefs: undefined,
          pixelData: undefined,
          vectorContoursBackup: undefined,
        }
      : {}),
  });
}

/** Update a glyph's horizontal advance width (already clamped). */
export function updateProjectGlyphAdvance(
  prev: FontProject,
  unicode: number,
  clampedAdv: number
): FontProject {
  const existing = prev.glyphs?.[unicode];
  if (!existing || existing.locked) return prev;
  return patchProjectGlyph(prev, unicode, {
    ...existing,
    advanceWidth: clampedAdv,
  });
}

/** Update a glyph's vertical advance height (already clamped). */
export function updateProjectGlyphVertAdvance(
  prev: FontProject,
  unicode: number,
  clampedAdv: number
): FontProject {
  const existing = prev.glyphs?.[unicode];
  if (!existing || existing.locked) return prev;
  return patchProjectGlyph(prev, unicode, {
    ...existing,
    vertAdvanceHeight: clampedAdv,
  });
}

/** Translate a vector glyph's outlines by integer deltas `(rdx, rdy)`. */
export function updateProjectGlyphTranslate(
  prev: FontProject,
  unicode: number,
  rdx: number,
  rdy: number
): FontProject {
  const existing = prev.glyphs?.[unicode];
  if (!existing || existing.locked || isPixelOnlyGlyph(existing) || !existing.contours?.length) {
    return prev;
  }
  const nextContours = transformContours(existing.contours, (p) => ({
    x: Math.round(p.x + rdx),
    y: Math.round(p.y + rdy),
  }));
  const nextBbox = getContoursBoundingBox(nextContours);
  return patchProjectGlyph(prev, unicode, {
    ...existing,
    contours: nextContours,
    lsb: Number.isFinite(nextBbox.minX) ? Math.round(nextBbox.minX) : existing.lsb,
    componentRefs: undefined,
    pixelData: undefined,
    vectorContoursBackup: undefined,
  });
}

/** Uniformly scale a vector glyph's outlines around its bounding-box center. */
export function updateProjectGlyphScale(
  prev: FontProject,
  unicode: number,
  factor: number
): FontProject {
  const existing = prev.glyphs?.[unicode];
  if (!existing || existing.locked || isPixelOnlyGlyph(existing) || !existing.contours?.length) {
    return prev;
  }
  const bbox = getContoursBoundingBox(existing.contours);
  const cx = (bbox.minX + bbox.maxX) / 2;
  const cy = (bbox.minY + bbox.maxY) / 2;
  const nextContours = transformContours(existing.contours, (p) => ({
    x: Math.round(cx + (p.x - cx) * factor),
    y: Math.round(cy + (p.y - cy) * factor),
  }));
  const nextBbox = getContoursBoundingBox(nextContours);
  return patchProjectGlyph(prev, unicode, {
    ...existing,
    contours: nextContours,
    lsb: Number.isFinite(nextBbox.minX) ? Math.round(nextBbox.minX) : existing.lsb,
    componentRefs: undefined,
    pixelData: undefined,
    vectorContoursBackup: undefined,
  });
}

/** Nudge a vector glyph's stroke weight by `delta`. */
export function updateProjectGlyphWeightNudge(
  prev: FontProject,
  unicode: number,
  delta: number
): FontProject {
  const existing = prev.glyphs?.[unicode];
  if (!existing || existing.locked || isPixelOnlyGlyph(existing) || !existing.contours?.length) {
    return prev;
  }
  const nextContours = adjustContoursWeight(existing.contours, delta);
  if (nextContours.length === 0) return prev;
  const nextBbox = getContoursBoundingBox(nextContours);
  return patchProjectGlyph(prev, unicode, {
    ...existing,
    contours: nextContours,
    lsb: Number.isFinite(nextBbox.minX) ? Math.round(nextBbox.minX) : existing.lsb,
    componentRefs: undefined,
    pixelData: undefined,
    vectorContoursBackup: undefined,
  });
}
