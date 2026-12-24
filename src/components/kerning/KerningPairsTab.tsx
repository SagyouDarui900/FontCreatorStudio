import React, { useState } from 'react';
import { Trash2, Sparkles, Search, ChevronDown, ChevronUp } from 'lucide-react';
import { FontProject } from '../../types';
import { KERNING_PRESET_GROUPS } from '../../utils/metricsHelper';
import { contoursToSvgPath, normalizeGlyphContoursWinding } from '../../utils/path';
import {
  disableCustomKerningPairs,
  kerningRecordToCodePairMap,
} from '../../utils/kerningPairs';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import { ModalSection } from '../modals/ModalSection';
import { ModalAlert } from '../modals/ModalAlert';
import { SliderRow } from '../modals/SliderRow';
import {
  PairComparisonLayout,
  PairGlyphsInfo,
  RegisteredPairEntry,
  SampleLayout,
  formatPairKeyDisplay,
} from './kerningModalHelpers';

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
  const [isMobilePresetsOpen, setIsMobilePresetsOpen] = useState(false);
  const [isMobileAddPairOpen, setIsMobileAddPairOpen] = useState(false);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left Column: Preset Groups & Pair List */}
      <div className="lg:col-span-5 flex flex-col gap-4">
        {/* Preset Fast Loader */}
        <ModalSection
          title="標準カーニング一括プリセット"
          badge={
            <button
              type="button"
              onClick={handleAutoKernAllPairs}
              className={`ml-auto px-2.5 py-1 sm:px-2 sm:py-0.5 text-[10px] font-bold rounded-lg flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${themeClasses.accentBtn}`}
              title="作図済みグリフの光学プロファイルからペアカーニングを自動計算"
            >
              <Sparkles className="w-3 h-3" />
              <span>自動カーニング</span>
            </button>
          }
          theme={theme}
          themeClasses={themeClasses}
        >
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => setIsMobilePresetsOpen((v) => !v)}
              aria-expanded={isMobilePresetsOpen}
              className={`lg:hidden w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
            >
              <span>一括プリセット一覧（{KERNING_PRESET_GROUPS.length}件）</span>
              {isMobilePresetsOpen ? (
                <ChevronUp className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" />
              )}
            </button>
            <div className={`${isMobilePresetsOpen ? 'flex' : 'hidden lg:flex'} flex-col gap-2`}>
              <label className="flex items-center gap-1.5 text-[10.5px] cursor-pointer select-none opacity-85">
                <input
                  type="checkbox"
                  checked={autoKernOverwrite}
                  onChange={(e) => setAutoKernOverwrite(e.target.checked)}
                  className="rounded accent-emerald-600 w-3.5 h-3.5"
                />
                <span>自動計算時に既存の調整済みペアも上書きする</span>
              </label>
              {setAutoKernTargetGap && setAutoKernMinDelta && (
                <div className={`grid grid-cols-2 gap-1.5 p-2 rounded-lg border text-[10.5px] ${themeClasses.cardBg} ${themeClasses.border}`}>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className={themeClasses.textMuted}>目標字間</span>
                      <span className="font-mono font-bold tabular-nums">
                        {autoKernTargetGap ?? Math.round(40 * emScale)}U
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {[
                        { label: '狭', val: Math.round(20 * emScale) },
                        { label: '標準', val: Math.round(40 * emScale) },
                        { label: '広', val: Math.round(70 * emScale) },
                      ].map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => setAutoKernTargetGap(p.val)}
                          className={`flex-1 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                            (autoKernTargetGap ?? Math.round(40 * emScale)) === p.val
                              ? themeClasses.accentBtn
                              : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className={themeClasses.textMuted}>微小誤差除外</span>
                      <span className="font-mono font-bold tabular-nums">
                        ±{autoKernMinDelta ?? Math.round(15 * emScale)}U
                      </span>
                    </div>
                    <input
                      type="number"
                      aria-label="自動カーニング微小誤差除外"
                      min={0}
                      max={Math.round(80 * emScale)}
                      step={Math.max(1, Math.round(5 * emScale))}
                      value={autoKernMinDelta ?? Math.round(15 * emScale)}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (Number.isFinite(n)) {
                          setAutoKernMinDelta(
                            Math.max(0, Math.min(Math.round(80 * emScale), n))
                          );
                        }
                      }}
                      className={`w-full px-1.5 py-0.5 rounded border text-[11px] font-mono font-bold text-center tabular-nums ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                    />
                  </div>
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                {KERNING_PRESET_GROUPS.map((group) => (
                  <div
                    key={group.id}
                    className={`p-2 rounded-lg border flex items-center justify-between gap-2 text-xs transition-colors ${themeClasses.cardBg} ${themeClasses.border}`}
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="font-bold text-[11px]">{group.name}</span>
                      <span className={`text-[10px] ${themeClasses.textMuted}`}>
                        {group.description}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleApplyPresetGroup(group)}
                      className={`px-3 py-1.5 sm:px-2.5 sm:py-1 text-[10px] font-bold rounded-lg shrink-0 transition-colors cursor-pointer ${themeClasses.accentBtn}`}
                    >
                      一括登録
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </ModalSection>

        {/* Custom Pair Input */}
        <ModalSection
          title="自由なペアを追加"
          badge={
            <button
              type="button"
              onClick={() => setIsMobileAddPairOpen((v) => !v)}
              aria-expanded={isMobileAddPairOpen}
              className={`lg:hidden ml-auto px-2 py-0.5 rounded-md border text-[10px] font-bold flex items-center gap-0.5 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
            >
              <span>{isMobileAddPairOpen ? '閉じる' : '開く'}</span>
              {isMobileAddPairOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          }
          theme={theme}
          themeClasses={themeClasses}
        >
          <div className={`${isMobileAddPairOpen ? 'grid' : 'hidden lg:grid'} grid-cols-[1fr_auto_1fr_1.3fr] sm:flex items-center gap-2 text-xs`}>
            <input
              type="text"
              maxLength={2}
              placeholder="左 (A)"
              value={customLeft ?? ''}
              onChange={(e) => setCustomLeft(e.target.value)}
              className={`w-full sm:w-16 p-2 sm:p-1.5 rounded-lg border text-center font-bold ${themeClasses.cardBg} ${themeClasses.border}`}
            />
            <span className={`font-bold ${themeClasses.textMuted}`}>+</span>
            <input
              type="text"
              maxLength={2}
              placeholder="右 (V)"
              value={customRight ?? ''}
              onChange={(e) => setCustomRight(e.target.value)}
              className={`w-full sm:w-16 p-2 sm:p-1.5 rounded-lg border text-center font-bold ${themeClasses.cardBg} ${themeClasses.border}`}
            />
            <input
              type="number"
              step={Math.max(1, Math.round(10 * emScale))}
              placeholder={String(Math.round(-100 * emScale))}
              value={Number.isFinite(customValue) ? customValue : 0}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                setCustomValue(Number.isFinite(parsed) ? parsed : 0);
              }}
              className={`w-full sm:w-20 p-2 sm:p-1.5 rounded-lg border text-center font-mono font-bold ${themeClasses.cardBg} ${themeClasses.border}`}
            />
            <button
              type="button"
              onClick={handleAddCustomPair}
              className={`col-span-4 sm:col-span-1 sm:flex-1 py-2 sm:py-1.5 px-3 rounded-lg font-bold text-xs transition-colors cursor-pointer ${themeClasses.accentBtn}`}
            >
              追加
            </button>
          </div>
        </ModalSection>

        {/* Registered Pairs List */}
        <div
          className={`p-3 rounded-xl border flex-1 flex flex-col min-h-48 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        >
          <div
            className={`flex items-center justify-between text-[11px] font-bold mb-2 ${themeClasses.textMuted}`}
          >
            <span>登録済みペア一覧 ({registeredPairEntries.length} 件):</span>
            {Object.keys(kerningPairs).length > 0 &&
              (isConfirmingClearAll ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      commitKerningHistory();
                      updateProject((prev) => {
                        const deletedCodePairs = new Set(
                          kerningRecordToCodePairMap(prev.kerning).keys()
                        );
                        const nextCustomPairs = disableCustomKerningPairs(
                          prev.openTypeFeatures?.customKerningPairs,
                          deletedCodePairs
                        );
                        return {
                          ...prev,
                          kerning: {},
                          ...(nextCustomPairs && prev.openTypeFeatures
                            ? {
                                openTypeFeatures: {
                                  ...prev.openTypeFeatures,
                                  customKerningPairs: nextCustomPairs,
                                },
                              }
                            : {}),
                          updatedAt: Date.now(),
                        };
                      });
                      onMetricsChanged?.('kerning');
                      setIsConfirmingClearAll(false);
                      notify(
                        '基本ペアをすべて削除しました（クラスルール・GPOS専用ペアは保持されます）',
                        'info'
                      );
                    }}
                    className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] hover:bg-rose-700 transition-colors cursor-pointer"
                  >
                    本当に全削除
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsConfirmingClearAll(false)}
                    className={`px-1.5 py-0.5 rounded border text-[10px] transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`}
                  >
                    キャンセル
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsConfirmingClearAll(true)}
                  className="text-[10px] text-red-500 hover:text-red-700 transition-colors cursor-pointer"
                >
                  全削除
                </button>
              ))}
          </div>
          {registeredPairEntries.length > 0 && (
            <div className="relative mb-2">
              <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${themeClasses.textMuted}`} />
              <input
                type="search"
                value={pairSearchQuery}
                onChange={(e) => setPairSearchQuery(e.target.value)}
                placeholder="登録ペアを検索（文字 / U+）"
                aria-label="登録済みカーニングペアを検索"
                className={`w-full pl-8 pr-2.5 py-1 rounded-md border text-[11px] outline-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
              />
            </div>
          )}
          <div className="flex-1 overflow-y-auto max-h-56 flex flex-col gap-1 pr-1">
            {registeredPairEntries.length === 0 ? (
              <div className={`text-center p-6 text-xs ${themeClasses.textMuted}`}>
                上のプリセットから一括登録するか、自由な文字ペアを追加してください
              </div>
            ) : filteredRegisteredPairs.length === 0 ? (
              <div className={`text-center p-4 text-xs ${themeClasses.textMuted}`}>
                検索条件に一致するペアがありません
              </div>
            ) : (
              filteredRegisteredPairs.map((entry) => {
                const { pairKey, effectiveVal, isCustomOnly, isOverriddenByCustom } = entry;
                const isActive =
                  selectedPairKey === pairKey || matchedRegisteredKey === pairKey;
                return (
                  <div
                    key={pairKey}
                    className={`rounded border flex items-center justify-between text-xs transition-colors ${
                      isActive
                        ? `${themeClasses.activeTool} border-transparent`
                        : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedPairKey(pairKey)}
                      className="flex-1 min-w-0 p-2 flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <span className="font-mono text-sm tracking-widest truncate">
                        {formatPairKeyDisplay(pairKey)}
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {entry.classVal !== undefined && (
                          <span
                            className={`px-1 py-0.5 rounded text-[9px] font-bold border ${
                              isActive
                                ? 'bg-white/20 border-white/30 text-white'
                                : themeClasses.cardBg
                            }`}
                            title={`クラスルール (${entry.classVal > 0 ? `+${entry.classVal}` : entry.classVal}) を個別値で上書き中`}
                          >
                            例外
                          </span>
                        )}
                        {(isCustomOnly || isOverriddenByCustom) && (
                          <span
                            className={`px-1 py-0.5 rounded text-[9px] font-bold border ${
                              isActive
                                ? 'bg-white/20 border-white/30 text-white'
                                : themeClasses.accentBadge
                            }`}
                            title={
                              isCustomOnly
                                ? 'OpenType GPOS カスタムペアのみに登録'
                                : 'OpenType GPOS カスタム値が基本設定を上書きしています'
                            }
                          >
                            {isCustomOnly ? 'GPOS' : 'GPOS上書き'}
                          </span>
                        )}
                        <span className="font-mono font-bold text-xs tabular-nums">
                          {effectiveVal > 0 ? `+${effectiveVal}` : `${effectiveVal}`}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemovePair(pairKey, isCustomOnly)}
                      className={`p-2 hover:text-red-600 transition-colors cursor-pointer shrink-0 ${
                        isActive ? 'opacity-80 hover:opacity-100' : themeClasses.textMuted
                      }`}
                      title={isCustomOnly ? 'GPOSカスタムペアを無効化' : 'ペアを削除'}
                      aria-label={`${formatPairKeyDisplay(pairKey)} を削除`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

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
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[11px] font-bold ${themeClasses.textMuted}`}>
                  字間比較プレビュー（上: カーニングなし / 下: 適用後・右文字を左右ドラッグ可）:
                </span>
              </div>

              {/* Compare Container */}
              <div
                className={`grid grid-rows-2 gap-2 p-3 rounded-lg border overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
              >
                {/* Row 1: Without Kerning */}
                <div
                  className={`flex items-center gap-3 border-b pb-2 min-w-0 ${themeClasses.border}`}
                >
                  <span className={`text-[10px] w-16 shrink-0 tabular-nums ${themeClasses.textMuted}`}>
                    通常(±0)
                  </span>
                  <div className="h-16 min-w-0 flex-1 flex items-center relative overflow-hidden">
                    <svg
                      viewBox={pairComparisonLayout.viewBox}
                      className="w-full h-16"
                      preserveAspectRatio="xMinYMid meet"
                    >
                      <line
                        x1={pairComparisonLayout.vbX}
                        y1={baselineY}
                        x2={pairComparisonLayout.vbX + pairComparisonLayout.vbWidth}
                        y2={baselineY}
                        stroke="#f87171"
                        strokeWidth={2 * emScale}
                        strokeDasharray={`${6 * emScale} ${6 * emScale}`}
                        opacity={0.55}
                      />
                      <line
                        x1={pairComparisonLayout.leftAdvance}
                        y1={pairComparisonLayout.vbY}
                        x2={pairComparisonLayout.leftAdvance}
                        y2={pairComparisonLayout.vbY + pairComparisonLayout.vbHeight}
                        stroke="#06b6d4"
                        strokeWidth={2 * emScale}
                        strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                        opacity={0.65}
                      />
                      {pairGlyphs.leftContours.length > 0 && (
                        <path
                          d={contoursToSvgPath(
                            normalizeGlyphContoursWinding(pairGlyphs.leftContours)
                          )}
                          fill={isLight ? '#57534e' : '#6ee7b7'}
                          fillRule="nonzero"
                          opacity={0.7}
                        />
                      )}
                      {pairGlyphs.rightContours.length > 0 && (
                        <g transform={`translate(${pairComparisonLayout.rightBaseX}, 0)`}>
                          <path
                            d={contoursToSvgPath(
                              normalizeGlyphContoursWinding(pairGlyphs.rightContours)
                            )}
                            fill={isLight ? '#57534e' : '#6ee7b7'}
                            fillRule="nonzero"
                            opacity={0.7}
                          />
                        </g>
                      )}
                    </svg>
                  </div>
                </div>

                {/* Row 2: With Kerning */}
                <div className="flex items-center gap-3 pt-1 min-w-0">
                  <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 w-16 shrink-0 tabular-nums">
                    {currentPairValue > 0 ? `+${currentPairValue}` : currentPairValue} 適用
                  </span>
                  <div className="h-16 min-w-0 flex-1 flex items-center relative overflow-hidden">
                    <svg
                      ref={pairCompareSvgRef}
                      viewBox={pairComparisonLayout.viewBox}
                      className="w-full h-16 select-none"
                      preserveAspectRatio="xMinYMid meet"
                    >
                      <line
                        x1={pairComparisonLayout.vbX}
                        y1={baselineY}
                        x2={pairComparisonLayout.vbX + pairComparisonLayout.vbWidth}
                        y2={baselineY}
                        stroke="#f87171"
                        strokeWidth={2 * emScale}
                        strokeDasharray={`${6 * emScale} ${6 * emScale}`}
                        opacity={0.6}
                      />
                      <line
                        x1={pairComparisonLayout.leftAdvance}
                        y1={pairComparisonLayout.vbY}
                        x2={pairComparisonLayout.leftAdvance}
                        y2={pairComparisonLayout.vbY + pairComparisonLayout.vbHeight}
                        stroke="#06b6d4"
                        strokeWidth={2 * emScale}
                        strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                        opacity={0.65}
                      />
                      {pairGlyphs.leftContours.length > 0 && (
                        <path
                          d={contoursToSvgPath(
                            normalizeGlyphContoursWinding(pairGlyphs.leftContours)
                          )}
                          fill={isLight ? '#1c1917' : '#34d399'}
                          fillRule="nonzero"
                        />
                      )}
                      {pairGlyphs.rightContours.length > 0 && (
                        <g
                          transform={`translate(${pairComparisonLayout.rightKernX}, 0)`}
                          onPointerDown={handleRightGlyphPointerDown}
                          className={canAdjustSelectedPair ? 'cursor-ew-resize' : undefined}
                        >
                          <path
                            d={contoursToSvgPath(
                              normalizeGlyphContoursWinding(pairGlyphs.rightContours)
                            )}
                            fill={isLight ? '#1c1917' : '#34d399'}
                            fillRule="nonzero"
                          />
                        </g>
                      )}
                    </svg>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </ModalSection>

        {/* Live Sample Sentence Testing */}
        <ModalSection
          title="リアルタイム組版テスト"
          badge={
            <span className={`ml-auto text-[10px] shrink-0 ${themeClasses.textMuted}`}>
              文字を入力してテストできます
            </span>
          }
          theme={theme}
          themeClasses={themeClasses}
        >
          <div className="flex flex-col gap-2">
            <input
              type="text"
              value={sampleText ?? ''}
              onChange={(e) => setSampleText(e.target.value)}
              className={`w-full p-2 text-xs rounded border ${themeClasses.cardBg} ${themeClasses.border}`}
              placeholder="テスト組版テキスト"
            />

            {/* Render Sample Canvas */}
            <div
              className={`p-4 rounded border min-h-20 flex items-center overflow-x-auto ${themeClasses.cardBg} ${themeClasses.border}`}
            >
              <div className="flex items-center h-20 shrink-0">
                <svg
                  viewBox={`0 0 ${sampleLayout.totalWidth} ${upm}`}
                  className="h-20 overflow-visible"
                  style={{
                    width: `${Math.max(240, Math.round((sampleLayout.totalWidth / upm) * 72))}px`,
                  }}
                >
                  <line
                    x1={0}
                    y1={baselineY}
                    x2={sampleLayout.totalWidth}
                    y2={baselineY}
                    stroke="#f87171"
                    strokeWidth={2 * emScale}
                    strokeDasharray={`${6 * emScale} ${6 * emScale}`}
                    opacity={0.45}
                  />
                  {sampleLayout.items.map(({ idx, contours, currentAdvance, x }) => {
                    if (!contours || contours.length === 0) {
                      return (
                        <g key={idx} transform={`translate(${x}, 0)`}>
                          <rect
                            x={Math.round(50 * emScale)}
                            y={Math.round(100 * emScale)}
                            width={Math.max(10, currentAdvance - Math.round(100 * emScale))}
                            height={Math.round(800 * emScale)}
                            fill="none"
                            stroke={isLight ? '#e5e7eb' : '#223126'}
                            strokeDasharray={`${20 * emScale} ${20 * emScale}`}
                          />
                        </g>
                      );
                    }

                    return (
                      <g key={idx} transform={`translate(${x}, 0)`}>
                        <path
                          d={contoursToSvgPath(normalizeGlyphContoursWinding(contours))}
                          fill={isLight ? '#1c1917' : '#34d399'}
                          fillRule="nonzero"
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          </div>
        </ModalSection>
      </div>
    </div>
  );
};
