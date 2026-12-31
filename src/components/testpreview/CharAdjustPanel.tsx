import React from 'react';
import { Lock } from 'lucide-react';
import { FontProject } from '../../types';
import { TestPreviewState } from './hooks/useTestPreviewState';
import {
  CharAdjustHeader,
  CharAdjustMissingGlyph,
  CharAdjustNoSelection,
} from './charAdjust/CharAdjustHeaderAndEmpty';
import { CharAdjustVectorPreview } from './charAdjust/CharAdjustVectorPreview';
import {
  CharAdjustFooter,
  CharAdjustPositionAndScale,
} from './charAdjust/CharAdjustTransformControls';

interface CharAdjustPanelProps {
  project: FontProject;
  state: TestPreviewState;
  onSelectGlyphForEdit?: (unicode: number) => void;
}

export const CharAdjustPanel: React.FC<CharAdjustPanelProps> = ({
  project,
  state,
  onSelectGlyphForEdit,
}) => {
  const {
    selectedCharInfo,
    activeGlyph,
    activeGlyphContours,
    isPixelOnlyActiveGlyph,
    livePreviewContours,
    adjustDx,
    adjustDy,
    adjustScaleX,
    adjustScaleY,
    isLight,
    isDocked,
    floatingPos,
    isDragging,
    handleRightResizePointerDown,
    handleRightResizePointerMove,
    handleRightResizePointerUp,
    rightAdjusterWidth,
    setRightAdjusterWidth,
    isMobileScreen,
    mobileTab,
    showLivePreviewBox,
    setShowLivePreviewBox,
    isSelectedGlyphDeleted,
    handleJumpToMainEditor,
  } = state;

  const panelContent = (
    <>
      {/* Header with Glyph Selector Dropdown, Title & Dock Toggle */}
      <CharAdjustHeader project={project} state={state} />

      {!selectedCharInfo ? (
        <CharAdjustNoSelection />
      ) : !activeGlyph || activeGlyphContours.length === 0 ? (
        <CharAdjustMissingGlyph
          charLabel={selectedCharInfo.char}
          isLight={isLight}
          isSelectedGlyphDeleted={isSelectedGlyphDeleted}
          hasEditCallback={Boolean(onSelectGlyphForEdit)}
          onJumpToMainEditor={handleJumpToMainEditor}
        />
      ) : (
        <>
          {/* Adjuster Controls Container (Unified Scrollable) */}
          <div className="space-y-3 text-xs flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1 custom-scrollbar my-1">
            {activeGlyph.locked && (
              <div className="px-2.5 py-2 rounded-lg border border-amber-400/60 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-[11px] font-semibold flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>このグリフはロックされているため輪郭への永続保存はできません</span>
              </div>
            )}
            {isPixelOnlyActiveGlyph && (
              <div className="px-2.5 py-2 rounded-lg border border-emerald-400/50 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200 text-[11px] leading-relaxed">
                ドット絵グリフとして生成済みです。形状変更はドットスタジオまたはメイン編集で行えます。
              </div>
            )}
            {/* Live Vector SVG Preview Canvas Box (Toggleable & Compact) */}
            <CharAdjustVectorPreview
              unitsPerEm={project.metadata.unitsPerEm}
              ascender={project.metadata.ascender}
              isLight={isLight}
              showLivePreviewBox={showLivePreviewBox}
              onToggleShowLivePreviewBox={() => setShowLivePreviewBox(!showLivePreviewBox)}
              livePreviewContours={livePreviewContours}
              adjustDx={adjustDx}
              adjustDy={adjustDy}
              adjustScaleX={adjustScaleX}
              adjustScaleY={adjustScaleY}
            />

            <CharAdjustPositionAndScale
              state={state}
              hasEditCallback={Boolean(onSelectGlyphForEdit)}
            />
          </div>

          {/* Bottom Actions: Save & Reset */}
          <CharAdjustFooter state={state} charLabel={selectedCharInfo.char} />
        </>
      )}
    </>
  );

  if (isMobileScreen) {
    return (
      <div
        className={`w-full h-full flex flex-col overflow-y-auto p-3.5 pb-20 transition-colors custom-scrollbar ${
          isLight
            ? 'bg-[var(--fcs-surface-subtle)] text-stone-800'
            : 'bg-[var(--fcs-surface-inset)] text-emerald-100'
        } ${mobileTab !== 'adjust' ? 'hidden md:flex' : 'flex'}`}
      >
        {panelContent}
      </div>
    );
  }

  if (isDocked) {
    return (
      <aside
        style={{ width: `${rightAdjusterWidth}px` }}
        className={`border-l shrink-0 flex flex-col h-full overflow-y-auto p-3 sm:p-3.5 transition-colors z-20 shadow-xl custom-scrollbar max-w-full ${
          isLight
            ? 'bg-white/95 border-stone-200 text-stone-800'
            : 'bg-[var(--fcs-surface-inset)]/95 border-[var(--fcs-border)] text-emerald-100'
        }`}
      >
        {panelContent}
      </aside>
    );
  }

  return (
    <div
      style={{ left: `${floatingPos.x}px`, top: `${floatingPos.y}px`, width: `${rightAdjusterWidth}px` }}
      className={`absolute z-40 max-h-[calc(100%-2rem)] rounded-2xl border shadow-2xl flex flex-col p-3 sm:p-3.5 transition-shadow ${
        isDragging ? ' ring-2 ring-emerald-500 cursor-grabbing' : ''
      } ${
        isLight
          ? 'bg-white border-stone-200 text-stone-800 '
          : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] text-emerald-100 '
      }`}
    >
      {panelContent}
      {/* Width resize handle for the floating panel (L9). Docked panels
          already have one in TestPreviewModal; floating panels had none. */}
      <div
        onPointerDown={handleRightResizePointerDown}
        onPointerMove={handleRightResizePointerMove}
        onPointerUp={handleRightResizePointerUp}
        onDoubleClick={() => setRightAdjusterWidth(300)}
        className="absolute top-0 bottom-0 right-0 w-1.5 hover:w-2 bg-transparent hover:bg-emerald-500/40 active:bg-emerald-500 cursor-col-resize shrink-0 transition-[width,background-color] z-30 group flex items-center justify-center select-none rounded-r-2xl"
        title="ドラッグで小窓の幅を調整 (ダブルクリックで初期幅300pxにリセット)"
      >
        <div className="w-0.5 h-8 bg-stone-300 dark:bg-stone-700 group-hover:bg-emerald-400 rounded-full" />
      </div>
    </div>
  );
};
