import React, { useState } from 'react';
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
import { PixelExportMobileView } from './PixelExportMobileView';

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
      <PixelExportMobileView
        previewText={previewText}
        setPreviewText={setPreviewText}
        exportFormat={exportFormat}
        setExportFormat={setExportFormat}
        activeFormatSpec={activeFormatSpec}
        handleExportFontFile={handleExportFontFile}
        isExporting={isExporting}
        exportProgress={exportProgress}
        onCancelExport={onCancelExport}
        onOpenFullExportModal={onOpenFullExportModal}
        handleExportSpritesheet={handleExportSpritesheet}
        handleExportCHeader={handleExportCHeader}
        handleExportSinglePng={handleExportSinglePng}
        currentGlyph={currentGlyph}
        project={project}
        grid={grid}
        currentUnicode={currentUnicode}
        dotShape={dotShape}
        gridWidth={gridWidth}
        gridHeight={gridHeight}
        totalDrawnPixelGlyphs={totalDrawnPixelGlyphs}
        activePixelCount={activePixelCount}
        isLight={isLight}
        pngScale={pngScale}
        onPngScaleChange={onPngScaleChange}
      />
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
