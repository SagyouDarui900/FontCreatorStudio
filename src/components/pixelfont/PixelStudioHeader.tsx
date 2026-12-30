import React from 'react';
import {
  X,
  Pencil,
  BookOpen,
  Grid,
  Gamepad2,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Download,
  Undo2,
  Redo2,
  ImageIcon,
} from 'lucide-react';
import type { ThemeClasses } from '../../utils/theme';

export type PixelMobileTab = 'canvas' | 'glyphs' | 'presets' | 'export';

export interface PixelDesktopHeaderProps {
  themeClasses: ThemeClasses;
  isLight: boolean;
  currentGlyphChar: string;
  currentUnicode: number;
  gridWidth: number;
  gridHeight: number;
  activePixelCount: number;
  totalDrawnPixelGlyphs: number;
  showGlyphDrawer: boolean;
  onToggleGlyphDrawer: () => void;
  showTracePanel: boolean;
  onToggleTracePanel: () => void;
  onExportOtf: () => void;
  onPrevGlyph: () => void;
  onNextGlyph: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onClose: () => void;
}

export const PixelDesktopHeader: React.FC<PixelDesktopHeaderProps> = ({
  themeClasses,
  isLight,
  currentGlyphChar,
  currentUnicode,
  gridWidth,
  gridHeight,
  activePixelCount,
  totalDrawnPixelGlyphs,
  showGlyphDrawer,
  onToggleGlyphDrawer,
  showTracePanel,
  onToggleTracePanel,
  onExportOtf,
  onPrevGlyph,
  onNextGlyph,
  isFullscreen,
  onToggleFullscreen,
  onClose,
}) => (
  <div
    className={`hidden md:flex items-center justify-between px-3.5 sm:px-5 py-2.5 border-b shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}
  >
    <div className="flex items-center space-x-3">
      <div>
        <div className="flex items-center space-x-2">
          <h2 className="font-bold text-sm sm:text-base leading-none tracking-tight">
            ピクセルフォント
          </h2>
          <span className="text-[10px] font-mono px-1.5 py-0.5 bg-emerald-700/20 text-emerald-600 dark:text-emerald-400 font-extrabold border border-emerald-500/30">
            PIXEL FONT WORKSHOP
          </span>
        </div>
        <div className="flex items-center space-x-2 mt-0.5 text-xs">
          <span className="font-black text-emerald-600 dark:text-emerald-400 text-sm">
            「{currentGlyphChar}」
          </span>
          <span className="font-mono text-[11px] opacity-70">
            U+{(currentUnicode || 0).toString(16).toUpperCase().padStart(4, '0')}
          </span>
          <span className="text-stone-300 dark:text-stone-700">|</span>
          <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">
            {gridWidth}×{gridHeight}
          </span>
          <span className="font-mono text-[10.5px] opacity-75">
            ({activePixelCount} 点灯)
          </span>
          <span className="text-stone-300 dark:text-stone-700">|</span>
          <span className="text-[10.5px] font-bold text-stone-500 dark:text-stone-400">
            総作図: {totalDrawnPixelGlyphs} 文字
          </span>
        </div>
      </div>
    </div>

    <div className="flex items-center space-x-1.5 sm:space-x-2">
      <button
        onClick={onExportOtf}
        className={`px-2.5 py-1 text-xs font-black flex items-center space-x-1.5 border transition-colors cursor-pointer ${themeClasses.accentBtn} ${themeClasses.accentBorder}`}
        title="作成したピクセルフォントを直接OTF形式でダウンロード (.otf)"
      >
        <Download className="w-3.5 h-3.5" />
        <span>OTF出力</span>
      </button>

      <button
        onClick={onToggleGlyphDrawer}
        className={`px-2.5 py-1 text-xs font-bold border flex items-center space-x-1 transition-colors cursor-pointer ${
          showGlyphDrawer
            ? themeClasses.activeTool
            : isLight
            ? 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
            : 'bg-[var(--fcs-surface-card)] border-stone-700 text-stone-300 hover:bg-[var(--fcs-surface-hover)]'
        }`}
        title="文字一覧サイドバーの開閉"
      >
        <BookOpen className="w-3.5 h-3.5" />
        <span>文字一覧</span>
      </button>

      <button
        onClick={onToggleTracePanel}
        className={`px-2.5 py-1 text-xs font-bold border flex items-center space-x-1 transition-colors cursor-pointer ${
          showTracePanel
            ? themeClasses.activeTool
            : isLight
            ? 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
            : 'bg-[var(--fcs-surface-card)] border-stone-700 text-stone-300 hover:bg-[var(--fcs-surface-hover)]'
        }`}
        title="下絵・参照文字の表示設定"
      >
        <ImageIcon className="w-3.5 h-3.5" />
        <span>下絵</span>
      </button>

      <div className="flex items-center border border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-[var(--fcs-surface-card)]">
        <button
          onClick={onPrevGlyph}
          className="p-1 hover:bg-emerald-100 dark:hover:bg-emerald-950 transition-colors cursor-pointer"
          title="前の文字"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="px-2 font-mono font-bold text-xs">{currentGlyphChar}</span>
        <button
          onClick={onNextGlyph}
          className="p-1 hover:bg-emerald-100 dark:hover:bg-emerald-950 transition-colors cursor-pointer"
          title="次の文字"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <button
        onClick={onToggleFullscreen}
        className={`p-1.5 border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
        title={isFullscreen ? 'ウィンドウサイズに戻す' : 'フルスクリーン表示'}
      >
        {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
      </button>

      <button
        onClick={onClose}
        className={`p-1.5 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
        title="スタジオを閉じる (Esc)"
      >
        <X className="w-5 h-5" />
      </button>
    </div>
  </div>
);

export interface PixelMobileHeaderProps {
  themeClasses: ThemeClasses;
  currentGlyphChar: string;
  currentUnicode: number;
  isCurrentGlyphLocked: boolean;
  historyIdx: number;
  historyLength: number;
  onUndo: () => void;
  onRedo: () => void;
  onPrevGlyph: () => void;
  onNextGlyph: () => void;
  onOpenGlyphsTab: () => void;
  onClose: () => void;
}

export const PixelMobileHeader: React.FC<PixelMobileHeaderProps> = ({
  themeClasses,
  currentGlyphChar,
  currentUnicode,
  isCurrentGlyphLocked,
  historyIdx,
  historyLength,
  onUndo,
  onRedo,
  onPrevGlyph,
  onNextGlyph,
  onOpenGlyphsTab,
  onClose,
}) => (
  <div
    className={`flex md:hidden items-center justify-between px-2.5 py-1.5 pt-[calc(0.375rem+env(safe-area-inset-top,0px))] border-b shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}
  >
    <div className="flex items-center space-x-2 min-w-0">
      <div className="flex items-center border border-stone-300 dark:border-stone-700 bg-white dark:bg-[var(--fcs-surface-card)]">
        <button
          onClick={onPrevGlyph}
          className="p-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center hover:bg-emerald-100 dark:hover:bg-emerald-950 transition-colors cursor-pointer"
          title="前の文字"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          onClick={onOpenGlyphsTab}
          className="px-2 min-h-[32px] flex items-center gap-1 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 cursor-pointer"
          title="文字一覧を開く"
        >
          <span className="font-mono font-black text-sm text-emerald-600 dark:text-emerald-400">
            {currentGlyphChar}
          </span>
          <span className="text-[9px] font-mono opacity-60">
            U+{(currentUnicode || 0).toString(16).toUpperCase()}
          </span>
        </button>
        <button
          onClick={onNextGlyph}
          className="p-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center hover:bg-emerald-100 dark:hover:bg-emerald-950 transition-colors cursor-pointer"
          title="次の文字"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>

    <div className="flex items-center space-x-1 shrink-0">
      <button
        onClick={onUndo}
        disabled={isCurrentGlyphLocked || historyIdx <= 0}
        className="p-1.5 min-w-[36px] min-h-[36px] flex items-center justify-center border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 disabled:opacity-30 transition-colors cursor-pointer"
        title="元に戻す"
      >
        <Undo2 className="w-4 h-4" />
      </button>
      <button
        onClick={onRedo}
        disabled={isCurrentGlyphLocked || historyIdx >= historyLength - 1}
        className="p-1.5 min-w-[36px] min-h-[36px] flex items-center justify-center border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 disabled:opacity-30 transition-colors cursor-pointer"
        title="やり直し"
      >
        <Redo2 className="w-4 h-4" />
      </button>
      <button
        onClick={onClose}
        className="p-1.5 min-w-[40px] min-h-[40px] flex items-center justify-center text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 transition-colors cursor-pointer"
        title="閉じる"
      >
        <X className="w-5 h-5" />
      </button>
    </div>
  </div>
);

export interface PixelMobileBottomNavProps {
  themeClasses: ThemeClasses;
  mobileTab: PixelMobileTab;
  onSelectTab: (tab: PixelMobileTab) => void;
  totalDrawnPixelGlyphs: number;
}

export const PixelMobileBottomNav: React.FC<PixelMobileBottomNavProps> = ({
  themeClasses,
  mobileTab,
  onSelectTab,
  totalDrawnPixelGlyphs,
}) => (
  <div
    className={`flex md:hidden items-center justify-around h-14 shrink-0 border-t z-30 ${themeClasses.headerBg} ${themeClasses.border}`}
    style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 2px)' }}
  >
    {[
      { id: 'canvas' as const, label: '描画', icon: Pencil },
      { id: 'glyphs' as const, label: '文字一覧', icon: BookOpen, badge: `${totalDrawnPixelGlyphs}` },
      { id: 'presets' as const, label: '規格・下絵', icon: Grid },
      { id: 'export' as const, label: '出力・テスト', icon: Gamepad2 },
    ].map((tab) => {
      const Icon = tab.icon;
      const isActive = mobileTab === tab.id;
      return (
        <button
          key={tab.id}
          type="button"
          onClick={() => onSelectTab(tab.id)}
          className={`flex-1 min-h-[44px] flex flex-col items-center justify-center py-1 transition-colors relative cursor-pointer ${
            isActive
              ? `${themeClasses.accentText} font-extrabold`
              : `${themeClasses.textMuted} hover:opacity-90`
          }`}
        >
          <div className="relative">
            <Icon className="w-4 h-4" />
            {tab.badge && parseInt(tab.badge, 10) > 0 && (
              <span className={`absolute -top-1.5 -right-3 text-[8.5px] font-mono px-1 rounded-full font-bold leading-tight ${themeClasses.accentBtn}`}>
                {tab.badge}
              </span>
            )}
          </div>
          <span className="text-[10px] mt-0.5 tracking-tight">{tab.label}</span>
          {isActive && <div className="w-6 h-0.5 bg-emerald-600 dark:bg-emerald-400 rounded-full mt-0.5" />}
        </button>
      );
    })}
  </div>
);
