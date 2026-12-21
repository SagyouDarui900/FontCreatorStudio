import React from 'react';
import { SnapGuideLine } from '../../types';
import { liveDashCalc, liveInvZoomCalc } from './viewportStore';

export interface SmartSnapGuidesLayerProps {
  activeSnapGuides: SnapGuideLine[];
  selectionColor: string;
  unitsPerEm?: number;
}

const SNAP_MARKER_RADIUS = 8;
const SNAP_DOT_RADIUS = 4.5;
const SNAP_CROSS_ARM = 12;

export const SmartSnapGuidesLayer: React.FC<SmartSnapGuidesLayerProps> = React.memo(
  ({ activeSnapGuides, selectionColor, unitsPerEm = 1000 }) => {
    if (!activeSnapGuides || activeSnapGuides.length === 0) return null;

    const upm = unitsPerEm && unitsPerEm > 0 ? unitsPerEm : 1000;
    const spanStart = -Math.round(upm * 0.3);
    const spanEnd = Math.round(upm * 1.3);
    const diagonalSpan = Math.max(2000, upm * 2);
    const badgeMaxX = Math.max(30, upm - 150);
    const badgeMaxY = Math.max(30, upm - 60);
    const halfUpm = upm / 2;

    return (
      <g className="smart-snap-guidelines select-none pointer-events-none">
        {activeSnapGuides.map((guide) => {
          const isBaseline = guide.targetType === 'baseline';
          const isLsb = guide.targetType === 'lsb';
          const lineColor = guide.color || (isBaseline ? '#ef4444' : isLsb ? selectionColor : '#06b6d4');
          const baseStrokePx = isBaseline || isLsb ? 2.5 : 2;
          const badgeW = guide.targetName.length * 11 + 28;
          const badgeH = 18;

          return (
            <g key={guide.id}>
              {guide.type === 'diagonal' ? (
                (() => {
                  const origin = guide.p1 || guide.snapPoint || { x: halfUpm, y: halfUpm };
                  let dx = 1;
                  let dy = 0;
                  if (
                    guide.p2 &&
                    (Math.abs(guide.p2.x - origin.x) > 0.001 || Math.abs(guide.p2.y - origin.y) > 0.001)
                  ) {
                    dx = guide.p2.x - origin.x;
                    dy = guide.p2.y - origin.y;
                  } else if (guide.angle !== undefined) {
                    const rad = (guide.angle * Math.PI) / 180;
                    dx = Math.cos(rad);
                    dy = Math.sin(rad);
                  }
                  const len = Math.hypot(dx, dy) || 1;
                  const ux = dx / len;
                  const uy = dy / len;
                  const span = diagonalSpan;
                  const x1 = origin.x - ux * span;
                  const y1 = origin.y - uy * span;
                  const x2 = origin.x + ux * span;
                  const y2 = origin.y + uy * span;
                  const badgeAnchor = guide.snapPoint || origin;
                  const anchorX = Math.max(30, Math.min(badgeMaxX, badgeAnchor.x));
                  const anchorY = Math.max(30, Math.min(badgeMaxY, badgeAnchor.y));

                  return (
                    <>
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={lineColor}
                        strokeOpacity={0.35}
                        style={{ strokeWidth: liveInvZoomCalc(baseStrokePx * 3) }}
                      />
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={lineColor}
                        style={{
                          strokeWidth: liveInvZoomCalc(baseStrokePx),
                          strokeDasharray: liveDashCalc(6, 4),
                        }}
                      />
                      {guide.snapPoint && (
                        <g transform={`translate(${guide.snapPoint.x}, ${guide.snapPoint.y})`}>
                          <g className="fcs-live-scale">
                            <circle r={SNAP_MARKER_RADIUS} fill={lineColor} fillOpacity={0.35} />
                            <circle r={SNAP_DOT_RADIUS} fill="#ffffff" stroke={lineColor} strokeWidth={2} />
                            <line x1={-SNAP_CROSS_ARM} y1={0} x2={SNAP_CROSS_ARM} y2={0} stroke={lineColor} strokeWidth={1.8} />
                            <line x1={0} y1={-SNAP_CROSS_ARM} x2={0} y2={SNAP_CROSS_ARM} stroke={lineColor} strokeWidth={1.8} />
                          </g>
                        </g>
                      )}
                      <g transform={`translate(${anchorX}, ${anchorY})`}>
                        <g
                          style={{
                            transform: `translate(${liveInvZoomCalc(10 + badgeW / 2 - 4)}, ${liveInvZoomCalc(-19)})`,
                          }}
                        >
                          <g className="fcs-live-scale">
                            <rect
                              x={-badgeW / 2}
                              y={-badgeH / 2}
                              width={badgeW}
                              height={badgeH}
                              rx={4}
                              fill="#082f49"
                              fillOpacity={0.94}
                              stroke={lineColor}
                              strokeWidth={1.2}
                            />
                            <text
                              x={0}
                              y={1}
                              fill="#7dd3fc"
                              fontSize={10.5}
                              fontFamily="monospace"
                              fontWeight="bold"
                              textAnchor="middle"
                              dominantBaseline="central"
                            >
                              {guide.targetName}
                            </text>
                          </g>
                        </g>
                      </g>
                    </>
                  );
                })()
              ) : guide.type === 'h' ? (
                <>
                  {/* Outer Glow line */}
                  <line
                    x1={spanStart}
                    y1={guide.position}
                    x2={spanEnd}
                    y2={guide.position}
                    stroke={lineColor}
                    strokeOpacity={0.35}
                    style={{ strokeWidth: liveInvZoomCalc(baseStrokePx * 3) }}
                  />
                  {/* Main Crisp Snap Line */}
                  <line
                    x1={spanStart}
                    y1={guide.position}
                    x2={spanEnd}
                    y2={guide.position}
                    stroke={lineColor}
                    style={{
                      strokeWidth: liveInvZoomCalc(baseStrokePx),
                      strokeDasharray: isBaseline ? undefined : liveDashCalc(6, 4),
                    }}
                  />
                  {/* Snap Target Contact Marker */}
                  {guide.snapPoint && (
                    <g transform={`translate(${guide.snapPoint.x}, ${guide.position})`}>
                      <g className="fcs-live-scale">
                        <circle r={SNAP_MARKER_RADIUS} fill={lineColor} fillOpacity={0.35} />
                        <circle r={SNAP_DOT_RADIUS} fill="#ffffff" stroke={lineColor} strokeWidth={2} />
                        <line x1={-SNAP_CROSS_ARM} y1={0} x2={SNAP_CROSS_ARM} y2={0} stroke={lineColor} strokeWidth={1.8} />
                        <line x1={0} y1={-SNAP_CROSS_ARM} x2={0} y2={SNAP_CROSS_ARM} stroke={lineColor} strokeWidth={1.8} />
                      </g>
                    </g>
                  )}
                  {/* HUD Label Badge */}
                  <g
                    transform={`translate(${
                      guide.snapPoint ? Math.max(30, Math.min(badgeMaxX, guide.snapPoint.x)) : 40
                    }, ${guide.position})`}
                  >
                    <g
                      style={{
                        transform: `translate(${liveInvZoomCalc(
                          guide.snapPoint ? badgeW / 2 - guide.targetName.length * 5 - 6 : badgeW / 2 - 6
                        )}, ${liveInvZoomCalc(-19)})`,
                      }}
                    >
                      <g className="fcs-live-scale">
                        <rect
                          x={-badgeW / 2}
                          y={-badgeH / 2}
                          width={badgeW}
                          height={badgeH}
                          rx={4}
                          fill={isBaseline ? '#450a0a' : isLsb ? '#022c22' : '#082f49'}
                          fillOpacity={0.94}
                          stroke={lineColor}
                          strokeWidth={1.2}
                        />
                        <text
                          x={0}
                          y={1}
                          fill={isBaseline ? '#fca5a5' : isLsb ? '#6ee7b7' : '#7dd3fc'}
                          fontSize={10.5}
                          fontFamily="monospace"
                          fontWeight="bold"
                          textAnchor="middle"
                          dominantBaseline="central"
                        >
                          {guide.targetName}
                        </text>
                      </g>
                    </g>
                  </g>
                </>
              ) : (
                <>
                  {/* Outer Glow line */}
                  <line
                    x1={guide.position}
                    y1={spanStart}
                    x2={guide.position}
                    y2={spanEnd}
                    stroke={lineColor}
                    strokeOpacity={0.35}
                    style={{ strokeWidth: liveInvZoomCalc(baseStrokePx * 3) }}
                  />
                  {/* Main Crisp Snap Line */}
                  <line
                    x1={guide.position}
                    y1={spanStart}
                    x2={guide.position}
                    y2={spanEnd}
                    stroke={lineColor}
                    style={{
                      strokeWidth: liveInvZoomCalc(baseStrokePx),
                      strokeDasharray: isLsb ? undefined : liveDashCalc(6, 4),
                    }}
                  />
                  {/* Snap Target Contact Marker */}
                  {guide.snapPoint && (
                    <g transform={`translate(${guide.position}, ${guide.snapPoint.y})`}>
                      <g className="fcs-live-scale">
                        <circle r={SNAP_MARKER_RADIUS} fill={lineColor} fillOpacity={0.35} />
                        <circle r={SNAP_DOT_RADIUS} fill="#ffffff" stroke={lineColor} strokeWidth={2} />
                        <line x1={-SNAP_CROSS_ARM} y1={0} x2={SNAP_CROSS_ARM} y2={0} stroke={lineColor} strokeWidth={1.8} />
                        <line x1={0} y1={-SNAP_CROSS_ARM} x2={0} y2={SNAP_CROSS_ARM} stroke={lineColor} strokeWidth={1.8} />
                      </g>
                    </g>
                  )}
                  {/* HUD Label Badge */}
                  <g
                    transform={`translate(${guide.position}, ${
                      guide.snapPoint ? Math.max(30, Math.min(badgeMaxY, guide.snapPoint.y)) : 60
                    })`}
                  >
                    <g
                      style={{
                        transform: `translate(${liveInvZoomCalc(10 + badgeW / 2 - 4)}, ${liveInvZoomCalc(-13)})`,
                      }}
                    >
                      <g className="fcs-live-scale">
                        <rect
                          x={-badgeW / 2}
                          y={-badgeH / 2}
                          width={badgeW}
                          height={badgeH}
                          rx={4}
                          fill={isLsb ? '#022c22' : '#082f49'}
                          fillOpacity={0.94}
                          stroke={lineColor}
                          strokeWidth={1.2}
                        />
                        <text
                          x={0}
                          y={1}
                          fill={isLsb ? '#6ee7b7' : '#7dd3fc'}
                          fontSize={10.5}
                          fontFamily="monospace"
                          fontWeight="bold"
                          textAnchor="middle"
                          dominantBaseline="central"
                        >
                          {guide.targetName}
                        </text>
                      </g>
                    </g>
                  </g>
                </>
              )}
            </g>
          );
        })}
      </g>
    );
  }
);

