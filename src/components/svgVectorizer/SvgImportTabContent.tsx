import React from 'react';
import { Upload, Clipboard, Check, Plus } from 'lucide-react';
import { PathContour } from '../../types';
import { SvgFitMode } from '../../utils/svgParser';
import { contoursToSvgPath, getSafeGlyphViewBox } from '../../utils/path';
import { ThemeMode, ThemeClasses } from '../../utils/theme';
import { ModalAlert } from '../modals/ModalAlert';

interface SvgImportTabContentProps {
  theme: ThemeMode;
  isLight: boolean;
  themeClasses: ThemeClasses;
  resolvedUnitsPerEm: number;
  svgFileInputRef: React.RefObject<HTMLInputElement | null>;
  isClipboardReadSupported: boolean;
  svgText: string;
  svgParsedContours: PathContour[];
  svgParseError: string | null;
  svgWarnings: string[];
  svgFileWarning: string | null;
  isSvgParsing: boolean;
  fitToEm: boolean;
  setFitToEm: React.Dispatch<React.SetStateAction<boolean>>;
  fitMode: SvgFitMode;
  setFitMode: React.Dispatch<React.SetStateAction<SvgFitMode>>;
  onSvgTextChange: (text: string) => void;
  onSvgFileUpload: (file: File) => void;
  onPasteClipboard: () => void;
  onApplyContours: (contours: PathContour[], append: boolean) => void;
  onClose: () => void;
}

export const SvgImportTabContent: React.FC<SvgImportTabContentProps> = ({
  theme,
  isLight,
  themeClasses,
  resolvedUnitsPerEm,
  svgFileInputRef,
  isClipboardReadSupported,
  svgText,
  svgParsedContours,
  svgParseError,
  svgWarnings,
  svgFileWarning,
  isSvgParsing,
  fitToEm,
  setFitToEm,
  fitMode,
  setFitMode,
  onSvgTextChange,
  onSvgFileUpload,
  onPasteClipboard,
  onApplyContours,
  onClose,
}) => (
  <div className="space-y-3">
    {/* SVG file upload toolbar */}
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <input
        ref={svgFileInputRef}
        type="file"
        accept=".svg,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onSvgFileUpload(f);
          e.target.value = '';
        }}
      />
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => svgFileInputRef.current?.click()}
          className={`py-2 px-3.5 rounded-xl border border-transparent flex items-center space-x-1.5 font-bold min-h-[40px] sm:min-h-0 transition-colors cursor-pointer ${themeClasses.accentBtn}`}
        >
          <Upload className="w-3.5 h-3.5 shrink-0" />
          <span>SVGファイルを選択</span>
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
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center space-x-1.5 text-[11px] cursor-pointer min-h-[32px]">
          <input
            type="checkbox"
            checked={fitToEm}
            onChange={(e) => {
              setFitToEm(e.target.checked);
            }}
            className="w-4 h-4 accent-emerald-600 rounded"
          />
          <span>{resolvedUnitsPerEm}×{resolvedUnitsPerEm} EM枠に自動フィット</span>
        </label>

        {fitToEm && (
          <label className="flex items-center space-x-1.5 text-[11px]">
            <span className={themeClasses.textMuted}>配置方法:</span>
            <select
              value={fitMode}
              onChange={(e) => setFitMode(e.target.value as SvgFitMode)}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium outline-hidden ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
            >
              <option value="center">中央配置</option>
              <option value="baseline">ベースライン合わせ</option>
              <option value="viewbox">viewBox 基準</option>
            </select>
          </label>
        )}
      </div>
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Textarea for SVG code */}
      <div className="space-y-1.5 flex flex-col">
        <span className="text-[11px] font-bold">SVG XMLコード貼り付け:</span>
        <textarea
          value={svgText}
          onChange={(e) => onSvgTextChange(e.target.value)}
          placeholder={`<svg viewBox="0 0 ${resolvedUnitsPerEm} ${resolvedUnitsPerEm}">\n  <path d="M 100 100 L 900 100 ..." />\n</svg>`}
          className={`flex-1 min-h-[200px] sm:min-h-[220px] p-3 rounded-xl border font-mono text-[11px] leading-relaxed resize-none outline-hidden ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
        />
        {svgParseError && (
          <ModalAlert tone="error" title={svgParseError} theme={theme} />
        )}
        {svgFileWarning && (
          <ModalAlert tone="warning" title={svgFileWarning} theme={theme} />
        )}
        {svgWarnings.length > 0 && (
          <ModalAlert tone="warning" title="SVGの読み込み時の注意" items={svgWarnings} theme={theme} />
        )}
      </div>

      {/* Preview */}
      <div className="space-y-3 flex flex-col">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold">抽出プレビュー:</span>
          {svgParsedContours.length > 0 && (
            <span className={`text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
              輪郭数: {svgParsedContours.length}
            </span>
          )}
        </div>
        <div
          className={`flex-1 min-h-[200px] sm:min-h-[220px] rounded-2xl border flex items-center justify-center p-3 relative overflow-hidden ${
            isLight ? 'bg-white' : 'bg-black/30'
          } ${themeClasses.border}`}
        >
          {svgParsedContours.length > 0 ? (
            // parseSvgStringToContours fits imported SVG contours into
            // the project EM box, so the preview uses the project UPM here.
            <svg viewBox={getSafeGlyphViewBox(svgParsedContours, resolvedUnitsPerEm)} className="w-full h-full">
              <path
                d={contoursToSvgPath(svgParsedContours)}
                fill={isLight ? '#064e3b' : '#34d399'}
                fillOpacity={0.9}
                fillRule="evenodd"
              />
            </svg>
          ) : (
            <div className={`text-center text-xs px-4 ${themeClasses.textMuted}`}>
              SVGデータが入力されるとここにプレビューが表示されます
            </div>
          )}
        </div>

        {/* Apply Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              onApplyContours(svgParsedContours, false);
              onClose();
            }}
            disabled={isSvgParsing || svgParsedContours.length === 0}
            className={`py-2.5 px-3 min-h-[44px] sm:min-h-0 rounded-xl font-bold flex items-center justify-center space-x-1.5 transition-colors border border-transparent cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${themeClasses.accentBtn}`}
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>文字に置き換え適用</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onApplyContours(svgParsedContours, true);
              onClose();
            }}
            disabled={isSvgParsing || svgParsedContours.length === 0}
            className={`py-2.5 px-3 min-h-[42px] sm:min-h-0 rounded-xl border flex items-center justify-center space-x-1 font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${themeClasses.cardBg} ${themeClasses.accentBorder} ${themeClasses.accentText} ${themeClasses.activeToolHover}`}
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>既存輪郭に追加</span>
          </button>
        </div>
      </div>
    </div>
  </div>
);
