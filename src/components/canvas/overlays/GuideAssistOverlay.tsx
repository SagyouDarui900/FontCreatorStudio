import React, { useEffect, useRef } from 'react';
import { HelpCircle, X, RotateCcw, Move } from 'lucide-react';
import { ToolMode, TraceSettings } from '../../../types';
import { isKanaChar } from '../../../utils/gridGuideHelpers';
import { getThemeClasses, ThemeMode } from '../../../utils/theme';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';

export interface GuideAssistOverlayProps {
  showGuideAssist: boolean;
  handleToggleGuideAssist: (show: boolean) => void;
  theme?: ThemeMode;
  isLight: boolean;
  activeChar: string;
  traceSettings: TraceSettings;
  handleResetTracePosition: () => void;
  onSetToolMode?: (mode: ToolMode) => void;
  onChangeTraceSettings?: React.Dispatch<React.SetStateAction<TraceSettings>>;
  showCanvasToast: (msg: string, sub?: string) => void;
  upm?: number;
}

const HAN_SCRIPT_REGEX = /\p{Script=Han}/u;
function isKanjiChar(ch: string): boolean {
  return Boolean(ch) && HAN_SCRIPT_REGEX.test(ch);
}

export const GuideAssistOverlay: React.FC<GuideAssistOverlayProps> = React.memo(({
  showGuideAssist,
  handleToggleGuideAssist,
  theme,
  isLight,
  activeChar,
  traceSettings,
  handleResetTracePosition,
  onSetToolMode,
  onChangeTraceSettings,
  showCanvasToast,
  upm = 1000,
}) => {
  const { preferences } = useUserPreferences();
  const resolvedUpm = upm || 1000;
  const kanjiPct = Math.round(preferences.kanjiFrameRatio * 100);
  const kanaPct = Math.round(preferences.kanaFrameRatio * 100);
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showGuideAssist) return;

    const handlePointerDownOutside = (e: PointerEvent | MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (overlayRef.current?.contains(target)) return;
      if (target?.closest('[data-guide-assist-toggle="true"]')) return;
      handleToggleGuideAssist(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleToggleGuideAssist(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDownOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showGuideAssist, handleToggleGuideAssist]);

  if (!showGuideAssist) return null;

  const themeClasses = theme ? getThemeClasses(theme) : null;

  return (
    <div
      ref={overlayRef}
      role="region"
      aria-label="作図基準ガイド（凡例）"
      className={`absolute bottom-full mb-1.5 ${
        preferences.swapSidebars ? 'left-0 sm:left-2' : 'right-0 sm:right-2'
      } z-50 pointer-events-auto select-none anim-pop`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className={`w-[calc(100vw-16px)] sm:w-[340px] max-h-[65dvh] overflow-y-auto overscroll-contain touch-pan-y rounded-lg border p-3 shadow-xl text-left ${
          themeClasses
            ? `${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`
            : isLight
            ? 'bg-white border-[#c8ded3] text-stone-800'
            : 'bg-[#101712] border-emerald-800/70 text-emerald-100'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-2 border-b border-stone-200 dark:border-emerald-900/60 mb-2.5">
          <div className="flex items-center space-x-1.5 font-bold text-xs sm:text-sm text-emerald-700 dark:text-emerald-300">
            <HelpCircle className="w-3.5 h-3.5 shrink-0" />
            <span>作図基準ガイド</span>
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
              {isKanaChar(activeChar)
                ? '仮名'
                : isKanjiChar(activeChar)
                ? '漢字'
                : '欧文'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleToggleGuideAssist(false)}
            aria-label="ガイドカードを閉じる"
            className="p-1 rounded hover:bg-stone-100 dark:hover:bg-emerald-950 text-stone-400 hover:text-stone-600 dark:hover:text-stone-300 transition-colors"
            title="ガイドカードを閉じる"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Contextual Recommendation based on active character */}
        <div
          className={`p-2 rounded-md mb-2.5 text-xs leading-relaxed text-left ${
            isKanaChar(activeChar)
              ? isLight
                ? 'bg-amber-50 text-amber-900 border border-amber-200'
                : 'bg-amber-950/40 text-amber-200 border border-amber-800/60'
              : isKanjiChar(activeChar)
              ? isLight
                ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                : 'bg-emerald-950/40 text-emerald-200 border border-emerald-800/60'
              : isLight
              ? 'bg-sky-50 text-sky-900 border border-sky-200'
              : 'bg-sky-950/40 text-sky-200 border border-sky-800/60'
          }`}
        >
          {isKanaChar(activeChar) ? (
            <>
              <div className="font-bold text-xs text-amber-800 dark:text-amber-300 mb-0.5">
                現在の文字: 「{activeChar}」（和文仮名）
              </div>
              <div>
                オレンジ色の<strong>点線・仮名字面枠 ({kanaPct}%)</strong>の内側に収まるよう作図します。欧文底線（矢印付きの横線）ではなく、<strong>マスの中央</strong>を基準として配置してください。
              </div>
            </>
          ) : isKanjiChar(activeChar) ? (
            <>
              <div className="font-bold text-xs text-emerald-800 dark:text-emerald-300 mb-0.5">
                現在の文字: 「{activeChar}」（漢字）
              </div>
              <div>
                緑色の<strong>破線・漢字字面枠 ({kanjiPct}%)</strong>の内側に収まるよう作図します。外枠（{resolvedUpm}UPM）いっぱいまで描かず周囲に余白を残すことで、組版時の字間バランスが保たれます。
              </div>
            </>
          ) : (
            <>
              <div className="font-bold text-xs text-sky-800 dark:text-sky-300 mb-0.5">
                現在の文字: 「{activeChar}」（欧文 / 記号）
              </div>
              <div>
                左端に矢印のある<strong>Baseline (底線・赤実線)</strong>の上に文字の底部を揃えて作図します。大文字はCap Height、小文字はx-Heightを目安にしてください。
              </div>
            </>
          )}
        </div>

        {/* Line Legend */}
        <div className="space-y-1.5 text-xs text-left">
          <div className="flex items-center justify-between">
            <span className="flex items-center space-x-2">
              <span className="w-3.5 h-3.5 border-2 border-dotted border-amber-500 bg-amber-500/20 rounded-xs flex items-center justify-center shrink-0">
                <span className="w-1 h-1 bg-amber-600 rounded-xs" />
              </span>
              <span className="font-medium">仮名字面枠 ({kanaPct}%・点線)</span>
            </span>
            <span className="text-stone-500 dark:text-stone-400 text-[11px]">かな用</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center space-x-2">
              <span className="w-3.5 h-3.5 border-2 border-dashed border-emerald-600 bg-emerald-500/20 rounded-xs flex items-center justify-center shrink-0">
                <span className="w-1.5 h-0.5 bg-emerald-600" />
              </span>
              <span className="font-medium">漢字字面枠 ({kanjiPct}%・破線)</span>
            </span>
            <span className="text-stone-500 dark:text-stone-400 text-[11px]">漢字推奨</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center space-x-2">
              <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0" aria-hidden="true">
                <span className="w-3.5 h-0.5 bg-red-500 rounded-full" />
              </span>
              <span className="font-medium">Baseline (欧文底線・実線)</span>
            </span>
            <span className="text-stone-500 dark:text-stone-400 text-[11px]">欧文(A-Z)整列</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center space-x-2">
              <span className="w-3.5 h-3.5 border border-teal-500 bg-teal-500/10 rounded-xs flex items-center justify-center shrink-0 text-[10px] text-teal-600 font-bold leading-none">
                ┼
              </span>
              <span className="font-medium">中心十字格 (田字格)</span>
            </span>
            <span className="text-stone-500 dark:text-stone-400 text-[11px]">重心バランス</span>
          </div>
        </div>

        {/* Direct Tool Switch Button */}
        <div className="mt-2.5 pt-2 border-t border-stone-200 dark:border-emerald-900/60 flex items-center justify-between text-xs">
          <span className="text-[11px] text-stone-500 dark:text-stone-400">下絵位置:</span>
          <div className="flex items-center gap-1.5">
            {(traceSettings.offsetX !== 0 || traceSettings.offsetY !== 0 || Boolean(traceSettings.rotation)) && (
              <button
                type="button"
                onClick={handleResetTracePosition}
                className="px-2 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-bold text-[11px] flex items-center space-x-1 transition-colors"
                title="下絵の位置を中央(0, 0)にリセット"
              >
                <RotateCcw className="w-3 h-3" />
                <span>位置リセット</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onSetToolMode?.('trace_adjust');
                onChangeTraceSettings?.((prev: TraceSettings) => ({ ...prev, enabled: true }));
                handleToggleGuideAssist(false);
                showCanvasToast('下絵調整モードに切り替えました');
              }}
              className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center space-x-1 transition-colors"
            >
              <Move className="w-3 h-3" />
              <span>下絵の位置調整</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

GuideAssistOverlay.displayName = 'GuideAssistOverlay';
