import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  UserPenPreset,
  isGeometricBrushStyle,
} from '../../types';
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
  buildWorkingPresetFromProps,
  isBuiltInPreset,
} from './penPresetsHelpers';
import {
  applyCurrentAndCloseAction,
  applyRenameAction,
  confirmDeletePresetAction,
  duplicatePresetAction,
  exportPresetsAction,
  importPresetsAction,
  overwritePresetAction,
  resetToDefaultsAction,
  saveAsNewPresetAction,
  selectPresetAction,
} from './penPresetsActions';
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

  const actionCtx = {
    presets,
    workingPreset,
    activePenPreset,
    isExistingCustomPreset,
    isDefaultPreset,
    onUpdatePresets,
    onApplyPreset,
    onChangePressureCurve,
    onClearActivePenPreset,
    onResetCanvasPrefs,
    onClose,
    setWorkingPreset,
    setRenameInput,
    setIsRenaming,
    showToast,
  };

  const handleOverwritePreset = () => overwritePresetAction(actionCtx);
  const handleSaveAsNewPreset = () => saveAsNewPresetAction(actionCtx);
  const handleApplyCurrentAndClose = () => applyCurrentAndCloseAction(actionCtx);
  const handleSelectPreset = (p: UserPenPreset) => selectPresetAction(p, actionCtx);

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
    confirmDeletePresetAction(target, actionCtx);
  };

  const handleDuplicatePreset = (p: UserPenPreset, e: React.MouseEvent) => {
    e.stopPropagation();
    duplicatePresetAction(p, actionCtx);
  };

  const handleExportPresets = () => exportPresetsAction(presets, showToast);
  const handleImportPresets = (e: React.ChangeEvent<HTMLInputElement>) =>
    importPresetsAction(e, actionCtx);
  const applyRename = (rawName: string) => applyRenameAction(rawName, actionCtx);
  const handleResetToDefaults = () => resetToDefaultsAction(actionCtx);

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
