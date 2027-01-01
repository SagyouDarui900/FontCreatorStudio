import { FontProject } from '../../types';
import { buildEffectiveKerningByCodePair } from '../../utils/kerningPairs';

// ---------------------------------------------------------------------------
// M27: real advance widths / kerning for simulateTypesetting, in em units.
// buildTypesettingAdvanceOptions converts project glyph advanceWidth and
// project.kerning (font units) to em against project unitsPerEm. Characters
// with no entry keep the engine's fixed advance.
// M25: enabled OpenType customKerningPairs overwrite project.kerning for
// the same code pair, the same priority the compiler uses, so the preview
// shows the same spacing as the exported font.
// ---------------------------------------------------------------------------

export interface TypesettingAdvanceOptions {
  advances: Record<string, number>;
  kerningEm: Record<string, number>;
}

function charFromCodePoint(code: number): string | null {
  if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff) return null;
  try {
    return String.fromCodePoint(code);
  } catch {
    return null;
  }
}

/**
 * Whether the typesetting preview applies palt: the project's OpenType
 * palt setting, the same rule the compiler uses (palt applies unless
 * the OpenType features or palt itself are explicitly off). It does not
 * depend on the mojikumi preset (M26).
 */
export function resolveOpenTypePaltEnabled(
  features: FontProject['openTypeFeatures']
): boolean {
  return features?.enabled !== false && (features?.palt?.enabled ?? true);
}

export function resolveMojikumiPaltEnabled(project: FontProject): boolean {
  return resolveOpenTypePaltEnabled(project.openTypeFeatures);
}

export function buildTypesettingAdvanceOptions(
  project: FontProject,
  options?: { isVertical?: boolean; usePalt?: boolean }
): TypesettingAdvanceOptions {
  const upm = project.metadata?.unitsPerEm || 1000;
  const advances: Record<string, number> = {};
  for (const glyph of Object.values(project.glyphs || {})) {
    if (!glyph?.char || !(glyph.advanceWidth > 0)) continue;
    advances[glyph.char] = glyph.advanceWidth / upm;
  }

  const applyPalt = options?.usePalt ?? resolveMojikumiPaltEnabled(project);

  if (options?.isVertical && project.openTypeFeatures?.enabled !== false) {
    if (project.openTypeFeatures?.verticalWriting?.enabled !== false) {
      for (const sub of project.openTypeFeatures?.verticalWriting?.substitutions || []) {
        if (!sub.enabled) continue;
        const srcChar = charFromCodePoint(sub.sourceUnicode);
        if (!srcChar) continue;
        if (
          typeof sub.vertAdvanceHeight === 'number' &&
          Number.isFinite(sub.vertAdvanceHeight) &&
          sub.vertAdvanceHeight > 0
        ) {
          advances[srcChar] = sub.vertAdvanceHeight / upm;
        } else if (
          sub.vertUnicode !== sub.sourceUnicode &&
          project.glyphs?.[sub.vertUnicode]?.advanceWidth > 0
        ) {
          advances[srcChar] = project.glyphs[sub.vertUnicode].advanceWidth / upm;
        }
      }
    }

    if (applyPalt) {
      for (const metric of project.openTypeFeatures?.palt?.vpalList || []) {
        if (!metric.enabled || !(metric.proportionalAdvance > 0)) continue;
        const ch = metric.char || charFromCodePoint(metric.unicode);
        if (!ch) continue;
        advances[ch] = metric.proportionalAdvance / upm;
      }
    }
  } else if (!options?.isVertical && project.openTypeFeatures?.enabled !== false && applyPalt) {
    for (const metric of project.openTypeFeatures?.palt?.paltList || []) {
      if (!metric.enabled || !(metric.proportionalAdvance > 0)) continue;
      const ch = metric.char || charFromCodePoint(metric.unicode);
      if (!ch) continue;
      advances[ch] = metric.proportionalAdvance / upm;
    }
  }

  const kerningEm: Record<string, number> = {};
  const effectiveKerning = buildEffectiveKerningByCodePair(
    project.kerning,
    project.openTypeFeatures?.customKerningPairs,
    project.openTypeFeatures?.enabled !== false,
    project.kerningGroups,
    project.kerningClassPairs
  );
  for (const [pairKey, value] of effectiveKerning.entries()) {
    if (!Number.isFinite(value)) continue;
    const sep = pairKey.indexOf(':');
    if (sep <= 0) continue;
    const leftCode = Number(pairKey.slice(0, sep));
    const rightCode = Number(pairKey.slice(sep + 1));
    const left = charFromCodePoint(leftCode);
    const right = charFromCodePoint(rightCode);
    if (left === null || right === null) continue;
    kerningEm[`${left},${right}`] = value / upm;
  }
  return { advances, kerningEm };
}
