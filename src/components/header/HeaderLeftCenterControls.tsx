import React from 'react';
import {
  Play,
  Undo2,
  Redo2,
  Grid,
  Layers,
  Lock,
  Unlock,
} from 'lucide-react';
import type { ThemeClasses } from '../../utils/theme';

export interface HeaderLeftCenterControlsProps {
  familyName?: string;
  styleName?: string;
  selectedChar: string;
  selectedUnicode: number;
  glyphCount: number;
  isGlyphLocked: boolean;
  onToggleLockGlyph?: () => void;
  onToggleGridDrawer: () => void;
  showGridDrawer: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  undoShortcutLabel: string;
  redoShortcutLabel: string;
  onOpenTestPreview: () => void;
  onToggleRadicals: () => void;
  showRadicals: boolean;
  isLight: boolean;
  themeClasses: ThemeClasses;
}

export const HeaderLeftCenterControls: React.FC<HeaderLeftCenterControlsProps> = ({
  familyName,
  styleName,
  selectedChar,
  selectedUnicode,
  glyphCount,
  isGlyphLocked,
  onToggleLockGlyph,
  onToggleGridDrawer,
  showGridDrawer,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  undoShortcutLabel,
  redoShortcutLabel,
  onOpenTestPreview,
  onToggleRadicals,
  showRadicals,
  isLight,
  themeClasses,
}) => (
  <>
    {/* Left: Sidebar Toggle & Brand & Project Info */}
    <div className="flex items-center gap-1 sm:gap-1.5 shrink min-w-0">
      <button
        onClick={onToggleGridDrawer}
        aria-pressed={showGridDrawer}
        className={`hidden sm:inline-flex h-7 px-1.5 md:px-2 rounded-md items-center gap-1 text-xs font-bold shrink-0 border cursor-pointer ${
          showGridDrawer
            ? themeClasses.activeTool
            : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
        }`}
        title="文字一覧（コード表）の表示/非表示"
      >
        <Grid className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden md:inline leading-none">文字一覧</span>
      </button>

      <div className={`h-4 w-[1px] hidden sm:block ${themeClasses.border}`} />

      {/* Brand & Project Info (Single-line compact CAD header) */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink min-w-0">
        <span
          className="text-xs font-bold tracking-tight truncate max-w-[44px] min-[360px]:max-w-[68px] min-[390px]:max-w-[96px] sm:max-w-[110px] md:max-w-[140px] lg:max-w-[160px] whitespace-nowrap"
          title={familyName || 'FontCreator'}
        >
          {/* 旧データ互換のため 'OTEdit-Style Font' も既定タイトル表示扱いとする */}
          {familyName && familyName !== 'OTEdit-Style Font' && familyName !== '新規フォント'
            ? familyName
            : 'FontCreator'}
        </span>
        {styleName && styleName !== 'Regular' && (
          <span
            className={`text-[9px] px-1 py-0.5 rounded font-mono hidden lg:inline-block leading-none shrink-0 border ${themeClasses.accentBadge}`}
            title={`スタイル: ${styleName}`}
          >
            {styleName}
          </span>
        )}
        <span
          className={`text-[10px] font-mono tabular-nums hidden xl:inline truncate leading-none ${themeClasses.textMuted}`}
          title={`編集中: ${selectedChar || 'なし'} (U+${selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}) · 全${glyphCount}字`}
        >
          <strong className={`${themeClasses.accentText} font-sans`}>{selectedChar || 'なし'}</strong>{' '}
          · {glyphCount}字
        </span>
        {onToggleLockGlyph && (
          <button
            id="btn-header-lock-glyph"
            onClick={onToggleLockGlyph}
            aria-pressed={isGlyphLocked}
            className={`h-8 sm:h-6 min-w-[28px] min-[375px]:min-w-[32px] sm:min-w-0 px-1 min-[375px]:px-1.5 rounded-md inline-flex items-center justify-center gap-1 border text-[10px] font-bold shrink-0 whitespace-nowrap cursor-pointer ${
              isGlyphLocked
                ? isLight
                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                  : 'bg-amber-950/80 text-amber-300 border-amber-700'
                : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
            }`}
            title={
              isGlyphLocked
                ? `「${selectedChar}」は編集ロック（保護）されています。クリックでロック解除`
                : `「${selectedChar}」を編集ロック（誤操作や意図しない変更を防止）`
            }
          >
            {isGlyphLocked ? (
              <>
                <Lock className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="hidden lg:inline text-amber-800 dark:text-amber-300 leading-none whitespace-nowrap">ロック中</span>
              </>
            ) : (
              <>
                <Unlock className="w-2.5 h-2.5 opacity-60 shrink-0" />
                <span className="hidden lg:inline leading-none whitespace-nowrap">ロック</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>

    {/* Center: Undo/Redo & Essential Preview / Radicals */}
    <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
      {/* Undo / Redo Group */}
      <div
        className={`flex items-center h-8 sm:h-7 rounded-md border p-0.5 gap-0.5 ${themeClasses.subtoolbarBg}`}
      >
        <button
          onClick={onUndo}
          disabled={!canUndo}
          className={`w-6 h-7 min-[375px]:w-7 sm:w-6 sm:h-6 rounded inline-flex items-center justify-center ${
            canUndo
              ? `${themeClasses.activeToolHover} cursor-pointer`
              : 'opacity-30 cursor-not-allowed'
          }`}
          title={`元に戻す (${undoShortcutLabel})`}
          aria-label={`元に戻す (${undoShortcutLabel})`}
        >
          <Undo2 className="w-3.5 h-3.5 shrink-0" />
        </button>
        <button
          onClick={onRedo}
          disabled={!canRedo}
          className={`w-6 h-7 min-[375px]:w-7 sm:w-6 sm:h-6 rounded inline-flex items-center justify-center ${
            canRedo
              ? `${themeClasses.activeToolHover} cursor-pointer`
              : 'opacity-30 cursor-not-allowed'
          }`}
          title={`やり直す (${redoShortcutLabel})`}
          aria-label={`やり直す (${redoShortcutLabel})`}
        >
          <Redo2 className="w-3.5 h-3.5 shrink-0" />
        </button>
      </div>

      {/* Test Waterfall Modal */}
      <button
        onClick={onOpenTestPreview}
        className={`h-8 sm:h-7 min-w-[28px] min-[375px]:min-w-[32px] sm:min-w-0 px-1 min-[375px]:px-1.5 md:px-2 rounded-md text-xs font-bold inline-flex items-center justify-center gap-1 border shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.activeToolHover}`}
        title="フォント試し打ち・文章リアルタイムプレビュー"
      >
        <Play className={`w-3.5 h-3.5 fill-current shrink-0 ${themeClasses.accentText}`} />
        <span className="hidden md:inline leading-none">試し打ち</span>
      </button>

      {/* Kanji Radicals palette toggle */}
      <button
        id="btn-header-radicals"
        onClick={onToggleRadicals}
        aria-pressed={showRadicals}
        className={`h-7 hidden lg:inline-flex px-2 rounded-md text-xs font-semibold items-center gap-1 border cursor-pointer shrink-0 ${
          showRadicals
            ? `${themeClasses.activeTool} font-bold`
            : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
        }`}
        title="部首パレット (康熙214部首・高品質パーツ)"
      >
        <Layers className={`w-3.5 h-3.5 shrink-0 ${showRadicals ? 'text-current' : themeClasses.accentText}`} />
        <span className="leading-none hidden xl:inline">部首</span>
      </button>
    </div>
  </>
);
