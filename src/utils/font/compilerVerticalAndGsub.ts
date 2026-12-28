import type * as opentype from 'opentype.js';
import {
  buildVheaTableBytes,
  buildVmtxTableBytes,
  buildVorgTableBytes,
  type VmtxEntry,
  type VorgEntry,
} from './gposTable';
import {
  injectCaltLookupIntoGsub,
  injectCustomGsubFeatures,
  type CustomGsubFeatureSpec,
} from './gsubTable';
import type { FeaGlyphRef, ParsedFeaResult } from './feaParser';

export interface BuildVerticalTablesInput {
  font: opentype.Font;
  upm: number;
  lineGap: number;
  defaultVertAdvance: number;
  vertOriginY: number;
  vertAdvanceOverrideByGlyphIndex: Map<number, number>;
  vertAdvanceOverrideByUnicode: Map<number, number>;
  vertOriginYOverrideByGlyphIndex: Map<number, number>;
  vertOriginYOverrideByUnicode: Map<number, number>;
  vertTsbOverrideByGlyphIndex: Map<number, number>;
  vertTsbOverrideByUnicode: Map<number, number>;
}

/**
 * Builds SFNT `vmtx`, `vhea`, and `VORG` table bytes for vertical writing mode.
 */
export function buildVerticalMetricTables({
  font,
  upm,
  lineGap,
  defaultVertAdvance,
  vertOriginY,
  vertAdvanceOverrideByGlyphIndex,
  vertAdvanceOverrideByUnicode,
  vertOriginYOverrideByGlyphIndex,
  vertOriginYOverrideByUnicode,
  vertTsbOverrideByGlyphIndex,
  vertTsbOverrideByUnicode,
}: BuildVerticalTablesInput): { tag: string; data: Uint8Array }[] {
  const numGlyphs = font.glyphs.length;
  const vmtxEntries: VmtxEntry[] = [];
  const vorgEntries: VorgEntry[] = [];
  let advanceHeightMax = 0;
  let minTopSideBearing = Number.POSITIVE_INFINITY;
  let minBottomSideBearing = Number.POSITIVE_INFINITY;
  let xMaxExtent = 0;

  for (let i = 0; i < numGlyphs; i++) {
    const glyph = font.glyphs.get(i);
    const glyphUnicode = typeof glyph.unicode === 'number' ? glyph.unicode : undefined;
    const advanceHeight =
      vertAdvanceOverrideByGlyphIndex.get(i) ??
      (glyphUnicode !== undefined ? vertAdvanceOverrideByUnicode.get(glyphUnicode) : undefined) ??
      defaultVertAdvance;
    const glyphVertOriginY =
      vertOriginYOverrideByGlyphIndex.get(i) ??
      (glyphUnicode !== undefined ? vertOriginYOverrideByUnicode.get(glyphUnicode) : undefined) ??
      vertOriginY;
    if (glyphVertOriginY !== vertOriginY) {
      vorgEntries.push({ glyphIndex: i, vertOriginY: glyphVertOriginY });
    }
    const tsbOverride =
      vertTsbOverrideByGlyphIndex.get(i) ??
      (glyphUnicode !== undefined ? vertTsbOverrideByUnicode.get(glyphUnicode) : undefined);
    let topSideBearing = tsbOverride !== undefined ? tsbOverride : 0;
    let glyphHeight = 0;
    let glyphWidth = 0;
    if (glyph.path && glyph.path.commands && glyph.path.commands.length > 0) {
      try {
        const bbox = glyph.getBoundingBox();
        if (
          Number.isFinite(bbox.y1) &&
          Number.isFinite(bbox.y2) &&
          Number.isFinite(bbox.x1) &&
          Number.isFinite(bbox.x2)
        ) {
          if (tsbOverride === undefined) {
            topSideBearing = glyphVertOriginY - Math.round(bbox.y2);
          }
          glyphHeight = Math.round(bbox.y2 - bbox.y1);
          glyphWidth = Math.round(bbox.x2 - bbox.x1);
        }
      } catch {
        // Keep tsbOverride or 0 when bbox cannot be read.
      }
    }
    vmtxEntries.push({ glyphIndex: i, advanceHeight, topSideBearing });
    if (advanceHeight > advanceHeightMax) advanceHeightMax = advanceHeight;
    if (topSideBearing < minTopSideBearing) minTopSideBearing = topSideBearing;
    const bottomSideBearing = advanceHeight - topSideBearing - glyphHeight;
    if (bottomSideBearing < minBottomSideBearing) minBottomSideBearing = bottomSideBearing;
    if (glyphWidth > xMaxExtent) xMaxExtent = glyphWidth;
  }

  const vertHalfEm = Math.round(upm / 2);
  return [
    {
      tag: 'vmtx',
      data: buildVmtxTableBytes(vmtxEntries, numGlyphs, defaultVertAdvance),
    },
    {
      tag: 'vhea',
      data: buildVheaTableBytes({
        ascender: vertHalfEm,
        descender: -vertHalfEm,
        lineGap,
        advanceHeightMax,
        minTopSideBearing:
          minTopSideBearing === Number.POSITIVE_INFINITY ? 0 : minTopSideBearing,
        minBottomSideBearing:
          minBottomSideBearing === Number.POSITIVE_INFINITY ? 0 : minBottomSideBearing,
        xMaxExtent,
        numberOfVMetrics: numGlyphs,
      }),
    },
    {
      tag: 'VORG',
      data: buildVorgTableBytes(vertOriginY, vorgEntries),
    },
  ];
}

export interface PatchGsubTableInput {
  initialGsub: Uint8Array | null;
  compiledCaltRules: Parameters<typeof injectCaltLookupIntoGsub>[1];
  parsedFea: ParsedFeaResult | null;
  vertSubstPairs: { srcIndex?: number; srcUnicode: number; vertIndex?: number; targetUnicode: number }[];
  glyphIndexByUnicode: Map<number, number>;
  resolveFeaGlyphIndex: (ref: FeaGlyphRef) => number | undefined;
}

/**
 * Patches an existing GSUB table with `calt` contextual lookups and optional
 * custom `.fea` single/ligature substitutions while skipping duplicate `vert` rules.
 */
export function buildPatchedGsubTable({
  initialGsub,
  compiledCaltRules,
  parsedFea,
  vertSubstPairs,
  glyphIndexByUnicode,
  resolveFeaGlyphIndex,
}: PatchGsubTableInput): { table: Uint8Array | null; warnings: string[] } {
  let currentGsub = initialGsub;
  let gsubModified = false;
  const warnings: string[] = [];

  if (compiledCaltRules.length > 0) {
    const patchedGsub = injectCaltLookupIntoGsub(currentGsub, compiledCaltRules);
    if (patchedGsub && patchedGsub !== currentGsub) {
      currentGsub = patchedGsub;
      gsubModified = true;
    } else {
      warnings.push(
        '文脈依存字形 (calt) ルールの有効な GSUB テーブルを構築できなかったため、calt 置換は書き出されませんでした。'
      );
    }
  }

  if (parsedFea && (parsedFea.singleSubs.length > 0 || parsedFea.ligatureSubs.length > 0)) {
    const byTag = new Map<string, CustomGsubFeatureSpec>();
    const getOrCreate = (tag: string): CustomGsubFeatureSpec => {
      const cleanTag = tag.padEnd(4, ' ').slice(0, 4);
      let item = byTag.get(cleanTag);
      if (!item) {
        item = { tag: cleanTag, singleSubs: [], ligatures: [] };
        byTag.set(cleanTag, item);
      }
      return item;
    };
    const vertAlreadyHas = new Set<string>(
      vertSubstPairs.map((p) => {
        const s = p.srcIndex ?? glyphIndexByUnicode.get(p.srcUnicode) ?? -1;
        const t = p.vertIndex ?? glyphIndexByUnicode.get(p.targetUnicode) ?? -1;
        return `${s}:${t}`;
      })
    );
    for (const ss of parsedFea.singleSubs) {
      const subIdx = resolveFeaGlyphIndex(ss.sub);
      const byIdx = resolveFeaGlyphIndex(ss.by);
      if (typeof subIdx !== 'number' || typeof byIdx !== 'number' || subIdx <= 0 || byIdx <= 0) continue;
      if (ss.featureTag === 'vert' && vertAlreadyHas.has(`${subIdx}:${byIdx}`)) continue;
      getOrCreate(ss.featureTag).singleSubs.push({ sub: subIdx, by: byIdx });
    }
    for (const lig of parsedFea.ligatureSubs) {
      const inputIdxs = lig.inputs.map(resolveFeaGlyphIndex);
      const byIdx = resolveFeaGlyphIndex(lig.by);
      if (inputIdxs.some((g) => typeof g !== 'number' || g <= 0) || typeof byIdx !== 'number' || byIdx <= 0) {
        continue;
      }
      getOrCreate(lig.featureTag).ligatures.push({
        inputs: inputIdxs as number[],
        by: byIdx,
      });
    }
    const specs = Array.from(byTag.values()).filter(
      (s) => s.singleSubs.length > 0 || s.ligatures.length > 0
    );
    if (specs.length > 0) {
      const patchedCustom = injectCustomGsubFeatures(currentGsub, specs);
      if (patchedCustom && patchedCustom !== currentGsub) {
        currentGsub = patchedCustom;
        gsubModified = true;
      } else {
        warnings.push(
          'カスタム .fea の GSUB 置換ルールが有効なエントリにならなかったため、GSUB への反映をスキップしました。'
        );
      }
    }
  }

  return {
    table: gsubModified && currentGsub ? currentGsub : null,
    warnings,
  };
}
