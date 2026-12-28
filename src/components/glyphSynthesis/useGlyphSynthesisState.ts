import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KANA_PAIRS } from '../../data/unicodeTables';
import { FontProject, GlyphData } from '../../types';
import {
  DAKUTEN_MAPPINGS,
  DakutenStyle,
  HandakutenStyle,
  batchSynthesizeDakuten,
  synthesizeDakutenContours,
} from '../../utils/dakutenHelper';
import { batchGenerateSmallKana } from '../../utils/kanaHelper';
import {
  scanMissingRelatedGlyphs,
  generateSelectedRelatedGlyphs,
  GenerateSelectedRelatedOptions,
} from '../../utils/relatedGlyphGenerator';
import { computeLsbFromContours, isGlyphCompleted, resolveSourceContours } from '../../utils/glyphCompletion';
import {
  SmallKanaOptions,
  contoursToSvgPath,
  createSmallKanaContours,
  getContoursBoundingBox,
  normalizeGlyphContoursWinding,
} from '../../utils/path';
import {
  DakutenPreviewMeta,
  DakutenSourceItem,
  GlyphSynthesisPersistedState,
  KanaScope,
  SmallKanaPreviewMeta,
  SmallKanaSourceItem,
  SynthesisTab,
} from './types';
import { useIsTopModal } from '../modals/ModalStackFrame';

export const DEFAULT_SYNTHESIS_PERSISTED_STATE: GlyphSynthesisPersistedState = {
  activeTab: 'dakuten',
  dakuScope: 'all',
  dakuStyle: 'none',
  handakuStyle: 'none',
  dakuOffsetX: 0,
  dakuOffsetY: 0,
  dakuBaseOffsetX: -40,
  dakuScale: 1.0,
  dakuOverwrite: false,
  dakuLinkComponentRef: false,
  smallScope: 'all',
  smallScale: 0.72,
  smallPlacement: 'bottom-left',
  smallOffsetX: 0,
  smallOffsetY: 0,
  smallWeightBoost: 4,
  smallOverwrite: false,
  smallShrinkAdvanceWidth: false,
};

interface UseGlyphSynthesisStateParams {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject?: React.Dispatch<React.SetStateAction<FontProject>>;
  onUpdateProject?: (updater: (prev: FontProject) => FontProject) => void;
  commitHistory?: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  commitProjectHistory?: () => void;
  persistedState?: Partial<GlyphSynthesisPersistedState>;
  onPersistedStateChange?: (next: GlyphSynthesisPersistedState) => void;
  onMetricsChanged?: (reason: string) => void;
  showToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onShowToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

const noopUpdateProject = (_updater: (prev: FontProject) => FontProject): void => {};

const matchesKanaScope = (code: number, scope: KanaScope): boolean => {
  if (scope === 'hiragana') return code >= 0x3041 && code <= 0x3096;
  if (scope === 'katakana') return code >= 0x30a1 && code <= 0x30fa;
  return true;
};

export function useGlyphSynthesisState({
  isOpen,
  onClose,
  project,
  setProject,
  onUpdateProject,
  commitHistory,
  commitBatchHistory,
  commitAtomicBatch,
  persistedState,
  onPersistedStateChange,
  onMetricsChanged,
  showToast,
  onShowToast,
}: UseGlyphSynthesisStateParams) {
  const hasPersistence = Boolean(persistedState || onPersistedStateChange);

  const [activeTab, setActiveTab] = useState<SynthesisTab>(
    persistedState?.activeTab ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.activeTab
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isExecuting, setIsExecuting] = useState<boolean>(false);

  // Dakuten State
  const [dakuScope, setDakuScope] = useState<KanaScope>(
    persistedState?.dakuScope ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuScope
  );
  const [dakuStyle, setDakuStyle] = useState<DakutenStyle>(
    persistedState?.dakuStyle ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuStyle
  );
  const [handakuStyle, setHandakuStyle] = useState<HandakutenStyle>(
    persistedState?.handakuStyle ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.handakuStyle
  );
  const [dakuOffsetX, setDakuOffsetX] = useState<number>(
    persistedState?.dakuOffsetX ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuOffsetX
  );
  const [dakuOffsetY, setDakuOffsetY] = useState<number>(
    persistedState?.dakuOffsetY ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuOffsetY
  );
  const [dakuBaseOffsetX, setDakuBaseOffsetX] = useState<number>(
    persistedState?.dakuBaseOffsetX ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuBaseOffsetX ?? 0
  );
  const [dakuScale, setDakuScale] = useState<number>(
    persistedState?.dakuScale ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuScale
  );
  const [dakuOverwrite, setDakuOverwrite] = useState<boolean>(
    persistedState?.dakuOverwrite ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuOverwrite
  );
  const [dakuLinkComponentRef, setDakuLinkComponentRef] = useState<boolean>(
    persistedState?.dakuLinkComponentRef ?? Boolean(DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuLinkComponentRef)
  );
  const [dakuPreviewChar, setDakuPreviewChar] = useState<string>('か');
  const [dakuPreviewKind, setDakuPreviewKind] = useState<'daku' | 'handaku'>('daku');

  // Small Kana State
  const [smallScope, setSmallScope] = useState<KanaScope>(
    persistedState?.smallScope ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.smallScope
  );
  const [smallScale, setSmallScale] = useState<number>(
    persistedState?.smallScale ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.smallScale
  );
  const [smallPlacement, setSmallPlacement] = useState<SmallKanaOptions['placement']>(
    persistedState?.smallPlacement ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.smallPlacement
  );
  const [smallOffsetX, setSmallOffsetX] = useState<number>(
    persistedState?.smallOffsetX ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.smallOffsetX
  );
  const [smallOffsetY, setSmallOffsetY] = useState<number>(
    persistedState?.smallOffsetY ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.smallOffsetY
  );
  const [smallWeightBoost, setSmallWeightBoost] = useState<number>(
    persistedState?.smallWeightBoost ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.smallWeightBoost
  );
  const [smallOverwrite, setSmallOverwrite] = useState<boolean>(
    persistedState?.smallOverwrite ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.smallOverwrite
  );
  const [smallShrinkAdvanceWidth, setSmallShrinkAdvanceWidth] = useState<boolean>(
    persistedState?.smallShrinkAdvanceWidth ??
      Boolean(DEFAULT_SYNTHESIS_PERSISTED_STATE.smallShrinkAdvanceWidth)
  );
  const [smallPreviewChar, setSmallPreviewChar] = useState<string>('つ');

  // Missing Related Glyph Wizard State
  const [missingKindFilter, setMissingKindFilter] = useState<'all' | 'dakuten' | 'smallKana'>('all');
  const [missingScopeFilter, setMissingScopeFilter] = useState<KanaScope>('all');
  const [selectedMissingIds, setSelectedMissingIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    onPersistedStateChange?.({
      activeTab,
      dakuScope,
      dakuStyle,
      handakuStyle,
      dakuOffsetX,
      dakuOffsetY,
      dakuBaseOffsetX,
      dakuScale,
      dakuOverwrite,
      dakuLinkComponentRef,
      smallScope,
      smallScale,
      smallPlacement: smallPlacement || 'bottom-left',
      smallOffsetX,
      smallOffsetY,
      smallWeightBoost,
      smallOverwrite,
      smallShrinkAdvanceWidth,
    });
  }, [
    onPersistedStateChange,
    activeTab,
    dakuScope,
    dakuStyle,
    handakuStyle,
    dakuOffsetX,
    dakuOffsetY,
    dakuBaseOffsetX,
    dakuScale,
    dakuOverwrite,
    dakuLinkComponentRef,
    smallScope,
    smallScale,
    smallPlacement,
    smallOffsetX,
    smallOffsetY,
    smallWeightBoost,
    smallOverwrite,
    smallShrinkAdvanceWidth,
  ]);

  const updateProject = useMemo<(updater: (prev: FontProject) => FontProject) => void>(() => {
    if (onUpdateProject) return onUpdateProject;
    if (setProject) return setProject;
    return noopUpdateProject;
  }, [onUpdateProject, setProject]);

  const notify = useCallback(
    (msg: string, type: 'info' | 'success' | 'warning' | 'error' = 'info') => {
      if (showToast) {
        showToast(msg, type);
      } else if (onShowToast) {
        onShowToast(msg, type);
      }
    },
    [onShowToast, showToast]
  );

  const isTopModal = useIsTopModal();

  // Keyboard shortcut listener: Escape and F
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      } else if (
        (e.key === 'f' || e.key === 'F') &&
        !isInput &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, isFullscreen, onClose]);

  const availableDakutenSources = useMemo<DakutenSourceItem[]>(() => {
    return Object.entries(DAKUTEN_MAPPINGS)
      .filter(([, info]) => info.type === 'seion')
      .map(([char, info]) => {
        const code = char.codePointAt(0) || 0;
        const glyph = project.glyphs[code];
        const hasContours = isGlyphCompleted(glyph);
        return {
          char,
          code,
          daku: info.daku,
          handaku: info.handaku,
          hasContours,
        };
      })
      .filter((item) => matchesKanaScope(item.code, dakuScope));
  }, [project.glyphs, dakuScope]);

  const availableSmallSources = useMemo<SmallKanaSourceItem[]>(() => {
    return Object.entries(KANA_PAIRS)
      .map(([char, pair]) => {
        const code = char.codePointAt(0) || 0;
        const glyph = project.glyphs[code];
        const hasContours = isGlyphCompleted(glyph);
        return {
          char,
          code,
          smallChar: pair.smallChar,
          smallUnicode: pair.smallUnicode,
          hasContours,
        };
      })
      .filter((item) => matchesKanaScope(item.code, smallScope));
  }, [project.glyphs, smallScope]);

  const dakuPreviewManualRef = useRef(false);
  const smallPreviewManualRef = useRef(false);

  const handleSelectDakuPreviewChar = useCallback((char: string) => {
    dakuPreviewManualRef.current = true;
    setDakuPreviewChar(char);
  }, []);

  const handleSelectSmallPreviewChar = useCallback((char: string) => {
    smallPreviewManualRef.current = true;
    setSmallPreviewChar(char);
  }, []);

  // Only reset on isOpen toggle when standalone (no persistedState prop supplied)
  const prevOpenForResetRef = useRef(isOpen);
  useEffect(() => {
    if (prevOpenForResetRef.current === isOpen) return;
    prevOpenForResetRef.current = isOpen;
    if (hasPersistence) return;
    setActiveTab('dakuten');
    setDakuScope('all');
    setDakuStyle('none');
    setHandakuStyle('none');
    setDakuOffsetX(0);
    setDakuOffsetY(0);
    setDakuBaseOffsetX(-40);
    setDakuScale(1.0);
    setDakuOverwrite(false);
    setDakuPreviewChar('か');
    setDakuPreviewKind('daku');
    setSmallScope('all');
    setSmallScale(0.72);
    setSmallPlacement('bottom-left');
    setSmallOffsetX(0);
    setSmallOffsetY(0);
    setSmallWeightBoost(4);
    setSmallOverwrite(false);
    setSmallShrinkAdvanceWidth(false);
    setSmallPreviewChar('つ');
    setMissingKindFilter('all');
    setMissingScopeFilter('all');
    dakuPreviewManualRef.current = false;
    smallPreviewManualRef.current = false;
  }, [isOpen, hasPersistence]);

  const prevOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = isOpen && !prevOpenRef.current;

    prevOpenRef.current = isOpen;

    if (!isOpen) return;

    const currentDaku = availableDakutenSources.find((s) => s.char === dakuPreviewChar);
    if (justOpened || !dakuPreviewManualRef.current) {
      if (!currentDaku?.hasContours) {
        const firstDrawnDaku = availableDakutenSources.find((s) => s.hasContours);
        if (firstDrawnDaku) {
          dakuPreviewManualRef.current = false;
          setDakuPreviewChar(firstDrawnDaku.char);
        } else if (!currentDaku && availableDakutenSources[0]) {
          dakuPreviewManualRef.current = false;
          setDakuPreviewChar(availableDakutenSources[0].char);
        }
      }
    }

    const currentSmall = availableSmallSources.find((s) => s.char === smallPreviewChar);
    if (justOpened || !smallPreviewManualRef.current) {
      if (!currentSmall?.hasContours) {
        const firstDrawnSmall = availableSmallSources.find((s) => s.hasContours);
        if (firstDrawnSmall) {
          smallPreviewManualRef.current = false;
          setSmallPreviewChar(firstDrawnSmall.char);
        } else if (!currentSmall && availableSmallSources[0]) {
          smallPreviewManualRef.current = false;
          setSmallPreviewChar(availableSmallSources[0].char);
        }
      }
    }
  }, [
    isOpen,
    dakuScope,
    smallScope,
    availableDakutenSources,
    availableSmallSources,
    dakuPreviewChar,
    smallPreviewChar,
  ]);

  useEffect(() => {
    const info = DAKUTEN_MAPPINGS[dakuPreviewChar];
    if (!info) return;
    if (dakuPreviewKind === 'handaku' && !info.handaku && info.daku) {
      setDakuPreviewKind('daku');
    } else if (dakuPreviewKind === 'daku' && !info.daku && info.handaku) {
      setDakuPreviewKind('handaku');
    }
  }, [dakuPreviewChar, dakuPreviewKind]);

  const handleSelectDakuStyle = useCallback((style: DakutenStyle) => {
    setDakuStyle(style);
    setDakuPreviewKind('daku');
  }, []);

  const handleSelectHandakuStyle = useCallback(
    (style: HandakutenStyle) => {
      setHandakuStyle(style);
      setDakuPreviewKind('handaku');
      const currentInfo = DAKUTEN_MAPPINGS[dakuPreviewChar];
      if (!currentInfo?.handaku) {
        const drawnHandaku = availableDakutenSources.find((s) => s.handaku && s.hasContours);
        const anyHandaku = availableDakutenSources.find((s) => s.handaku);
        if (drawnHandaku) {
          setDakuPreviewChar(drawnHandaku.char);
        } else if (anyHandaku) {
          setDakuPreviewChar(anyHandaku.char);
        }
      }
    },
    [availableDakutenSources, dakuPreviewChar]
  );

  const unitsPerEm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : 1000;

  const { dakutenPreviewSvgPath, dakutenPreviewMeta } = useMemo<{
    dakutenPreviewSvgPath: string;
    dakutenPreviewMeta: DakutenPreviewMeta | null;
  }>(() => {
    const code = dakuPreviewChar.codePointAt(0);
    if (!code) return { dakutenPreviewSvgPath: '', dakutenPreviewMeta: null };
    const glyph = project.glyphs[code];
    const baseContours = glyph
      ? resolveSourceContours(
          glyph,
          unitsPerEm,
          project.metadata?.ascender,
          project.metadata?.descender,
          project.pixelFontSettings
        )
      : [];
    if (baseContours.length === 0) return { dakutenPreviewSvgPath: '', dakutenPreviewMeta: null };

    const info = DAKUTEN_MAPPINGS[dakuPreviewChar];
    const isHandaku = Boolean(
      info?.handaku && (dakuPreviewKind === 'handaku' || !info?.daku)
    );
    const targetChar = isHandaku ? info?.handaku : info?.daku;
    const targetCode = targetChar?.codePointAt(0);
    const existingTarget = targetCode ? project.glyphs[targetCode] : undefined;

    const standaloneCode = isHandaku ? 0x309c : 0x309b;
    const standaloneGlyph = project.glyphs[standaloneCode];
    const standaloneAccent = standaloneGlyph
      ? resolveSourceContours(
          standaloneGlyph,
          unitsPerEm,
          project.metadata?.ascender,
          project.metadata?.descender,
          project.pixelFontSettings
        )
      : [];

    const synthesized = synthesizeDakutenContours(baseContours, isHandaku, {
      offsetX: dakuOffsetX,
      offsetY: dakuOffsetY,
      baseOffsetX: dakuBaseOffsetX,
      scale: dakuScale,
      dakuStyle,
      handakuStyle,
      unitsPerEm,
      standaloneAccentContours: standaloneAccent.length > 0 ? standaloneAccent : undefined,
    });

    const combinedBbox = getContoursBoundingBox(synthesized);
    const lsb = Math.max(0, Math.round(combinedBbox.minX));
    const baseAdvance = glyph?.advanceWidth || existingTarget?.advanceWidth || unitsPerEm;
    const rightMargin = Math.max(0, Math.min(lsb, Math.round(unitsPerEm * 0.05)));
    const previewAdvance = Math.max(baseAdvance, Math.round(combinedBbox.maxX + rightMargin));

    const overflowsUpm =
      combinedBbox.minX < 0 ||
      combinedBbox.maxX > unitsPerEm ||
      combinedBbox.minY < 0 ||
      combinedBbox.maxY > unitsPerEm;

    return {
      dakutenPreviewSvgPath: contoursToSvgPath(synthesized),
      dakutenPreviewMeta: {
        overflowsUpm,
        advanceWidened: previewAdvance > baseAdvance,
        baseAdvance,
        previewAdvance,
        lsb,
        maxX: Math.round(combinedBbox.maxX),
      },
    };
  }, [
    dakuPreviewChar,
    dakuPreviewKind,
    project.glyphs,
    project.metadata?.ascender,
    project.metadata?.descender,
    project.pixelFontSettings,
    unitsPerEm,
    dakuOffsetX,
    dakuOffsetY,
    dakuBaseOffsetX,
    dakuScale,
    dakuStyle,
    handakuStyle,
  ]);

  const { smallKanaPreviewPaths, smallKanaPreviewMeta } = useMemo<{
    smallKanaPreviewPaths: { basePath: string; smallPath: string };
    smallKanaPreviewMeta: SmallKanaPreviewMeta | null;
  }>(() => {
    const code = smallPreviewChar.codePointAt(0);
    if (!code) {
      return { smallKanaPreviewPaths: { basePath: '', smallPath: '' }, smallKanaPreviewMeta: null };
    }
    const glyph = project.glyphs[code];
    const baseContours = glyph
      ? resolveSourceContours(
          glyph,
          unitsPerEm,
          project.metadata?.ascender,
          project.metadata?.descender,
          project.pixelFontSettings
        )
      : [];
    if (baseContours.length === 0) {
      return { smallKanaPreviewPaths: { basePath: '', smallPath: '' }, smallKanaPreviewMeta: null };
    }

    const smallContours = createSmallKanaContours(baseContours, {
      scale: smallScale,
      placement: smallPlacement,
      offsetX: smallOffsetX,
      offsetY: smallOffsetY,
      weightDelta: smallWeightBoost,
      unitsPerEm,
      ascender: project.metadata?.ascender,
    });

    const normalizedSmall = normalizeGlyphContoursWinding(smallContours);
    const smallBbox = getContoursBoundingBox(normalizedSmall);
    const lsb = computeLsbFromContours(normalizedSmall, 0);
    const targetUnicode = KANA_PAIRS[smallPreviewChar]?.smallUnicode;
    const existingTarget = targetUnicode ? project.glyphs[targetUnicode] : undefined;
    const baseAdvance = glyph?.advanceWidth || existingTarget?.advanceWidth || unitsPerEm;
    let previewAdvance = baseAdvance;
    if (smallShrinkAdvanceWidth) {
      const safeScale = smallScale > 0 ? smallScale : 0.72;
      const minAdvFromBounds = Math.round(smallBbox.maxX + Math.max(0, lsb));
      const proportionalAdv = Math.round(baseAdvance * Math.min(1, Math.max(0.55, safeScale + 0.1)));
      previewAdvance = Math.max(
        Math.round(unitsPerEm * 0.25),
        minAdvFromBounds,
        Math.min(baseAdvance, proportionalAdv)
      );
    }

    const overflowsUpm =
      smallBbox.minX < 0 ||
      smallBbox.maxX > unitsPerEm ||
      smallBbox.minY < 0 ||
      smallBbox.maxY > unitsPerEm;

    return {
      smallKanaPreviewPaths: {
        basePath: contoursToSvgPath(normalizeGlyphContoursWinding(baseContours)),
        smallPath: contoursToSvgPath(normalizedSmall),
      },
      smallKanaPreviewMeta: {
        overflowsUpm,
        maxX: Math.round(smallBbox.maxX),
        maxY: Math.round(smallBbox.maxY),
        baseAdvance,
        previewAdvance,
        advanceShrunk: previewAdvance < baseAdvance,
      },
    };
  }, [
    smallPreviewChar,
    project.glyphs,
    project.metadata?.ascender,
    project.metadata?.descender,
    project.pixelFontSettings,
    unitsPerEm,
    smallScale,
    smallPlacement,
    smallOffsetX,
    smallOffsetY,
    smallWeightBoost,
    smallShrinkAdvanceWidth,
  ]);

  const { dakutenTargetCount, dakutenOverwriteCount, dakutenLockedCount } = useMemo(() => {
    let count = 0;
    let overwriteCount = 0;
    let lockedCount = 0;
    for (const item of availableDakutenSources) {
      if (!item.hasContours) continue;
      for (const targetChar of [item.daku, item.handaku]) {
        if (!targetChar) continue;
        const targetCode = targetChar.codePointAt(0);
        if (!targetCode) continue;
        const existing = project.glyphs[targetCode];
        if (existing?.locked) {
          lockedCount++;
          continue;
        }
        const hasExisting = isGlyphCompleted(existing);
        if (!hasExisting || dakuOverwrite) {
          count++;
          if (hasExisting && dakuOverwrite) overwriteCount++;
        }
      }
    }
    return {
      dakutenTargetCount: count,
      dakutenOverwriteCount: overwriteCount,
      dakutenLockedCount: lockedCount,
    };
  }, [availableDakutenSources, project.glyphs, dakuOverwrite]);

  const { smallKanaTargetCount, smallKanaOverwriteCount, smallKanaLockedCount } = useMemo(() => {
    let count = 0;
    let overwriteCount = 0;
    let lockedCount = 0;
    for (const item of availableSmallSources) {
      if (!item.hasContours) continue;
      const existing = project.glyphs[item.smallUnicode];
      if (existing?.locked) {
        lockedCount++;
        continue;
      }
      const hasExisting = isGlyphCompleted(existing);
      if (!hasExisting || smallOverwrite) {
        count++;
        if (hasExisting && smallOverwrite) overwriteCount++;
      }
    }
    return {
      smallKanaTargetCount: count,
      smallKanaOverwriteCount: overwriteCount,
      smallKanaLockedCount: lockedCount,
    };
  }, [availableSmallSources, project.glyphs, smallOverwrite]);

  const resetDakutenOffsets = useCallback(() => {
    setDakuOffsetX(0);
    setDakuOffsetY(0);
    setDakuBaseOffsetX(-40);
    setDakuScale(1.0);
    setDakuStyle('none');
    setHandakuStyle('none');
  }, []);

  const resetSmallKanaOffsets = useCallback(() => {
    setSmallScale(0.72);
    setSmallWeightBoost(4);
    setSmallPlacement('bottom-left');
    setSmallOffsetX(0);
    setSmallOffsetY(0);
    setSmallShrinkAdvanceWidth(false);
  }, []);

  const handleExecuteDakutenBatch = useCallback(() => {
    if (isExecuting) return;
    setIsExecuting(true);
    let succeeded = false;
    try {
      const { updatedGlyphs, generatedCount, linkedCount } = batchSynthesizeDakuten(project.glyphs, {
        scope: dakuScope,
        overwriteExisting: dakuOverwrite,
        dakuStyle,
        handakuStyle,
        offsetX: dakuOffsetX,
        offsetY: dakuOffsetY,
        baseOffsetX: dakuBaseOffsetX,
        scale: dakuScale,
        unitsPerEm,
        ascender: project.metadata?.ascender,
        descender: project.metadata?.descender,
        pixelFontSettings: project.pixelFontSettings,
        linkComponentRef: dakuLinkComponentRef,
      });

      if (generatedCount === 0) {
        let drawnParentCount = 0;
        let lockedCount = 0;
        let existingCount = 0;
        for (const item of availableDakutenSources) {
          if (!item.hasContours) continue;
          drawnParentCount++;
          for (const targetChar of [item.daku, item.handaku]) {
            if (!targetChar) continue;
            const targetCode = targetChar.codePointAt(0);
            if (!targetCode) continue;
            const target = project.glyphs[targetCode];
            if (target?.locked) {
              lockedCount++;
            } else if (isGlyphCompleted(target) && !dakuOverwrite) {
              existingCount++;
            }
          }
        }
        const reasons: string[] = [];
        if (drawnParentCount === 0) reasons.push('作図済みの親文字がありません');
        if (existingCount > 0) reasons.push(`生成先が作成済み: ${existingCount}字`);
        if (lockedCount > 0) reasons.push(`生成先がロック中: ${lockedCount}字`);
        notify(
          reasons.length > 0
            ? `合成できる文字がありません（${reasons.join('、')}）`
            : '合成対象の親文字（清音）が未作成、または生成先が既に作成済/ロック中です',
          'warning'
        );
        return;
      }

      const changedUnicodes = Object.entries(updatedGlyphs)
        .filter(([key, glyph]) => project.glyphs[Number(key)] !== glyph)
        .map(([key]) => Number(key));

      const hasUndo = Boolean(commitAtomicBatch || commitBatchHistory || commitHistory);
      if (commitAtomicBatch) {
        commitAtomicBatch(changedUnicodes, undefined, { label: 'glyph-synthesis-dakuten' });
      } else if (commitBatchHistory) {
        commitBatchHistory(changedUnicodes);
      } else if (commitHistory) {
        for (const u of changedUnicodes) {
          commitHistory(u);
        }
      } else {
        console.warn(
          'GlyphSynthesis: commitHistory が渡されていないため、濁点の一括合成の Undo 履歴が登録されません'
        );
      }

      const glyphPatch: Record<number, GlyphData> = {};
      for (const u of changedUnicodes) {
        if (updatedGlyphs[u]) glyphPatch[u] = updatedGlyphs[u];
      }

      updateProject((prev) => ({
        ...prev,
        glyphs: { ...prev.glyphs, ...glyphPatch },
        updatedAt: Date.now(),
      }));

      onMetricsChanged?.('palt');

      notify(
        `濁音・半濁音 ${generatedCount} 文字を一括自動合成しました！${
          linkedCount > 0 ? `（${linkedCount}字を部品リンク配置）` : ''
        }${hasUndo ? '' : '（履歴が利用できないため Undo できません）'}`,
        'success'
      );
      succeeded = true;
    } catch (error) {
      notify(
        `濁音・半濁音の一括合成に失敗しました: ${
          error instanceof Error ? error.message : String(error)
        }`,
        'error'
      );
    } finally {
      setIsExecuting(false);
    }
    if (succeeded) onClose();
  }, [
    availableDakutenSources,
    commitAtomicBatch,
    commitBatchHistory,
    commitHistory,
    dakuLinkComponentRef,
    dakuOffsetX,
    dakuOffsetY,
    dakuBaseOffsetX,
    dakuOverwrite,
    dakuScale,
    dakuScope,
    dakuStyle,
    handakuStyle,
    isExecuting,
    notify,
    onClose,
    onMetricsChanged,
    project.glyphs,
    project.metadata?.ascender,
    project.metadata?.descender,
    project.pixelFontSettings,
    unitsPerEm,
    updateProject,
  ]);

  const handleExecuteSmallKanaBatch = useCallback(() => {
    if (isExecuting) return;
    setIsExecuting(true);
    let succeeded = false;
    try {
      const { updatedGlyphs, generatedCount } = batchGenerateSmallKana(project.glyphs, {
        scope: smallScope,
        overwriteExisting: smallOverwrite,
        scale: smallScale,
        placement: smallPlacement,
        offsetX: smallOffsetX,
        offsetY: smallOffsetY,
        weightDelta: smallWeightBoost,
        shrinkAdvanceWidth: smallShrinkAdvanceWidth,
        unitsPerEm,
        ascender: project.metadata?.ascender,
        descender: project.metadata?.descender,
        pixelFontSettings: project.pixelFontSettings,
      });

      if (generatedCount === 0) {
        let drawnParentCount = 0;
        let lockedCount = 0;
        let existingCount = 0;
        for (const item of availableSmallSources) {
          if (!item.hasContours) continue;
          drawnParentCount++;
          const target = project.glyphs[item.smallUnicode];
          if (target?.locked) {
            lockedCount++;
          } else if (isGlyphCompleted(target) && !smallOverwrite) {
            existingCount++;
          }
        }
        const reasons: string[] = [];
        if (drawnParentCount === 0) reasons.push('作図済みの親文字がありません');
        if (existingCount > 0) reasons.push(`生成先が作成済み: ${existingCount}字`);
        if (lockedCount > 0) reasons.push(`生成先がロック中: ${lockedCount}字`);
        notify(
          reasons.length > 0
            ? `生成できる文字がありません（${reasons.join('、')}）`
            : '生成対象の親文字（通常かな）が未作成、または生成先が既に作成済/ロック中です',
          'warning'
        );
        return;
      }

      const changedUnicodes = Object.entries(updatedGlyphs)
        .filter(([key, glyph]) => project.glyphs[Number(key)] !== glyph)
        .map(([key]) => Number(key));

      const hasUndo = Boolean(commitAtomicBatch || commitBatchHistory || commitHistory);
      if (commitAtomicBatch) {
        commitAtomicBatch(changedUnicodes, undefined, { label: 'glyph-synthesis-smallkana' });
      } else if (commitBatchHistory) {
        commitBatchHistory(changedUnicodes);
      } else if (commitHistory) {
        for (const u of changedUnicodes) {
          commitHistory(u);
        }
      } else {
        console.warn(
          'GlyphSynthesis: commitHistory が渡されていないため、小書き文字の一括生成の Undo 履歴が登録されません'
        );
      }

      const glyphPatch: Record<number, GlyphData> = {};
      for (const u of changedUnicodes) {
        if (updatedGlyphs[u]) glyphPatch[u] = updatedGlyphs[u];
      }

      updateProject((prev) => ({
        ...prev,
        glyphs: { ...prev.glyphs, ...glyphPatch },
        updatedAt: Date.now(),
      }));

      onMetricsChanged?.('palt');

      notify(
        `小書き文字 ${generatedCount} 文字を一括自動スケール生成しました！${
          hasUndo ? '' : '（履歴が利用できないため Undo できません）'
        }`,
        'success'
      );
      succeeded = true;
    } catch (error) {
      notify(
        `小書き文字の一括生成に失敗しました: ${
          error instanceof Error ? error.message : String(error)
        }`,
        'error'
      );
    } finally {
      setIsExecuting(false);
    }
    if (succeeded) onClose();
  }, [
    availableSmallSources,
    commitAtomicBatch,
    commitBatchHistory,
    commitHistory,
    isExecuting,
    notify,
    onClose,
    onMetricsChanged,
    project.glyphs,
    project.metadata?.ascender,
    project.metadata?.descender,
    project.pixelFontSettings,
    smallOffsetX,
    smallOffsetY,
    smallOverwrite,
    smallPlacement,
    smallScale,
    smallScope,
    smallShrinkAdvanceWidth,
    smallWeightBoost,
    unitsPerEm,
    updateProject,
  ]);

  const missingScan = useMemo(
    () => scanMissingRelatedGlyphs(project.glyphs || {}),
    [project.glyphs]
  );

  // Sync default selection whenever the scanned candidate set changes while open
  const missingCandidateSignature = useMemo(
    () => missingScan.candidates.map((c) => c.id).join('|'),
    [missingScan.candidates]
  );
  useEffect(() => {
    if (!isOpen) return;
    setSelectedMissingIds(
      new Set(missingCandidateSignature ? missingCandidateSignature.split('|') : [])
    );
  }, [isOpen, missingCandidateSignature]);

  const filteredMissingCandidates = useMemo(() => {
    return missingScan.candidates.filter((cand) => {
      if (missingKindFilter === 'dakuten' && cand.kind !== 'dakuten' && cand.kind !== 'handakuten') {
        return false;
      }
      if (missingKindFilter === 'smallKana' && cand.kind !== 'smallKana') {
        return false;
      }
      if (missingScopeFilter !== 'all' && cand.script !== missingScopeFilter) {
        return false;
      }
      return true;
    });
  }, [missingScan.candidates, missingKindFilter, missingScopeFilter]);

  const selectedFilteredMissingCandidates = useMemo(
    () => filteredMissingCandidates.filter((c) => selectedMissingIds.has(c.id)),
    [filteredMissingCandidates, selectedMissingIds]
  );

  const handleToggleMissingCandidate = useCallback((id: string) => {
    setSelectedMissingIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleSelectAllFilteredMissing = useCallback(() => {
    setSelectedMissingIds((prev) => {
      const next = new Set(prev);
      for (const c of filteredMissingCandidates) next.add(c.id);
      return next;
    });
  }, [filteredMissingCandidates]);

  const handleClearAllFilteredMissing = useCallback(() => {
    setSelectedMissingIds((prev) => {
      const next = new Set(prev);
      for (const c of filteredMissingCandidates) next.delete(c.id);
      return next;
    });
  }, [filteredMissingCandidates]);

  const missingWizardSynthesisOptions = useMemo<GenerateSelectedRelatedOptions>(
    () => ({
      dakuten: {
        offsetX: dakuOffsetX,
        offsetY: dakuOffsetY,
        baseOffsetX: dakuBaseOffsetX,
        scale: dakuScale,
        dakuStyle,
        handakuStyle,
        linkComponentRef: dakuLinkComponentRef,
      },
      smallKana: {
        scale: smallScale,
        placement: smallPlacement,
        offsetX: smallOffsetX,
        offsetY: smallOffsetY,
        weightDelta: smallWeightBoost,
        shrinkAdvanceWidth: smallShrinkAdvanceWidth,
      },
      unitsPerEm,
      ascender: project.metadata?.ascender,
      descender: project.metadata?.descender,
      pixelFontSettings: project.pixelFontSettings,
    }),
    [
      dakuOffsetX,
      dakuOffsetY,
      dakuBaseOffsetX,
      dakuScale,
      dakuStyle,
      handakuStyle,
      dakuLinkComponentRef,
      smallScale,
      smallPlacement,
      smallOffsetX,
      smallOffsetY,
      smallWeightBoost,
      smallShrinkAdvanceWidth,
      unitsPerEm,
      project.metadata?.ascender,
      project.metadata?.descender,
      project.pixelFontSettings,
    ]
  );

  const handleExecuteMissingRelatedBatch = useCallback(() => {
    if (isExecuting) return;
    if (selectedFilteredMissingCandidates.length === 0) {
      notify('生成する未作字候補にチェックを入れてください', 'warning');
      return;
    }
    setIsExecuting(true);
    let succeeded = false;
    try {
      const { updatedGlyphs, changedUnicodes } = generateSelectedRelatedGlyphs(
        project.glyphs,
        selectedFilteredMissingCandidates,
        missingWizardSynthesisOptions
      );

      if (changedUnicodes.length === 0) {
        notify('選択された文字から生成できる未作字文字はありませんでした', 'warning');
        return;
      }

      const hasUndo = Boolean(commitAtomicBatch || commitBatchHistory || commitHistory);
      if (commitAtomicBatch) {
        commitAtomicBatch(changedUnicodes, undefined, { label: 'glyph-synthesis-missing-wizard' });
      } else if (commitBatchHistory) {
        commitBatchHistory(changedUnicodes);
      } else if (commitHistory) {
        for (const u of changedUnicodes) {
          commitHistory(u);
        }
      } else {
        console.warn(
          'GlyphSynthesis: commitHistory が渡されていないため、未作字関連文字の一括生成の Undo 履歴が登録されません'
        );
      }

      const glyphPatch: Record<number, GlyphData> = {};
      for (const u of changedUnicodes) {
        if (updatedGlyphs[u]) glyphPatch[u] = updatedGlyphs[u];
      }

      updateProject((prev) => ({
        ...prev,
        glyphs: { ...prev.glyphs, ...glyphPatch },
        updatedAt: Date.now(),
      }));

      onMetricsChanged?.('palt');
      notify(
        `未作字の関連文字 ${changedUnicodes.length} 文字を一括生成しました！${
          hasUndo ? '' : '（履歴が利用できないため Undo できません）'
        }`,
        'success'
      );
      succeeded = true;
    } catch (error) {
      notify(
        `未作字の関連文字一括生成に失敗しました: ${
          error instanceof Error ? error.message : String(error)
        }`,
        'error'
      );
    } finally {
      setIsExecuting(false);
    }
    if (succeeded) onClose();
  }, [
    commitAtomicBatch,
    commitBatchHistory,
    commitHistory,
    isExecuting,
    missingWizardSynthesisOptions,
    notify,
    onClose,
    onMetricsChanged,
    project.glyphs,
    selectedFilteredMissingCandidates,
    updateProject,
  ]);

  return {
    activeTab,
    setActiveTab,
    isFullscreen,
    setIsFullscreen,
    dakuScope,
    setDakuScope,
    dakuStyle,
    setDakuStyle: handleSelectDakuStyle,
    handakuStyle,
    setHandakuStyle: handleSelectHandakuStyle,
    dakuOffsetX,
    setDakuOffsetX,
    dakuOffsetY,
    setDakuOffsetY,
    dakuBaseOffsetX,
    setDakuBaseOffsetX,
    dakuScale,
    setDakuScale,
    dakuOverwrite,
    setDakuOverwrite,
    dakuLinkComponentRef,
    setDakuLinkComponentRef,
    dakuPreviewChar,
    setDakuPreviewChar: handleSelectDakuPreviewChar,
    dakuPreviewKind,
    setDakuPreviewKind,
    availableDakutenSources,
    standaloneAccentState: {
      hasDaku: isGlyphCompleted(project.glyphs[0x309b]),
      hasHandaku: isGlyphCompleted(project.glyphs[0x309c]),
    },
    dakutenPreviewSvgPath,
    dakutenPreviewMeta,
    dakutenTargetCount,
    dakutenOverwriteCount,
    dakutenLockedCount,
    resetDakutenOffsets,
    handleExecuteDakutenBatch,
    isExecuting,
    smallScope,
    setSmallScope,
    smallScale,
    setSmallScale,
    smallPlacement,
    setSmallPlacement,
    smallOffsetX,
    setSmallOffsetX,
    smallOffsetY,
    setSmallOffsetY,
    smallWeightBoost,
    setSmallWeightBoost,
    smallOverwrite,
    setSmallOverwrite,
    smallShrinkAdvanceWidth,
    setSmallShrinkAdvanceWidth,
    smallPreviewChar,
    setSmallPreviewChar: handleSelectSmallPreviewChar,
    availableSmallSources,
    smallKanaPreviewPaths,
    smallKanaPreviewMeta,
    smallKanaTargetCount,
    smallKanaOverwriteCount,
    smallKanaLockedCount,
    resetSmallKanaOffsets,
    handleExecuteSmallKanaBatch,
    missingCandidatesCount: missingScan.candidates.length,
    missingLockedSkippedCount: missingScan.lockedSkippedCount,
    filteredMissingCandidates,
    selectedFilteredMissingCandidates,
    selectedMissingIds,
    missingKindFilter,
    setMissingKindFilter,
    missingScopeFilter,
    setMissingScopeFilter,
    handleToggleMissingCandidate,
    handleSelectAllFilteredMissing,
    handleClearAllFilteredMissing,
    missingWizardSynthesisOptions,
    handleExecuteMissingRelatedBatch,
    unitsPerEm,
  };
}
