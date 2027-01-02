import React from 'react';
import { AkiryoCompareView } from './AkiryoCompareView';
import { BookSpreadView } from './BookSpreadView';
import { MagazineLayoutView } from './MagazineLayoutView';
import { ManuscriptView } from './ManuscriptView';
import { PoetryTanzakuView } from './PoetryTanzakuView';
import type { ThemeClasses } from '../../utils/theme';
import type { EditorialLayoutMode } from './types';
import type { useMojikumiStudioState } from './useMojikumiStudioState';

type MojikumiStudioState = ReturnType<typeof useMojikumiStudioState>;

export interface MojikumiPreviewViewportProps {
  isLight: boolean;
  themeClasses?: ThemeClasses;
  state: MojikumiStudioState;
}

export const MojikumiPreviewViewport: React.FC<MojikumiPreviewViewportProps> = ({
  isLight,
  themeClasses,
  state,
}) => {
  const missingHighlightSet =
    state.fontSource === 'custom' && state.highlightMissingGlyphs
      ? state.drawnCharsSet
      : undefined;
  const pageResetKey = `${state.selectedWorkId}:${state.layoutMode as EditorialLayoutMode}`;

  return (
    <main
      className={`${
        state.mobileTab !== 'preview' ? 'hidden md:flex' : 'flex'
      } flex-1 min-h-0 flex-col overflow-y-auto overflow-x-auto overscroll-contain touch-pan-both relative ${
        isLight ? 'bg-stone-200/50' : 'bg-black/30'
      }`}
      style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x pan-y' }}
      title="組版プレビュー（幅が足りない場合は横にスクロールできます）"
    >
      <div
        className={`px-4 sm:px-6 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums shrink-0 ${
          isLight ? 'bg-white/80 border-stone-200 text-stone-500' : 'bg-black/20 border-white/10 text-stone-300'
        }`}
      >
        <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 min-w-0">
          <span>
            作品: <strong>『{state.displayWork.title}』</strong>
          </span>
          <span>·</span>
          <span>
            著者: <strong>{state.displayWork.author}</strong>
          </span>
          {/* L12: the collected texts are excerpts of the opening
              part, not the full work. Not shown for custom text. */}
          {!state.isCustomText && (
            <>
              <span>·</span>
              <span>冒頭部分の抜粋</span>
            </>
          )}
        </div>
        <div className="flex items-center flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
          {state.fontSource === 'custom' && (
            <span className={themeClasses?.accentText || 'text-[var(--fcs-selection-color)]'}>
              制作中 {state.drawnGlyphsCount}字{state.drawnGlyphsCount === 0 ? ' (明朝補完)' : ''}
            </span>
          )}
          <span>行数: {state.currentLayout.lineCount}行</span>
          <span>·</span>
          <span>平均密度: {state.currentLayout.averageDensityPercent}%</span>
        </div>
      </div>

      <div className="flex-1 w-full p-2 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-4 md:p-6 flex flex-col items-center justify-start">
        {state.layoutMode === 'book_spread' && (
          <BookSpreadView
            layout={state.currentLayout}
            title={state.displayWork.title}
            author={state.displayWork.author}
            isLight={isLight}
            fontFamily={state.effectiveFontFamily}
            fontSizeQ={state.fontSizeQ}
            lineFeedH={state.lineFeedH}
            charsPerLine={state.charsPerLine}
            lineCount={state.lineCount}
            showGrid={state.showBodyGrid}
            isVertical={state.isVertical}
            useVert={state.isVertical && state.useVert}
            missingHighlightSet={missingHighlightSet}
            zoom={state.zoom}
            pageResetKey={pageResetKey}
          />
        )}

        {state.layoutMode === 'manuscript' && (
          <ManuscriptView
            layout={state.currentLayout}
            title={state.displayWork.title}
            author={state.displayWork.author}
            isLight={isLight}
            fontFamily={state.effectiveFontFamily}
            fontSizeQ={state.fontSizeQ}
            zoom={state.zoom}
            isVertical={state.isVertical}
            lineFeedH={state.lineFeedH}
            showGrid={state.showBodyGrid}
            useVert={state.isVertical && state.useVert}
            burasagariMode={state.currentConfig.burasagari}
            missingHighlightSet={missingHighlightSet}
            pageResetKey={pageResetKey}
          />
        )}

        {state.layoutMode === 'magazine' && (
          <MagazineLayoutView
            layout={state.currentLayout}
            title={state.displayWork.title}
            author={state.displayWork.author}
            headline={state.displayWork.headline}
            lead={state.displayWork.lead}
            isLight={isLight}
            fontFamily={state.effectiveFontFamily}
            fontSizeQ={state.fontSizeQ}
            lineFeedH={state.lineFeedH}
            lineCount={state.lineCount}
            isVertical={state.isVertical}
            showGrid={state.showBodyGrid}
            useVert={state.isVertical && state.useVert}
            missingHighlightSet={missingHighlightSet}
            zoom={state.zoom}
            pageResetKey={pageResetKey}
          />
        )}

        {state.layoutMode === 'poetry' && (
          <PoetryTanzakuView
            layout={state.currentLayout}
            title={state.displayWork.title}
            author={state.displayWork.author}
            isLight={isLight}
            fontFamily={state.effectiveFontFamily}
            fontSizeQ={state.fontSizeQ}
            lineFeedH={state.lineFeedH}
            lineCount={state.lineCount}
            zoom={state.zoom}
            isVertical={state.isVertical}
            showGrid={state.showBodyGrid}
            useVert={state.isVertical && state.useVert}
            missingHighlightSet={missingHighlightSet}
            pageResetKey={pageResetKey}
          />
        )}

        {state.layoutMode === 'compare3' && (
          <AkiryoCompareView
            betaLayout={state.betaLayout}
            tsumeLayout={state.tsumeLayout}
            akeLayout={state.akeLayout}
            charsPerLine={state.charsPerLine}
            fontSizeQ={state.fontSizeQ}
            lineFeedH={state.lineFeedH}
            lineCount={state.lineCount}
            showGrid={state.showBodyGrid}
            isVertical={state.isVertical}
            useVert={state.isVertical && state.useVert}
            missingHighlightSet={missingHighlightSet}
            isLight={isLight}
            themeClasses={themeClasses}
            fontFamily={state.effectiveFontFamily}
            zoom={state.zoom}
            pageResetKey={pageResetKey}
          />
        )}
      </div>
    </main>
  );
};
