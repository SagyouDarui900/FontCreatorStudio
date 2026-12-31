import React from 'react';
import { RefreshCw } from 'lucide-react';
import { TraceSettings } from '../../types';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import { SliderRow } from '../modals/SliderRow';
import {
  TRACE_FONT_OPTIONS,
  TRACE_SCALE_MAX,
  TRACE_SCALE_MIN,
  normalizeTraceRotation,
} from '../canvas/traceOptions';

function firstCodePoint(value: string): string {
  return Array.from(value)[0] ?? '';
}

interface TraceFontSectionProps {
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  traceSettings: TraceSettings;
  setTraceSettings: React.Dispatch<React.SetStateAction<TraceSettings>>;
  onClearTraceTextOverride?: () => void;
  activeChar: string;
  textDraft: string;
  setTextDraft: React.Dispatch<React.SetStateAction<string>>;
  isComposingTextRef: React.RefObject<boolean>;
  onOpenLicenseModal: () => void;
  handleResetPosition: () => void;
  roundedOffsetX: number;
  roundedOffsetY: number;
  charOffsetXMin: number;
  charOffsetXMax: number;
  charOffsetYMin: number;
  charOffsetYMax: number;
}

export const TraceFontSection: React.FC<TraceFontSectionProps> = ({
  theme,
  themeClasses,
  traceSettings,
  setTraceSettings,
  onClearTraceTextOverride,
  activeChar,
  textDraft,
  setTextDraft,
  isComposingTextRef,
  onOpenLicenseModal,
  handleResetPosition,
  roundedOffsetX,
  roundedOffsetY,
  charOffsetXMin,
  charOffsetXMax,
  charOffsetYMin,
  charOffsetYMax,
}) => (
  <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
    <div
      className={`lg:col-span-5 space-y-3 p-3 rounded-xl border ${themeClasses.cardBg} ${themeClasses.border}`}
    >
      <div className="flex flex-col space-y-1">
        <label className={themeClasses.textMuted}>
          表示文字 (空白時は選択文字「{activeChar || 'あ'}」を表示)
        </label>
        <input
          type="text"
          value={textDraft}
          placeholder={activeChar || 'あ'}
          onCompositionStart={() => {
            isComposingTextRef.current = true;
          }}
          onCompositionEnd={(e) => {
            isComposingTextRef.current = false;
            const ch = firstCodePoint(e.currentTarget.value);
            setTextDraft(ch);
            onClearTraceTextOverride?.();
            setTraceSettings((s) => ({ ...s, text: ch }));
          }}
          onChange={(e) => {
            const val = e.target.value;
            if (isComposingTextRef.current) {
              setTextDraft(val);
              return;
            }
            const ch = firstCodePoint(val);
            setTextDraft(ch);
            onClearTraceTextOverride?.();
            setTraceSettings((s) => ({ ...s, text: ch }));
          }}
          className={`border rounded-lg p-2 focus:outline-none ${themeClasses.appBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
        />
      </div>

      <div className="flex flex-col space-y-1">
        <div className="flex items-center justify-between gap-2">
          <label className={`font-semibold ${themeClasses.textMuted}`}>
            下絵フォント書体
          </label>
          <button
            type="button"
            onClick={onOpenLicenseModal}
            className={`inline-flex items-center gap-1 text-[11px] font-medium hover:underline cursor-pointer ${themeClasses.accentText}`}
          >
            <span>フォントとライセンス一覧</span>
          </button>
        </div>
        <select
          value={traceSettings.fontFamily ?? "'Noto Sans JP', sans-serif"}
          onChange={(e) => setTraceSettings((s) => ({ ...s, fontFamily: e.target.value }))}
          className={`border rounded-lg p-2 focus:outline-none ${themeClasses.appBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
        >
          {TRACE_FONT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    </div>

    {/* Position & Scale Controls for Font Trace */}
    <div className={`lg:col-span-7 p-3 rounded-xl border space-y-2.5 ${themeClasses.cardBg} ${themeClasses.border}`}>
      <div className="flex items-center justify-between">
        <span className="font-semibold text-xs flex items-center space-x-1">
          <span>お手本文字の位置・サイズ調整</span>
        </span>
        <button
          type="button"
          onClick={handleResetPosition}
          className={`min-h-[44px] px-3 py-2 rounded-lg border flex items-center space-x-1 text-[11px] transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>位置リセット</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
        <div className="space-y-0.5">
          <SliderRow
            label="倍率"
            value={Math.round((traceSettings.scale ?? 1) * 100)}
            min={Math.round(TRACE_SCALE_MIN * 100)}
            max={Math.round(TRACE_SCALE_MAX * 100)}
            step={5}
            unit="%"
            showNumberInput
            onChange={(v) => setTraceSettings((s) => ({ ...s, scale: v / 100 }))}
            theme={theme}
            themeClasses={themeClasses}
          />
          {/* Quick Fit Presets */}
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            <button
              type="button"
              onClick={() => setTraceSettings((s) => ({ ...s, scale: 0.9 }))}
              className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold transition-colors cursor-pointer ${
                Math.abs((traceSettings.scale ?? 1) - 0.9) < 0.02
                  ? themeClasses.accentBtn
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
              }`}
              title="余白を広めに取る控えめサイズ (90%)"
            >
              90%
            </button>
            <button
              type="button"
              onClick={() => setTraceSettings((s) => ({ ...s, scale: 1.0 }))}
              className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold transition-colors cursor-pointer ${
                Math.abs((traceSettings.scale ?? 1) - 1.0) < 0.02
                  ? themeClasses.accentBtn
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
              }`}
              title="字面枠（かな78%・漢字85%）にそのまま適合する標準倍率"
            >
              標準100%
            </button>
            <button
              type="button"
              onClick={() => setTraceSettings((s) => ({ ...s, scale: 1.1 }))}
              className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold transition-colors cursor-pointer ${
                Math.abs((traceSettings.scale ?? 1) - 1.1) < 0.02
                  ? themeClasses.accentBtn
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
              }`}
              title="存在感のある大きめサイズ (110%)"
            >
              110%
            </button>
          </div>
        </div>

        <div className="space-y-0.5">
          <SliderRow
            label="X移動"
            value={roundedOffsetX}
            min={charOffsetXMin}
            max={charOffsetXMax}
            step={5}
            unit="px"
            showNumberInput
            onChange={(v) => setTraceSettings((s) => ({ ...s, offsetX: v }))}
            theme={theme}
            themeClasses={themeClasses}
          />
        </div>

        <div className="space-y-0.5">
          <SliderRow
            label="Y移動"
            value={roundedOffsetY}
            min={charOffsetYMin}
            max={charOffsetYMax}
            step={5}
            unit="px"
            showNumberInput
            onChange={(v) => setTraceSettings((s) => ({ ...s, offsetY: v }))}
            theme={theme}
            themeClasses={themeClasses}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
        <div className="space-y-0.5">
          <SliderRow
            label="回転角度"
            value={normalizeTraceRotation(traceSettings.rotation ?? 0)}
            min={-180}
            max={180}
            step={1}
            unit="°"
            showNumberInput
            onChange={(v) => setTraceSettings((s) => ({ ...s, rotation: normalizeTraceRotation(v) }))}
            theme={theme}
            themeClasses={themeClasses}
          />
        </div>

        <div className="space-y-0.5">
          <SliderRow
            label="フォントサイズ"
            value={traceSettings.fontSize ?? 1000}
            min={200}
            max={2000}
            step={10}
            showNumberInput
            onChange={(v) => setTraceSettings((s) => ({ ...s, fontSize: v }))}
            theme={theme}
            themeClasses={themeClasses}
          />
        </div>
      </div>
    </div>
  </div>
);
