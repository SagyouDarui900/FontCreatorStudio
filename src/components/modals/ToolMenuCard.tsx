import React, { type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  getThemeClasses,
  isLightTheme,
  type ThemeClasses,
  type ThemeMode,
} from '../../utils/theme';

/**
 * ToolMenuCard — 機能メニュー用のカード（監査 (d) 7、H-1 / H-2 / H-3 / M-13 対応）。
 *
 * 置き場所: 監査は `src/components/header/ToolMenuCard.tsx` を提案しているが、
 * このタスクの指示により `src/components/modals/` に置く。組み込み側で
 * `src/components/header/ToolsMenuDropdown.tsx` から import して使う。
 *
 * 使い方（組み込み側）:
 * ```tsx
 * <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
 *   <ToolMenuCard
 *     icon={<Layers className="w-4 h-4" />}
 *     title="下絵トレース"
 *     description="手書きノートや画像からの輪郭抽出"
 *     onClick={() => { onOpenTraceModal(); onClose(); }}
 *     theme={theme}
 *   />
 *   <ToolMenuCard ... span={2} />  // SVGインポートのように2列分を使うカード
 * </div>
 * ```
 * - タイトルは `truncate` せず折り返しで全文表示する（H-1）。`title` 属性は付けない。
 * - 説明文には `.jp-wrap` を付け、右端で切れないようにする（H-2）。
 * - カードの高さを揃えるため `h-full` を付ける（H-3）。グリッドの親で
 *   `items-stretch`（既定）が効くことが前提。
 * - アイコンの色は機能カテゴリ別の `accent` から決める。`emerald`（自動化・一括生成）は
 *   `themeClasses.accentBadge` を使い、`sky`（余白・整列）・`violet`（高度組版・文字仕様）・
 *   `amber`（検証・比較・進捗）は light / dark を `isLightTheme(theme)` で切り替える
 *   固定の意味色を使う（M-13 の例外）。`purple` は後方互換のため維持。
 */

export type ToolMenuAccent = 'emerald' | 'sky' | 'violet' | 'amber' | 'purple';

function getAccentClasses(accent: ToolMenuAccent, isLight: boolean): string {
  switch (accent) {
    case 'sky':
      return isLight
        ? 'bg-sky-100 text-sky-700 border-sky-300'
        : 'bg-sky-950/80 text-sky-300 border-sky-800';
    case 'violet':
      return isLight
        ? 'bg-violet-100 text-violet-700 border-violet-300'
        : 'bg-violet-950/80 text-violet-300 border-violet-800';
    case 'amber':
      return isLight
        ? 'bg-amber-100 text-amber-800 border-amber-300'
        : 'bg-amber-950/80 text-amber-300 border-amber-800';
    case 'purple':
      return isLight
        ? 'bg-purple-100 text-purple-700 border-purple-300'
        : 'bg-purple-950/80 text-purple-300 border-purple-800';
    case 'emerald':
    default:
      return '';
  }
}

export interface ToolMenuCardProps {
  icon: ReactNode;
  title: string;
  description: string;
  onClick: () => void;
  /** 2列グリッドで2列分を使う場合に 2 を渡す（SVGインポートの形）。 */
  span?: 1 | 2;
  accent?: ToolMenuAccent;
  theme?: ThemeMode;
  themeClasses?: ThemeClasses;
  disabled?: boolean;
}

export const ToolMenuCard: React.FC<ToolMenuCardProps> = ({
  icon,
  title,
  description,
  onClick,
  span = 1,
  accent = 'emerald',
  theme = 'light',
  themeClasses: passedThemeClasses,
  disabled = false,
}) => {
  const themeClasses = passedThemeClasses ?? getThemeClasses(theme);
  const accentClasses =
    accent === 'emerald'
      ? themeClasses.accentBadge
      : getAccentClasses(accent, isLightTheme(theme));
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`btn-card text-left px-2.5 py-2 rounded-xl border flex items-center gap-2.5 h-full w-full group cursor-pointer disabled:opacity-50 ${
        span === 2 ? 'col-span-1 sm:col-span-2' : ''
      } ${themeClasses.cardBg} ${themeClasses.activeToolHover}`}
    >
      <div
        className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${accentClasses}`}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1 flex flex-col justify-center gap-0.5">
        <div className="text-xs font-bold leading-snug">{title}</div>
        <div className={`text-[10.5px] leading-snug jp-wrap ${themeClasses.textMuted}`}>
          {description}
        </div>
      </div>
      {span === 2 && (
        <ChevronRight
          className={`w-3.5 h-3.5 shrink-0 opacity-45 group-hover:opacity-80 transition-opacity ${themeClasses.textMuted}`}
          aria-hidden="true"
        />
      )}
    </button>
  );
};
