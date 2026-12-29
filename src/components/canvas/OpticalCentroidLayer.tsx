import React, { useMemo } from 'react';
import { PathContour } from '../../types';
import { computeGlyphAreaCentroid } from '../../utils/glyphBalance';
import { useLiveViewportZoom } from './viewportStore';

export interface OpticalCentroidLayerProps {
  contours: PathContour[];
  unitsPerEm: number;
  visible: boolean;
  isLight: boolean;
}

/**
 * Renders the glyph's hole-aware area centroid (visual center of gravity)
 * as a crosshair overlay relative to the EM-box center.
 */
export const OpticalCentroidLayer: React.FC<OpticalCentroidLayerProps> = React.memo(
  ({ contours, unitsPerEm, visible, isLight }) => {
    const zoom = useLiveViewportZoom();
    const inv = 1 / Math.max(0.1, Number.isFinite(zoom) ? zoom : 1);

    const centroid = useMemo(() => {
      if (!visible || contours.length === 0) return null;
      return computeGlyphAreaCentroid(contours, unitsPerEm);
    }, [contours, unitsPerEm, visible]);

    if (!visible || !centroid) return null;

    const accent = isLight ? '#e11d48' : '#fb7185';
    const halo = isLight ? 'rgba(255,255,255,0.92)' : 'rgba(15,23,20,0.9)';
    const offsetDist = Math.hypot(centroid.dx, centroid.dy);
    const fmtDelta = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v)}`;
    const badgeWidth = offsetDist < 1 ? 64 : 114;

    return (
      <g
        id="optical-centroid-layer"
        className="pointer-events-none select-none"
        aria-hidden="true"
      >
        {/* Dashed vector connecting EM-box center to area centroid */}
        {offsetDist >= 2 && (
          <>
            <line
              x1={centroid.centerX}
              y1={centroid.centerY}
              x2={centroid.x}
              y2={centroid.y}
              stroke={halo}
              strokeWidth={3.2 * inv}
              strokeLinecap="round"
            />
            <line
              x1={centroid.centerX}
              y1={centroid.centerY}
              x2={centroid.x}
              y2={centroid.y}
              stroke={accent}
              strokeWidth={1.6 * inv}
              strokeDasharray={`${4 * inv} ${3 * inv}`}
              strokeLinecap="round"
            />
            <circle
              cx={centroid.centerX}
              cy={centroid.centerY}
              r={2.8 * inv}
              fill="none"
              stroke={accent}
              strokeOpacity={0.7}
              strokeWidth={1.3 * inv}
            />
          </>
        )}

        {/* Area centroid crosshair marker */}
        <g transform={`translate(${centroid.x}, ${centroid.y})`}>
          <circle
            r={9 * inv}
            fill={halo}
            fillOpacity={0.72}
            stroke={accent}
            strokeWidth={1.6 * inv}
          />
          <line
            x1={-16 * inv}
            y1={0}
            x2={16 * inv}
            y2={0}
            stroke={accent}
            strokeWidth={1.5 * inv}
          />
          <line
            x1={0}
            y1={-16 * inv}
            x2={0}
            y2={16 * inv}
            stroke={accent}
            strokeWidth={1.5 * inv}
          />
          <circle r={2.6 * inv} fill={accent} />

          {/* Compact numeric offset badge */}
          <g transform={`translate(${13 * inv}, ${-13 * inv}) scale(${inv})`}>
            <rect
              x={0}
              y={-15}
              width={badgeWidth}
              height={20}
              rx={5}
              fill={halo}
              stroke={accent}
              strokeWidth={1.1}
            />
            <text
              x={6}
              y={-1.5}
              fontSize={10.5}
              fontWeight={700}
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              fill={accent}
            >
              {offsetDist < 1
                ? '重心 中央'
                : `重心 ${fmtDelta(centroid.dx)}, ${fmtDelta(centroid.dy)}`}
            </text>
          </g>
        </g>
      </g>
    );
  }
);

OpticalCentroidLayer.displayName = 'OpticalCentroidLayer';
