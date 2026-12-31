import React from 'react';
import {
  Upload,
  Clipboard,
  Eye,
  Download,
  Check,
  RefreshCw,
  Image as ImageIcon,
  Plus,
} from 'lucide-react';
import { PathContour } from '../../types';
import { VectorizeFitMapping } from '../../utils/imageVectorizer';
import { contoursToSvgPath, getSafeGlyphViewBox } from '../../utils/path';
import { ThemeMode, ThemeClasses } from '../../utils/theme';
import { ModalAlert } from '../modals/ModalAlert';
import { SliderRow } from '../modals/SliderRow';

interface VectorizerTabContentProps {
  theme: ThemeMode;
  isLight: boolean;
  themeClasses: ThemeClasses;
  selectedChar: string;
  resolvedUnitsPerEm: number;
  imgFileInputRef: React.RefObject<HTMLInputElement | null>;
  isClipboardReadSupported: boolean;
  rawImageSrc: string | null;
  vectorContours: PathContour[];
  vectorFitMapping: VectorizeFitMapping | null;
  generatedSvgString: string;
  isProcessing: boolean;
  isVectorizePending: boolean;
  showOriginalOverlay: boolean;
  setShowOriginalOverlay: React.Dispatch<React.SetStateAction<boolean>>;
  vectorizeEmpty: boolean;
  threshold: number;
  setThreshold: React.Dispatch<React.SetStateAction<number>>;
  smoothing: number;
  setSmoothing: React.Dispatch<React.SetStateAction<number>>;
  contrast: number;
  setContrast: React.Dispatch<React.SetStateAction<number>>;
  brightness: number;
  setBrightness: React.Dispatch<React.SetStateAction<number>>;
  fitMargin: number;
  setFitMargin: React.Dispatch<React.SetStateAction<number>>;
  invert: boolean;
  setInvert: React.Dispatch<React.SetStateAction<boolean>>;
  minArea: number;
  setMinArea: React.Dispatch<React.SetStateAction<number>>;
  onImageFileUpload: (file: File) => void;
  onPasteClipboard: () => void;
  onDownloadSvg: () => void;
  onApplyContours: (contours: PathContour[], append: boolean) => void;
  onClose: () => void;
}

export const VectorizerTabContent: React.FC<VectorizerTabContentProps> = ({
  theme,
  isLight,
  themeClasses,
  selectedChar,
  resolvedUnitsPerEm,
  imgFileInputRef,
  isClipboardReadSupported,
  rawImageSrc,
  vectorContours,
  vectorFitMapping,
  generatedSvgString,
  isProcessing,
  isVectorizePending,
  showOriginalOverlay,
  setShowOriginalOverlay,
  vectorizeEmpty,
  threshold,
  setThreshold,
  smoothing,
  setSmoothing,
  contrast,
  setContrast,
  brightness,
  setBrightness,
  fitMargin,
  setFitMargin,
  invert,
  setInvert,
  minArea,
  setMinArea,
  onImageFileUpload,
  onPasteClipboard,
  onDownloadSvg,
  onApplyContours,
  onClose,
}) => (
  <div className="space-y-3">
    {/* Upload Toolbar */}
    <div className="flex flex-wrap gap-2 items-center">
      <input
        ref={imgFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImageFileUpload(f);
          e.target.value = '';
        }}
      />
      <button
        type="button"
        onClick={() => imgFileInputRef.current?.click()}
        className={`py-2 px-3.5 rounded-xl border border-transparent flex items-center space-x-1.5 font-bold min-h-[40px] sm:min-h-0 transition-colors cursor-pointer ${themeClasses.accentBtn}`}
      >
        <Upload className="w-3.5 h-3.5 shrink-0" />
        <span>画像ファイルを選択</span>
      </button>

      <button
        type="button"
        onClick={onPasteClipboard}
        disabled={!isClipboardReadSupported}
        title={isClipboardReadSupported ? undefined : 'お使いのブラウザはクリップボードの読み取りに非対応です'}
        className={`py-2 px-3 rounded-xl border flex items-center space-x-1.5 font-semibold min-h-[40px] sm:min-h-0 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover} disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        <Clipboard className={`w-3.5 h-3.5 shrink-0 ${themeClasses.textMuted}`} />
        <span>クリップボード貼り付け</span>
      </button>
      {!isClipboardReadSupported && (
        <span className={`text-[11px] ${themeClasses.textMuted}`}>
          お使いのブラウザはクリップボードの読み取りに非対応のため、貼り付けは使えません
        </span>
      )}

      {rawImageSrc && (
        <button
          type="button"
          onClick={() => setShowOriginalOverlay(!showOriginalOverlay)}
          className={`py-2 px-3 rounded-xl border flex items-center space-x-1.5 min-h-[40px] sm:min-h-0 transition-colors cursor-pointer ${
            showOriginalOverlay
              ? `${themeClasses.accentBadge} font-bold`
              : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
          }`}
        >
          <Eye className="w-3.5 h-3.5 shrink-0" />
          <span>元画像と重ねる</span>
        </button>
      )}
    </div>

    {!rawImageSrc ? (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        <div
          onClick={() => imgFileInputRef.current?.click()}
          className={`lg:col-span-6 p-6 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center space-y-2.5 cursor-pointer text-center transition-colors ${themeClasses.cardBg} ${themeClasses.accentBorder} hover:opacity-90`}
        >
          <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${themeClasses.accentBadge}`}>
            <ImageIcon className="w-6 h-6" />
          </div>
          <div>
            <p className="font-bold text-sm">手書き文字の写真やスケッチ画像をアップロード</p>
            <p className={`text-[11px] mt-1 ${themeClasses.textMuted}`}>
              高精度な輪郭抽出アルゴリズムによりベクター輪郭（SVGベジェ曲線）へ自動変換します
            </p>
          </div>
        </div>

        {/* Recommended Image Specification Guide */}
        <div
          className={`lg:col-span-6 p-3.5 sm:p-4 rounded-xl border text-[11px] space-y-2 flex flex-col justify-center ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        >
          <div className={`flex items-center space-x-1.5 font-bold text-xs ${themeClasses.accentText}`}>
            <span>フォント作成・ベクター変換の推奨画像規格</span>
          </div>
          <ul className={`space-y-1.5 pl-0.5 leading-relaxed ${themeClasses.textMuted}`}>
            <li className="flex items-start space-x-1.5">
              <span className={`font-bold shrink-0 ${themeClasses.accentText}`}>・推奨解像度:</span>
              <span>
                <strong className={themeClasses.textPrimary}>1000 × 1000 px</strong> 〜 <strong className={themeClasses.textPrimary}>2048 × 2048 px</strong> （正方形 1:1 比率）
                <span className="block text-[10px] opacity-80 mt-0.5">
                  ※標準EM正方形枠（UnitsPerEm 1000/1024）と1:1で対応し、高精度のベジェ曲線にトレースされます（最低512px角以上）。
                </span>
              </span>
            </li>
            <li className="flex items-start space-x-1.5">
              <span className={`font-bold shrink-0 ${themeClasses.accentText}`}>・コントラスト:</span>
              <span>
                <strong className={themeClasses.textPrimary}>白背景に濃い黒文字</strong>（はっきりしたモノクロ・高コントラスト）
              </span>
            </li>
            <li className="flex items-start space-x-1.5">
              <span className={`font-bold shrink-0 ${themeClasses.accentText}`}>・余白と配置:</span>
              <span>文字の上下左右に <strong className={themeClasses.textPrimary}>10%〜15% 程度の適度な余白</strong> を確保してください。</span>
            </li>
          </ul>
        </div>
      </div>
    ) : (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* Vectorizer Preview */}
        <div
          className={`relative aspect-square w-full max-h-[380px] mx-auto rounded-2xl border overflow-hidden flex items-center justify-center ${
            isLight ? 'bg-white' : 'bg-black/30'
          } ${themeClasses.border}`}
        >
          {/* Grid background */}
          <div
            className="absolute inset-0 opacity-15 pointer-events-none"
            style={{
              backgroundImage:
                'radial-gradient(circle, currentColor 1px, transparent 1px)',
              backgroundSize: '16px 16px',
            }}
          />

          {/* Original Image Overlay (fallback when fitMapping is unavailable) */}
          {showOriginalOverlay && rawImageSrc && !vectorFitMapping && (
            <img
              src={rawImageSrc}
              alt="Source"
              className="absolute inset-0 w-full h-full object-contain opacity-35 filter grayscale pointer-events-none"
            />
          )}

          {/* Generated Vector Contours + aligned source overlay */}
          <svg viewBox={getSafeGlyphViewBox(vectorContours, resolvedUnitsPerEm)} className="w-full h-full z-10 p-2">
            {showOriginalOverlay && rawImageSrc && vectorFitMapping && (
              <image
                href={rawImageSrc}
                x={vectorFitMapping.imageX}
                y={vectorFitMapping.imageY}
                width={vectorFitMapping.imageWidth}
                height={vectorFitMapping.imageHeight}
                opacity={0.35}
                preserveAspectRatio="none"
                className="pointer-events-none"
                style={{ filter: 'grayscale(100%)' }}
              />
            )}
            <path
              d={contoursToSvgPath(vectorContours)}
              fill={isLight ? '#064e3b' : '#34d399'}
              fillOpacity={0.85}
              fillRule="evenodd"
              stroke={isLight ? '#047857' : '#6ee7b7'}
              strokeWidth={3}
            />
          </svg>

          {isProcessing && (
            <div className="absolute inset-0 bg-black/45 flex items-center justify-center text-white space-x-2 z-20">
              <RefreshCw className="w-5 h-5 text-emerald-400" />
              <span className="text-xs font-bold">ベクター解析中...</span>
            </div>
          )}
        </div>

        {/* Parameters Controls */}
        <div className="space-y-3.5">
          <div
            className={`p-3.5 rounded-xl border space-y-3 ${themeClasses.cardBg} ${themeClasses.border}`}
          >
            <div className={`flex items-center justify-between gap-2 font-bold text-xs pb-2 border-b ${themeClasses.border}`}>
              <span className="flex items-center space-x-1.5">
                <span>ベクター化パラメーター調整</span>
              </span>
              <div className="flex items-center gap-2">
                <span className={`text-[10px] font-mono tabular-nums font-normal ${themeClasses.textMuted}`}>
                  輪郭数: {vectorContours.length}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setThreshold(128);
                    setSmoothing(2.5);
                    setContrast(1.1);
                    setBrightness(0);
                    setFitMargin(80);
                    setMinArea(8);
                    setInvert(false);
                  }}
                  className={`px-2 py-0.5 rounded border text-[10px] font-medium cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
                >
                  初期値に戻す
                </button>
              </div>
            </div>

            {vectorizeEmpty && !isProcessing && (
              <ModalAlert
                tone="warning"
                title="輪郭が見つかりませんでした"
                theme={theme}
              >
                閾値を調整してください。
              </ModalAlert>
            )}

            <SliderRow
              label="二値化の閾値 (しきい値)"
              value={threshold}
              min={20}
              max={240}
              step={1}
              onChange={setThreshold}
              theme={theme}
              themeClasses={themeClasses}
            />

            <SliderRow
              label="スムージング (滑らかさ / ノイズ除去)"
              value={smoothing}
              min={0.5}
              max={8.0}
              step={0.5}
              formatValue={(v) => v.toFixed(1)}
              onChange={setSmoothing}
              theme={theme}
              themeClasses={themeClasses}
            />

            <SliderRow
              label="コントラスト強調"
              value={contrast}
              min={0.5}
              max={2.5}
              step={0.1}
              unit="x"
              formatValue={(v) => v.toFixed(1)}
              onChange={setContrast}
              theme={theme}
              themeClasses={themeClasses}
            />

            <SliderRow
              label="明るさ補正"
              value={brightness}
              min={-100}
              max={100}
              step={5}
              onChange={setBrightness}
              theme={theme}
              themeClasses={themeClasses}
            />

            <SliderRow
              label="ノイズ除去 (最小輪郭点数)"
              value={minArea}
              min={2}
              max={80}
              step={2}
              unit="点"
              onChange={setMinArea}
              theme={theme}
              themeClasses={themeClasses}
            />

            <SliderRow
              label="配置余白 (EM枠内側マージン)"
              value={fitMargin}
              min={0}
              max={200}
              step={5}
              onChange={setFitMargin}
              theme={theme}
              themeClasses={themeClasses}
            />

            {/* Invert */}
            <label className="flex items-center justify-between pt-1 cursor-pointer select-none min-h-[36px]">
              <span className="text-[11px]">白黒を反転する（黒背景に白文字の場合）:</span>
              <input
                type="checkbox"
                checked={invert}
                onChange={(e) => setInvert(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 rounded shrink-0 ml-2"
              />
            </label>
          </div>

          {/* Action Buttons */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                onApplyContours(vectorContours, false);
                onClose();
              }}
              disabled={isProcessing || isVectorizePending || vectorContours.length === 0}
              className={`w-full py-2.5 px-3 min-h-[44px] sm:min-h-0 rounded-xl font-bold flex items-center justify-center space-x-1.5 transition-colors border border-transparent cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${themeClasses.accentBtn}`}
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>文字「{selectedChar}」に置き換え適用</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onApplyContours(vectorContours, true);
                  onClose();
                }}
                disabled={isProcessing || isVectorizePending || vectorContours.length === 0}
                className={`py-2 px-2.5 min-h-[40px] sm:min-h-0 rounded-xl border flex items-center justify-center space-x-1 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${themeClasses.cardBg} ${themeClasses.accentBorder} ${themeClasses.accentText} ${themeClasses.activeToolHover}`}
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>既存輪郭に追加</span>
              </button>

              <button
                type="button"
                onClick={onDownloadSvg}
                disabled={isProcessing || isVectorizePending || !generatedSvgString}
                className={`py-2 px-2.5 min-h-[40px] sm:min-h-0 rounded-xl border flex items-center justify-center space-x-1 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
              >
                <Download className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                <span>SVGファイル保存</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    )}
  </div>
);
