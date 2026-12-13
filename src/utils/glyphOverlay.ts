import { FontProject, GlyphData, GlyphOverlaySettings } from '../types';
import { isGlyphCompleted } from './glyphCompletion';

export interface CompareTargetCandidate {
  char: string;
  unicode: number;
  ivsKey?: string;
}

/**
 * Resolves the exact reference glyph referenced by `overlaySettings`.
 * Unlike legacy fallback behavior, this never silently substitutes an unrelated
 * glyph when the requested target has not been drawn yet.
 */
export function resolveOverlayReferenceGlyph(
  overlaySettings:
    | Pick<GlyphOverlaySettings, 'referenceIvsKey' | 'referenceUnicode' | 'referenceChar'>
    | undefined,
  project: FontProject | undefined
): GlyphData | undefined {
  if (!overlaySettings || !project) return undefined;

  if (overlaySettings.referenceIvsKey) {
    return project.ivsVariants?.[overlaySettings.referenceIvsKey]?.glyph;
  }

  if (project.glyphs) {
    if (overlaySettings.referenceUnicode != null && project.glyphs[overlaySettings.referenceUnicode]) {
      return project.glyphs[overlaySettings.referenceUnicode];
    }

    if (overlaySettings.referenceChar) {
      const code = overlaySettings.referenceChar.codePointAt(0);
      if (code !== undefined && project.glyphs[code]) {
        return project.glyphs[code];
      }
      const glyphList = Object.values(project.glyphs) as GlyphData[];
      const foundCompleted = glyphList.find(
        (g) => g && g.char === overlaySettings.referenceChar && isGlyphCompleted(g)
      );
      if (foundCompleted) return foundCompleted;
      const foundAny = glyphList.find((g) => g && g.char === overlaySettings.referenceChar);
      if (foundAny) return foundAny;
    }
  }

  return undefined;
}

/**
 * Picks an explicit fallback comparison glyph when opening the compare modal
 * while the current reference target is undrawn, excluding the glyph currently
 * being edited so users don't accidentally compare a glyph with itself.
 */
export function pickFallbackCompareTarget(
  project: FontProject | undefined,
  excludeUnicode?: number,
  excludeIvsKey?: string | null,
  preferredChars: string[] = []
): CompareTargetCandidate | null {
  if (!project) return null;

  const glyphs = project.glyphs || {};

  // 1. Prefer recommended paired characters that are already drawn
  for (const ch of preferredChars) {
    const code = ch.codePointAt(0);
    if (code === undefined || code === excludeUnicode) continue;
    const glyph = glyphs[code];
    if (glyph && isGlyphCompleted(glyph)) {
      return {
        char: glyph.char || ch,
        unicode: glyph.unicode ?? code,
      };
    }
  }

  // 2. Otherwise pick the first completed base glyph that isn't the active glyph
  const completedBase = (Object.values(glyphs) as GlyphData[])
    .filter((g) => g && isGlyphCompleted(g) && g.unicode !== excludeUnicode)
    .sort((a, b) => a.unicode - b.unicode);
  if (completedBase.length > 0) {
    const g = completedBase[0];
    return {
      char: g.char || safeCodePointToChar(g.unicode),
      unicode: g.unicode,
    };
  }

  // 3. Otherwise pick the first completed IVS variant that isn't active
  const completedIvs = Object.values(project.ivsVariants || {})
    .filter((v) => v && v.id !== excludeIvsKey && v.glyph && isGlyphCompleted(v.glyph))
    .sort((a, b) => a.baseUnicode - b.baseUnicode || a.selectorCode - b.selectorCode);
  if (completedIvs.length > 0) {
    const v = completedIvs[0];
    return {
      char: v.glyph.char || safeCodePointToChar(v.baseUnicode),
      unicode: v.baseUnicode,
      ivsKey: v.id,
    };
  }

  return null;
}

function safeCodePointToChar(u: unknown): string {
  if (typeof u === 'number' && Number.isInteger(u) && u >= 0 && u <= 0x10ffff) {
    return String.fromCodePoint(u);
  }
  return '';
}

export function formatOverlayReferenceLabel(
  overlaySettings:
    | Pick<GlyphOverlaySettings, 'referenceIvsKey' | 'referenceUnicode' | 'referenceChar'>
    | undefined
): string {
  if (!overlaySettings) return '比較';
  const baseChar =
    overlaySettings.referenceChar ||
    safeCodePointToChar(overlaySettings.referenceUnicode);
  if (overlaySettings.referenceIvsKey) {
    const vsPart = overlaySettings.referenceIvsKey.split('_')[1] || '';
    const prefix = baseChar || '比較';
    return vsPart ? `${prefix}(IVS:${vsPart})` : `${prefix}(IVS)`;
  }
  return baseChar || '比較';
}
