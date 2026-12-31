import React from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Crosshair,
  FileImage,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  HandwritingSheetLayout,
  SheetQuad,
  mapQuadPoint,
} from '../../utils/handwritingSheet';
import { ThemeClasses } from '../../utils/theme';
import { QuadCornerKey } from './types';

interface HandwritingScanStepProps {
  themeClasses: ThemeClasses;
  pages: string[][];
  safePageIdx: number;
  setSelectedPageIdx: (idx: number) => void;
  activePageChars: string[];
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  scanSvgRef: React.RefObject<SVGSVGElement | null>;
  scanCanvas: HTMLCanvasElement | null;
  scanPreviewUrl: string | null;
  markerQuad: SheetQuad | null;
  markerDetected: boolean;
  markerManuallyAdjusted: boolean;
  isMobileScanControlsOpen: boolean;
  setIsMobileScanControlsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  threshold: number;
  setThreshold: (v: number) => void;
  smoothing: number;
  setSmoothing: (v: number) => void;
  cropInsetPct: number;
  setCropInsetPct: (v: number) => void;
  contrast: number;
  setContrast: (v: number) => void;
  minArea: number;
  setMinArea: (v: number) => void;
  isProcessing: boolean;
  sliceProgress: { done: number; total: number } | null;
  isFullscreen: boolean;
  sheetLayout: HandwritingSheetLayout;
  handleLoadScanFile: (file: File) => void;
  handleRedetectMarkers: () => void;
  handleRotateScan: () => void;
  handleRunSlice: () => Promise<void>;
  handleCornerPointerDown: (corner: QuadCornerKey, e: React.PointerEvent<SVGGElement>) => void;
  handleCornerPointerMove: (e: React.PointerEvent<SVGGElement>) => void;
  handleCornerPointerUp: (e: React.PointerEvent<SVGGElement>) => void;
}

export const HandwritingScanStep: React.FC<HandwritingScanStepProps> = ({
  themeClasses,
  pages,
  safePageIdx,
  setSelectedPageIdx,
  activePageChars,
  fileInputRef,
  scanSvgRef,
  scanCanvas,
  scanPreviewUrl,
  markerQuad,
  markerDetected,
  markerManuallyAdjusted,
  isMobileScanControlsOpen,
  setIsMobileScanControlsOpen,
  threshold,
  setThreshold,
  smoothing,
  setSmoothing,
  cropInsetPct,
  setCropInsetPct,
  contrast,
  setContrast,
  minArea,
  setMinArea,
  isProcessing,
  sliceProgress,
  isFullscreen,
  sheetLayout,
  handleLoadScanFile,
  handleRedetectMarkers,
  handleRotateScan,
  handleRunSlice,
  handleCornerPointerDown,
  handleCornerPointerMove,
  handleCornerPointerUp,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-5 space-y-3">
        <div className={`rounded-xl border p-3 space-y-2 text-xs ${themeClasses.cardBg} ${themeClasses.border}`}>
          <div className="font-bold">対象ページ（割り当て文字）</div>
          {pages.length > 1 && (
            <div className="flex items-center gap-1 flex-wrap">
              {pages.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedPageIdx(idx)}
                  className={`px-2 py-0.5 rounded border text-[11px] font-bold tabular-nums cursor-pointer ${
                    safePageIdx === idx
                      ? themeClasses.accentBtn
                      : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                  }`}
                >
                  {idx + 1}枚目
                </button>
              ))}
            </div>
          )}
          <div className={`text-[11px] leading-relaxed break-all ${themeClasses.textMuted}`}>
            {activePageChars.join(' ')}
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleLoadScanFile(f);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className={`w-full py-2.5 px-3 rounded-xl border-2 border-dashed text-xs font-bold flex items-center justify-center gap-2 cursor-pointer ${themeClasses.border} ${themeClasses.subtoolbarBg} ${themeClasses.activeToolHover}`}
        >
          <FileImage className="w-4 h-4 shrink-0" />
          <span>{scanCanvas ? '別のスキャン・写真を選択' : 'スキャン・写真画像を選択 (PNG/JPG)'}</span>
        </button>

        {scanCanvas && (
          <div className="space-y-3 pt-1">
            <div className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
              markerManuallyAdjusted
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                : markerDetected
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
            }`}>
              <span className="flex items-center gap-1.5 min-w-0">
                {markerDetected || markerManuallyAdjusted ? (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">
                  {markerManuallyAdjusted
                    ? '四隅の枠を手動調整済み'
                    : markerDetected
                    ? '四隅の基準マーカーを検出済み'
                    : 'マーカー未検出（右図の四隅ハンドルで調整可）'}
                </span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsMobileScanControlsOpen((v) => !v)}
              aria-expanded={isMobileScanControlsOpen}
              className={`lg:hidden w-full py-2 px-3 rounded-lg border text-xs font-bold flex items-center justify-between cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
            >
              <span className="flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span>調整メニュー（回転・しきい値 {threshold}・余白 {cropInsetPct}%）</span>
              </span>
              {isMobileScanControlsOpen ? (
                <ChevronUp className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" />
              )}
            </button>

            <div className={`${isMobileScanControlsOpen ? 'space-y-3' : 'hidden lg:block lg:space-y-3'}`}>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={handleRedetectMarkers}
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  <Crosshair className="w-3.5 h-3.5 shrink-0" />
                  <span>マーカー再検出</span>
                </button>
                <button
                  type="button"
                  onClick={handleRotateScan}
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  <RotateCw className="w-3.5 h-3.5 shrink-0" />
                  <span>90°回転</span>
                </button>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="flex justify-between font-semibold">
                  <span>二値化しきい値（線の濃さ）</span>
                  <span className="font-mono tabular-nums">{threshold}</span>
                </span>
                <input
                  type="range"
                  min={60}
                  max={220}
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                  className="w-full accent-emerald-600"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="flex justify-between font-semibold">
                  <span>輪郭なめらかさ</span>
                  <span className="font-mono tabular-nums">{smoothing.toFixed(1)}</span>
                </span>
                <input
                  type="range"
                  min={0.5}
                  max={4.5}
                  step={0.1}
                  value={smoothing}
                  onChange={(e) => setSmoothing(Number(e.target.value))}
                  className="w-full accent-emerald-600"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="flex justify-between font-semibold">
                  <span>枠線内側トリミング余白</span>
                  <span className="font-mono tabular-nums">{cropInsetPct}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={12}
                  value={cropInsetPct}
                  onChange={(e) => setCropInsetPct(Number(e.target.value))}
                  className="w-full accent-emerald-600"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="flex justify-between font-semibold">
                  <span>コントラスト補正</span>
                  <span className="font-mono tabular-nums">{contrast.toFixed(1)}x</span>
                </span>
                <input
                  type="range"
                  min={0.5}
                  max={2.5}
                  step={0.1}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="w-full accent-emerald-600"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="flex justify-between font-semibold">
                  <span>微小ノイズ除去 (最小点数)</span>
                  <span className="font-mono tabular-nums">{minArea}点</span>
                </span>
                <input
                  type="range"
                  min={2}
                  max={40}
                  step={2}
                  value={minArea}
                  onChange={(e) => setMinArea(Number(e.target.value))}
                  className="w-full accent-emerald-600"
                />
              </label>
            </div>

            <button
              type="button"
              disabled={isProcessing || activePageChars.length === 0}
              onClick={handleRunSlice}
              className={`w-full py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${themeClasses.accentBtn}`}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>
                {isProcessing
                  ? sliceProgress
                    ? `切り出し中... (${sliceProgress.done}/${sliceProgress.total})`
                    : '切り出し・ベクター化中...'
                  : '全マスを切り出してベクター化'}
              </span>
            </button>
          </div>
        )}
      </div>

      <div className="lg:col-span-7 flex flex-col items-center justify-center gap-2">
        {scanPreviewUrl && markerQuad && scanCanvas ? (
          <>
            <div className={`relative w-full ${isFullscreen ? 'max-w-3xl' : 'max-w-md'} rounded-xl border border-stone-300 dark:border-stone-700 overflow-hidden bg-stone-100 dark:bg-stone-900 select-none`}>
              <img src={scanPreviewUrl} alt="スキャン画像プレビュー" className="w-full h-auto block pointer-events-none" />
              <svg
                ref={scanSvgRef}
                viewBox={`0 0 ${scanCanvas.width} ${scanCanvas.height}`}
                className="absolute inset-0 w-full h-full touch-none"
              >
                {/* Active cell overlay boxes so alignment is visibly verifiable */}
                {sheetLayout.cells.map((cell) => {
                  if (!activePageChars[cell.index]) return null;
                  const c1 = mapQuadPoint(markerQuad, cell.nx, cell.ny);
                  const c2 = mapQuadPoint(markerQuad, cell.nx + cell.nw, cell.ny);
                  const c3 = mapQuadPoint(markerQuad, cell.nx + cell.nw, cell.ny + cell.nh);
                  const c4 = mapQuadPoint(markerQuad, cell.nx, cell.ny + cell.nh);
                  return (
                    <polygon
                      key={cell.index}
                      points={`${c1.x},${c1.y} ${c2.x},${c2.y} ${c3.x},${c3.y} ${c4.x},${c4.y}`}
                      fill="rgba(16, 185, 129, 0.06)"
                      stroke="#10b981"
                      strokeOpacity={0.55}
                      strokeWidth={Math.max(1.5, scanCanvas.width * 0.002)}
                      className="pointer-events-none"
                    />
                  );
                })}

                <polygon
                  points={`${markerQuad.tl.x},${markerQuad.tl.y} ${markerQuad.tr.x},${markerQuad.tr.y} ${markerQuad.br.x},${markerQuad.br.y} ${markerQuad.bl.x},${markerQuad.bl.y}`}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth={Math.max(3, scanCanvas.width * 0.0045)}
                  strokeDasharray="12 8"
                  className="pointer-events-none"
                />

                {(
                  [
                    ['tl', '左上'],
                    ['tr', '右上'],
                    ['br', '右下'],
                    ['bl', '左下'],
                  ] as const
                ).map(([key, label]) => {
                  const pt = markerQuad[key];
                  const rVis = Math.max(12, scanCanvas.width * 0.015);
                  const rHit = Math.max(32, scanCanvas.width * 0.042);
                  return (
                    <g
                      key={key}
                      role="slider"
                      aria-label={`${label}マーカー位置調整`}
                      aria-valuetext={`${Math.round(pt.x)}, ${Math.round(pt.y)}`}
                      onPointerDown={(e) => handleCornerPointerDown(key, e)}
                      onPointerMove={handleCornerPointerMove}
                      onPointerUp={handleCornerPointerUp}
                      onPointerCancel={handleCornerPointerUp}
                      className="cursor-grab active:cursor-grabbing"
                    >
                      <circle cx={pt.x} cy={pt.y} r={rHit} fill="transparent" />
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={rVis}
                        fill="#10b981"
                        fillOpacity={0.88}
                        stroke="#ffffff"
                        strokeWidth={Math.max(2.5, scanCanvas.width * 0.004)}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>
            <p className={`text-[11px] text-center ${themeClasses.textMuted}`}>
              四隅の丸ハンドルをドラッグすると、黒四角の中心と各マス枠を手動調整できます
            </p>
          </>
        ) : (
          <div className={`p-12 rounded-xl border border-dashed text-center text-xs ${themeClasses.border} ${themeClasses.textMuted}`}>
            左のボタンからスキャンまたは撮影した原稿画像を読み込んでください。
          </div>
        )}
      </div>
    </div>
  );
};
