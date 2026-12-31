import React from 'react';
import {
  Upload,
  Camera,
  RotateCw,
  RefreshCw,
  ClipboardPaste,
} from 'lucide-react';
import { TraceSettings } from '../../types';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import { ModalAlert } from '../modals/ModalAlert';
import { SliderRow } from '../modals/SliderRow';
import {
  TRACE_SCALE_MAX,
  TRACE_SCALE_MIN,
  normalizeTraceRotation,
} from '../canvas/traceOptions';

interface TraceImageSectionProps {
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  traceSettings: TraceSettings;
  setTraceSettings: React.Dispatch<React.SetStateAction<TraceSettings>>;
  activeChar: string;
  applyMode: 'char' | 'global';
  setApplyMode: React.Dispatch<React.SetStateAction<'char' | 'global'>>;
  hasCharImage: boolean;
  currentImageSrc: string | undefined;
  isClipboardReadSupported: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  cameraInputRef: React.RefObject<HTMLInputElement | null>;
  handleFileInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handlePasteClipboardImage: () => Promise<void>;
  handleDeleteImage: () => void;
  handleResetPosition: () => void;
  roundedOffsetX: number;
  roundedOffsetY: number;
  imageOffsetXMin: number;
  imageOffsetXMax: number;
  imageOffsetYMin: number;
  imageOffsetYMax: number;
}

export const TraceImageSection: React.FC<TraceImageSectionProps> = ({
  theme,
  themeClasses,
  traceSettings,
  setTraceSettings,
  activeChar,
  applyMode,
  setApplyMode,
  hasCharImage,
  currentImageSrc,
  isClipboardReadSupported,
  fileInputRef,
  cameraInputRef,
  handleFileInputChange,
  handlePasteClipboardImage,
  handleDeleteImage,
  handleResetPosition,
  roundedOffsetX,
  roundedOffsetY,
  imageOffsetXMin,
  imageOffsetXMax,
  imageOffsetYMin,
  imageOffsetYMax,
}) => (
  <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
    {/* Left Col: Upload, Scope & Specs */}
    <div
      className={`lg:col-span-5 p-3 rounded-xl border space-y-2.5 ${themeClasses.cardBg} ${themeClasses.border}`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileInputChange}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileInputChange}
      />

      {/* Image scope: this character only, or all characters */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setApplyMode('char')}
          className={`py-2 px-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
            applyMode === 'char'
              ? themeClasses.activeTool
              : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
          }`}
          title="読み込んだ画像を現在選択中の文字だけに適用します"
        >
          この文字「{activeChar}」だけに適用
        </button>
        <button
          type="button"
          onClick={() => setApplyMode('global')}
          className={`py-2 px-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
            applyMode === 'global'
              ? themeClasses.activeTool
              : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
          }`}
          title="読み込んだ画像をすべての文字に適用します"
        >
          全体に適用
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className={`py-2 px-2.5 rounded-lg border flex items-center justify-center space-x-1.5 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
        >
          <Upload className={`w-3.5 h-3.5 ${themeClasses.accentText}`} />
          <span className="font-semibold text-[11px]">画像ファイル読込</span>
        </button>

        <button
          type="button"
          onClick={() => cameraInputRef.current?.click()}
          className={`py-2 px-2.5 rounded-lg border flex items-center justify-center space-x-1.5 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
        >
          <Camera className={`w-3.5 h-3.5 ${themeClasses.accentText}`} />
          <span className="font-semibold text-[11px]">カメラで看板撮影</span>
        </button>

        <button
          type="button"
          onClick={handlePasteClipboardImage}
          disabled={!isClipboardReadSupported}
          title={isClipboardReadSupported ? undefined : 'お使いのブラウザはクリップボードの読み取りに非対応です'}
          className={`py-2 px-2.5 rounded-lg border flex items-center justify-center space-x-1.5 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover} disabled:opacity-50 disabled:cursor-not-allowed`}
        >
          <ClipboardPaste className={`w-3.5 h-3.5 ${themeClasses.accentText}`} />
          <span className="font-semibold text-[11px]">クリップボード貼付</span>
        </button>
        {!isClipboardReadSupported && (
          <span className={`text-[11px] ${themeClasses.textMuted}`}>
            お使いのブラウザはクリップボードの読み取りに非対応のため、貼り付けは使えません
          </span>
        )}
      </div>

      {applyMode === 'global' && hasCharImage && (
        <div className={`text-[11px] leading-snug rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}>
          <span>
            この文字「{activeChar}」には専用画像があるため、全体に適用してもこの文字の表示は変わりません。
          </span>
          <button
            type="button"
            onClick={() => setApplyMode('char')}
            className={`shrink-0 underline font-semibold cursor-pointer ${themeClasses.accentText}`}
          >
            この文字に切替
          </button>
        </div>
      )}

      {currentImageSrc && (
        <div className={`flex items-center justify-between gap-2 pt-1.5 border-t text-[11px] font-medium ${themeClasses.border} ${themeClasses.accentText}`}>
          <span className="flex items-center space-x-1 min-w-0 truncate">
            <span>
              {hasCharImage
                ? `画像を読み込みました（この文字「${activeChar}」専用）`
                : '画像を読み込みました（全体共通）'}
            </span>
          </span>
          <button
            type="button"
            onClick={handleDeleteImage}
            className="text-rose-600 hover:underline cursor-pointer shrink-0 whitespace-nowrap"
          >
            {hasCharImage ? 'この文字の画像を削除' : '全体の画像を削除'}
          </button>
        </div>
      )}

      <p className={`text-[11px] leading-snug ${themeClasses.textMuted}`}>
        下絵画像はプロジェクトに保存されません。リロードやバックアップ復元で消えます。
      </p>

      {/* Recommended Image Specification Guide */}
      <ModalAlert tone="info" title="推奨画像仕様（フォント下絵・トレース用）" theme={theme}>
        <ul className="space-y-0.5">
          <li>・<strong>推奨サイズ:</strong> 1000 × 1000 px 〜 2048 × 2048 px （1:1 正方形 / FontForge規格適合）</li>
          <li>・<strong>背景・輪郭:</strong> 白背景に濃い黒文字（高コントラストなモノクロ）</li>
          <li>・<strong>余白:</strong> 周囲に10〜15%の適度な余白</li>
        </ul>
      </ModalAlert>
    </div>

    {/* Right Col: Photo Positioning & Adjustments */}
    <div
      className={`lg:col-span-7 p-3 rounded-xl border space-y-2.5 ${themeClasses.cardBg} ${themeClasses.border}`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-1.5 font-semibold">
          <span className={themeClasses.textPrimary}>
            写真の位置・サイズ・補正調整
          </span>
        </div>
        <button
          type="button"
          onClick={handleResetPosition}
          className={`min-h-[44px] px-3 py-2 rounded-lg border flex items-center space-x-1 text-[11px] transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>位置リセット</span>
        </button>
      </div>

      {/* Sliders: Scale & Position */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="space-y-1">
          <SliderRow
            label="拡大・縮小倍率"
            value={Math.round((traceSettings.scale ?? 1) * 100)}
            min={Math.round(TRACE_SCALE_MIN * 100)}
            max={Math.round(TRACE_SCALE_MAX * 100)}
            step={5}
            unit="%"
            showNumberInput
            onChange={(v) => setTraceSettings((s) => ({ ...s, scale: v / 100 }))}
            theme={theme}
            themeClasses={themeClasses}
          />
          {/* Quick Fit Presets */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className={`text-[10px] shrink-0 ${themeClasses.textMuted}`}>推奨サイズ:</span>
            <button
              type="button"
              onClick={() => setTraceSettings((s) => ({ ...s, scale: 0.78 }))}
              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold transition-colors cursor-pointer ${
                Math.abs((traceSettings.scale ?? 1) - 0.78) < 0.02
                  ? themeClasses.accentBtn
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
              }`}
            >
              仮名 78%
            </button>
            <button
              type="button"
              onClick={() => setTraceSettings((s) => ({ ...s, scale: 0.85 }))}
              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold transition-colors cursor-pointer ${
                Math.abs((traceSettings.scale ?? 1) - 0.85) < 0.02
                  ? themeClasses.accentBtn
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
              }`}
            >
              漢字 85%
            </button>
            <button
              type="button"
              onClick={() => setTraceSettings((s) => ({ ...s, scale: 1.0 }))}
              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold transition-colors cursor-pointer ${
                Math.abs((traceSettings.scale ?? 1) - 1.0) < 0.02
                  ? themeClasses.accentBtn
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
              }`}
            >
              100%
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <SliderRow
            label="回転角度"
            value={normalizeTraceRotation(traceSettings.rotation ?? 0)}
            min={-180}
            max={180}
            step={1}
            unit="°"
            showNumberInput
            onChange={(v) => setTraceSettings((s) => ({ ...s, rotation: normalizeTraceRotation(v) }))}
            theme={theme}
            themeClasses={themeClasses}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="space-y-1">
          <SliderRow
            label="X位置 (左右移動)"
            value={roundedOffsetX}
            min={imageOffsetXMin}
            max={imageOffsetXMax}
            step={5}
            unit="px"
            showNumberInput
            onChange={(v) => setTraceSettings((s) => ({ ...s, offsetX: v }))}
            theme={theme}
            themeClasses={themeClasses}
          />
        </div>

        <div className="space-y-1">
          <SliderRow
            label="Y位置 (上下移動)"
            value={roundedOffsetY}
            min={imageOffsetYMin}
            max={imageOffsetYMax}
            step={5}
            unit="px"
            showNumberInput
            onChange={(v) => setTraceSettings((s) => ({ ...s, offsetY: v }))}
            theme={theme}
            themeClasses={themeClasses}
          />
        </div>
      </div>

      {/* Photo Enhancements: Contrast, Grayscale, Invert */}
      <div className={`pt-2 border-t grid grid-cols-1 lg:grid-cols-4 gap-2 ${themeClasses.border}`}>
        <label className="flex items-center space-x-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(traceSettings.grayscale)}
            onChange={(e) => setTraceSettings((s) => ({ ...s, grayscale: e.target.checked }))}
            className="w-3.5 h-3.5 accent-[var(--fcs-selection-color)] rounded-sm"
          />
          <span className="text-[11px]">白黒化 (Monochrome)</span>
        </label>

        <label className="flex items-center space-x-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(traceSettings.invert)}
            onChange={(e) => setTraceSettings((s) => ({ ...s, invert: e.target.checked }))}
            className="w-3.5 h-3.5 accent-[var(--fcs-selection-color)] rounded-sm"
          />
          <span className="text-[11px]">ネガ反転 (白黒逆転)</span>
        </label>

        <label className="flex items-center space-x-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(traceSettings.flipH)}
            onChange={(e) => setTraceSettings((s) => ({ ...s, flipH: e.target.checked }))}
            className="w-3.5 h-3.5 accent-[var(--fcs-selection-color)] rounded-sm"
          />
          <span className="text-[11px]">左右反転</span>
        </label>

        <label className="flex items-center space-x-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(traceSettings.flipV)}
            onChange={(e) => setTraceSettings((s) => ({ ...s, flipV: e.target.checked }))}
            className="w-3.5 h-3.5 accent-[var(--fcs-selection-color)] rounded-sm"
          />
          <span className="text-[11px]">上下反転</span>
        </label>

        <button
          type="button"
          onClick={() =>
            setTraceSettings((s) => ({
              ...s,
              rotation: normalizeTraceRotation((s.rotation || 0) + 90),
            }))
          }
          className={`min-h-[44px] py-1 px-2 rounded-lg border text-[11px] font-semibold flex items-center justify-center space-x-1 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
        >
          <RotateCw className="w-3 h-3" />
          <span>90°回転</span>
        </button>
      </div>

      {/* Contrast Slider */}
      <div className="space-y-1">
        <SliderRow
          label="コントラスト強調 (看板の文字輪郭をくっきり化)"
          value={Math.round((traceSettings.contrast || 1) * 100)}
          min={50}
          max={300}
          step={10}
          unit="%"
          showNumberInput
          onChange={(v) => setTraceSettings((s) => ({ ...s, contrast: v / 100 }))}
          theme={theme}
          themeClasses={themeClasses}
        />
      </div>

      {/* Brightness Slider */}
      <div className="space-y-1">
        <SliderRow
          label="明るさ"
          value={Math.round((traceSettings.brightness ?? 1) * 100)}
          min={50}
          max={200}
          step={10}
          unit="%"
          showNumberInput
          onChange={(v) => setTraceSettings((s) => ({ ...s, brightness: v / 100 }))}
          theme={theme}
          themeClasses={themeClasses}
        />
      </div>
    </div>
  </div>
);
