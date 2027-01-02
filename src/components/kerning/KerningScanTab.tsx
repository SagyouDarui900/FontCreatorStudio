import React from 'react';
import { ScanSearch, CheckCircle2, AlertTriangle, X } from 'lucide-react';
import { FontProject } from '../../types';
import { KerningScanCandidate } from '../../utils/autoKerningScanner';
import { FontWorkerProgress } from '../../workers/fontWorkerClient';
import { contoursToSvgPath, normalizeGlyphContoursWinding } from '../../utils/path';
import { resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import { ModalSection } from '../modals/ModalSection';
import { SliderRow } from '../modals/SliderRow';

export interface KerningScanTabProps {
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  isLight: boolean;
  upm: number;
  emScale: number;
  project: FontProject;
  scanTargetGapPct: number;
  setScanTargetGapPct: React.Dispatch<React.SetStateAction<number>>;
  scanThresholdUnits: number;
  setScanThresholdUnits: React.Dispatch<React.SetStateAction<number>>;
  scanFilter: 'all' | 'tight' | 'wide' | 'unregistered';
  setScanFilter: React.Dispatch<React.SetStateAction<'all' | 'tight' | 'wide' | 'unregistered'>>;
  scanCandidates: KerningScanCandidate[];
  filteredScanCandidates: KerningScanCandidate[];
  scanSelectedKeys: Set<string>;
  setScanSelectedKeys: React.Dispatch<React.SetStateAction<Set<string>>>;
  isAutoScanning: boolean;
  autoScanProgress: FontWorkerProgress | null;
  onAbortScan: () => void;
  onRefreshScan: () => void;
  handleApplySelectedScanCandidates: () => void;
  onSelectPairForFineTune: (pairKey: string) => void;
}

export const KerningScanTab: React.FC<KerningScanTabProps> = ({
  theme,
  themeClasses,
  isLight,
  upm,
  emScale,
  project,
  scanTargetGapPct,
  setScanTargetGapPct,
  scanThresholdUnits,
  setScanThresholdUnits,
  scanFilter,
  setScanFilter,
  scanCandidates,
  filteredScanCandidates,
  scanSelectedKeys,
  setScanSelectedKeys,
  isAutoScanning,
  autoScanProgress,
  onAbortScan,
  onRefreshScan,
  handleApplySelectedScanCandidates,
  onSelectPairForFineTune,
}) => {
  return (
    <div className="flex flex-col gap-4">
      <ModalSection
        title="光学ギャップ・衝突スキャン設定"
        badge={
          <button
            type="button"
            onClick={onRefreshScan}
            className={`ml-auto px-2.5 py-1 text-[11px] font-bold rounded-lg border flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          >
            <ScanSearch className="w-3.5 h-3.5" />
            <span>再スキャン</span>
          </button>
        }
        theme={theme}
        themeClasses={themeClasses}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SliderRow
            label="目標最小ギャップ (対 UPM 比)"
            value={scanTargetGapPct}
            min={2}
            max={14}
            step={1}
            unit="%"
            formatValue={(v) => `${v}% (${Math.round((upm * v) / 100)}U)`}
            onChange={(v) => setScanTargetGapPct(v)}
            theme={theme}
            themeClasses={themeClasses}
          />
          <SliderRow
            label="検出閾値（推奨補正の絶対値）"
            value={scanThresholdUnits}
            min={Math.max(5, Math.round(10 * emScale))}
            max={Math.round(100 * emScale)}
            step={Math.max(1, Math.round(5 * emScale))}
            unit="U"
            formatValue={(v) => `${v}U 以上`}
            onChange={(v) => setScanThresholdUnits(v)}
            theme={theme}
            themeClasses={themeClasses}
          />
        </div>

        <div className={`mt-3 pt-3 border-t flex flex-wrap items-center justify-between gap-2 ${themeClasses.border}`}>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {(
              [
                { id: 'all', label: `すべて (${scanCandidates.length})` },
                {
                  id: 'tight',
                  label: `衝突・詰まり (${scanCandidates.filter((c) => c.issue === 'collision' || c.issue === 'too_tight').length})`,
                },
                {
                  id: 'wide',
                  label: `空きすぎ (${scanCandidates.filter((c) => c.issue === 'too_wide').length})`,
                },
                {
                  id: 'unregistered',
                  label: `未登録のみ (${scanCandidates.filter((c) => !c.isRegistered).length})`,
                },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setScanFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                  scanFilter === f.id
                    ? `${themeClasses.activeTool} border-transparent`
                    : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setScanSelectedKeys(new Set(filteredScanCandidates.map((c) => c.pairKey)))
              }
              disabled={filteredScanCandidates.length === 0}
              className={`px-2 py-1 text-[10.5px] rounded border font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              表示中を全選択
            </button>
            <button
              type="button"
              onClick={() => setScanSelectedKeys(new Set())}
              disabled={scanSelectedKeys.size === 0}
              className={`px-2 py-1 text-[10.5px] rounded border font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              解除
            </button>
            <button
              type="button"
              onClick={handleApplySelectedScanCandidates}
              disabled={filteredScanCandidates.filter((c) => scanSelectedKeys.has(c.pairKey)).length === 0}
              className={`px-3 py-1.5 text-[11px] font-bold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap ${themeClasses.accentBtn}`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span className="tabular-nums">
                選択ペアを一括登録 ({filteredScanCandidates.filter((c) => scanSelectedKeys.has(c.pairKey)).length}件)
              </span>
            </button>
          </div>
        </div>
      </ModalSection>

      <ModalSection
        title="検出されたペア候補"
        badge={
          <span className={`ml-auto text-[10.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
            {isAutoScanning
              ? `スキャン中 (${autoScanProgress?.percent ?? 0}%)`
              : `${filteredScanCandidates.length} 件ヒット`}
          </span>
        }
        theme={theme}
        themeClasses={themeClasses}
      >
        {isAutoScanning && autoScanProgress && (
          <div
            className={`mb-3 p-2.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
            role="status"
            aria-live="polite"
          >
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center justify-between font-mono text-[11px] gap-2">
                <span className="font-bold truncate">{autoScanProgress.stage}</span>
                <span className="shrink-0 tabular-nums">{autoScanProgress.percent}%</span>
              </div>
              <div className="w-full h-1.5 rounded-sm bg-black/15 dark:bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-[var(--fcs-selection-color)] transition-[width] duration-150"
                  style={{ width: `${Math.max(0, Math.min(100, autoScanProgress.percent))}%` }}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={onAbortScan}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} text-rose-500`}
            >
              <X className="w-3.5 h-3.5" />
              <span>中断</span>
            </button>
          </div>
        )}
        {filteredScanCandidates.length === 0 ? (
          <div className={`py-8 text-center text-xs ${themeClasses.textMuted}`}>
            {isAutoScanning
              ? '光学的ペアギャップを解析しています...'
              : `現在の作図済み文字の中で閾値 (${scanThresholdUnits}U) を超える衝突や過剰な隙間は検出されませんでした。`}
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[380px] overflow-y-auto pr-1 space-y-1.5">
            {filteredScanCandidates.map((cand) => {
              const checked = scanSelectedKeys.has(cand.pairKey);
              const leftGlyph = project.glyphs[cand.leftCode];
              const rightGlyph = project.glyphs[cand.rightCode];
              const leftContours = leftGlyph
                ? resolveGlyphContoursForTools(leftGlyph, project.metadata, project.pixelFontSettings)
                : [];
              const rightContours = rightGlyph
                ? resolveGlyphContoursForTools(rightGlyph, project.metadata, project.pixelFontSettings)
                : [];
              const leftAdv =
                leftGlyph?.advanceWidth && leftGlyph.advanceWidth > 0 ? leftGlyph.advanceWidth : upm;
              const rightAdv =
                rightGlyph?.advanceWidth && rightGlyph.advanceWidth > 0 ? rightGlyph.advanceWidth : upm;
              const totalVbW = Math.max(upm * 1.5, leftAdv + cand.suggestedKern + rightAdv + 40 * emScale);
              const isCollision = cand.issue === 'collision';
              const isTight = cand.issue === 'too_tight';

              return (
                <div
                  key={cand.pairKey}
                  className={`p-2 rounded-lg border flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 text-xs transition-colors ${themeClasses.cardBg} ${themeClasses.border}`}
                >
                  <label className="flex items-center gap-2.5 cursor-pointer min-w-0 shrink-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setScanSelectedKeys((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(cand.pairKey);
                          else next.delete(cand.pairKey);
                          return next;
                        });
                      }}
                      className="rounded accent-[var(--fcs-selection-color)] w-4 h-4 shrink-0"
                    />
                    <div className="w-16 text-center font-mono text-sm font-bold tracking-widest shrink-0">
                      {cand.leftChar} {cand.rightChar}
                    </div>
                  </label>

                  {/* Mini Preview SVG */}
                  <div className={`w-24 h-10 rounded border flex items-center justify-center shrink-0 overflow-hidden ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                    <svg viewBox={`0 0 ${totalVbW} ${upm}`} className="w-full h-full">
                      <path
                        d={contoursToSvgPath(normalizeGlyphContoursWinding(leftContours))}
                        fill={isLight ? '#1c1917' : '#34d399'}
                        fillRule="nonzero"
                      />
                      <g transform={`translate(${leftAdv}, 0)`} opacity={0.22}>
                        <path
                          d={contoursToSvgPath(normalizeGlyphContoursWinding(rightContours))}
                          fill={isLight ? '#78716c' : '#94a3b8'}
                          fillRule="nonzero"
                        />
                      </g>
                      <g transform={`translate(${leftAdv + cand.suggestedKern}, 0)`}>
                        <path
                          d={contoursToSvgPath(normalizeGlyphContoursWinding(rightContours))}
                          fill={isCollision ? '#f59e0b' : isLight ? '#1c1917' : '#34d399'}
                          fillRule="nonzero"
                        />
                      </g>
                    </svg>
                  </div>

                  {/* Gap & Suggested Metrics */}
                  <div className="flex-1 min-w-[160px] flex flex-col gap-0.5 text-[11px]">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                          isCollision
                            ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                            : isTight
                              ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                              : `${themeClasses.accentBadge}`
                        }`}
                      >
                        {isCollision && <AlertTriangle className="w-3 h-3 shrink-0" />}
                        <span>
                          {isCollision ? '衝突警告' : isTight ? '詰まりすぎ' : '空きすぎ'}
                        </span>
                      </span>
                      <span className={`font-mono text-[10px] tabular-nums ${themeClasses.textMuted}`}>
                        {cand.isRegistered
                          ? `登録済 (${cand.existingKern > 0 ? `+${cand.existingKern}` : cand.existingKern})`
                          : '未登録'}
                      </span>
                    </div>
                    <div className={`font-mono tabular-nums text-[10.5px] ${themeClasses.textMuted}`}>
                      現在最小間隔: <strong className={themeClasses.textPrimary}>{cand.currentMinGap}U</strong>
                      {' / '}基準最小: {cand.rawMinGap}U
                    </div>
                  </div>

                  {/* Suggested Kern + Jump button */}
                  <div className="flex items-center gap-2 shrink-0 ml-auto">
                    <div className="text-right font-mono tabular-nums">
                      <div className={`text-[10px] ${themeClasses.textMuted}`}>推奨補正値</div>
                      <div className={`text-xs font-bold ${themeClasses.accentText}`}>
                        {cand.suggestedKern > 0 ? `+${cand.suggestedKern}` : cand.suggestedKern} U
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectPairForFineTune(cand.pairKey)}
                      className={`px-2 py-1 rounded border text-[10.5px] font-semibold cursor-pointer whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                    >
                      微調整
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </ModalSection>
    </div>
  );
};
