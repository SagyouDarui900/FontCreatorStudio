import React from 'react';
import { Sliders, Edit3, Eye } from 'lucide-react';
import { TestPreviewModalProps } from './types';
import { useTestPreviewState, type TestPreviewPersistedState } from './hooks/useTestPreviewState';
import { PreviewToolbar } from './PreviewToolbar';
import { TextControlsPanel } from './TextControlsPanel';
import { TopControlsBar } from './TopControlsBar';
import { PreviewCanvas } from './PreviewCanvas';
import { CharAdjustPanel } from './CharAdjustPanel';
import { PreviewFooter } from './PreviewFooter';

export interface TestPreviewModalWithPersistedProps extends TestPreviewModalProps {
  // Lifted editing state held by AppModalsHost so it survives switching to
  // the Mojikumi Studio modal and back. Omitted for standalone use.
  persistedState?: TestPreviewPersistedState;
  onPersistedStateChange?: React.Dispatch<React.SetStateAction<TestPreviewPersistedState>>;
}

export const TestPreviewModal: React.FC<TestPreviewModalWithPersistedProps> = (props) => {
  const { isOpen, onClose, project, setProject, onSelectGlyphForEdit, onOpenMojikumiStudio } = props;
  const state = useTestPreviewState(props);
  const { themeClasses } = state;

  if (!isOpen) return null;

  const {
    isFullscreen,
    layoutMode,
    isSidebarOpen,
    isMobileScreen,
    leftSidebarWidth,
    setLeftSidebarWidth,
    handleLeftResizePointerDown,
    handleLeftResizePointerMove,
    handleLeftResizePointerUp,
    isSideAdjusterOpen,
    isDocked,
    setRightAdjusterWidth,
    handleRightResizePointerDown,
    handleRightResizePointerMove,
    handleRightResizePointerUp,
    mainContainerRef,
    mobileTab,
    setMobileTab,
    setIsSideAdjusterOpen,
    selectedCharInfo,
  } = state;

  const waterfallSizes = [16, 20, 24, 32, 44, 60, 80];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="組版テスト・試し打ちシミュレーター"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className={`fixed inset-0 z-[60] select-none anim-fade ${
        isFullscreen
          ? 'flex flex-col w-screen h-[100dvh] p-0 bg-black/85 overflow-hidden'
          : 'flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-black/75'
      }`}
    >
      <div
        className={`w-full flex flex-col overflow-hidden ${
          isFullscreen
            ? `w-screen h-[100dvh] rounded-none border-none ${themeClasses.modalBg} ${themeClasses.textPrimary}`
            : `w-full sm:max-w-7xl border-0 sm:border rounded-none sm:rounded-2xl shadow-none sm:shadow-2xl h-[100dvh] sm:h-[92dvh] sm:max-h-[92dvh] ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`
        }`}
      >
        {/* Header Bar and Guidance Banner */}
        <PreviewToolbar
          project={project}
          state={state}
          onClose={onClose}
          setProject={setProject}
          onShowToast={props.onShowToast}
          onOpenMojikumiStudio={onOpenMojikumiStudio}
        />

        {/* Unified Mobile Tab Switcher (Preview / Settings / Char Adjust) */}
        <div
          role="tablist"
          aria-label="モバイル表示切替"
          className={`flex md:hidden border-b shrink-0 overflow-x-auto no-scrollbar touch-scroll-x ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'preview'}
            onClick={() => setMobileTab('preview')}
            className={`shrink-0 min-h-[44px] py-2 px-3 text-xs font-bold flex items-center justify-center space-x-1 border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
              mobileTab === 'preview'
                ? `${themeClasses.accentBorder} ${themeClasses.accentText} ${themeClasses.cardBg}`
                : `border-transparent ${themeClasses.textMuted}`
            }`}
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span>プレビュー</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'settings'}
            onClick={() => setMobileTab('settings')}
            className={`shrink-0 min-h-[44px] py-2 px-3 text-xs font-bold flex items-center justify-center space-x-1 border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
              mobileTab === 'settings'
                ? `${themeClasses.accentBorder} ${themeClasses.accentText} ${themeClasses.cardBg}`
                : `border-transparent ${themeClasses.textMuted}`
            }`}
          >
            <Sliders className="w-3.5 h-3.5 shrink-0" />
            <span>{layoutMode === 'split' ? '文章・設定' : '組版設定'}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'adjust'}
            onClick={() => {
              setIsSideAdjusterOpen(true);
              setMobileTab('adjust');
            }}
            className={`shrink-0 min-h-[44px] py-2 px-3 text-xs font-bold flex items-center justify-center space-x-1 border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
              mobileTab === 'adjust'
                ? `${themeClasses.accentBorder} ${themeClasses.accentText} ${themeClasses.cardBg}`
                : `border-transparent ${themeClasses.textMuted}`
            }`}
          >
            <Edit3 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate max-w-[120px]">
              {selectedCharInfo ? `「${selectedCharInfo.char}」調整` : '文字調整'}
            </span>
            {selectedCharInfo && (
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: 'var(--fcs-selection-color)' }}
              />
            )}
          </button>
        </div>

        {/* MAIN BODY AREA: Switch between Split (Side-by-Side) and Top (Stacked) */}
        {layoutMode === 'split' ? (
          /* ==================== SPLIT MODE (SIDEBAR + FULL-HEIGHT PREVIEW) ==================== */
          <div ref={mainContainerRef} className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden relative">
            {/* Left Control Sidebar / Bottom Controls on mobile (hidden in mobile preview-only tab) */}
            {((isSidebarOpen && !isMobileScreen) || (isMobileScreen && mobileTab !== 'preview')) && (
              <div
                style={{ width: isMobileScreen ? '100%' : `${leftSidebarWidth}px` }}
                className={`order-2 md:order-1 w-full md:w-auto flex-1 md:flex-initial md:h-full min-h-0 flex flex-col shrink-0 overflow-hidden border-t md:border-t-0 md:border-r max-w-full ${themeClasses.sidebarBg} ${themeClasses.border}`}
              >
                {/* Adjuster content when active on mobile */}
                {isMobileScreen && mobileTab === 'adjust' ? (
                  <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    <CharAdjustPanel project={project} state={state} onSelectGlyphForEdit={onSelectGlyphForEdit} />
                  </div>
                ) : (
                  <TextControlsPanel state={state} />
                )}
              </div>
            )}

            {/* Drag Resizer Left */}
            {isSidebarOpen && !isMobileScreen && (
              <div
                onPointerDown={handleLeftResizePointerDown}
                onPointerMove={handleLeftResizePointerMove}
                onPointerUp={handleLeftResizePointerUp}
                onDoubleClick={() => setLeftSidebarWidth(280)}
                className="hidden md:flex w-1.5 hover:w-2 bg-transparent hover:bg-[color-mix(in_srgb,var(--fcs-selection-color)_40%,transparent)] active:bg-[var(--fcs-selection-color)] cursor-col-resize shrink-0 transition-[width,background-color] z-30 group items-center justify-center select-none"
                title="ドラッグで左設定パネルの幅を調整 (ダブルクリックで初期幅280pxにリセット)"
              >
                <div className="w-0.5 h-8 bg-[var(--fcs-border-strong)] group-hover:bg-[var(--fcs-selection-color)] rounded-full" />
              </div>
            )}

            {/* Proofing Canvas Area */}
            <PreviewCanvas
              project={project}
              state={state}
              waterfallSizes={waterfallSizes}
              patternIdPrefix="split"
              isTopMode={false}
            />

            {/* Drag Resizer Right */}
            {isSideAdjusterOpen && isDocked && (
              <div
                onPointerDown={handleRightResizePointerDown}
                onPointerMove={handleRightResizePointerMove}
                onPointerUp={handleRightResizePointerUp}
                onDoubleClick={() => setRightAdjusterWidth(300)}
                className="hidden md:flex w-1.5 hover:w-2 bg-transparent hover:bg-[color-mix(in_srgb,var(--fcs-selection-color)_40%,transparent)] active:bg-[var(--fcs-selection-color)] cursor-col-resize shrink-0 transition-[width,background-color] z-30 group items-center justify-center select-none"
                title="ドラッグで右微調整パネルの幅を調整 (ダブルクリックで初期幅300pxにリセット)"
              >
                <div className="w-0.5 h-8 bg-[var(--fcs-border-strong)] group-hover:bg-[var(--fcs-selection-color)] rounded-full" />
              </div>
            )}

            {/* Right Side Docked Glyph Adjuster Panel (desktop only).
                On mobile the adjuster is shown in the left sidebar when
                mobileTab === 'adjust'; rendering it here too drew the same
                panel twice (M2). Top mode already guards this the same way. */}
            {isSideAdjusterOpen && !isMobileScreen && (
              <CharAdjustPanel project={project} state={state} onSelectGlyphForEdit={onSelectGlyphForEdit} />
            )}
          </div>
        ) : (
          /* ==================== TOP STACKED MODE (WITH COLLAPSIBLE CONTROLS) ==================== */
          <>
            {isMobileScreen && mobileTab === 'adjust' ? (
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <CharAdjustPanel project={project} state={state} onSelectGlyphForEdit={onSelectGlyphForEdit} />
              </div>
            ) : (
              <>
                {!(isMobileScreen && mobileTab === 'preview') && <TopControlsBar state={state} />}

                {/* Main Proofing Stage and Docked Side Panel Container */}
                <div ref={mainContainerRef} className="flex-1 min-h-0 flex flex-row overflow-hidden relative">
                  <PreviewCanvas
                    project={project}
                    state={state}
                    waterfallSizes={waterfallSizes}
                    patternIdPrefix="top"
                    isTopMode={true}
                  />

                  {/* Drag Resizer Right */}
                  {isSideAdjusterOpen && isDocked && (
                    <div
                      onPointerDown={handleRightResizePointerDown}
                      onPointerMove={handleRightResizePointerMove}
                      onPointerUp={handleRightResizePointerUp}
                      onDoubleClick={() => setRightAdjusterWidth(300)}
                      className="hidden md:flex w-1.5 hover:w-2 bg-transparent hover:bg-[color-mix(in_srgb,var(--fcs-selection-color)_40%,transparent)] active:bg-[var(--fcs-selection-color)] cursor-col-resize shrink-0 transition-[width,background-color] z-30 group items-center justify-center select-none"
                      title="ドラッグで右微調整パネルの幅を調整 (ダブルクリックで初期幅300pxにリセット)"
                    >
                      <div className="w-0.5 h-8 bg-[var(--fcs-border-strong)] group-hover:bg-[var(--fcs-selection-color)] rounded-full" />
                    </div>
                  )}

                  {/* Right Side Docked Glyph Adjuster Panel (Desktop only) */}
                  {isSideAdjusterOpen && !isMobileScreen && (
                    <CharAdjustPanel project={project} state={state} onSelectGlyphForEdit={onSelectGlyphForEdit} />
                  )}
                </div>
              </>
            )}
          </>
        )}

        {/* Footer info bar & Hover Glyph Inspector */}
        <PreviewFooter project={project} state={state} onClose={onClose} />
      </div>
    </div>
  );
};

export default TestPreviewModal;
