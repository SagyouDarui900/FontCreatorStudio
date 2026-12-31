import React from 'react';
import { Printer, FileText } from 'lucide-react';
import { ThemeClasses } from '../../types';
import { SPECIMEN_TEXT_PATTERNS, SpecimenTextPatternId } from '../../utils/font';

interface ExportSpecimenSectionProps {
  themeClasses: ThemeClasses;
  isSpecimenBusy: boolean;
  specimenPattern: SpecimenTextPatternId;
  onSelectPattern: (pattern: SpecimenTextPatternId) => void;
  effectiveSpecimenCustomText: string;
  onChangeSpecimenCustomText: (text: string) => void;
  resolvedSpecimenSampleText: string;
  onPrintSpecimen: () => void;
  onDownloadSpecimenHtml: () => void;
}

export const ExportSpecimenSection: React.FC<ExportSpecimenSectionProps> = ({
  themeClasses,
  isSpecimenBusy,
  specimenPattern,
  onSelectPattern,
  effectiveSpecimenCustomText,
  onChangeSpecimenCustomText,
  resolvedSpecimenSampleText,
  onPrintSpecimen,
  onDownloadSpecimenHtml,
}) => {
  return (
    <div
      className={`p-3 rounded-xl border space-y-2.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
    >
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-start space-x-2.5 min-w-0">
          <Printer className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 mt-0.5 ${themeClasses.accentText}`} />
          <div className="min-w-0">
            <div className="text-xs font-bold">フォント見本帳（Specimen PDF / HTML）</div>
            <div className={`text-[11px] leading-relaxed break-words mt-0.5 jp-wrap ${themeClasses.textMuted}`}>
              収録グリフ一覧とサイズ別組版サンプルをA4印刷用レイアウトで出力します
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 w-full sm:w-auto shrink-0">
          <button
            type="button"
            disabled={isSpecimenBusy}
            onClick={onPrintSpecimen}
            className={`flex-1 sm:flex-initial min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${themeClasses.accentBtn}`}
          >
            <Printer className="w-3.5 h-3.5 shrink-0" />
            <span>見本帳 PDF印刷</span>
          </button>
          <button
            type="button"
            disabled={isSpecimenBusy}
            onClick={onDownloadSpecimenHtml}
            className={`flex-1 sm:flex-initial min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>見本帳 HTML</span>
          </button>
        </div>
      </div>

      {/* Specimen Sample Text Pattern Selector */}
      <div className={`pt-2 border-t space-y-2 ${themeClasses.border}`}>
        <div className="flex items-center justify-between gap-2">
          <span className={`text-[11px] font-semibold ${themeClasses.textPrimary}`}>
            見本帳テキスト
          </span>
          <span className={`text-[10px] ${themeClasses.textMuted}`}>
            {specimenPattern === 'custom'
              ? '自由入力の文章で見本帳を作成'
              : SPECIMEN_TEXT_PATTERNS.find((p) => p.id === specimenPattern)?.description}
          </span>
        </div>
        <div
          className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
          role="radiogroup"
          aria-label="見本帳サンプル文章パターン"
        >
          {SPECIMEN_TEXT_PATTERNS.map((preset) => {
            const active = specimenPattern === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onSelectPattern(preset.id)}
                className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold transition-colors truncate cursor-pointer ${
                  active
                    ? themeClasses.activeTool
                    : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`
                }`}
                title={`${preset.label}: ${preset.text}`}
              >
                {preset.label}
              </button>
            );
          })}
          <button
            type="button"
            role="radio"
            aria-checked={specimenPattern === 'custom'}
            onClick={() => onSelectPattern('custom')}
            className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold transition-colors truncate cursor-pointer ${
              specimenPattern === 'custom'
                ? themeClasses.activeTool
                : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`
            }`}
            title="任意の文章を自由に入力して見本帳に出力します"
          >
            任意の文章
          </button>
        </div>

        {specimenPattern === 'custom' ? (
          <textarea
            rows={2}
            value={effectiveSpecimenCustomText}
            onChange={(e) => onChangeSpecimenCustomText(e.target.value)}
            placeholder="見本帳に表示したい任意の文章を入力..."
            aria-label="見本帳の任意の文章"
            className={`w-full px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none leading-relaxed ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
          />
        ) : (
          <div
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] leading-relaxed line-clamp-2 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`}
          >
            {resolvedSpecimenSampleText}
          </div>
        )}
      </div>
    </div>
  );
};
