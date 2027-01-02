import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Save,
  Sliders,
  MoveHorizontal,
} from 'lucide-react';
import { isLightTheme, getThemeClasses } from '../utils/theme';
import { useViewportWidth } from '../utils/viewportLayout';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { PWAInstallButton } from './PWAInstallButton';
import { useFullscreen } from '../hooks/useFullscreen';
import { useModalContext } from '../contexts/ModalContext';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import { formatShortcutComboText, resolveShortcutCombo } from '../utils/userPreferences';
import { ProgressSummaryPill } from './progress/ProgressSummaryPill';
import {
  HeaderProps,
  useProjectFileIO,
  ThemeMenuDropdown,
  ToolsMenuDropdown,
} from './header/index';
import { HeaderLeftCenterControls } from './header/HeaderLeftCenterControls';

const NewProjectModal = lazyWithRetry(() =>
  import('./header/NewProjectModal').then((m) => ({ default: m.NewProjectModal }))
);
const TtcFacePickerModal = lazyWithRetry(() =>
  import('./header/TtcFacePickerModal').then((m) => ({ default: m.TtcFacePickerModal }))
);
const ImportFontConfirmModal = lazyWithRetry(() =>
  import('./header/ImportFontConfirmModal').then((m) => ({ default: m.ImportFontConfirmModal }))
);
const LoadProjectConfirmModal = lazyWithRetry(() =>
  import('./header/LoadProjectConfirmModal').then((m) => ({ default: m.LoadProjectConfirmModal }))
);

export type { HeaderProps };

export const Header: React.FC<HeaderProps> = React.memo(({
  project,
  setProject,
  onProjectReplaced,
  commitHistory,
  commitAtomicBatch,
  commitProjectHistory,
  onUpmScaled,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenTestModal,
  onOpenFontInfoModal,
  onOpenTraceModal,
  onOpenSvgModal,
  onOpenBatchNormalizeModal,
  onOpenQualityModal,
  onOpenGlyphSynthesisModal,
  onOpenKerningModal,
  onOpenWeightInterpolationModal,
  onOpenGlyphCompareModal,
  onOpenRadicalStudio,
  onOpenPixelStudio,
  onOpenOpenTypeFeaturesModal,
  onOpenMojikumiStudio,
  onOpenGridFittingModal,
  onOpenStorageManagerModal,
  onOpenExportModal,
  onRegisterRequestNewProject,
  onToggleRadicals,
  showRadicals,
  onToggleGridDrawer,
  showGridDrawer,
  onToggleMetricsDrawer,
  showMetricsDrawer,
  showSubToolbar = true,
  onToggleSubToolbar,
  onToggleZenMode,
  isZenMode = false,
  onOpenShortcutsModal,
  onOpenPenPresetsModal,
  selectedChar,
  selectedUnicode,
  isGlyphLocked = false,
  onToggleLockGlyph,
  theme,
  resolvedTheme,
  onToggleTheme,
  onChangeTheme,
  onShowToast,
}) => {
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement>(null);
  const toolsPanelRef = useRef<HTMLDivElement>(null);
  const themeMenuRef = useRef<HTMLDivElement>(null);
  const themePanelRef = useRef<HTMLDivElement>(null);

  const { openModal } = useModalContext();
  const { preferences } = useUserPreferences();
  const undoShortcutLabel = formatShortcutComboText(resolveShortcutCombo(preferences, 'undo'));
  const redoShortcutLabel = formatShortcutComboText(resolveShortcutCombo(preferences, 'redo'));
  const handleOpenJisProgress = useCallback(() => openModal('jisProgress'), [openModal]);

  const { isFullscreen, toggleFullscreen } = useFullscreen(
    onToggleZenMode,
    isZenMode,
    (msg) => onShowToast?.(msg, 'info')
  );

  const {
    fileInputRef,
    projectInputRef,
    isConfirmingNew,
    setIsConfirmingNew,
    newProjectName,
    setNewProjectName,
    pendingFontImport,
    applyPendingFontImport,
    cancelPendingFontImport,
    pendingTtcSelection,
    selectTtcFace,
    cancelTtcSelection,
    pendingProjectLoad,
    applyPendingProjectLoad,
    cancelPendingProjectLoad,
    handleNewProjectWithCustomName,
    handleBackupAndResetProject,
    handleSaveProjectJson,
    handleLoadProjectJson,
    handleOpenLinkedLocalFile,
    handleSaveToLocalFile,
    handleUnlinkLocalFile,
    linkedLocalFileName,
    localFileAutoSync,
    setLocalFileAutoSync,
    localSyncSupported,
    handleImportTtf,
    handleExportTtf,
    notify,
  } = useProjectFileIO({
    project,
    setProject,
    onProjectReplaced,
    commitHistory,
    commitAtomicBatch,
    commitProjectHistory,
    onUpmScaled,
    onShowToast,
    onOpenExportModal,
  });

  // 2-2: let App trigger the new-project confirmation dialog owned here.
  // The dialog is rendered by Header, while the button that requests it
  // lives in ExportModal (via AppModalsHost and App).
  useEffect(() => {
    onRegisterRequestNewProject?.(() => setIsConfirmingNew(true));
  }, [onRegisterRequestNewProject, setIsConfirmingNew]);

  useEffect(() => {
    if (!showToolsMenu && !showThemeMenu) return;

    const handleClickOutside = (e: MouseEvent | TouchEvent | PointerEvent) => {
      const target = e.target as Node;
      const inTools =
        (toolsMenuRef.current && toolsMenuRef.current.contains(target)) ||
        (toolsPanelRef.current && toolsPanelRef.current.contains(target));
      if (!inTools) {
        setShowToolsMenu(false);
      }
      const inTheme =
        (themeMenuRef.current && themeMenuRef.current.contains(target)) ||
        (themePanelRef.current && themePanelRef.current.contains(target));
      if (!inTheme) {
        setShowThemeMenu(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
    };
  }, [showToolsMenu, showThemeMenu]);

  const glyphCount = useMemo(() => {
    let count = 0;
    for (const key in project.glyphs) {
      if (Object.prototype.hasOwnProperty.call(project.glyphs, key)) count++;
    }
    return count;
  }, [project.glyphs]);
  const effectiveTheme = resolvedTheme ?? theme;
  const isLight = isLightTheme(effectiveTheme);
  const themeClasses = getThemeClasses(effectiveTheme);
  const viewportWidth = useViewportWidth();
  const isDesktopViewport = viewportWidth >= 640;

  return (
    <header
      className={`min-h-[40px] h-[calc(2.5rem+env(safe-area-inset-top,0px))] pt-[env(safe-area-inset-top,0px)] pl-[max(0.25rem,env(safe-area-inset-left,0px))] pr-[max(0.25rem,env(safe-area-inset-right,0px))] min-[375px]:pl-[max(0.375rem,env(safe-area-inset-left,0px))] min-[375px]:pr-[max(0.375rem,env(safe-area-inset-right,0px))] sm:pl-[max(0.5rem,env(safe-area-inset-left,0px))] sm:pr-[max(0.5rem,env(safe-area-inset-right,0px))] border-b flex items-center justify-between shrink-0 z-40 select-none relative overflow-visible gap-0.5 min-[375px]:gap-1 sm:gap-1.5 ${themeClasses.headerBg}`}
    >
      {/* Hidden file inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".ttf,.otf,.woff,.woff2,.ttc"
        className="hidden"
        onChange={handleImportTtf}
      />
      <input
        ref={projectInputRef}
        type="file"
        accept=".json,.zip"
        className="hidden"
        onChange={handleLoadProjectJson}
      />

      <HeaderLeftCenterControls
        familyName={project.metadata.familyName}
        styleName={project.metadata.styleName}
        selectedChar={selectedChar}
        selectedUnicode={selectedUnicode}
        glyphCount={glyphCount}
        isGlyphLocked={isGlyphLocked}
        onToggleLockGlyph={onToggleLockGlyph}
        onToggleGridDrawer={onToggleGridDrawer}
        showGridDrawer={showGridDrawer}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
        undoShortcutLabel={undoShortcutLabel}
        redoShortcutLabel={redoShortcutLabel}
        onOpenTestPreview={() => {
          setShowToolsMenu(false);
          setShowThemeMenu(false);
          onOpenTestModal();
        }}
        onToggleRadicals={onToggleRadicals}
        showRadicals={showRadicals}
        isLight={isLight}
        themeClasses={themeClasses}
      />

      {/* Right: Clean Tools Dropdown & Theme & Settings & Save & Export */}
      <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
        {/* JIS / 常用漢字 進捗メーター (Desktop >= lg; < lg accessible via ToolsMenu) */}
        <div className="hidden lg:flex items-center">
          <ProgressSummaryPill
            project={project}
            theme={theme}
            onOpenDashboard={handleOpenJisProgress}
            compact={viewportWidth < 1280}
          />
        </div>

        {/* Metrics Panel toggle (Desktop >= lg; < lg accessible via ToolsMenu) */}
        {onToggleMetricsDrawer && (
          <button
            id="btn-header-metrics"
            onClick={onToggleMetricsDrawer}
            aria-pressed={Boolean(showMetricsDrawer)}
            className={`px-2 h-7 rounded-md text-xs font-bold hidden lg:inline-flex items-center gap-1 border cursor-pointer shrink-0 ${
              showMetricsDrawer
                ? themeClasses.activeTool
                : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
            }`}
            title="メトリクス・文字ツール（送り幅・字面枠・変形など）"
          >
            <MoveHorizontal className={`w-3.5 h-3.5 shrink-0 ${showMetricsDrawer ? 'text-current' : themeClasses.accentText}`} />
            <span className="font-bold leading-none hidden xl:inline">メトリクス</span>
          </button>
        )}

        {/* SubToolbar Visibility / Re-expand Toggle */}
        {onToggleSubToolbar && (
          <button
            type="button"
            id="btn-header-subtoolbar"
            onClick={() => {
              setShowToolsMenu(false);
              setShowThemeMenu(false);
              onToggleSubToolbar();
            }}
            aria-pressed={showSubToolbar}
            className={`h-8 sm:h-7 min-w-[28px] min-[375px]:min-w-[32px] sm:min-w-0 px-1 min-[375px]:px-1.5 sm:px-2 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1 border cursor-pointer shrink-0 ${
              showSubToolbar
                ? `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
                : themeClasses.activeTool
            }`}
            title={showSubToolbar ? 'ツール詳細（サブツールバー）を隠してキャンバスを広く使う' : 'ツール詳細（サブツールバー）を再展開する'}
          >
            <Sliders className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline leading-none">
              ツール詳細
            </span>
          </button>
        )}

        {/* Unified Tools Dropdown */}
        <ToolsMenuDropdown
          isOpen={showToolsMenu}
          onToggleOpen={() => {
            setShowThemeMenu(false);
            setShowToolsMenu((prev) => !prev);
          }}
          onClose={() => setShowToolsMenu(false)}
          menuRef={toolsMenuRef}
          panelRef={toolsPanelRef}
          isLight={isLight}
          theme={theme}
          onOpenExportModal={onOpenExportModal}
          showMetricsDrawer={showMetricsDrawer}
          onToggleMetricsDrawer={onToggleMetricsDrawer}
          showRadicals={showRadicals}
          onToggleRadicals={onToggleRadicals}
          onOpenPixelStudio={onOpenPixelStudio}
          onOpenRadicalStudio={onOpenRadicalStudio}
          onOpenPenPresetsModal={onOpenPenPresetsModal}
          onOpenTraceModal={onOpenTraceModal}
          onOpenSvgModal={onOpenSvgModal}
          onOpenGlyphSynthesisModal={onOpenGlyphSynthesisModal}
          onOpenBatchNormalizeModal={onOpenBatchNormalizeModal}
          onOpenWeightInterpolationModal={onOpenWeightInterpolationModal}
          onOpenKerningModal={onOpenKerningModal}
          onOpenQualityModal={onOpenQualityModal}
          onOpenGlyphCompareModal={onOpenGlyphCompareModal}
          onOpenOpenTypeFeaturesModal={onOpenOpenTypeFeaturesModal}
          onOpenMojikumiStudio={onOpenMojikumiStudio}
          onOpenGridFittingModal={onOpenGridFittingModal}
          onTriggerImportTtf={() => fileInputRef.current?.click()}
          onTriggerLoadProjectJson={() => projectInputRef.current?.click()}
          onSaveProjectJson={handleSaveProjectJson}
          localSyncSupported={localSyncSupported}
          linkedLocalFileName={linkedLocalFileName}
          localFileAutoSync={localFileAutoSync}
          onToggleLocalFileAutoSync={() => setLocalFileAutoSync((prev) => !prev)}
          onOpenLinkedLocalFile={handleOpenLinkedLocalFile}
          onSaveToLocalFile={handleSaveToLocalFile}
          onUnlinkLocalFile={handleUnlinkLocalFile}
          onOpenFontInfoModal={onOpenFontInfoModal}
          onOpenStorageManagerModal={onOpenStorageManagerModal}
          onOpenShortcutsModal={onOpenShortcutsModal}
          onOpenThemeMenu={() => {
            if (viewportWidth < 640) {
              openModal('mobileTheme');
            } else {
              setShowThemeMenu(true);
            }
          }}
          onStartNewProject={() => setIsConfirmingNew(true)}
          isFullscreen={isFullscreen}
          isZenMode={isDesktopViewport && Boolean(isZenMode)}
          onToggleFullscreen={toggleFullscreen}
          onToggleZenMode={onToggleZenMode}
        />

        {/* In-App PWA Install Button (hidden below 1600px so 1536px/125%-scaled headers don't crowd; available in the tools menu) */}
        <div className="hidden min-[1600px]:flex items-center">
          <PWAInstallButton isLight={isLight} theme={effectiveTheme} />
        </div>

        {/* Theme Preset Selector Dropdown Trigger */}
        <ThemeMenuDropdown
          theme={theme}
          resolvedTheme={resolvedTheme}
          isLight={isLight}
          cardBgClass={themeClasses.cardBg}
          isOpen={showThemeMenu}
          onToggleOpen={() => {
            setShowToolsMenu(false);
            setShowThemeMenu((prev) => !prev);
          }}
          onClose={() => setShowThemeMenu(false)}
          onOpenMobileTheme={() => openModal('mobileTheme')}
          onChangeTheme={onChangeTheme}
          onToggleTheme={onToggleTheme}
          notify={notify}
          menuRef={themeMenuRef}
          panelRef={themePanelRef}
        />

        {/* Direct Save Project (.json or linked local file overwrite) */}
        <button
          type="button"
          id="btn-header-save-json"
          onClick={() => {
            setShowToolsMenu(false);
            setShowThemeMenu(false);
            if (linkedLocalFileName && localSyncSupported) {
              void handleSaveToLocalFile(false);
            } else {
              handleSaveProjectJson();
            }
          }}
          className={`h-8 sm:h-7 min-w-[28px] min-[375px]:min-w-[32px] sm:min-w-0 px-1 min-[375px]:px-1.5 sm:px-2 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1 border shrink-0 cursor-pointer ${
            linkedLocalFileName ? themeClasses.accentBadge : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
          }`}
          title={
            linkedLocalFileName
              ? `ローカル連携ファイルに上書き保存 (${linkedLocalFileName})`
              : 'プロジェクトを手動保存 (.json)'
          }
          aria-label={
            linkedLocalFileName
              ? `ローカル連携ファイルに上書き保存 (${linkedLocalFileName})`
              : 'プロジェクトを手動保存 (.json)'
          }
        >
          <Save className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
          <span className="hidden xl:inline leading-none whitespace-nowrap">
            {linkedLocalFileName ? '上書き' : '保存'}
          </span>
        </button>

        {/* Export Font Modal Prominent Trigger */}
        <button
          onClick={() => {
            setShowToolsMenu(false);
            setShowThemeMenu(false);
            handleExportTtf();
          }}
          className={`px-1.5 min-[375px]:px-2 sm:px-2.5 h-8 sm:h-7 rounded-md text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer ${themeClasses.accentBtn}`}
          title="OSやiPad・アプリで使えるフォントを出力 (OTF / TTF / WOFF2 / ZIP)"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="leading-none whitespace-nowrap">
            <span className="hidden md:inline">フォント</span>出力
          </span>
        </button>
      </div>

      {/* In-app New Project / Reset Confirmation Modal */}
      {isConfirmingNew && (
        <Suspense fallback={null}>
          <NewProjectModal
            isOpen={isConfirmingNew}
            onClose={() => setIsConfirmingNew(false)}
            isLight={isLight}
            theme={effectiveTheme}
            project={project}
            glyphCount={glyphCount}
            newProjectName={newProjectName}
            setNewProjectName={setNewProjectName}
            onSaveAndReset={() => handleBackupAndResetProject(newProjectName)}
            onResetWithoutSave={() => handleNewProjectWithCustomName(newProjectName)}
          />
        </Suspense>
      )}

      {/* In-app TTC Face Picker Modal */}
      {pendingTtcSelection && (
        <Suspense fallback={null}>
          <TtcFacePickerModal
            pendingTtc={pendingTtcSelection}
            isLight={isLight}
            theme={effectiveTheme}
            onSelectFace={(idx) => {
              void selectTtcFace(idx);
            }}
            onCancel={cancelTtcSelection}
          />
        </Suspense>
      )}

      {/* In-app Font Import Overwrite / Merge Confirmation Modal */}
      {pendingFontImport && (
        <Suspense fallback={null}>
          <ImportFontConfirmModal
            pendingImport={pendingFontImport}
            isLight={isLight}
            theme={effectiveTheme}
            onConfirmOverwrite={() => applyPendingFontImport('overwrite')}
            onConfirmAddOnly={() => applyPendingFontImport('addOnly')}
            onCancel={cancelPendingFontImport}
          />
        </Suspense>
      )}

      {/* In-app Project JSON Load Confirmation Modal */}
      {pendingProjectLoad && (
        <Suspense fallback={null}>
          <LoadProjectConfirmModal
            pendingLoad={pendingProjectLoad}
            isLight={isLight}
            theme={effectiveTheme}
            onConfirmLoad={applyPendingProjectLoad}
            onCancel={cancelPendingProjectLoad}
          />
        </Suspense>
      )}
    </header>
  );
});