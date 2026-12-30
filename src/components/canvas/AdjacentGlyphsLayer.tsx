import React from 'react';
import { ThemeMode } from '../../utils/theme';
import { liveInvZoomCalc } from './viewportStore';

interface AdjacentGlyphsLayerProps {
  isLight: boolean;
  theme?: ThemeMode;
  advanceWidth: number;
  unitsPerEm?: number;
}

export const AdjacentGlyphsLayer: React.FC<AdjacentGlyphsLayerProps> = React.memo(
  ({ isLight, theme, advanceWidth, unitsPerEm = 1000 }) => {
    const upm = unitsPerEm || 1000;
    // L7: keep the labels a constant screen size like the other layers.
    // The font size is a calc() on --fcs-live-inv-zoom (written directly
    // to the <svg> by useLiveZoomCssVars), so the labels track wheel /
    // pinch gestures without subscribing or taking a zoom prop.
    const labelFontSize = liveInvZoomCalc(24);
    const boxStroke =
      theme === 'gray-light'
        ? '#71717a'
        : theme === 'cool-light'
        ? '#64748b'
        : theme === 'sepia'
        ? '#9c7c58'
        : theme === 'warm'
        ? '#c2744a'
        : theme === 'monochrome'
        ? '#71717a'
        : theme === 'monochrome-dark'
        ? '#52525b'
        : isLight
        ? '#64748b'
        : '#475569';
    const prevTextFill =
      theme === 'gray-light'
        ? '#52525b'
        : theme === 'cool-light'
        ? '#475569'
        : theme === 'sepia'
        ? '#735641'
        : theme === 'warm'
        ? '#7c2d12'
        : theme === 'monochrome'
        ? '#52525b'
        : theme === 'monochrome-dark'
        ? '#a1a1aa'
        : isLight
        ? '#64748b'
        : '#94a3b8';
    const nextTextFill =
      theme === 'gray-light'
        ? '#2563eb'
        : theme === 'cool-light'
        ? '#0284c7'
        : theme === 'sepia'
        ? '#854d0e'
        : theme === 'warm'
        ? '#c2410c'
        : theme === 'nord'
        ? '#88c0d0'
        : theme === 'navy'
        ? '#38bdf8'
        : theme === 'slate'
        ? '#93c5fd'
        : theme === 'monochrome'
        ? '#27272a'
        : theme === 'monochrome-dark'
        ? '#e4e4e7'
        : isLight
        ? '#065f46'
        : '#34d399';

    return (
      <g className="adjacent-glyphs-layer pointer-events-none opacity-20 select-none">
        {/* Previous Glyph Box (-upm to 0) */}
        <rect
          x={-upm}
          y={0}
          width={upm}
          height={upm}
          fill="none"
          stroke={boxStroke}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          strokeDasharray="6 6"
        />
        <text
          x={-upm / 2}
          y={upm / 2}
          textAnchor="middle"
          dominantBaseline="middle"
          fill={prevTextFill}
          style={{ fontSize: labelFontSize }}
          fontFamily="sans-serif"
          letterSpacing="2"
        >
          前文字領域
        </text>

        {/* Next Glyph Box (advanceWidth to advanceWidth + upm) */}
        <rect
          x={advanceWidth}
          y={0}
          width={upm}
          height={upm}
          fill="none"
          stroke={boxStroke}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          strokeDasharray="6 6"
        />
        <text
          x={advanceWidth + upm / 2}
          y={upm / 2}
          textAnchor="middle"
          dominantBaseline="middle"
          fill={nextTextFill}
          style={{ fontSize: labelFontSize }}
          fontFamily="sans-serif"
          letterSpacing="2"
        >
          次文字領域
        </text>
      </g>
    );
  }
);
