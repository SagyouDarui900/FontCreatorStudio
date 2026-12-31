import { useMemo } from 'react';
import { FontProject } from '../../types';
import { KERNING_PRESET_GROUPS } from '../../utils/metricsHelper';
import { isGlyphCompleted, resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import { parseKerningPairKey } from '../../utils/font/validation';
import {
  buildEffectiveKerningByCodePair,
  codePairKey,
  countActiveClassKerningRules,
  countDistinctKerningPairs,
  expandClassKerningToCodePairMap,
} from '../../utils/kerningPairs';
import {
  findPairKeyInMap,
  hasDrawableGlyph,
  safeCharFromCode,
} from './kerningModalHelpers';
import {
  buildRegisteredPairEntries,
  computePairComparisonLayout,
  filterRegisteredPairEntries,
} from './kerningPairLayout';

export interface UseKerningModalDerivedParams {
  project: FontProject;
  upm: number;
  emScale: number;
  activeTab: 'kerning' | 'groups' | 'scan' | 'sidebearing';
  selectedPairKey: string;
  pairSearchQuery: string;
  sbPreviewChar: string;
}

export function useKerningModalDerived({
  project,
  upm,
  emScale,
  activeTab,
  selectedPairKey,
  pairSearchQuery,
  sbPreviewChar,
}: UseKerningModalDerivedParams) {
  const kerningPairs = useMemo(() => project.kerning || {}, [project.kerning]);
  const kerningGroups = useMemo(() => project.kerningGroups || [], [project.kerningGroups]);
  const kerningClassPairs = useMemo(
    () => project.kerningClassPairs || [],
    [project.kerningClassPairs]
  );

  const availablePreviewChars = useMemo(() => {
    if (activeTab !== 'sidebearing') return [];
    const chars = ['あ', 'い', 'か', '漢', '字', 'A', '1'];
    const completedChars: string[] = [];
    for (const g of Object.values(project.glyphs)) {
      if (!isGlyphCompleted(g)) continue;
      const ch = g.char || safeCharFromCode(g.unicode);
      if (ch) completedChars.push(ch);
      if (completedChars.length >= 12) break;
    }
    return Array.from(new Set([...chars, ...completedChars]));
  }, [project.glyphs, activeTab]);

  // Effective kerning map combining project.kerning + enabled OpenType customKerningPairs (matches compilerCore).
  // The custom pairs win, so the slider, the pair comparison preview,
  // the sample text and the pair count all read this same map (M23).
  const effectiveKerningByCodePair = useMemo(
    () =>
      buildEffectiveKerningByCodePair(
        kerningPairs,
        project.openTypeFeatures?.customKerningPairs,
        project.openTypeFeatures?.enabled !== false,
        kerningGroups,
        kerningClassPairs
      ),
    [kerningPairs, project.openTypeFeatures, kerningGroups, kerningClassPairs]
  );

  // Number of distinct active pairs, the same count the OpenType
  // features modal shows (project.kerning + custom pairs, deduped by
  // code pair). Used by the tab badge and the footer.
  const effectiveKerningPairCount = useMemo(
    () =>
      countDistinctKerningPairs(
        kerningPairs,
        project.openTypeFeatures?.customKerningPairs,
        project.openTypeFeatures?.enabled !== false,
        kerningGroups,
        kerningClassPairs
      ),
    [kerningPairs, project.openTypeFeatures, kerningGroups, kerningClassPairs]
  );

  const classKerningStats = useMemo(
    () => countActiveClassKerningRules(kerningGroups, kerningClassPairs),
    [kerningGroups, kerningClassPairs]
  );

  const classKerningByCodePair = useMemo(
    () => expandClassKerningToCodePairMap(kerningGroups, kerningClassPairs),
    [kerningGroups, kerningClassPairs]
  );

  const leftKerningGroups = useMemo(
    () => kerningGroups.filter((g) => g.side === 'left'),
    [kerningGroups]
  );
  const rightKerningGroups = useMemo(
    () => kerningGroups.filter((g) => g.side === 'right'),
    [kerningGroups]
  );

  // Selected pair character glyphs (supports vector + pixel-only glyphs)
  const pairGlyphs = useMemo(() => {
    const { left, right } = parseKerningPairKey(selectedPairKey);
    const leftChar = safeCharFromCode(left);
    const rightChar = safeCharFromCode(right);
    const leftGlyph = left ? project.glyphs[left] : null;
    const rightGlyph = right ? project.glyphs[right] : null;
    const leftContours = leftGlyph
      ? resolveGlyphContoursForTools(leftGlyph, project.metadata, project.pixelFontSettings)
      : [];
    const rightContours = rightGlyph
      ? resolveGlyphContoursForTools(rightGlyph, project.metadata, project.pixelFontSettings)
      : [];

    return {
      leftCode: left,
      rightCode: right,
      leftChar,
      rightChar,
      leftGlyph,
      rightGlyph,
      leftContours,
      rightContours,
      leftDrawable: hasDrawableGlyph(leftGlyph),
      rightDrawable: hasDrawableGlyph(rightGlyph),
    };
  }, [selectedPairKey, project.glyphs, project.metadata, project.pixelFontSettings]);

  const matchedRegisteredKey = useMemo(() => {
    if (!pairGlyphs.leftCode || !pairGlyphs.rightCode) return null;
    return findPairKeyInMap(kerningPairs, pairGlyphs.leftCode, pairGlyphs.rightCode);
  }, [kerningPairs, pairGlyphs.leftCode, pairGlyphs.rightCode]);

  const isSelectedPairRegistered = Boolean(matchedRegisteredKey);

  // Recommended preset (if any) without pretending it is already registered
  const recommendedPresetValue = useMemo(() => {
    if (!pairGlyphs.leftChar || !pairGlyphs.rightChar) return null;
    for (const group of KERNING_PRESET_GROUPS) {
      const match = group.pairs.find(
        (p) => p.left === pairGlyphs.leftChar && p.right === pairGlyphs.rightChar
      );
      if (match) return Math.round(match.defaultVal * emScale);
    }
    return null;
  }, [pairGlyphs.leftChar, pairGlyphs.rightChar, emScale]);

  // The value the slider and the pair comparison preview show: the
  // effective value (custom pair wins), the same value the sample text
  // preview and the export use. A pair that only exists as a custom
  // pair shows its custom value instead of 0.
  const currentPairValue = useMemo(() => {
    if (pairGlyphs.leftCode && pairGlyphs.rightCode) {
      const effective = effectiveKerningByCodePair.get(
        codePairKey(pairGlyphs.leftCode, pairGlyphs.rightCode)
      );
      if (effective !== undefined) return effective;
    }
    return 0;
  }, [pairGlyphs.leftCode, pairGlyphs.rightCode, effectiveKerningByCodePair]);

  // True when the selected pair has an effective value at all, even if
  // it only exists as an OpenType custom pair.
  const hasEffectivePairValue = Boolean(
    pairGlyphs.leftCode &&
      pairGlyphs.rightCode &&
      effectiveKerningByCodePair.has(codePairKey(pairGlyphs.leftCode, pairGlyphs.rightCode))
  );

  const openTypeEnabled = project.openTypeFeatures?.enabled !== false;

  const customKerningAmountByCodePair = useMemo(() => {
    const map = new Map<string, number>();
    if (!openTypeEnabled) return map;
    for (const cp of project.openTypeFeatures?.customKerningPairs || []) {
      if (cp.enabled && Number.isFinite(cp.amount)) {
        map.set(codePairKey(cp.firstUnicode, cp.secondUnicode), cp.amount);
      }
    }
    return map;
  }, [openTypeEnabled, project.openTypeFeatures?.customKerningPairs]);

  const registeredPairEntries = useMemo(
    () =>
      buildRegisteredPairEntries({
        kerningPairs,
        openTypeEnabled,
        customKerningPairs: project.openTypeFeatures?.customKerningPairs,
        customKerningAmountByCodePair,
        classKerningByCodePair,
      }),
    [
      kerningPairs,
      openTypeEnabled,
      project.openTypeFeatures?.customKerningPairs,
      customKerningAmountByCodePair,
      classKerningByCodePair,
    ]
  );

  const selectedPairEntry = useMemo(() => {
    if (!pairGlyphs.leftCode || !pairGlyphs.rightCode) return undefined;
    const targetCp = codePairKey(pairGlyphs.leftCode, pairGlyphs.rightCode);
    return registeredPairEntries.find((entry) => {
      const { left, right } = parseKerningPairKey(entry.pairKey);
      return left !== null && right !== null && codePairKey(left, right) === targetCp;
    });
  }, [pairGlyphs.leftCode, pairGlyphs.rightCode, registeredPairEntries]);

  const canAdjustSelectedPair = Boolean(
    pairGlyphs.leftCode &&
      pairGlyphs.rightCode &&
      pairGlyphs.leftGlyph &&
      pairGlyphs.rightGlyph &&
      pairGlyphs.leftDrawable &&
      pairGlyphs.rightDrawable
  );

  const ivsVariantCount = useMemo(
    () => Object.keys(project.ivsVariants || {}).length,
    [project.ivsVariants]
  );

  // Preview Glyph for Sidebearings (supports vector + pixel-only glyphs)
  const sbPreviewGlyph = useMemo(() => {
    const code = sbPreviewChar.codePointAt(0);
    if (!code) return null;
    return project.glyphs[code] || null;
  }, [sbPreviewChar, project.glyphs]);

  const sbPreviewContours = useMemo(() => {
    if (!sbPreviewGlyph) return [];
    return resolveGlyphContoursForTools(
      sbPreviewGlyph,
      project.metadata,
      project.pixelFontSettings
    );
  }, [sbPreviewGlyph, project.metadata, project.pixelFontSettings]);

  const pairComparisonLayout = useMemo(
    () => computePairComparisonLayout(pairGlyphs, upm, currentPairValue),
    [pairGlyphs, upm, currentPairValue]
  );

  const filteredRegisteredPairs = useMemo(
    () => filterRegisteredPairEntries(registeredPairEntries, pairSearchQuery),
    [registeredPairEntries, pairSearchQuery]
  );

  return {
    kerningPairs,
    kerningGroups,
    kerningClassPairs,
    availablePreviewChars,
    effectiveKerningByCodePair,
    effectiveKerningPairCount,
    classKerningStats,
    classKerningByCodePair,
    leftKerningGroups,
    rightKerningGroups,
    pairGlyphs,
    matchedRegisteredKey,
    isSelectedPairRegistered,
    recommendedPresetValue,
    currentPairValue,
    hasEffectivePairValue,
    customKerningAmountByCodePair,
    registeredPairEntries,
    selectedPairEntry,
    canAdjustSelectedPair,
    ivsVariantCount,
    sbPreviewGlyph,
    sbPreviewContours,
    pairComparisonLayout,
    filteredRegisteredPairs,
  };
}
