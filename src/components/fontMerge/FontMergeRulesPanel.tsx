import React from 'react';
import { ModalSection } from '../modals/ModalSection';
import {
  ExportOutputFormat,
  MERGE_RANGE_META,
  MergeConflictMode,
  MergeRangeKey,
} from '../../utils/font';
import type { ThemeClasses, ThemeMode } from '../../utils/theme';

export interface FontMergeRulesPanelProps {
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  rangeCounts: Record<MergeRangeKey, { willAdd: number; willReplace: number }>;
  selectedRanges: Record<MergeRangeKey, boolean>;
  onToggleRange: (key: MergeRangeKey, checked: boolean) => void;
  onToggleAllRanges: (enabled: boolean) => void;
  conflictMode: MergeConflictMode;
  onChangeConflictMode: (mode: MergeConflictMode) => void;
  secondaryScale: number;
  onChangeSecondaryScale: (value: number) => void;
  secondaryOffsetY: number;
  onChangeSecondaryOffsetY: (value: number) => void;
  scaleAdvanceWidth: boolean;
  onChangeScaleAdvanceWidth: (checked: boolean) => void;
  mergeKerning: boolean;
  onChangeMergeKerning: (checked: boolean) => void;
  outputFamilyName: string;
  onChangeOutputFamilyName: (value: string) => void;
  exportFormat: ExportOutputFormat;
  onChangeExportFormat: (format: ExportOutputFormat) => void;
}

export const FontMergeRulesPanel: React.FC<FontMergeRulesPanelProps> = ({
  theme,
  themeClasses,
  rangeCounts,
  selectedRanges,
  onToggleRange,
  onToggleAllRanges,
  conflictMode,
  onChangeConflictMode,
  secondaryScale,
  onChangeSecondaryScale,
  secondaryOffsetY,
  onChangeSecondaryOffsetY,
  scaleAdvanceWidth,
  onChangeScaleAdvanceWidth,
  mergeKerning,
  onChangeMergeKerning,
  outputFamilyName,
  onChangeOutputFamilyName,
  exportFormat,
  onChangeExportFormat,
}) => (
  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
    {/* Range Selection */}
    <div className="lg:col-span-7">
      <ModalSection
        title="取り込む文字範囲"
        step={2}
        theme={theme}
        themeClasses={themeClasses}
      >
        <div className="space-y-2">
          <div className="flex items-center justify-end gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => onToggleAllRanges(true)}
              className={`px-2 py-0.5 rounded border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              すべて選択
            </button>
            <button
              type="button"
              onClick={() => onToggleAllRanges(false)}
              className={`px-2 py-0.5 rounded border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              すべて解除
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {MERGE_RANGE_META.map((m) => {
              const stats = rangeCounts[m.key];
              const checked = selectedRanges[m.key];
              return (
                <label
                  key={m.key}
                  className={`px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 cursor-pointer text-xs select-none ${
                    checked
                      ? `${themeClasses.subtoolbarBg} ${themeClasses.accentBorder}`
                      : `${themeClasses.cardBg} ${themeClasses.border} opacity-75`
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => onToggleRange(m.key, e.target.checked)}
                      className="rounded accent-[var(--fcs-selection-color)] w-3.5 h-3.5 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-bold truncate">{m.label}</div>
                      <div className={`text-[10px] ${themeClasses.textMuted}`}>{m.description}</div>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums text-[10.5px] shrink-0">
                    <div>+{stats.willAdd}</div>
                    {stats.willReplace > 0 && (
                      <div className="text-amber-500">替{stats.willReplace}</div>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      </ModalSection>
    </div>

    {/* Rules & Alignment */}
    <div className="lg:col-span-5">
      <ModalSection title="優先ルール・位置合わせ・出力" step={3} theme={theme} themeClasses={themeClasses}>
        <div className="space-y-3 text-xs">
          <div className="space-y-1.5">
            <div className={`text-[11px] font-bold ${themeClasses.textMuted}`}>重複グリフの扱い</div>
            <div className={`grid grid-cols-2 rounded-lg border overflow-hidden ${themeClasses.border}`}>
              <button
                type="button"
                onClick={() => onChangeConflictMode('preferBase')}
                className={`py-1.5 px-2 font-bold cursor-pointer transition-colors ${
                  conflictMode === 'preferBase'
                    ? themeClasses.accentBtn
                    : `${themeClasses.cardBg} ${themeClasses.textMuted}`
                }`}
              >
                自作優先（補完）
              </button>
              <button
                type="button"
                onClick={() => onChangeConflictMode('preferSecondary')}
                className={`py-1.5 px-2 font-bold cursor-pointer transition-colors ${
                  conflictMode === 'preferSecondary'
                    ? themeClasses.accentBtn
                    : `${themeClasses.cardBg} ${themeClasses.textMuted}`
                }`}
              >
                外部優先（上書）
              </button>
            </div>
          </div>

          <label className="block space-y-1">
            <div className="flex justify-between">
              <span className={themeClasses.textMuted}>外部フォント拡大率</span>
              <span className="font-mono tabular-nums font-bold">{Math.round(secondaryScale * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.6}
              step={0.01}
              value={secondaryScale}
              onChange={(e) => onChangeSecondaryScale(Number(e.target.value))}
              className="w-full accent-[var(--fcs-selection-color)] cursor-pointer"
            />
          </label>

          <label className="block space-y-1">
            <div className="flex justify-between">
              <span className={themeClasses.textMuted}>垂直位置オフセット (Y)</span>
              <span className="font-mono tabular-nums font-bold">
                {secondaryOffsetY > 0 ? `+${secondaryOffsetY}` : secondaryOffsetY}
              </span>
            </div>
            <input
              type="range"
              min={-250}
              max={250}
              step={5}
              value={secondaryOffsetY}
              onChange={(e) => onChangeSecondaryOffsetY(Number(e.target.value))}
              className="w-full accent-[var(--fcs-selection-color)] cursor-pointer"
            />
          </label>

          <div className="flex flex-col gap-1.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={scaleAdvanceWidth}
                onChange={(e) => onChangeScaleAdvanceWidth(e.target.checked)}
                className="rounded accent-[var(--fcs-selection-color)] w-3.5 h-3.5"
              />
              <span>送り幅も拡大率に合わせて伸縮</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={mergeKerning}
                onChange={(e) => onChangeMergeKerning(e.target.checked)}
                className="rounded accent-[var(--fcs-selection-color)] w-3.5 h-3.5"
              />
              <span>カーニングペアも取り込む</span>
            </label>
          </div>

          <div className={`pt-2.5 border-t space-y-2 ${themeClasses.border}`}>
            <label className="block space-y-1">
              <span className={`text-[11px] font-bold ${themeClasses.textMuted}`}>
                直接出力時のファミリー名
              </span>
              <input
                type="text"
                value={outputFamilyName}
                onChange={(e) => onChangeOutputFamilyName(e.target.value)}
                className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
              />
            </label>
            <div className="flex items-center gap-1.5">
              <span className={`text-[11px] ${themeClasses.textMuted}`}>出力形式:</span>
              {(['ttf', 'otf', 'woff2'] as ExportOutputFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => onChangeExportFormat(fmt)}
                  className={`px-2 py-1 rounded border text-[11px] font-mono uppercase font-bold cursor-pointer ${
                    exportFormat === fmt
                      ? `${themeClasses.accentBadge} ${themeClasses.accentBorder}`
                      : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>
        </div>
      </ModalSection>
    </div>
  </div>
);
