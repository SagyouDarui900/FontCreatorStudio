import React from 'react';
import { Download, Printer, Upload } from 'lucide-react';
import {
  HANDWRITING_SHEET_PRESETS,
  HandwritingGuidePattern,
} from '../../utils/handwritingSheet';
import { ThemeClasses } from '../../utils/theme';
import { GridPresetId, WizardStep } from './types';

interface HandwritingExportStepProps {
  themeClasses: ThemeClasses;
  sheetTitle: string;
  setSheetTitle: (title: string) => void;
  selectedPresetId: string;
  setSelectedPresetId: (id: string) => void;
  customChars: string;
  setCustomChars: (chars: string) => void;
  chars: string[];
  pages: string[][];
  safePageIdx: number;
  setSelectedPageIdx: (idx: number) => void;
  gridPreset: GridPresetId;
  setGridPreset: (preset: GridPresetId) => void;
  guidePattern: HandwritingGuidePattern;
  setGuidePattern: (pattern: HandwritingGuidePattern) => void;
  showTraceChar: boolean;
  setShowTraceChar: (show: boolean) => void;
  isExportingHtml: boolean;
  previewSheetUrl: string | null;
  activePageChars: string[];
  isFullscreen: boolean;
  handleSelectPreset: (id: string) => void;
  handleDownloadPrintableHtml: () => Promise<void>;
  handleDownloadCurrentPng: () => void;
  setStep: (step: WizardStep) => void;
}

export const HandwritingExportStep: React.FC<HandwritingExportStepProps> = ({
  themeClasses,
  sheetTitle,
  setSheetTitle,
  selectedPresetId,
  setSelectedPresetId,
  customChars,
  setCustomChars,
  chars,
  pages,
  safePageIdx,
  setSelectedPageIdx,
  gridPreset,
  setGridPreset,
  guidePattern,
  setGuidePattern,
  showTraceChar,
  setShowTraceChar,
  isExportingHtml,
  previewSheetUrl,
  activePageChars,
  isFullscreen,
  handleSelectPreset,
  handleDownloadPrintableHtml,
  handleDownloadCurrentPng,
  setStep,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-5 space-y-3">
        <label className="block space-y-1">
          <span className={`text-xs font-bold ${themeClasses.textMuted}`}>シートタイトル</span>
          <input
            type="text"
            value={sheetTitle}
            onChange={(e) => setSheetTitle(e.target.value)}
            className={`w-full px-3 py-1.5 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
          />
        </label>

        <div className="space-y-1">
          <span className={`text-xs font-bold ${themeClasses.textMuted}`}>文字セットプリセット</span>
          <div className="flex flex-wrap gap-1">
            {HANDWRITING_SHEET_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectPreset(p.id)}
                className={`px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer ${
                  selectedPresetId === p.id
                    ? themeClasses.accentBtn
                    : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <label className="block space-y-1">
          <span className={`text-xs font-bold flex items-center justify-between ${themeClasses.textMuted}`}>
            <span>対象文字（編集可・重複自動除外）</span>
            <span className="font-mono tabular-nums">{chars.length}字 / 全{Math.max(1, pages.length)}枚</span>
          </span>
          <textarea
            rows={4}
            value={customChars}
            onChange={(e) => {
              setSelectedPresetId('custom');
              setCustomChars(e.target.value);
              setSelectedPageIdx(0);
            }}
            className={`w-full px-3 py-2 rounded-lg border text-xs leading-relaxed ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
          />
        </label>

        <div className={`p-2.5 rounded-xl border space-y-2 ${themeClasses.cardBg} ${themeClasses.border}`}>
          <div className="space-y-1">
            <span className={`text-[11px] font-bold block ${themeClasses.textMuted}`}>シート密度（1枚の文字数）</span>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: '4x5', label: '4×5 (20字・大)' },
                  { id: '5x6', label: '5×6 (30字・標準)' },
                  { id: '6x7', label: '6×7 (42字・省紙)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setGridPreset(opt.id);
                    setSelectedPageIdx(0);
                  }}
                  className={`py-1 px-1.5 rounded-md border text-[10.5px] font-bold cursor-pointer ${
                    gridPreset === opt.id
                      ? themeClasses.accentBtn
                      : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
            <div className="space-y-1">
              <span className={`text-[11px] font-bold block ${themeClasses.textMuted}`}>マス補助線</span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'cross', label: '十字' },
                    { id: 'jiugong', label: '九宮格' },
                    { id: 'none', label: '外枠のみ' },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGuidePattern(g.id)}
                    className={`py-1 px-1.5 rounded-md border text-[10.5px] font-bold cursor-pointer ${
                      guidePattern === g.id
                        ? themeClasses.accentBtn
                        : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 pt-3 sm:pt-4 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showTraceChar}
                onChange={(e) => setShowTraceChar(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 rounded shrink-0"
              />
              <span className="text-[11px] font-semibold">薄い水色のなぞり下絵を印刷</span>
            </label>
          </div>
        </div>

        {pages.length > 1 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`text-[11px] font-semibold ${themeClasses.textMuted}`}>ページ:</span>
            {pages.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setSelectedPageIdx(idx)}
                className={`px-2.5 py-1 rounded-md border text-xs font-bold tabular-nums cursor-pointer ${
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

        <div className="pt-1 space-y-2">
          <button
            type="button"
            disabled={pages.length === 0 || isExportingHtml}
            onClick={() => {
              void handleDownloadPrintableHtml();
            }}
            className={`w-full py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${themeClasses.accentBtn}`}
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>
              {isExportingHtml
                ? '印刷用HTMLを生成中...'
                : `印刷用A4 HTMLを保存（全${Math.max(1, pages.length)}枚）`}
            </span>
          </button>
          <button
            type="button"
            disabled={!previewSheetUrl}
            onClick={handleDownloadCurrentPng}
            className={`w-full py-2 px-3 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>現在のページをPNGで保存</span>
          </button>
          <button
            type="button"
            disabled={activePageChars.length === 0}
            onClick={() => setStep('scan')}
            className={`w-full py-2 px-3 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.accentText}`}
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>記入済み画像を取り込む →</span>
          </button>
        </div>
      </div>

      <div className="lg:col-span-7 flex flex-col items-center">
        {previewSheetUrl ? (
          <div className={`w-full ${isFullscreen ? 'max-w-2xl' : 'max-w-md'} rounded-xl border border-stone-300 dark:border-stone-700 overflow-hidden bg-white shadow-sm`}>
            <img
              src={previewSheetUrl}
              alt={`手書き原稿シート プレビュー ${safePageIdx + 1}枚目`}
              className="w-full h-auto block"
            />
          </div>
        ) : (
          <div className={`p-10 text-center text-xs ${themeClasses.textMuted}`}>
            対象文字を入力してください。
          </div>
        )}
      </div>
    </div>
  );
};
