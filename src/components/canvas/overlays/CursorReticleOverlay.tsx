import React from 'react';
import { GridSettings, ToolMode } from '../../../types';
import { liveDashCalc, liveInvZoomCalc } from '../viewportStore';

export interface CursorReticleOverlayProps {
  gridSettings: GridSettings;
  toolMode: ToolMode;
  selectionColor: string;
  generalCrosshairRef?: React.RefObject<SVGGElement | null>;
  drawingReticleRef: React.RefObject<SVGGElement | null>;
  eraserReticleRef: React.RefObject<SVGGElement | null>;
  brushWidth: number;
  eraserMode: 'stroke' | 'cut' | 'all' | 'node';
  eraserSize: number;
  eraserStraightMode?: boolean;
}

// Constant-screen-size stroke width: a calc() on the live-zoom CSS
// variable (written directly to the <svg> by useLiveZoomCssVars), so
// this layer tracks wheel/pinch gestures without subscribing through
// useLiveViewportZoom and without re-rendering on every zoom frame.
// Centered shapes instead go in a .fcs-live-scale group (see
// src/index.css), where plain values are scaled about the group center.
const sw = (px: number): React.CSSProperties => ({
  strokeWidth: liveInvZoomCalc(px),
});
const dash = (a: number, b: number): React.CSSProperties => ({
  strokeDasharray: liveDashCalc(a, b),
});

export const CursorReticleOverlay: React.FC<CursorReticleOverlayProps> = React.memo(({
  gridSettings,
  toolMode,
  selectionColor,
  generalCrosshairRef,
  drawingReticleRef,
  eraserReticleRef,
  brushWidth,
  eraserMode,
  eraserSize,
  eraserStraightMode = false,
}) => {
  const brushR = Math.max(4, brushWidth / 2);
  const eraserR = eraserSize / 2;
  return (
    <>
      {/* ---------------- HARDWARE-ACCELERATED GENERAL CURSOR CROSSHAIR (0ms DIRECT GPU DOM TRACKING) ---------------- */}
      {gridSettings.showCursorCrosshair &&
        toolMode !== 'brush' &&
        toolMode !== 'eraser' &&
        toolMode !== 'hand' &&
        toolMode !== 'trace_adjust' && (
        <g
          ref={generalCrosshairRef}
          id="live-general-crosshair"
          className="canvas-cursor-crosshair pointer-events-none select-none"
          style={{ display: 'none' }}
        >
          {/* Horizontal full line with dual-tone white/dark contrast */}
          <line
            x1={-10000}
            y1={0}
            x2={10000}
            y2={0}
            stroke="#ffffff"
            style={sw(2.5)}
            strokeOpacity={0.6}
          />
          <line
            x1={-10000}
            y1={0}
            x2={10000}
            y2={0}
            stroke="#059669"
            style={{ ...sw(1.2), ...dash(4, 3) }}
          />

          {/* Vertical full line with dual-tone white/dark contrast */}
          <line
            x1={0}
            y1={-10000}
            x2={0}
            y2={10000}
            stroke="#ffffff"
            style={sw(2.5)}
            strokeOpacity={0.6}
          />
          <line
            x1={0}
            y1={-10000}
            x2={0}
            y2={10000}
            stroke="#059669"
            style={{ ...sw(1.2), ...dash(4, 3) }}
          />

          {/* Central Target Reticle Ring (centered: scaled as a group) */}
          <g className="fcs-live-scale">
            <circle
              cx={0}
              cy={0}
              r={12}
              fill="none"
              stroke="#ffffff"
              strokeWidth={2.5}
            />
            <circle
              cx={0}
              cy={0}
              r={12}
              fill="rgba(16, 185, 129, 0.1)"
              stroke={selectionColor}
              strokeWidth={1.5}
            />
            <circle
              cx={0}
              cy={0}
              r={2.5}
              fill="#ffffff"
            />
            <circle
              cx={0}
              cy={0}
              r={1.5}
              fill={selectionColor}
            />
          </g>
        </g>
      )}

      {/* ---------------- HARDWARE-ACCELERATED BRUSH DRAWING RETICLE (0ms DIRECT GPU DOM TRACKING) ---------------- */}
      {toolMode === 'brush' && gridSettings.showCursorCrosshair && (
        <g
          ref={drawingReticleRef}
          id="live-drawing-reticle"
          className="brush-drawing-reticle pointer-events-none select-none"
          style={{ display: 'none' }}
        >
          {/* Outer high-contrast white backing circle */}
          <circle
            cx={0}
            cy={0}
            r={brushR}
            fill="rgba(16, 185, 129, 0.08)"
            stroke="#ffffff"
            style={sw(2.8)}
          />
          {/* Inner high-contrast emerald precision ring */}
          <circle
            cx={0}
            cy={0}
            r={brushR}
            fill="none"
            stroke="#059669"
            style={sw(1.5)}
          />

          {/* 4 Cardinal Crosshair Ticks across brush boundary.
              Each tick is a 10 screen px line centered on the brush
              edge: the outer <g> positions it in font units, the
              .fcs-live-scale group keeps its length constant on screen. */}
          {/* Top tick */}
          <g transform={`translate(0, ${-brushR})`}>
            <g className="fcs-live-scale">
              <line x1={0} y1={-5} x2={0} y2={5} stroke="#ffffff" strokeWidth={2.8} strokeLinecap="round" />
              <line x1={0} y1={-5} x2={0} y2={5} stroke="#059669" strokeWidth={1.4} strokeLinecap="round" />
            </g>
          </g>

          {/* Bottom tick */}
          <g transform={`translate(0, ${brushR})`}>
            <g className="fcs-live-scale">
              <line x1={0} y1={-5} x2={0} y2={5} stroke="#ffffff" strokeWidth={2.8} strokeLinecap="round" />
              <line x1={0} y1={-5} x2={0} y2={5} stroke="#059669" strokeWidth={1.4} strokeLinecap="round" />
            </g>
          </g>

          {/* Left tick */}
          <g transform={`translate(${-brushR}, 0)`}>
            <g className="fcs-live-scale">
              <line x1={-5} y1={0} x2={5} y2={0} stroke="#ffffff" strokeWidth={2.8} strokeLinecap="round" />
              <line x1={-5} y1={0} x2={5} y2={0} stroke="#059669" strokeWidth={1.4} strokeLinecap="round" />
            </g>
          </g>

          {/* Right tick */}
          <g transform={`translate(${brushR}, 0)`}>
            <g className="fcs-live-scale">
              <line x1={-5} y1={0} x2={5} y2={0} stroke="#ffffff" strokeWidth={2.8} strokeLinecap="round" />
              <line x1={-5} y1={0} x2={5} y2={0} stroke="#059669" strokeWidth={1.4} strokeLinecap="round" />
            </g>
          </g>

          {/* Center Target Dot: White Outer Ring + Emerald Center */}
          <g className="fcs-live-scale">
            <circle
              cx={0}
              cy={0}
              r={3.2}
              fill="#ffffff"
            />
            <circle
              cx={0}
              cy={0}
              r={1.8}
              fill="#059669"
            />
          </g>

          {/* Floating brush size tag badge above cursor */}
          {brushWidth >= 20 && (
            <g transform={`translate(0, ${-brushR})`}>
              <g
                style={{
                  transform: `translate(0px, ${liveInvZoomCalc(-13)})`,
                }}
              >
                <g className="fcs-live-scale">
                  <rect
                    x={-28}
                    y={-9}
                    width={56}
                    height={16}
                    rx={8}
                    fill="#0f172a"
                    stroke="#ffffff"
                    strokeWidth={1.5}
                    opacity={0.9}
                  />
                  <text
                    x={0}
                    y={0}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#ffffff"
                    fontSize={9}
                    fontWeight="bold"
                    fontFamily="system-ui, -apple-system, sans-serif"
                  >
                    {brushWidth} unit
                  </text>
                </g>
              </g>
            </g>
          )}
        </g>
      )}

      {/* ---------------- HARDWARE-ACCELERATED ERASER RETICLE (0ms DIRECT GPU DOM TRACKING) ---------------- */}
      {toolMode === 'eraser' && gridSettings.showCursorCrosshair && (
        <g
          ref={eraserReticleRef}
          id="live-eraser-reticle"
          className="eraser-sweep-reticle pointer-events-none select-none"
          style={{ display: 'none' }}
        >
          {eraserMode === 'node' ? (
            /* Specialized Anchor Point Eraser (アンカー点消去) Pointer */
            <g className="anchor-eraser-pointer">
              {/* Outer glow & deletion boundary circle */}
              <circle
                cx={0}
                cy={0}
                r={eraserR}
                fill="rgba(244, 63, 94, 0.12)"
                stroke="#ffffff"
                style={sw(3)}
              />
              {/* Inner high-contrast dashed ring */}
              <circle
                cx={0}
                cy={0}
                r={eraserR}
                fill="none"
                stroke="#e11d48"
                style={{ ...sw(1.8), ...dash(5, 3) }}
              />

              {/* High-contrast precision crosshair lines.
                  Each line is a font-unit segment across the circle
                  plus a 6 screen px extension past each end (a 12
                  screen px tick centered on the circle edge). */}
              {/* Horizontal white backing */}
              <line
                x1={-eraserR}
                y1={0}
                x2={eraserR}
                y2={0}
                stroke="#ffffff"
                style={sw(2.8)}
                strokeLinecap="round"
              />
              {/* Horizontal rose crosshair */}
              <line
                x1={-eraserR}
                y1={0}
                x2={eraserR}
                y2={0}
                stroke="#e11d48"
                style={sw(1.4)}
                strokeLinecap="round"
              />
              <g transform={`translate(${-eraserR}, 0)`}>
                <g className="fcs-live-scale">
                  <line x1={-6} y1={0} x2={6} y2={0} stroke="#ffffff" strokeWidth={2.8} strokeLinecap="round" />
                  <line x1={-6} y1={0} x2={6} y2={0} stroke="#e11d48" strokeWidth={1.4} strokeLinecap="round" />
                </g>
              </g>
              <g transform={`translate(${eraserR}, 0)`}>
                <g className="fcs-live-scale">
                  <line x1={-6} y1={0} x2={6} y2={0} stroke="#ffffff" strokeWidth={2.8} strokeLinecap="round" />
                  <line x1={-6} y1={0} x2={6} y2={0} stroke="#e11d48" strokeWidth={1.4} strokeLinecap="round" />
                </g>
              </g>
              {/* Vertical white backing */}
              <line
                x1={0}
                y1={-eraserR}
                x2={0}
                y2={eraserR}
                stroke="#ffffff"
                style={sw(2.8)}
                strokeLinecap="round"
              />
              {/* Vertical rose crosshair */}
              <line
                x1={0}
                y1={-eraserR}
                x2={0}
                y2={eraserR}
                stroke="#e11d48"
                style={sw(1.4)}
                strokeLinecap="round"
              />
              <g transform={`translate(0, ${-eraserR})`}>
                <g className="fcs-live-scale">
                  <line x1={0} y1={-6} x2={0} y2={6} stroke="#ffffff" strokeWidth={2.8} strokeLinecap="round" />
                  <line x1={0} y1={-6} x2={0} y2={6} stroke="#e11d48" strokeWidth={1.4} strokeLinecap="round" />
                </g>
              </g>
              <g transform={`translate(0, ${eraserR})`}>
                <g className="fcs-live-scale">
                  <line x1={0} y1={-6} x2={0} y2={6} stroke="#ffffff" strokeWidth={2.8} strokeLinecap="round" />
                  <line x1={0} y1={-6} x2={0} y2={6} stroke="#e11d48" strokeWidth={1.4} strokeLinecap="round" />
                </g>
              </g>

              {/* Center Node Target Diamond/Box + Minus / Delete symbol */}
              <g className="fcs-live-scale">
                <rect
                  x={-4}
                  y={-4}
                  width={8}
                  height={8}
                  fill="#ffffff"
                  stroke="#0f172a"
                  strokeWidth={1.5}
                  rx={1}
                />
                <line
                  x1={-2}
                  y1={0}
                  x2={2}
                  y2={0}
                  stroke="#e11d48"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                />
              </g>

              {/* Floating Tag Badge Above Cursor */}
              <g transform={`translate(0, ${-eraserR})`}>
                <g
                  style={{
                    transform: `translate(0px, ${liveInvZoomCalc(-14)})`,
                  }}
                >
                  <g className="fcs-live-scale">
                    <rect
                      x={-66}
                      y={-10}
                      width={132}
                      height={18}
                      rx={9}
                      fill="#0f172a"
                      stroke="#ffffff"
                      strokeWidth={1.5}
                      opacity={0.95}
                    />
                    <text
                      x={0}
                      y={0}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#ffffff"
                      fontSize={10}
                      fontWeight="bold"
                      fontFamily="system-ui, -apple-system, sans-serif"
                    >
                      アンカー消去 ({eraserSize} unit)
                    </text>
                  </g>
                </g>
              </g>
            </g>
          ) : (
            /* Stroke / Cut Standard Eraser Pointer */
            <g className="standard-eraser-pointer">
              {/* Outer high-contrast ring */}
              <circle
                cx={0}
                cy={0}
                r={eraserR}
                fill="rgba(239, 68, 68, 0.16)"
                stroke="#ffffff"
                style={sw(2.5)}
              />
              {/* Inner dashed red circle */}
              <circle
                cx={0}
                cy={0}
                r={eraserR}
                fill="none"
                stroke="#ef4444"
                style={{ ...sw(1.8), ...dash(4, 3) }}
              />
              {/* Precision crosshair ticks for straight cut mode */}
              {eraserMode === 'cut' && eraserStraightMode && (
                <>
                  <line
                    x1={-eraserR}
                    y1={0}
                    x2={eraserR}
                    y2={0}
                    stroke="#ffffff"
                    style={sw(2.4)}
                    strokeLinecap="round"
                  />
                  <line
                    x1={-eraserR}
                    y1={0}
                    x2={eraserR}
                    y2={0}
                    stroke="#e11d48"
                    style={sw(1.2)}
                    strokeLinecap="round"
                  />
                  <g transform={`translate(${-eraserR}, 0)`}>
                    <g className="fcs-live-scale">
                      <line x1={-7} y1={0} x2={7} y2={0} stroke="#ffffff" strokeWidth={2.4} strokeLinecap="round" />
                      <line x1={-7} y1={0} x2={7} y2={0} stroke="#e11d48" strokeWidth={1.2} strokeLinecap="round" />
                    </g>
                  </g>
                  <g transform={`translate(${eraserR}, 0)`}>
                    <g className="fcs-live-scale">
                      <line x1={-7} y1={0} x2={7} y2={0} stroke="#ffffff" strokeWidth={2.4} strokeLinecap="round" />
                      <line x1={-7} y1={0} x2={7} y2={0} stroke="#e11d48" strokeWidth={1.2} strokeLinecap="round" />
                    </g>
                  </g>
                  <line
                    x1={0}
                    y1={-eraserR}
                    x2={0}
                    y2={eraserR}
                    stroke="#ffffff"
                    style={sw(2.4)}
                    strokeLinecap="round"
                  />
                  <line
                    x1={0}
                    y1={-eraserR}
                    x2={0}
                    y2={eraserR}
                    stroke="#e11d48"
                    style={sw(1.2)}
                    strokeLinecap="round"
                  />
                  <g transform={`translate(0, ${-eraserR})`}>
                    <g className="fcs-live-scale">
                      <line x1={0} y1={-7} x2={0} y2={7} stroke="#ffffff" strokeWidth={2.4} strokeLinecap="round" />
                      <line x1={0} y1={-7} x2={0} y2={7} stroke="#e11d48" strokeWidth={1.2} strokeLinecap="round" />
                    </g>
                  </g>
                  <g transform={`translate(0, ${eraserR})`}>
                    <g className="fcs-live-scale">
                      <line x1={0} y1={-7} x2={0} y2={7} stroke="#ffffff" strokeWidth={2.4} strokeLinecap="round" />
                      <line x1={0} y1={-7} x2={0} y2={7} stroke="#e11d48" strokeWidth={1.2} strokeLinecap="round" />
                    </g>
                  </g>
                </>
              )}
              {/* Center point */}
              <g className="fcs-live-scale">
                <circle
                  cx={0}
                  cy={0}
                  r={2.5}
                  fill="#ef4444"
                  stroke="#ffffff"
                  strokeWidth={1}
                />
              </g>
            </g>
          )}
        </g>
      )}
    </>
  );
});

CursorReticleOverlay.displayName = 'CursorReticleOverlay';
