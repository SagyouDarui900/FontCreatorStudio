import React from 'react';
import {
  AlignHorizontalSpaceAround,
  AlignVerticalSpaceAround,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  SlidersHorizontal,
  ZoomIn,
} from 'lucide-react';
import type { ThemeClasses } from '../../utils/theme';
import type { WritingMode } from './types';

export const SAMPLE_PRESETS: Array<{ label: string; text: string }> = [
  { label: '基準比較', text: '永国あA' },
  { label: '漢字骨格', text: '永青木田' },
  { label: '和文かな', text: 'あいうえおかきくけこ' },
  { label: '欧文ペア', text: 'AVATAR To Wa' },
  { label: '約物組版', text: '「こんにちは」、世界。' },
  { label: 'カタカナ', text: 'フォントテスト' },
  { label: '数字', text: '0123456789' },
];

export interface MetricsTopControlsBarProps {
  sampleText: string;
  setSampleText: React.Dispatch<React.SetStateAction<string>>;
  setSelectedIndex: React.Dispatch<React.SetStateAction<number>>;
  isMobileControlsOpen: boolean;
  setIsMobileControlsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleLoadProjectSample: () => void;
  writingMode: WritingMode;
  setWritingMode: React.Dispatch<React.SetStateAction<WritingMode>>;
  showGuides: boolean;
  setShowGuides: React.Dispatch<React.SetStateAction<boolean>>;
  displayPx: number;
  setDisplayPx: React.Dispatch<React.SetStateAction<number>>;
  themeClasses: ThemeClasses;
}

export const MetricsTopControlsBar: React.FC<MetricsTopControlsBarProps> = ({
  sampleText,
  setSampleText,
  setSelectedIndex,
  isMobileControlsOpen,
  setIsMobileControlsOpen,
  handleLoadProjectSample,
  writingMode,
  setWritingMode,
  showGuides,
  setShowGuides,
  displayPx,
  setDisplayPx,
  themeClasses,
}) => (
  <div
    className={`p-3 rounded-xl border ${themeClasses.cardBg} ${themeClasses.border} flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-2.5 md:gap-3`}
  >
    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0 md:min-w-[260px]">
      <div className="flex items-center gap-2 w-full md:w-auto md:flex-1">
        <input
          type="text"
          value={sampleText}
          onChange={(e) => setSampleText(e.target.value)}
          className={`px-3 py-1.5 rounded-lg border text-sm font-sans min-w-0 flex-1 md:min-w-[220px] md:max-w-md ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
          placeholder="組版テスト文字列を入力..."
        />
        <button
          type="button"
          onClick={() => setIsMobileControlsOpen((v) => !v)}
          aria-expanded={isMobileControlsOpen}
          className={`md:hidden shrink-0 px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>詳細</span>
          {isMobileControlsOpen ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>
      </div>
      <div className={`${isMobileControlsOpen ? 'flex' : 'hidden md:flex'} flex-wrap items-center gap-1`}>
        {SAMPLE_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => {
              setSampleText(preset.text);
              setSelectedIndex(0);
            }}
            className={`px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${themeClasses.border} ${themeClasses.cardBg} ${themeClasses.textMuted} hover:border-[var(--fcs-selection-color)]`}
          >
            {preset.label}
          </button>
        ))}
        <button
          type="button"
          onClick={handleLoadProjectSample}
          className={`px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${themeClasses.accentBorder} ${themeClasses.accentBadge}`}
          title="プロジェクト内の作字済み文字を読み込む"
        >
          作字済から読込
        </button>
      </div>
    </div>

    <div className={`${isMobileControlsOpen ? 'flex' : 'hidden md:flex'} flex-wrap items-center gap-2`}>
      {/* Writing Mode Toggle */}
      <div className={`inline-flex rounded-lg border overflow-hidden ${themeClasses.border}`}>
        <button
          type="button"
          onClick={() => setWritingMode('horizontal')}
          className={`px-2.5 py-1.5 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
            writingMode === 'horizontal'
              ? themeClasses.accentBtn
              : `${themeClasses.cardBg} ${themeClasses.textMuted}`
          }`}
        >
          <AlignHorizontalSpaceAround className="w-3.5 h-3.5" />
          <span>横組み</span>
        </button>
        <button
          type="button"
          onClick={() => setWritingMode('vertical')}
          className={`px-2.5 py-1.5 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
            writingMode === 'vertical'
              ? themeClasses.accentBtn
              : `${themeClasses.cardBg} ${themeClasses.textMuted}`
          }`}
        >
          <AlignVerticalSpaceAround className="w-3.5 h-3.5" />
          <span>縦組み</span>
        </button>
      </div>

      {/* Guides Toggle */}
      <button
        type="button"
        onClick={() => setShowGuides((v) => !v)}
        className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer ${
          showGuides
            ? `${themeClasses.accentBadge} ${themeClasses.accentBorder}`
            : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`
        }`}
      >
        {showGuides ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
        <span>指標線</span>
      </button>

      {/* Scale slider */}
      <div className="flex items-center gap-1.5 px-2">
        <ZoomIn className={`w-3.5 h-3.5 ${themeClasses.textMuted}`} />
        <input
          type="range"
          min={56}
          max={160}
          step={4}
          value={displayPx}
          onChange={(e) => setDisplayPx(Number(e.target.value))}
          className="w-20 accent-[var(--fcs-selection-color)] cursor-pointer"
          aria-label="表示サイズ"
        />
        <span className="text-[11px] font-mono tabular-nums w-9 text-right">{displayPx}px</span>
      </div>
    </div>
  </div>
);
