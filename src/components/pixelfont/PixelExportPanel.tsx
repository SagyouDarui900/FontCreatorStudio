import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Type,
  Gamepad2,
  Download,
  LayoutGrid,
  Cpu,
  FileCode,
  CheckCircle2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { FontProject, GlyphData, PixelDotShape } from '../../types';
import { ExportOutputFormat } from '../../utils/font';
import { FontWorkerProgress } from '../../workers/fontWorkerClient';
import { rasterizeGlyphToPixelGrid, resamplePixelGrid, normalizePixelGrid } from '../../utils/pixelFontUtils';

const PIXEL_FONT_FORMAT_OPTIONS: Array<{
  id: ExportOutputFormat;
  label: string;
  badge: string;
  buttonLabel: string;
}> = [
  { id: 'otf', label: 'OTF', badge: '.otf', buttonLabel: 'OTFフォント書き出し' },
  { id: 'ttf', label: 'TTF', badge: '.ttf', buttonLabel: 'TTFフォント書き出し' },
  { id: 'woff2', label: 'WOFF2', badge: '.woff2', buttonLabel: 'WOFF2フォント書き出し' },
  { id: 'web_kit_zip', label: 'Webキット', badge: '.zip', buttonLabel: 'Webフォントキット (.zip)' },
];

interface PixelTextPreviewCanvasProps {
  text: string;
  project: FontProject;
  currentGrid: Uint8Array;
  currentUnicode: number;
  gridWidth: number;
  gridHeight: number;
  dotShape: PixelDotShape;
  tall?: boolean;
}

const PixelTextPreviewCanvas = React.memo<PixelTextPreviewCanvasProps>(({
  text,
  project,
  currentGrid,
  currentUnicode,
  gridWidth,
  gridHeight,
  dotShape,
  tall = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Cache rasterized/resampled grids for every character other than the one
  // actively being drawn so stroke updates only repaint without re-rasterizing.
  const staticCharGrids = useMemo(() => {
    const str = text || 'ABC 123';
    const chars = Array.from(str);
    const upm = project.metadata.unitsPerEm || 1000;
    const asc = project.metadata.ascender ?? 800;
    const desc = project.metadata.descender ?? -200;
    const cache = new Map<number, { grid: Uint8Array | null; shape: PixelDotShape }>();

    for (const ch of chars) {
      if (ch === ' ' || ch === '\u3000') continue;
      const cp = ch.codePointAt(0) || 0;
      if (cp === currentUnicode || cache.has(cp)) continue;
      const g: GlyphData | undefined = project.glyphs[cp];
      let charGrid: Uint8Array | null = null;
      let charShape: PixelDotShape = dotShape;
      if (g?.pixelData?.data && g.pixelData.data.length > 0) {
        const pw = g.pixelData.width || gridWidth;
        const ph = g.pixelData.height || gridHeight;
        const normalized = normalizePixelGrid(g.pixelData.data);
        charGrid =
          pw === gridWidth && ph === gridHeight && normalized.length === gridWidth * gridHeight
            ? normalized
            : resamplePixelGrid(normalized, pw, ph, gridWidth, gridHeight);
        charShape = g.pixelData.shape || dotShape;
      } else if (g?.contours && g.contours.length > 0) {
        charGrid = rasterizeGlyphToPixelGrid(g, gridWidth, gridHeight, upm, asc, desc);
      }
      cache.set(cp, { grid: charGrid, shape: charShape });
    }
    return cache;
  }, [text, project.glyphs, project.metadata.unitsPerEm, project.metadata.ascender, project.metadata.descender, currentUnicode, gridWidth, gridHeight, dotShape]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const str = text || 'ABC 123';
    const chars = Array.from(str);
    const maxDim = Math.max(1, gridWidth, gridHeight);
    const cellPx = Math.max(2, Math.min(4, Math.floor((tall ? 44 : 36) / maxDim)));
    const gapPx = Math.max(cellPx, 2);
    const pad = 8;

    const glyphW = gridWidth * cellPx;
    const glyphH = gridHeight * cellPx;
    const totalW = Math.max(200, pad * 2 + chars.length * glyphW + Math.max(0, chars.length - 1) * gapPx);
    const totalH = pad * 2 + glyphH;

    if (canvas.width !== totalW || canvas.height !== totalH) {
      canvas.width = totalW;
      canvas.height = totalH;
    }

    ctx.clearRect(0, 0, totalW, totalH);

    chars.forEach((ch, idx) => {
      const cp = ch.codePointAt(0) || 0;
      const offsetX = pad + idx * (glyphW + gapPx);
      const offsetY = pad;

      if (ch === ' ' || ch === '\u3000') {
        return;
      }

      let charGrid: Uint8Array | null = null;
      let charShape: PixelDotShape = dotShape;
      if (cp === currentUnicode) {
        charGrid = currentGrid;
        charShape = dotShape;
      } else {
        const cached = staticCharGrids.get(cp);
        if (cached) {
          charGrid = cached.grid;
          charShape = cached.shape;
        }
      }

      let hasPixels = false;
      if (charGrid) {
        for (let i = 0; i < charGrid.length; i++) {
          if (charGrid[i] === 1) {
            hasPixels = true;
            break;
          }
        }
      }

      if (!charGrid || !hasPixels) {
        ctx.save();
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = '#94a3b8';
        ctx.font = `bold ${Math.round(glyphH * 0.8)}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ch, offsetX + glyphW / 2, offsetY + glyphH / 2);
        ctx.restore();
        return;
      }

      ctx.fillStyle = '#34d399';
      for (let gy = 0; gy < gridHeight; gy++) {
        for (let gx = 0; gx < gridWidth; gx++) {
          if (charGrid[gy * gridWidth + gx] !== 1) continue;
          const px = offsetX + gx * cellPx;
          const py = offsetY + gy * cellPx;
          if (charShape === 'round') {
            ctx.beginPath();
            ctx.arc(px + cellPx / 2, py + cellPx / 2, cellPx * 0.45, 0, Math.PI * 2);
            ctx.fill();
          } else if (charShape === 'diamond') {
            ctx.beginPath();
            ctx.moveTo(px + cellPx / 2, py);
            ctx.lineTo(px + cellPx, py + cellPx / 2);
            ctx.lineTo(px + cellPx / 2, py + cellPx);
            ctx.lineTo(px, py + cellPx / 2);
            ctx.closePath();
            ctx.fill();
          } else if (charShape === 'squircle') {
            const r = cellPx * 0.28;
            ctx.beginPath();
            ctx.moveTo(px + r, py);
            ctx.lineTo(px + cellPx - r, py);
            ctx.arcTo(px + cellPx, py, px + cellPx, py + r, r);
            ctx.lineTo(px + cellPx, py + cellPx - r);
            ctx.arcTo(px + cellPx, py + cellPx, px + cellPx - r, py + cellPx, r);
            ctx.lineTo(px + r, py + cellPx);
            ctx.arcTo(px, py + cellPx, px, py + cellPx - r, r);
            ctx.lineTo(px, py + r);
            ctx.arcTo(px, py, px + r, py, r);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.fillRect(px, py, cellPx, cellPx);
          }
        }
      }
    });
  }, [text, staticCharGrids, currentGrid, currentUnicode, gridWidth, gridHeight, dotShape, tall]);

  return (
    <canvas
      ref={canvasRef}
      className="block mx-auto"
      style={{ imageRendering: 'pixelated' }}
    />
  );
});
PixelTextPreviewCanvas.displayName = 'PixelTextPreviewCanvas';

interface PixelExportPanelProps {
  previewText: string;
  setPreviewText: (text: string) => void;
  handleExportFontFile: (format: ExportOutputFormat) => void;
  exportFormat?: ExportOutputFormat;
  setExportFormat?: (format: ExportOutputFormat) => void;
  isExporting?: boolean;
  exportProgress?: FontWorkerProgress | null;
  onCancelExport?: () => void;
  onOpenFullExportModal?: () => void;
  handleExportSpritesheet: () => void;
  handleExportCHeader: () => void;
  handleExportSinglePng: () => void;
  currentGlyph: GlyphData;
  project: FontProject;
  grid: Uint8Array;
  currentUnicode: number;
  dotShape: PixelDotShape;
  gridWidth: number;
  gridHeight: number;
  totalDrawnPixelGlyphs: number;
  activePixelCount: number;
  isLight: boolean;
  isMobile?: boolean;
  pngScale?: number;
  onPngScaleChange?: (scale: number) => void;
}

export const PixelExportPanel: React.FC<PixelExportPanelProps> = React.memo(({
  previewText,
  setPreviewText,
  handleExportFontFile,
  exportFormat: controlledFormat,
  setExportFormat: controlledSetExportFormat,
  isExporting = false,
  exportProgress = null,
  onCancelExport,
  onOpenFullExportModal,
  handleExportSpritesheet,
  handleExportCHeader,
  handleExportSinglePng,
  currentGlyph,
  project,
  grid,
  currentUnicode,
  dotShape,
  gridWidth,
  gridHeight,
  totalDrawnPixelGlyphs,
  activePixelCount,
  isLight,
  isMobile = false,
  pngScale = 8,
  onPngScaleChange,
}) => {
  const [internalFormat, setInternalFormat] = useState<ExportOutputFormat>('otf');
  const exportFormat = controlledFormat ?? internalFormat;
  const setExportFormat = controlledSetExportFormat ?? setInternalFormat;
  const activeFormatSpec =
    PIXEL_FONT_FORMAT_OPTIONS.find((opt) => opt.id === exportFormat) || PIXEL_FONT_FORMAT_OPTIONS[0];

  if (isMobile) {
    return (
      <div
        className={`flex md:hidden flex-1 flex-col overflow-y-auto overflow-x-auto p-3 pb-24 touch-pan-x touch-pan-y ${
          isLight ? 'bg-stone-50 text-stone-900' : 'bg-[var(--fcs-surface-inset)] text-emerald-100'
        }`}
      >
        <div className="w-full min-w-[320px] max-sm:min-w-0 sm:min-w-[360px] max-w-2xl mx-auto space-y-4">
          {/* Real-time Typing Sandbox */}
          <div
            className={`p-3 border space-y-2.5 ${
              isLight ? 'bg-white border-stone-300' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border-strong)]'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <span className="flex items-center gap-1.5">
                <Type className="w-4 h-4" />
                <span>リアルタイム文字列テスト</span>
              </span>
            </div>

            <input
              type="text"
              value={previewText}
              onChange={(e) => setPreviewText(e.target.value)}
              placeholder="テスト文字列を入力"
              className="w-full px-3 py-2 text-sm border border-stone-300 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 focus:outline-hidden"
            />

            <div className="p-2.5 bg-stone-950 min-h-[64px] flex items-center overflow-x-auto border border-stone-800">
              <PixelTextPreviewCanvas
                text={previewText}
                project={project}
                currentGrid={grid}
                currentUnicode={currentUnicode}
                gridWidth={gridWidth}
                gridHeight={gridHeight}
                dotShape={dotShape}
                tall={true}
              />
            </div>
          </div>

          {/* Game Engine & Embed Export Hub */}
          <div
            className={`p-3 border space-y-3 ${
              isLight ? 'bg-white border-stone-300' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border-strong)]'
            }`}
          >
            <div className="flex items-center space-x-1.5 text-xs font-extrabold text-emerald-900 dark:text-emerald-300">
              <Gamepad2 className="w-4 h-4 text-emerald-600" />
              <span>ゲーム & 開発向け一括出力 Hub</span>
            </div>
            <p className="text-[11px] leading-relaxed text-stone-500 dark:text-stone-400">
              Unity, Godot, Unreal, Phaser や Arduino/ESP32 マイコン用の各種形式で出力します。
            </p>

            {/* 1. Unified Font Format Selector & Direct Font Export */}
            <div className="space-y-2">
              <div className="grid grid-cols-4 gap-1" role="group" aria-label="フォント出力形式">
                {PIXEL_FONT_FORMAT_OPTIONS.map((opt) => {
                  const selected = exportFormat === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isExporting}
                      onClick={() => setExportFormat(opt.id)}
                      className={`py-1.5 px-1 text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                        selected
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : isLight
                            ? 'bg-stone-50 hover:bg-stone-100 border-stone-300 text-stone-700'
                            : 'bg-[var(--fcs-surface)] hover:bg-[var(--fcs-surface-hover)] border-stone-700 text-emerald-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={isExporting}
                onClick={() => handleExportFontFile(exportFormat)}
                className="w-full py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black text-xs flex items-center justify-between border border-emerald-400 min-h-[44px] cursor-pointer"
                title={`作成したピクセルフォントを ${activeFormatSpec.label} 形式でダウンロード (${activeFormatSpec.badge})`}
              >
                <span className="flex items-center space-x-2">
                  <Download className="w-4 h-4" />
                  <span>{isExporting ? '書き出し中...' : activeFormatSpec.buttonLabel}</span>
                </span>
                <span className="text-[10px] font-mono uppercase bg-emerald-700/80 px-1.5 py-0.5">
                  {activeFormatSpec.badge}
                </span>
              </button>

              {isExporting && (
                <div className="p-2 border border-emerald-500/30 bg-emerald-500/5 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-bold">
                      {exportProgress?.stage || 'フォントを構築中...'}
                    </span>
                    <span className="font-mono shrink-0">{exportProgress?.percent ?? 0}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-stone-200 dark:bg-stone-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-150"
                      style={{ width: `${Math.min(100, Math.max(0, exportProgress?.percent ?? 0))}%` }}
                    />
                  </div>
                  {onCancelExport && (
                    <button
                      type="button"
                      onClick={onCancelExport}
                      className="w-full py-1 px-2 text-[11px] font-bold border border-rose-400/50 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      <span>書き出しを中断</span>
                    </button>
                  )}
                </div>
              )}

              {onOpenFullExportModal && (
                <button
                  type="button"
                  onClick={onOpenFullExportModal}
                  className={`w-full py-2 px-3 border text-xs font-bold flex items-center justify-between min-h-[40px] cursor-pointer ${
                    isLight
                      ? 'bg-stone-50 hover:bg-stone-100 border-stone-300 text-stone-700'
                      : 'bg-[var(--fcs-surface)] hover:bg-[var(--fcs-surface-hover)] border-stone-700 text-emerald-300'
                  }`}
                >
                  <span className="flex items-center space-x-2">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>詳細書き出し・プレビュー</span>
                  </span>
                  <span className="text-[10px] opacity-75">設定画面</span>
                </button>
              )}
            </div>

            {/* 2. Spritesheet */}
            <button
              onClick={handleExportSpritesheet}
              className={`w-full py-2.5 px-3 border text-xs font-bold flex items-center justify-between min-h-[44px] cursor-pointer ${
                isLight
                  ? 'bg-stone-50 hover:bg-stone-100 border-stone-300 text-stone-800'
                  : 'bg-[var(--fcs-surface)] hover:bg-[var(--fcs-surface-hover)] border-stone-700 text-emerald-300'
              }`}
            >
              <span className="flex items-center space-x-2">
                <LayoutGrid className="w-4 h-4" />
                <span>スプライトシート (PNG + JSON)</span>
              </span>
              <Download className="w-4 h-4" />
            </button>

            {/* 3. C/C++ Header */}
            <button
              onClick={handleExportCHeader}
              className={`w-full py-2.5 px-3 border text-xs font-bold flex items-center justify-between min-h-[44px] cursor-pointer ${
                isLight
                  ? 'bg-stone-50 hover:bg-stone-100 border-stone-300 text-stone-800'
                  : 'bg-[var(--fcs-surface)] hover:bg-[var(--fcs-surface-hover)] border-stone-700 text-emerald-300'
              }`}
            >
              <span className="flex items-center space-x-2">
                <Cpu className="w-4 h-4" />
                <span>組込み用 Cヘッダー (.h)</span>
              </span>
              <FileCode className="w-4 h-4" />
            </button>

            {/* 4. Single PNG */}
            <div className="flex items-center gap-2">
              <button
                onClick={handleExportSinglePng}
                className={`flex-1 py-2.5 px-3 border text-xs font-bold flex items-center justify-between min-h-[44px] cursor-pointer ${
                  isLight
                    ? 'bg-stone-50 hover:bg-stone-100 border-stone-300 text-stone-800'
                    : 'bg-[var(--fcs-surface)] hover:bg-[var(--fcs-surface-hover)] border-stone-700 text-emerald-300'
                }`}
              >
                <span className="flex items-center space-x-2">
                  <Download className="w-4 h-4" />
                  <span>現在の文字「{currentGlyph.char}」をPNG出力</span>
                </span>
                <span className="text-[10px] opacity-75 font-mono">{gridWidth}×{gridHeight}</span>
              </button>
              {onPngScaleChange && (
                <select
                  value={pngScale}
                  onChange={(e) => onPngScaleChange(parseInt(e.target.value, 10))}
                  className="px-2 py-2.5 border border-stone-300 dark:border-stone-700 bg-white dark:bg-[var(--fcs-surface)] text-xs font-mono min-h-[44px] cursor-pointer"
                  title="単体PNG出力の拡大倍率"
                  aria-label="単体PNG出力の拡大倍率"
                >
                  {[1, 2, 4, 8, 16, 32].map((s) => (
                    <option key={s} value={s}>
                      {s}倍
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Real-time Project Stats */}
          <div className="p-3 border border-emerald-500/20 bg-emerald-500/5 text-xs text-emerald-700 dark:text-emerald-400 space-y-1.5">
            <div className="flex items-center space-x-1 font-bold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>リアルタイム自動同期中</span>
            </div>
            <div className="text-[11px] leading-snug opacity-85">
              全作図文字数: <strong className="font-bold">{totalDrawnPixelGlyphs} 文字</strong> / 現在の点灯ピクセル: <strong className="font-bold">{activePixelCount} px</strong>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Desktop Right Panel
  return (
    <div
      className={`hidden md:flex w-56 lg:w-64 xl:w-72 border-l-2 p-3 flex-col justify-between shrink-0 overflow-y-auto ${
        isLight ? 'bg-stone-100 border-stone-300' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border-strong)]'
      }`}
    >
      <div className="space-y-3">
        {/* Real-Time Typing Sandbox */}
        <div
          className={`p-2.5 border space-y-2 ${
            isLight ? 'bg-white border-stone-300' : 'bg-[var(--fcs-surface-inset)] border-stone-800'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-stone-600 dark:text-emerald-400">
            <span className="flex items-center space-x-1">
              <Type className="w-3.5 h-3.5" />
              <span>リアルタイム文字列テスト</span>
            </span>
          </div>

          <input
            type="text"
            value={previewText}
            onChange={(e) => setPreviewText(e.target.value)}
            placeholder="テスト文字列を入力"
            className="w-full px-2 py-1 text-xs border border-stone-300 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 focus:outline-hidden"
          />

          <div className="p-2 bg-stone-950 min-h-[56px] flex items-center overflow-x-auto border border-stone-800">
            <PixelTextPreviewCanvas
              text={previewText}
              project={project}
              currentGrid={grid}
              currentUnicode={currentUnicode}
              gridWidth={gridWidth}
              gridHeight={gridHeight}
              dotShape={dotShape}
            />
          </div>
        </div>

        {/* Game Engine & Font Export Hub */}
        <div
          className={`p-2.5 border space-y-2.5 ${
            isLight ? 'bg-white border-stone-300' : 'bg-[var(--fcs-surface-inset)] border-stone-800'
          }`}
        >
          <div className="flex items-center space-x-1.5 text-xs font-extrabold text-emerald-900 dark:text-emerald-300">
            <Gamepad2 className="w-4 h-4 text-emerald-600" />
            <span>ゲーム & フォント書き出し</span>
          </div>
          <p className="text-[10px] leading-relaxed text-stone-500 dark:text-stone-400">
            Unity, Godot, Unreal, Phaser, Pygame やマイコン(Arduino/ESP32)用の各種フォーマットへ一括出力します。
          </p>

          {/* 1. Unified Font Format Selector & Direct Font Export */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-4 gap-1" role="group" aria-label="フォント出力形式">
              {PIXEL_FONT_FORMAT_OPTIONS.map((opt) => {
                const selected = exportFormat === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isExporting}
                    onClick={() => setExportFormat(opt.id)}
                    className={`py-1 px-1 text-[10px] font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                      selected
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : isLight
                          ? 'bg-stone-50 hover:bg-stone-100 border-stone-300 text-stone-700'
                          : 'bg-[var(--fcs-surface)] hover:bg-[var(--fcs-surface-hover)] border-stone-700 text-emerald-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={isExporting}
              onClick={() => handleExportFontFile(exportFormat)}
              className="w-full py-2 px-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black text-xs flex items-center justify-between border border-emerald-400 cursor-pointer"
              title={`作成したピクセルフォントを ${activeFormatSpec.label} 形式でダウンロード (${activeFormatSpec.badge})`}
            >
              <span className="flex items-center space-x-1.5">
                <Download className="w-3.5 h-3.5" />
                <span>{isExporting ? '書き出し中...' : activeFormatSpec.buttonLabel}</span>
              </span>
              <span className="text-[10px] font-mono uppercase bg-emerald-700/80 px-1 py-0.5">
                {activeFormatSpec.badge}
              </span>
            </button>

            {isExporting && (
              <div className="p-2 border border-emerald-500/30 bg-emerald-500/5 space-y-1 text-[10.5px]">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate font-bold">
                    {exportProgress?.stage || 'フォントを構築中...'}
                  </span>
                  <span className="font-mono shrink-0">{exportProgress?.percent ?? 0}%</span>
                </div>
                <div className="w-full h-1.5 bg-stone-200 dark:bg-stone-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-150"
                    style={{ width: `${Math.min(100, Math.max(0, exportProgress?.percent ?? 0))}%` }}
                  />
                </div>
                {onCancelExport && (
                  <button
                    type="button"
                    onClick={onCancelExport}
                    className="w-full py-1 px-2 text-[10px] font-bold border border-rose-400/50 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    <span>書き出しを中断</span>
                  </button>
                )}
              </div>
            )}

            {onOpenFullExportModal && (
              <button
                type="button"
                onClick={onOpenFullExportModal}
                className={`w-full py-1.5 px-2.5 border text-[11px] font-bold flex items-center justify-between transition-colors cursor-pointer ${
                  isLight
                    ? 'bg-stone-50 hover:bg-stone-100 border-stone-300 text-stone-700'
                    : 'bg-[var(--fcs-surface)] hover:bg-[var(--fcs-surface-hover)] border-stone-700 text-emerald-300'
                }`}
                title="詳細書き出し・プレビュー・サブセット設定画面を開く"
              >
                <span className="flex items-center space-x-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>詳細書き出し・プレビュー</span>
                </span>
                <span className="text-[10px] opacity-75">設定画面</span>
              </button>
            )}
          </div>

          {/* 2. Spritesheet */}
          <button
            onClick={handleExportSpritesheet}
            className={`w-full py-1.5 px-2.5 border text-xs font-bold flex items-center justify-between transition-colors cursor-pointer ${
              isLight
                ? 'bg-stone-50 hover:bg-stone-100 border-stone-300 text-stone-700'
                : 'bg-[var(--fcs-surface)] hover:bg-[var(--fcs-surface-hover)] border-stone-700 text-emerald-300'
            }`}
            title="全文字のスプライトシート(PNG)と座標定義(JSON)を出力"
          >
            <span className="flex items-center space-x-1.5">
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>スプライトシート (PNG+JSON)</span>
            </span>
            <Download className="w-3.5 h-3.5" />
          </button>

          {/* 3. C / C++ Array Header */}
          <button
            onClick={handleExportCHeader}
            className={`w-full py-1.5 px-2.5 border text-xs font-bold flex items-center justify-between transition-colors cursor-pointer ${
              isLight
                ? 'bg-stone-50 hover:bg-stone-100 border-stone-300 text-stone-700'
                : 'bg-[var(--fcs-surface)] hover:bg-[var(--fcs-surface-hover)] border-stone-700 text-emerald-300'
            }`}
            title="Arduino / Raspberry Pi / 組込み用 C言語ヘッダーファイル (.h) を出力"
          >
            <span className="flex items-center space-x-1.5">
              <Cpu className="w-3.5 h-3.5" />
              <span>組込み用 Cヘッダー (.h)</span>
            </span>
            <FileCode className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Status Note */}
        <div className="p-2 border border-emerald-500/20 bg-emerald-500/5 text-[10.5px] text-emerald-700 dark:text-emerald-400 space-y-1">
          <div className="flex items-center space-x-1 font-bold">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>リアルタイム自動保存中</span>
          </div>
          <div className="text-[10px] leading-tight opacity-80">
            ドットを打つたびにプロジェクトへ即座に記録されます。文字を切り替えても作業内容は保持されます。
          </div>
        </div>
      </div>
    </div>
  );
});
PixelExportPanel.displayName = 'PixelExportPanel';
