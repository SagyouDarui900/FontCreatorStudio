import React from 'react';
import { FontProject } from '../../types';
import { KERNING_PRESET_GROUPS } from '../../utils/metricsHelper';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import { ModalSection } from '../modals/ModalSection';
import { ModalAlert } from '../modals/ModalAlert';
import { SliderRow } from '../modals/SliderRow';
import {
  PairComparisonLayout,
  PairGlyphsInfo,
  RegisteredPairEntry,
  SampleLayout,
} from './kerningModalHelpers';
import { KerningPairsLeftColumn } from './KerningPairsLeftColumn';
import {
  KerningPairComparisonBox,
  KerningSampleTestSection,
} from './KerningPairPreviewSection';

export interface KerningPairsTabProps {
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  isLight: boolean;
  upm: number;
  emScale: number;
  baselineY: number;
  kerningPairs: Record<string, number>;
  autoKernOverwrite: boolean;
  setAutoKernOverwrite: React.Dispatch<React.SetStateAction<boolean>>;
  autoKernTargetGap?: number;
  setAutoKernTargetGap?: React.Dispatch<React.SetStateAction<number>>;
  autoKernMinDelta?: number;
  setAutoKernMinDelta?: React.Dispatch<React.SetStateAction<number>>;
  customLeft: string;
  setCustomLeft: React.Dispatch<React.SetStateAction<string>>;
  customRight: string;
  setCustomRight: React.Dispatch<React.SetStateAction<string>>;
  customValue: number;
  setCustomValue: React.Dispatch<React.SetStateAction<number>>;
  isConfirmingClearAll: boolean;
  setIsConfirmingClearAll: React.Dispatch<React.SetStateAction<boolean>>;
  pairSearchQuery: string;
  setPairSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  selectedPairKey: string;
  setSelectedPairKey: React.Dispatch<React.SetStateAction<string>>;
  matchedRegisteredKey: string | null;
  registeredPairEntries: RegisteredPairEntry[];
  filteredRegisteredPairs: RegisteredPairEntry[];
  selectedPairEntry: RegisteredPairEntry | undefined;
  isSelectedPairRegistered: boolean;
  hasEffectivePairValue: boolean;
  canAdjustSelectedPair: boolean;
  recommendedPresetValue: number | null;
  pairGlyphs: PairGlyphsInfo;
  currentPairValue: number;
  kernSliderMin: number;
  kernSliderMax: number;
  kernSliderStep: number;
  isPairValueOutOfRange: boolean;
  pairComparisonLayout: PairComparisonLayout;
  pairCompareSvgRef: React.RefObject<SVGSVGElement | null>;
  sampleText: string;
  setSampleText: React.Dispatch<React.SetStateAction<string>>;
  sampleLayout: SampleLayout;
  commitKerningHistory: () => void;
  updateProject: (updater: (prev: FontProject) => FontProject) => void;
  onMetricsChanged?: (reason: string) => void;
  notify: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  handleAutoKernAllPairs: () => void;
  handleApplyPresetGroup: (group: (typeof KERNING_PRESET_GROUPS)[0]) => void;
  handleAddCustomPair: () => void;
  handleRemovePair: (key: string, isCustomOnly?: boolean) => void;
  beginSliderHistorySession: () => void;
  handleUpdateKerningValue: (val: number) => void;
  handleRightGlyphPointerDown: (e: React.PointerEvent<SVGGElement>) => void;
}

export const KerningPairsTab: React.FC<KerningPairsTabProps> = ({
  theme,
  themeClasses,
  isLight,
  upm,
  emScale,
  baselineY,
  kerningPairs,
  autoKernOverwrite,
  setAutoKernOverwrite,
  autoKernTargetGap,
  setAutoKernTargetGap,
  autoKernMinDelta,
  setAutoKernMinDelta,
  customLeft,
  setCustomLeft,
  customRight,
  setCustomRight,
  customValue,
  setCustomValue,
  isConfirmingClearAll,
  setIsConfirmingClearAll,
  pairSearchQuery,
  setPairSearchQuery,
  selectedPairKey,
  setSelectedPairKey,
  matchedRegisteredKey,
  registeredPairEntries,
  filteredRegisteredPairs,
  selectedPairEntry,
  isSelectedPairRegistered,
  hasEffectivePairValue,
  canAdjustSelectedPair,
  recommendedPresetValue,
  pairGlyphs,
  currentPairValue,
  kernSliderMin,
  kernSliderMax,
  kernSliderStep,
  isPairValueOutOfRange,
  pairComparisonLayout,
  pairCompareSvgRef,
  sampleText,
  setSampleText,
  sampleLayout,
  commitKerningHistory,
  updateProject,
  onMetricsChanged,
  notify,
  handleAutoKernAllPairs,
  handleApplyPresetGroup,
  handleAddCustomPair,
  handleRemovePair,
  beginSliderHistorySession,
  handleUpdateKerningValue,
  handleRightGlyphPointerDown,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left Column: Preset Groups & Pair List */}
      <KerningPairsLeftColumn
        theme={theme}
        themeClasses={themeClasses}
        emScale={emScale}
        kerningPairs={kerningPairs}
        autoKernOverwrite={autoKernOverwrite}
        setAutoKernOverwrite={setAutoKernOverwrite}
        autoKernTargetGap={autoKernTargetGap}
        setAutoKernTargetGap={setAutoKernTargetGap}
        autoKernMinDelta={autoKernMinDelta}
        setAutoKernMinDelta={setAutoKernMinDelta}
        customLeft={customLeft}
        setCustomLeft={setCustomLeft}
        customRight={customRight}
        setCustomRight={setCustomRight}
        customValue={customValue}
        setCustomValue={setCustomValue}
        isConfirmingClearAll={isConfirmingClearAll}
        setIsConfirmingClearAll={setIsConfirmingClearAll}
        pairSearchQuery={pairSearchQuery}
        setPairSearchQuery={setPairSearchQuery}
        selectedPairKey={selectedPairKey}
        setSelectedPairKey={setSelectedPairKey}
        matchedRegisteredKey={matchedRegisteredKey}
        registeredPairEntries={registeredPairEntries}
        filteredRegisteredPairs={filteredRegisteredPairs}
        commitKerningHistory={commitKerningHistory}
        updateProject={updateProject}
        onMetricsChanged={onMetricsChanged}
        notify={notify}
        handleAutoKernAllPairs={handleAutoKernAllPairs}
        handleApplyPresetGroup={handleApplyPresetGroup}
        handleAddCustomPair={handleAddCustomPair}
        handleRemovePair={handleRemovePair}
      />

      {/* Right Column: Live Pair Preview & Slider Controls */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        {/* Active Pair Control Box */}
        <ModalSection
          title="選択ペアの字間微調整"
          badge={
            <div className="ml-auto flex items-center gap-2 shrink-0">
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                  isSelectedPairRegistered || hasEffectivePairValue
                    ? themeClasses.accentBadge
                    : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`
                }`}
              >
                {selectedPairEntry?.isCustomOnly
                  ? 'GPOSカスタム登録'
                  : isSelectedPairRegistered || hasEffectivePairValue
                    ? '登録済み'
                    : '未登録 (±0)'}
              </span>
              <span className={`font-mono text-sm font-bold ${themeClasses.accentText}`}>
                「{pairGlyphs.leftChar || '?'}」と「{pairGlyphs.rightChar || '?'}」
              </span>
            </div>
          }
          theme={theme}
          themeClasses={themeClasses}
        >
          <div className="flex flex-col gap-4">
            {!canAdjustSelectedPair && (
              <ModalAlert
                tone="warning"
                title="作図されていない文字が含まれています"
                theme={theme}
              >
                「{pairGlyphs.leftChar || '?'}」「{pairGlyphs.rightChar || '?'}」の両方に輪郭またはピクセル作図がある場合のみ調整できます。
              </ModalAlert>
            )}

            {selectedPairEntry &&
              (selectedPairEntry.isOverriddenByCustom || selectedPairEntry.isCustomOnly) &&
              canAdjustSelectedPair && (
                <div
                  className={`px-3 py-2 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-[11px] ${themeClasses.cardBg} ${themeClasses.border}`}
                >
                  <span className={themeClasses.textMuted}>
                    {selectedPairEntry.isOverriddenByCustom ? (
                      <>
                        基本設定 (<span className="font-mono">{selectedPairEntry.baseVal}</span>) を OpenType カスタム値 (
                        <strong className="font-mono">{selectedPairEntry.effectiveVal}</strong>) が上書き中です。
                      </>
                    ) : (
                      <>
                        OpenType GPOS カスタムペア (<strong className="font-mono">{selectedPairEntry.effectiveVal}</strong>) として登録されています。
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleUpdateKerningValue(selectedPairEntry.effectiveVal)}
                    className={`px-2.5 py-1 rounded-md text-[10px] font-bold shrink-0 cursor-pointer ${themeClasses.accentBtn}`}
                  >
                    基本設定へ同期
                  </button>
                </div>
              )}

            {!isSelectedPairRegistered &&
              !hasEffectivePairValue &&
              recommendedPresetValue !== null &&
              canAdjustSelectedPair && (
                <div
                  className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-2 text-[11px] ${themeClasses.cardBg} ${themeClasses.border}`}
                >
                  <span className={themeClasses.textMuted}>
                    まだ登録されていません（プリセット推奨値:{' '}
                    <strong className="font-mono">
                      {recommendedPresetValue > 0
                        ? `+${recommendedPresetValue}`
                        : recommendedPresetValue}
                    </strong>
                    ）
                  </span>
                  <button
                    type="button"
                    onClick={() => handleUpdateKerningValue(recommendedPresetValue)}
                    className={`px-2.5 py-1 rounded-md text-[10px] font-bold shrink-0 cursor-pointer ${themeClasses.accentBtn}`}
                  >
                    推奨値を適用
                  </button>
                </div>
              )}

            {/* Value Slider */}
            <SliderRow
              label="カーニング変位値 (フォント単位)"
              value={Number.isFinite(currentPairValue) ? currentPairValue : 0}
              min={kernSliderMin}
              max={kernSliderMax}
              step={kernSliderStep}
              unit=" U"
              disabled={!canAdjustSelectedPair}
              formatValue={(v) => (v > 0 ? `+${v}` : `${v}`)}
              onInteractionStart={beginSliderHistorySession}
              onChange={(v) => handleUpdateKerningValue(v)}
              showNumberInput
              allowNumberInputOutOfRange
              hint={
                `${kernSliderMin} (詰める) ・ 0 (基準) ・ +${kernSliderMax} (広げる)` +
                (isPairValueOutOfRange
                  ? `。現在の値 ${currentPairValue} はスライダー範囲外です。数値入力では範囲外の値もそのまま編集できます。`
                  : '')
              }
              theme={theme}
              themeClasses={themeClasses}
            />

            {/* Visual Pair Comparison */}
            <KerningPairComparisonBox
              themeClasses={themeClasses}
              isLight={isLight}
              emScale={emScale}
              baselineY={baselineY}
              pairGlyphs={pairGlyphs}
              currentPairValue={currentPairValue}
              canAdjustSelectedPair={canAdjustSelectedPair}
              pairComparisonLayout={pairComparisonLayout}
              pairCompareSvgRef={pairCompareSvgRef}
              handleRightGlyphPointerDown={handleRightGlyphPointerDown}
            />
          </div>
        </ModalSection>

        {/* Live Sample Sentence Testing */}
        <KerningSampleTestSection
          theme={theme}
          themeClasses={themeClasses}
          isLight={isLight}
          upm={upm}
          emScale={emScale}
          baselineY={baselineY}
          sampleText={sampleText}
          setSampleText={setSampleText}
          sampleLayout={sampleLayout}
        />
      </div>
    </div>
  );
};
