import React from 'react';
import type { ThemeClasses } from '../../types';
import type { ResolvedCanvasMetrics } from '../../utils/font/constants';
import type { analyzeSequenceBalance, computeGlyphBalanceMetrics } from '../../utils/glyphBalance';

export type GlyphBalanceMetricsItem = ReturnType<typeof computeGlyphBalanceMetrics>;
export type SequenceBalanceAnalysisResult = ReturnType<typeof analyzeSequenceBalance>;

export interface GlyphBalanceCompareTabProps {
  themeClasses: ThemeClasses;
  isLight: boolean;
  upm: number;
  emScale: number;
  activeChar: string;
  balanceInput: string;
  onBalanceInputChange: (val: string) => void;
  balanceChars: string[];
  showJizuraFrames: boolean;
  onShowJizuraFramesChange: (val: boolean) => void;
  resolvedMetrics: ResolvedCanvasMetrics;
  balanceMetricsList: GlyphBalanceMetricsItem[];
  balanceAnalysis: SequenceBalanceAnalysisResult;
}

export const GlyphBalanceCompareTab: React.FC<GlyphBalanceCompareTabProps> = ({
  themeClasses,
  isLight,
  upm,
  emScale,
  activeChar,
  balanceInput,
  onBalanceInputChange,
  balanceChars,
  showJizuraFrames,
  onShowJizuraFramesChange,
  resolvedMetrics,
  balanceMetricsList,
  balanceAnalysis,
}) => {
  const slotSize = upm;
  const totalWidth = Math.max(upm, balanceMetricsList.length * slotSize);
  const strokeW = Math.max(1.5, 2 * emScale);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-4 space-y-3">
      {/* Sequence & Presets Bar */}
      <div className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <label htmlFor="balance-sequence-input" className="text-xs font-bold shrink-0">
            比較文字列:
          </label>
          <input
            id="balance-sequence-input"
            type="text"
            value={balanceInput}
            onChange={(e) => onBalanceInputChange(e.target.value)}
            maxLength={16}
            placeholder="例: 永あアAa1"
            className={`w-36 sm:w-44 px-2 py-1 rounded-md border text-xs font-bold outline-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
          />
          {[
            { label: '永あアAa1', value: '永あアAa1' },
            { label: '永愛東あア', value: '永愛東あア' },
            { label: '漢かなAa「」', value: '東あアAa「」' },
          ].map((preset) => (
            <button
              key={preset.value}
              type="button"
              onClick={() => onBalanceInputChange(preset.value)}
              className={`px-2 py-1 rounded-md border text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                balanceInput === preset.value
                  ? `${themeClasses.activeTool} border-transparent`
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
              }`}
            >
              {preset.label}
            </button>
          ))}
          {activeChar && !balanceChars.includes(activeChar) && (
            <button
              type="button"
              onClick={() => onBalanceInputChange(`${activeChar}${balanceInput}`)}
              className={`px-2 py-1 rounded-md border text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${themeClasses.accentBadge}`}
            >
              +{activeChar}を追加
            </button>
          )}
        </div>
        <label className="text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={showJizuraFrames}
            onChange={(e) => onShowJizuraFramesChange(e.target.checked)}
            className="rounded accent-emerald-600"
          />
          <span>漢字94%・かな90%字面目安枠</span>
        </label>
      </div>

      {/* Side-by-side Baseline-Aligned SVG Strip */}
      <div className={`p-3 rounded-lg border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
        <div className="flex items-center justify-between gap-2 mb-2 text-[11px]">
          <span className="font-bold">混植ベースライン・字面比較ビュー</span>
          <span className={`tabular-nums ${themeClasses.textMuted}`}>
            Asc {resolvedMetrics.ascenderY} / Cap {resolvedMetrics.capHeightY} / xH {resolvedMetrics.xHeightY} / Base {resolvedMetrics.baselineY}
          </span>
        </div>
        <div className={`overflow-x-auto rounded-lg border p-2 ${themeClasses.cardBg} ${themeClasses.border}`}>
          <svg
            viewBox={`0 ${Math.round(-upm * 0.05)} ${totalWidth} ${Math.round(upm * 1.1)}`}
            className="w-full min-w-[540px] h-44 sm:h-52"
            aria-label="混植・字面バランス比較ストリップ"
          >
            {/* Shared horizontal typographic guides */}
            <line
              x1={0}
              y1={resolvedMetrics.ascenderY}
              x2={totalWidth}
              y2={resolvedMetrics.ascenderY}
              stroke="#94a3b8"
              strokeWidth={strokeW}
              strokeDasharray={`${6 * emScale} ${6 * emScale}`}
              opacity={0.5}
            />
            <line
              x1={0}
              y1={resolvedMetrics.capHeightY}
              x2={totalWidth}
              y2={resolvedMetrics.capHeightY}
              stroke="#10b981"
              strokeWidth={strokeW}
              strokeDasharray={`${5 * emScale} ${5 * emScale}`}
              opacity={0.55}
            />
            <line
              x1={0}
              y1={resolvedMetrics.xHeightY}
              x2={totalWidth}
              y2={resolvedMetrics.xHeightY}
              stroke="#f59e0b"
              strokeWidth={strokeW}
              strokeDasharray={`${4 * emScale} ${4 * emScale}`}
              opacity={0.55}
            />
            <line
              x1={0}
              y1={resolvedMetrics.baselineY}
              x2={totalWidth}
              y2={resolvedMetrics.baselineY}
              stroke="#ef4444"
              strokeWidth={strokeW * 1.2}
              opacity={0.75}
            />
            <line
              x1={0}
              y1={resolvedMetrics.descenderY}
              x2={totalWidth}
              y2={resolvedMetrics.descenderY}
              stroke="#94a3b8"
              strokeWidth={strokeW}
              strokeDasharray={`${6 * emScale} ${6 * emScale}`}
              opacity={0.45}
            />

            {balanceMetricsList.map((item, idx) => {
              const slotX = idx * slotSize;
              const jizuraRatio = item.script === 'kanji' ? 0.94 : 0.9;
              const frameInset = ((1 - jizuraRatio) / 2) * upm;
              const cogYPos = (item.centerOfGravityYPercent / 100) * upm;
              const isJapanese =
                item.script === 'kanji' ||
                item.script === 'hiragana' ||
                item.script === 'katakana';
              return (
                <g key={`${item.char}-${idx}`} transform={`translate(${slotX}, 0)`}>
                  {/* Em-box outer hairline */}
                  <rect
                    x={0}
                    y={0}
                    width={upm}
                    height={upm}
                    fill="none"
                    stroke={isLight ? '#e7e5e4' : '#25362b'}
                    strokeWidth={strokeW}
                  />
                  {/* Jizura target guide frame for Japanese characters */}
                  {showJizuraFrames && isJapanese && (
                    <rect
                      x={frameInset}
                      y={frameInset}
                      width={upm * jizuraRatio}
                      height={upm * jizuraRatio}
                      fill="none"
                      stroke={item.script === 'kanji' ? '#059669' : '#d97706'}
                      strokeWidth={strokeW}
                      strokeDasharray={`${8 * emScale} ${6 * emScale}`}
                      opacity={0.55}
                    />
                  )}
                  {/* Drawn glyph */}
                  {item.groups.length > 0 ? (
                    <g>
                      {item.groups.map((grp) => (
                        <path
                          key={`${item.char}-${idx}-${grp.id}`}
                          d={grp.d}
                          fill={isLight ? '#1c1917' : '#e2e8f0'}
                          fillRule={grp.fillRule}
                        />
                      ))}
                      {/* Vertical Center-of-Gravity marker */}
                      <line
                        x1={upm * 0.12}
                        y1={cogYPos}
                        x2={upm * 0.88}
                        y2={cogYPos}
                        stroke="#10b981"
                        strokeWidth={strokeW * 1.1}
                        opacity={0.45}
                      />
                    </g>
                  ) : (
                    <text
                      x={upm * 0.5}
                      y={resolvedMetrics.baselineY - upm * 0.12}
                      textAnchor="middle"
                      fontSize={Math.round(upm * 0.62)}
                      fill={isLight ? '#d6d3d1' : '#334155'}
                      opacity={0.55}
                    >
                      {item.char}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Quantitative Jizura & Ink Density Metrics Table */}
      <div className={`rounded-lg border overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className={`border-b text-[11px] ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`}>
              <th className="py-1.5 px-2.5 font-bold">文字</th>
              <th className="py-1.5 px-2.5 font-bold">種別</th>
              <th className="py-1.5 px-2.5 font-bold text-right">幅×高(%)</th>
              <th className="py-1.5 px-2.5 font-bold text-right">字面率</th>
              <th className="py-1.5 px-2.5 font-bold text-right">黒み率</th>
              <th className="py-1.5 px-2.5 font-bold text-right">重心Y</th>
              <th className="py-1.5 px-2.5 font-bold">バランス</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200 dark:divide-[#25362b] tabular-nums">
            {balanceMetricsList.map((item, idx) => {
              const flag = balanceAnalysis.flagsByIndex[idx];
              return (
                <tr key={`${item.char}-row-${idx}`}>
                  <td className="py-1.5 px-2.5 font-bold text-sm">{item.char}</td>
                  <td className={`py-1.5 px-2.5 text-[11px] ${themeClasses.textMuted}`}>
                    {item.scriptLabel}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-mono text-[11px]">
                    {item.contours.length > 0 ? `${item.widthPercent}×${item.heightPercent}` : '—'}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-mono font-semibold">
                    {item.contours.length > 0 ? `${item.jizuraRatioPercent}%` : '未作成'}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-mono font-semibold">
                    {item.contours.length > 0 ? `${item.inkDensityPercent}%` : '—'}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-mono text-[11px]">
                    {item.contours.length > 0 ? `${item.centerOfGravityYPercent}%` : '—'}
                  </td>
                  <td className="py-1.5 px-2.5 text-[11px]">
                    {item.contours.length === 0 ? (
                      <span className={themeClasses.textMuted}>未作字（参考表示）</span>
                    ) : flag === 'heavy' ? (
                      <span className="text-amber-600 dark:text-amber-400 font-bold">黒み強め</span>
                    ) : flag === 'light' ? (
                      <span className="text-amber-600 dark:text-amber-400 font-bold">黒み弱め</span>
                    ) : flag === 'oversize_kana' ? (
                      <span className="text-amber-600 dark:text-amber-400 font-bold">かな字面大きめ</span>
                    ) : (
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">適正</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
