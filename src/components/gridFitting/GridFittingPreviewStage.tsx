import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { GlyphData, PathContour, PixelFontProjectSettings } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { groupContoursForRendering, getSafeGlyphViewBox } from '../../utils/path';
import { isPixelOnlyGlyph, resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import { CanvasMetricsMetadataInput, resolveCanvasMetrics } from '../../utils/font/constants';
import { applyGridFittingToGlyph, renderRasterPreviewToCanvas } from './gridFittingEngine';
import {
  GridFittingConfig,
  GridFittingTab,
  MobilePreviewDisplay,
  RenderingMode,
  StemInfo,
} from './types';

const WATERFALL_LOW_RES_PPEMS = [10, 12, 14, 16, 20] as const;

function parseViewBoxNumbers(viewBox: string, fallbackUpm: number): [number, number, number, number] {
  const parts = viewBox.split(' ').map(Number);
  if (parts.length === 4 && parts.every(Number.isFinite)) {
    return [parts[0], parts[1], Math.max(1, parts[2]), Math.max(1, parts[3])];
  }
  const safeUpm = fallbackUpm > 0 ? fallbackUpm : 1000;
  return [0, 0, safeUpm, safeUpm];
}

function computeTrueSizeDimensions(vbW: number, vbH: number, ppem: number, upm: number): { width: number; height: number } {
  const safeUpm = upm > 0 ? upm : 1000;
  const scale = ppem / safeUpm;
  return {
    width: Math.max(1, Number((vbW * scale).toFixed(2))),
    height: Math.max(1, Number((vbH * scale).toFixed(2))),
  };
}

interface RasterMiniCanvasProps {
  contours: PathContour[];
  ppem: number;
  upm: number;
  renderingMode: RenderingMode;
  isLight: boolean;
  accentHex?: string;
  sizePx?: number;
  className?: string;
}

const RasterMiniCanvas: React.FC<RasterMiniCanvasProps> = ({
  contours,
  ppem,
  upm,
  renderingMode,
  isLight,
  accentHex,
  sizePx = 180,
  className = '',
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    renderRasterPreviewToCanvas(canvas, contours, ppem, upm, renderingMode, isLight, accentHex);
  }, [contours, ppem, upm, renderingMode, isLight, accentHex]);

  return (
    <canvas
      ref={ref}
      width={sizePx}
      height={sizePx}
      className={className}
    />
  );
};

interface GridFittingPreviewStageProps {
  themeClasses: ThemeClasses;
  isLight: boolean;
  activeTab: GridFittingTab;
  selectedUnicode: number;
  selectedIvsKey?: string | null;
  selectedPpem: number;
  onSelectPpem?: (ppem: number) => void;
  upm: number;
  metadata?: CanvasMetricsMetadataInput;
  pixelFontSettings?: PixelFontProjectSettings;
  config?: GridFittingConfig;
  currentGlyph: GlyphData;
  fittedGlyph: GlyphData;
  enablePreview: boolean;
  renderingMode: RenderingMode;
  showStemOverlay: boolean;
  onToggleStemOverlay: () => void;
  detectedStems: StemInfo[];
  hoveredStemId: string | null;
  mobilePreviewDisplay: MobilePreviewDisplay;
  onChangeMobilePreviewDisplay: (mode: MobilePreviewDisplay) => void;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}

export const GridFittingPreviewStage: React.FC<GridFittingPreviewStageProps> = ({
  themeClasses,
  isLight,
  activeTab,
  selectedUnicode,
  selectedIvsKey = null,
  selectedPpem,
  onSelectPpem,
  upm,
  metadata,
  pixelFontSettings,
  config,
  currentGlyph,
  fittedGlyph,
  enablePreview,
  renderingMode,
  showStemOverlay,
  onToggleStemOverlay,
  detectedStems,
  hoveredStemId,
  mobilePreviewDisplay,
  onChangeMobilePreviewDisplay,
  canvasRef,
}) => {
  const [compareBeforeAfter, setCompareBeforeAfter] = useState(true);
  const isPixelOnly = isPixelOnlyGlyph(currentGlyph);
  const unhintedContours = useMemo(
    () =>
      currentGlyph.contours && currentGlyph.contours.length > 0
        ? currentGlyph.contours
        : resolveGlyphContoursForTools(
            currentGlyph,
            {
              unitsPerEm: upm,
              ascender: typeof metadata?.ascender === 'number' ? metadata.ascender : undefined,
              descender: typeof metadata?.descender === 'number' ? metadata.descender : undefined,
            },
            pixelFontSettings
          ),
    [currentGlyph, upm, metadata, pixelFontSettings]
  );
  const rawActiveContours = enablePreview && !isPixelOnly ? fittedGlyph.contours : unhintedContours;
  const activeContours =
    rawActiveContours && rawActiveContours.length > 0 ? rawActiveContours : unhintedContours;
  const effectivePreviewHinted = enablePreview && !isPixelOnly;
  const viewBox = useMemo(() => getSafeGlyphViewBox(activeContours, upm), [activeContours, upm]);
  const [vbX, vbY, vbW, vbH] = parseViewBoxNumbers(viewBox, upm);
  const unhintedViewBox = useMemo(() => getSafeGlyphViewBox(unhintedContours, upm), [unhintedContours, upm]);
  const [, , uVbW, uVbH] = parseViewBoxNumbers(unhintedViewBox, upm);
  const activeTrueSize = computeTrueSizeDimensions(vbW, vbH, selectedPpem, upm);
  const unhintedTrueSize = computeTrueSizeDimensions(uVbW, uVbH, selectedPpem, upm);
  const resolvedMetrics = resolveCanvasMetrics(metadata, upm);
  const renderedGroups = useMemo(() => groupContoursForRendering(activeContours), [activeContours]);
  const unhintedGroups = useMemo(() => groupContoursForRendering(unhintedContours), [unhintedContours]);
  const deferredConfig = useDeferredValue(config);

  const waterfallEntries = useMemo(() => {
    if (isPixelOnly) {
      return WATERFALL_LOW_RES_PPEMS.map((ppem) => ({
        ppem,
        afterContours: unhintedContours,
      }));
    }
    const baseGlyph: GlyphData =
      currentGlyph.contours && currentGlyph.contours.length > 0
        ? currentGlyph
        : { ...currentGlyph, contours: unhintedContours };
    const effectiveConfig: GridFittingConfig = deferredConfig ?? {
      snapStrength: 1.0,
      minStemWidthPx: 1.0,
      snapVertical: true,
      snapHorizontal: true,
      snapMetrics: true,
      adjustHandles: true,
    };
    return WATERFALL_LOW_RES_PPEMS.map((ppem) => {
      const fitted = applyGridFittingToGlyph(baseGlyph, ppem, upm, effectiveConfig, metadata);
      return {
        ppem,
        afterContours: fitted.contours,
      };
    });
  }, [currentGlyph, isPixelOnly, unhintedContours, upm, deferredConfig, metadata]);

  return (
    <div
      className={`flex-1 p-3 sm:p-5 pb-4 sm:pb-5 flex flex-col space-y-3 sm:space-y-4 overflow-y-auto overscroll-contain ${
        activeTab !== 'preview' ? 'hidden md:flex' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold flex items-center space-x-1.5 sm:space-x-2 min-w-0">
          <span className="truncate">
            「{currentGlyph.char}」 (U+{selectedUnicode.toString(16).toUpperCase()}) — {selectedPpem}px
          </span>
          {selectedIvsKey && (
            <span className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${themeClasses.accentBadge} ${themeClasses.accentBorder}`}>
              IVS異体字
            </span>
          )}
          {isPixelOnly && (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/30 shrink-0">
              ドット文字
            </span>
          )}
          {currentGlyph.locked && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30 shrink-0">
              <Lock className="w-2.5 h-2.5" />
              ロック中
            </span>
          )}
        </h3>
        <span className={`text-[10px] sm:text-xs font-mono shrink-0 ${themeClasses.textMuted}`}>
          1px = {(upm / selectedPpem).toFixed(1)}u
        </span>
      </div>

      {/* Mobile Preview View Switcher */}
      <div className="flex md:hidden items-center justify-center space-x-1 bg-black/5 dark:bg-white/5 p-1 rounded-xl">
        <button
          onClick={() => onChangeMobilePreviewDisplay('raster')}
          className={`flex-1 min-w-0 px-1.5 truncate whitespace-nowrap py-1 text-[10px] font-bold rounded-lg transition-colors ${
            mobilePreviewDisplay === 'raster'
              ? themeClasses.activeTool
              : themeClasses.textMuted
          }`}
        >
          ピクセル格子
        </button>
        <button
          onClick={() => onChangeMobilePreviewDisplay('vector')}
          className={`flex-1 min-w-0 px-1.5 truncate whitespace-nowrap py-1 text-[10px] font-bold rounded-lg transition-colors ${
            mobilePreviewDisplay === 'vector'
              ? themeClasses.activeTool
              : themeClasses.textMuted
          }`}
        >
          ベクトル & ステム
        </button>
        <button
          onClick={() => onChangeMobilePreviewDisplay('both')}
          className={`flex-1 min-w-0 px-1.5 truncate whitespace-nowrap py-1 text-[10px] font-bold rounded-lg transition-colors ${
            mobilePreviewDisplay === 'both'
              ? themeClasses.activeTool
              : themeClasses.textMuted
          }`}
        >
          両方表示
        </button>
      </div>

      {/* Display Visual Container */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
        {/* 1. Vector Path & Stem Guide Overlay */}
        <div
          className={`p-3 sm:p-4 rounded-xl border flex flex-col justify-between space-y-2 sm:space-y-3 relative overflow-hidden ${
            mobilePreviewDisplay === 'raster' ? 'hidden md:flex' : 'flex'
          } ${themeClasses.subtoolbarBg}`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold flex items-center space-x-1 ${themeClasses.textMuted}`}>
              <span>ベクトルパス & ステムガイド</span>
            </span>
            <button
              onClick={onToggleStemOverlay}
              className={`text-[10px] px-2 py-0.5 rounded-md font-bold border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.textMuted}`}
            >
              ステム: {showStemOverlay ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* SVG Vector Contour Display */}
          <div className="w-full h-48 sm:h-64 border rounded-xl relative flex items-center justify-center overflow-hidden bg-white dark:bg-[var(--fcs-surface-inset)]">
            <svg
              viewBox={viewBox}
              className="w-full h-full max-w-[220px] sm:max-w-[250px] max-h-[220px] sm:max-h-[250px]"
            >
              <line x1={vbX} y1={resolvedMetrics.capHeightY} x2={vbX + vbW} y2={resolvedMetrics.capHeightY} stroke="#f59e0b" strokeDasharray="8,8" strokeWidth="4" opacity="0.5" />
              <line x1={vbX} y1={resolvedMetrics.xHeightY} x2={vbX + vbW} y2={resolvedMetrics.xHeightY} stroke="#0ea5e9" strokeDasharray="6,8" strokeWidth="3" opacity="0.35" />
              <line x1={vbX} y1={resolvedMetrics.baselineY} x2={vbX + vbW} y2={resolvedMetrics.baselineY} stroke="#10b981" strokeDasharray="8,8" strokeWidth="4" opacity="0.55" />

              {showStemOverlay &&
                detectedStems.map((stem) => {
                  const isHovered = hoveredStemId === stem.id;
                  if (stem.type === 'v') {
                    return (
                      <rect
                        key={stem.id}
                        x={stem.pos - stem.width / 2}
                        y={vbY}
                        width={stem.width}
                        height={vbH}
                        fill="#06b6d4"
                        opacity={isHovered ? '0.45' : '0.2'}
                      />
                    );
                  }
                  return (
                    <rect
                      key={stem.id}
                      x={vbX}
                      y={stem.pos - stem.width / 2}
                      width={vbW}
                      height={stem.width}
                      fill="#10b981"
                      opacity={isHovered ? '0.45' : '0.2'}
                    />
                  );
                })}

              {renderedGroups.map((group) => (
                <path
                  key={group.id}
                  d={group.d}
                  fill={isLight ? '#1c1917' : themeClasses.accentHex}
                  fillRule={group.fillRule}
                  opacity={effectivePreviewHinted ? '0.9' : '1.0'}
                />
              ))}
            </svg>
          </div>

          <div className="flex items-center justify-between text-[11px] text-stone-500">
            <span className="flex items-center space-x-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-cyan-500 inline-block" />
              <span>縦</span>
              <span className="w-2.5 h-2.5 rounded-xs bg-[var(--fcs-selection-color)] inline-block ml-2" />
              <span>横</span>
            </span>
            <span className="font-mono text-[10px]">UPM: {upm}</span>
          </div>
        </div>

        {/* 2. Low-Res Raster Simulation Canvas (Before vs After comparison) */}
        <div
          className={`p-3 sm:p-4 rounded-xl border flex flex-col justify-between space-y-2 sm:space-y-3 relative overflow-hidden ${
            mobilePreviewDisplay === 'vector' ? 'hidden md:flex' : 'flex'
          } ${themeClasses.subtoolbarBg}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-bold flex items-center space-x-1 truncate ${themeClasses.textMuted}`}>
              <span>{selectedPpem}px ラスタライズ比較</span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {effectivePreviewHinted && (
                <button
                  type="button"
                  onClick={() => setCompareBeforeAfter((v) => !v)}
                  className={`text-[10px] px-2 py-0.5 rounded-md font-bold border transition-colors cursor-pointer ${
                    compareBeforeAfter
                      ? themeClasses.activeTool
                      : `${themeClasses.cardBg} ${themeClasses.textMuted}`
                  }`}
                >
                  前後比較 {compareBeforeAfter ? 'ON' : 'OFF'}
                </button>
              )}
              <span className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold ${themeClasses.accentBadge}`}>
                {renderingMode}
              </span>
            </div>
          </div>

          {/* Canvas Pixel Display */}
          <div className={`w-full h-48 sm:h-64 border rounded-xl flex items-center justify-center p-2 sm:p-3 overflow-hidden ${themeClasses.cardBg}`}>
            {compareBeforeAfter && effectivePreviewHinted ? (
              <div className="grid grid-cols-2 gap-2.5 items-center justify-items-center w-full h-full">
                <div className="flex flex-col items-center gap-1 min-w-0">
                  <span className={`text-[10px] font-bold ${themeClasses.textMuted}`}>
                    補正前 (元パス)
                  </span>
                  <RasterMiniCanvas
                    contours={unhintedContours}
                    ppem={selectedPpem}
                    upm={upm}
                    renderingMode={renderingMode}
                    isLight={isLight}
                    accentHex={themeClasses.accentHex}
                    sizePx={190}
                    className={`w-[120px] h-[120px] sm:w-[156px] sm:h-[156px] rounded-lg border ${themeClasses.border}`}
                  />
                </div>
                <div className="flex flex-col items-center gap-1 min-w-0">
                  <span className={`text-[10px] font-bold ${themeClasses.accentText}`}>
                    整列後 ({selectedPpem}px)
                  </span>
                  <canvas
                    ref={canvasRef}
                    width={280}
                    height={280}
                    className={`w-[120px] h-[120px] sm:w-[156px] sm:h-[156px] rounded-lg border ${themeClasses.accentBorder}`}
                  />
                </div>
              </div>
            ) : (
              <canvas
                ref={canvasRef}
                width={280}
                height={280}
                className={`max-w-[200px] sm:max-w-[240px] max-h-[200px] sm:max-h-[240px] rounded-lg border ${themeClasses.border}`}
              />
            )}
          </div>

          {/* Actual Size 1x Preview using compiled vector path */}
          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center space-x-2 sm:space-x-3">
              <span className={`text-[10px] sm:text-[11px] font-bold ${themeClasses.textMuted}`}>原寸 ({selectedPpem}px):</span>
              {effectivePreviewHinted && compareBeforeAfter && unhintedGroups.length > 0 && (
                <div
                  className={`p-1 rounded-lg border inline-flex items-center justify-center min-w-[28px] min-h-[28px] opacity-80 ${themeClasses.cardBg}`}
                  title="補正前の原寸"
                >
                  <svg
                    viewBox={unhintedViewBox}
                    width={unhintedTrueSize.width}
                    height={unhintedTrueSize.height}
                    shapeRendering={renderingMode === 'mono' ? 'crispEdges' : 'geometricPrecision'}
                    aria-label={`${currentGlyph.char} 補正前原寸`}
                  >
                    {unhintedGroups.map((group) => (
                      <path
                        key={group.id}
                        d={group.d}
                        fill={isLight ? '#78716c' : '#9ca3af'}
                        fillRule={group.fillRule}
                      />
                    ))}
                  </svg>
                </div>
              )}
              <div
                className={`p-1.5 sm:p-2 rounded-lg border inline-flex items-center justify-center min-w-[32px] min-h-[32px] ${themeClasses.cardBg}`}
                title={effectivePreviewHinted ? '整列後の原寸' : '原寸プレビュー'}
              >
                {renderedGroups.length > 0 ? (
                  <svg
                    viewBox={viewBox}
                    width={activeTrueSize.width}
                    height={activeTrueSize.height}
                    shapeRendering={renderingMode === 'mono' ? 'crispEdges' : 'geometricPrecision'}
                    aria-label={`${currentGlyph.char} 原寸プレビュー`}
                  >
                    {renderedGroups.map((group) => (
                      <path
                        key={group.id}
                        d={group.d}
                        fill={isLight ? '#1c1917' : themeClasses.accentHex}
                        fillRule={group.fillRule}
                      />
                    ))}
                  </svg>
                ) : (
                  <span
                    style={{ fontSize: `${selectedPpem}px`, lineHeight: '1' }}
                    className="font-bold opacity-35"
                  >
                    {currentGlyph.char}
                  </span>
                )}
              </div>
            </div>

            <span className={`text-[10px] font-mono ${themeClasses.textMuted}`}>
              {selectedPpem}x{selectedPpem}
            </span>
          </div>
        </div>
      </div>

      {/* Multi-PPEM Low-Resolution Verification Strip */}
      <div className={`p-3 rounded-xl border space-y-2 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
        <div className="flex items-center justify-between gap-2">
          <span className={`text-[11px] font-bold ${themeClasses.textPrimary}`}>
            低解像度 PPEM 一覧比較（上: 補正前 / 下: 整列後）
          </span>
          <span className={`text-[10px] ${themeClasses.textMuted}`}>
            サイズをクリックして検証PPEMを切り替え
          </span>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {waterfallEntries.map(({ ppem, afterContours }) => {
            const active = selectedPpem === ppem;
            return (
              <button
                key={ppem}
                type="button"
                onClick={() => onSelectPpem?.(ppem)}
                className={`p-1.5 rounded-lg border flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                  active
                    ? `${themeClasses.accentBorder} ${themeClasses.accentBadge}`
                    : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                }`}
              >
                <span className="text-[10px] font-mono font-bold">{ppem}px</span>
                <div className="flex flex-col items-center gap-1">
                  <RasterMiniCanvas
                    contours={unhintedContours}
                    ppem={ppem}
                    upm={upm}
                    renderingMode={renderingMode}
                    isLight={isLight}
                    accentHex={themeClasses.accentHex}
                    sizePx={60}
                    className={`w-11 h-11 rounded border ${themeClasses.border}`}
                  />
                  <RasterMiniCanvas
                    contours={afterContours}
                    ppem={ppem}
                    upm={upm}
                    renderingMode={renderingMode}
                    isLight={isLight}
                    accentHex={themeClasses.accentHex}
                    sizePx={60}
                    className={`w-11 h-11 rounded border ${themeClasses.accentBorder}`}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

