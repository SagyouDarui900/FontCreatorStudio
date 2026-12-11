import React from 'react';
import { GlyphData, PathContour } from '../../types';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import {
  analyzeMasterCompatibility,
  contoursToSvgPath,
  getSafeGlyphViewBox,
  groupContoursForRendering,
} from '../../utils/path';
import { ModalAlert } from '../modals/ModalAlert';
import { ModalSection } from '../modals/ModalSection';
import { SliderRow } from '../modals/SliderRow';

export type MasterCompatibilityReport = ReturnType<typeof analyzeMasterCompatibility>;

export interface MasterCompatStatus {
  kind: 'empty' | 'same' | 'mismatch' | 'resampled' | 'alignable' | 'exact';
  label: string;
}

export interface MasterMorphTabProps {
  theme: ThemeMode;
  isLight: boolean;
  themeClasses: ThemeClasses;
  upm: number;
  emScale: number;
  nonEmptyGlyphs: GlyphData[];
  allGlyphs: Record<number, GlyphData>;
  resolveGlyphContours: (g?: GlyphData | null) => PathContour[];
  masterSearchQuery: string;
  setMasterSearchQuery: (q: string) => void;
  masterAUnicode: number;
  setMasterAUnicode: (u: number) => void;
  masterBUnicode: number;
  setMasterBUnicode: (u: number) => void;
  showAllMasterThumbs: boolean;
  setShowAllMasterThumbs: React.Dispatch<React.SetStateAction<boolean>>;
  thumbAssignTarget: 'A' | 'B';
  setThumbAssignTarget: (target: 'A' | 'B') => void;
  glyphA?: GlyphData;
  glyphB?: GlyphData;
  glyphAContours: PathContour[];
  glyphBContours: PathContour[];
  masterCompatReport: MasterCompatibilityReport | null;
  masterCompatStatus: MasterCompatStatus;
  onAutoAlignMasterB: () => void;
  interpFactor: number;
  setInterpFactor: (val: number) => void;
  masterInterpContours: PathContour[];
}

export const MasterMorphTab: React.FC<MasterMorphTabProps> = ({
  theme,
  isLight,
  themeClasses,
  upm,
  emScale,
  nonEmptyGlyphs,
  allGlyphs,
  resolveGlyphContours,
  masterSearchQuery,
  setMasterSearchQuery,
  masterAUnicode,
  setMasterAUnicode,
  masterBUnicode,
  setMasterBUnicode,
  showAllMasterThumbs,
  setShowAllMasterThumbs,
  thumbAssignTarget,
  setThumbAssignTarget,
  glyphA,
  glyphB,
  glyphAContours,
  glyphBContours,
  masterCompatReport,
  masterCompatStatus,
  onAutoAlignMasterB,
  interpFactor,
  setInterpFactor,
  masterInterpContours,
}) => {
  const baseList =
    nonEmptyGlyphs.length > 0
      ? nonEmptyGlyphs
      : (Object.values(allGlyphs || {}) as GlyphData[]);
  const q = masterSearchQuery.trim().toLowerCase();
  const filteredList = q
    ? baseList.filter(
        (g) =>
          g.char.toLowerCase().includes(q) ||
          g.unicode.toString(16).toLowerCase().includes(q)
      )
    : baseList;
  const ensureIncluded = (selectedU: number) => {
    if (filteredList.some((g) => g.unicode === selectedU)) return filteredList;
    const found = baseList.find((g) => g.unicode === selectedU);
    return found ? [found, ...filteredList] : filteredList;
  };
  const listA = ensureIncluded(masterAUnicode);
  const listB = ensureIncluded(masterBUnicode);
  const mismatchedWithACount =
    glyphAContours.length > 0
      ? nonEmptyGlyphs.filter(
          (g) => resolveGlyphContours(g).length !== glyphAContours.length
        ).length
      : 0;
  const visibleThumbs = showAllMasterThumbs ? filteredList : filteredList.slice(0, 12);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Column: 2 Master Glyphs Selector + Interpolation Factor Slider */}
      <div className="lg:col-span-6 space-y-3">
        <ModalSection
          title="補間マスターグリフの選択"
          theme={theme}
          themeClasses={themeClasses}
        >
          <div className="space-y-3">
            <input
              type="text"
              value={masterSearchQuery}
              onChange={(e) => setMasterSearchQuery(e.target.value)}
              placeholder="マスター候補を文字・コードで絞り込み..."
              className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
            />

            <div className="space-y-2.5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {/* Master A */}
                <div className={`p-2.5 rounded-xl border space-y-1.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <div className="flex items-center gap-2">
                    <div className={`w-7 h-7 rounded border flex items-center justify-center shrink-0 ${themeClasses.cardBg} ${themeClasses.border}`}>
                      {glyphAContours.length > 0 && (
                        <svg viewBox={getSafeGlyphViewBox(glyphAContours, upm)} className="w-5 h-5">
                          {groupContoursForRendering(glyphAContours).map((grp) => (
                            <path key={grp.id} d={grp.d} fill="#0284c7" fillRule={grp.fillRule} />
                          ))}
                        </svg>
                      )}
                    </div>
                    <label className="text-xs font-bold block text-sky-600 dark:text-sky-400">
                      マスター A (始点 0%)
                    </label>
                  </div>
                  <select
                    value={masterAUnicode}
                    onChange={(e) => setMasterAUnicode(Number(e.target.value))}
                    className={`w-full p-2 rounded-lg border text-xs font-bold outline-hidden ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                  >
                    {listA.map((g) => (
                      <option key={g.unicode} value={g.unicode}>
                        {g.char || `U+${g.unicode.toString(16).toUpperCase()}`} ({resolveGlyphContours(g).length}輪郭)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Master B */}
                <div className={`p-2.5 rounded-xl border space-y-1.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <div className="flex items-center gap-2">
                    <div className={`w-7 h-7 rounded border flex items-center justify-center shrink-0 ${themeClasses.cardBg} ${themeClasses.border}`}>
                      {glyphBContours.length > 0 && (
                        <svg viewBox={getSafeGlyphViewBox(glyphBContours, upm)} className="w-5 h-5">
                          {groupContoursForRendering(glyphBContours).map((grp) => (
                            <path key={grp.id} d={grp.d} fill="#e11d48" fillRule={grp.fillRule} />
                          ))}
                        </svg>
                      )}
                    </div>
                    <label className="text-xs font-bold block text-rose-600 dark:text-rose-400">
                      マスター B (終点 100%)
                    </label>
                  </div>
                  <select
                    value={masterBUnicode}
                    onChange={(e) => setMasterBUnicode(Number(e.target.value))}
                    className={`w-full p-2 rounded-lg border text-xs font-bold outline-hidden ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                  >
                    {listB.map((g) => (
                      <option key={g.unicode} value={g.unicode}>
                        {g.char || `U+${g.unicode.toString(16).toUpperCase()}`} ({resolveGlyphContours(g).length}輪郭)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {filteredList.length > 0 && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <div className="flex items-center gap-1">
                      <span className={themeClasses.textMuted}>サムネ設定先:</span>
                      <button
                        type="button"
                        onClick={() => setThumbAssignTarget('A')}
                        className={`px-1.5 py-0.5 rounded border font-bold cursor-pointer ${
                          thumbAssignTarget === 'A'
                            ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                            : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`
                        }`}
                      >
                        マスター A
                      </button>
                      <button
                        type="button"
                        onClick={() => setThumbAssignTarget('B')}
                        className={`px-1.5 py-0.5 rounded border font-bold cursor-pointer ${
                          thumbAssignTarget === 'B'
                            ? 'border-rose-500 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                            : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`
                        }`}
                      >
                        マスター B
                      </button>
                    </div>
                    {filteredList.length > 12 && (
                      <button
                        type="button"
                        onClick={() => setShowAllMasterThumbs((v) => !v)}
                        className={`font-bold underline cursor-pointer ${themeClasses.accentText}`}
                      >
                        {showAllMasterThumbs ? '12件に絞る' : `すべて表示 (${filteredList.length})`}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                    {visibleThumbs.map((g) => {
                      const contours = resolveGlyphContours(g);
                      const isA = g.unicode === masterAUnicode;
                      const isB = g.unicode === masterBUnicode;
                      return (
                        <button
                          key={`thumb-${g.unicode}`}
                          type="button"
                          onClick={() => {
                            if (thumbAssignTarget === 'A') {
                              if (isB) return;
                              setMasterAUnicode(g.unicode);
                            } else {
                              if (isA) return;
                              setMasterBUnicode(g.unicode);
                            }
                          }}
                          title={`${g.char || `U+${g.unicode.toString(16).toUpperCase()}`} (${contours.length}輪郭) をマスター ${thumbAssignTarget} に設定`}
                          className={`w-8 h-8 rounded-lg border shrink-0 flex items-center justify-center cursor-pointer ${
                            isA
                              ? 'border-sky-500 bg-sky-500/15'
                              : isB
                                ? 'border-rose-500 bg-rose-500/15'
                                : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                          }`}
                        >
                          <svg viewBox={getSafeGlyphViewBox(contours, upm)} className="w-6 h-6 pointer-events-none">
                            {groupContoursForRendering(contours).map((grp) => (
                              <path
                                key={grp.id}
                                d={grp.d}
                                fill="currentColor"
                                fillRule={grp.fillRule}
                              />
                            ))}
                          </svg>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {mismatchedWithACount > 0 && (
                <p className={`text-[10.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                  ※ マスター A ({glyphAContours.length}輪郭) と輪郭数が異なる候補が全{nonEmptyGlyphs.length}字中 {mismatchedWithACount}字あります（不一致同士ではフォールバック切替になります）。
                </p>
              )}
            </div>

            <ModalAlert
              tone={
                masterCompatStatus.kind === 'mismatch' ||
                masterCompatStatus.kind === 'same' ||
                masterCompatStatus.kind === 'alignable'
                  ? 'warning'
                  : masterCompatStatus.kind === 'empty'
                    ? 'info'
                    : 'success'
              }
              title={masterCompatStatus.label}
              theme={theme}
            />

            {masterCompatReport && masterCompatReport.contourDetails.length > 0 && (
              <div className={`rounded-xl border p-2.5 space-y-2 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] font-bold ${themeClasses.textPrimary}`}>
                    輪郭別互換性チェック（A: {masterCompatReport.contourCountA} / B: {masterCompatReport.contourCountB}）
                  </span>
                  {masterCompatReport.alignable && (
                    <button
                      type="button"
                      onClick={onAutoAlignMasterB}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${themeClasses.accentBadge}`}
                    >
                      開始点・向きを自動揃える
                    </button>
                  )}
                </div>
                <div className="max-h-32 overflow-y-auto space-y-1 pr-0.5">
                  {masterCompatReport.contourDetails.map((d) => {
                    const hasHardIssue =
                      d.issues.includes('node_count') || d.issues.includes('closed_mismatch');
                    const hasAlignIssue =
                      !d.windingMatch || d.startShiftSuggested !== 0;
                    return (
                      <div
                        key={`compat-${d.index}`}
                        className={`flex flex-wrap items-center justify-between gap-1.5 px-2 py-1 rounded-lg border text-[10.5px] font-mono tabular-nums ${themeClasses.cardBg} ${themeClasses.border}`}
                      >
                        <span className="font-bold">
                          輪郭 #{d.index + 1} ({d.closedA ? '閉' : '開'}
                          {d.closedA !== d.closedB ? ` / B:${d.closedB ? '閉' : '開'}` : ''})
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className={d.nodesA === d.nodesB ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                            頂点 {d.nodesA}:{d.nodesB}
                          </span>
                          {!d.windingMatch && (
                            <span className="px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-sans font-bold">
                              向き逆
                            </span>
                          )}
                          {d.startShiftSuggested !== 0 && (
                            <span className="px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-sans font-bold">
                              開始点+{d.startShiftSuggested}
                            </span>
                          )}
                          {!hasHardIssue && !hasAlignIssue && (
                            <span className="px-1.5 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-sans font-bold">
                              一致
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </ModalSection>

        <ModalSection
          title="補間ブレンド比率 (t)"
          theme={theme}
          themeClasses={themeClasses}
        >
          <div className="space-y-2.5">
            <SliderRow
              label="ブレンド比率"
              value={Math.round(interpFactor * 100)}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(v) => setInterpFactor(v / 100)}
              theme={theme}
              themeClasses={themeClasses}
            />

            <div className="flex justify-between gap-1.5 pt-0.5">
              {[0, 0.25, 0.5, 0.75, 1.0].map((step) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => setInterpFactor(step)}
                  className={`flex-1 min-h-[44px] sm:min-h-0 py-1.5 text-xs rounded-xl border font-mono tabular-nums transition-colors cursor-pointer ${
                    Math.abs(interpFactor - step) < 0.02
                      ? `${themeClasses.activeTool} font-bold`
                      : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                  }`}
                >
                  {Math.round(step * 100)}%
                </button>
              ))}
            </div>
          </div>
        </ModalSection>
      </div>

      {/* Right Column: Master Morphing Preview Stage */}
      <div className="lg:col-span-6">
        <ModalSection
          title="モーフィング補間プレビュー"
          badge={
            <span className="ml-auto flex flex-wrap gap-2 text-[10px] font-mono">
              <span className="text-sky-600 font-bold">■ Master A ({glyphA?.char || 'A'})</span>
              <span className="text-rose-600 font-bold">■ Master B ({glyphB?.char || 'B'})</span>
              <span className={`${themeClasses.accentText} font-bold`}>■ 補間結果</span>
            </span>
          }
          theme={theme}
          themeClasses={themeClasses}
        >
          <div
            className={`w-full aspect-square max-w-[290px] mx-auto rounded-xl border flex items-center justify-center relative overflow-hidden shadow-none ${themeClasses.canvasOuterBg} ${themeClasses.border}`}
          >
            <svg
              viewBox={getSafeGlyphViewBox(
                [
                  ...glyphAContours,
                  ...glyphBContours,
                  ...masterInterpContours,
                ],
                upm
              )}
              className="w-full h-full p-3 pointer-events-none"
            >
              {glyphAContours.length > 0 && (
                <path
                  d={contoursToSvgPath(glyphAContours)}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth={1.5 * emScale}
                  strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                  opacity={0.45}
                />
              )}
              {glyphBContours.length > 0 && (
                <path
                  d={contoursToSvgPath(glyphBContours)}
                  fill="none"
                  stroke="#f43f5e"
                  strokeWidth={1.5 * emScale}
                  strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                  opacity={0.45}
                />
              )}
              {masterInterpContours.length > 0 &&
                groupContoursForRendering(masterInterpContours).map((group) => (
                  <path
                    key={group.id}
                    d={group.d}
                    fill={isLight ? '#0f172a' : '#ecfdf5'}
                    fillRule={group.fillRule}
                    stroke={isLight ? '#059669' : '#34d399'}
                    strokeWidth={1 * emScale}
                  />
                ))}
              {glyphAContours.map((c, idx) =>
                c.nodes[0] ? (
                  <circle
                    key={`start-a-${idx}`}
                    cx={c.nodes[0].x}
                    cy={c.nodes[0].y}
                    r={10 * emScale}
                    fill="#0284c7"
                    stroke="#ffffff"
                    strokeWidth={2 * emScale}
                    opacity={0.85}
                  />
                ) : null
              )}
              {glyphBContours.map((c, idx) =>
                c.nodes[0] ? (
                  <rect
                    key={`start-b-${idx}`}
                    x={c.nodes[0].x - 8 * emScale}
                    y={c.nodes[0].y - 8 * emScale}
                    width={16 * emScale}
                    height={16 * emScale}
                    fill="#e11d48"
                    stroke="#ffffff"
                    strokeWidth={2 * emScale}
                    opacity={0.85}
                  />
                ) : null
              )}
            </svg>
            {masterCompatStatus.kind === 'mismatch' && (
              <div className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold pointer-events-none">
                フォールバック切替 ({Math.round(interpFactor * 100)}%)
              </div>
            )}
          </div>
        </ModalSection>
      </div>
    </div>
  );
};
