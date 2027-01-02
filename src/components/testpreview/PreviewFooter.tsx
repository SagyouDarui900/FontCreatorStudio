import React from 'react';
import { Check, ChevronLeft, ChevronRight, Maximize2, Minimize2 } from 'lucide-react';
import { FontProject } from '../../types';
import { TestPreviewState, GLYPH_MARGIN_BALANCE_THRESHOLD } from './hooks/useTestPreviewState';
import { isEffectivePixelFontProject } from '../../utils/glyphCompletion';

interface PreviewFooterProps {
  project: FontProject;
  state: TestPreviewState;
  onClose: () => void;
}

export const PreviewFooter: React.FC<PreviewFooterProps> = ({
  project,
  state,
  onClose,
}) => {
  const {
    hoveredGlyphInfo,
    writingMode,
    fontSize,
    autoBalanceMargins,
    isFullscreen,
    setIsFullscreen,
    isLight,
    themeClasses,
  } = state;

  // Pixel projects compile with scaleFactor 1.0 and no margin balancing,
  // so the footer must not report the toggle state as effective (M1).
  const isPixelProject = isEffectivePixelFontProject(project);

  return (
    <div className="px-3 sm:px-4 py-1.5 sm:py-2 border-t flex items-center justify-between text-xs shrink-0 gap-2 bg-[var(--fcs-surface-subtle)] border-[var(--fcs-border)]">
      <div className="flex items-center space-x-2 sm:space-x-3 text-[11px] overflow-x-auto min-w-0">
        {hoveredGlyphInfo ? (
          <div className="flex items-center space-x-1.5 font-mono whitespace-nowrap">
            <span className={`font-bold ${themeClasses.accentText}`}>
              「{hoveredGlyphInfo.char}」
            </span>
            <span className="hidden sm:inline text-[var(--fcs-text-muted)]">(U+{hoveredGlyphInfo.unicode.toString(16).toUpperCase()})</span>
            <span>送り: {hoveredGlyphInfo.adv}</span>
            <span className="hidden sm:inline">左: {hoveredGlyphInfo.lsb}px</span>
            <span className="hidden sm:inline">右: {hoveredGlyphInfo.rsb}px</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10.5px] font-bold border inline-flex items-center gap-1 ${
                Math.abs(hoveredGlyphInfo.diff) <= GLYPH_MARGIN_BALANCE_THRESHOLD
                  ? themeClasses.accentBadge
                  : isLight
                  ? 'bg-amber-100 text-amber-950 border-amber-300'
                  : 'bg-amber-950 text-amber-300 border-amber-800'
              }`}
              title={
                Math.abs(hoveredGlyphInfo.diff) <= GLYPH_MARGIN_BALANCE_THRESHOLD
                  ? '左右の余白バランスが均等に整っています'
                  : hoveredGlyphInfo.diff < 0
                  ? `左余白が狭く左側に偏っています (差: ${hoveredGlyphInfo.diff}px)`
                  : `右余白が狭く右側に偏っています (差: +${hoveredGlyphInfo.diff}px)`
              }
            >
              {Math.abs(hoveredGlyphInfo.diff) <= GLYPH_MARGIN_BALANCE_THRESHOLD ? (
                <>
                  <Check className="w-3 h-3 shrink-0" />
                  <span>均等</span>
                </>
              ) : hoveredGlyphInfo.diff < 0 ? (
                <>
                  <ChevronLeft className="w-3 h-3 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>左寄 ({Math.abs(Math.round(hoveredGlyphInfo.diff / 2))}px)</span>
                </>
              ) : (
                <>
                  <ChevronRight className="w-3 h-3 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>右寄 ({Math.round(hoveredGlyphInfo.diff / 2)}px)</span>
                </>
              )}
            </span>
          </div>
        ) : (
          <div className="flex items-center space-x-2 whitespace-nowrap text-[var(--fcs-text-muted)]">
            <span className="font-medium truncate max-w-[120px] sm:max-w-none text-[var(--fcs-text)]">
              {project.metadata.familyName || 'MyFont'}
            </span>
            <span className="font-mono opacity-60">|</span>
            <span className="font-mono">
              {writingMode === 'vertical' ? '縦組' : '横組'} ({fontSize}px)
            </span>
            <span className={`hidden sm:inline text-[10px] ${themeClasses.accentText}`}>
              {isPixelProject
                ? 'ピクセルでは固定 (100%・位置優先)'
                : autoBalanceMargins
                  ? '左右センタリング'
                  : '位置優先'}
            </span>
          </div>
        )}
      </div>

      <div className="flex items-center space-x-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setIsFullscreen(!isFullscreen)}
          className={`h-7 px-2 sm:px-2.5 rounded-md text-xs font-semibold border transition-colors flex items-center justify-center gap-1 cursor-pointer ${
            isFullscreen
              ? `${themeClasses.accentBadge} hover:opacity-90`
              : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-[var(--fcs-text)] hover:bg-[var(--fcs-surface-hover)]'
          }`}
          title={isFullscreen ? '通常表示に戻す (F / Esc)' : '全画面表示モード (ショートカット: F)'}
        >
          {isFullscreen ? (
            <>
              <Minimize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">通常表示</span>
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
          onClick={onClose}
          className={`h-7 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${themeClasses.accentBtn}`}
        >
          閉じる
        </button>
      </div>
    </div>
  );
};
