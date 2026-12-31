import React from 'react';
import { Sparkles } from 'lucide-react';
import {
  BurasagariMode,
  KinsokuAdjustMode,
  KinsokuSetId,
  MojikumiConfig,
  ParagraphIndentPresetId,
} from '../../types';
import { TypesettingDimensions } from '../../utils/mojikumiEngine';
import { ThemeClasses } from '../../utils/theme';
import {
  BURASAGARI_OPTIONS,
  KINSOKU_ADJUST_OPTIONS,
  KINSOKU_OPTIONS,
  PARAGRAPH_INDENT_OPTIONS,
} from './mojikumiSidebarControls';

interface MojikumiDimensionsTabProps {
  isLight: boolean;
  themeClasses: ThemeClasses;
  fontSizeQ: number;
  onChangeFontSizeQ: (value: number) => void;
  lineFeedH: number;
  onChangeLineFeedH: (value: number) => void;
  charsPerLine: number;
  onChangeCharsPerLine: (value: number) => void;
  lineCount: number;
  onChangeLineCount: (value: number) => void;
  dimensions: TypesettingDimensions;
  isManuscriptMode: boolean;
}

export const MojikumiDimensionsTab: React.FC<MojikumiDimensionsTabProps> = ({
  isLight,
  themeClasses,
  fontSizeQ,
  onChangeFontSizeQ,
  lineFeedH,
  onChangeLineFeedH,
  charsPerLine,
  onChangeCharsPerLine,
  lineCount,
  onChangeLineCount,
  dimensions,
  isManuscriptMode,
}) => (
  <div className="space-y-4">
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold">文字サイズ（Q数）</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="文字サイズを0.5Q下げる"
            onClick={() => onChangeFontSizeQ(Math.max(8, Number((fontSizeQ - 0.5).toFixed(1))))}
            className={`w-8 h-8 md:w-7 md:h-7 rounded border text-[11px] font-bold flex items-center justify-center cursor-pointer shrink-0 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          >
            -
          </button>
          <span className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400 text-[11px] min-w-[110px] text-center">
            {fontSizeQ}Q ({dimensions.fontSizePt}pt / {(fontSizeQ * 0.25).toFixed(2)}mm)
          </span>
          <button
            type="button"
            aria-label="文字サイズを0.5Q上げる"
            onClick={() => onChangeFontSizeQ(Math.min(40, Number((fontSizeQ + 0.5).toFixed(1))))}
            className={`w-8 h-8 md:w-7 md:h-7 rounded border text-[11px] font-bold flex items-center justify-center cursor-pointer shrink-0 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          >
            +
          </button>
        </div>
      </div>
      <input
        type="range"
        min="8"
        max="40"
        step="0.5"
        value={fontSizeQ}
        onChange={(e) => onChangeFontSizeQ(Number(e.target.value))}
        className="w-full accent-emerald-600"
      />
      <div className="text-[10px] text-stone-400 flex justify-between">
        <span>最小: 8Q (本文小注)</span>
        <span>標準: 13〜15Q (書籍本文)</span>
        <span>最大: 40Q</span>
      </div>
    </div>

    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold">行送り（歯数 / H）</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="行送りを0.5H下げる"
            onClick={() => onChangeLineFeedH(Math.max(12, Number((lineFeedH - 0.5).toFixed(1))))}
            className={`w-8 h-8 md:w-7 md:h-7 rounded border text-[11px] font-bold flex items-center justify-center cursor-pointer shrink-0 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          >
            -
          </button>
          <span className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400 text-[11px] min-w-[110px] text-center">
            {lineFeedH}H ({dimensions.lineFeedPt}pt / {(lineFeedH * 0.25).toFixed(2)}mm)
          </span>
          <button
            type="button"
            aria-label="行送りを0.5H上げる"
            onClick={() => onChangeLineFeedH(Math.min(60, Number((lineFeedH + 0.5).toFixed(1))))}
            className={`w-8 h-8 md:w-7 md:h-7 rounded border text-[11px] font-bold flex items-center justify-center cursor-pointer shrink-0 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          >
            +
          </button>
        </div>
      </div>
      <input
        type="range"
        min="12"
        max="60"
        step="0.5"
        value={lineFeedH}
        onChange={(e) => onChangeLineFeedH(Number(e.target.value))}
        className="w-full accent-emerald-600"
      />
      <div className="text-[10px] text-stone-400 flex justify-between tabular-nums">
        <span>
          行間: {Math.max(0, dimensions.lineGapH)}H (
          {(Math.max(0, dimensions.lineGapH) * 0.25).toFixed(2)}mm)
        </span>
        <span>行送り比率: {Math.round((lineFeedH / fontSizeQ) * 100)}%</span>
      </div>
      {lineFeedH < fontSizeQ && (
        <div className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
          ※ 行送りが文字サイズ未満です（行同士が重なる設定）
        </div>
      )}
    </div>

    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold">1行字詰め（字数）</span>
        <div className="flex items-center gap-1">
          {!isManuscriptMode && (
            <button
              type="button"
              aria-label="1行字詰めを1字減らす"
              onClick={() => onChangeCharsPerLine(Math.max(10, charsPerLine - 1))}
              className={`w-8 h-8 md:w-7 md:h-7 rounded border text-[11px] font-bold flex items-center justify-center cursor-pointer shrink-0 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              -
            </button>
          )}
          <span className="font-mono tabular-nums font-bold text-[11px]">
            {isManuscriptMode ? '20 文字 (原稿用紙固定)' : `${charsPerLine} 文字`}
          </span>
          {!isManuscriptMode && (
            <button
              type="button"
              aria-label="1行字詰めを1字増やす"
              onClick={() => onChangeCharsPerLine(Math.min(45, charsPerLine + 1))}
              className={`w-8 h-8 md:w-7 md:h-7 rounded border text-[11px] font-bold flex items-center justify-center cursor-pointer shrink-0 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              +
            </button>
          )}
        </div>
      </div>
      <input
        type="range"
        min="10"
        max="45"
        step="1"
        value={isManuscriptMode ? 20 : charsPerLine}
        disabled={isManuscriptMode}
        onChange={(e) => onChangeCharsPerLine(Number(e.target.value))}
        className="w-full accent-emerald-600 disabled:opacity-50"
      />
    </div>

    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold">1ページ行数</span>
        <div className="flex items-center gap-1">
          {!isManuscriptMode && (
            <button
              type="button"
              aria-label="1ページ行数を1行減らす"
              onClick={() => onChangeLineCount(Math.max(4, lineCount - 1))}
              className={`w-8 h-8 md:w-7 md:h-7 rounded border text-[11px] font-bold flex items-center justify-center cursor-pointer shrink-0 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              -
            </button>
          )}
          <span className="font-mono tabular-nums font-bold text-[11px]">
            {isManuscriptMode ? '20 行 (原稿用紙固定)' : `${lineCount} 行`}
          </span>
          {!isManuscriptMode && (
            <button
              type="button"
              aria-label="1ページ行数を1行増やす"
              onClick={() => onChangeLineCount(Math.min(24, lineCount + 1))}
              className={`w-8 h-8 md:w-7 md:h-7 rounded border text-[11px] font-bold flex items-center justify-center cursor-pointer shrink-0 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              +
            </button>
          )}
        </div>
      </div>
      <input
        type="range"
        min="4"
        max="24"
        step="1"
        value={isManuscriptMode ? 20 : lineCount}
        disabled={isManuscriptMode}
        onChange={(e) => onChangeLineCount(Number(e.target.value))}
        className="w-full accent-emerald-600 disabled:opacity-50"
      />
    </div>

    {/* Calculated Box Dimensions Card */}
    <div
      className={`p-3 rounded-xl border space-y-2 ${
        isLight
          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
          : 'bg-emerald-950/40 border-emerald-800 text-emerald-200'
      }`}
    >
      <div className="font-bold text-xs flex items-center space-x-1.5">
        <Sparkles className="w-3.5 h-3.5" />
        <span>JIS X 4051 規範版面寸法計算</span>
      </div>
      <div className="space-y-1 font-mono tabular-nums text-[11px]">
        <div>
          <span className="font-sans text-stone-500">版面幅: </span>
          <strong>{dimensions.widthMm} mm</strong>
        </div>
        <div>
          <span className="font-sans text-stone-500">版面高: </span>
          <strong>{dimensions.heightMm} mm</strong>
        </div>
      </div>
    </div>
  </div>
);

interface MojikumiKinsokuTabProps {
  isLight: boolean;
  themeClasses: ThemeClasses;
  currentConfig: MojikumiConfig;
  onChangeKinsoku: (kinsoku: KinsokuSetId) => void;
  onChangeBurasagari: (burasagari: BurasagariMode) => void;
  onChangeParagraphIndent: (indent: ParagraphIndentPresetId) => void;
  onChangeKinsokuAdjust: (adjust: KinsokuAdjustMode) => void;
}

export const MojikumiKinsokuTab: React.FC<MojikumiKinsokuTabProps> = ({
  isLight,
  themeClasses,
  currentConfig,
  onChangeKinsoku,
  onChangeBurasagari,
  onChangeParagraphIndent,
  onChangeKinsokuAdjust,
}) => (
  <div className="space-y-4">
    <div className="space-y-1.5">
      <label className={`font-bold ${themeClasses.textPrimary}`}>
        禁則処理セット（JIS基準）
      </label>
      <div className="grid grid-cols-2 gap-1.5">
        {KINSOKU_OPTIONS.map((ks) => (
          <button
            key={ks.id}
            type="button"
            onClick={() => onChangeKinsoku(ks.id)}
            className={`p-2 rounded-lg border text-left text-xs transition-colors duration-150 ${
              currentConfig.kinsoku === ks.id
                ? isLight
                  ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-bold'
                  : 'bg-emerald-950/60 border-emerald-500 text-emerald-200 font-bold'
                : isLight
                ? 'bg-white border-stone-200 hover:bg-stone-50 text-stone-700'
                : `${themeClasses.cardBg} hover:opacity-90`
            }`}
          >
            {ks.name}
          </button>
        ))}
      </div>
    </div>

    <div className={`space-y-1.5 pt-2 border-t ${themeClasses.border}`}>
      <label className={`font-bold ${themeClasses.textPrimary}`}>
        句読点ぶら下がり設定
      </label>
      <div className="grid grid-cols-3 gap-1.5">
        {BURASAGARI_OPTIONS.map((bg) => (
          <button
            key={bg.id}
            type="button"
            onClick={() => onChangeBurasagari(bg.id)}
            className={`p-2 rounded-lg border text-center text-xs transition-colors duration-150 ${
              currentConfig.burasagari === bg.id
                ? isLight
                  ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-bold'
                  : 'bg-emerald-950/60 border-emerald-500 text-emerald-200 font-bold'
                : isLight
                ? 'bg-white border-stone-200 hover:bg-stone-50 text-stone-700'
                : `${themeClasses.cardBg} hover:opacity-90`
            }`}
          >
            {bg.name}
          </button>
        ))}
      </div>
    </div>

    {/* M18: paragraph indent */}
    <div className={`space-y-1.5 pt-2 border-t ${themeClasses.border}`}>
      <label className={`font-bold ${themeClasses.textPrimary}`}>
        段落字下げ
      </label>
      <div className="grid grid-cols-2 gap-1.5">
        {PARAGRAPH_INDENT_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={currentConfig.paragraphIndent === opt.id}
            onClick={() => onChangeParagraphIndent(opt.id)}
            className={`p-2 rounded-lg border text-left text-xs transition-colors duration-150 ${
              currentConfig.paragraphIndent === opt.id
                ? isLight
                  ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-bold'
                  : 'bg-emerald-950/60 border-emerald-500 text-emerald-200 font-bold'
                : isLight
                ? 'bg-white border-stone-200 hover:bg-stone-50 text-stone-700'
                : `${themeClasses.cardBg} hover:opacity-90`
            }`}
          >
            {opt.name}
          </button>
        ))}
      </div>
      <div className={`text-[10px] ${themeClasses.textMuted}`}>
        現在：{PARAGRAPH_INDENT_OPTIONS.find((o) => o.id === currentConfig.paragraphIndent)?.name}
        。プリセット変更ではこの値は変わりません。
      </div>
    </div>

    {/* M18: kinsoku adjust (push out / push in) */}
    <div className={`space-y-1.5 pt-2 border-t ${themeClasses.border}`}>
      <label className={`font-bold ${themeClasses.textPrimary}`}>
        禁則の追い出し・追い込み
      </label>
      <div className="grid grid-cols-2 gap-1.5">
        {KINSOKU_ADJUST_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={currentConfig.kinsokuAdjust === opt.id}
            onClick={() => onChangeKinsokuAdjust(opt.id)}
            className={`p-2 rounded-lg border text-center text-xs transition-colors duration-150 ${
              currentConfig.kinsokuAdjust === opt.id
                ? isLight
                  ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-bold'
                  : 'bg-emerald-950/60 border-emerald-500 text-emerald-200 font-bold'
                : isLight
                ? 'bg-white border-stone-200 hover:bg-stone-50 text-stone-700'
                : `${themeClasses.cardBg} hover:opacity-90`
            }`}
          >
            {opt.name}
          </button>
        ))}
      </div>
      <div className={`text-[10px] ${themeClasses.textMuted}`}>
        現在：{currentConfig.kinsokuAdjust === 'push_out' ? '追い出し' : '追い込み'}
        。プリセット変更ではこの値は変わりません。
      </div>
    </div>
  </div>
);
