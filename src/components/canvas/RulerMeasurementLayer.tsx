import React from 'react';
import { Point } from '../../types';
import { RULER_MIN_MEASUREMENT, classifyRulerDirection } from '../../utils/gridGuideHelpers';
import { liveInvZoomCalc } from './viewportStore';

interface RulerMeasurementLayerProps {
  rulerMeasurement: { start: Point; end: Point; active?: boolean } | null;
}

export const RulerMeasurementLayer: React.FC<RulerMeasurementLayerProps> = React.memo(
  ({ rulerMeasurement }) => {
    // M6: keep the measurement label a constant screen size during pinch zoom.
    // Live-zoom sizing is done with the --fcs-live-inv-zoom CSS variable
    // (written directly to the <svg> by useLiveZoomCssVars) instead of
    // subscribing through useLiveViewportZoom, so this layer tracks
    // wheel/pinch gestures without re-rendering.
    if (!rulerMeasurement) return null;

    const { start, end } = rulerMeasurement;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dist = Math.hypot(dx, dy);
    // L20e: same threshold as the discard on pointer-up (4 font units).
    if (dist < RULER_MIN_MEASUREMENT) return null;
    // M16: y-down angle, the same convention as guide creation, so the
    // angle shown while measuring matches the angle of the created guide.
    const rawAngleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const positiveAngle = Math.round((((rawAngleDeg % 360) + 360) % 360) * 10) / 10;
    const angleLabel = Number.isInteger(positiveAngle) ? `${positiveAngle}` : positiveAngle.toFixed(1);
    const isOrthogonal = classifyRulerDirection(dx, dy) !== 'diagonal';
    const readoutText = `${Math.round(dist)} unit ${angleLabel}°${isOrthogonal ? '・直' : ''}`;
    let readoutWidth = 14;
    for (const ch of readoutText) {
      readoutWidth += ch.charCodeAt(0) > 127 ? 10 : 6;
    }
    const badgeW = Math.max(88, Math.ceil(readoutWidth));
    const midX = (start.x + end.x) / 2;
    const midY = (start.y + end.y) / 2;
    // Offset compact readout label perpendicular to the ruler line so it stays clear of measured strokes
    const nx = -dy / dist;
    const ny = dx / dist;
    // Perpendicular screen offset of the readout label from the line.
    const labelOffsetX = nx * 18;
    const labelOffsetY = ny * 18;

    return (
      <g className="ruler-measurement-layer select-none pointer-events-none">
        {/* Delta X / Delta Y Projection lines. L20e: each axis is shown
            independently, so a near-horizontal measurement still shows ΔX. */}
        {Math.abs(dx) > 10 && (
          <g>
            <line
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={start.y}
              stroke="#0ea5e9"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
              strokeDasharray="4 4"
              strokeOpacity={0.6}
            />
            <text
              x={(start.x + end.x) / 2}
              y={start.y}
              fill="#0284c7"
              fontFamily="monospace"
              textAnchor="middle"
              style={{
                transform: `translate(0px, ${liveInvZoomCalc(-4)})`,
                fontSize: liveInvZoomCalc(9.5),
              }}
            >
              ΔX: {Math.round(Math.abs(dx))} unit
            </text>
          </g>
        )}
        {Math.abs(dy) > 10 && (
          <g>
            <line
              x1={end.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
              stroke="#0ea5e9"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
              strokeDasharray="4 4"
              strokeOpacity={0.6}
            />
            <text
              x={end.x}
              y={(start.y + end.y) / 2}
              fill="#0284c7"
              fontFamily="monospace"
              textAnchor={dx >= 0 ? 'start' : 'end'}
              style={{
                transform: `translate(${liveInvZoomCalc(dx >= 0 ? 6 : -6)}, 0px)`,
                fontSize: liveInvZoomCalc(9.5),
              }}
            >
              ΔY: {Math.round(Math.abs(dy))} unit
            </text>
          </g>
        )}

        {/* Main Ruler Measurement Vector Line */}
        <line
          x1={start.x}
          y1={start.y}
          x2={end.x}
          y2={end.y}
          stroke="#0284c7"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />

        {/* Start Point Marker */}
        <g transform={`translate(${start.x}, ${start.y})`}>
          <g className="fcs-live-scale">
            <circle cx={0} cy={0} r={4} fill="#0284c7" stroke="#ffffff" strokeWidth={1.5} />
          </g>
        </g>

        {/* End Point Marker */}
        <g transform={`translate(${end.x}, ${end.y})`}>
          <g className="fcs-live-scale">
            <circle cx={0} cy={0} r={4} fill="#0369a1" stroke="#ffffff" strokeWidth={1.5} />
          </g>
        </g>

        {/* Lightweight Non-Interactive Measurement Readout */}
        <g transform={`translate(${midX}, ${midY})`}>
          <g
            style={{
              transform: `translate(${liveInvZoomCalc(labelOffsetX)}, ${liveInvZoomCalc(labelOffsetY)})`,
            }}
          >
            <g className="fcs-live-scale">
              <rect x={-badgeW / 2} y={-9} width={badgeW} height={18} rx={4} fill="#0f172a" fillOpacity={0.85} />
              <text
                x={0}
                y={0.5}
                fill="#e0f2fe"
                fontSize={9.5}
                fontWeight="bold"
                fontFamily="monospace"
                textAnchor="middle"
                dominantBaseline="middle"
              >
                {readoutText}
              </text>
            </g>
          </g>
        </g>
      </g>
    );
  }
);
RulerMeasurementLayer.displayName = 'RulerMeasurementLayer';
