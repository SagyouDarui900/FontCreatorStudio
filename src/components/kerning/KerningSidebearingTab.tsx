import React from 'react';
import { CheckCircle2, Info } from 'lucide-react';
import { GlyphData, PathContour } from '../../types';
import {
  SidebearingBatchOptions,
  SidebearingChangeDetail,
  batchAdjustSidebearings,
} from '../../utils/metricsHelper';
import {
  contoursToSvgPath,
  getContoursBoundingBox,
  normalizeGlyphContoursWinding,
} from '../../utils/path';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import { ModalSection } from '../modals/ModalSection';
import { SliderRow } from '../modals/SliderRow';

export interface KerningSidebearingTabProps {
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  isLight: boolean;
  upm: number;
  emScale: number;
  baselineY: number;
  sbScope: SidebearingBatchOptions['scope'];
  setSbScope: React.Dispatch<React.SetStateAction<SidebearingBatchOptions['scope']>>;
  ivsVariantCount: number;
  includeIvsInSidebearings: boolean;
  setIncludeIvsInSidebearings: React.Dispatch<React.SetStateAction<boolean>>;
  sbMode: SidebearingBatchOptions['mode'];
  setSbMode: React.Dispatch<React.SetStateAction<SidebearingBatchOptions['mode']>>;
  sbLsb: number;
  setSbLsb: React.Dispatch<React.SetStateAction<number>>;
  sbRsb: number;
  setSbRsb: React.Dispatch<React.SetStateAction<number>>;
  sbTargetAdvance: number;
  setSbTargetAdvance: React.Dispatch<React.SetStateAction<number>>;
  sbOffsetDelta: number;
  setSbOffsetDelta: React.Dispatch<React.SetStateAction<number>>;
  sbPreviewChar: string;
  setSbPreviewChar: React.Dispatch<React.SetStateAction<string>>;
  sbPreviewGlyph: GlyphData | null;
  sbPreviewContours: PathContour[];
  sbPreviewOptions?: SidebearingBatchOptions;
  availablePreviewChars?: string[];
  sbLastSummary: SidebearingChangeDetail[];
  handleExecuteSidebearingBatch: () => void;
}

export const KerningSidebearingTab: React.FC<KerningSidebearingTabProps> = ({
  theme,
  themeClasses,
  isLight,
  upm,
  emScale,
  baselineY,
  sbScope,
  setSbScope,
  ivsVariantCount,
  includeIvsInSidebearings,
  setIncludeIvsInSidebearings,
  sbMode,
  setSbMode,
  sbLsb,
  setSbLsb,
  sbRsb,
  setSbRsb,
  sbTargetAdvance,
  setSbTargetAdvance,
  sbOffsetDelta,
  setSbOffsetDelta,
  sbPreviewChar,
  setSbPreviewChar,
  sbPreviewGlyph,
  sbPreviewContours,
  sbPreviewOptions,
  availablePreviewChars,
  sbLastSummary,
  handleExecuteSidebearingBatch,
}) => {
  const previewChars =
    availablePreviewChars && availablePreviewChars.length > 0
      ? availablePreviewChars
      : ['あ', 'い', 'か', '漢', '字', 'A', '1'];

  const isPixelOnlyPreview = Boolean(
    sbPreviewGlyph &&
      !(sbPreviewGlyph.contours || []).some((c) => c.nodes && c.nodes.length > 0) &&
      sbPreviewContours.length > 0
  );

  const currentBbox =
    sbPreviewContours.length > 0 ? getContoursBoundingBox(sbPreviewContours) : null;
  const currentLsb =
    currentBbox && currentBbox.width > 0
      ? Math.round(currentBbox.minX)
      : (sbPreviewGlyph?.lsb ?? Math.round(upm * 0.05));
  const currentAdvance = sbPreviewGlyph?.advanceWidth || upm;

  const pendingPreview = (() => {
    if (!sbPreviewGlyph || !sbPreviewOptions || sbPreviewContours.length === 0) return null;
    const code = sbPreviewChar.codePointAt(0);
    if (!code) return null;
    const previewRes = batchAdjustSidebearings(
      { [code]: sbPreviewGlyph },
      { ...sbPreviewOptions, scope: 'all' }
    );
    const nextGlyph = previewRes.updatedGlyphs[code];
    if (!nextGlyph || nextGlyph === sbPreviewGlyph) return null;
    const hasVector = (nextGlyph.contours || []).some((c) => c.nodes && c.nodes.length > 0);
    const nextContours = hasVector ? nextGlyph.contours : sbPreviewContours;
    const nextBbox = nextContours.length > 0 ? getContoursBoundingBox(nextContours) : null;
    const nextLsb =
      hasVector && nextBbox && nextBbox.width > 0
        ? Math.round(nextBbox.minX)
        : (nextGlyph.lsb ?? currentLsb);
    return {
      contours: nextContours,
      lsb: nextLsb,
      advanceWidth: nextGlyph.advanceWidth || currentAdvance,
      hasVector,
    };
  })();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left Controls */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        {/* Scope Selection */}
        <ModalSection
          title="調整対象の文字カテゴリ"
          step={1}
          theme={theme}
          themeClasses={themeClasses}
        >
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', name: '全グリフ一括' },
                { id: 'hiragana', name: 'ひらがな' },
                { id: 'katakana', name: 'カタカナ' },
                { id: 'kanji', name: '漢字' },
                { id: 'latin', name: '英数字' },
                { id: 'symbols', name: '記号・約物' },
              ] as const
            ).map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setSbScope(sc.id)}
                className={`px-3 py-1.5 text-xs rounded-lg font-bold border transition-colors cursor-pointer ${
                  sbScope === sc.id
                    ? `${themeClasses.activeTool} border-transparent`
                    : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                }`}
              >
                {sc.name}
              </button>
            ))}
          </div>
          {ivsVariantCount > 0 && (
            <label className="mt-2.5 pt-2 border-t flex items-center gap-2 text-[11px] cursor-pointer select-none border-stone-200/70 dark:border-[var(--fcs-border)]">
              <input
                type="checkbox"
                checked={includeIvsInSidebearings}
                onChange={(e) => setIncludeIvsInSidebearings(e.target.checked)}
                className="rounded accent-[var(--fcs-selection-color)] w-3.5 h-3.5"
              />
              <span>IVS 異体字 ({ivsVariantCount}件) も対象カテゴリに合わせて一括調整する</span>
            </label>
          )}
        </ModalSection>

        {/* Adjustment Mode Card */}
        <ModalSection
          title="サイドベアリング調整モード"
          step={2}
          theme={theme}
          themeClasses={themeClasses}
        >
          <div className="flex flex-col gap-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {(
                [
                  {
                    id: 'center',
                    title: '① 左右余白均等センタリング',
                    desc: '字面枠の中央に文字を配置（LSB = RSB）',
                  },
                  {
                    id: 'proportional',
                    title: '② プロポーショナル化',
                    desc: '指定の左右余白で文字幅に合わせて送り幅を再計算',
                  },
                  {
                    id: 'uniform-advance',
                    title: '③ 送り幅統一（全角/半角）',
                    desc: `全角${upm}pxや半角${Math.round(upm / 2)}px等に送り幅を固定`,
                  },
                  {
                    id: 'offset-lsb',
                    title: '④ 左余白(LSB)の加減算',
                    desc: '文字の左余白を一律に左右へシフト',
                  },
                  {
                    id: 'offset-rsb',
                    title: '⑤ 右余白(RSB)の加減算',
                    desc: '送り幅を増減して右側の余白を一律調整',
                  },
                  {
                    id: 'smart-auto',
                    title: '⑥ スマート自動スペーシング',
                    desc: '和文は全角中央揃え、欧文は光学余白を自動設定',
                  },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSbMode(m.id)}
                  className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    sbMode === m.id
                      ? `${themeClasses.activeTool} border-transparent`
                      : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                  }`}
                >
                  <div className="text-xs font-bold">{m.title}</div>
                  <div
                    className={`text-[10px] mt-0.5 ${
                      sbMode === m.id ? 'opacity-85' : themeClasses.textMuted
                    }`}
                  >
                    {m.desc}
                  </div>
                </button>
              ))}
            </div>

            {/* Mode Specific Inputs */}
            {sbMode === 'proportional' && (
              <div className={`grid grid-cols-2 gap-3 pt-2 border-t text-xs ${themeClasses.border}`}>
                <div>
                  <span className={`block mb-1 ${themeClasses.textMuted}`}>
                    目標 左余白 (LSB):
                  </span>
                  <input
                    type="number"
                    value={Number.isFinite(sbLsb) ? sbLsb : Math.round(60 * emScale)}
                    onChange={(e) => {
                      const parsed = Number(e.target.value);
                      setSbLsb(Number.isFinite(parsed) ? parsed : 0);
                    }}
                    className={`w-full p-1.5 font-mono font-bold rounded border ${themeClasses.cardBg} ${themeClasses.border}`}
                  />
                </div>
                <div>
                  <span className={`block mb-1 ${themeClasses.textMuted}`}>
                    目標 右余白 (RSB):
                  </span>
                  <input
                    type="number"
                    value={Number.isFinite(sbRsb) ? sbRsb : Math.round(60 * emScale)}
                    onChange={(e) => {
                      const parsed = Number(e.target.value);
                      setSbRsb(Number.isFinite(parsed) ? parsed : 0);
                    }}
                    className={`w-full p-1.5 font-mono font-bold rounded border ${themeClasses.cardBg} ${themeClasses.border}`}
                  />
                </div>
              </div>
            )}

            {sbMode === 'uniform-advance' && (
              <div className={`pt-2 border-t text-xs ${themeClasses.border}`}>
                <span className={`block mb-1 ${themeClasses.textMuted}`}>
                  送り幅 (Advance Width):
                </span>
                <div className="flex items-center gap-2 max-sm:flex-wrap">
                  <input
                    type="number"
                    step={Math.max(1, Math.round(50 * emScale))}
                    value={Number.isFinite(sbTargetAdvance) ? sbTargetAdvance : upm}
                    onChange={(e) => {
                      const parsed = Number(e.target.value);
                      setSbTargetAdvance(Number.isFinite(parsed) ? parsed : upm);
                    }}
                    className={`w-32 p-1.5 font-mono font-bold rounded border ${themeClasses.cardBg} ${themeClasses.border}`}
                  />
                  <button
                    type="button"
                    onClick={() => setSbTargetAdvance(upm)}
                    className={`px-2 py-1 text-[11px] rounded border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    全角 ({upm})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSbTargetAdvance(Math.round(upm / 2))}
                    className={`px-2 py-1 text-[11px] rounded border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    半角 ({Math.round(upm / 2)})
                  </button>
                </div>
              </div>
            )}

            {(sbMode === 'offset-lsb' || sbMode === 'offset-rsb') && (
              <div className={`pt-2 border-t text-xs ${themeClasses.border}`}>
                <SliderRow
                  label="オフセットシフト値"
                  value={Number.isFinite(sbOffsetDelta) ? sbOffsetDelta : 0}
                  min={Math.round(-150 * emScale)}
                  max={Math.round(150 * emScale)}
                  step={Math.max(1, Math.round(5 * emScale))}
                  unit=" U"
                  formatValue={(v) => (v > 0 ? `+${v}` : `${v}`)}
                  onChange={(v) => setSbOffsetDelta(v)}
                  showNumberInput
                  theme={theme}
                  themeClasses={themeClasses}
                />
              </div>
            )}
          </div>
        </ModalSection>

        {/* Preview Char Selector */}
        <div
          className={`p-3 rounded-xl border flex items-center justify-between text-xs max-sm:flex-wrap max-sm:gap-2 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        >
          <span className={`font-bold ${themeClasses.textMuted}`}>
            プレビューする文字:
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {previewChars.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setSbPreviewChar(c)}
                className={`w-10 h-10 sm:w-7 sm:h-7 rounded border text-xs font-bold transition-colors cursor-pointer ${
                  sbPreviewChar === c
                    ? `${themeClasses.activeTool} border-transparent`
                    : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right Sidebearing Preview */}
      <div className="lg:col-span-5 flex flex-col gap-3">
        <ModalSection
          title="余白・送り幅プレビュー"
          badge={
            <span className={`ml-auto font-mono text-xs ${themeClasses.textMuted}`}>
              「{sbPreviewChar}」
            </span>
          }
          theme={theme}
          themeClasses={themeClasses}
        >
          <div className="flex flex-col items-center">
            <div
              className={`w-full max-w-[320px] sm:max-w-[256px] aspect-square relative rounded-lg border flex items-center justify-center overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
            >
              {/* Visual Sidebearing Margins */}
              <div className="absolute inset-0 pointer-events-none opacity-20">
                <div className="absolute left-1/2 top-0 bottom-0 w-px border-r border-dashed border-current" />
                <div className="absolute top-1/2 left-0 right-0 h-px border-b border-dashed border-current" />
              </div>

              {sbPreviewGlyph && sbPreviewContours.length > 0 ? (
                <svg viewBox={`0 0 ${upm} ${upm}`} className="w-full h-full">
                  <line
                    x1={0}
                    y1={baselineY}
                    x2={upm}
                    y2={baselineY}
                    stroke="#dc2626"
                    strokeWidth={2 * emScale}
                    opacity={0.7}
                  />
                  {/* Current state guides (faded when a pending change is previewed) */}
                  <line
                    x1={currentLsb}
                    y1={0}
                    x2={currentLsb}
                    y2={upm}
                    stroke="#0284c7"
                    strokeWidth={2 * emScale}
                    strokeDasharray={`${2 * emScale} ${3 * emScale}`}
                    opacity={pendingPreview ? 0.35 : 1}
                  />
                  <line
                    x1={currentAdvance}
                    y1={0}
                    x2={currentAdvance}
                    y2={upm}
                    stroke="#ea580c"
                    strokeWidth={2 * emScale}
                    strokeDasharray={`${6 * emScale} ${3 * emScale}`}
                    opacity={pendingPreview ? 0.35 : 1}
                  />
                  {/* Original outline (ghost when shifted) */}
                  <path
                    d={contoursToSvgPath(normalizeGlyphContoursWinding(sbPreviewContours))}
                    fill={isLight ? '#1c1917' : '#34d399'}
                    fillRule="nonzero"
                    opacity={pendingPreview && pendingPreview.hasVector ? 0.25 : 1}
                  />
                  {/* Pending after-batch preview */}
                  {pendingPreview && (
                    <>
                      <line
                        x1={pendingPreview.lsb}
                        y1={0}
                        x2={pendingPreview.lsb}
                        y2={upm}
                        stroke="#0284c7"
                        strokeWidth={2.5 * emScale}
                      />
                      <line
                        x1={pendingPreview.advanceWidth}
                        y1={0}
                        x2={pendingPreview.advanceWidth}
                        y2={upm}
                        stroke="#ea580c"
                        strokeWidth={2.5 * emScale}
                      />
                      {pendingPreview.hasVector && (
                        <path
                          d={contoursToSvgPath(normalizeGlyphContoursWinding(pendingPreview.contours))}
                          fill={isLight ? '#1c1917' : '#34d399'}
                          fillRule="nonzero"
                        />
                      )}
                    </>
                  )}
                </svg>
              ) : (
                <div className={`text-center p-4 text-xs ${themeClasses.textMuted}`}>
                  文字「{sbPreviewChar}」がまだ作図されていません
                </div>
              )}
            </div>

            {sbPreviewGlyph && sbPreviewContours.length > 0 && (
              <div className={`mt-2 font-mono text-[10px] tabular-nums text-center ${themeClasses.textMuted}`}>
                LSB: {currentLsb}
                {pendingPreview && pendingPreview.lsb !== currentLsb ? ` → ${pendingPreview.lsb}` : ''}
                {' / '}送り幅: {currentAdvance}
                {pendingPreview && pendingPreview.advanceWidth !== currentAdvance
                  ? ` → ${pendingPreview.advanceWidth}`
                  : ''}
                {' U'}
              </div>
            )}

            {isPixelOnlyPreview && (
              <div className="mt-1.5 text-[10px] text-center text-amber-600 dark:text-amber-400">
                ドット専用グリフはドット位置を保持し、LSB・送り幅の数値のみ更新されます
              </div>
            )}

            <div
              className={`mt-1.5 text-[10px] text-center flex items-center gap-1 ${themeClasses.textMuted}`}
            >
              <Info className={`w-3 h-3 shrink-0 ${themeClasses.accentText}`} />
              <span>左の青線: LSB / 右の橙線: 送り幅 / 横実線: ベースライン（薄い線は変更前）</span>
            </div>
          </div>
        </ModalSection>

        {/* Batch Execute Button */}
        <button
          type="button"
          onClick={handleExecuteSidebearingBatch}
          className={`w-full py-2.5 px-4 min-h-[44px] sm:min-h-0 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${themeClasses.accentBtn}`}
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>選択カテゴリのサイドベアリングを一括調整</span>
        </button>

        {sbLastSummary.length > 0 && (
          <div
            className={`p-2.5 rounded-xl border text-[11px] space-y-1.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
          >
            <div className="flex items-center justify-between font-bold">
              <span>直近の変更サマリー</span>
              <span className="font-mono tabular-nums">{sbLastSummary.length}文字</span>
            </div>
            <div className="max-h-28 overflow-y-auto space-y-1 font-mono text-[10px] tabular-nums">
              {sbLastSummary.slice(0, 8).map((item) => (
                <div key={item.ivsKey ?? String(item.unicode)} className="flex items-center justify-between gap-2">
                  <span className="font-sans font-bold">{item.char}</span>
                  <span className={themeClasses.textMuted}>
                    LSB {item.prevLsb}→{item.newLsb} / 幅 {item.prevAdvance}→{item.newAdvance}
                  </span>
                </div>
              ))}
              {sbLastSummary.length > 8 && (
                <div className={`text-right ${themeClasses.textMuted}`}>
                  …他 {sbLastSummary.length - 8} 文字
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
