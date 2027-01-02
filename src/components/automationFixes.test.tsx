// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { FontProject, GlyphData, PathContour } from '../types';
import { executeApplyWeightToProject, executeApplyMasterInterp, executeAutoAlignMasterB } from './weightInterp/weightApplyActions';
import { computeAutoKernAllPairs } from './kerning/kerningBatchActions';
import { updateKerningPairValueAction } from './kerning/kerningPairActions';
import { executeApplyToCurrentGlyph } from './gridFitting/gridFittingApplyActions';
import { useOpenTypeRuleActions } from './openTypeFeatures/useOpenTypeRuleActions';
import { buildDefaultOpenTypeFeaturesConfig } from './openTypeFeatures/openTypePresets';
import { updateProjectGlyphLsb, updateProjectGlyphTranslate } from './metricsWindow/glyphMetricsUpdaters';
import { MetricsNumericalTable } from './metricsWindow/MetricsNumericalTable';
import { useWeightInterpolationState } from './weightInterp/useWeightInterpolationState';
import { useBatchNormalizeState } from './batch/useBatchNormalizeState';
import { useMissingRelatedWizard } from './glyphSynthesis/hooks/useMissingRelatedWizard';
import { batchAdjustSidebearings } from '../utils/metricsHelper';
import { getThemeClasses } from '../utils/theme';
import { FontMergeModal } from './FontMergeModal';

function makeRect(minX: number, minY: number, maxX: number, maxY: number, id = 'r'): PathContour {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}-0`, x: minX, y: minY, type: 'corner' },
      { id: `${id}-1`, x: maxX, y: minY, type: 'corner' },
      { id: `${id}-2`, x: maxX, y: maxY, type: 'corner' },
      { id: `${id}-3`, x: minX, y: maxY, type: 'corner' },
    ],
  };
}

function makeProject(id: string, familyName: string, glyphs: Record<number, GlyphData>): FontProject {
  return {
    id,
    name: familyName,
    metadata: {
      familyName,
      styleName: 'Regular',
      version: '1.0',
      unitsPerEm: 1000,
      ascender: 880,
      descender: -120,
      lineGap: 0,
      capHeight: 720,
      xHeight: 500,
      copyright: '',
      designer: '',
    },
    glyphs,
    kerning: {},
    createdAt: 1,
    updatedAt: 1,
  };
}

describe('automation and font tuning fixes', () => {
  it('preserves negative LSB overhang in executeApplyWeightToProject', () => {
    const aCode = 0x41;
    const glyph: GlyphData = {
      unicode: aCode,
      char: 'A',
      name: 'A',
      advanceWidth: 600,
      lsb: -40,
      contours: [makeRect(-40, 100, 460, 700)],
      updatedAt: 1,
    };
    let proj = makeProject('p1', 'TestFont', { [aCode]: glyph });
    const setProject: React.Dispatch<React.SetStateAction<FontProject>> = (updater) => {
      proj = typeof updater === 'function' ? updater(proj) : updater;
    };

    executeApplyWeightToProject({
      project: proj,
      setProject,
      weightDelta: 20,
      scaledWeightDelta: 20,
      scope: 'current',
      upm: 1000,
      adjustAdvanceWidth: false,
      targetGlyphs: [glyph],
      targetIvsVariants: [],
      lockedTargetCount: 0,
      resolveGlyphContours: (g) => g?.contours || [],
      onClose: vi.fn(),
    });

    expect(proj.glyphs[aCode].lsb).toBeLessThan(0);
  });

  it('clears componentRefs, handles 1D vertical bbox LSB, and re-checks lock in weightMasterInterpActions', () => {
    const aCode = 0x41;
    const bCode = 0x42;
    const glyphA: GlyphData = {
      unicode: aCode,
      char: 'A',
      name: 'A',
      advanceWidth: 600,
      lsb: 120,
      componentRefs: [{ id: 'ref-1', sourceType: 'glyph', sourceId: 'u3042', contourIds: ['r'], offset: { x: 0, y: 0 }, scale: { x: 1, y: 1 } }],
      contours: [makeRect(100, 100, 300, 700)],
      updatedAt: 1,
    };
    const glyphB: GlyphData = {
      unicode: bCode,
      char: 'B',
      name: 'B',
      advanceWidth: 600,
      lsb: 100,
      componentRefs: [{ id: 'ref-2', sourceType: 'glyph', sourceId: 'u3042', contourIds: ['rev'], offset: { x: 0, y: 0 }, scale: { x: 1, y: 1 } }],
      contours: [makeRect(100, 100, 300, 700).nodes.reverse().reduce<PathContour>(
        (acc, n) => ({ ...acc, nodes: [...acc.nodes, n] }),
        { id: 'rev', closed: true, nodes: [] }
      )],
      updatedAt: 1,
    };
    let proj = makeProject('p1', 'TestFont', { [aCode]: glyphA, [bCode]: glyphB });
    const setProject: React.Dispatch<React.SetStateAction<FontProject>> = (updater) => {
      proj = typeof updater === 'function' ? updater(proj) : updater;
    };

    const verticalLine: PathContour = {
      id: 'vline',
      closed: false,
      nodes: [
        { id: 'v0', x: 240, y: 100, type: 'corner' },
        { id: 'v1', x: 240, y: 700, type: 'corner' },
      ],
    };

    executeApplyMasterInterp({
      project: proj,
      setProject,
      selectedUnicode: aCode,
      selectedGlyph: glyphA,
      activeIvsVariant: null,
      masterAUnicode: aCode,
      masterBUnicode: bCode,
      masterInterpContours: [verticalLine],
      interpFactor: 0.5,
      glyphA,
      glyphB,
      upm: 1000,
      onClose: vi.fn(),
    });

    expect(proj.glyphs[aCode].componentRefs).toBeUndefined();
    expect(proj.glyphs[aCode].lsb).toBe(240);

    // Ensure updater re-checks lock state if glyph became locked before commit
    const snapshotBeforeLock = proj;
    proj = {
      ...proj,
      glyphs: { ...proj.glyphs, [aCode]: { ...proj.glyphs[aCode], locked: true } },
    };
    executeApplyMasterInterp({
      project: snapshotBeforeLock,
      setProject,
      selectedUnicode: aCode,
      selectedGlyph: snapshotBeforeLock.glyphs[aCode],
      activeIvsVariant: null,
      masterAUnicode: aCode,
      masterBUnicode: bCode,
      masterInterpContours: [makeRect(10, 10, 90, 90)],
      interpFactor: 0.5,
      glyphA,
      glyphB,
      upm: 1000,
      onClose: vi.fn(),
    });
    expect(proj.glyphs[aCode].contours?.[0].id).toBe('vline');

    // Auto-align master B also clears stale componentRefs
    executeAutoAlignMasterB({
      glyphAContours: glyphA.contours!,
      glyphBContours: glyphB.contours!,
      masterAUnicode: aCode,
      masterBUnicode: bCode,
      glyphB,
      setProject,
    });
    expect(proj.glyphs[bCode].componentRefs).toBeUndefined();
  });

  it('skips incomplete placeholder glyphs in computeAutoKernAllPairs', () => {
    const aCode = 0x41; // A
    const vCode = 0x56; // V
    const tCode = 0x54; // T (empty placeholder)
    const proj = makeProject('p1', 'TestFont', {
      [aCode]: {
        unicode: aCode,
        char: 'A',
        name: 'A',
        advanceWidth: 600,
        lsb: 40,
        contours: [makeRect(40, 100, 560, 700)],
        updatedAt: 1,
      },
      [vCode]: {
        unicode: vCode,
        char: 'V',
        name: 'V',
        advanceWidth: 600,
        lsb: 40,
        contours: [makeRect(40, 100, 560, 700)],
        updatedAt: 1,
      },
      [tCode]: {
        unicode: tCode,
        char: 'T',
        name: 'T',
        advanceWidth: 600,
        lsb: 0,
        contours: [],
        updatedAt: 1,
      },
    });
    proj.kerning = { 'A,T': -10, 'T,A': -10 };

    const res = computeAutoKernAllPairs({
      project: proj,
      autoKernTargetGap: 60,
      autoKernMinDelta: 1,
      autoKernOverwrite: true,
      upm: 1000,
      pixelOptions: {},
      customKerningAmountByCodePair: new Map(),
      classKerningByCodePair: new Map(),
    });

    expect(res.kerningPatch['A,T']).toBeUndefined();
    expect(res.kerningPatch['T,A']).toBeUndefined();
  });

  it('prefers commitAtomicBatch over commitHistory for single-glyph grid fitting', () => {
    const aCode = 0x41;
    const glyph: GlyphData = {
      unicode: aCode,
      char: 'A',
      name: 'A',
      advanceWidth: 600,
      lsb: 100,
      contours: [makeRect(100, 100, 500, 700)],
      updatedAt: 1,
    };
    const proj = makeProject('p1', 'TestFont', { [aCode]: glyph });
    const commitAtomicBatch = vi.fn();
    const commitHistory = vi.fn();

    executeApplyToCurrentGlyph({
      selectedIvsKey: null,
      selectedIvsVariant: null,
      currentGlyph: glyph,
      selectedUnicode: aCode,
      selectedPpem: 16,
      upm: 1000,
      config: {
        snapStrength: 1,
        snapTolerance: 1,
        minStemWidthPx: 1,
        snapVertical: true,
        snapHorizontal: true,
        snapMetrics: false,
        adjustHandles: false,
      },
      metadata: proj.metadata,
      setProject: vi.fn(),
      commitAtomicBatch,
      commitHistory,
      onShowToast: vi.fn(),
    });

    expect(commitAtomicBatch).toHaveBeenCalledWith([aCode], undefined, { label: 'grid-fitting-single' });
    expect(commitHistory).not.toHaveBeenCalled();
  });

  it('computes auto-detect vertical glyph toast count accurately even when state updater runs twice', () => {
    const baseConfig = buildDefaultOpenTypeFeaturesConfig();
    const sampleSub = baseConfig.verticalWriting.substitutions[0];
    const existingUnicodes = new Set<number>([sampleSub.sourceUnicode]);
    const onShowToast = vi.fn();
    const updateFeatures = vi.fn((updater: (c: typeof baseConfig) => typeof baseConfig) => {
      // Simulate React StrictMode double-invocation of updater
      updater(baseConfig);
      updater(baseConfig);
    });
    let captured: ReturnType<typeof useOpenTypeRuleActions> | null = null;

    function Harness() {
      captured = useOpenTypeRuleActions({
        project: makeProject('p1', 'Test', {}),
        setProject: vi.fn(),
        config: baseConfig,
        existingUnicodes,
        opticalSideBearingPercent: 5,
        mergeEffectiveFeatures: () => baseConfig,
        updateFeatures,
        onShowToast,
      });
      return null;
    }

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(<Harness />);
    });

    act(() => {
      captured!.handleAutoDetectVerticalGlyphs();
    });

    expect(updateFeatures).toHaveBeenCalledTimes(1);
    expect(onShowToast).toHaveBeenCalledWith(
      '作字済みグリフから 1 件の縦書き対応ルールを自動有効化しました',
      'success'
    );

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('updates outputFamilyName when switching projects in FontMergeModal', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const projA = makeProject('proj-a', 'AlphaFont', {});
    const projB = makeProject('proj-b', 'BetaFont', {});

    act(() => {
      root.render(
        <FontMergeModal
          isOpen={true}
          onClose={vi.fn()}
          project={projA}
          setProject={vi.fn()}
          theme="light"
        />
      );
    });

    const getNameInput = () =>
      Array.from(container.querySelectorAll('input[type="text"]')).find((el) =>
        (el as HTMLInputElement).value.includes('Merged')
      ) as HTMLInputElement;

    expect(getNameInput().value).toBe('AlphaFont Merged');

    act(() => {
      root.render(
        <FontMergeModal
          isOpen={true}
          onClose={vi.fn()}
          project={projB}
          setProject={vi.fn()}
          theme="light"
        />
      );
    });

    expect(getNameInput().value).toBe('BetaFont Merged');

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('deduplicates kerning alias keys when updating or auto-kerning pairs', () => {
    const aCode = 0x41;
    const vCode = 0x56;
    let proj = makeProject('p1', 'Test', {
      [aCode]: { unicode: aCode, char: 'A', name: 'A', advanceWidth: 600, lsb: 40, contours: [makeRect(40, 100, 560, 700)], updatedAt: 1 },
      [vCode]: { unicode: vCode, char: 'V', name: 'V', advanceWidth: 600, lsb: 40, contours: [makeRect(40, 100, 560, 700)], updatedAt: 1 },
    });
    proj.kerning = { 'A,V': -30, AV: -15, '65_86': -20, 'U+0041,U+0056': -12 };

    updateKerningPairValueAction({
      val: -45,
      project: proj,
      pairGlyphs: { leftCode: aCode, rightCode: vCode, leftChar: 'A', rightChar: 'V', leftDrawable: true, rightDrawable: true },
      matchedRegisteredKey: 'A,V',
      selectedPairKey: 'A,V',
      hasCommittedSliderHistory: true,
      commitKerningHistory: vi.fn(),
      updateProject: (updater) => {
        proj = updater(proj);
      },
      setSelectedPairKey: vi.fn(),
      notify: vi.fn(),
    });

    expect(proj.kerning).toEqual({ 'A,V': -45 });

    const autoRes = computeAutoKernAllPairs({
      project: { ...proj, kerning: { 'A,V': -2, AV: -10, 'U+0041,U+0056': -5 } },
      autoKernTargetGap: 60,
      autoKernMinDelta: 1,
      autoKernOverwrite: true,
      upm: 1000,
      pixelOptions: {},
      customKerningAmountByCodePair: new Map(),
      classKerningByCodePair: new Map(),
    });
    expect(autoRes.removedAliasKeys).toContain('AV');
    expect(autoRes.removedAliasKeys).toContain('U+0041,U+0056');
  });

  it('clears stale hybrid fields when shifting vector outlines in metrics helpers', () => {
    const aCode = 0x41;
    const hybridGlyph: GlyphData = {
      unicode: aCode,
      char: 'A',
      name: 'A',
      advanceWidth: 600,
      lsb: 100,
      contours: [makeRect(100, 100, 500, 700)],
      pixelData: { width: 1, height: 1, data: [1] },
      vectorContoursBackup: [makeRect(100, 100, 500, 700)],
      componentRefs: [{ id: 'c1', sourceType: 'glyph', sourceId: 'u3042', contourIds: ['r'], offset: { x: 0, y: 0 }, scale: { x: 1, y: 1 } }],
      updatedAt: 1,
    };
    const proj = makeProject('p1', 'Test', { [aCode]: hybridGlyph });

    const afterLsb = updateProjectGlyphLsb(proj, aCode, 60);
    expect(afterLsb.glyphs[aCode].pixelData).toBeUndefined();
    expect(afterLsb.glyphs[aCode].vectorContoursBackup).toBeUndefined();
    expect(afterLsb.glyphs[aCode].componentRefs).toBeUndefined();

    const afterTranslate = updateProjectGlyphTranslate(proj, aCode, 20, 0);
    expect(afterTranslate.glyphs[aCode].pixelData).toBeUndefined();
    expect(afterTranslate.glyphs[aCode].vectorContoursBackup).toBeUndefined();
    expect(afterTranslate.glyphs[aCode].componentRefs).toBeUndefined();

    const batchRes = batchAdjustSidebearings(proj.glyphs, {
      scope: 'all',
      unitsPerEm: 1000,
      mode: 'proportional',
      lsb: 60,
      rsb: 60,
    });
    expect(batchRes.updatedGlyphs[aCode].pixelData).toBeUndefined();
    expect(batchRes.updatedGlyphs[aCode].vectorContoursBackup).toBeUndefined();
    expect(batchRes.updatedGlyphs[aCode].componentRefs).toBeUndefined();
  });

  it('resets varMasterProjects on project switch and rescales batch offsets on UPM change', () => {
    const aCode = 0x41;
    const glyph: GlyphData = {
      unicode: aCode,
      char: 'A',
      name: 'A',
      advanceWidth: 600,
      lsb: 40,
      contours: [makeRect(40, 100, 560, 700)],
      updatedAt: 1,
    };
    const projA = makeProject('proj-a', 'A', { [aCode]: glyph });
    const projB = makeProject('proj-b', 'B', { [aCode]: glyph });
    projB.metadata.unitsPerEm = 2000;

    let interpState: ReturnType<typeof useWeightInterpolationState> | null = null;
    let batchState: ReturnType<typeof useBatchNormalizeState> | null = null;

    function Harness({ proj }: { proj: FontProject }) {
      interpState = useWeightInterpolationState({
        isOpen: true,
        onClose: vi.fn(),
        project: proj,
        selectedUnicode: aCode,
      });
      batchState = useBatchNormalizeState({
        isOpen: true,
        onClose: vi.fn(),
        project: proj,
        selectedUnicode: aCode,
        persistedState: { persistedUpm: 1000, offsetX: 50, offsetY: -20, sizePreset: 'standard' },
        isTopModal: false,
      });
      return null;
    }

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(<Harness proj={projA} />);
    });

    act(() => {
      interpState!.setVarMasterProjects({ wghtMax: projA });
    });
    expect(interpState!.varMasterProjects.wghtMax).toBe(projA);

    act(() => {
      root.render(<Harness proj={projB} />);
    });
    expect(interpState!.varMasterProjects).toEqual({});
    expect(batchState!.offsetX).toBe(100);
    expect(batchState!.offsetY).toBe(-40);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('preserves manual unchecks in useMissingRelatedWizard when new candidates appear while open', () => {
    const kaCode = 0x304b; // か -> が missing
    const saCode = 0x3055; // さ -> ざ missing
    const proj1 = makeProject('p1', 'Kana', {
      [kaCode]: { unicode: kaCode, char: 'か', name: 'ka', advanceWidth: 1000, lsb: 100, contours: [makeRect(100, 100, 700, 700)], updatedAt: 1 },
    });
    const proj2 = makeProject('p1', 'Kana', {
      ...proj1.glyphs,
      [saCode]: { unicode: saCode, char: 'さ', name: 'sa', advanceWidth: 1000, lsb: 100, contours: [makeRect(100, 100, 700, 700)], updatedAt: 2 },
    });

    let wizardState: ReturnType<typeof useMissingRelatedWizard> | null = null;
    function Harness({ proj }: { proj: FontProject }) {
      wizardState = useMissingRelatedWizard({
        isOpen: true,
        onClose: vi.fn(),
        project: proj,
        unitsPerEm: 1000,
        dakuOffsetX: 0,
        dakuOffsetY: 0,
        dakuBaseOffsetX: 0,
        dakuScale: 1,
        dakuStyle: 'standard',
        handakuStyle: 'standard',
        dakuLinkComponentRef: false,
        smallScale: 0.78,
        smallPlacement: 'bottom-center',
        smallOffsetX: 0,
        smallOffsetY: 0,
        smallWeightBoost: 0,
        smallShrinkAdvanceWidth: true,
        isExecuting: false,
        setIsExecuting: vi.fn(),
        missingKindFilter: 'all',
        missingScopeFilter: 'all',
        updateProject: vi.fn(),
        notify: vi.fn(),
      });
      return null;
    }

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(<Harness proj={proj1} />);
    });

    const gaId = wizardState!.filteredMissingCandidates[0]?.id;
    expect(gaId).toBeTruthy();
    act(() => {
      wizardState!.handleToggleMissingCandidate(gaId);
    });
    expect(wizardState!.selectedMissingIds.has(gaId)).toBe(false);

    act(() => {
      root.render(<Harness proj={proj2} />);
    });
    expect(wizardState!.selectedMissingIds.has(gaId)).toBe(false);
    expect(wizardState!.filteredMissingCandidates.length).toBeGreaterThan(1);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('disables pixel-only LSB input and ignores empty strings in MetricsNumericalTable', () => {
    const applyGlyphLsb = vi.fn();
    const applyGlyphAdvance = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <MetricsNumericalTable
          layouts={[
            {
              index: 0,
              char: 'A',
              unicode: 0x41,
              glyph: { unicode: 0x41, char: 'A', name: 'A', advanceWidth: 600, lsb: 40, contours: [makeRect(40, 100, 560, 700)], updatedAt: 1 },
              contours: [makeRect(40, 100, 560, 700)],
              svgPath: '',
              lsbShiftX: 0,
              bbox: { minX: 40, minY: 100, maxX: 560, maxY: 700, width: 520, height: 600 },
              effectiveLsb: 40,
              advanceWidth: 600,
              rsb: 40,
              vertAdvance: 1000,
              kernWithPrev: 0,
              xStart: 0,
              yStart: 0,
              hasVector: true,
            },
            {
              index: 1,
              char: 'あ',
              unicode: 0x3042,
              glyph: { unicode: 0x3042, char: 'あ', name: 'a', advanceWidth: 1000, lsb: 0, contours: [], pixelData: { width: 1, height: 1, data: [1] }, updatedAt: 1 },
              contours: [],
              svgPath: '',
              lsbShiftX: 0,
              bbox: { minX: 0, minY: 0, maxX: 1000, maxY: 1000, width: 1000, height: 1000 },
              effectiveLsb: 0,
              advanceWidth: 1000,
              rsb: 0,
              vertAdvance: 1000,
              kernWithPrev: 0,
              xStart: 600,
              yStart: 0,
              hasVector: false,
            },
          ]}
          writingMode="horizontal"
          selectedIndex={0}
          setSelectedIndex={vi.fn()}
          isLight={true}
          themeClasses={getThemeClasses('light')}
          tableEditCommitKeyRef={{ current: null }}
          applyGlyphLsb={applyGlyphLsb}
          applyGlyphAdvance={applyGlyphAdvance}
          applyGlyphVertAdvance={vi.fn()}
          applyPairKerning={vi.fn()}
        />
      );
    });

    const inputs = Array.from(container.querySelectorAll('input[type="number"]')) as HTMLInputElement[];
    // Row 0: [0]=LSB, [1]=Adv, [2]=RSB; Row 1: [3]=LSB (pixel-only)
    expect(inputs[0].disabled).toBe(false);
    expect(inputs[3].disabled).toBe(true);

    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(inputs[0], '');
      inputs[0].dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(applyGlyphLsb).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
