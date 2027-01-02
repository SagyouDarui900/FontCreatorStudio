import React from 'react';
import { MoveHorizontal } from 'lucide-react';
import type { GlyphData, PathContour } from '../../types';
import { isPixelOnlyGlyph } from '../../utils/glyphCompletion';
import type { ThemeClasses } from '../../utils/theme';

export type MetricsWritingMode = 'horizontal' | 'vertical';

export interface StripGlyphLayout {
  index: number;
  char: string;
  unicode: number;
  glyph: GlyphData | undefined;
  contours: PathContour[];
  svgPath: string;
  lsbShiftX: number;
  bbox: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
  effectiveLsb: number;
  advanceWidth: number;
  rsb: number;
  vertAdvance: number;
  kernWithPrev: number;
  xStart: number;
  yStart: number;
  hasVector: boolean;
}

export interface MetricsNumericalTableProps {
  layouts: StripGlyphLayout[];
  writingMode: MetricsWritingMode;
  selectedIndex: number;
  setSelectedIndex: (index: number) => void;
  isLight: boolean;
  themeClasses: ThemeClasses;
  tableEditCommitKeyRef: React.MutableRefObject<string | null>;
  applyGlyphLsb: (unicode: number, nextLsb: number, recordHistory: boolean) => void;
  applyGlyphAdvance: (unicode: number, nextAdv: number, recordHistory: boolean) => void;
  applyGlyphVertAdvance: (unicode: number, nextVertAdv: number, recordHistory: boolean) => void;
  applyPairKerning: (leftChar: string, rightChar: string, nextVal: number, recordHistory: boolean) => void;
}

/**
 * Editable numerical metrics table rendered below the live typesetting strip.
 */
export const MetricsNumericalTable: React.FC<MetricsNumericalTableProps> = ({
  layouts,
  writingMode,
  selectedIndex,
  setSelectedIndex,
  themeClasses,
  tableEditCommitKeyRef,
  applyGlyphLsb,
  applyGlyphAdvance,
  applyGlyphVertAdvance,
  applyPairKerning,
}) => {
  const clearCommitKey = () => {
    tableEditCommitKeyRef.current = null;
  };

  const makeChangeHandler = (
    editKey: string,
    onValid: (val: number, shouldRecord: boolean) => void
  ) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw.trim() === '') return;
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    const shouldRecord = tableEditCommitKeyRef.current !== editKey;
    tableEditCommitKeyRef.current = editKey;
    onValid(val, shouldRecord);
  };

  return (
    <div className={`rounded-xl border overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}>
      <div className="px-3 py-2 border-b border-stone-200/70 dark:border-stone-800 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-bold">
          <MoveHorizontal className={`w-4 h-4 ${themeClasses.accentText}`} />
          <span>数値メトリクステーブル（{layouts.length} 文字）</span>
        </div>
        <span className={`text-[11px] font-mono ${themeClasses.textMuted}`}>
          L=LSB / W=送り幅 / K=ペアカーニング / VH=縦送り
        </span>
      </div>

      <div className="overflow-x-auto max-h-60">
        <table className="w-full text-xs font-mono tabular-nums border-collapse">
          <thead>
            <tr className={`border-b ${themeClasses.border} ${themeClasses.textMuted} text-left`}>
              <th className="py-2 px-3">#</th>
              <th className="py-2 px-3">文字</th>
              <th className="py-2 px-3">コード</th>
              <th className="py-2 px-3">LSB</th>
              <th className="py-2 px-3">
                {writingMode === 'vertical' ? '縦送り (VH)' : '送り幅 (Adv)'}
              </th>
              <th className="py-2 px-3">RSB</th>
              <th className="py-2 px-3">ペアカーニング (前字と)</th>
            </tr>
          </thead>
          <tbody>
            {layouts.map((item) => {
              const isRowActive = item.index === selectedIndex;
              const missingGlyph = !item.glyph;
              const isLockedGlyph = Boolean(item.glyph?.locked);
              const isPixelOnly = isPixelOnlyGlyph(item.glyph);
              const glyphInputDisabled = missingGlyph || isLockedGlyph;
              return (
                <tr
                  key={`row-${item.index}-${item.unicode}`}
                  onClick={() => setSelectedIndex(item.index)}
                  className={`border-b last:border-b-0 ${themeClasses.border} cursor-pointer transition-colors ${
                    isRowActive
                      ? themeClasses.subtoolbarBg
                      : 'hover:bg-stone-500/5'
                  }`}
                >
                  <td className={`py-1.5 px-3 ${themeClasses.textMuted}`}>{item.index + 1}</td>
                  <td className="py-1.5 px-3 font-sans font-bold text-sm">
                    {item.char}
                    {!item.hasVector && (
                      <span className="ml-1.5 text-[10px] font-mono text-amber-500">未作字</span>
                    )}
                    {isLockedGlyph && (
                      <span className="ml-1.5 text-[10px] font-mono text-rose-500">ロック</span>
                    )}
                  </td>
                  <td className={`py-1.5 px-3 ${themeClasses.textMuted}`}>
                    U+{item.unicode.toString(16).toUpperCase().padStart(4, '0')}
                  </td>
                  <td className="py-1.5 px-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="number"
                      disabled={glyphInputDisabled || isPixelOnly}
                      title={isPixelOnly ? 'ドット専用文字のLSBはこのテーブルからは変更できません' : undefined}
                      value={item.effectiveLsb}
                      onFocus={clearCommitKey}
                      onBlur={clearCommitKey}
                      onChange={makeChangeHandler(`lsb:${item.unicode}`, (val, shouldRecord) =>
                        applyGlyphLsb(item.unicode, val, shouldRecord)
                      )}
                      className={`w-20 px-2 py-1 rounded border text-xs ${themeClasses.cardBg} ${themeClasses.border} disabled:opacity-40`}
                    />
                  </td>
                  <td className="py-1.5 px-3" onClick={(e) => e.stopPropagation()}>
                    {writingMode === 'vertical' ? (
                      <input
                        type="number"
                        disabled={glyphInputDisabled}
                        value={item.vertAdvance}
                        onFocus={clearCommitKey}
                        onBlur={clearCommitKey}
                        onChange={makeChangeHandler(`vadv:${item.unicode}`, (val, shouldRecord) =>
                          applyGlyphVertAdvance(item.unicode, val, shouldRecord)
                        )}
                        className={`w-20 px-2 py-1 rounded border text-xs ${themeClasses.cardBg} ${themeClasses.border} disabled:opacity-40`}
                      />
                    ) : (
                      <input
                        type="number"
                        disabled={glyphInputDisabled}
                        value={item.advanceWidth}
                        onFocus={clearCommitKey}
                        onBlur={clearCommitKey}
                        onChange={makeChangeHandler(`adv:${item.unicode}`, (val, shouldRecord) =>
                          applyGlyphAdvance(item.unicode, val, shouldRecord)
                        )}
                        className={`w-20 px-2 py-1 rounded border text-xs ${themeClasses.cardBg} ${themeClasses.border} disabled:opacity-40`}
                      />
                    )}
                  </td>
                  <td className="py-1.5 px-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="number"
                      disabled={glyphInputDisabled}
                      value={item.rsb}
                      onFocus={clearCommitKey}
                      onBlur={clearCommitKey}
                      onChange={makeChangeHandler(`rsb:${item.unicode}`, (val, shouldRecord) => {
                        const nextAdv = item.effectiveLsb + item.bbox.width + val;
                        applyGlyphAdvance(item.unicode, nextAdv, shouldRecord);
                      })}
                      className={`w-20 px-2 py-1 rounded border text-xs ${themeClasses.cardBg} ${themeClasses.border} disabled:opacity-40`}
                    />
                  </td>
                  <td className="py-1.5 px-3" onClick={(e) => e.stopPropagation()}>
                    {item.index === 0 ? (
                      <span className={themeClasses.textMuted}>—</span>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className={`text-[11px] ${themeClasses.textMuted}`}>
                          {layouts[item.index - 1].char}+{item.char}
                        </span>
                        <input
                          type="number"
                          value={item.kernWithPrev}
                          onFocus={clearCommitKey}
                          onBlur={clearCommitKey}
                          onChange={makeChangeHandler(
                            `kern:${layouts[item.index - 1].unicode}:${item.unicode}`,
                            (val, shouldRecord) =>
                              applyPairKerning(
                                layouts[item.index - 1].char,
                                item.char,
                                val,
                                shouldRecord
                              )
                          )}
                          className={`w-20 px-2 py-1 rounded border text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
                        />
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
