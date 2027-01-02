import React, { useState, useEffect, useMemo } from 'react';
import { Download, Share2, RotateCcw, X } from 'lucide-react';
import { FontProject } from '../types';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import {
  FontPreviewSection,
  ExportFormatSection,
  ExportCssSection,
  TtcExportCard,
  ReleaseKitSection,
  ExportSpecimenSection,
  ExportQualityBanner,
  UfoExportCard,
  VariableFontLauncherCard,
} from './export';
import { ReleaseAuditSection } from './export/ReleaseAuditSection';
import { useExportOptionsState } from './export/useExportOptionsState';
import { useExportPreview } from './export/useExportPreview';
import { useExportActions } from './export/useExportActions';
import {
  buildWebFontFaceCss,
  ExportOutputFormat,
  FontSubsetMode,
} from '../utils/font';
import { isIOSDevice, isIPadOS } from '../utils/platform';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import { ModalAlert } from './modals/ModalAlert';
import { useUserPreferences } from '../contexts/UserPreferencesContext';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  onRequestNewProject?: () => void;
  onOpenQualityModal?: () => void;
  onOpenVariableFontModal?: () => void;
  onSelectGlyph?: (unicode: number) => void;
  onOpenAuditModal?: (modalId: 'fontInfo' | 'kerning' | 'quality') => void;
  // Export settings controlled by the caller (AppModalsHost) so the values
  // survive closing and reopening the modal. When omitted, the modal keeps
  // its own internal state as before.
  format?: ExportOutputFormat;
  onFormatChange?: (format: ExportOutputFormat) => void;
  subsetMode?: FontSubsetMode;
  onSubsetModeChange?: (mode: FontSubsetMode) => void;
  subsetCustomText?: string;
  onSubsetCustomTextChange?: (text: string) => void;
  sizePreset?: 'raw' | 'standard_jp' | 'custom';
  onSizePresetChange?: (preset: 'raw' | 'standard_jp' | 'custom') => void;
  customScale?: number;
  onCustomScaleChange?: (scale: number) => void;
  previewText?: string;
  onPreviewTextChange?: (text: string) => void;
  previewFontSize?: number;
  onPreviewFontSizeChange?: (size: number) => void;
  mergeOverlaps?: boolean;
  onMergeOverlapsChange?: (merge: boolean) => void;
  balanceSideBearings?: boolean;
  onBalanceSideBearingsChange?: (balance: boolean) => void;
  webKitFallbackFormat?: 'otf' | 'ttf';
  onWebKitFallbackFormatChange?: (format: 'otf' | 'ttf') => void;
  ttfTolerance?: number;
  onTtfToleranceChange?: (tolerance: number) => void;
  includeLegacyKern?: boolean;
  onIncludeLegacyKernChange?: (include: boolean) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  project,
  theme,
  onShowToast,
  onRequestNewProject,
  onOpenQualityModal,
  onOpenVariableFontModal,
  onSelectGlyph,
  onOpenAuditModal,
  format: controlledFormat,
  onFormatChange,
  subsetMode: controlledSubsetMode,
  onSubsetModeChange,
  subsetCustomText: controlledSubsetCustomText,
  onSubsetCustomTextChange,
  sizePreset: controlledSizePreset,
  onSizePresetChange,
  customScale: controlledCustomScale,
  onCustomScaleChange,
  previewText: controlledPreviewText,
  onPreviewTextChange,
  previewFontSize: controlledPreviewFontSize,
  onPreviewFontSizeChange,
  mergeOverlaps: controlledMergeOverlaps,
  onMergeOverlapsChange,
  balanceSideBearings: controlledBalanceSideBearings,
  onBalanceSideBearingsChange,
  webKitFallbackFormat: controlledWebKitFallbackFormat,
  onWebKitFallbackFormatChange,
  ttfTolerance: controlledTtfTolerance,
  onTtfToleranceChange,
  includeLegacyKern: controlledIncludeLegacyKern,
  onIncludeLegacyKernChange,
}) => {
  const { preferences } = useUserPreferences();
  const [isFullscreen, setIsFullscreen] = useState(false);

  const optionsState = useExportOptionsState({
    project,
    format: controlledFormat,
    onFormatChange,
    subsetMode: controlledSubsetMode,
    onSubsetModeChange,
    subsetCustomText: controlledSubsetCustomText,
    onSubsetCustomTextChange,
    sizePreset: controlledSizePreset,
    onSizePresetChange,
    customScale: controlledCustomScale,
    onCustomScaleChange,
    previewText: controlledPreviewText,
    onPreviewTextChange,
    previewFontSize: controlledPreviewFontSize,
    onPreviewFontSizeChange,
    mergeOverlaps: controlledMergeOverlaps,
    onMergeOverlapsChange,
    balanceSideBearings: controlledBalanceSideBearings,
    onBalanceSideBearingsChange,
    webKitFallbackFormat: controlledWebKitFallbackFormat,
    onWebKitFallbackFormatChange,
    ttfTolerance: controlledTtfTolerance,
    onTtfToleranceChange,
    includeLegacyKern: controlledIncludeLegacyKern,
    onIncludeLegacyKernChange,
  });

  const {
    format,
    setFormat,
    subsetMode,
    setSubsetMode,
    subsetCustomText,
    setSubsetCustomText,
    webKitFallbackFormat,
    setWebKitFallbackFormat,
    sizePreset,
    setSizePreset,
    customScale,
    setCustomScale,
    isPixelProject,
    exportProjectBase,
    exportProject,
    mergeOverlaps,
    setMergeOverlaps,
    balanceSideBearings,
    setBalanceSideBearings,
    ttfTolerance,
    setTtfTolerance,
    includeLegacyKern,
    setIncludeLegacyKern,
    previewText,
    setPreviewText,
    previewFontSize,
    setPreviewFontSize,
    effectiveScale,
    sfntOutlineFormat,
    compileOptions,
    outlineAudit,
    validation,
  } = optionsState;

  const {
    previewFontFamily,
    previewError,
    compileWarnings,
    setCompileWarnings,
  } = useExportPreview({
    isOpen,
    format,
    exportProject,
    compileOptions,
    sfntOutlineFormat,
    validation,
  });

  const cssSnippet = useMemo(
    () =>
      buildWebFontFaceCss(exportProject, {
        format,
        fallbackFormat: webKitFallbackFormat,
        filenamePattern: preferences.exportFilenamePattern,
      }),
    [exportProject, format, webKitFallbackFormat, preferences.exportFilenamePattern]
  );

  const actions = useExportActions({
    isOpen,
    exportProject,
    format,
    webKitFallbackFormat,
    exportFilenamePattern: preferences.exportFilenamePattern,
    compileOptions,
    sfntOutlineFormat,
    validation,
    previewText,
    cssSnippet,
    setCompileWarnings,
    onShowToast,
  });

  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const isTopModal = useIsTopModal();

  // Keyboard shortcut listener: Escape and F
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      const activeEl = document.activeElement;
      const activeTag = activeEl?.tagName.toLowerCase();
      const ce = activeEl?.getAttribute('contenteditable');
      const isInput =
        activeTag === 'input' ||
        activeTag === 'textarea' ||
        activeTag === 'select' ||
        Boolean((activeEl as HTMLElement | null)?.isContentEditable) ||
        ce === '' ||
        ce === 'true' ||
        ce === 'plaintext-only';
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      } else if ((e.key === 'f' || e.key === 'F') && !isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, isFullscreen, onClose]);

  // Validation warnings, pre-export outline audit warnings, and compile warnings are shown together.
  const allWarnings: string[] = useMemo(
    () => Array.from(new Set([...validation.warnings, ...outlineAudit.warnings, ...compileWarnings])),
    [validation.warnings, outlineAudit.warnings, compileWarnings]
  );

  if (!isOpen) return null;

  const totalGlyphCount = Object.keys(exportProjectBase.glyphs || {}).length;
  const glyphCount = Object.keys(exportProject.glyphs || {}).length;

  // Detect iOS / iPadOS for specialized touch share workflow
  const isIPad = isIPadOS();
  const isAppleTouch = isIOSDevice();

  const formatShortLabel =
    format === 'web_kit_zip' ? 'Webフォント一式 (.ZIP)' : `.${format.toUpperCase()}`;

  const primaryActionLabel = isAppleTouch
    ? isIPad
      ? 'iPadの「ファイル」に保存・共有'
      : '「ファイル」に保存・共有'
    : `${formatShortLabel} をダウンロード`;

  const desktopSubtitle =
    format === 'ttf'
      ? 'TrueType (glyf/ttf) 規格準拠のフォントファイルを生成します'
      : format === 'woff2'
        ? 'ブラウザ配信向けにWOFF2形式で高圧縮したWebフォントを生成します'
        : format === 'web_kit_zip'
          ? 'WOFF2・フォールバック・@font-face CSS・確認用HTMLをZIPで書き出します'
          : 'OpenType (CFF) 規格準拠のフォントファイルを生成します';

  return (
    <ModalShell
      title="フォント出力"
      subtitle={
        <>
          <span className="sm:hidden">
            収録文字: {glyphCount}文字 / 倍率: {Math.round(effectiveScale * 100)}%・
            {format === 'web_kit_zip' ? 'ZIP' : format.toUpperCase()}
          </span>
          <span className="hidden sm:inline">{desktopSubtitle}</span>
        </>
      }
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="3xl"
      isFullscreen={isFullscreen}
      onToggleFullscreen={() => setIsFullscreen((prev) => !prev)}
      onClose={onClose}
      ariaLabel="フォント出力・ダウンロード"
      bodyClassName="space-y-3 overscroll-contain"
      footer={
        <div className="space-y-2.5 w-full">
          {actions.isExporting && actions.exportProgress && (
            <div
              className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
              role="status"
              aria-live="polite"
            >
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between font-mono text-[11px] gap-2">
                  <span className="font-bold truncate">{actions.exportProgress.stage}</span>
                  <span className="shrink-0 tabular-nums">{actions.exportProgress.percent}%</span>
                </div>
                <div className="w-full h-1.5 rounded-sm bg-black/15 dark:bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-[var(--fcs-selection-color)] transition-[width] duration-150"
                    style={{ width: `${Math.max(0, Math.min(100, actions.exportProgress.percent))}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={actions.handleCancelExport}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} text-rose-500`}
              >
                <X className="w-3.5 h-3.5" />
                <span>中断</span>
              </button>
            </div>
          )}
          <ModalFooter
            primaryLabel={
              actions.isExporting
                ? `書き出し中 (${actions.exportProgress?.percent ?? 0}%)...`
                : primaryActionLabel
            }
            primaryIcon={
              isAppleTouch ? (
                <Share2 className="w-4 h-4 shrink-0" />
              ) : (
                <Download className="w-4 h-4 shrink-0" />
              )
            }
            onPrimary={() => actions.handleExport(isAppleTouch ? 'share' : 'download')}
            primaryDisabled={actions.isExporting || !validation.valid}
            onCancel={onClose}
            cancelLabel="閉じる"
            theme={theme}
            themeClasses={themeClasses}
            leftInfo={
              <>
                {onRequestNewProject && (
                  <button
                    type="button"
                    onClick={onRequestNewProject}
                    className={`min-h-[44px] sm:min-h-0 px-3 py-2 rounded-xl text-xs font-bold border flex items-center justify-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                    title="現在のフォント作成を終了し、リセットして新プロジェクトを開きます"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                    <span className="whitespace-nowrap">新規作成</span>
                  </button>
                )}
                <span className="hidden sm:block text-[11px] opacity-85 tabular-nums whitespace-nowrap">
                  収録文字:{' '}
                  <strong className={`font-mono tabular-nums font-bold ${themeClasses.accentText}`}>{glyphCount}</strong>
                  {' '}文字 / 倍率:{' '}
                  <strong className={`font-mono tabular-nums font-bold ${themeClasses.accentText}`}>
                    {Math.round(effectiveScale * 100)}%
                  </strong>
                </span>
              </>
            }
          />
        </div>
      }
    >
      {/* Content */}
      <div className="space-y-3">
        {!validation.valid && (
          <ModalAlert
            tone="error"
            title={`書き出し前の検証でエラーが検出されました（${validation.errors.length}件）`}
            items={validation.errors}
            theme={theme}
            collapsible
          />
        )}

        {allWarnings.length > 0 && (
          <ModalAlert
            tone="warning"
            title={`書き出し前の検証で警告が検出されました（${allWarnings.length}件）`}
            items={allWarnings}
            theme={theme}
            collapsible
          />
        )}

        <ReleaseAuditSection
          project={project}
          themeClasses={themeClasses}
          onJumpToGlyph={onSelectGlyph}
          onOpenModal={onOpenAuditModal}
          onCloseExportModal={onClose}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Column: Format, Subsetting, Scale & Export Options */}
          <div className="lg:col-span-5 space-y-3">
            <ExportFormatSection
              isLight={isLight}
              themeClasses={themeClasses}
              format={format}
              setFormat={setFormat}
              subsetMode={subsetMode}
              setSubsetMode={setSubsetMode}
              subsetCustomText={subsetCustomText}
              setSubsetCustomText={setSubsetCustomText}
              totalGlyphCount={totalGlyphCount}
              subsetGlyphCount={glyphCount}
              webKitFallbackFormat={webKitFallbackFormat}
              setWebKitFallbackFormat={setWebKitFallbackFormat}
              sizePreset={sizePreset}
              setSizePreset={setSizePreset}
              customScale={customScale}
              setCustomScale={setCustomScale}
              effectiveScale={effectiveScale}
              balanceSideBearings={balanceSideBearings}
              setBalanceSideBearings={setBalanceSideBearings}
              mergeOverlaps={mergeOverlaps}
              setMergeOverlaps={setMergeOverlaps}
              ttfTolerance={ttfTolerance}
              setTtfTolerance={setTtfTolerance}
              includeLegacyKern={includeLegacyKern}
              setIncludeLegacyKern={setIncludeLegacyKern}
            />

            {isPixelProject && (
              <ModalAlert
                tone="info"
                title="ピクセルプロジェクトのため、倍率は 1.0 倍、センタリングと重なり結合は無効で書き出します。"
                theme={theme}
              />
            )}
          </div>

          {/* Right Column: Live Preview, Quality Check & CSS Snippet */}
          <div className="lg:col-span-7 space-y-3">
            {/* Live Render & Size Preview in Modal with Custom Text Input & Presets */}
            {previewError && (
              <ModalAlert tone="error" title="プレビューの生成に失敗しました" theme={theme}>
                {previewError}
              </ModalAlert>
            )}

            <FontPreviewSection
              isLight={isLight}
              themeClasses={themeClasses}
              previewText={previewText}
              setPreviewText={setPreviewText}
              previewFontSize={previewFontSize}
              setPreviewFontSize={setPreviewFontSize}
              previewFontFamily={previewFontFamily}
              project={exportProject}
            />

            {onOpenQualityModal && (
              <ExportQualityBanner
                themeClasses={themeClasses}
                onOpenQualityModal={onOpenQualityModal}
              />
            )}

            <UfoExportCard
              themeClasses={themeClasses}
              isExportingUfo={actions.isExportingUfo}
              onExportUfo={actions.handleExportUfo}
            />

            <ExportSpecimenSection
              themeClasses={themeClasses}
              isSpecimenBusy={actions.isSpecimenBusy}
              specimenPattern={actions.specimenPattern}
              onSelectPattern={actions.setSpecimenPattern}
              effectiveSpecimenCustomText={actions.effectiveSpecimenCustomText}
              onChangeSpecimenCustomText={actions.onChangeSpecimenCustomText}
              resolvedSpecimenSampleText={actions.resolvedSpecimenSampleText}
              onPrintSpecimen={actions.handlePrintSpecimen}
              onDownloadSpecimenHtml={actions.handleDownloadSpecimenHtml}
            />

            <TtcExportCard
              project={exportProject}
              themeClasses={themeClasses}
              disabled={actions.isExporting || !validation.valid}
              scaleFactor={effectiveScale}
              mergeOverlaps={isPixelProject ? false : mergeOverlaps}
              balanceSideBearings={isPixelProject ? false : balanceSideBearings}
              ttfTolerance={ttfTolerance}
              includeLegacyKern={includeLegacyKern}
              onShowToast={onShowToast}
            />

            {/* Release Distribution Kit Wizard */}
            <ReleaseKitSection
              project={exportProject}
              themeClasses={themeClasses}
              disabled={actions.isExporting || !validation.valid}
              effectiveScale={effectiveScale}
              mergeOverlaps={isPixelProject ? false : mergeOverlaps}
              balanceSideBearings={isPixelProject ? false : balanceSideBearings}
              ttfTolerance={ttfTolerance}
              includeLegacyKern={includeLegacyKern}
              onShowToast={onShowToast}
            />

            {onOpenVariableFontModal && (
              <VariableFontLauncherCard
                project={project}
                themeClasses={themeClasses}
                onOpenVariableFontModal={onOpenVariableFontModal}
              />
            )}

            {/* Apple Touch Device Specific Advice */}
            {isAppleTouch && (
              <ModalAlert tone="warning" title={`${isIPad ? 'iPad' : 'iPhone / iPad'}をご利用中`} theme={theme}>
                下の「{primaryActionLabel}」を押すと、標準の共有メニューから「ファイル」アプリやiCloud Driveに直接保存できます。
              </ModalAlert>
            )}

            <ExportCssSection
              isLight={isLight}
              themeClasses={themeClasses}
              cssSnippet={cssSnippet}
              copiedCss={actions.copiedCss}
              handleCopyCss={actions.handleCopyCss}
            />
          </div>
        </div>
      </div>
    </ModalShell>
  );
};
