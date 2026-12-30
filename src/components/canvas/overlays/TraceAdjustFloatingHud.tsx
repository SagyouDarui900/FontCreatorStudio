import React from 'react';
import { Move, Minus, Plus, Type, RotateCcw, RotateCw, Check } from 'lucide-react';
import { ToolMode, TraceSettings } from '../../../types';
import type { ThemeClasses } from '../../../utils/theme';
import {
  TRACE_FONT_OPTIONS,
  TRACE_SCALE_MAX,
  TRACE_SCALE_MIN,
  normalizeTraceRotation,
} from '../traceOptions';

export interface TraceAdjustFloatingHudProps {
  toolMode: ToolMode;
  traceSettings: TraceSettings;
  onChangeTraceSettings?: React.Dispatch<React.SetStateAction<TraceSettings>>;
  handleResetTracePosition: () => void;
  handleResetTraceAll: () => void;
  onSetToolMode?: (mode: ToolMode) => void;
  returnToolMode?: ToolMode;
  showCanvasToast: (msg: string, sub?: string) => void;
  isLight: boolean;
  themeClasses?: ThemeClasses;
  isMobileFocusMode?: boolean;
  showRulers?: boolean;
}

export const TraceAdjustFloatingHud: React.FC<TraceAdjustFloatingHudProps> = React.memo(({
  toolMode,
  traceSettings,
  onChangeTraceSettings,
  handleResetTracePosition,
  handleResetTraceAll,
  onSetToolMode,
  returnToolMode = 'brush',
  showCanvasToast,
  isLight,
  themeClasses,
  isMobileFocusMode = false,
  showRulers = true,
}) => {
  if (toolMode !== 'trace_adjust') return null;

  const topOffsetClass = isMobileFocusMode
    ? 'max-sm:top-14 sm:top-9'
    : showRulers
    ? 'top-9'
    : 'top-2';

  const currentRotation = normalizeTraceRotation(traceSettings.rotation ?? 0);
  const isPositionOrRotationModified =
    (traceSettings.offsetX ?? 0) !== 0 ||
    (traceSettings.offsetY ?? 0) !== 0 ||
    currentRotation !== 0;

  const accentTextClass = themeClasses?.accentText ?? 'text-[var(--fcs-accent-text)]';
  const accentBtnClass =
    themeClasses?.accentBtn ??
    'bg-[var(--fcs-selection-color)] text-white hover:opacity-90';
  const dividerClass = isLight ? 'bg-stone-200' : 'bg-[var(--fcs-surface-active)]';
  const subtleBtnClass = isLight
    ? 'bg-stone-100 hover:bg-stone-200 text-stone-700'
    : 'bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)] text-[var(--fcs-text-primary)]';

  return (
    <div
      data-allow-native-scroll="true"
      className={`absolute ${topOffsetClass} left-1/2 -translate-x-1/2 z-30 px-2 sm:px-2.5 py-1 rounded-xl border flex items-center gap-1.5 sm:flex-nowrap max-sm:flex-wrap max-sm:justify-center text-xs font-medium pointer-events-auto max-w-[96vw] overflow-x-auto overscroll-contain touch-pan-x no-scrollbar ${
        isLight
          ? 'bg-white/95 border-stone-200/90 text-stone-800'
          : 'bg-[var(--fcs-surface)]/95 border-[var(--fcs-border)] text-[var(--fcs-text-primary)]'
      }`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Status & Icon */}
      <div className={`flex items-center space-x-1 font-bold shrink-0 ${accentTextClass}`}>
        <Move className="w-3.5 h-3.5" />
        <span className="text-[11px] whitespace-nowrap">下絵調整</span>
      </div>

      <div className={`h-3.5 w-[1px] shrink-0 ${dividerClass}`} />

      {/* Scale Step Buttons & Slider */}
      <div className="flex items-center space-x-1 shrink-0">
        <span className={`text-[10px] hidden sm:inline ${isLight ? 'text-stone-500' : 'text-[var(--fcs-text-muted)]'}`}>倍率:</span>
        <button
          type="button"
          onClick={() => {
            const cur = traceSettings.scale ?? 1;
            const next = Math.round(Math.max(TRACE_SCALE_MIN, cur - 0.05) * 100) / 100;
            // M8: functional update, so the stored settings (not the
            // display object with the glyph-switch override text) are
            // scaled. An object spread here wrote the override's empty
            // text into the stored trace settings.
            onChangeTraceSettings?.((s) => ({ ...s, scale: next }));
          }}
          className={`w-5 h-5 rounded flex items-center justify-center ${subtleBtnClass}`}
          title="縮小 (-5%)"
        >
          <Minus className="w-2.5 h-2.5" />
        </button>
        <input
          type="range"
          min={TRACE_SCALE_MIN}
          max={TRACE_SCALE_MAX}
          step="0.01"
          value={traceSettings.scale ?? 1}
          onChange={(e) => {
            // M8: functional update (see the scale buttons above).
            onChangeTraceSettings?.((s) => ({
              ...s,
              scale: parseFloat(e.target.value),
            }));
          }}
          className={`w-16 sm:w-20 cursor-pointer h-1 rounded-lg touch-none accent-[var(--fcs-selection-color)] ${
            isLight ? 'bg-stone-200' : 'bg-[var(--fcs-surface-active)]'
          }`}
          title="下絵サイズ（枠ハンドルやホイールでも調整可能）"
        />
        <button
          type="button"
          onClick={() => {
            const cur = traceSettings.scale ?? 1;
            const next = Math.round(Math.min(TRACE_SCALE_MAX, cur + 0.05) * 100) / 100;
            // M8: functional update (see the shrink button above).
            onChangeTraceSettings?.((s) => ({ ...s, scale: next }));
          }}
          className={`w-5 h-5 rounded flex items-center justify-center ${subtleBtnClass}`}
          title="拡大 (+5%)"
        >
          <Plus className="w-2.5 h-2.5" />
        </button>
        <span className={`font-mono tabular-nums text-[11px] w-9 text-right font-bold ${accentTextClass}`}>
          {Math.round((traceSettings.scale ?? 1) * 100)}%
        </span>
      </div>

      <div className={`h-3.5 w-[1px] shrink-0 ${dividerClass}`} />

      {/* Quick Fit Size Presets */}
      <div className="flex items-center space-x-1 shrink-0">
        <button
          type="button"
          aria-pressed={Math.abs((traceSettings.scale ?? 1) - 0.78) < 0.02}
          onClick={() => onChangeTraceSettings?.((prev) => ({ ...prev, scale: 0.78 }))}
          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
            Math.abs((traceSettings.scale ?? 1) - 0.78) < 0.02
              ? 'bg-amber-600 text-white'
              : isLight
              ? 'bg-stone-100 hover:bg-stone-200 text-stone-700'
              : 'bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)] text-amber-300'
          }`}
          title="仮名字面枠 (78%) にフィット"
        >
          仮名 78%
        </button>
        <button
          type="button"
          aria-pressed={Math.abs((traceSettings.scale ?? 1) - 0.85) < 0.02}
          onClick={() => onChangeTraceSettings?.((prev) => ({ ...prev, scale: 0.85 }))}
          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
            Math.abs((traceSettings.scale ?? 1) - 0.85) < 0.02
              ? accentBtnClass
              : subtleBtnClass
          }`}
          title="漢字字面枠 (85%) にフィット"
        >
          漢字 85%
        </button>
        <button
          type="button"
          aria-pressed={Math.abs((traceSettings.scale ?? 1) - 1.0) < 0.02}
          onClick={() => onChangeTraceSettings?.((prev) => ({ ...prev, scale: 1.0 }))}
          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
            Math.abs((traceSettings.scale ?? 1) - 1.0) < 0.02
              ? 'bg-sky-600 text-white'
              : isLight
              ? 'bg-stone-100 hover:bg-stone-200 text-stone-700'
              : 'bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)] text-sky-300'
          }`}
          title="標準 100% (仮想ボディ枠基準)"
        >
          100%
        </button>
      </div>

      <div className={`h-3.5 w-[1px] shrink-0 ${dividerClass}`} />

      {/* Quick Rotate Control */}
      <button
        type="button"
        onClick={() =>
          onChangeTraceSettings?.((prev) => ({
            ...prev,
            rotation: normalizeTraceRotation((prev.rotation ?? 0) + 90),
          }))
        }
        className={`px-1.5 py-0.5 rounded text-[10px] font-bold flex items-center space-x-1 shrink-0 whitespace-nowrap ${
          currentRotation !== 0 ? accentBtnClass : subtleBtnClass
        }`}
        title="下絵を時計回りに90°回転"
      >
        <RotateCw className="w-2.5 h-2.5" />
        <span className="font-mono tabular-nums">
          {currentRotation !== 0 ? `${currentRotation}°` : '90°'}
        </span>
      </button>

      {/* Font choice if text trace */}
      {traceSettings.type === 'char' && (
        <>
          <div className={`h-3.5 w-[1px] shrink-0 ${dividerClass}`} />
          <div className="flex items-center space-x-1 shrink-0">
            <Type className={`w-3 h-3 ${isLight ? 'text-stone-400' : 'text-[var(--fcs-text-muted)]'}`} />
            <select
              value={traceSettings.fontFamily || "'Noto Sans JP', sans-serif"}
              onChange={(e) =>
                onChangeTraceSettings?.((prev) => ({
                  ...prev,
                  fontFamily: e.target.value,
                }))
              }
              className={`text-[10px] rounded px-1.5 py-1 sm:py-0.5 min-h-[30px] sm:min-h-0 max-w-[140px] border focus:outline-none focus:border-[var(--fcs-selection-color)] ${
                isLight
                  ? 'bg-stone-100 text-stone-800 border-stone-300'
                  : 'bg-[var(--fcs-surface-card)] text-[var(--fcs-text-primary)] border-[var(--fcs-border)]'
              }`}
            >
              {TRACE_FONT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </>
      )}

      <div className={`h-3.5 w-[1px] shrink-0 ${dividerClass}`} />

      {/* Position Offset Status & Reset position & Exit Done Button */}
      <div className="flex items-center space-x-1 shrink-0 max-sm:basis-full max-sm:justify-center">
        {/* Position & Rotation Reset Button */}
        <button
          type="button"
          onClick={handleResetTracePosition}
          className={`px-1.5 py-0.5 rounded text-[10px] font-bold flex items-center space-x-1 border whitespace-nowrap ${
            isPositionOrRotationModified
              ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-600'
              : isLight
              ? 'bg-stone-100 hover:bg-stone-200 text-stone-700 border-stone-300'
              : 'bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)] text-[var(--fcs-text-primary)] border-[var(--fcs-border)]'
          }`}
          title="下絵の位置と回転をリセット (X:0, Y:0, 0°) — Rキーまたは下絵ダブルクリックでも可"
        >
          <RotateCcw className="w-2.5 h-2.5" />
          <span>位置戻す</span>
        </button>

        {/* Reset All */}
        <button
          type="button"
          onClick={handleResetTraceAll}
          className={`px-1.5 py-0.5 rounded text-[10px] flex items-center space-x-0.5 whitespace-nowrap ${
            isLight
              ? 'text-stone-500 hover:bg-stone-200'
              : 'text-[var(--fcs-text-muted)] hover:bg-[var(--fcs-surface-hover)]'
          }`}
          title="位置・回転・サイズを推奨初期値にリセット"
        >
          <span>初期値</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSetToolMode?.(returnToolMode);
            showCanvasToast('下絵調整を完了しました');
          }}
          className={`px-2 py-0.5 rounded font-bold text-[10px] flex items-center space-x-1 whitespace-nowrap ${accentBtnClass}`}
          title="調整を完了して描画ツールに戻る"
        >
          <Check className="w-3 h-3" />
          <span>完了</span>
        </button>
      </div>
    </div>
  );
});

TraceAdjustFloatingHud.displayName = 'TraceAdjustFloatingHud';
