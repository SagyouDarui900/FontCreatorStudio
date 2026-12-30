import React from 'react';
import { DEFAULT_GRID_OPACITY } from '../../utils/gridDefaults';
import { gridGuideOpacityScale, isKanaChar } from '../../utils/gridGuideHelpers';
import { resolveCanvasMetrics } from '../../utils/font/constants';
import { liveDashCalc, liveInvZoomCalc, LIVE_INV_ZOOM_CSS_VAR } from './viewportStore';

import { ThemeMode } from '../../utils/theme';

interface MetricsGuidesLayerProps {
  showMetrics: boolean;
  lsb: number;
  advanceWidth: number;
  activeChar?: string;
  isLight?: boolean;
  theme?: ThemeMode;
  showVerticalCenter?: boolean;
  suppressCenterLine?: boolean;
  gridOpacity?: number;
  unitsPerEm?: number;
  ascender?: number;
  descender?: number;
  capHeight?: number;
  xHeight?: number;
}

export const MetricsGuidesLayer: React.FC<MetricsGuidesLayerProps> = React.memo(
  ({
    showMetrics,
    lsb,
    advanceWidth,
    activeChar = '',
    isLight = true,
    theme,
    showVerticalCenter = true,
    suppressCenterLine = false,
    gridOpacity = DEFAULT_GRID_OPACITY,
    unitsPerEm = 1000,
    ascender,
    descender,
    capHeight,
    xHeight,
  }) => {
    // Live-zoom sizing is done with the --fcs-live-inv-zoom CSS variable
    // (written directly to the <svg> by useLiveZoomCssVars) instead of
    // subscribing through useLiveViewportZoom, so this layer tracks
    // wheel/pinch gestures without re-rendering.
    if (!showMetrics) return null;
    const { upm, baselineY, ascenderY, capHeightY, xHeightY, descenderY } =
      resolveCanvasMetrics({ unitsPerEm, ascender, descender, capHeight, xHeight }, unitsPerEm);
    const isKana = isKanaChar(activeChar);
    const isKanji = /[\u4e00-\u9faf\u3400-\u4dbf]/.test(activeChar);
    const isJapanese = isKana || isKanji;

    // L10: linear in gridOpacity, the same mapping as the grid layer.
    const opacityScale = gridGuideOpacityScale(gridOpacity);

    // When drafting Japanese characters, keep Western-specific metrics subtle yet legible and suppress Latin text clutter inside/near the glyph
    const latinMetricsOpacity = Math.min(1, (isJapanese ? 0.42 : 0.78) * opacityScale);

    const centerX = upm / 2;
    const maxLineX = Math.max(upm, advanceWidth);
    const verticalTopY = Math.min(0, ascenderY);
    const verticalBottomY = Math.max(upm, descenderY);
    const labelColor =
      theme === 'gray-light'
        ? '#3f3f46'
        : theme === 'cool-light'
        ? '#334155'
        : theme === 'sepia'
        ? '#735641'
        : theme === 'warm'
        ? '#7c2d12'
        : theme === 'monochrome'
        ? '#27272a'
        : theme === 'monochrome-dark'
        ? '#d4d4d8'
        : isLight
        ? '#475569'
        : '#cbd5e1';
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
    const latinLineColor = isLight ? '#475569' : '#94a3b8';
    const baselineColor = isLight ? '#dc2626' : '#f87171';
    const sidebearingColor =
      theme === 'gray-light'
        ? '#2563eb'
        : theme === 'cool-light'
        ? '#0284c7'
        : theme === 'navy'
        ? '#38bdf8'
        : theme === 'slate'
        ? '#93c5fd'
        : isLight
        ? '#059669'
        : '#34d399';
    const marginShadeColor = isLight ? '#0f172a' : '#94a3b8';

    const clampedLsb = Math.max(0, Math.min(upm, lsb));
    const clampedAdv = Math.max(0, Math.min(upm, advanceWidth));
    const sideLabelsTight = advanceWidth <= lsb + 140;

    // Screen-constant dash helper so dash segments never crawl or stretch on zoom.
    const dashStyle = (a: number, b: number, c?: number, d?: number): React.CSSProperties =>
      c !== undefined && d !== undefined
        ? { strokeDasharray: liveDashCalc(a, b, c, d) }
        : { strokeDasharray: liveDashCalc(a, b) };

    // Screen-constant label text: the offset from the anchor and the font
    // size are calc() expressions on the live-zoom variable. A pure
    // translate() needs no transform-origin, unlike scale().
    const labelStyle = (dx: number, dy: number): React.CSSProperties => ({
      transform: `translate(${liveInvZoomCalc(dx)}, ${liveInvZoomCalc(dy)})`,
      fontSize: liveInvZoomCalc(9.5),
    });

    return (
      <g className="metrics-guides-layer select-none font-mono pointer-events-none">
        {/* Sidebearing Margin Shading (Glyphs / FontLab style outer advance clarity) */}
        {clampedLsb > 0 && (
          <rect
            x={0}
            y={verticalTopY}
            width={clampedLsb}
            height={verticalBottomY - verticalTopY}
            fill={marginShadeColor}
            opacity={0.032}
          />
        )}
        {clampedAdv < upm && (
          <rect
            x={clampedAdv}
            y={verticalTopY}
            width={upm - clampedAdv}
            height={verticalBottomY - verticalTopY}
            fill={marginShadeColor}
            opacity={0.032}
          />
        )}

        {/* Ascender */}
        <g opacity={latinMetricsOpacity}>
          <line
            x1={0}
            y1={ascenderY}
            x2={maxLineX}
            y2={ascenderY}
            stroke={latinLineColor}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
            style={dashStyle(8, 4)}
          />
          {!isJapanese && (
            <g transform={`translate(${maxLineX}, ${ascenderY})`}>
              <text x={0} y={0} fill={labelColor} style={labelStyle(8, 3)} opacity={0.8}>
                Ascender
              </text>
            </g>
          )}
        </g>

        {/* Cap Height */}
        <g opacity={latinMetricsOpacity}>
          <line
            x1={0}
            y1={capHeightY}
            x2={maxLineX}
            y2={capHeightY}
            stroke={latinLineColor}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
            style={dashStyle(4, 3)}
          />
          {!isJapanese && (
            <g transform={`translate(${maxLineX}, ${capHeightY})`}>
              <text x={0} y={0} fill={labelColor} style={labelStyle(8, 3)} opacity={0.8}>
                Cap Height
              </text>
            </g>
          )}
        </g>

        {/* x-Height */}
        <g opacity={latinMetricsOpacity}>
          <line
            x1={0}
            y1={xHeightY}
            x2={maxLineX}
            y2={xHeightY}
            stroke={latinLineColor}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
            style={dashStyle(2, 3)}
          />
          {!isJapanese && (
            <g transform={`translate(${maxLineX}, ${xHeightY})`}>
              <text x={0} y={0} fill={labelColor} style={labelStyle(8, 3)} opacity={0.8}>
                x-Height
              </text>
            </g>
          )}
        </g>

        {/* Baseline */}
        <g opacity={Math.min(1, (isJapanese ? 0.65 : 0.95) * opacityScale)}>
          <line
            x1={0}
            y1={baselineY}
            x2={maxLineX}
            y2={baselineY}
            stroke={baselineColor}
            strokeWidth={isJapanese ? 1.1 : 1.4}
            vectorEffect="non-scaling-stroke"
            style={isJapanese ? dashStyle(8, 4) : undefined}
          />
          <g transform={`translate(0, ${baselineY})`}>
            {/* Arrowhead: scales about its tip (the bounding-box right
                edge center) so it stays 7 screen px and glued to the
                baseline at any zoom. */}
            <polygon
              points="-7,-3.5 0,0 -7,3.5"
              fill={baselineColor}
              opacity={0.85}
              style={{
                transform: `scale(var(${LIVE_INV_ZOOM_CSS_VAR}, 1))`,
                transformBox: 'fill-box',
                transformOrigin: '100% 50%',
              }}
            />
            {!isJapanese && (
              <text x={0} y={0} textAnchor="end" fill={labelColor} style={labelStyle(-11, 3)} opacity={0.85}>
                Baseline
              </text>
            )}
          </g>
        </g>

        {/* Descender */}
        <g opacity={latinMetricsOpacity}>
          <line
            x1={0}
            y1={descenderY}
            x2={maxLineX}
            y2={descenderY}
            stroke={latinLineColor}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
            style={dashStyle(6, 3, 2, 3)}
          />
          {!isJapanese && (
            <g transform={`translate(${maxLineX}, ${descenderY})`}>
              <text x={0} y={0} fill={labelColor} style={labelStyle(8, 3)} opacity={0.8}>
                Descender
              </text>
            </g>
          )}
        </g>

        {/* Vertical Center Axis (suppressed when JapaneseGuidesLayer already renders center line) */}
        {showVerticalCenter && !suppressCenterLine && (
          <g opacity={Math.min(1, 0.75 * opacityScale)}>
            <line
              x1={centerX}
              y1={verticalTopY}
              x2={centerX}
              y2={verticalBottomY}
              stroke="#6366f1"
              strokeWidth={1.1}
              vectorEffect="non-scaling-stroke"
              style={dashStyle(6, 4)}
            />
            <g transform={`translate(${centerX}, ${verticalBottomY})`}>
              <text x={0} y={0} textAnchor="middle" fill={labelColor} style={labelStyle(0, 14)} opacity={0.78}>
                Center ({centerX})
              </text>
            </g>
          </g>
        )}

        {/* LSB (Left Side Bearing) */}
        <g opacity={Math.min(0.95, 0.88 * opacityScale)}>
          <line
            x1={lsb}
            y1={verticalTopY}
            x2={lsb}
            y2={verticalBottomY}
            stroke={sidebearingColor}
            strokeWidth={1.1}
            vectorEffect="non-scaling-stroke"
            style={dashStyle(4, 3)}
          />
          <g transform={`translate(${lsb}, ${verticalTopY})`}>
            <text
              x={0}
              textAnchor={sideLabelsTight ? 'end' : 'start'}
              y={0}
              style={labelStyle(sideLabelsTight ? -5 : 4, -6)}
              fontWeight={600}
              fill={labelColor}
              stroke={labelBacking}
              strokeWidth={3.5}
              strokeLinejoin="miter"
              paintOrder="stroke"
              opacity={0.95}
            >
              LSB {Math.round(lsb)}
            </text>
          </g>
        </g>

        {/* RSB / Advance Width */}
        <g opacity={Math.min(0.95, 0.88 * opacityScale)}>
          <line
            x1={advanceWidth}
            y1={verticalTopY}
            x2={advanceWidth}
            y2={verticalBottomY}
            stroke={sidebearingColor}
            strokeWidth={1.1}
            vectorEffect="non-scaling-stroke"
            style={dashStyle(4, 3)}
          />
          <g transform={`translate(${advanceWidth}, ${verticalTopY})`}>
            <text
              x={0}
              textAnchor={sideLabelsTight ? 'start' : 'end'}
              y={0}
              style={labelStyle(sideLabelsTight ? 5 : -4, -6)}
              fontWeight={600}
              fill={labelColor}
              stroke={labelBacking}
              strokeWidth={3.5}
              strokeLinejoin="miter"
              paintOrder="stroke"
              opacity={0.95}
            >
              Adv {Math.round(advanceWidth)}
            </text>
          </g>
        </g>
      </g>
    );
  }
);
