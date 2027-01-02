import React from 'react';
import {
  X,
  Settings,
  Check,
  Layers,
  ShieldCheck,
  Scale,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { FontProject } from '../types';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import { BundledFontsModal } from './BundledFontsModal';
import { OpenTypeMetricsSection } from './fontinfo/OpenTypeMetricsSection';
import { FontInfoBasicTab } from './fontinfo/FontInfoBasicTab';
import { FontInfoGuideTab, FontInfoLicenseTab } from './fontinfo/FontInfoLicenseAndGuideTabs';
import { useFontInfoModalState } from './fontinfo/useFontInfoModalState';
import { ModalFooter } from './modals/ModalFooter';
import { ConfirmDialog } from './modals/ConfirmDialog';

interface FontInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  /** Commit history for one glyph (target unicode) before UPM scaling. */
  commitHistory?: (targetUnicode?: number) => void;
  /** Commit history for a batch of glyphs (and IVS variants) before UPM scaling. */
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  /** Commit project-level config history before metadata changes. */
  commitProjectHistory?: () => void;
  /**
   * H1/M5: called when a UPM change scales the glyphs, so the caller
   * (App) can scale the guidelines and grid size with the same ratio.
   * Not called when glyph scaling is off or the UPM is unchanged.
   */
  onUpmScaled?: (oldUpm: number, newUpm: number) => void;
}

export const FontInfoModal: React.FC<FontInfoModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  theme,
  onShowToast,
  commitHistory,
  commitBatchHistory,
  commitProjectHistory,
  onUpmScaled,
}) => {
  const state = useFontInfoModalState({
    isOpen,
    onClose,
    project,
    setProject,
    onShowToast,
    commitHistory,
    commitBatchHistory,
    commitProjectHistory,
    onUpmScaled,
  });

  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);

  if (!isOpen) return null;

  const {
    activeTab,
    setActiveTab,
    formData,
    handleNonUpmFormDataChange,
    handleRequestClose,
    isDiscardConfirmOpen,
    setIsDiscardConfirmOpen,
    isDownloaded,
    isFullscreen,
    setIsFullscreen,
    isBundledFontsModalOpen,
    setIsBundledFontsModalOpen,
    scaleGlyphsOnResize,
    setScaleGlyphsOnResize,
    familyNameInputRef,
    styleNameInputRef,
    ascenderInputRef,
    descenderInputRef,
    glyphCount,
    ivsCount,
    internalGlyphCount,
    handleApplyPreset,
    handleDownloadJsonBackup,
    handleUpmChange,
    handleSubmit,
  } = state;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="フォント情報・設定"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isFullscreen && !isBundledFontsModalOpen && !isDiscardConfirmOpen) {
          handleRequestClose();
        }
      }}
      className={`fixed inset-0 z-[60] ${
        isFullscreen
          ? 'p-0 w-screen h-[100dvh] bg-black/85 flex flex-col'
          : 'flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-black/75 select-none anim-fade'
      }`}
    >
      <div
        className={`flex flex-col overflow-hidden ${themeClasses.modalBg} ${themeClasses.textPrimary} ${
          isFullscreen
            ? 'w-screen h-[100dvh] rounded-none border-none shadow-none'
            : `w-full h-[100dvh] sm:h-auto sm:max-w-3xl border-0 sm:border ${themeClasses.border} rounded-none sm:rounded-2xl shadow-none sm:shadow-2xl sm:max-h-[92vh]`
        }`}
      >
        {/* Header */}
        <div
          className={`px-3.5 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] sm:px-4 sm:py-3 border-b flex items-center justify-between shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}
        >
          <div className="flex items-center space-x-2 min-w-0 flex-1 pr-2">
            <h2 className="text-sm sm:text-base font-bold flex items-center gap-2 min-w-0">
              <span className="truncate">フォント情報・設定</span>
              {isFullscreen && (
                <span className={`text-xs font-medium shrink-0 ${themeClasses.textMuted}`}>
                  — 全画面
                </span>
              )}
            </h2>
          </div>
          <div className="flex items-center space-x-1.5">
            {/* Fullscreen Toggle */}
            <button
              type="button"
              onClick={() => setIsFullscreen(!isFullscreen)}
              className={`hidden sm:flex p-1 px-2 rounded-lg border text-xs font-semibold items-center space-x-1 transition-colors cursor-pointer ${
                isFullscreen
                  ? themeClasses.activeTool
                  : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
              }`}
              title={isFullscreen ? '通常表示に戻す (F または Esc)' : '全画面表示に拡大 (F)'}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">通常</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">全画面</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="閉じる"
              className={`p-1 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              title="閉じる (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div
          role="tablist"
          aria-label="フォント設定タブ"
          className={`flex border-b text-xs font-semibold overflow-x-auto no-scrollbar shrink-0 p-1.5 sm:p-2 gap-1 sm:gap-1.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'info'}
            onClick={() => setActiveTab('info')}
            className={`shrink-0 px-3 py-2 min-h-[44px] sm:min-h-0 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none text-[11px] sm:text-xs ${
              activeTab === 'info'
                ? themeClasses.activeTool
                : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            <Settings className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">基本・情報</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'license'}
            onClick={() => setActiveTab('license')}
            className={`shrink-0 px-3 py-2 min-h-[44px] sm:min-h-0 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none text-[11px] sm:text-xs ${
              activeTab === 'license'
                ? themeClasses.activeTool
                : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            <Scale className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
            <span className="truncate">ライセンス</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'opentype'}
            onClick={() => setActiveTab('opentype')}
            className={`shrink-0 px-3 py-2 min-h-[44px] sm:min-h-0 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none text-[11px] sm:text-xs ${
              activeTab === 'opentype'
                ? themeClasses.activeTool
                : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            <Layers className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
            <span className="truncate">OpenType</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'guide'}
            onClick={() => setActiveTab('guide')}
            className={`shrink-0 px-3 py-2 min-h-[44px] sm:min-h-0 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer select-none text-[11px] sm:text-xs ${
              activeTab === 'guide'
                ? themeClasses.activeTool
                : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">権利ガイド</span>
          </button>
        </div>

        {/* Form */}
        <form
          id="font-info-form"
          noValidate
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-4 space-y-3 text-xs no-scrollbar"
        >
          {/* TAB 1: BASIC INFO & METRICS */}
          {activeTab === 'info' && (
            <FontInfoBasicTab
              isLight={isLight}
              themeClasses={themeClasses}
              formData={formData}
              handleNonUpmFormDataChange={handleNonUpmFormDataChange}
              familyNameInputRef={familyNameInputRef}
              styleNameInputRef={styleNameInputRef}
              ascenderInputRef={ascenderInputRef}
              descenderInputRef={descenderInputRef}
              glyphCount={glyphCount}
              ivsCount={ivsCount}
              internalGlyphCount={internalGlyphCount}
              handleDownloadJsonBackup={handleDownloadJsonBackup}
              isDownloaded={isDownloaded}
              project={project}
              scaleGlyphsOnResize={scaleGlyphsOnResize}
              setScaleGlyphsOnResize={setScaleGlyphsOnResize}
              handleUpmChange={handleUpmChange}
            />
          )}

          {/* TAB 2: LICENSE & COPYRIGHT SETTINGS */}
          {activeTab === 'license' && (
            <FontInfoLicenseTab
              isLight={isLight}
              themeClasses={themeClasses}
              formData={formData}
              handleNonUpmFormDataChange={handleNonUpmFormDataChange}
              onApplyPreset={handleApplyPreset}
              onOpenBundledFontsModal={() => setIsBundledFontsModalOpen(true)}
            />
          )}

          {/* TAB 2.5: OPENTYPE OS/2 & HHEA TABLE METRICS */}
          {activeTab === 'opentype' && (
            <OpenTypeMetricsSection
              formData={formData}
              setFormData={handleNonUpmFormDataChange}
              isLight={isLight}
              themeClasses={themeClasses}
            />
          )}

          {/* TAB 3: COPYRIGHT & COMMERCIAL USE FAQ GUIDE */}
          {activeTab === 'guide' && <FontInfoGuideTab themeClasses={themeClasses} />}

        </form>

        {/* Sticky Footer */}
        <ModalFooter
          onCancel={handleRequestClose}
          cancelLabel="閉じる"
          primaryLabel="設定を保存"
          primaryIcon={<Check className="w-4 h-4" />}
          primaryType="submit"
          primaryForm="font-info-form"
          // submit はフォームのネイティブ送信に任せる（requestSubmit の二重送信を避ける）
          onPrimary={() => {}}
          leftInfo={
            <span className={`text-[11px] text-center sm:text-left ${themeClasses.textMuted}`}>
              {activeTab === 'info' && 'フォント名やEMメトリクスを設定'}
              {activeTab === 'license' && 'ライセンス・著作権情報を埋め込み'}
              {activeTab === 'opentype' && 'OS/2 & hhea メタデータを設定'}
              {activeTab === 'guide' && '商用利用・著作権ガイド'}
            </span>
          }
          theme={theme}
          themeClasses={themeClasses}
        />
      </div>

      <BundledFontsModal
        isOpen={isBundledFontsModalOpen}
        onClose={() => setIsBundledFontsModalOpen(false)}
        theme={theme}
      />

      {isDiscardConfirmOpen && (
        <ConfirmDialog
          message="保存されていない変更があります。閉じると変更は破棄されます。閉じますか？"
          theme={theme}
          onConfirm={() => {
            setIsDiscardConfirmOpen(false);
            onClose();
          }}
          onCancel={() => setIsDiscardConfirmOpen(false)}
        />
      )}
    </div>
  );
};
