import React from 'react';
import {
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ThemeClasses } from '../../utils/theme';

export interface MojikumiStudioToolbarProps {
  themeClasses: ThemeClasses;
  isMobileToolbarOpen: boolean;
  onToggleMobileToolbar: () => void;
  isVertical: boolean;
  onToggleVertical: () => void;
  useVert: boolean;
  onToggleUseVert: () => void;
  fontSource: 'custom' | 'mincho' | 'gothic';
  onChangeFontSource: (source: 'custom' | 'mincho' | 'gothic') => void;
  drawnGlyphsCount: number;
  showBodyGrid: boolean;
  onToggleBodyGrid: () => void;
  highlightMissingGlyphs?: boolean;
  onToggleHighlightMissingGlyphs: () => void;
  zoom: number;
  onZoomOut: () => void;
  onZoomIn: () => void;
  mobileTab: 'preview' | 'texts' | 'settings';
  onSelectMobileTab: (tab: 'preview' | 'texts' | 'settings') => void;
}

export const MojikumiStudioToolbar: React.FC<MojikumiStudioToolbarProps> = ({
  themeClasses,
  isMobileToolbarOpen,
  onToggleMobileToolbar,
  isVertical,
  onToggleVertical,
  useVert,
  onToggleUseVert,
  fontSource,
  onChangeFontSource,
  drawnGlyphsCount,
  showBodyGrid,
  onToggleBodyGrid,
  highlightMissingGlyphs,
  onToggleHighlightMissingGlyphs,
  zoom,
  onZoomOut,
  onZoomIn,
  mobileTab,
  onSelectMobileTab,
}) => (
  <>
    {/* HEADER BAR 2: Editorial Mode Switcher & Format Controls */}
    <div
      className={`px-3 sm:px-5 py-1.5 border-b flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-2 shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
    >
      <button
        type="button"
        onClick={onToggleMobileToolbar}
        aria-expanded={isMobileToolbarOpen}
        className={`md:hidden w-full flex items-center justify-between py-1 text-xs font-bold cursor-pointer ${themeClasses.textPrimary}`}
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            表示・ズーム設定（{isVertical ? '縦組み' : '横組み'} ·{' '}
            {fontSource === 'custom' ? '制作中' : fontSource === 'mincho' ? '明朝' : 'ゴシック'} ·{' '}
            {Math.round(zoom * 100)}%）
          </span>
        </span>
        <span className={`flex items-center gap-0.5 text-[11px] shrink-0 ${themeClasses.textMuted}`}>
          <span>{isMobileToolbarOpen ? '閉じる' : '開く'}</span>
          {isMobileToolbarOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      <div
        className={`${
          isMobileToolbarOpen ? 'flex' : 'hidden md:flex'
        } items-center flex-wrap gap-1.5 shrink-0`}
      >
        <button
          type="button"
          onClick={onToggleVertical}
          className={`px-2.5 py-1 rounded-lg border text-xs font-bold transition-colors duration-150 flex items-center space-x-1 cursor-pointer whitespace-nowrap ${
            isVertical
              ? themeClasses.accentBadge
              : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
          }`}
        >
          <ArrowUpDown className="w-3.5 h-3.5" />
          <span>{isVertical ? '縦組み' : '横組み'}</span>
        </button>

        <button
          type="button"
          disabled={!isVertical}
          aria-pressed={isVertical && useVert}
          onClick={onToggleUseVert}
          title="OpenTypeの vert/vrt2 置換字形を有効化してプレビュー（OFF時はCSS回転表示）"
          className={`px-2 py-1 rounded-lg border text-xs font-bold transition-colors duration-150 disabled:opacity-45 cursor-pointer whitespace-nowrap ${
            isVertical && useVert
              ? themeClasses.accentBadge
              : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
          }`}
        >
          <span>vert適用 {isVertical && useVert ? 'ON' : 'OFF'}</span>
        </button>

        <div
          className={`flex items-center p-0.5 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
        >
          <button
            type="button"
            onClick={() => onChangeFontSource('custom')}
            className={`px-2 py-0.5 rounded-md transition-colors duration-150 font-bold cursor-pointer whitespace-nowrap ${
              fontSource === 'custom'
                ? themeClasses.activeTool
                : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
            title={
              drawnGlyphsCount === 0
                ? '現在制作中のフォント（未描画の文字は明朝体で自動補完）'
                : `現在制作中のフォント（描画済み: ${drawnGlyphsCount} 字）`
            }
          >
            制作中
          </button>
          <button
            type="button"
            onClick={() => onChangeFontSource('mincho')}
            className={`px-2 py-0.5 rounded-md transition-colors duration-150 cursor-pointer whitespace-nowrap ${
              fontSource === 'mincho'
                ? themeClasses.activeTool
                : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            明朝
          </button>
          <button
            type="button"
            onClick={() => onChangeFontSource('gothic')}
            className={`px-2 py-0.5 rounded-md transition-colors duration-150 cursor-pointer whitespace-nowrap ${
              fontSource === 'gothic'
                ? themeClasses.activeTool
                : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            ゴシック
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleBodyGrid}
          className={`flex items-center space-x-1 px-2 py-1 rounded-lg border text-xs transition-colors duration-150 cursor-pointer whitespace-nowrap ${
            showBodyGrid
              ? `${themeClasses.accentBadge} font-bold`
              : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
          }`}
          title="文字の仮想ボディマス目を表示"
        >
          <span>マス目</span>
        </button>

        <button
          type="button"
          disabled={fontSource !== 'custom'}
          aria-pressed={fontSource === 'custom' && highlightMissingGlyphs}
          onClick={onToggleHighlightMissingGlyphs}
          className={`flex items-center space-x-1 px-2 py-1 rounded-lg border text-xs transition-colors duration-150 disabled:opacity-45 cursor-pointer whitespace-nowrap ${
            fontSource === 'custom' && highlightMissingGlyphs
              ? `${themeClasses.accentBadge} font-bold`
              : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
          }`}
          title={
            fontSource === 'custom'
              ? '制作中フォントで未作字（システムフォント代替）の文字を青色で識別表示'
              : '「制作中」フォント選択時のみ有効'
          }
        >
          <span>未作字表示</span>
        </button>

        {/* L17: zoom must stay usable at mobile widths too. */}
        <div className="flex items-center space-x-1 text-xs">
          <button
            type="button"
            onClick={onZoomOut}
            className={`p-1 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border transition-colors duration-150 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            title="縮小"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className={`font-mono tabular-nums text-[11px] w-9 text-center ${themeClasses.textMuted}`}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={onZoomIn}
            className={`p-1 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border transition-colors duration-150 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            title="拡大"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>

    {/* MOBILE SEGMENTED NAVIGATION */}
    <div
      className={`flex md:hidden items-center justify-around border-b py-1.5 px-2 text-xs font-bold shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
    >
      <button
        type="button"
        onClick={() => onSelectMobileTab('preview')}
        className={`px-3 py-1.5 min-h-[44px] rounded-lg transition-colors cursor-pointer ${
          mobileTab === 'preview'
            ? themeClasses.activeTool
            : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
        }`}
      >
        プレビュー
      </button>
      <button
        type="button"
        onClick={() => onSelectMobileTab('texts')}
        className={`px-3 py-1.5 min-h-[44px] rounded-lg transition-colors cursor-pointer ${
          mobileTab === 'texts'
            ? themeClasses.activeTool
            : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
        }`}
      >
        青空文庫選択
      </button>
      <button
        type="button"
        onClick={() => onSelectMobileTab('settings')}
        className={`px-3 py-1.5 min-h-[44px] rounded-lg transition-colors cursor-pointer ${
          mobileTab === 'settings'
            ? themeClasses.activeTool
            : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
        }`}
      >
        設定 (Q・アキ・禁則)
      </button>
    </div>
  </>
);
