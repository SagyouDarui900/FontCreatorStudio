import React, { useRef } from 'react';
import { Type, ShieldCheck, Layers, ChevronDown, ChevronUp } from 'lucide-react';
import { KANJI_RADICALS } from '../../data/kanjiRadicals';
import type { KangxiRadicalFullEntry } from '../../data/kangxi214Radicals';
import type { PathContour } from '../../types';
import { scaleContoursBetweenUpm } from '../../utils/path';
import {
  getOrExtractRadicalContours,
  RADICAL_FONT_OPTIONS,
  FontStyleOption,
} from '../../utils/radicalExtractor';
import type { ThemeClasses } from '../../utils/theme';
import type { DrawerTab } from './types';

export interface RadicalsTopControlsProps {
  isLight: boolean;
  themeClasses: ThemeClasses;
  selectedChar: string;
  suggestedRadicals: KangxiRadicalFullEntry[];
  activeTab: DrawerTab;
  setActiveTab: (tab: DrawerTab) => void;
  selectedFontStyle: FontStyleOption;
  extractFontFamily: string;
  extractWeight: number;
  isFontStyleExpanded: boolean;
  onToggleFontStyleExpanded: () => void;
  onSelectFontStyle: (opt: FontStyleOption) => void;
  onOpenLicenseModal: () => void;
  onInsertWithPlacement: (
    rawContours: PathContour[],
    partName?: string,
    defaultCategory?: string
  ) => void;
  showNotice: (msg: string) => void;
  baselineY: number;
  unitsPerEm: number | undefined;
}

const DRAWER_TABS: { id: DrawerTab; label: string }[] = [
  { id: 'preset', label: '定番部首' },
  { id: 'extract', label: 'フォント抽出' },
  { id: 'kangxi', label: '康熙214' },
  { id: 'shapes', label: '幾何図形' },
  { id: 'from_glyph', label: '文字合成' },
  { id: 'custom', label: 'マイパーツ' },
];

export const RadicalsTopControls: React.FC<RadicalsTopControlsProps> = ({
  isLight,
  themeClasses,
  selectedChar,
  suggestedRadicals,
  activeTab,
  setActiveTab,
  selectedFontStyle,
  extractFontFamily,
  extractWeight,
  isFontStyleExpanded,
  onToggleFontStyleExpanded,
  onSelectFontStyle,
  onOpenLicenseModal,
  onInsertWithPlacement,
  showNotice,
  baselineY,
  unitsPerEm,
}) => {
  const insertingSuggestedRef = useRef(false);
  return (
  <>
    {/* Smart Suggestion Bar: Automatic constituent radicals for selected character */}
    {suggestedRadicals.length > 0 && (
      <div
        className={`px-2.5 py-1.5 border-b flex items-center justify-between gap-2 text-xs shrink-0 min-w-0 ${
          isLight
            ? 'bg-emerald-50/90 border-emerald-200 text-emerald-950'
            : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-200'
        }`}
      >
        <div className="flex items-center gap-1 font-bold text-[11px] shrink-0">
          <Layers className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span className="whitespace-nowrap">「{selectedChar}」の推奨部首:</span>
        </div>
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar touch-scroll-x min-w-0">
          {suggestedRadicals.map((rad) => {
            const targetChar = rad.altChars?.[0] || rad.char;
            return (
              <button
                key={rad.number}
                type="button"
                onClick={() => {
                  if (insertingSuggestedRef.current) return;
                  insertingSuggestedRef.current = true;
                  const matched = KANJI_RADICALS.find(
                    (r) => r.char === targetChar || r.char === rad.char
                  );
                  getOrExtractRadicalContours(
                    targetChar,
                    'full',
                    selectedFontStyle.fontFamily,
                    selectedFontStyle.fontWeight,
                    baselineY,
                    unitsPerEm
                  )
                    .then((contours) => {
                      if (contours && contours.length > 0) {
                        onInsertWithPlacement(
                          contours,
                          `${rad.name} (${selectedFontStyle.label})`,
                          rad.category
                        );
                      } else if (matched && matched.contours.length > 0) {
                        onInsertWithPlacement(
                          scaleContoursBetweenUpm(matched.contours, 1000, unitsPerEm),
                          rad.name,
                          rad.category
                        );
                      } else {
                        showNotice('輪郭が見つかりませんでした');
                      }
                    })
                    .catch((err) => {
                      if (matched && matched.contours.length > 0) {
                        onInsertWithPlacement(
                          scaleContoursBetweenUpm(matched.contours, 1000, unitsPerEm),
                          rad.name,
                          rad.category
                        );
                        return;
                      }
                      console.error('Suggested radical extraction failed:', err);
                      showNotice('抽出に失敗しました。フォントまたは文字を確認してください');
                    })
                    .finally(() => {
                      insertingSuggestedRef.current = false;
                    });
                }}
                className={`px-2 py-0.5 rounded text-[10.5px] font-bold border transition-colors flex items-center gap-1 shrink-0 cursor-pointer overflow-hidden ${
                  isLight
                    ? 'bg-white border-emerald-300 text-emerald-900 hover:bg-emerald-100 shadow-xs'
                    : 'bg-[var(--fcs-surface-active)] border-[var(--fcs-border-strong)] text-emerald-100 hover:bg-[var(--fcs-surface-hover)] shadow-xs'
                }`}
                title={`「${rad.char}」(${rad.name}) を挿入`}
              >
                <span className="text-xs font-bold shrink-0">{rad.displayChar || rad.char}</span>
                {rad.altChars?.[0] && (
                  <span className="text-[9px] text-stone-500 font-normal shrink-0">({rad.altChars[0]})</span>
                )}
                <span className="text-[9px] truncate max-w-[55px]">{rad.name.split(' ')[0]}</span>
              </button>
            );
          })}
        </div>
      </div>
    )}

    {/* Tab Navigation */}
    <div
      className={`flex items-center overflow-x-auto no-scrollbar touch-scroll-x p-1 gap-1 border-b text-[11px] font-semibold shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
    >
      {DRAWER_TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => setActiveTab(tab.id)}
          className={`shrink-0 min-h-[40px] px-3 py-1.5 rounded text-center whitespace-nowrap transition-colors cursor-pointer ${
            activeTab === tab.id
              ? `${themeClasses.activeTool} border`
              : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
          }`}
          title={tab.label}
        >
          {tab.label}
        </button>
      ))}
    </div>

    {/* Font Style Selector for Radicals */}
    <div
      className={`px-2.5 py-1.5 border-b shrink-0 ${
        isFontStyleExpanded ? 'space-y-1' : ''
      } ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
    >
      <div className="flex items-center justify-between gap-1.5 text-[11px] min-w-0">
        <button
          type="button"
          onClick={onToggleFontStyleExpanded}
          aria-expanded={isFontStyleExpanded}
          aria-controls="radicals-font-style-panel"
          className={`flex-1 min-w-0 flex items-center justify-between gap-1.5 rounded py-0.5 -ml-1 px-1 text-left transition-colors cursor-pointer ${
            isLight ? 'hover:bg-emerald-50/70' : 'hover:bg-white/5'
          }`}
          title={
            isFontStyleExpanded
              ? '部首書体スタイルを折りたたむ'
              : '部首書体スタイルを展開'
          }
        >
          <span className={`font-bold flex items-center space-x-1 min-w-0 ${themeClasses.textPrimary}`}>
            <Type className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
            <span className="truncate">部首書体スタイル</span>
          </span>
          <span className="flex items-center gap-1 shrink-0">
            <span
              className={`text-[10px] font-medium px-1.5 py-0.5 rounded border whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`}
            >
              {selectedFontStyle.label}
            </span>
            {isFontStyleExpanded ? (
              <ChevronUp className={`w-3.5 h-3.5 shrink-0 ${themeClasses.textMuted}`} />
            ) : (
              <ChevronDown className={`w-3.5 h-3.5 shrink-0 ${themeClasses.textMuted}`} />
            )}
          </span>
        </button>
        <button
          type="button"
          onClick={onOpenLicenseModal}
          className={`inline-flex items-center gap-1 text-[10px] font-medium hover:underline cursor-pointer whitespace-nowrap shrink-0 ${themeClasses.accentText}`}
        >
          <ShieldCheck className="w-3 h-3 shrink-0" />
          <span className="hidden sm:inline">OFL 1.1 ライセンス一覧</span>
          <span className="sm:hidden">ライセンス</span>
        </button>
      </div>
      {isFontStyleExpanded && (
        <div id="radicals-font-style-panel" className="grid grid-cols-3 gap-1.5 text-[10.5px] sm:text-[11px]">
          {RADICAL_FONT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelectFontStyle(opt)}
              className={`min-w-0 py-1 px-1 rounded border text-center transition-colors flex items-center justify-center overflow-hidden cursor-pointer ${
                extractFontFamily === opt.fontFamily && extractWeight === opt.fontWeight
                  ? themeClasses.accentBtn
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`
              }`}
              title={`${opt.label} (${opt.subLabel})`}
            >
              <span
                className="truncate w-full text-center whitespace-nowrap"
                style={{ fontFamily: opt.fontFamily, fontWeight: opt.fontWeight }}
              >
                {opt.label}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  </>
  );
};
