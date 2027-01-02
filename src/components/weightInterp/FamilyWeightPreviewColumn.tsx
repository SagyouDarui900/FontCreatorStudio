import React from 'react';
import { GlyphData, PathContour } from '../../types';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import {
  contoursToSvgPath,
  getSafeGlyphViewBox,
  groupContoursForRendering,
} from '../../utils/path';
import { ModalSection } from '../modals/ModalSection';
import type { SampleTextGlyphPathItem } from './FamilyWeightTab';

export interface FamilyWeightPreviewColumnProps {
  theme: ThemeMode;
  isLight: boolean;
  themeClasses: ThemeClasses;
  upm: number;
  emScale: number;
  baselineY: number;
  currentGlyph: GlyphData | null;
  quickGlyphs: GlyphData[];
  setPreviewUnicode: (u: number) => void;
  previewOriginalContours: PathContour[];
  previewModifiedContours: PathContour[];
  showOriginalOverlay: boolean;
  setShowOriginalOverlay: (v: boolean) => void;
  weightDelta: number;
  useProportionalSampleWidth: boolean;
  setUseProportionalSampleWidth: React.Dispatch<React.SetStateAction<boolean>>;
  previewSampleText: string;
  setPreviewSampleText: (v: string) => void;
  sampleTextGlyphPaths: SampleTextGlyphPathItem[];
  onSelectGlyphForEdit?: (unicode: number) => void;
}

export const FamilyWeightPreviewColumn: React.FC<FamilyWeightPreviewColumnProps> = ({
  theme,
  isLight,
  themeClasses,
  upm,
  emScale,
  baselineY,
  currentGlyph,
  quickGlyphs,
  setPreviewUnicode,
  previewOriginalContours,
  previewModifiedContours,
  showOriginalOverlay,
  setShowOriginalOverlay,
  weightDelta,
  useProportionalSampleWidth,
  setUseProportionalSampleWidth,
  previewSampleText,
  setPreviewSampleText,
  sampleTextGlyphPaths,
  onSelectGlyphForEdit,
}) => (
  <div className="lg:col-span-5 lg:sticky lg:top-0 space-y-2.5">
    <ModalSection
      title="単文字ベクタープレビュー"
      badge={
        <span
          className={`ml-auto px-2 py-0.5 rounded-md font-mono text-xs font-bold border shrink-0 ${themeClasses.accentBadge}`}
        >
          「{currentGlyph?.char || 'あ'}」
        </span>
      }
      theme={theme}
      themeClasses={themeClasses}
    >
      <div className="space-y-2">
        {quickGlyphs.length > 1 && (
          <div className="flex items-center justify-between text-[11px] gap-2">
            <span className={`text-[10px] font-medium shrink-0 ${themeClasses.textMuted}`}>
              確認文字:
            </span>
            <div className="flex items-center gap-1.5 sm:gap-1 overflow-x-auto custom-scrollbar pb-0.5">
              {quickGlyphs.map((g) => (
                <button
                  key={g.unicode}
                  type="button"
                  onClick={() => setPreviewUnicode(g.unicode)}
                  className={`w-10 h-10 sm:w-8 sm:h-8 rounded-lg sm:rounded-md text-xs font-bold shrink-0 border transition-colors cursor-pointer flex items-center justify-center ${
                    currentGlyph?.unicode === g.unicode
                      ? themeClasses.accentBtn
                      : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`
                  }`}
                >
                  {g.char}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* SVG Stage */}
        <div
          className={`relative w-full aspect-square max-w-[230px] mx-auto rounded-xl border flex items-center justify-center overflow-hidden shadow-none ${themeClasses.canvasOuterBg} ${themeClasses.border}`}
        >
          <svg
            viewBox={getSafeGlyphViewBox(
              [...previewOriginalContours, ...previewModifiedContours],
              upm
            )}
            className="w-full h-full p-2 pointer-events-none"
          >
            <rect
              x={0}
              y={0}
              width={upm}
              height={upm}
              fill="none"
              stroke="#94a3b8"
              strokeDasharray={`${6 * emScale} ${6 * emScale}`}
              strokeWidth={5 * emScale}
              opacity={0.3}
            />
            <line
              x1={0}
              y1={upm / 2}
              x2={upm}
              y2={upm / 2}
              stroke="#38bdf8"
              strokeDasharray={`${6 * emScale} ${6 * emScale}`}
              strokeWidth={3 * emScale}
              opacity={0.35}
            />
            <line
              x1={upm / 2}
              y1={0}
              x2={upm / 2}
              y2={upm}
              stroke="#38bdf8"
              strokeDasharray={`${6 * emScale} ${6 * emScale}`}
              strokeWidth={3 * emScale}
              opacity={0.35}
            />
            <line
              x1={0}
              y1={baselineY}
              x2={upm}
              y2={baselineY}
              stroke="#f87171"
              strokeDasharray={`${8 * emScale} ${8 * emScale}`}
              strokeWidth={4 * emScale}
              opacity={0.45}
            />

            {showOriginalOverlay && previewOriginalContours.length > 0 && (
              <path
                d={contoursToSvgPath(previewOriginalContours)}
                fill="none"
                stroke={isLight ? '#94a3b8' : '#64748b'}
                strokeWidth={2 * emScale}
                strokeDasharray={`${5 * emScale} ${4 * emScale}`}
                opacity={0.8}
              />
            )}

            {previewModifiedContours.length > 0 &&
              groupContoursForRendering(previewModifiedContours).map((group) => (
                <path
                  key={group.id}
                  d={group.d}
                  fill={isLight ? '#0f172a' : '#ecfdf5'}
                  fillRule={group.fillRule}
                  stroke={isLight ? '#059669' : '#34d399'}
                  strokeWidth={1 * emScale}
                />
              ))}
          </svg>

          <div className="absolute top-2 left-2 flex items-center gap-1.5 text-[9px] font-mono pointer-events-none">
            {showOriginalOverlay && (
              <span
                className={`px-1.5 py-0.5 rounded font-bold border ${themeClasses.cardBg} ${themeClasses.textMuted} ${themeClasses.border}`}
              >
                - - 元形状
              </span>
            )}
            <span
              className={`px-1.5 py-0.5 rounded font-bold border ${themeClasses.accentBadge}`}
            >
              ■ {weightDelta > 0 ? `+${weightDelta}px` : `${weightDelta}px`}
            </span>
          </div>

          <div className="absolute bottom-2 right-2 text-[10px] font-mono opacity-70">
            頂点: {previewModifiedContours.reduce((acc, c) => acc + (c.nodes?.length || 0), 0)}点
          </div>

          {previewOriginalContours.length === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-4 text-center">
              <p className="text-xs font-bold">プレビューできる輪郭がありません</p>
              <p className={`text-[11px] leading-relaxed jp-wrap ${themeClasses.textMuted}`}>
                {currentGlyph
                  ? `「${currentGlyph.char}」はまだ作成されていません。輪郭のある文字を選択してください。`
                  : 'プレビュー対象の文字がありません。文字を作成してから確認してください。'}
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between text-xs pt-1">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showOriginalOverlay}
              onChange={(e) => setShowOriginalOverlay(e.target.checked)}
              className="rounded accent-[var(--fcs-selection-color)] w-4 h-4"
            />
            <span className="text-[11px] font-medium opacity-85">元形状（点線）を重ねて比較</span>
          </label>
        </div>
      </div>
    </ModalSection>

    {/* Live Sample Text Preview Bar */}
    <ModalSection
      title="文章プレビュー (ライブレンダリング)"
      badge={
        <div className="ml-auto flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setUseProportionalSampleWidth((v) => !v)}
            className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
              useProportionalSampleWidth
                ? themeClasses.accentBadge
                : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`
            }`}
          >
            {useProportionalSampleWidth ? '実送り幅表示' : '36px固定幅'}
          </button>
          <span className={`text-[10px] font-mono ${themeClasses.textMuted}`}>
            クリックで編集
          </span>
        </div>
      }
      theme={theme}
      themeClasses={themeClasses}
    >
      <div className="space-y-2">
        <input
          type="text"
          value={previewSampleText}
          onChange={(e) => setPreviewSampleText(e.target.value)}
          placeholder="サンプル文字列を入力..."
          className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-medium outline-hidden ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        />

        <div
          className={`p-2.5 rounded-xl border flex items-center gap-1 overflow-x-auto min-h-[58px] ${themeClasses.cardBg} ${themeClasses.border}`}
        >
          {sampleTextGlyphPaths.map((item, idx) => {
            const renderWidthPx = useProportionalSampleWidth
              ? Math.max(12, Math.round((item.advanceWidth / upm) * 36))
              : 36;
            return (
              <button
                key={`${item.char}-${idx}`}
                type="button"
                disabled={!item.unicode}
                onClick={() => {
                  if (!item.unicode) return;
                  if (onSelectGlyphForEdit) {
                    onSelectGlyphForEdit(item.unicode);
                  } else if (item.hasGlyph) {
                    setPreviewUnicode(item.unicode);
                  }
                }}
                title={
                  item.unicode
                    ? onSelectGlyphForEdit
                      ? `「${item.char}」をエディタで直接編集`
                      : `「${item.char}」をプレビュー`
                    : undefined
                }
                className={`shrink-0 flex flex-col items-center rounded-lg p-0.5 transition-colors cursor-pointer ${themeClasses.activeToolHover} disabled:cursor-default`}
              >
                {item.hasGlyph ? (
                  <svg
                    viewBox={item.viewBox}
                    width={renderWidthPx}
                    height={36}
                    className="pointer-events-none"
                  >
                    {item.groups.map((group) => (
                      <path
                        key={group.id}
                        d={group.d}
                        fill="currentColor"
                        fillRule={group.fillRule}
                      />
                    ))}
                  </svg>
                ) : (
                  <div className={`w-9 h-9 flex items-center justify-center font-bold text-sm border border-dashed rounded ${themeClasses.border} opacity-40`}>
                    {item.char}
                  </div>
                )}
                <span className={`text-[8px] font-mono opacity-50`}>{item.char}</span>
              </button>
            );
          })}
        </div>

        <p className={`text-[10.5px] leading-snug jp-wrap ${themeClasses.textMuted}`}>
          {useProportionalSampleWidth
            ? '※ 各文字の送り幅 (advanceWidth) に比例した幅で並べています。'
            : '※ 各文字を幅 36px で並べているため、表示上の間隔は実際の送り幅と異なります。'}
        </p>
      </div>
    </ModalSection>
  </div>
);
