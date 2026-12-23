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

const estimateBadgeWidth = (text: string): number => {
  let width = 0;
  for (const ch of text) {
    width += ch.charCodeAt(0) > 127 ? 11.5 : 6.8;
  }
  return Math.ceil(width + 16);
};

export const SmartSnapGuidesLayer: React.FC<SmartSnapGuidesLayerProps> = React.memo(
  ({ activeSnapGuides, selectionColor, unitsPerEm = 1000 }) => {
    if (!activeSnapGuides || activeSnapGuides.length === 0) return null;

    const upm = unitsPerEm && unitsPerEm > 0 ? unitsPerEm : 1000;
    const pad = Math.round(upm * 0.2);
    let spanMinX = -Math.round(upm * 0.3);
    let spanMaxX = Math.round(upm * 1.3);
    let spanMinY = -Math.round(upm * 0.3);
    let spanMaxY = Math.round(upm * 1.3);
    for (const guide of activeSnapGuides) {
      if (guide.type === 'h') {
        spanMinY = Math.min(spanMinY, guide.position - pad);
        spanMaxY = Math.max(spanMaxY, guide.position + pad);
        if (guide.snapPoint) {
          spanMinX = Math.min(spanMinX, guide.snapPoint.x - pad);
          spanMaxX = Math.max(spanMaxX, guide.snapPoint.x + pad);
        }
      } else if (guide.type === 'v') {
        spanMinX = Math.min(spanMinX, guide.position - pad);
        spanMaxX = Math.max(spanMaxX, guide.position + pad);
        if (guide.snapPoint) {
          spanMinY = Math.min(spanMinY, guide.snapPoint.y - pad);
          spanMaxY = Math.max(spanMaxY, guide.snapPoint.y + pad);
        }
      } else if (guide.type === 'diagonal') {
        if (guide.snapPoint) {
          spanMinX = Math.min(spanMinX, guide.snapPoint.x - pad);
          spanMaxX = Math.max(spanMaxX, guide.snapPoint.x + pad);
          spanMinY = Math.min(spanMinY, guide.snapPoint.y - pad);
          spanMaxY = Math.max(spanMaxY, guide.snapPoint.y + pad);
        }
        if (guide.p1) {
          spanMinX = Math.min(spanMinX, guide.p1.x - pad);
          spanMaxX = Math.max(spanMaxX, guide.p1.x + pad);
          spanMinY = Math.min(spanMinY, guide.p1.y - pad);
          spanMaxY = Math.max(spanMaxY, guide.p1.y + pad);
        }
        if (guide.p2) {
          spanMinX = Math.min(spanMinX, guide.p2.x - pad);
          spanMaxX = Math.max(spanMaxX, guide.p2.x + pad);
          spanMinY = Math.min(spanMinY, guide.p2.y - pad);
          spanMaxY = Math.max(spanMaxY, guide.p2.y + pad);
        }
      }
    }
    const diagonalSpan = Math.max(2000, upm * 2, spanMaxX - spanMinX, spanMaxY - spanMinY);
    const badgeMinX = spanMinX + 40;
    const badgeMaxX = Math.max(badgeMinX, spanMaxX - 40);
    const badgeMinY = spanMinY + 30;
    const badgeMaxY = Math.max(badgeMinY, spanMaxY - 30);
    const halfUpm = upm / 2;

    return (
      <g className="smart-snap-guidelines select-none pointer-events-none">
        {activeSnapGuides.map((guide) => {
          const isBaseline = guide.targetType === 'baseline';
          const isLsb = guide.targetType === 'lsb';
          const lineColor = guide.color || (isBaseline ? '#ef4444' : isLsb ? selectionColor : '#06b6d4');
          const baseStrokePx = isBaseline || isLsb ? 2.5 : 2;
          const badgeW = estimateBadgeWidth(guide.targetName);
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
                  const anchorX = Math.max(badgeMinX, Math.min(badgeMaxX, badgeAnchor.x));
                  const anchorY = Math.max(badgeMinY, Math.min(badgeMaxY, badgeAnchor.y));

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
                            transform: `translate(${liveInvZoomCalc(badgeW / 2 + 10)}, ${liveInvZoomCalc(-19)})`,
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
                    x1={spanMinX}
                    y1={guide.position}
                    x2={spanMaxX}
                    y2={guide.position}
                    stroke={lineColor}
                    strokeOpacity={0.35}
                    style={{ strokeWidth: liveInvZoomCalc(baseStrokePx * 3) }}
                  />
                  {/* Main Crisp Snap Line */}
                  <line
                    x1={spanMinX}
                    y1={guide.position}
                    x2={spanMaxX}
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
                      guide.snapPoint ? Math.max(badgeMinX, Math.min(badgeMaxX, guide.snapPoint.x)) : 40
                    }, ${guide.position})`}
                  >
                    <g
                      style={{
                        transform: `translate(0px, ${liveInvZoomCalc(-19)})`,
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
                    y1={spanMinY}
                    x2={guide.position}
                    y2={spanMaxY}
                    stroke={lineColor}
                    strokeOpacity={0.35}
                    style={{ strokeWidth: liveInvZoomCalc(baseStrokePx * 3) }}
                  />
                  {/* Main Crisp Snap Line */}
                  <line
                    x1={guide.position}
                    y1={spanMinY}
                    x2={guide.position}
                    y2={spanMaxY}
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
                      guide.snapPoint ? Math.max(badgeMinY, Math.min(badgeMaxY, guide.snapPoint.y)) : 60
                    })`}
                  >
                    <g
                      style={{
                        transform: `translate(${liveInvZoomCalc(badgeW / 2 + 10)}, ${liveInvZoomCalc(-13)})`,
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

