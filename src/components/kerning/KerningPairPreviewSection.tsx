import React from 'react';
import { contoursToSvgPath, normalizeGlyphContoursWinding } from '../../utils/path';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import { ModalSection } from '../modals/ModalSection';
import {
  PairComparisonLayout,
  PairGlyphsInfo,
  SampleLayout,
} from './kerningModalHelpers';

export interface KerningPairComparisonBoxProps {
  themeClasses: ThemeClasses;
  isLight: boolean;
  emScale: number;
  baselineY: number;
  pairGlyphs: PairGlyphsInfo;
  currentPairValue: number;
  canAdjustSelectedPair: boolean;
  pairComparisonLayout: PairComparisonLayout;
  pairCompareSvgRef: React.RefObject<SVGSVGElement | null>;
  handleRightGlyphPointerDown: (e: React.PointerEvent<SVGGElement>) => void;
}

export const KerningPairComparisonBox: React.FC<KerningPairComparisonBoxProps> = ({
  themeClasses,
  isLight,
  emScale,
  baselineY,
  pairGlyphs,
  currentPairValue,
  canAdjustSelectedPair,
  pairComparisonLayout,
  pairCompareSvgRef,
  handleRightGlyphPointerDown,
}) => (
  <div className="flex flex-col gap-2">
    <div className="flex items-center justify-between gap-2">
      <span className={`text-[11px] font-bold ${themeClasses.textMuted}`}>
        字間比較プレビュー（上: カーニングなし / 下: 適用後・右文字を左右ドラッグ可）:
      </span>
    </div>

    {/* Compare Container */}
    <div
      className={`grid grid-rows-2 gap-2 p-3 rounded-lg border overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
    >
      {/* Row 1: Without Kerning */}
      <div
        className={`flex items-center gap-3 border-b pb-2 min-w-0 ${themeClasses.border}`}
      >
        <span className={`text-[10px] w-16 shrink-0 tabular-nums ${themeClasses.textMuted}`}>
          通常(±0)
        </span>
        <div className="h-16 min-w-0 flex-1 flex items-center relative overflow-hidden">
          <svg
            viewBox={pairComparisonLayout.viewBox}
            className="w-full h-16"
            preserveAspectRatio="xMinYMid meet"
          >
            <line
              x1={pairComparisonLayout.vbX}
              y1={baselineY}
              x2={pairComparisonLayout.vbX + pairComparisonLayout.vbWidth}
              y2={baselineY}
              stroke="#f87171"
              strokeWidth={2 * emScale}
              strokeDasharray={`${6 * emScale} ${6 * emScale}`}
              opacity={0.55}
            />
            <line
              x1={pairComparisonLayout.leftAdvance}
              y1={pairComparisonLayout.vbY}
              x2={pairComparisonLayout.leftAdvance}
              y2={pairComparisonLayout.vbY + pairComparisonLayout.vbHeight}
              stroke="#06b6d4"
              strokeWidth={2 * emScale}
              strokeDasharray={`${4 * emScale} ${4 * emScale}`}
              opacity={0.65}
            />
            {pairGlyphs.leftContours.length > 0 && (
              <path
                d={contoursToSvgPath(
                  normalizeGlyphContoursWinding(pairGlyphs.leftContours)
                )}
                fill={isLight ? '#57534e' : themeClasses.accentHex}
                fillRule="nonzero"
                opacity={0.7}
              />
            )}
            {pairGlyphs.rightContours.length > 0 && (
              <g transform={`translate(${pairComparisonLayout.rightBaseX}, 0)`}>
                <path
                  d={contoursToSvgPath(
                    normalizeGlyphContoursWinding(pairGlyphs.rightContours)
                  )}
                  fill={isLight ? '#57534e' : themeClasses.accentHex}
                  fillRule="nonzero"
                  opacity={0.7}
                />
              </g>
            )}
          </svg>
        </div>
      </div>

      {/* Row 2: With Kerning */}
      <div className="flex items-center gap-3 pt-1 min-w-0">
        <span className={`text-[10px] font-bold ${themeClasses.accentText} w-16 shrink-0 tabular-nums`}>
          {currentPairValue > 0 ? `+${currentPairValue}` : currentPairValue} 適用
        </span>
        <div className="h-16 min-w-0 flex-1 flex items-center relative overflow-hidden">
          <svg
            ref={pairCompareSvgRef}
            viewBox={pairComparisonLayout.viewBox}
            className="w-full h-16 select-none"
            preserveAspectRatio="xMinYMid meet"
          >
            <line
              x1={pairComparisonLayout.vbX}
              y1={baselineY}
              x2={pairComparisonLayout.vbX + pairComparisonLayout.vbWidth}
              y2={baselineY}
              stroke="#f87171"
              strokeWidth={2 * emScale}
              strokeDasharray={`${6 * emScale} ${6 * emScale}`}
              opacity={0.6}
            />
            <line
              x1={pairComparisonLayout.leftAdvance}
              y1={pairComparisonLayout.vbY}
              x2={pairComparisonLayout.leftAdvance}
              y2={pairComparisonLayout.vbY + pairComparisonLayout.vbHeight}
              stroke="#06b6d4"
              strokeWidth={2 * emScale}
              strokeDasharray={`${4 * emScale} ${4 * emScale}`}
              opacity={0.65}
            />
            {pairGlyphs.leftContours.length > 0 && (
              <path
                d={contoursToSvgPath(
                  normalizeGlyphContoursWinding(pairGlyphs.leftContours)
                )}
                fill={isLight ? '#1c1917' : themeClasses.accentHex}
                fillRule="nonzero"
              />
            )}
            {pairGlyphs.rightContours.length > 0 && (
              <g
                transform={`translate(${pairComparisonLayout.rightKernX}, 0)`}
                onPointerDown={handleRightGlyphPointerDown}
                className={canAdjustSelectedPair ? 'cursor-ew-resize' : undefined}
              >
                <path
                  d={contoursToSvgPath(
                    normalizeGlyphContoursWinding(pairGlyphs.rightContours)
                  )}
                  fill={isLight ? '#1c1917' : themeClasses.accentHex}
                  fillRule="nonzero"
                />
              </g>
            )}
          </svg>
        </div>
      </div>
    </div>
  </div>
);

export interface KerningSampleTestSectionProps {
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  isLight: boolean;
  upm: number;
  emScale: number;
  baselineY: number;
  sampleText: string;
  setSampleText: React.Dispatch<React.SetStateAction<string>>;
  sampleLayout: SampleLayout;
}

export const KerningSampleTestSection: React.FC<KerningSampleTestSectionProps> = ({
  theme,
  themeClasses,
  isLight,
  upm,
  emScale,
  baselineY,
  sampleText,
  setSampleText,
  sampleLayout,
}) => (
  <ModalSection
    title="リアルタイム組版テスト"
    badge={
      <span className={`ml-auto text-[10px] shrink-0 ${themeClasses.textMuted}`}>
        文字を入力してテストできます
      </span>
    }
    theme={theme}
    themeClasses={themeClasses}
  >
    <div className="flex flex-col gap-2">
      <input
        type="text"
        value={sampleText ?? ''}
        onChange={(e) => setSampleText(e.target.value)}
        className={`w-full p-2 text-xs rounded border ${themeClasses.cardBg} ${themeClasses.border}`}
        placeholder="テスト組版テキスト"
      />

      {/* Render Sample Canvas */}
      <div
        className={`p-4 rounded border min-h-20 flex items-center overflow-x-auto ${themeClasses.cardBg} ${themeClasses.border}`}
      >
        <div className="flex items-center h-20 shrink-0">
          <svg
            viewBox={`0 0 ${sampleLayout.totalWidth} ${upm}`}
            className="h-20 overflow-visible"
            style={{
              width: `${Math.max(240, Math.round((sampleLayout.totalWidth / upm) * 72))}px`,
            }}
          >
            <line
              x1={0}
              y1={baselineY}
              x2={sampleLayout.totalWidth}
              y2={baselineY}
              stroke="#f87171"
              strokeWidth={2 * emScale}
              strokeDasharray={`${6 * emScale} ${6 * emScale}`}
              opacity={0.45}
            />
            {sampleLayout.items.map(({ idx, contours, currentAdvance, x }) => {
              if (!contours || contours.length === 0) {
                return (
                  <g key={idx} transform={`translate(${x}, 0)`}>
                    <rect
                      x={Math.round(50 * emScale)}
                      y={Math.round(100 * emScale)}
                      width={Math.max(10, currentAdvance - Math.round(100 * emScale))}
                      height={Math.round(800 * emScale)}
                      fill="none"
                      stroke={isLight ? '#e5e7eb' : '#223126'}
                      strokeDasharray={`${20 * emScale} ${20 * emScale}`}
                    />
                  </g>
                );
              }

              return (
                <g key={idx} transform={`translate(${x}, 0)`}>
                  <path
                    d={contoursToSvgPath(normalizeGlyphContoursWinding(contours))}
                    fill={isLight ? '#1c1917' : themeClasses.accentHex}
                    fillRule="nonzero"
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  </ModalSection>
);
