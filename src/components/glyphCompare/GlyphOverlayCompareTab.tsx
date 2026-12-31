import React from 'react';
import { Check, RotateCcw } from 'lucide-react';
import type {
  FontProject,
  GlyphData,
  GlyphOverlaySettings,
  PathContour,
  ThemeClasses,
} from '../../types';
import type { ThemeMode } from '../../utils/theme';
import { isGlyphCompleted } from '../../utils/glyphCompletion';
import type { ResolvedCanvasMetrics } from '../../utils/font/constants';
import type { RenderGroup } from '../../utils/path';
import { SliderRow } from '../modals/SliderRow';
import {
  COLOR_OPTIONS,
  isOverlayRenderMode,
  type DrawnCompareCharEntry,
} from './comparePresets';

export type IvsVariantEntry = NonNullable<FontProject['ivsVariants']>[string];

export interface ActivePreviewData {
  glyph: GlyphData | undefined;
  contours: PathContour[];
  groups: RenderGroup[];
}

export interface RefPreviewData {
  glyph: GlyphData | null | undefined;
  contours: PathContour[];
  groups: RenderGroup[];
  outlinePath: string;
}

export interface GlyphOverlayCompareTabProps {
  project: FontProject;
  activeChar: string;
  resolvedActiveUni: number | undefined;
  activeIvsKey?: string | null;
  overlaySettings: GlyphOverlaySettings;
  onChangeOverlaySettings: React.Dispatch<React.SetStateAction<GlyphOverlaySettings>>;
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  isLight: boolean;
  upm: number;
  emScale: number;
  halfUpm: number;
  offsetRange: number;
  offsetStep: number;
  resolvedMetrics: ResolvedCanvasMetrics;
  safeOverlayViewBox: string;
  refTransform: string;
  previewColor: string;
  previewMode: string;
  activePreviewData: ActivePreviewData;
  refPreviewData: RefPreviewData;
  recommendedChars: string[];
  activeCharIvsVariants: IvsVariantEntry[];
  projectDrawnChars: DrawnCompareCharEntry[];
  filteredDrawnChars: DrawnCompareCharEntry[];
  glyphSearchQuery: string;
  onGlyphSearchQueryChange: (query: string) => void;
  onSelectRefChar: (char: string, unicode?: number, ivsKey?: string) => void;
  onResetTransform: () => void;
}

export const GlyphOverlayCompareTab: React.FC<GlyphOverlayCompareTabProps> = ({
  project,
  activeChar,
  resolvedActiveUni,
  activeIvsKey,
  overlaySettings,
  onChangeOverlaySettings,
  theme,
  themeClasses,
  isLight,
  upm,
  emScale,
  halfUpm,
  offsetRange,
  offsetStep,
  resolvedMetrics,
  safeOverlayViewBox,
  refTransform,
  previewColor,
  previewMode,
  activePreviewData,
  refPreviewData,
  recommendedChars,
  activeCharIvsVariants,
  projectDrawnChars,
  filteredDrawnChars,
  glyphSearchQuery,
  onGlyphSearchQueryChange,
  onSelectRefChar,
  onResetTransform,
}) => (
  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
    {/* Left Column: Toggle + Character Pickers */}
    <div className="lg:col-span-6 space-y-3">
      {/* Master Enable Switch */}
      <div
        className={`p-3 rounded-lg border flex items-center justify-between transition-colors ${
          overlaySettings.enabled
            ? themeClasses.accentBadge
            : themeClasses.subtoolbarBg
        }`}
      >
        <div className="flex items-center space-x-2.5">
          <div>
            <div className="text-xs font-bold">重ね合わせ比較レイヤーを表示</div>
            <div className={`text-[10px] ${themeClasses.textMuted}`}>
              現在編集中の文字「{activeChar || '未選択'}」の上に半透明で重ねて表示
            </div>
          </div>
        </div>
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(overlaySettings?.enabled)}
            onChange={(e) =>
              onChangeOverlaySettings((prev) => ({ ...prev, enabled: e.target.checked }))
            }
            className="sr-only peer"
          />
          <div className="w-11 h-6 bg-stone-400/50 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-5 after:w-5 peer-checked:bg-emerald-600"></div>
        </label>
      </div>

      {/* Live Overlay Preview Stage */}
      <div className={`p-2.5 rounded-lg border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
        <div className="flex items-center justify-between mb-1.5 text-[11px]">
          <span className="font-bold">重ね合わせプレビュー</span>
          <span className={`font-mono text-[10px] tabular-nums ${themeClasses.textMuted}`}>
            編集:「{activeChar || '-'}{activeIvsKey ? ` (IVS:${activeIvsKey.split('_')[1] || ''})` : ''}」 / 比較:「
            {overlaySettings.referenceChar || '-'}
            {overlaySettings.referenceIvsKey
              ? ` (IVS:${overlaySettings.referenceIvsKey.split('_')[1] || ''})`
              : ''}
            」
          </span>
        </div>
        <div className={`relative h-40 sm:h-44 rounded-lg border flex items-center justify-center overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}>
          <svg viewBox={safeOverlayViewBox} className="w-full h-full max-w-[176px] max-h-[176px]">
            <line
              x1={0}
              y1={resolvedMetrics.baselineY}
              x2={upm}
              y2={resolvedMetrics.baselineY}
              stroke="#f87171"
              strokeWidth={2 * emScale}
              strokeDasharray={`${8 * emScale} ${8 * emScale}`}
              opacity={0.5}
            />
            <line
              x1={halfUpm}
              y1={0}
              x2={halfUpm}
              y2={upm}
              stroke={isLight ? '#d6d3d1' : '#334155'}
              strokeWidth={1.5 * emScale}
              strokeDasharray={`${6 * emScale} ${6 * emScale}`}
              opacity={0.6}
            />
            {/* Active glyph */}
            {activePreviewData.groups.map((g) => (
              <path
                key={`active-${g.id}`}
                d={g.d}
                fill={isLight ? '#1c1917' : '#e2e8f0'}
                fillRule={g.fillRule}
                opacity={0.85}
              />
            ))}
            {/* Reference overlay glyph */}
            {refPreviewData.groups.length > 0 && (
              <g opacity={overlaySettings.opacity ?? 0.45} transform={refTransform}>
                {overlaySettings.showMetrics && refPreviewData.glyph?.advanceWidth && (
                  <>
                    <line
                      x1={refPreviewData.glyph.lsb || 0}
                      y1={0}
                      x2={refPreviewData.glyph.lsb || 0}
                      y2={upm}
                      stroke={previewColor}
                      strokeWidth={2 * emScale}
                      strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                    />
                    <line
                      x1={refPreviewData.glyph.advanceWidth}
                      y1={0}
                      x2={refPreviewData.glyph.advanceWidth}
                      y2={upm}
                      stroke={previewColor}
                      strokeWidth={2 * emScale}
                      strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                    />
                  </>
                )}
                {previewMode === 'outline' && refPreviewData.outlinePath && (
                  <path
                    d={refPreviewData.outlinePath}
                    fill="none"
                    stroke={previewColor}
                    strokeWidth={4 * emScale}
                    strokeDasharray={`${6 * emScale} ${4 * emScale}`}
                  />
                )}
                {previewMode === 'fill' &&
                  refPreviewData.groups.map((g) => (
                    <path
                      key={`ref-fill-${g.id}`}
                      d={g.d}
                      fill={previewColor}
                      fillRule={g.fillRule}
                    />
                  ))}
                {previewMode === 'difference' && (
                  <>
                    {refPreviewData.groups.map((g) => (
                      <path
                        key={`ref-diff-${g.id}`}
                        d={g.d}
                        fill={previewColor}
                        fillRule={g.fillRule}
                        opacity={0.35}
                      />
                    ))}
                    {refPreviewData.outlinePath && (
                      <path
                        d={refPreviewData.outlinePath}
                        fill="none"
                        stroke={previewColor}
                        strokeWidth={3 * emScale}
                      />
                    )}
                  </>
                )}
              </g>
            )}
          </svg>
          {refPreviewData.groups.length === 0 && (
            <div
              className={`absolute bottom-1.5 inset-x-2 text-center text-[10px] px-2 py-0.5 rounded border pointer-events-none ${themeClasses.subtoolbarBg} ${themeClasses.textMuted} ${themeClasses.border}`}
            >
              「{overlaySettings.referenceChar || '未設定'}」は未作成です（下の一覧から作成済み文字を選択）
            </div>
          )}
        </div>
      </div>

      {/* Quick Recommend Pairs */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-bold flex items-center gap-1.5">
            <span>「{activeChar || ''}」の比較対象文字</span>
          </label>
          <span className={`text-[10px] ${themeClasses.textMuted}`}>ワンクリックで切替</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {recommendedChars.map((ch) => {
            const isSelected = !overlaySettings.referenceIvsKey && overlaySettings.referenceChar === ch;
            const isDrawn = isGlyphCompleted(project.glyphs[ch.codePointAt(0) ?? 0]);
            return (
              <button
                key={ch}
                onClick={() => onSelectRefChar(ch)}
                className={`w-9 h-9 rounded-xl border text-sm font-bold flex items-center justify-center transition-colors cursor-pointer ${
                  isSelected
                    ? `${themeClasses.activeTool} border-transparent`
                    : isDrawn
                    ? `${themeClasses.accentBadge} ${themeClasses.activeToolHover}`
                    : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
                }`}
              >
                {ch}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sibling IVS / Base Variants quick compare */}
      {activeCharIvsVariants.length > 0 && resolvedActiveUni !== undefined && (
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold">基底字 / IVS 異体字を比較</label>
            <span className={`text-[10px] ${themeClasses.textMuted}`}>
              {activeCharIvsVariants.length}件の異体字
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onSelectRefChar(activeChar || String.fromCodePoint(resolvedActiveUni), resolvedActiveUni)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                !overlaySettings.referenceIvsKey && overlaySettings.referenceUnicode === resolvedActiveUni
                  ? `${themeClasses.activeTool} border-transparent`
                  : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
              }`}
            >
              {activeChar} 基底字
            </button>
            {activeCharIvsVariants.map((variant) => {
              const vsHex = variant.selectorCode.toString(16).toUpperCase();
              const ch = variant.glyph?.char || String.fromCodePoint(variant.baseUnicode);
              const isSelected = overlaySettings.referenceIvsKey === variant.id;
              return (
                <button
                  key={variant.id}
                  type="button"
                  onClick={() => onSelectRefChar(ch, variant.baseUnicode, variant.id)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                    isSelected
                      ? `${themeClasses.activeTool} border-transparent`
                      : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
                  }`}
                >
                  {ch} IVS:{vsHex}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Project Drawn Glyphs Selector */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label className="text-xs font-bold opacity-90 tabular-nums">
            プロジェクト内の作成済み文字から選択 ({projectDrawnChars.length}件)
          </label>
          <input
            type="search"
            value={glyphSearchQuery}
            onChange={(e) => onGlyphSearchQueryChange(e.target.value)}
            placeholder="文字 / U+"
            aria-label="作成済み文字を検索"
            className={`w-24 sm:w-32 px-2 py-1 rounded-md border text-[11px] outline-hidden ${themeClasses.cardBg}`}
          />
        </div>
        <div className={`flex flex-wrap gap-1 max-h-28 lg:max-h-56 overflow-y-auto p-1.5 rounded-lg border ${themeClasses.subtoolbarBg}`}>
          {projectDrawnChars.length === 0 ? (
            <div className={`text-xs p-2 ${themeClasses.textMuted}`}>まだ作成済みの文字がありません</div>
          ) : filteredDrawnChars.length === 0 ? (
            <div className={`text-xs p-2 ${themeClasses.textMuted}`}>一致する作成済み文字がありません</div>
          ) : (
            filteredDrawnChars.map((g) => {
              const isSelected = g.ivsKey
                ? overlaySettings.referenceIvsKey === g.ivsKey
                : !overlaySettings.referenceIvsKey &&
                  (overlaySettings.referenceChar === g.char ||
                    overlaySettings.referenceUnicode === g.unicode);
              return (
                <button
                  key={g.key}
                  onClick={() => onSelectRefChar(g.char, g.unicode, g.ivsKey)}
                  className={`px-2.5 py-1.5 sm:px-2 sm:py-0.5 rounded-md border text-xs font-bold transition-colors cursor-pointer ${
                    isSelected
                      ? `${themeClasses.activeTool} border-transparent`
                      : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
                  }`}
                >
                  {g.label}
                </button>
              );
            })
          )}
        </div>
        {filteredDrawnChars.length < projectDrawnChars.length && (
          <p className={`mt-1 text-[10px] ${themeClasses.textMuted}`}>
            {filteredDrawnChars.length}件を表示中。検索で絞り込めます。
          </p>
        )}
      </div>
    </div>

    {/* Right Column: Appearance & Fine Offsets */}
    <div className="lg:col-span-6 space-y-3">
      {/* Render Mode & Color Options */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Render Mode */}
        <div className={`p-3 rounded-lg border ${themeClasses.subtoolbarBg}`}>
          <label className="text-xs font-bold mb-2 flex items-center gap-1.5">
            <span>表示モード</span>
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: 'outline', label: '輪郭線', short: '輪郭線' },
              { id: 'fill', label: '半透明塗り', short: '塗り' },
              { id: 'difference', label: '差分強調', short: '差分' },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() =>
                  onChangeOverlaySettings((prev) =>
                    isOverlayRenderMode(m.id) ? { ...prev, renderMode: m.id } : prev
                  )
                }
                className={`py-1.5 px-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                  overlaySettings.renderMode === m.id
                    ? `${themeClasses.activeTool} border-transparent`
                    : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
                }`}
              >
                <span className="sm:hidden">{m.short}</span>
                <span className="hidden sm:inline">{m.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Color Palette */}
        <div className={`p-3 rounded-lg border ${themeClasses.subtoolbarBg}`}>
          <label className="text-xs font-bold mb-2 flex items-center gap-1.5">
            <span>比較色</span>
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            {COLOR_OPTIONS.map((c) => {
              const isSelected = overlaySettings.color === c.hex;
              return (
                <button
                  key={c.hex}
                  onClick={() =>
                    onChangeOverlaySettings((prev) => ({ ...prev, color: c.hex }))
                  }
                  title={c.name}
                  style={{ backgroundColor: c.hex }}
                  className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-opacity ${
                    isSelected
                      ? 'border-2 border-stone-900 dark:border-white'
                      : 'border border-black/15 hover:opacity-90'
                  }`}
                >
                  {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Opacity, Scale & Fine Offset Sliders */}
      <div className={`p-3 rounded-lg border space-y-2.5 ${themeClasses.subtoolbarBg}`}>
        <SliderRow
          label="不透明度 (Opacity)"
          value={Math.round((overlaySettings.opacity ?? 0.45) * 100)}
          min={10}
          max={100}
          step={5}
          unit="%"
          onChange={(v) =>
            onChangeOverlaySettings((prev) => ({ ...prev, opacity: v / 100 }))
          }
          theme={theme}
          themeClasses={themeClasses}
        />

        <SliderRow
          label="拡大縮小 (Scale)"
          value={Math.round((overlaySettings.scale ?? 1) * 100)}
          min={50}
          max={200}
          step={5}
          unit="%"
          showNumberInput
          onChange={(v) =>
            onChangeOverlaySettings((prev) => ({ ...prev, scale: v / 100 }))
          }
          theme={theme}
          themeClasses={themeClasses}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <SliderRow
            label="横位置オフセット (X)"
            value={overlaySettings.offsetX ?? 0}
            min={-offsetRange}
            max={offsetRange}
            step={offsetStep}
            unit="px"
            onChange={(v) =>
              onChangeOverlaySettings((prev) => ({ ...prev, offsetX: v }))
            }
            theme={theme}
            themeClasses={themeClasses}
          />
          <SliderRow
            label="縦位置オフセット (Y)"
            value={overlaySettings.offsetY ?? 0}
            min={-offsetRange}
            max={offsetRange}
            step={offsetStep}
            unit="px"
            onChange={(v) =>
              onChangeOverlaySettings((prev) => ({ ...prev, offsetY: v }))
            }
            theme={theme}
            themeClasses={themeClasses}
          />
        </div>

        {/* Show Metrics toggle */}
        <div className={`flex flex-wrap items-center justify-between gap-2 pt-2 border-t ${themeClasses.border}`}>
          <label className="text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(overlaySettings?.showMetrics)}
              onChange={(e) =>
                onChangeOverlaySettings((prev) => ({
                  ...prev,
                  showMetrics: e.target.checked,
                }))
              }
              className="rounded accent-emerald-600"
            />
            <span>比較文字の送り幅・LSBガイド線も表示</span>
          </label>

          <button
            onClick={onResetTransform}
            className={`text-xs flex items-center gap-1 transition-colors cursor-pointer ${themeClasses.textMuted} hover:opacity-100`}
          >
            <RotateCcw className="w-3 h-3" />
            <span>位置リセット</span>
          </button>
        </div>
      </div>
    </div>
  </div>
);
