import type { FontProject } from '../../types';
import type {
  GposKernPair,
  GposMarkAttachmentPair,
  GposSinglePosEntry,
} from './gposTable';
import {
  parseAndValidateFea,
  type FeaGlyphRef,
  type ParsedFeaResult,
} from './feaParser';

export interface ParseAndMergeFeaGposParams {
  project: FontProject;
  openTypeFeaturesEnabled: boolean;
  featureConfig: FontProject['openTypeFeatures'];
  internalGlyphIndexById: Map<string, number>;
  glyphIndexByUnicode: Map<number, number>;
  gposEntries: GposSinglePosEntry[];
  gposKernPairs: GposKernPair[];
  gposMarkPairs: GposMarkAttachmentPair[];
  gposMkmkPairs: GposMarkAttachmentPair[];
  compileWarnings: string[];
}

export function parseAndMergeFeaIntoGpos({
  project,
  openTypeFeaturesEnabled,
  featureConfig,
  internalGlyphIndexById,
  glyphIndexByUnicode,
  gposEntries,
  gposKernPairs,
  gposMarkPairs,
  gposMkmkPairs,
  compileWarnings,
}: ParseAndMergeFeaGposParams): {
  parsedFea: ParsedFeaResult | null;
  resolveFeaGlyphIndex: (ref: FeaGlyphRef) => number | undefined;
  customGposSingleByTag: Map<string, GposSinglePosEntry[]>;
  customGposPairByTag: Map<string, GposKernPair[]>;
} {
  let parsedFea: ParsedFeaResult | null = null;
  const rawFeaSource =
    openTypeFeaturesEnabled && featureConfig?.enableCustomFea !== false
      ? featureConfig?.customFeaSource
      : undefined;
  if (typeof rawFeaSource === 'string' && rawFeaSource.trim().length > 0) {
    parsedFea = parseAndValidateFea(rawFeaSource, project);
    const errCount = parsedFea.diagnostics.filter((d) => d.severity === 'error').length;
    if (errCount > 0) {
      compileWarnings.push(
        `カスタム .fea ルールに ${errCount} 件の構文エラーがあるため、有効なルールのみ反映しました。`
      );
    }
  }

  const resolveFeaGlyphIndex = (ref: FeaGlyphRef): number | undefined => {
    if (ref.internalGlyphId) {
      return internalGlyphIndexById.get(ref.internalGlyphId);
    }
    if (typeof ref.unicode === 'number') {
      return glyphIndexByUnicode.get(ref.unicode);
    }
    return undefined;
  };

  const customGposSingleByTag = new Map<string, GposSinglePosEntry[]>();
  const customGposPairByTag = new Map<string, GposKernPair[]>();

  if (parsedFea) {
    for (const mr of parsedFea.markRules) {
      const bGid = resolveFeaGlyphIndex(mr.baseOrPrevMark);
      const mGid = resolveFeaGlyphIndex(mr.mark);
      if (typeof bGid !== 'number' || typeof mGid !== 'number' || bGid <= 0 || mGid <= 0) continue;
      const targetList = mr.featureTag === 'mkmk' ? gposMkmkPairs : gposMarkPairs;
      if (
        !targetList.some(
          (p) =>
            p.baseOrPrevMarkGlyph === bGid &&
            p.markGlyph === mGid &&
            p.anchorClass === mr.anchorClass
        )
      ) {
        targetList.push({
          baseOrPrevMarkGlyph: bGid,
          markGlyph: mGid,
          baseAnchor: mr.baseAnchor,
          markAnchor: mr.markAnchor,
          anchorClass: mr.anchorClass,
        });
      }
    }

    const existingKernKeys = new Set(gposKernPairs.map((p) => `${p.leftGlyph}:${p.rightGlyph}`));
    for (const pr of parsedFea.pairPos) {
      if (pr.xAdvance === 0) continue;
      for (const lRef of pr.left) {
        const lGid = resolveFeaGlyphIndex(lRef);
        if (typeof lGid !== 'number' || lGid <= 0) continue;
        for (const rRef of pr.right) {
          const rGid = resolveFeaGlyphIndex(rRef);
          if (typeof rGid !== 'number' || rGid <= 0) continue;
          if (pr.featureTag === 'kern') {
            const k = `${lGid}:${rGid}`;
            if (!existingKernKeys.has(k)) {
              existingKernKeys.add(k);
              gposKernPairs.push({ leftGlyph: lGid, rightGlyph: rGid, value: pr.xAdvance });
            }
          } else {
            const arr = customGposPairByTag.get(pr.featureTag) ?? [];
            arr.push({ leftGlyph: lGid, rightGlyph: rGid, value: pr.xAdvance });
            customGposPairByTag.set(pr.featureTag, arr);
          }
        }
      }
    }

    const existingPaltGids = new Set(gposEntries.map((e) => e.glyphIndex));
    for (const sp of parsedFea.singlePos) {
      const gid = resolveFeaGlyphIndex(sp.target);
      const xAdv = sp.xAdvance ?? 0;
      if (typeof gid !== 'number' || gid <= 0 || xAdv === 0) continue;
      if (sp.featureTag === 'palt' || sp.featureTag === 'pkna') {
        if (!existingPaltGids.has(gid)) {
          existingPaltGids.add(gid);
          gposEntries.push({ glyphIndex: gid, xAdvance: xAdv });
        }
      } else {
        const arr = customGposSingleByTag.get(sp.featureTag) ?? [];
        arr.push({ glyphIndex: gid, xAdvance: xAdv });
        customGposSingleByTag.set(sp.featureTag, arr);
      }
    }
  }

  return {
    parsedFea,
    resolveFeaGlyphIndex,
    customGposSingleByTag,
    customGposPairByTag,
  };
}
