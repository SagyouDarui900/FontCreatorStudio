import React, { useMemo } from 'react';
import { DEFAULT_GRID_OPACITY } from '../../utils/gridDefaults';
import { gridGuideOpacityScale } from '../../utils/gridGuideHelpers';
import { ThemeMode } from '../../utils/theme';
import { JapaneseGuidePattern, VerticalGuidePattern } from '../../types';
import { liveDashCalc, liveInvZoomCalc } from './viewportStore';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';

interface JapaneseGuidesLayerProps {
  guideType?: JapaneseGuidePattern;
  verticalGuide?: VerticalGuidePattern;
  showBodyFrame?: boolean;
  showKanaFrame?: boolean;
  isLight: boolean;
  theme?: ThemeMode;
  activeChar?: string;
  gridOpacity?: number;
  unitsPerEm?: number;
}

export const JapaneseGuidesLayer: React.FC<JapaneseGuidesLayerProps> = React.memo(
  ({
    guideType = 'none',
    verticalGuide = 'none',
    showBodyFrame,
    showKanaFrame,
    isLight,
    theme = 'light',
    gridOpacity = DEFAULT_GRID_OPACITY,
    unitsPerEm = 1000,
  }) => {
    // Live-zoom sizing is done with the --fcs-live-inv-zoom CSS variable
    // (written directly to the <svg> by useLiveZoomCssVars) instead of
    // subscribing through useLiveViewportZoom, so this layer tracks
    // wheel/pinch gestures without re-rendering. Dash lengths go through
    // a calc() style, label offsets through a translate() style plus a
    // calc() font size, and the center dots through a .fcs-live-scale
    // group (their content is centered on the anchor point).
    const upm = unitsPerEm || 1000;
    const half = upm / 2;
    const third1 = Number((upm / 3).toFixed(1));
    const third2 = Number(((upm * 2) / 3).toFixed(1));
    const q1 = upm / 4;
    const q3 = (upm * 3) / 4;

    const paths = useMemo(() => {
      const e1 = Number((upm / 8).toFixed(1));
      const e2 = Number((upm / 4).toFixed(1));
      const e3 = Number(((upm * 3) / 8).toFixed(1));
      const e4 = Number((upm / 2).toFixed(1));
      const e5 = Number(((upm * 5) / 8).toFixed(1));
      const e6 = Number(((upm * 3) / 4).toFixed(1));
      const e7 = Number(((upm * 7) / 8).toFixed(1));

      return {
        verticalCenter: `M ${half} 0 L ${half} ${upm}`,
        verticalThirds: `M ${third1} 0 L ${third1} ${upm} M ${third2} 0 L ${third2} ${upm}`,
        verticalQuartersNoCenter: `M ${q1} 0 L ${q1} ${upm} M ${q3} 0 L ${q3} ${upm}`,
        verticalQuarters: `M ${q1} 0 L ${q1} ${upm} M ${half} 0 L ${half} ${upm} M ${q3} 0 L ${q3} ${upm}`,
        verticalEighthsNoCenter: `M ${e1} 0 L ${e1} ${upm} M ${e2} 0 L ${e2} ${upm} M ${e3} 0 L ${e3} ${upm} M ${e5} 0 L ${e5} ${upm} M ${e6} 0 L ${e6} ${upm} M ${e7} 0 L ${e7} ${upm}`,
        verticalEighths: `M ${e1} 0 L ${e1} ${upm} M ${e2} 0 L ${e2} ${upm} M ${e3} 0 L ${e3} ${upm} M ${e4} 0 L ${e4} ${upm} M ${e5} 0 L ${e5} ${upm} M ${e6} 0 L ${e6} ${upm} M ${e7} 0 L ${e7} ${upm}`,
        cross: `M ${half} 0 L ${half} ${upm} M 0 ${half} L ${upm} ${half}`,
        tianTicks: `M ${q1} 0 V ${upm * 0.03} M ${q3} 0 V ${upm * 0.03} M ${q1} ${upm} V ${upm * 0.97} M ${q3} ${upm} V ${upm * 0.97} M 0 ${q1} H ${upm * 0.03} M 0 ${q3} H ${upm * 0.03} M ${upm} ${q1} H ${upm * 0.97} M ${upm} ${q3} H ${upm * 0.97}`,
        jiugong: `M ${third1} 0 L ${third1} ${upm} M ${third2} 0 L ${third2} ${upm} M 0 ${third1} L ${upm} ${third1} M 0 ${third2} L ${upm} ${third2}`,
        sixteen: `M ${q1} 0 L ${q1} ${upm} M ${q3} 0 L ${q3} ${upm} M 0 ${q1} L ${upm} ${q1} M 0 ${q3} L ${upm} ${q3}`,
        mi: `M 0 0 L ${upm} ${upm} M ${upm} 0 L 0 ${upm}`,
      };
    }, [upm, half, third1, third2, q1, q3]);

    const { preferences } = useUserPreferences();

    if (
      guideType === 'none' &&
      verticalGuide === 'none' &&
      !showBodyFrame &&
      !showKanaFrame
    ) {
      return null;
    }

    // L10: linear in gridOpacity, the same mapping as the grid layer.
    const opacityScale = gridGuideOpacityScale(gridOpacity);
    const labelColor = isLight ? '#475569' : '#cbd5e1';
    const labelBacking =
      theme === 'gray-light'
        ? '#fafbfc'
        : theme === 'cool-light'
        ? '#ffffff'
        : theme === 'sepia'
        ? '#faf5eb'
        : theme === 'warm'
        ? '#fffdf7'
        : theme === 'nord'
        ? '#2e3440'
        : theme === 'navy'
        ? '#111a2e'
        : theme === 'slate'
        ? '#222329'
        : theme === 'monochrome'
        ? '#ffffff'
        : theme === 'monochrome-dark'
        ? '#000000'
        : isLight
        ? '#ffffff'
        : '#161f19';

    const primaryColor =
      theme === 'gray-light'
        ? '#2563eb'
        : theme === 'cool-light'
        ? '#0284c7'
        : theme === 'sepia'
        ? '#92400e'
        : theme === 'warm'
        ? '#9a3412'
        : theme === 'nord'
        ? '#88c0d0'
        : theme === 'navy'
        ? '#38bdf8'
        : theme === 'slate'
        ? '#93c5fd'
        : theme === 'monochrome'
        ? '#52525b'
        : theme === 'monochrome-dark'
        ? '#a1a1aa'
        : isLight
        ? '#059669'
        : '#34d399';

    const secondaryColor =
      theme === 'gray-light'
        ? '#64748b'
        : theme === 'cool-light'
        ? '#3b82f6'
        : theme === 'sepia'
        ? '#a16207'
        : theme === 'warm'
        ? '#d97706'
        : theme === 'nord'
        ? '#81a1c1'
        : theme === 'navy'
        ? '#60a5fa'
        : theme === 'slate'
        ? '#94a3b8'
        : theme === 'monochrome'
        ? '#71717a'
        : theme === 'monochrome-dark'
        ? '#71717a'
        : isLight
        ? '#0284c7'
        : '#38bdf8';

    const verticalGuideColor =
      theme === 'gray-light'
        ? '#4f46e5'
        : theme === 'cool-light'
        ? '#0369a1'
        : theme === 'sepia'
        ? '#78350f'
        : theme === 'warm'
        ? '#57534e'
        : theme === 'nord'
        ? '#81a1c1'
        : theme === 'navy'
        ? '#60a5fa'
        : theme === 'slate'
        ? '#94a3b8'
        : theme === 'monochrome'
        ? '#52525b'
        : theme === 'monochrome-dark'
        ? '#a1a1aa'
        : isLight
        ? '#7c3aed'
        : '#a78bfa';

    const kanjiFrameColor =
      theme === 'gray-light'
        ? '#2563eb'
        : theme === 'cool-light'
        ? '#0284c7'
        : theme === 'sepia'
        ? '#8c531b'
        : theme === 'warm'
        ? '#9a3412'
        : theme === 'nord'
        ? '#88c0d0'
        : theme === 'navy'
        ? '#38bdf8'
        : theme === 'slate'
        ? '#93c5fd'
        : theme === 'monochrome'
        ? '#52525b'
        : theme === 'monochrome-dark'
        ? '#a1a1aa'
        : isLight
        ? '#059669'
        : '#34d399';

    const kanaFrameColor =
      theme === 'gray-light'
        ? '#64748b'
        : theme === 'cool-light'
        ? '#0ea5e9'
        : theme === 'sepia'
        ? '#a16207'
        : theme === 'warm'
        ? '#d97706'
        : theme === 'nord'
        ? '#a3be8c'
        : theme === 'navy'
        ? '#60a5fa'
        : theme === 'slate'
        ? '#cbd5e1'
        : theme === 'monochrome'
        ? '#71717a'
        : theme === 'monochrome-dark'
        ? '#71717a'
        : isLight
        ? '#d97706'
        : '#f59e0b';

    const guideHasCenterLine =
      guideType === 'cross' || guideType === 'tian' || guideType === 'sixteen' || guideType === 'mi';

    const verticalGuidePath =
      verticalGuide === 'center'
        ? guideHasCenterLine
          ? null
          : paths.verticalCenter
        : verticalGuide === 'thirds'
        ? paths.verticalThirds
        : verticalGuide === 'quarters'
        ? guideHasCenterLine
          ? paths.verticalQuartersNoCenter
          : paths.verticalQuarters
        : verticalGuide === 'eighths'
        ? guideHasCenterLine
          ? paths.verticalEighthsNoCenter
          : paths.verticalEighths
        : null;

    const dashStyle = (a: number, b: number, c?: number, d?: number): React.CSSProperties =>
      c !== undefined && d !== undefined
        ? { strokeDasharray: liveDashCalc(a, b, c, d) }
        : { strokeDasharray: liveDashCalc(a, b) };

    // Screen-constant label text: the offset from the anchor and the font
    // size are calc() expressions on the live-zoom variable, so the label
    // keeps its screen position and size during gestures. A pure
    // translate() needs no transform-origin, unlike scale().
    const labelStyle = (dx: number, dy: number): React.CSSProperties => ({
      transform: `translate(${liveInvZoomCalc(dx)}, ${liveInvZoomCalc(dy)})`,
      fontSize: liveInvZoomCalc(9.5),
    });

    // Body Frame (Kanji Frame) & Kana Frame proportional to upm.
    // Ratios come from the preferences (defaults 0.85 / 0.78); each frame
    // stays centered, so the inset is half of the remaining space.
    // Rounded to 0.01 units: (1 - ratio) / 2 in binary floating point
    // leaves artifacts like 75.00000000000001, which would show up in
    // the SVG attributes and label transforms.
    const roundFrame = (v: number) => Math.round(v * 100) / 100;
    const bodyInset = roundFrame((upm * (1 - preferences.kanjiFrameRatio)) / 2);
    const bodySize = roundFrame(upm * preferences.kanjiFrameRatio);
    const kanaInset = roundFrame((upm * (1 - preferences.kanaFrameRatio)) / 2);
    const kanaSize = roundFrame(upm * preferences.kanaFrameRatio);
    const cornerLen = upm * 0.035;

    return (
      <g
        className="japanese-guides-layer pointer-events-none select-none font-mono"
        opacity={Math.min(0.95, opacityScale * 1.15)}
      >
        {/* 1. Dedicated Vertical Guideline System */}
        {(verticalGuidePath || verticalGuide === 'center') && (
          <>
            {verticalGuidePath && (
              <path
                d={verticalGuidePath}
                stroke={verticalGuideColor}
                style={dashStyle(5, 3)}
                strokeWidth={1.1}
                vectorEffect="non-scaling-stroke"
                opacity={0.78}
              />
            )}
            {verticalGuide === 'center' && (
              <g transform={`translate(${half}, ${upm})`}>
                <text x={0} y={0} fill={labelColor} textAnchor="middle" style={labelStyle(0, 13)} opacity={0.75}>
                  X:{half}
                </text>
              </g>
            )}
            {verticalGuide === 'thirds' && (
              <>
                <g transform={`translate(${third1}, ${upm})`}>
                  <text x={0} y={0} fill={labelColor} textAnchor="middle" style={labelStyle(0, 13)} opacity={0.75}>
                    X:{third1}
                  </text>
                </g>
                <g transform={`translate(${third2}, ${upm})`}>
                  <text x={0} y={0} fill={labelColor} textAnchor="middle" style={labelStyle(0, 13)} opacity={0.75}>
                    X:{third2}
                  </text>
                </g>
              </>
            )}
          </>
        )}

        {/* 2. 和文目安ガイド */}
        {(guideType === 'cross' || guideType === 'tian') && (
          <g opacity={0.78}>
            <path
              d={paths.cross}
              stroke={primaryColor}
              style={dashStyle(6, 4)}
              strokeWidth={1.1}
              vectorEffect="non-scaling-stroke"
            />
            {guideType === 'tian' && (
              <path
                d={paths.tianTicks}
                stroke={primaryColor}
                strokeWidth={1.1}
                vectorEffect="non-scaling-stroke"
                opacity={0.75}
              />
            )}
            <g transform={`translate(${half}, ${half})`}>
              <g className="fcs-live-scale">
                <circle cx={0} cy={0} r={2.4} fill={primaryColor} />
              </g>
            </g>
          </g>
        )}

        {guideType === 'jiugong' && (
          <g opacity={0.72}>
            <path
              d={paths.jiugong}
              stroke={primaryColor}
              style={dashStyle(5, 3)}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={paths.mi}
              stroke={secondaryColor}
              style={dashStyle(4, 4)}
              strokeWidth={0.9}
              vectorEffect="non-scaling-stroke"
              opacity={0.62}
            />
          </g>
        )}

        {guideType === 'sixteen' && (
          <g opacity={0.72}>
            <path
              d={paths.sixteen}
              stroke={primaryColor}
              style={dashStyle(5, 3)}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={paths.cross}
              stroke={secondaryColor}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
              opacity={0.78}
            />
            <path
              d={paths.mi}
              stroke={secondaryColor}
              style={dashStyle(4, 4)}
              strokeWidth={0.8}
              vectorEffect="non-scaling-stroke"
              opacity={0.6}
            />
          </g>
        )}

        {guideType === 'mi' && (
          <g opacity={0.75}>
            <path
              d={paths.mi}
              stroke={primaryColor}
              style={dashStyle(5, 3)}
              strokeWidth={1.1}
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={paths.cross}
              stroke={secondaryColor}
              style={dashStyle(4, 4)}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            <g transform={`translate(${half}, ${half})`}>
              <g className="fcs-live-scale">
                <circle cx={0} cy={0} r={2.4} fill={primaryColor} />
              </g>
            </g>
          </g>
        )}

        {/* 3. 漢字字面枠 (85%) — sharp 90° corners + non-colliding top-left border label */}
        {showBodyFrame && (
          <g opacity={0.85}>
            <rect
              x={bodyInset}
              y={bodyInset}
              width={bodySize}
              height={bodySize}
              fill="none"
              stroke={kanjiFrameColor}
              strokeWidth={1.1}
              vectorEffect="non-scaling-stroke"
              style={dashStyle(10, 4, 2, 4)}
            />
            <path
              d={`M ${bodyInset} ${bodyInset + cornerLen} V ${bodyInset} H ${bodyInset + cornerLen} M ${bodyInset + bodySize - cornerLen} ${bodyInset} H ${bodyInset + bodySize} V ${bodyInset + cornerLen} M ${bodyInset} ${bodyInset + bodySize - cornerLen} V ${bodyInset + bodySize} H ${bodyInset + cornerLen} M ${bodyInset + bodySize - cornerLen} ${bodyInset + bodySize} H ${bodyInset + bodySize} V ${bodyInset + bodySize - cornerLen}`}
              fill="none"
              stroke={kanjiFrameColor}
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
            />
            <g transform={`translate(${bodyInset}, ${bodyInset})`}>
              <text
                x={0}
                y={0}
                fill={labelColor}
                stroke={labelBacking}
                strokeWidth={3.5}
                strokeLinejoin="miter"
                paintOrder="stroke"
                style={labelStyle(4, -4)}
                fontWeight={600}
                opacity={0.92}
              >
                漢字枠 ({Math.round(preferences.kanjiFrameRatio * 100)}%)
              </text>
            </g>
          </g>
        )}

        {/* 4. 仮名字面枠 — sharp 90° corners + top-right border label (never collides with 漢字枠) */}
        {showKanaFrame && (
          <g opacity={0.85}>
            <rect
              x={kanaInset}
              y={kanaInset}
              width={kanaSize}
              height={kanaSize}
              fill="none"
              stroke={kanaFrameColor}
              strokeWidth={1.1}
              vectorEffect="non-scaling-stroke"
              style={dashStyle(3, 3)}
            />
            <g transform={`translate(${kanaInset + kanaSize}, ${kanaInset})`}>
              <text
                x={0}
                y={0}
                fill={labelColor}
                stroke={labelBacking}
                strokeWidth={3.5}
                strokeLinejoin="miter"
                paintOrder="stroke"
                style={labelStyle(-4, -4)}
                fontWeight={600}
                textAnchor="end"
                opacity={0.92}
              >
                かな枠 ({Math.round(preferences.kanaFrameRatio * 100)}%)
              </text>
            </g>
          </g>
        )}
      </g>
    );
  }
);
