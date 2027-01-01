import React from 'react';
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
import {
  PIXEL_FONT_FORMAT_OPTIONS,
  PixelTextPreviewCanvas,
} from './PixelTextPreviewCanvas';

export interface PixelExportMobileViewProps {
  previewText: string;
  setPreviewText: (text: string) => void;
  exportFormat: ExportOutputFormat;
  setExportFormat: (format: ExportOutputFormat) => void;
  activeFormatSpec: (typeof PIXEL_FONT_FORMAT_OPTIONS)[number];
  handleExportFontFile: (format: ExportOutputFormat) => void;
  isExporting: boolean;
  exportProgress: FontWorkerProgress | null;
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
  pngScale: number;
  onPngScaleChange?: (scale: number) => void;
}

export const PixelExportMobileView: React.FC<PixelExportMobileViewProps> = ({
  previewText,
  setPreviewText,
  exportFormat,
  setExportFormat,
  activeFormatSpec,
  handleExportFontFile,
  isExporting,
  exportProgress,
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
  pngScale,
  onPngScaleChange,
}) => (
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
