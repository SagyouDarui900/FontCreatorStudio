import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  UserPenPreset,
  isGeometricBrushStyle,
} from '../../types';
import {
  saveUserPenPresets,
  validateImportedPenPresets,
  makeUniquePresetName,
  clampBrushWidth,
} from '../../utils/presetData';
import { downloadBlob } from '../../utils/download';
import { parseJsonSafe } from '../../utils/jsonSafety';
import { ThemeMode, isLightTheme, getThemeClasses } from '../../utils/theme';
import { PenPresetsModalProps, StudioTab } from './types';
import { PenPreviewSection } from './PenPreviewSection';
import { PenScratchpad } from './PenScratchpad';
import { PenPresetsSidebar } from './PenPresetsSidebar';
import { BasicTab } from './tabs/BasicTab';
import { useIsTopModal } from '../modals/ModalStackFrame';
import { TaperTab } from './tabs/TaperTab';
import { ShapeTab } from './tabs/ShapeTab';
import { RandomTab } from './tabs/RandomTab';
import { TypeTab } from './tabs/TypeTab';
import { DynamicTab } from './tabs/DynamicTab';
import { TextureTab } from './tabs/TextureTab';
import { SettingsTab } from './tabs/SettingsTab';
import {
  DEFAULT_PEN_PRESET_IDS,
  MAX_PEN_PRESET_IMPORT_BYTES,
  buildWorkingPresetFromProps,
  clearPenCanvasLocalStorage,
  createCleanDefaultPreset,
  isBuiltInPreset,
} from './penPresetsHelpers';
import {
  PEN_STUDIO_TABS,
  PenPresetsModalFooterAndDialogs,
  PenPresetsModalHeader,
} from './PenPresetsHeaderAndFooter';

export const PenPresetsModal: React.FC<PenPresetsModalProps> = ({
  isOpen,
  onClose,
  currentParams,
  onApplyPreset,
  onChangePressureCurve,
  presets,
  onUpdatePresets,
  theme = 'dark' as ThemeMode,
  activePenPreset,
  onClearActivePenPreset,
  onResetCanvasPrefs,
}) => {
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activeTab, setActiveTab] = useState<StudioTab>('basic');
  const [mobileView, setMobileView] = useState<'params' | 'scratchpad'>('params');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Active Working Preset State
  const [workingPreset, setWorkingPreset] = useState<UserPenPreset>(() =>
    buildWorkingPresetFromProps(currentParams, activePenPreset)
  );

  const prevIsOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !prevIsOpenRef.current) {
      const nextPreset = buildWorkingPresetFromProps(currentParams, activePenPreset);
      setWorkingPreset(nextPreset);
      setRenameInput(nextPreset.name);
      setIsRenaming(false);
    }
    prevIsOpenRef.current = isOpen;
  }, [isOpen, currentParams, activePenPreset]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const [isRenaming, setIsRenaming] = useState(false);
  const [renameInput, setRenameInput] = useState(workingPreset.name);
  const [showPresetDrawer, setShowPresetDrawer] = useState(false);
  const [previewPattern, setPreviewPattern] = useState<'scurve' | 'straight' | 'loop'>('scurve');
  const [showWireframe, setShowWireframe] = useState<boolean>(false);

  const isExistingCustomPreset = useMemo(() => {
    return presets.some(
      (p) => p.id === workingPreset.id && p.isCustom === true && !DEFAULT_PEN_PRESET_IDS.has(p.id)
    );
  }, [presets, workingPreset.id]);

  // Delete confirmation state. The delete itself runs only after the
  // user confirms in the dialog below, following the pattern used for
  // part deletion in the radicals drawer.
  const [pendingDeletePreset, setPendingDeletePreset] = useState<UserPenPreset | null>(null);

  const isTopModal = useIsTopModal();

  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      const target = e.target as HTMLElement | null;
      const isTextField =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        Boolean(target?.isContentEditable);
      if (e.key === 'Escape') {
        if (pendingDeletePreset) {
          e.preventDefault();
          setPendingDeletePreset(null);
        } else if (isRenaming) {
          e.preventDefault();
          setIsRenaming(false);
        } else if (isFullscreen) {
          e.preventDefault();
          setIsFullscreen(false);
        } else if (!isTextField) {
          e.preventDefault();
          onClose();
        }
      } else if (!isTextField && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === 'f' || e.key === 'F') {
          e.preventDefault();
          setIsFullscreen((prev) => !prev);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, pendingDeletePreset, isRenaming, isFullscreen, onClose]);

  const isDefaultPreset = isBuiltInPreset(workingPreset);

  const handleOverwritePreset = () => {
    if (!isExistingCustomPreset) return;
    const clampedWidth = clampBrushWidth(workingPreset.brushWidth);
    const trimmedName = workingPreset.name.trim();
    const existing = presets.find((p) => p.id === workingPreset.id);
    if (!existing) return;
    const updatedPreset: UserPenPreset = {
      ...workingPreset,
      name: trimmedName || existing.name,
      brushWidth: clampedWidth,
      isCustom: true,
    };
    const next = presets.map((p) =>
      p.id === updatedPreset.id ? updatedPreset : p
    );
    if (!saveUserPenPresets(next)) {
      showToast('プリセットの保存に失敗しました');
      return;
    }
    onUpdatePresets(next);
    onApplyPreset(updatedPreset);
    setWorkingPreset(updatedPreset);
    setRenameInput(updatedPreset.name);
    if (updatedPreset.pressureCurve) {
      onChangePressureCurve?.(updatedPreset.pressureCurve);
    }
    showToast(`「${updatedPreset.name}」の設定を上書き保存しました`);
  };

  const handleSaveAsNewPreset = () => {
    const uniqueName = makeUniquePresetName(
      workingPreset.name.trim() || `カスタムペン ${presets.length + 1}`,
      new Set(presets.map((p) => p.name))
    );
    const newP: UserPenPreset = {
      ...workingPreset,
      id: `preset-custom-${Date.now()}`,
      name: uniqueName,
      brushWidth: clampBrushWidth(workingPreset.brushWidth),
      isCustom: true,
      createdAt: Date.now(),
    };
    const next = [newP, ...presets];
    if (!saveUserPenPresets(next)) {
      showToast('プリセットの保存に失敗しました');
      return;
    }
    onUpdatePresets(next);
    onApplyPreset(newP);
    if (newP.pressureCurve) {
      onChangePressureCurve?.(newP.pressureCurve);
    }
    setWorkingPreset(newP);
    setRenameInput(uniqueName);
    showToast(`「${uniqueName}」を新規プリセットとして保存し、作図ペンとして適用しました`);
  };

  const handleApplyCurrentAndClose = () => {
    const applied: UserPenPreset = {
      ...workingPreset,
      brushWidth: clampBrushWidth(workingPreset.brushWidth),
    };
    onApplyPreset(applied);
    // The pressure curve is applied only here, not while editing in the
    // modal, so closing without applying leaves the app curve unchanged.
    if (applied.pressureCurve) {
      onChangePressureCurve?.(applied.pressureCurve);
    }
    showToast(`「${workingPreset.name}」を作字ペンとして適用しました`);
    onClose();
  };

  const handleSelectPreset = (p: UserPenPreset) => {
    const base = createCleanDefaultPreset();
    setWorkingPreset({
      ...base,
      ...p,
      name: p.name || base.name,
      isCustom: !isBuiltInPreset(p) && p.isCustom === true,
      brushWidth: clampBrushWidth(p.brushWidth),
      pressureCurve: p.pressureCurve || base.pressureCurve,
    });
    setRenameInput(p.name || base.name);
    showToast(`「${p.name}」をロードしました`);
  };

  const handleDeletePreset = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const target = presets.find((p) => p.id === id);
    if (!target) return;
    setPendingDeletePreset(target);
  };

  const confirmDeletePreset = () => {
    if (!pendingDeletePreset) return;
    const target = pendingDeletePreset;
    setPendingDeletePreset(null);
    const next = presets.filter((p) => p.id !== target.id);
    if (!saveUserPenPresets(next)) {
      showToast('プリセットの削除を保存できませんでした');
      return;
    }
    onUpdatePresets(next);
    if (activePenPreset && activePenPreset.id === target.id) {
      onClearActivePenPreset?.();
    }
    if (workingPreset.id === target.id) {
      const base = createCleanDefaultPreset();
      const fallback = next[0] ? { ...base, ...next[0], brushWidth: clampBrushWidth(next[0].brushWidth) } : base;
      setWorkingPreset(fallback);
      setRenameInput(fallback.name);
    }
    showToast('プリセットを削除しました');
  };

  const handleDuplicatePreset = (p: UserPenPreset, e: React.MouseEvent) => {
    e.stopPropagation();
    const uniqueName = makeUniquePresetName(
      `${p.name} (コピー)`,
      new Set(presets.map((preset) => preset.name))
    );
    const dup: UserPenPreset = {
      ...p,
      id: `preset-copy-${Date.now()}`,
      name: uniqueName,
      isCustom: true,
      createdAt: Date.now(),
    };
    const next = [dup, ...presets];
    if (!saveUserPenPresets(next)) {
      showToast('プリセットの保存に失敗しました');
      return;
    }
    onUpdatePresets(next);
    showToast(`「${uniqueName}」を複製しました`);
  };

  const handleExportPresets = () => {
    downloadBlob(
      new Blob([JSON.stringify(presets, null, 2)], { type: 'application/json' }),
      `font_pen_presets_${Date.now()}.json`
    );
    showToast('プリセットをJSONファイルとして保存しました');
  };

  const handleImportPresets = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_PEN_PRESET_IMPORT_BYTES) {
      showToast('ファイルサイズが大きすぎます（最大 10MB まで）');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      showToast('JSONファイルの読み込みに失敗しました');
    };
    reader.onload = (event) => {
      try {
        const parsed = parseJsonSafe(event.target?.result as string);
        if (!Array.isArray(parsed)) {
          showToast('JSONファイルの形式が正しくありません。プリセットの配列が必要です');
          return;
        }
        const { valid, invalidCount, remappedCount } = validateImportedPenPresets(
          parsed,
          new Set(presets.map((p) => p.id))
        );
        if (valid.length === 0) {
          showToast('読み込めるプリセットがありませんでした');
          return;
        }
        const next = [...valid, ...presets];
        if (!saveUserPenPresets(next)) {
          showToast('プリセットの保存に失敗しました');
          return;
        }
        onUpdatePresets(next);
        const notes: string[] = [];
        if (invalidCount > 0) notes.push(`${invalidCount} 個の不正な要素を除外しました`);
        if (remappedCount > 0) notes.push(`${remappedCount} 個の重複する id を振り直しました`);
        showToast(
          `${valid.length} 個のプリセットを読み込みました${notes.length > 0 ? ` (${notes.join('、')})` : ''}`
        );
      } catch {
        showToast('JSONファイルの読み込みに失敗しました');
      }
    };
    reader.readAsText(file);
  };

  const applyRename = (rawName: string) => {
    if (isDefaultPreset) {
      showToast('既定プリセットの名前は変更できません');
      setIsRenaming(false);
      return;
    }
    const uniqueName = makeUniquePresetName(
      rawName.trim() || workingPreset.name,
      new Set(presets.map((p) => p.name)),
      workingPreset.id,
      presets
    );
    const renamed = { ...workingPreset, name: uniqueName };
    setWorkingPreset(renamed);
    setIsRenaming(false);

    let nextPresets = presets;
    const inPresets = presets.some((p) => p.id === workingPreset.id);
    if (inPresets) {
      nextPresets = presets.map((p) => (p.id === workingPreset.id ? { ...p, name: uniqueName } : p));
      if (!saveUserPenPresets(nextPresets)) {
        showToast('プリセット名の保存に失敗しました');
        return;
      }
      onUpdatePresets(nextPresets);
    }

    if (activePenPreset && activePenPreset.id === workingPreset.id) {
      const updated = inPresets ? nextPresets.find((p) => p.id === workingPreset.id) || renamed : renamed;
      onApplyPreset(updated);
    }
  };

  const handleResetToDefaults = () => {
    clearPenCanvasLocalStorage();
    onResetCanvasPrefs?.();
    const cleanDefault = createCleanDefaultPreset();
    setWorkingPreset(cleanDefault);
    setRenameInput(cleanDefault.name);
    onApplyPreset(cleanDefault);
    if (cleanDefault.pressureCurve) {
      onChangePressureCurve?.(cleanDefault.pressureCurve);
    }
    showToast('ペン設定を完全な初期状態（標準筆）にリセットしました');
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ブラシ・ペン設定"
      className="fixed inset-0 z-[60] flex flex-col sm:items-center sm:justify-center bg-black/75 select-none p-0 sm:p-4"
    >
      <div
        className={`relative flex flex-col min-h-0 overflow-hidden ${themeClasses.modalBg} ${themeClasses.textPrimary} ${
          isFullscreen
            ? 'w-screen h-[100dvh] rounded-none border-none'
            : `w-full ${showPresetDrawer ? 'sm:max-w-5xl xl:max-w-7xl' : 'sm:max-w-4xl xl:max-w-6xl'} h-[100dvh] sm:h-[88vh] sm:max-h-[92vh] rounded-none sm:rounded-2xl border-0 sm:border ${themeClasses.border}`
        }`}
      >
        <PenPresetsModalHeader
          themeClasses={themeClasses}
          presetsCount={presets.length}
          showPresetDrawer={showPresetDrawer}
          setShowPresetDrawer={setShowPresetDrawer}
          isRenaming={isRenaming}
          setIsRenaming={setIsRenaming}
          renameInput={renameInput}
          setRenameInput={setRenameInput}
          applyRename={applyRename}
          workingPresetName={workingPreset.name}
          isDefaultPreset={isDefaultPreset}
          mobileView={mobileView}
          setMobileView={setMobileView}
          isFullscreen={isFullscreen}
          setIsFullscreen={setIsFullscreen}
          onClose={onClose}
        />

        {/* Top: Live Brush Preview Banner */}
        <PenPreviewSection
          workingPreset={workingPreset}
          previewPattern={previewPattern}
          setPreviewPattern={setPreviewPattern}
          showWireframe={showWireframe}
          setShowWireframe={setShowWireframe}
          isLight={isLight}
        />

        {/* 8-Tab Navigation Bar */}
        <div className={`flex border-b overflow-x-auto no-scrollbar touch-scroll-x shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
          {PEN_STUDIO_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-w-fit shrink-0 min-h-[44px] sm:min-h-0 py-2 sm:py-1.5 px-3 flex flex-row items-center justify-center gap-1.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? `${themeClasses.accentBorder} ${themeClasses.accentText} ${themeClasses.modalBg}`
                    : `border-transparent ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? themeClasses.accentText : 'opacity-70'}`} />
                <span className="text-[11px] whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0 min-w-0">
          {/* Preset Sidebar */}
          {showPresetDrawer && (
            <PenPresetsSidebar
              presets={presets}
              workingPreset={workingPreset}
              onSelectPreset={handleSelectPreset}
              onDuplicatePreset={handleDuplicatePreset}
              onDeletePreset={handleDeletePreset}
              onExportPresets={handleExportPresets}
              onImportPresets={handleImportPresets}
            />
          )}

          {/* Left: Tab Control Panels */}
          <div className={`flex-1 overflow-y-auto min-h-0 min-w-0 p-3.5 sm:p-4 space-y-3 overscroll-contain ${mobileView === 'scratchpad' ? 'hidden md:block' : 'block'}`}>
            {activeTab === 'basic' && (
              <BasicTab
                workingPreset={workingPreset}
                setWorkingPreset={setWorkingPreset}
              />
            )}
            {activeTab === 'taper' && (
              <TaperTab
                workingPreset={workingPreset}
                setWorkingPreset={setWorkingPreset}
                isSharpStyle={isGeometricBrushStyle(workingPreset.brushStyle)}
              />
            )}
            {activeTab === 'shape' && (
              <ShapeTab
                workingPreset={workingPreset}
                setWorkingPreset={setWorkingPreset}
                isSharpStyle={isGeometricBrushStyle(workingPreset.brushStyle)}
              />
            )}
            {activeTab === 'random' && (
              <RandomTab
                workingPreset={workingPreset}
                setWorkingPreset={setWorkingPreset}
                isSharpStyle={isGeometricBrushStyle(workingPreset.brushStyle)}
              />
            )}
            {activeTab === 'type' && (
              <TypeTab
                workingPreset={workingPreset}
                setWorkingPreset={setWorkingPreset}
              />
            )}
            {activeTab === 'dynamic' && (
              <DynamicTab
                workingPreset={workingPreset}
                setWorkingPreset={setWorkingPreset}
                isSharpStyle={isGeometricBrushStyle(workingPreset.brushStyle)}
              />
            )}
            {activeTab === 'texture' && (
              <TextureTab
                workingPreset={workingPreset}
                setWorkingPreset={setWorkingPreset}
              />
            )}
            {activeTab === 'settings' && (
              <SettingsTab
                workingPreset={workingPreset}
                setWorkingPreset={setWorkingPreset}
                isSharpStyle={isGeometricBrushStyle(workingPreset.brushStyle)}
              />
            )}
          </div>

          {/* Right: Live Scratchpad */}
          <PenScratchpad
            workingPreset={workingPreset}
            isLight={isLight}
            mobileView={mobileView}
            showToast={showToast}
          />
        </div>

        <PenPresetsModalFooterAndDialogs
          themeClasses={themeClasses}
          isExistingCustomPreset={isExistingCustomPreset}
          onResetToDefaults={handleResetToDefaults}
          onOverwritePreset={handleOverwritePreset}
          onSaveAsNewPreset={handleSaveAsNewPreset}
          onApplyCurrentAndClose={handleApplyCurrentAndClose}
          toastMessage={toastMessage}
          pendingDeletePreset={pendingDeletePreset}
          onCancelDeletePreset={() => setPendingDeletePreset(null)}
          onConfirmDeletePreset={confirmDeletePreset}
        />
      </div>
    </div>
  );
};
