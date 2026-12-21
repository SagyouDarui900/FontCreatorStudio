import React, { useState, type ReactNode } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
} from 'lucide-react';
import {
  isLightTheme,
  type ThemeMode,
} from '../../utils/theme';

/**
 * ModalAlert — tone で色を決める警告ボックス（監査 (d) 3、M-09 対応）。
 *
 * 使い方（組み込み側）:
 * ```tsx
 * <ModalAlert tone="warning" title="未作成の文字があります">
 *   対象のうち 3 文字はまだ作成されていません。
 * </ModalAlert>
 * <ModalAlert tone="error" title="出力できません" items={['グリフがありません', '名前が未設定です']} />
 * ```
 * - 形は a-5 の共通形（`p-3 rounded-xl border flex items-start space-x-2`、
 *   アイコン `w-4 h-4 shrink-0 mt-0.5`、本文 `text-[11px] leading-relaxed`）。
 * - 色は tone から決める。error は赤系、warning は amber 系、info / success は
 *   emerald 系（監査 a-5）。theme.ts に tone 用の色はないため、light / dark の
 *   2通りを `isLightTheme(theme)` で切り替える。tone ごとに色を呼び出し側で
 *   直接書かないこと。
 * - info と success は色が同じで、アイコン（Info / CheckCircle2）で区別する。
 */

export type ModalAlertTone = 'error' | 'warning' | 'info' | 'success';

const TONE_ICONS = {
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
  success: CheckCircle2,
} as const;

interface ToneClasses {
  container: string;
  icon: string;
}

function getToneClasses(tone: ModalAlertTone, isLight: boolean): ToneClasses {
  switch (tone) {
    case 'error':
      return {
        container: isLight
          ? 'bg-rose-50 text-rose-900 border-rose-300'
          : 'bg-rose-950/60 text-rose-200 border-rose-800',
        icon: isLight ? 'text-rose-600' : 'text-rose-400',
      };
    case 'warning':
      return {
        container: isLight
          ? 'bg-amber-50 text-amber-900 border-amber-300'
          : 'bg-amber-950/60 text-amber-200 border-amber-800',
        icon: isLight ? 'text-amber-600' : 'text-amber-400',
      };
    case 'info':
    case 'success':
      return {
        container: isLight
          ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
          : 'bg-emerald-950/60 text-emerald-200 border-emerald-800',
        icon: isLight ? 'text-emerald-600' : 'text-emerald-400',
      };
  }
}

export interface ModalAlertProps {
  tone: ModalAlertTone;
  title: string;
  children?: ReactNode;
  /** 箇条書きで出す場合の項目。children と併用できる。 */
  items?: string[];
  theme?: ThemeMode;
  /** true のときヘッダークリックで詳細（children / items）を折りたためる。 */
  collapsible?: boolean;
  /** collapsible 時の初期展開状態（既定: true）。 */
  defaultOpen?: boolean;
}

export const ModalAlert: React.FC<ModalAlertProps> = ({
  tone,
  title,
  children,
  items,
  theme = 'light',
  collapsible = false,
  defaultOpen = true,
}) => {
  const [isOpen, setIsOpen] = useState<boolean>(defaultOpen);
  const toneClasses = getToneClasses(tone, isLightTheme(theme));
  const Icon = TONE_ICONS[tone];
  const hasDetails = Boolean(children) || Boolean(items && items.length > 0);
  const canCollapse = collapsible && hasDetails;
  const showDetails = !canCollapse || isOpen;

  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      className={`p-3 rounded-xl border flex items-start space-x-2 ${toneClasses.container}`}
    >
      <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${toneClasses.icon}`} />
      <div className="min-w-0 flex-1">
        {canCollapse ? (
          <button
            type="button"
            aria-expanded={isOpen}
            onClick={() => setIsOpen((prev) => !prev)}
            className="w-full flex items-center justify-between gap-2 text-left font-bold cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-current rounded"
          >
            <span className="min-w-0 flex-1">{title}</span>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold opacity-80 shrink-0 whitespace-nowrap">
              <span>{isOpen ? '折りたたむ' : '詳細を表示'}</span>
              {isOpen ? (
                <ChevronUp className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" />
              )}
            </span>
          </button>
        ) : (
          <p className="font-bold">{title}</p>
        )}
        {showDetails && children && (
          <div className="text-[11px] leading-relaxed jp-wrap mt-1">{children}</div>
        )}
        {showDetails && items && items.length > 0 && (
          <ul
            className={`mt-1.5 list-disc pl-4 space-y-0.5 text-[11px] leading-relaxed jp-wrap ${
              canCollapse ? 'max-h-48 overflow-y-auto pr-1' : ''
            }`}
          >
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
