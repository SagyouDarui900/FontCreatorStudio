import React, { useState } from 'react';
import { Trash2, Sparkles, Search, ChevronDown, ChevronUp } from 'lucide-react';
import { FontProject } from '../../types';
import { KERNING_PRESET_GROUPS } from '../../utils/metricsHelper';
import {
  disableCustomKerningPairs,
  kerningRecordToCodePairMap,
} from '../../utils/kerningPairs';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import { ModalSection } from '../modals/ModalSection';
import { RegisteredPairEntry, formatPairKeyDisplay } from './kerningModalHelpers';

export interface KerningPairsLeftColumnProps {
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  emScale: number;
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
  commitKerningHistory: () => void;
  updateProject: (updater: (prev: FontProject) => FontProject) => void;
  onMetricsChanged?: (reason: string) => void;
  notify: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  handleAutoKernAllPairs: () => void;
  handleApplyPresetGroup: (group: (typeof KERNING_PRESET_GROUPS)[0]) => void;
  handleAddCustomPair: () => void;
  handleRemovePair: (key: string, isCustomOnly?: boolean) => void;
}

export const KerningPairsLeftColumn: React.FC<KerningPairsLeftColumnProps> = ({
  theme,
  themeClasses,
  emScale,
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
  commitKerningHistory,
  updateProject,
  onMetricsChanged,
  notify,
  handleAutoKernAllPairs,
  handleApplyPresetGroup,
  handleAddCustomPair,
  handleRemovePair,
}) => {
  const [isMobilePresetsOpen, setIsMobilePresetsOpen] = useState(false);
  const [isMobileAddPairOpen, setIsMobileAddPairOpen] = useState(false);

  return (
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
                className="rounded accent-[var(--fcs-selection-color)] w-3.5 h-3.5"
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
  );
};
