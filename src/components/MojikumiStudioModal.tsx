import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Columns,
  Download,
  Eye,
  Feather,
  Grid,
  Maximize2,
  Minimize2,
  Play,
  Save,
  Type,
  X,
} from 'lucide-react';
import { getThemeClasses, isLightTheme } from '../utils/theme';
import { MojikumiSidebar } from './mojikumi/MojikumiSidebar';
import { MojikumiStudioToolbar } from './mojikumi/MojikumiStudioToolbar';
import { MojikumiPreviewViewport } from './mojikumi/MojikumiPreviewViewport';
import { EditorialLayoutMode, MojikumiStudioModalProps } from './mojikumi/types';
import { ModalAlert } from './modals/ModalAlert';
import { ModalTabs } from './modals/ModalTabs';
import { useMojikumiStudioState, type MojikumiPersistedState } from './mojikumi/useMojikumiStudioState';

export type { EditorialLayoutMode, MojikumiStudioModalProps } from './mojikumi/types';

const LAYOUT_MODES: { id: EditorialLayoutMode; label: string; short: string; icon: typeof BookOpen }[] = [
  { id: 'book_spread', label: '文庫見開き', short: '文庫', icon: BookOpen },
  { id: 'manuscript', label: '400字原稿用紙', short: '原稿', icon: Grid },
  { id: 'magazine', label: '雑誌・段組', short: '雑誌', icon: Columns },
  { id: 'poetry', label: '短冊・詩歌', short: '短冊', icon: Feather },
  { id: 'compare3', label: '3様式アキ量比較', short: '比較', icon: Eye },
];

export interface MojikumiStudioModalWithPersistedProps extends MojikumiStudioModalProps {
  // Lifted editing state held by AppModalsHost so it survives switching to
  // the Test Preview modal and back. Omitted for standalone use.
  persistedState?: MojikumiPersistedState;
  onPersistedStateChange?: React.Dispatch<React.SetStateAction<MojikumiPersistedState>>;
}

export const MojikumiStudioModal: React.FC<MojikumiStudioModalWithPersistedProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  theme,
  onShowToast,
  exportScaleFactor,
  metricsStaleNotice = false,
  onOpenOpenTypeModal,
  onOpenTestPreview,
  persistedState,
  onPersistedStateChange,
  commitProjectHistory,
}) => {
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const [isMobileToolbarOpen, setIsMobileToolbarOpen] = useState(false);

  const state = useMojikumiStudioState({
    isOpen,
    onClose,
    project,
    setProject,
    onShowToast,
    exportScaleFactor,
    persistedState,
    onPersistedStateChange,
    commitProjectHistory,
  });

  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className={`fixed inset-0 z-[60] flex flex-col ${
        state.isFullscreen ? 'p-0 bg-black/85' : 'sm:items-center sm:justify-center p-0 sm:p-4 bg-black/75'
      } select-none`}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="文字組み・組版スタジオ"
        className={`flex flex-col overflow-hidden ${
          state.isFullscreen
            ? 'w-screen h-[100dvh] rounded-none border-0 shadow-none'
            : 'w-full h-[100dvh] sm:h-[min(92dvh,920px)] sm:max-w-[1540px] sm:max-h-[92vh] border-0 sm:border rounded-none sm:rounded-2xl shadow-none'
        } ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
      >
        {/* HEADER BAR 1: Brand & Top Quick Action Bar */}
        <header
          className={`px-3.5 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] sm:px-5 sm:py-2.5 border-b flex items-center justify-between gap-2 shrink-0 ${themeClasses.headerBg}`}
        >
          <div className="flex items-center space-x-3 min-w-0">

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold tracking-tight truncate">
                  文字組み・組版スタジオ
                </h2>
                <span className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono font-medium border ${themeClasses.accentBadge}`}>
                  青空文庫収録 · 著作権満了
                </span>
              </div>
              <p className={`text-[11px] ${themeClasses.textMuted} truncate hidden sm:block`}>
                JIS X 4051準拠の約物アキ量・組版プレビュー
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
            {metricsStaleNotice && (
              <span
                className="hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-bold"
                title="一括変更後のpalt再算出が推奨されます"
              >
                <AlertTriangle className="w-3 h-3" />
                <span>palt再算出推奨</span>
              </span>
            )}

            {onOpenOpenTypeModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOpenTypeModal();
                }}
                className={`hidden md:flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors duration-150 cursor-pointer whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                title="縦書き・合字・palt設定モーダルを開く"
              >
                <Type className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>縦書き・合字設定</span>
              </button>
            )}

            {onOpenTestPreview && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTestPreview();
                }}
                className={`hidden md:flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                  isLight
                    ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-950'
                    : 'bg-emerald-950/70 hover:bg-emerald-900 border-emerald-700 text-emerald-200'
                }`}
                title="フォント試し打ち・字形調整モーダルへ移動"
              >
                <Play className="w-3.5 h-3.5 fill-current text-emerald-600 dark:text-emerald-400" />
                <span>字形試し打ちへ</span>
              </button>
            )}

            <button
              type="button"
              onClick={state.handleSaveToProject}
              title="文字組み設定（プリセット・禁則・ぶら下がり・段落字下げ）を保存。Q数・H数・字詰め・行数・カスタムテキスト・レイアウト種別・縦横は保存されません"
              className={`flex items-center space-x-1 sm:space-x-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-colors duration-150 cursor-pointer whitespace-nowrap ${themeClasses.accentBtn}`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>設定を保存</span>
            </button>

            <button
              type="button"
              onClick={state.handleExportJson}
              className={`p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border text-xs transition-colors duration-150 flex items-center space-x-1 cursor-pointer whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
              title="文字組み設定JSONエクスポート"
            >
              <Download className="w-4 h-4" />
              <span className="hidden xl:inline">JSON</span>
            </button>

            <button
              type="button"
              onClick={() => state.setIsFullscreen((v) => !v)}
              className={`hidden sm:flex p-1.5 px-2.5 rounded-lg border text-xs font-semibold items-center space-x-1.5 cursor-pointer whitespace-nowrap ${
                state.isFullscreen
                  ? themeClasses.activeTool
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
              }`}
              title={state.isFullscreen ? '通常表示に戻す (F または Esc)' : '全画面表示に拡大 (F)'}
            >
              {state.isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>通常</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>全画面</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="文字組み・組版スタジオを閉じる"
              className={`min-w-[40px] min-h-[40px] p-1.5 rounded-lg border flex items-center justify-center transition-colors duration-150 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              title="閉じる (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Compile failure banner: the preview falls back to system fonts */}
        {state.compileError && (
          <div className="mx-4 sm:mx-6 mt-2.5 shrink-0">
            <ModalAlert tone="error" title="プレビュー用フォントの生成に失敗しました" theme={theme}>
              {state.compileError}
            </ModalAlert>
          </div>
        )}

        {/* Editorial Mode Switcher (ModalTabs, horizontal scroll) */}
        <ModalTabs
          tabs={LAYOUT_MODES.map((m) => ({ id: m.id, label: m.label, shortLabel: m.short }))}
          activeId={state.layoutMode}
          onChange={(id) => state.setLayoutMode(id as EditorialLayoutMode)}
          theme={theme}
          themeClasses={themeClasses}
          ariaLabel="組版レイアウト種別"
        />

        <MojikumiStudioToolbar
          themeClasses={themeClasses}
          isMobileToolbarOpen={isMobileToolbarOpen}
          onToggleMobileToolbar={() => setIsMobileToolbarOpen((v) => !v)}
          isVertical={state.isVertical}
          onToggleVertical={() => state.setIsVertical(!state.isVertical)}
          useVert={state.useVert}
          onToggleUseVert={() => state.setUseVert((v) => !v)}
          fontSource={state.fontSource}
          onChangeFontSource={state.setFontSource}
          drawnGlyphsCount={state.drawnGlyphsCount}
          showBodyGrid={state.showBodyGrid}
          onToggleBodyGrid={() => state.setShowBodyGrid(!state.showBodyGrid)}
          highlightMissingGlyphs={state.highlightMissingGlyphs}
          onToggleHighlightMissingGlyphs={() => state.setHighlightMissingGlyphs((v) => !v)}
          zoom={state.zoom}
          onZoomOut={() => state.setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(1))))}
          onZoomIn={() => state.setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(1))))}
          mobileTab={state.mobileTab}
          onSelectMobileTab={(tab) => {
            state.setMobileTab(tab);
            if (tab === 'texts') state.setSidebarTab('text');
            if (tab === 'settings') state.setSidebarTab('dimensions');
          }}
        />

        {/* MAIN WORKSPACE BODY */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden relative">
          <MojikumiSidebar
            isLight={isLight}
            themeClasses={themeClasses}
            mobileTab={state.mobileTab}
            onChangeMobileTab={state.setMobileTab}
            sidebarTab={state.sidebarTab}
            onChangeSidebarTab={state.setSidebarTab}
            selectedWorkId={state.selectedWorkId}
            onSelectWork={state.handleSelectWork}
            customText={state.customText}
            onChangeCustomText={state.handleChangeCustomText}
            isCustomText={state.isCustomText}
            fontSizeQ={state.fontSizeQ}
            onChangeFontSizeQ={state.setFontSizeQ}
            lineFeedH={state.lineFeedH}
            onChangeLineFeedH={state.setLineFeedH}
            charsPerLine={state.charsPerLine}
            onChangeCharsPerLine={state.setCharsPerLine}
            lineCount={state.lineCount}
            onChangeLineCount={state.setLineCount}
            dimensions={state.dimensions}
            currentConfig={state.currentConfig}
            onSelectPreset={state.handleSelectPreset}
            onChangeKinsoku={(kinsoku) =>
              state.setCurrentConfig((prev) => ({ ...prev, kinsoku }))
            }
            onChangeBurasagari={(burasagari) =>
              state.setCurrentConfig((prev) => ({ ...prev, burasagari }))
            }
            onChangeParagraphIndent={(paragraphIndent) =>
              state.setCurrentConfig((prev) => ({ ...prev, paragraphIndent }))
            }
            onChangeKinsokuAdjust={(kinsokuAdjust) =>
              state.setCurrentConfig((prev) => ({ ...prev, kinsokuAdjust }))
            }
            isManuscriptMode={state.layoutMode === 'manuscript'}
            pendingWorkSwitch={state.pendingWorkSwitch}
            onConfirmWorkSwitch={state.handleConfirmWorkSwitch}
            onCancelWorkSwitch={state.handleCancelWorkSwitch}
            onImportJson={state.handleImportJson}
            onUpdateCustomRule={state.handleUpdateCustomRule}
          />

          <MojikumiPreviewViewport isLight={isLight} state={state} />
        </div>
      </div>
    </div>
  );
};