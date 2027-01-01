import React from 'react';
import { ChevronLeft, ChevronRight, Pin, PinOff, X } from 'lucide-react';
import type { ThemeClasses } from '../../utils/theme';
import { STORAGE_KEYS, setStorageItem } from '../../utils/storageKeys';

export interface GlyphGridPanelHeaderProps {
  panelTab: 'create' | 'list';
  setPanelTab: (tab: 'create' | 'list') => void;
  effectiveIsOverlay: boolean;
  sidebarWidth: number;
  setSidebarWidth: (width: number) => void;
  isPinned: boolean;
  onTogglePin?: () => void;
  dockSide: 'left' | 'right';
  onClose: () => void;
  themeClasses: ThemeClasses;
}

export const GlyphGridPanelHeader: React.FC<GlyphGridPanelHeaderProps> = ({
  panelTab,
  setPanelTab,
  effectiveIsOverlay,
  sidebarWidth,
  setSidebarWidth,
  isPinned,
  onTogglePin,
  dockSide,
  onClose,
  themeClasses,
}) => (
  <div
    className={`flex items-center gap-1 px-2 py-1.5 shrink-0 border-b min-w-0 ${themeClasses.headerBg} ${themeClasses.border}`}
    role="tablist"
    aria-label="文字パネルの表示切り替え"
  >
    <button
      type="button"
      role="tab"
      aria-selected={panelTab === 'create'}
      onClick={() => setPanelTab('create')}
      className={`flex-1 min-w-0 px-1.5 py-1 rounded text-[11px] font-bold cursor-pointer border transition-colors whitespace-nowrap truncate ${
        panelTab === 'create'
          ? themeClasses.activeTool
          : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
      }`}
    >
      作字グリッド
    </button>
    <button
      type="button"
      role="tab"
      aria-selected={panelTab === 'list'}
      onClick={() => setPanelTab('list')}
      className={`flex-1 min-w-0 px-1.5 py-1 rounded text-[11px] font-bold cursor-pointer border transition-colors whitespace-nowrap truncate ${
        panelTab === 'list'
          ? themeClasses.activeTool
          : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
      }`}
    >
      見本一覧
    </button>
    {!effectiveIsOverlay && (
      <div
        className={`hidden sm:flex items-center p-0.5 rounded border shrink-0 ${themeClasses.cardBg} ${themeClasses.border}`}
        title="サイドバーの幅プリセット（右端を直接ドラッグして任意幅に微調整も可能）"
      >
        <button
          type="button"
          onClick={() => {
            setSidebarWidth(244);
            setStorageItem(STORAGE_KEYS.SIDEBAR_WIDTH, '244');
          }}
          title="幅: 狭め (244px) - キャンバス重視"
          className={`px-1 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
            sidebarWidth <= 254
              ? themeClasses.activeTool
              : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
          }`}
        >
          狭
        </button>
        <button
          type="button"
          onClick={() => {
            setSidebarWidth(264);
            setStorageItem(STORAGE_KEYS.SIDEBAR_WIDTH, '264');
          }}
          title="幅: 標準 (264px)"
          className={`px-1 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
            sidebarWidth > 254 && sidebarWidth < 340
              ? themeClasses.activeTool
              : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
          }`}
        >
          標
        </button>
        <button
          type="button"
          onClick={() => {
            setSidebarWidth(420);
            setStorageItem(STORAGE_KEYS.SIDEBAR_WIDTH, '420');
          }}
          title="幅: 広め (420px) - 一覧性重視"
          className={`px-1 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
            sidebarWidth >= 340
              ? themeClasses.activeTool
              : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
          }`}
        >
          広
        </button>
      </div>
    )}
    {effectiveIsOverlay && onTogglePin && (
      <button
        type="button"
        onClick={onTogglePin}
        aria-pressed={isPinned}
        className={`hidden sm:inline-flex items-center justify-center p-1 rounded text-[11px] font-semibold transition-colors shrink-0 cursor-pointer border ${
          isPinned
            ? themeClasses.activeTool
            : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
        }`}
        title={isPinned ? '文字選択後も一覧を開いたままにする（ピン留め中）' : '文字選択後も一覧を開いたままにする（ピン留め）'}
        aria-label={isPinned ? 'ピン留め解除' : '一覧をピン留め'}
      >
        {isPinned ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
      </button>
    )}
    <button
      type="button"
      onClick={onClose}
      className={`px-1.5 py-1 rounded text-[11px] font-semibold flex items-center gap-0.5 transition-colors max-sm:hidden shrink-0 cursor-pointer ${themeClasses.cardBg} border ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
      title="文字一覧を収納して作図キャンバスを広げる"
    >
      {sidebarWidth > 265 && <span>収納</span>}
      {dockSide === 'right' ? (
        <ChevronRight className="w-3.5 h-3.5" />
      ) : (
        <ChevronLeft className="w-3.5 h-3.5" />
      )}
    </button>
    <button
      type="button"
      onClick={onClose}
      className={`p-1 rounded sm:hidden shrink-0 ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
      title="閉じる"
    >
      <X className="w-4 h-4" />
    </button>
  </div>
);
