import type * as opentype from 'opentype.js';
import type { FontProject, OpenTypeFeaturesConfig } from '../../types';
import { parseKerningPairKey } from './validation';
import type { KernPair } from './kernTable';
import type { CompiledCaltRule } from './gsubTable';
import { safeFromCodePoint } from './compilerHelpers';
import { buildJapaneseCcmpCandidates } from './japaneseLayoutRules';

export interface VertSubstPairInput {
  srcUnicode: number;
  targetUnicode: number;
  srcIndex?: number;
  vertIndex?: number;
}

export interface CompiledKerningResult {
  validKerningPairs: KernPair[];
  explicitKerningPairs: KernPair[];
  hasClassKerning: boolean;
}

/**
 * Populate `font.kerningPairs` and collect legacy `kern` / explicit GPOS override pairs.
 * Class kerning is expanded first (lowest precedence, capped at 4,000 pairs for legacy `kern`);
 * explicit pairs overwrite class pairs (including explicit `0` overrides).
 */
export function buildCompiledKerningPairs(params: {
  font: opentype.Font;
  project: FontProject;
  configuredKerning: Record<string, number>;
  compileWarnings: string[];
}): CompiledKerningResult {
  const { font, project, configuredKerning, compileWarnings } = params;

  let validKerningPairs: KernPair[] = [];
  let explicitKerningPairs: KernPair[] = [];
  const hasExplicitKerning = Object.keys(configuredKerning).length > 0;
  const hasClassKerning =
    Array.isArray(project.kerningGroups) &&
    project.kerningGroups.length > 0 &&
    Array.isArray(project.kerningClassPairs) &&
    project.kerningClassPairs.some(
      (r) => r.enabled && Number.isFinite(r.amount) && Math.round(r.amount) !== 0
    );

  if (hasExplicitKerning || hasClassKerning) {
    if (!font.kerningPairs) {
      font.kerningPairs = {};
    }

    const kerningPairByIndex = new Map<string, KernPair>();
    const explicitPairByIndex = new Map<string, KernPair>();

    if (hasClassKerning) {
      const groupById = new Map((project.kerningGroups || []).map((g) => [g.id, g]));
      const MAX_LEGACY_CLASS_PAIRS = 4000;
      let expandedCount = 0;
      let droppedLegacyClassPairs = 0;
      for (const rule of project.kerningClassPairs || []) {
        if (!rule.enabled || !Number.isFinite(rule.amount) || Math.round(rule.amount) === 0) continue;
        const leftGroup = groupById.get(rule.leftGroupId);
        const rightGroup = groupById.get(rule.rightGroupId);
        if (!leftGroup || !rightGroup || leftGroup.side !== 'left' || rightGroup.side !== 'right') continue;
        const roundedAmount = Math.round(rule.amount);
        for (const leftU of leftGroup.glyphUnicodes) {
          const leftChar = safeFromCodePoint(leftU);
          if (leftChar === null) continue;
          const leftIdx =
            typeof font.hasChar === 'function' && font.hasChar(leftChar) ? font.charToGlyphIndex(leftChar) : -1;
          if (leftIdx <= 0) continue;
          for (const rightU of rightGroup.glyphUnicodes) {
            const rightChar = safeFromCodePoint(rightU);
            if (rightChar === null) continue;
            const rightIdx =
              typeof font.hasChar === 'function' && font.hasChar(rightChar) ? font.charToGlyphIndex(rightChar) : -1;
            if (rightIdx <= 0) continue;
            const idxKey = `${leftIdx},${rightIdx}`;
            if (expandedCount < MAX_LEGACY_CLASS_PAIRS || kerningPairByIndex.has(idxKey)) {
              if (!kerningPairByIndex.has(idxKey)) expandedCount++;
              font.kerningPairs[idxKey] = roundedAmount;
              kerningPairByIndex.set(idxKey, {
                leftIndex: leftIdx,
                rightIndex: rightIdx,
                value: roundedAmount,
              });
            } else {
              droppedLegacyClassPairs++;
            }
          }
        }
      }
      if (droppedLegacyClassPairs > 0) {
        compileWarnings.push(
          `クラスカーニングの旧 kern テーブル展開が上限 ${MAX_LEGACY_CLASS_PAIRS} 件を超えたため、` +
            `${droppedLegacyClassPairs} 件を旧 kern テーブルから除外しました。` +
            `GPOS のクラスカーニング（PairPos Format 2）にはすべて含まれます。`
        );
      }
    }

    for (const [pairKey, val] of Object.entries(configuredKerning)) {
      if (typeof val !== 'number' || !Number.isFinite(val)) continue;

      const { left, right } = parseKerningPairKey(pairKey);
      if (left === null || right === null) {
        console.warn(`カーニング「${pairKey}」の文字指定が無効なため、書き出し時に除外されます。`);
        continue;
      }
      const leftChar = safeFromCodePoint(left);
      const rightChar = safeFromCodePoint(right);
      if (leftChar === null || rightChar === null) continue;

      const leftIdx =
        typeof font.hasChar === 'function' && font.hasChar(leftChar) ? font.charToGlyphIndex(leftChar) : -1;
      const rightIdx =
        typeof font.hasChar === 'function' && font.hasChar(rightChar) ? font.charToGlyphIndex(rightChar) : -1;

      if (leftIdx > 0 && rightIdx > 0) {
        const roundedVal = Math.round(val);
        const idxKey = `${leftIdx},${rightIdx}`;
        const pairObj: KernPair = {
          leftIndex: leftIdx,
          rightIndex: rightIdx,
          value: roundedVal,
        };
        if (roundedVal === 0) {
          delete font.kerningPairs[idxKey];
          kerningPairByIndex.delete(idxKey);
          if (hasClassKerning) {
            explicitPairByIndex.set(idxKey, pairObj);
          } else {
            explicitPairByIndex.delete(idxKey);
          }
        } else {
          font.kerningPairs[idxKey] = roundedVal;
          kerningPairByIndex.set(idxKey, pairObj);
          explicitPairByIndex.set(idxKey, pairObj);
        }
      } else if (Math.round(val) !== 0) {
        console.warn(`カーニング「${pairKey}」の対象グリフが存在しないため、書き出し時に除外されます。`);
      }
    }
    validKerningPairs = [...kerningPairByIndex.values()];
    explicitKerningPairs = [...explicitPairByIndex.values()];
  }

  return { validKerningPairs, explicitKerningPairs, hasClassKerning };
}

/**
 * Register vertical writing (`vert`/`vrt2`), stylistic set (`ss01`–`ss20`, `hkna`/`vkna`),
 * and ligature substitutions into `font.substitution` in strict alphabetical feature-tag order,
 * and collect compiled `calt` rules for Lookup Type 6 injection.
 */
export function registerGsubFeaturesAndCollectCalt(params: {
  font: opentype.Font;
  vertSubstPairs: VertSubstPairInput[];
  vertVariantGlyphIndexBySubId: Map<string, number>;
  internalGlyphIndexById: Map<string, number>;
  openTypeFeaturesEnabled: boolean;
  verticalWritingEnabled: boolean;
  featureConfig?: OpenTypeFeaturesConfig;
}): CompiledCaltRule[] {
  const {
    font,
    vertSubstPairs,
    vertVariantGlyphIndexBySubId,
    internalGlyphIndexById,
    openTypeFeaturesEnabled,
    verticalWritingEnabled,
    featureConfig,
  } = params;

  const substitutionApi = (font as unknown as {
    substitution?: {
      add?: (
        feature: string,
        substitution: { sub: number[]; by: number },
        script: string
      ) => void;
      addSingle?: (feature: string, substitution: { sub: number; by: number }, script: string) => void;
      getLangSysTable?: (
        script?: string,
        language?: string,
        create?: boolean
      ) => { featureIndexes?: number[] } | undefined;
    };
  }).substitution;

  const autoNfdCcmpEnabled =
    openTypeFeaturesEnabled && featureConfig?.japaneseTypo?.autoNfdCcmp !== false;

  const hasConfiguredSubstitutions =
    vertSubstPairs.length > 0 ||
    vertVariantGlyphIndexBySubId.size > 0 ||
    autoNfdCcmpEnabled ||
    (openTypeFeaturesEnabled &&
      ((featureConfig?.verticalWriting?.substitutions || []).some((sub) => sub.enabled) ||
        (featureConfig?.stylisticSets || []).some((rule) => rule.enabled) ||
        (featureConfig?.ligatures || []).some(
          (ligature) => ligature.enabled && ligature.inputChars.length >= 2
        )));
  if (!substitutionApi && hasConfiguredSubstitutions) {
    throw new Error(
      'OpenType GSUB テーブルの生成に失敗しました: substitution API が利用できません'
    );
  }

  const compiledCaltRules: CompiledCaltRule[] = [];

  if (!substitutionApi) {
    return compiledCaltRules;
  }

  try {
    const unicodeToGlyphIndex = new Map<number, number>();
    for (let i = 0; i < font.glyphs.length; i++) {
      const g = font.glyphs.get(i);
      if (typeof g.unicode === 'number' && g.unicode > 0) {
        unicodeToGlyphIndex.set(g.unicode, i);
      }
      if (Array.isArray(g.unicodes)) {
        for (const u of g.unicodes) {
          if (typeof u === 'number' && u > 0) {
            unicodeToGlyphIndex.set(u, i);
          }
        }
      }
    }

    const additionalScripts = ['hani', 'kana', 'latn'];

    const registeredVertKeys = new Set<string>();
    const vertPairsToRegister: { srcIndex: number; vertIndex: number; features: ('vert' | 'vrt2')[] }[] = [];

    for (const pair of vertSubstPairs) {
      const srcIndex = pair.srcIndex ?? unicodeToGlyphIndex.get(pair.srcUnicode);
      const vertIndex = pair.vertIndex ?? unicodeToGlyphIndex.get(pair.targetUnicode);
      if (
        typeof srcIndex === 'number' &&
        typeof vertIndex === 'number' &&
        srcIndex >= 0 &&
        vertIndex >= 0 &&
        srcIndex !== vertIndex
      ) {
        vertPairsToRegister.push({ srcIndex, vertIndex, features: ['vert', 'vrt2'] });
      }
    }

    if (verticalWritingEnabled) {
      for (const sub of featureConfig?.verticalWriting?.substitutions || []) {
        if (!sub.enabled) continue;
        const srcIndex = unicodeToGlyphIndex.get(sub.sourceUnicode);
        const vertIndex =
          (sub.vertInternalGlyphId ? internalGlyphIndexById.get(sub.vertInternalGlyphId) : undefined) ??
          vertVariantGlyphIndexBySubId.get(sub.id) ??
          unicodeToGlyphIndex.get(sub.vertUnicode);
        if (
          typeof srcIndex === 'number' &&
          typeof vertIndex === 'number' &&
          srcIndex >= 0 &&
          vertIndex >= 0 &&
          srcIndex !== vertIndex
        ) {
          vertPairsToRegister.push({
            srcIndex,
            vertIndex,
            features:
              vertVariantGlyphIndexBySubId.has(sub.id) || Boolean(sub.vertInternalGlyphId)
                ? ['vert', 'vrt2']
                : ['vert'],
          });
        }
      }
    }

    const singleSubsByTag = new Map<string, Array<{ sub: number; by: number }>>();
    const pushSingleSub = (tag: string, sub: number, by: number) => {
      if (sub <= 0 || by <= 0 || sub === by) return;
      const list = singleSubsByTag.get(tag) ?? [];
      list.push({ sub, by });
      singleSubsByTag.set(tag, list);
    };

    for (const entry of vertPairsToRegister) {
      for (const feature of entry.features) {
        const dedupeKey = `${feature}:${entry.srcIndex}:${entry.vertIndex}`;
        if (registeredVertKeys.has(dedupeKey)) continue;
        registeredVertKeys.add(dedupeKey);
        pushSingleSub(feature, entry.srcIndex, entry.vertIndex);
      }
    }

    if (openTypeFeaturesEnabled) {
      for (const ssRule of featureConfig?.stylisticSets || []) {
        if (!ssRule.enabled) continue;
        const tag = (ssRule.tag || '').trim();
        if (
          !/^(ss(0[1-9]|1[0-9]|20)|hkna|vkna|jp78|jp83|jp90|jp04|nlck|trad|ruby|fwid|hwid|pwid)$/.test(
            tag
          )
        ) {
          continue;
        }
        const srcIndex = unicodeToGlyphIndex.get(ssRule.sourceUnicode);
        const byIndex =
          (ssRule.substituteInternalGlyphId
            ? internalGlyphIndexById.get(ssRule.substituteInternalGlyphId)
            : undefined) ?? unicodeToGlyphIndex.get(ssRule.substituteUnicode);
        if (typeof srcIndex === 'number' && typeof byIndex === 'number') {
          pushSingleSub(tag, srcIndex, byIndex);
        }
      }

      for (const caltRule of featureConfig?.contextualAlternates || []) {
        if (!caltRule.enabled) continue;
        const targetCp = caltRule.targetChar.codePointAt(0);
        if (targetCp === undefined) continue;
        const targetGlyphIndex = unicodeToGlyphIndex.get(targetCp);
        const alternateGlyphIndex =
          (caltRule.alternateInternalGlyphId
            ? internalGlyphIndexById.get(caltRule.alternateInternalGlyphId)
            : undefined) ?? unicodeToGlyphIndex.get(caltRule.alternateUnicode);
        if (
          typeof targetGlyphIndex !== 'number' ||
          typeof alternateGlyphIndex !== 'number' ||
          targetGlyphIndex <= 0 ||
          alternateGlyphIndex <= 0 ||
          targetGlyphIndex === alternateGlyphIndex
        ) {
          continue;
        }
        const secondAlternateGlyphIndex =
          (caltRule.secondAlternateInternalGlyphId
            ? internalGlyphIndexById.get(caltRule.secondAlternateInternalGlyphId)
            : undefined) ??
          (typeof caltRule.secondAlternateUnicode === 'number' && caltRule.secondAlternateUnicode > 0
            ? unicodeToGlyphIndex.get(caltRule.secondAlternateUnicode)
            : undefined);
        const contextGlyphIndices = (caltRule.contextChars || [])
          .map((ch) => ch.codePointAt(0))
          .map((cp) => (cp !== undefined ? unicodeToGlyphIndex.get(cp) : undefined))
          .filter((gid): gid is number => typeof gid === 'number' && gid > 0);

        compiledCaltRules.push({
          kind:
            caltRule.trigger === 'after_chars'
              ? 'after_glyphs'
              : caltRule.trigger === 'before_chars'
                ? 'before_glyphs'
                : 'consecutive_repeat',
          targetGlyphIndex,
          alternateGlyphIndex,
          ...(typeof secondAlternateGlyphIndex === 'number' && secondAlternateGlyphIndex > 0
            ? { secondAlternateGlyphIndex }
            : {}),
          ...(contextGlyphIndices.length > 0 ? { contextGlyphIndices } : {}),
        });
      }
    }

    const gsubFailures: string[] = [];
    const recordGsubFailure = (what: string, script: string, err: unknown): void => {
      gsubFailures.push(
        `${what} (${script}): ${err instanceof Error ? err.message : '不明なエラー'}`
      );
    };

    const enabledLigatures = openTypeFeaturesEnabled
      ? [...(featureConfig?.ligatures || [])]
          .filter((ligature) => ligature.enabled && ligature.inputChars.length >= 2)
          .sort((a, b) => {
            if (a.type !== b.type) return a.type < b.type ? -1 : 1;
            return b.inputChars.length - a.inputChars.length;
          })
      : [];
    const ligaturesByTag = new Map<string, typeof enabledLigatures>();
    for (const lig of enabledLigatures) {
      const list = ligaturesByTag.get(lig.type) ?? [];
      list.push(lig);
      ligaturesByTag.set(lig.type, list);
    }
    if (autoNfdCcmpEnabled) {
      const autoCcmpList = buildJapaneseCcmpCandidates(unicodeToGlyphIndex);
      if (autoCcmpList.length > 0) {
        const existingCcmp = ligaturesByTag.get('ccmp') ?? [];
        const existingKeys = new Set(existingCcmp.map((l) => l.inputChars.join('')));
        for (const cand of autoCcmpList) {
          if (existingKeys.has(cand.inputChars.join(''))) continue;
          existingCcmp.push({
            id: cand.id,
            type: 'ccmp',
            name: cand.name,
            inputChars: [...cand.inputChars],
            substituteUnicode: cand.substituteUnicode,
            enabled: true,
          });
        }
        if (existingCcmp.length > 0) {
          ligaturesByTag.set('ccmp', existingCcmp);
        }
      }
    }

    // Register ALL GSUB features in strict alphabetical order of feature tag!
    // opentype.js getFeatureTable asserts `feature >= last created feature`.
    const allGsubTags = Array.from(
      new Set([...ligaturesByTag.keys(), ...singleSubsByTag.keys()])
    ).sort();

    for (const tag of allGsubTags) {
      const ligList = ligaturesByTag.get(tag);
      if (ligList && typeof substitutionApi.add === 'function') {
        for (const ligature of ligList) {
          const sourceIndices = ligature.inputChars
            .map((char) => char.codePointAt(0))
            .map((unicode) => (unicode === undefined ? undefined : unicodeToGlyphIndex.get(unicode)));
          const targetIndex =
            (ligature.substituteInternalGlyphId
              ? internalGlyphIndexById.get(ligature.substituteInternalGlyphId)
              : undefined) ?? unicodeToGlyphIndex.get(ligature.substituteUnicode);
          if (sourceIndices.some((index) => index === undefined) || targetIndex === undefined) continue;
          try {
            substitutionApi.add(
              ligature.type,
              { sub: sourceIndices as number[], by: targetIndex },
              'DFLT'
            );
          } catch (err) {
            recordGsubFailure(`合字 ${ligature.type} (${ligature.inputChars.join('')})`, 'DFLT', err);
          }
        }
      }

      const singleList = singleSubsByTag.get(tag);
      if (singleList && typeof substitutionApi.addSingle === 'function') {
        const seenSingle = new Set<string>();
        for (const entry of singleList) {
          const k = `${entry.sub}:${entry.by}`;
          if (seenSingle.has(k)) continue;
          seenSingle.add(k);
          try {
            substitutionApi.addSingle(tag, { sub: entry.sub, by: entry.by }, 'DFLT');
          } catch (err) {
            recordGsubFailure(`置換 ${tag} (${entry.sub}→${entry.by})`, 'DFLT', err);
          }
        }
      }
    }

    const dfltLangSys = substitutionApi.getLangSysTable?.('DFLT', undefined, false);
    if (dfltLangSys && Array.isArray(dfltLangSys.featureIndexes) && dfltLangSys.featureIndexes.length > 0) {
      for (const script of additionalScripts) {
        const langSys = substitutionApi.getLangSysTable?.(script, undefined, true);
        if (langSys) {
          langSys.featureIndexes = [...dfltLangSys.featureIndexes];
        }
      }
    }

    if (gsubFailures.length > 0) {
      throw new Error(`GSUB 登録に失敗しました: ${gsubFailures.join(' / ')}`);
    }
  } catch (gsubErr) {
    throw new Error(
      `OpenType GSUB テーブルの生成に失敗しました: ${gsubErr instanceof Error ? gsubErr.message : '不明なエラー'}`,
      { cause: gsubErr }
    );
  }

  return compiledCaltRules;
}
