import React, { useState, useMemo } from 'react';
import { X, Sliders, ArrowLeftRight, Check } from 'lucide-react';
import { FontProject, GlyphData } from '../types';
import { ThemeMode, getThemeClasses } from '../utils/theme';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import { resolveCanvasMetrics } from '../utils/font/constants';

interface MetricsWindowModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  theme: ThemeMode;
  onShowToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onCommitHistory?: () => void;
}

export const MetricsWindowModal: React.FC<MetricsWindowModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  theme,
  onShowToast,
  onCommitHistory,
}) => {
  const themeClasses = getThemeClasses(theme);
  const [sampleText, setSampleText] = useState('あいうえお漢字 Typography 0123');
  const [selectedUnicode, setSelectedUnicode] = useState<number>(0x3042);
  const upm = project.metadata?.unitsPerEm || 1000;

  const glyphList = useMemo(() => {
    return Object.values(project.glyphs || {}).sort((a, b) => a.unicode - b.unicode);
  }, [project.glyphs]);

  const activeGlyph = project.glyphs[selectedUnicode];

  const handleUpdateLsb = (val: number) => {
    if (!activeGlyph) return;
    onCommitHistory?.();
    setProject((prev) => {
      const g = prev.glyphs[selectedUnicode];
      if (!g) return prev;
      return {
        ...prev,
        glyphs: {
          ...prev.glyphs,
          [selectedUnicode]: { ...g, lsb: val },
        },
      };
    });
  };

  const handleUpdateAdv = (val: number) => {
    if (!activeGlyph) return;
    onCommitHistory?.();
    setProject((prev) => {
      const g = prev.glyphs[selectedUnicode];
      if (!g) return prev;
      return {
        ...prev,
        glyphs: {
          ...prev.glyphs,
          [selectedUnicode]: { ...g, advanceWidth: val },
        },
      };
    });
  };

  if (!isOpen) return null;

  return (
    <ModalShell
      title="ライブメトリクス・カーニング調整"
      subtitle="組版プレビューと全文字のサイドベアリング・送り幅をリアルタイム微調整"
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="5xl"
      onClose={onClose}
    >
      <div className="space-y-6 p-4">
        {/* Sample Typesetting Strip */}
        <div className={`p-6 rounded-2xl border ${themeClasses.cardBg} ${themeClasses.border} space-y-3`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold opacity-70">リアルタイム組版ストリップ</span>
            <input
              type="text"
              value={sampleText}
              onChange={(e) => setSampleText(e.target.value)}
              className={`px-3 py-1.5 rounded-lg border text-sm ${themeClasses.cardBg} ${themeClasses.border} w-72`}
              placeholder="サンプル文字列を入力..."
            />
          </div>
          <div className="p-4 bg-white dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto min-h-[90px] flex items-center">
            <div className="text-3xl tracking-normal font-sans text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {sampleText}
            </div>
          </div>
        </div>

        {/* Glyph Metrics Adjuster */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className={`p-4 rounded-xl border ${themeClasses.cardBg} ${themeClasses.border} space-y-3 md:col-span-1`}>
            <h3 className="text-sm font-bold">グリフ選択 ({glyphList.length}文字)</h3>
            <div className="max-h-64 overflow-y-auto space-y-1 pr-1">
              {glyphList.map((g) => (
                <button
                  key={g.unicode}
                  onClick={() => setSelectedUnicode(g.unicode)}
                  className={`w-full px-3 py-2 text-left rounded-lg text-xs font-mono flex items-center justify-between transition-colors ${
                    selectedUnicode === g.unicode
                      ? `${themeClasses.accentBorder} ${themeClasses.accentBadge} font-bold`
                      : `${themeClasses.cardBg} hover:bg-slate-100 dark:hover:bg-slate-800`
                  }`}
                >
                  <span>{g.char || String.fromCodePoint(g.unicode)}</span>
                  <span className="opacity-60">U+{g.unicode.toString(16).toUpperCase().padStart(4, '0')}</span>
                </button>
              ))}
            </div>
          </div>

          <div className={`p-4 rounded-xl border ${themeClasses.cardBg} ${themeClasses.border} space-y-4 md:col-span-2`}>
            <div className="flex items-center justify-between border-b pb-3 border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold">
                  {activeGlyph?.char || '—'} (U+{selectedUnicode.toString(16).toUpperCase().padStart(4, '0')})
                </h3>
                <p className="text-xs opacity-60">UPM: {upm}</p>
              </div>
            </div>

            {activeGlyph ? (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-medium">
                    <span>左サイドベアリング (LSB):</span>
                    <span className="font-mono">{activeGlyph.lsb} px</span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={300}
                    value={activeGlyph.lsb}
                    onChange={(e) => handleUpdateLsb(Number(e.target.value))}
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-medium">
                    <span>送り幅 (Advance Width):</span>
                    <span className="font-mono">{activeGlyph.advanceWidth} px</span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={upm * 1.5}
                    value={activeGlyph.advanceWidth}
                    onChange={(e) => handleUpdateAdv(Number(e.target.value))}
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs opacity-60 py-8 text-center">グリフが選択されていません</p>
            )}
          </div>
        </div>
      </div>

      <ModalFooter
        primaryLabel="閉じる"
        onPrimary={onClose}
        themeClasses={themeClasses}
      />
    </ModalShell>
  );
};
