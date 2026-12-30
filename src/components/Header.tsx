import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Save,
  Sliders,
  Play,
  Undo2,
  Redo2,
  Grid,
  Layers,
  MoveHorizontal,
  Lock,
  Unlock,
} from 'lucide-react';
import { isLightTheme, getThemeClasses } from '../utils/theme';
import { useViewportWidth } from '../utils/viewportLayout';
import { PWAInstallButton } from './PWAInstallButton';
import { useFullscreen } from '../hooks/useFullscreen';
import { useModalContext } from '../contexts/ModalContext';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import { formatShortcutComboText, resolveShortcutCombo } from '../utils/userPreferences';
import { ProgressSummaryPill } from './progress/ProgressSummaryPill';
import {
  HeaderProps,
  useProjectFileIO,
  NewProjectModal,
  ImportFontConfirmModal,
  TtcFacePickerModal,
  LoadProjectConfirmModal,
  ThemeMenuDropdown,
  ToolsMenuDropdown,
} from './header/index';

export type { HeaderProps };

export const Header: React.FC<HeaderProps> = React.memo(({
  project,
  setProject,
  onProjectReplaced,
  commitHistory,
  commitAtomicBatch,
  commitProjectHistory,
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
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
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

      {/* Left: Sidebar Toggle & Brand & Project Info */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink min-w-0">
        <button
          onClick={onToggleGridDrawer}
          aria-pressed={showGridDrawer}
          className={`hidden sm:inline-flex h-7 px-1.5 md:px-2 rounded-md items-center gap-1 text-xs font-bold shrink-0 border cursor-pointer ${
            showGridDrawer
              ? themeClasses.activeTool
              : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
          }`}
          title="文字一覧（コード表）の表示/非表示"
        >
          <Grid className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden md:inline leading-none">文字一覧</span>
        </button>

        <div className={`h-4 w-[1px] hidden sm:block ${themeClasses.border}`} />

        {/* Brand & Project Info (Single-line compact CAD header) */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink min-w-0">
          <span
            className="text-xs font-bold tracking-tight truncate max-w-[44px] min-[360px]:max-w-[68px] min-[390px]:max-w-[96px] sm:max-w-[110px] md:max-w-[140px] lg:max-w-[160px] whitespace-nowrap"
            title={project.metadata.familyName || 'FontCreator'}
          >
            {/* 旧データ互換のため 'OTEdit-Style Font' も既定タイトル表示扱いとする */}
            {project.metadata.familyName && project.metadata.familyName !== 'OTEdit-Style Font' && project.metadata.familyName !== '新規フォント'
              ? project.metadata.familyName
              : 'FontCreator'}
          </span>
          {project.metadata.styleName && project.metadata.styleName !== 'Regular' && (
            <span
              className={`text-[9px] px-1 py-0.5 rounded font-mono hidden lg:inline-block leading-none shrink-0 border ${themeClasses.accentBadge}`}
              title={`スタイル: ${project.metadata.styleName}`}
            >
              {project.metadata.styleName}
            </span>
          )}
          <span
            className={`text-[10px] font-mono tabular-nums hidden xl:inline truncate leading-none ${themeClasses.textMuted}`}
            title={`編集中: ${selectedChar || 'なし'} (U+${selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}) · 全${glyphCount}字`}
          >
            <strong className={`${themeClasses.accentText} font-sans`}>{selectedChar || 'なし'}</strong>{' '}
            · {glyphCount}字
          </span>
          {onToggleLockGlyph && (
            <button
              id="btn-header-lock-glyph"
              onClick={onToggleLockGlyph}
              aria-pressed={isGlyphLocked}
              className={`h-8 sm:h-6 min-w-[28px] min-[375px]:min-w-[32px] sm:min-w-0 px-1 min-[375px]:px-1.5 rounded-md inline-flex items-center justify-center gap-1 border text-[10px] font-bold shrink-0 whitespace-nowrap cursor-pointer ${
                isGlyphLocked
                  ? isLight
                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                    : 'bg-amber-950/80 text-amber-300 border-amber-700'
                  : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
              }`}
              title={
                isGlyphLocked
                  ? `「${selectedChar}」は編集ロック（保護）されています。クリックでロック解除`
                  : `「${selectedChar}」を編集ロック（誤操作や意図しない変更を防止）`
              }
            >
              {isGlyphLocked ? (
                <>
                  <Lock className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="hidden lg:inline text-amber-800 dark:text-amber-300 leading-none whitespace-nowrap">ロック中</span>
                </>
              ) : (
                <>
                  <Unlock className="w-2.5 h-2.5 opacity-60 shrink-0" />
                  <span className="hidden lg:inline leading-none whitespace-nowrap">ロック</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Center: Undo/Redo & Essential Preview / Radicals */}
      <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
        {/* Undo / Redo Group */}
        <div
          className={`flex items-center h-8 sm:h-7 rounded-md border p-0.5 gap-0.5 ${themeClasses.subtoolbarBg}`}
        >
          <button
            onClick={onUndo}
            disabled={!canUndo}
            className={`w-6 h-7 min-[375px]:w-7 sm:w-6 sm:h-6 rounded inline-flex items-center justify-center ${
              canUndo
                ? `${themeClasses.activeToolHover} cursor-pointer`
                : 'opacity-30 cursor-not-allowed'
            }`}
            title={`元に戻す (${undoShortcutLabel})`}
            aria-label={`元に戻す (${undoShortcutLabel})`}
          >
            <Undo2 className="w-3.5 h-3.5 shrink-0" />
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            className={`w-6 h-7 min-[375px]:w-7 sm:w-6 sm:h-6 rounded inline-flex items-center justify-center ${
              canRedo
                ? `${themeClasses.activeToolHover} cursor-pointer`
                : 'opacity-30 cursor-not-allowed'
            }`}
            title={`やり直す (${redoShortcutLabel})`}
            aria-label={`やり直す (${redoShortcutLabel})`}
          >
            <Redo2 className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        {/* Test Waterfall Modal */}
        <button
          onClick={() => {
            setShowToolsMenu(false);
            setShowThemeMenu(false);
            onOpenTestModal();
          }}
          className={`h-8 sm:h-7 min-w-[28px] min-[375px]:min-w-[32px] sm:min-w-0 px-1 min-[375px]:px-1.5 md:px-2 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1 border shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.activeToolHover}`}
          title="フォント試し打ち・文章リアルタイムプレビュー"
        >
          <Play className={`w-3.5 h-3.5 fill-current shrink-0 ${themeClasses.accentText}`} />
          <span className="hidden md:inline leading-none">試し打ち</span>
        </button>

        {/* Kanji Radicals palette toggle */}
        <button
          id="btn-header-radicals"
          onClick={onToggleRadicals}
          aria-pressed={showRadicals}
          className={`h-7 hidden lg:inline-flex px-2 rounded-md text-xs font-semibold items-center gap-1 border cursor-pointer shrink-0 ${
            showRadicals
              ? `${themeClasses.activeTool} font-bold`
              : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
          }`}
          title="部首パレット (康熙214部首・高品質パーツ)"
        >
          <Layers className={`w-3.5 h-3.5 shrink-0 ${showRadicals ? 'text-current' : themeClasses.accentText}`} />
          <span className="leading-none hidden xl:inline">部首</span>
        </button>
      </div>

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
          <PWAInstallButton isLight={isLight} theme={theme} />
        </div>

        {/* Theme Preset Selector Dropdown Trigger */}
        <ThemeMenuDropdown
          theme={theme}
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
      <NewProjectModal
        isOpen={isConfirmingNew}
        onClose={() => setIsConfirmingNew(false)}
        isLight={isLight}
        theme={theme}
        project={project}
        glyphCount={glyphCount}
        newProjectName={newProjectName}
        setNewProjectName={setNewProjectName}
        onSaveAndReset={() => handleBackupAndResetProject(newProjectName)}
        onResetWithoutSave={() => handleNewProjectWithCustomName(newProjectName)}
      />

      {/* In-app TTC Face Picker Modal */}
      <TtcFacePickerModal
        pendingTtc={pendingTtcSelection}
        isLight={isLight}
        theme={theme}
        onSelectFace={(idx) => {
          void selectTtcFace(idx);
        }}
        onCancel={cancelTtcSelection}
      />

      {/* In-app Font Import Overwrite / Merge Confirmation Modal */}
      <ImportFontConfirmModal
        pendingImport={pendingFontImport}
        isLight={isLight}
        theme={theme}
        onConfirmOverwrite={() => applyPendingFontImport('overwrite')}
        onConfirmAddOnly={() => applyPendingFontImport('addOnly')}
        onCancel={cancelPendingFontImport}
      />

      {/* In-app Project JSON Load Confirmation Modal */}
      <LoadProjectConfirmModal
        pendingLoad={pendingProjectLoad}
        isLight={isLight}
        theme={theme}
        onConfirmLoad={applyPendingProjectLoad}
        onCancel={cancelPendingProjectLoad}
      />
    </header>
  );
});