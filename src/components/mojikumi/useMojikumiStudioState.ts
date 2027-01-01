import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  FontProject,
  MojikumiPresetId,
  MojikumiRuleItem,
  MojikumiTable,
} from '../../types';
import { resolveBaselineY } from '../../utils/font/constants';
import { isGlyphCompleted } from '../../utils/glyphCompletion';
import { MOJIKUMI_PRESETS } from '../../utils/mojikumiEngine';
import { AOZORA_TEXTS, AozoraWork } from './aozoraTexts';
import { useIsTopModal } from '../modals/ModalStackFrame';
import { buildDefaultOpenTypeFeaturesConfig } from '../openTypeFeatures/openTypePresets';
// Persisted editing state lives in ./persistedState (no heavy imports) so
// AppModalsHost can hold it without pulling this hook's compileFont
// dependency into the startup bundle. Re-exported here for existing users.
import {
  createDefaultMojikumiPersistedState,
  createDefaultMojikumiPersistedStateFromConfig,
  readMojikumiConfigFromParts,
  type MojikumiPersistedState,
} from './persistedState';
import {
  type TypesettingAdvanceOptions,
  buildTypesettingAdvanceOptions,
  resolveMojikumiPaltEnabled,
} from './mojikumiAdvanceOptions';
import { exportMojikumiConfigJson, importMojikumiConfigJson } from './mojikumiConfigIo';
import { useMojikumiPreviewFont } from './useMojikumiPreviewFont';
import { useMojikumiLayouts } from './useMojikumiLayouts';

export {
  createDefaultMojikumiPersistedState,
  type MojikumiPersistedState,
  type TypesettingAdvanceOptions,
  buildTypesettingAdvanceOptions,
  resolveMojikumiPaltEnabled,
};

// A single field of the lifted state. When no lifted state is supplied the
// field falls back to local useState, so the hook also works standalone.
function usePersistedField<S extends object, K extends keyof S>(
  persistedValue: S | undefined,
  persistedOnChange: React.Dispatch<React.SetStateAction<S>> | undefined,
  key: K,
  initial: S[K]
): [S[K], React.Dispatch<React.SetStateAction<S[K]>>] {
  const [internal, setInternal] = useState<S[K]>(initial);
  const initialRef = useRef(initial);
  initialRef.current = initial;
  const setPersisted = useCallback(
    (action: React.SetStateAction<S[K]>) => {
      persistedOnChange?.((prev) => {
        const currentVal = prev[key] ?? initialRef.current;
        return {
          ...prev,
          [key]:
            typeof action === 'function'
              ? (action as (prevValue: S[K]) => S[K])(currentVal)
              : action,
        };
      });
    },
    [persistedOnChange, key]
  );
  if (persistedValue === undefined || persistedOnChange === undefined) {
    return [internal, setInternal];
  }
  return [persistedValue[key] ?? initial, setPersisted];
}

interface UseMojikumiStudioStateParams {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  exportScaleFactor?: number;
  persistedState?: MojikumiPersistedState;
  onPersistedStateChange?: React.Dispatch<React.SetStateAction<MojikumiPersistedState>>;
  /** Commit project-level config history before saving the mojikumi config. */
  commitProjectHistory?: () => void;
}

export function useMojikumiStudioState({
  isOpen,
  onClose,
  project,
  setProject,
  onShowToast,
  exportScaleFactor,
  persistedState,
  onPersistedStateChange,
  commitProjectHistory,
}: UseMojikumiStudioStateParams) {
  const mojikumiFeature = project.openTypeFeatures?.mojikumi;
  const mojikumiLegacySettings = project.mojikumiSettings;
  const persistedDefaults = useMemo(
    () =>
      createDefaultMojikumiPersistedStateFromConfig(
        readMojikumiConfigFromParts(mojikumiFeature, mojikumiLegacySettings)
      ),
    [mojikumiFeature, mojikumiLegacySettings]
  );
  const [layoutMode, setLayoutMode] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'layoutMode',
    persistedDefaults.layoutMode
  );
  const [mobileTab, setMobileTab] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'mobileTab',
    persistedDefaults.mobileTab
  );
  const [sidebarTab, setSidebarTab] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'sidebarTab',
    persistedDefaults.sidebarTab
  );

  const [selectedWorkId, setSelectedWorkId] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'selectedWorkId',
    persistedDefaults.selectedWorkId
  );
  const currentWork = useMemo(() => {
    return AOZORA_TEXTS.find((w) => w.id === selectedWorkId) || AOZORA_TEXTS[0];
  }, [selectedWorkId]);

  const [customText, setCustomText] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'customText',
    persistedDefaults.customText
  );
  // M17: true once the text differs from the selected work's text, so the
  // header and magazine headline/lead can show the custom state instead of
  // the original work's information.
  const [isCustomText, setIsCustomText] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'isCustomText',
    persistedDefaults.isCustomText
  );

  // M17: while the text is edited, display the custom state instead of the
  // selected work's title / author / headline / lead.
  const displayWork = useMemo<AozoraWork>(() => {
    if (!isCustomText) return currentWork;
    return {
      ...currentWork,
      title: 'カスタムテキスト',
      author: '—',
      headline: 'カスタムテキスト',
      lead: '編集中のカスタムテキストです。',
    };
  }, [isCustomText, currentWork]);
  const [isVertical, setIsVertical] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'isVertical',
    persistedDefaults.isVertical
  );
  const [useVert, setUseVert] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'useVert',
    persistedDefaults.useVert
  );
  const [fontSource, setFontSource] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'fontSource',
    persistedDefaults.fontSource
  );
  const [pendingWorkSwitch, setPendingWorkSwitch] = useState<AozoraWork | null>(null);

  const [zoom, setZoom] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'zoom',
    persistedDefaults.zoom
  );
  const [fontSizeQ, setFontSizeQ] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'fontSizeQ',
    persistedDefaults.fontSizeQ
  );
  const [lineFeedH, setLineFeedH] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'lineFeedH',
    persistedDefaults.lineFeedH
  );
  const [charsPerLine, setCharsPerLine] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'charsPerLine',
    persistedDefaults.charsPerLine
  );
  const [lineCount, setLineCount] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'lineCount',
    persistedDefaults.lineCount
  );
  const [showBodyGrid, setShowBodyGrid] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'showBodyGrid',
    persistedDefaults.showBodyGrid
  );
  const [highlightMissingGlyphs, setHighlightMissingGlyphs] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'highlightMissingGlyphs',
    persistedDefaults.highlightMissingGlyphs ?? false
  );

  const [currentConfig, setCurrentConfig] = usePersistedField(
    persistedState,
    onPersistedStateChange,
    'currentConfig',
    persistedDefaults.currentConfig
  );

  const isTopModal = useIsTopModal();

  const [isFullscreen, setIsFullscreen] = useState(false);

  // Reset fullscreen when modal closes
  useEffect(() => {
    if (!isOpen) setIsFullscreen(false);
  }, [isOpen]);

  // Escape key exits fullscreen first, otherwise closes modal; F toggles fullscreen
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      const target = document.activeElement as HTMLElement | null;
      const tag = target?.tagName.toLowerCase();
      const isInput =
        tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target?.isContentEditable);
      if (e.key === 'Escape') {
        if (isInput) return;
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

  const deferredCustomText = useDeferredValue(customText);

  const { previewProject, compiledFontName, compileError } = useMojikumiPreviewFont({
    isOpen,
    project,
    fontSource,
    deferredCustomText,
    displayWork,
    exportScaleFactor,
  });

  const effectiveFontFamily = useMemo(() => {
    if (fontSource === 'custom') {
      return `'${compiledFontName}', 'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif JP', serif`;
    }
    if (fontSource === 'mincho') {
      return `'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif JP', serif`;
    }
    return `'Hiragino Sans', 'Yu Gothic', 'Noto Sans JP', sans-serif`;
  }, [fontSource, compiledFontName]);

  const drawnCharsSet = useMemo(() => {
    const set = new Set<string>();
    for (const g of Object.values(project.glyphs || {})) {
      if (g && isGlyphCompleted(g)) {
        set.add(g.char || String.fromCodePoint(g.unicode));
      }
    }
    return set;
  }, [project.glyphs]);

  const drawnGlyphsCount = drawnCharsSet.size;

  // M17: editing the text marks it as custom; editing it back to the
  // selected work's exact text clears the custom state again.
  const handleChangeCustomText = useCallback(
    (text: string) => {
      setCustomText(text);
      const workText =
        AOZORA_TEXTS.find((w) => w.id === selectedWorkId)?.text ?? AOZORA_TEXTS[0].text;
      setIsCustomText(text !== workText);
    },
    [selectedWorkId, setCustomText, setIsCustomText]
  );

  const applyWorkSelection = useCallback(
    (work: AozoraWork) => {
      setPendingWorkSwitch(null);
      setSelectedWorkId(work.id);
      setCustomText(work.text);
      setIsCustomText(false);
      setIsVertical(work.defaultDirection === 'vertical');
      setLayoutMode(work.recommendedMode);
      onShowToast(`青空文庫『${work.title}』（${work.author}）を読み込みました`, 'info');
      setMobileTab('preview');
    },
    [
      onShowToast,
      setSelectedWorkId,
      setCustomText,
      setIsCustomText,
      setIsVertical,
      setLayoutMode,
      setMobileTab,
    ]
  );

  const handleSelectWork = useCallback(
    (work: AozoraWork) => {
      // M16: switching works discards edited custom text, so confirm inline.
      if (isCustomText && customText !== work.text) {
        setPendingWorkSwitch(work);
        return;
      }
      applyWorkSelection(work);
    },
    [applyWorkSelection, isCustomText, customText]
  );

  const handleConfirmWorkSwitch = useCallback(() => {
    if (!pendingWorkSwitch) return;
    applyWorkSelection(pendingWorkSwitch);
  }, [applyWorkSelection, pendingWorkSwitch]);

  const handleCancelWorkSwitch = useCallback(() => {
    setPendingWorkSwitch(null);
  }, []);

  const handleSelectPreset = useCallback(
    (presetId: MojikumiPresetId) => {
      const sourceTable = MOJIKUMI_PRESETS[presetId].table;
      const clonedTable = Object.fromEntries(
        Object.entries(sourceTable).map(([k, rule]) => [k, { ...rule }])
      ) as MojikumiTable;
      setCurrentConfig((prev) => ({
        ...prev,
        preset: presetId,
        table: clonedTable,
      }));
      onShowToast(`文字組みアキ量「${MOJIKUMI_PRESETS[presetId].name}」を適用しました`, 'info');
    },
    // L20: include the setter used inside (see handleSelectWork).
    [onShowToast, setCurrentConfig]
  );

  const handleUpdateCustomRule = useCallback(
    (
      ruleKey: keyof MojikumiTable,
      field: keyof MojikumiRuleItem,
      rawValue: number
    ) => {
      if (!Number.isFinite(rawValue)) return;
      setCurrentConfig((prev) => {
        const clonedTable = Object.fromEntries(
          Object.entries(prev.table).map(([k, rule]) => [k, { ...rule }])
        ) as MojikumiTable;
        const target = { ...(clonedTable[ruleKey] || { min: 0, optimal: 0, max: 0, priority: 0 }) };
        if (field === 'priority') {
          target.priority = Math.max(0, Math.min(9, Math.round(rawValue)));
        } else {
          const clamped = Math.max(0, Math.min(100, Math.round(rawValue * 2) / 2));
          target[field] = clamped;
          if (target.min > target.max) {
            if (field === 'min') target.max = clamped;
            else target.min = clamped;
          }
          if (target.optimal < target.min) target.optimal = target.min;
          if (target.optimal > target.max) target.optimal = target.max;
        }
        clonedTable[ruleKey] = target;
        return {
          ...prev,
          preset: 'custom',
          table: clonedTable,
        };
      });
    },
    [setCurrentConfig]
  );

  const { dimensions, currentLayout, betaLayout, tsumeLayout, akeLayout } = useMojikumiLayouts({
    project,
    layoutMode,
    fontSource,
    deferredCustomText,
    currentConfig,
    fontSizeQ,
    lineFeedH,
    charsPerLine,
    lineCount,
    isVertical,
  });

  const handleSaveToProject = useCallback(() => {
    // Mojikumi config is project-level data: register it in the project
    // history before saving so Ctrl+Z can restore the previous config.
    // L8: save to openTypeFeatures.mojikumi (the location the type note
    // prefers). The old mojikumiSettings field is dropped on save; it is
    // read only when loading a project saved before the move.
    commitProjectHistory?.();
    setProject((prev) => {
      const { mojikumiSettings: _dropped, ...rest } = prev;
      const upm = prev.metadata.unitsPerEm || 1000;
      const baseFeatures =
        prev.openTypeFeatures ??
        buildDefaultOpenTypeFeaturesConfig(
          upm,
          resolveBaselineY(prev.metadata.ascender, upm)
        );
      return {
        ...rest,
        openTypeFeatures: {
          ...baseFeatures,
          mojikumi: currentConfig,
        },
        updatedAt: Date.now(),
      };
    });
    onShowToast('文字組み設定（プリセット・禁則・ぶら下がり・段落字下げ）を保存しました。Q数・H数・字詰め・行数・カスタムテキスト・レイアウト種別・縦横は保存されません', 'success');
  }, [currentConfig, onShowToast, setProject, commitProjectHistory]);

  const handleExportJson = useCallback(() => {
    exportMojikumiConfigJson(currentConfig, project.name, onShowToast);
  }, [currentConfig, onShowToast, project.name]);

  const handleImportJson = useCallback(
    (file: File) => {
      importMojikumiConfigJson(file, setCurrentConfig, onShowToast);
    },
    [onShowToast, setCurrentConfig]
  );

  return {
    layoutMode,
    setLayoutMode,
    mobileTab,
    setMobileTab,
    sidebarTab,
    setSidebarTab,
    selectedWorkId,
    currentWork,
    displayWork,
    isCustomText,
    customText,
    setCustomText,
    handleChangeCustomText,
    pendingWorkSwitch,
    handleConfirmWorkSwitch,
    handleCancelWorkSwitch,
    previewProject,
    isVertical,
    setIsVertical,
    useVert,
    setUseVert,
    fontSource,
    setFontSource,
    effectiveFontFamily,
    compileError,
    drawnCharsSet,
    drawnGlyphsCount,
    zoom,
    setZoom,
    fontSizeQ,
    setFontSizeQ,
    lineFeedH,
    setLineFeedH,
    charsPerLine,
    setCharsPerLine,
    lineCount,
    setLineCount,
    showBodyGrid,
    setShowBodyGrid,
    highlightMissingGlyphs,
    setHighlightMissingGlyphs,
    currentConfig,
    setCurrentConfig,
    dimensions,
    currentLayout,
    betaLayout,
    tsumeLayout,
    akeLayout,
    handleSelectWork,
    handleSelectPreset,
    handleUpdateCustomRule,
    handleSaveToProject,
    handleExportJson,
    handleImportJson,
    isFullscreen,
    setIsFullscreen,
  };
}
