import React from 'react';
import { liveInvZoomCalc } from './viewportStore';

interface AdjacentGlyphsLayerProps {
  isLight: boolean;
  advanceWidth: number;
  unitsPerEm?: number;
}

export const AdjacentGlyphsLayer: React.FC<AdjacentGlyphsLayerProps> = React.memo(
  ({ isLight, advanceWidth, unitsPerEm = 1000 }) => {
    const upm = unitsPerEm || 1000;
    // L7: keep the labels a constant screen size like the other layers.
    // The font size is a calc() on --fcs-live-inv-zoom (written directly
    // to the <svg> by useLiveZoomCssVars), so the labels track wheel /
    // pinch gestures without subscribing or taking a zoom prop.
    const labelFontSize = liveInvZoomCalc(24);

    return (
      <g className="adjacent-glyphs-layer pointer-events-none opacity-20 select-none">
        {/* Previous Glyph Box (-upm to 0) */}
        <rect
          x={-upm}
          y={0}
          width={upm}
          height={upm}
          fill="none"
          stroke={isLight ? '#64748b' : '#475569'}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          strokeDasharray="6 6"
        />
        <text
          x={-upm / 2}
          y={upm / 2}
          textAnchor="middle"
          dominantBaseline="middle"
          fill={isLight ? '#64748b' : '#94a3b8'}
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
          stroke={isLight ? '#64748b' : '#475569'}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          strokeDasharray="6 6"
        />
        <text
          x={advanceWidth + upm / 2}
          y={upm / 2}
          textAnchor="middle"
          dominantBaseline="middle"
          fill={isLight ? '#065f46' : '#34d399'}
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
