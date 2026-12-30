import React from 'react';
import { X, Type, Layers, SlidersHorizontal, ChevronDown, ChevronUp } from 'lucide-react';
import type { ThemeClasses } from '../../utils/theme';
import type { RadicalsDensity } from './types';

export interface RadicalsDrawerHeaderProps {
  themeClasses: ThemeClasses;
  drawerWidth: number;
  setDrawerWidth: (width: number) => void;
  gridDensity: RadicalsDensity;
  setGridDensity: (density: RadicalsDensity) => void;
  hasExpandedTopOptions: boolean;
  onToggleAllTopOptions: () => void;
  onOpenRadicalStudio?: () => void;
  onOpenBatchInsert: () => void;
  onClose: () => void;
}

export const RadicalsDrawerHeader: React.FC<RadicalsDrawerHeaderProps> = ({
  themeClasses,
  drawerWidth,
  setDrawerWidth,
  gridDensity,
  setGridDensity,
  hasExpandedTopOptions,
  onToggleAllTopOptions,
  onOpenRadicalStudio,
  onOpenBatchInsert,
  onClose,
}) => (
  <div
    className={`px-2.5 py-2 border-b flex flex-col gap-1.5 shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}
  >
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center space-x-2 min-w-0">
        <Type className={`w-4 h-4 shrink-0 ${themeClasses.accentText}`} />
        <div className="flex flex-col min-w-0">
          <span className={`text-xs font-bold tracking-wide truncate ${themeClasses.textPrimary}`}>
            部首・フォントパーツ
          </span>
          <span className={`text-[10px] truncate ${themeClasses.textMuted}`}>
            ベクター輪郭の登録・文字への挿入
          </span>
        </div>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {onOpenRadicalStudio && (
          <button
            type="button"
            onClick={onOpenRadicalStudio}
            className={`px-2 py-1 rounded text-[10.5px] font-bold border transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
            title="カスタム部首・フォントパーツスタジオを開く"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">スタジオ</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenBatchInsert}
          className={`px-2 py-1 rounded text-[10.5px] font-bold border transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap ${themeClasses.accentBadge} hover:opacity-90`}
          title="部首パーツを指定した複数の漢字へ一括自動配置・合成します"
        >
          <Layers className="w-3.5 h-3.5 shrink-0" />
          <span>一括流し込み</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="閉じる"
          className={`p-1 min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded transition-colors cursor-pointer ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
          title="閉じる (Esc)"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>

    {/* Width Presets (sm+) & Card Density Controls */}
    <div className="flex items-center justify-between gap-2 text-[10px]">
      <div
        className={`hidden sm:flex items-center p-0.5 rounded border ${themeClasses.cardBg} ${themeClasses.border}`}
        title="部首パネルの幅プリセット（左端をドラッグして自由調整も可）"
      >
        <button
          type="button"
          onClick={() => setDrawerWidth(288)}
          title="幅: 狭め (288px)"
          className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
            drawerWidth <= 304
              ? themeClasses.activeTool
              : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
          }`}
        >
          狭
        </button>
        <button
          type="button"
          onClick={() => setDrawerWidth(320)}
          title="幅: 標準 (320px)"
          className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
            drawerWidth > 304 && drawerWidth < 400
              ? themeClasses.activeTool
              : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
          }`}
        >
          標
        </button>
        <button
          type="button"
          onClick={() => setDrawerWidth(480)}
          title="幅: 広め (480px)"
          className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
            drawerWidth >= 400
              ? themeClasses.activeTool
              : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
          }`}
        >
          広
        </button>
      </div>

      <button
        type="button"
        onClick={onToggleAllTopOptions}
        aria-expanded={hasExpandedTopOptions}
        className={`px-2 py-0.5 rounded border font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
          hasExpandedTopOptions
            ? `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            : `${themeClasses.accentBadge}`
        }`}
        title={
          hasExpandedTopOptions
            ? '書体・挿入配置パネルを折りたたんで部首一覧を広く表示'
            : '書体・挿入配置パネルを展開'
        }
      >
        {hasExpandedTopOptions ? (
          <>
            <ChevronUp className="w-3 h-3 shrink-0" />
            <span className="truncate">書体・配置を畳む</span>
          </>
        ) : (
          <>
            <ChevronDown className="w-3 h-3 shrink-0" />
            <span className="truncate">書体・配置を展開</span>
          </>
        )}
      </button>

      <div className="flex items-center gap-1.5 ml-auto shrink-0">
        <span className={`text-[10px] ${themeClasses.textMuted}`}>カード:</span>
        <div
          className={`flex items-center p-0.5 rounded border ${themeClasses.cardBg} ${themeClasses.border}`}
        >
          <button
            type="button"
            onClick={() => setGridDensity('large')}
            title="大カード"
            className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
              gridDensity === 'large'
                ? themeClasses.activeTool
                : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
            }`}
          >
            大
          </button>
          <button
            type="button"
            onClick={() => setGridDensity('medium')}
            title="中カード（標準）"
            className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
              gridDensity === 'medium'
                ? themeClasses.activeTool
                : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
            }`}
          >
            中
          </button>
          <button
            type="button"
            onClick={() => setGridDensity('compact')}
            title="小カード（一覧性重視）"
            className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
              gridDensity === 'compact'
                ? themeClasses.activeTool
                : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
            }`}
          >
            小
          </button>
        </div>
      </div>
    </div>
  </div>
);
