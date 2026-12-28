import type * as opentype from 'opentype.js';
import type { FontProject, PaltGlyphMetric, VpalGlyphMetric } from '../../types';
import type {
  GposClassKernRule,
  GposKernPair,
  GposSinglePosEntry,
  GposVpalEntry,
} from './gposTable';

export interface BuildGposEntriesInput {
  font: opentype.Font;
  project: FontProject;
  glyphIndexByUnicode: Map<number, number>;
  glyphUnicodeByIndex: Map<number, number>;
  paltEnabled: boolean;
  paltItems: PaltGlyphMetric[];
  explicitKerningPairs: { leftIndex: number; rightIndex: number; value: number }[];
  hasClassKerning: boolean;
  verticalWritingEnabled: boolean;
  vpalEnabled: boolean;
  vpalItems: VpalGlyphMetric[];
  upm: number;
  opticalSideBearingPercent: number;
  exportScaleFactor: number;
  defaultVertAdvance: number;
  vertOriginY: number;
  vertAdvanceOverrideByGlyphIndex: Map<number, number>;
  vertAdvanceOverrideByUnicode: Map<number, number>;
  vertVariantGlyphIndexBySubId: Map<string, number>;
  vertSubstPairs: {
    srcUnicode: number;
    targetUnicode: number;
    vertIndex?: number;
    action?: string;
  }[];
}

export interface BuildGposEntriesResult {
  gposEntries: GposSinglePosEntry[];
  gposKernPairs: GposKernPair[];
  gposClassKernRules: GposClassKernRule[];
  vpalEntries: GposVpalEntry[];
}

/**
 * Builds GPOS palt, PairPos kern, class kern, and vpal entries (including
 * derived vertical substitution variants) for the compiled OpenType font.
 */
export function buildGposEntries({
  font,
  project,
  glyphIndexByUnicode,
  glyphUnicodeByIndex,
  paltEnabled,
  paltItems,
  explicitKerningPairs,
  hasClassKerning,
  verticalWritingEnabled,
  vpalEnabled,
  vpalItems,
  upm,
  opticalSideBearingPercent,
  exportScaleFactor,
  defaultVertAdvance,
  vertOriginY,
  vertAdvanceOverrideByGlyphIndex,
  vertAdvanceOverrideByUnicode,
  vertVariantGlyphIndexBySubId,
  vertSubstPairs,
}: BuildGposEntriesInput): BuildGposEntriesResult {
  const gposEntries: GposSinglePosEntry[] = [];
  if (paltEnabled && paltItems.length > 0) {
    for (const p of paltItems) {
      if (!p.enabled) continue;
      const glyphIndex = glyphIndexByUnicode.get(p.unicode);
      if (typeof glyphIndex !== 'number') continue;
      const glyph = font.glyphs.get(glyphIndex);
      const compiledAdvance =
        typeof glyph.advanceWidth === 'number' && Number.isFinite(glyph.advanceWidth)
          ? Math.round(glyph.advanceWidth)
          : p.originalAdvance;
      const deltaAdvance = Math.round(p.proportionalAdvance) - compiledAdvance;
      if (deltaAdvance !== 0) {
        gposEntries.push({ glyphIndex, xAdvance: deltaAdvance });
      }
    }
  }

  const gposKernPairs: GposKernPair[] = explicitKerningPairs.map((pair) => ({
    leftGlyph: pair.leftIndex,
    rightGlyph: pair.rightIndex,
    value: pair.value,
  }));

  const gposClassKernRules: GposClassKernRule[] = [];
  if (hasClassKerning) {
    const groupById = new Map((project.kerningGroups || []).map((g) => [g.id, g]));
    for (const rule of project.kerningClassPairs || []) {
      if (!rule.enabled || !Number.isFinite(rule.amount) || Math.round(rule.amount) === 0) continue;
      const leftGroup = groupById.get(rule.leftGroupId);
      const rightGroup = groupById.get(rule.rightGroupId);
      if (!leftGroup || !rightGroup || leftGroup.side !== 'left' || rightGroup.side !== 'right') continue;
      const leftGlyphs = leftGroup.glyphUnicodes
        .map((u) => glyphIndexByUnicode.get(u))
        .filter((gid): gid is number => typeof gid === 'number' && gid > 0);
      const rightGlyphs = rightGroup.glyphUnicodes
        .map((u) => glyphIndexByUnicode.get(u))
        .filter((gid): gid is number => typeof gid === 'number' && gid > 0);
      if (leftGlyphs.length > 0 && rightGlyphs.length > 0) {
        gposClassKernRules.push({
          leftGlyphs,
          rightGlyphs,
          value: Math.round(rule.amount),
        });
      }
    }
  }

  const vpalEntries: GposVpalEntry[] = [];
  if (verticalWritingEnabled && vpalEnabled && vpalItems.length > 0) {
    const padding = Math.round(
      upm * (Math.max(0, Math.min(25, opticalSideBearingPercent)) / 100)
    );
    const scaledPadding = Math.round(padding * exportScaleFactor);
    const processedVpalGlyphIndices = new Set<number>();
    const vpalBySourceUnicode = new Map<number, VpalGlyphMetric>();

    for (const v of vpalItems) {
      if (!v.enabled) continue;
      vpalBySourceUnicode.set(v.unicode, v);
      const glyphIndex = glyphIndexByUnicode.get(v.unicode);
      if (typeof glyphIndex !== 'number') continue;
      processedVpalGlyphIndices.add(glyphIndex);
      const baseVertAdv =
        vertAdvanceOverrideByGlyphIndex.get(glyphIndex) ??
        vertAdvanceOverrideByUnicode.get(v.unicode) ??
        defaultVertAdvance;
      const targetAdv = Math.max(100, Math.min(baseVertAdv, Math.round(v.proportionalAdvance)));
      const yAdvance = targetAdv - baseVertAdv;
      let yPlacement = 0;
      const glyph = font.glyphs.get(glyphIndex);
      if (glyph.path && glyph.path.commands && glyph.path.commands.length > 0) {
        try {
          const bbox = glyph.getBoundingBox();
          if (Number.isFinite(bbox.y2)) {
            const topSideBearing = vertOriginY - Math.round(bbox.y2);
            yPlacement = Math.round(topSideBearing - scaledPadding);
          }
        } catch {
          // Keep yPlacement 0 if bbox fails
        }
      }
      if (yAdvance !== 0 || yPlacement !== 0) {
        vpalEntries.push({ glyphIndex, yPlacement, yAdvance });
      }
    }

    const pushDerivedVerticalVpal = (
      targetIdx: number,
      sourceMetric: VpalGlyphMetric,
      preserveSourceAdvance: boolean
    ) => {
      if (processedVpalGlyphIndices.has(targetIdx)) return;
      processedVpalGlyphIndices.add(targetIdx);
      const targetUnicode = glyphUnicodeByIndex.get(targetIdx);
      const baseVertAdv =
        vertAdvanceOverrideByGlyphIndex.get(targetIdx) ??
        (targetUnicode !== undefined ? vertAdvanceOverrideByUnicode.get(targetUnicode) : undefined) ??
        defaultVertAdvance;
      const glyph = font.glyphs.get(targetIdx);
      let bbox: { y1: number; y2: number } | null = null;
      if (glyph.path && glyph.path.commands && glyph.path.commands.length > 0) {
        try {
          const b = glyph.getBoundingBox();
          if (Number.isFinite(b.y1) && Number.isFinite(b.y2)) {
            bbox = { y1: b.y1, y2: b.y2 };
          }
        } catch {
          bbox = null;
        }
      }
      const targetAdv =
        preserveSourceAdvance || !bbox
          ? Math.max(100, Math.min(baseVertAdv, Math.round(sourceMetric.proportionalAdvance)))
          : Math.max(
              100,
              Math.min(baseVertAdv, Math.round(Math.max(0, bbox.y2 - bbox.y1) + scaledPadding * 2))
            );
      const yAdvance = targetAdv - baseVertAdv;
      const yPlacement = bbox ? Math.round(vertOriginY - Math.round(bbox.y2) - scaledPadding) : 0;
      if (yAdvance !== 0 || yPlacement !== 0) {
        vpalEntries.push({ glyphIndex: targetIdx, yPlacement, yAdvance });
      }
    };

    for (const sub of project.openTypeFeatures?.verticalWriting?.substitutions || []) {
      if (!sub.enabled) continue;
      const sourceMetric = vpalBySourceUnicode.get(sub.sourceUnicode);
      if (!sourceMetric) continue;
      const variantIdx = vertVariantGlyphIndexBySubId.get(sub.id);
      if (typeof variantIdx === 'number') {
        pushDerivedVerticalVpal(variantIdx, sourceMetric, true);
      }
      if (sub.sourceUnicode !== sub.vertUnicode) {
        const targetIdx = glyphIndexByUnicode.get(sub.vertUnicode);
        if (typeof targetIdx === 'number') {
          pushDerivedVerticalVpal(targetIdx, sourceMetric, false);
        }
      }
    }

    for (const pair of vertSubstPairs) {
      const sourceMetric = vpalBySourceUnicode.get(pair.srcUnicode);
      if (!sourceMetric) continue;
      const targetIdx = pair.vertIndex ?? glyphIndexByUnicode.get(pair.targetUnicode);
      if (typeof targetIdx === 'number') {
        pushDerivedVerticalVpal(targetIdx, sourceMetric, pair.action === 'shiftTopRight');
      }
    }
  }

  return {
    gposEntries,
    gposKernPairs,
    gposClassKernRules,
    vpalEntries,
  };
}
