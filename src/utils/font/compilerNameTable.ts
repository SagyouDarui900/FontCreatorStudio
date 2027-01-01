import type * as opentype from 'opentype.js';
import type { FontProject, PaltGlyphMetric, VpalGlyphMetric } from '../../types';
import { asMutableOpenTypeFont, fnv1aHex, type OpenTypeNamePlatform } from './compilerHelpers';

export interface PopulateNameTableInput {
  font: opentype.Font;
  project: FontProject;
  glyphsList: opentype.Glyph[];
  upm: number;
  postScriptName: string;
  englishDisplayFamily: string;
  englishDisplayStyle: string;
  rawFamily: string;
  rawStyle: string;
  configuredKerning: Record<string, number>;
  paltItems: PaltGlyphMetric[];
  vpalItems: VpalGlyphMetric[];
  defaultVertAdvance: number;
  vertOriginY: number;
  vertAdvanceOverrideByUnicode: Map<number, number>;
  vertTsbOverrideByUnicode: Map<number, number>;
  vertOriginYOverrideByUnicode: Map<number, number>;
}

/**
 * Computes a deterministic FNV-1a content hash covering outlines, kerning,
 * GPOS/GSUB rules, and line/vertical metrics, then populates bilingual
 * Windows / Macintosh / Unicode OpenType name tables including `sampleText`.
 */
export function populateFontNameTable({
  font,
  project,
  glyphsList,
  upm,
  postScriptName,
  englishDisplayFamily,
  englishDisplayStyle,
  rawFamily,
  rawStyle,
  configuredKerning,
  paltItems,
  vpalItems,
  defaultVertAdvance,
  vertOriginY,
  vertAdvanceOverrideByUnicode,
  vertTsbOverrideByUnicode,
  vertOriginYOverrideByUnicode,
}: PopulateNameTableInput): string {
  const featureConfig = project.openTypeFeatures;
  const versionMatch = /(\d+(?:\.\d+)?)/.exec(project.metadata.version || '');
  const uniqueIdVersion = versionMatch ? versionMatch[1] : '1.000';
  const os2ForHash = font.tables.os2 as unknown as Record<string, unknown>;
  const hheaForHash = font.tables.hhea as unknown as Record<string, unknown>;

  const contentHash = fnv1aHex(
    [
      project.metadata.version || 'Version 1.000',
      postScriptName,
      String(upm),
      String(glyphsList.length),
      ...glyphsList.map((glyph) => {
        const commands = (glyph.path?.commands || [])
          .map((cmd) => {
            const c = cmd as {
              type: string;
              x?: number;
              y?: number;
              x1?: number;
              y1?: number;
              x2?: number;
              y2?: number;
            };
            return [c.type, c.x, c.y, c.x1, c.y1, c.x2, c.y2].join(',');
          })
          .join(';');
        return `${glyph.unicode ?? glyph.name}:${glyph.advanceWidth}:${commands}`;
      }),
      ...Object.entries(configuredKerning)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, value]) => `${key}=${value}`),
      ...[...(project.kerningGroups || [])]
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map((g) => `kg:${g.id}:${g.side}:${[...g.glyphUnicodes].sort((a, b) => a - b).join(',')}`),
      ...[...(project.kerningClassPairs || [])]
        .filter((r) => r.enabled)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map((r) => `kcp:${r.id}:${r.leftGroupId}:${r.rightGroupId}:${r.amount}`),
      ...[...paltItems]
        .sort((a, b) => a.unicode - b.unicode)
        .map(
          (p) =>
            `palt:${p.unicode}:${p.proportionalAdvance}:${p.xPlacement}:${p.enabled ? 1 : 0}`
        ),
      ...[...vpalItems]
        .sort((a, b) => a.unicode - b.unicode)
        .map(
          (v) =>
            `vpal:${v.unicode}:${v.proportionalAdvance}:${v.yPlacement}:${v.enabled ? 1 : 0}`
        ),
      [
        'metrics',
        String(os2ForHash.sTypoAscender),
        String(os2ForHash.sTypoDescender),
        String(os2ForHash.sTypoLineGap),
        String(os2ForHash.sCapHeight),
        String(os2ForHash.sxHeight),
        String(os2ForHash.usWinAscent),
        String(os2ForHash.usWinDescent),
        String(os2ForHash.usWeightClass),
        String(os2ForHash.usWidthClass),
        String(hheaForHash.ascender),
        String(hheaForHash.descender),
        String(hheaForHash.lineGap),
        String(defaultVertAdvance),
        String(vertOriginY),
      ].join(':'),
      ...[...(featureConfig?.ligatures || [])]
        .filter((ligature) => ligature.enabled && ligature.inputChars.length >= 2)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map(
          (ligature) =>
            `liga:${ligature.type}:${ligature.inputChars.join('+')}:${ligature.substituteUnicode}`
        ),
      ...[...(featureConfig?.verticalWriting?.substitutions || [])]
        .filter((sub) => sub.enabled)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map(
          (sub) =>
            `vert:${sub.sourceUnicode}:${sub.vertUnicode}:${sub.xOffset ?? 0}:${sub.yOffset ?? 0}:${sub.vertAdvanceHeight ?? 0}`
        ),
      ...[...(featureConfig?.contextualAlternates || [])]
        .filter((rule) => rule.enabled)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map(
          (rule) =>
            `calt:${rule.targetChar}:${rule.trigger}:${(rule.contextChars || []).join(',')}:${rule.alternateUnicode}:${rule.alternateInternalGlyphId ?? ''}:${rule.secondAlternateUnicode ?? 0}:${rule.secondAlternateInternalGlyphId ?? ''}`
        ),
      ...[...(featureConfig?.stylisticSets || [])]
        .filter((rule) => rule.enabled)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map(
          (rule) =>
            `ss:${rule.tag}:${rule.sourceUnicode}:${rule.substituteUnicode}:${rule.substituteInternalGlyphId ?? ''}`
        ),
      ...[...vertAdvanceOverrideByUnicode.entries()]
        .sort(([a], [b]) => a - b)
        .map(([u, v]) => `vadv:${u}:${v}`),
      ...[...vertTsbOverrideByUnicode.entries()]
        .sort(([a], [b]) => a - b)
        .map(([u, v]) => `vtsb:${u}:${v}`),
      ...[...vertOriginYOverrideByUnicode.entries()]
        .sort(([a], [b]) => a - b)
        .map(([u, v]) => `vorg:${u}:${v}`),
    ].join('|')
  );

  const mutableFont = asMutableOpenTypeFont(font);
  if (!mutableFont.names) {
    mutableFont.names = {};
  }
  const allowedPlatforms: readonly OpenTypeNamePlatform[] = ['windows', 'macintosh', 'unicode'];
  const allowedPlatformSet = new Set<string>(allowedPlatforms);
  for (const key of Object.keys(mutableFont.names)) {
    if (!allowedPlatformSet.has(key)) {
      delete mutableFont.names[key];
    }
  }

  const sampleJaChars = Object.values(project.glyphs)
    .map((g) => g.char)
    .filter((c) => c && c.trim() && /[ぁ-んァ-ヶー\u4e00-\u9faf]/.test(c))
    .slice(0, 12)
    .join('');
  const sampleJa = sampleJaChars.length >= 3 ? sampleJaChars : 'あいうえお かきくけこ';

  for (const plat of allowedPlatforms) {
    const platNames = mutableFont.names[plat] ?? (mutableFont.names[plat] = {});
    platNames.fontFamily = { en: englishDisplayFamily, ...(rawFamily ? { ja: rawFamily } : {}) };
    platNames.fontSubfamily = { en: englishDisplayStyle, ...(rawStyle ? { ja: rawStyle } : {}) };
    platNames.fullName = {
      en: `${englishDisplayFamily} ${englishDisplayStyle}`,
      ...(rawFamily ? { ja: `${rawFamily} ${rawStyle}` } : {}),
    };
    platNames.postScriptName = { en: postScriptName };
    platNames.preferredFamily = { en: englishDisplayFamily, ...(rawFamily ? { ja: rawFamily } : {}) };
    platNames.preferredSubfamily = { en: englishDisplayStyle, ...(rawStyle ? { ja: rawStyle } : {}) };
    platNames.version = { en: project.metadata.version || 'Version 1.000' };
    platNames.uniqueID = { en: `${uniqueIdVersion};${postScriptName};${contentHash}` };

    if (project.metadata.copyright) {
      platNames.copyright = { en: project.metadata.copyright, ja: project.metadata.copyright };
    }
    if (project.metadata.license) {
      platNames.license = { en: project.metadata.license, ja: project.metadata.license };
    }
    if (project.metadata.licenseUrl) {
      platNames.licenseURL = { en: project.metadata.licenseUrl };
    }
    if (project.metadata.designer) {
      platNames.designer = { en: project.metadata.designer, ja: project.metadata.designer };
    }
    if (project.metadata.description) {
      platNames.description = { en: project.metadata.description, ja: project.metadata.description };
    }

    platNames.sampleText = {
      ja: sampleJa,
      en: 'The quick brown fox jumps over the lazy dog',
    };
  }

  return contentHash;
}
