import React, { useEffect, useId, useMemo, useRef } from 'react';
import { getHoverCanvasPos, subscribeHoverCanvasPos } from './hoverStore';
import { useLiveRulerViewport } from './viewportStore';

import { ThemeMode } from '../../utils/theme';

interface CanvasRulersLayerProps {
  showRulers: boolean;
  isLight: boolean;
  theme?: ThemeMode;
  unitsPerEm?: number;
  /** Viewport size in screen pixels. */
  width: number;
  height: number;
  /** Side for the vertical ruler ('right' keeps it uncovered for left-handed drawing). */
  verticalRulerSide?: 'left' | 'right';
}

const RULER_SIZE = 28;
const STEP_CANDIDATES = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];

export interface RulerTick {
  value: number;
  minor: number;
}

/**
 * Build the major/minor tick lines of one ruler axis as two path strings,
 * so a ruler re-render only reconciles two <path> elements (plus one <text>
 * per tick label) instead of one <g> per tick. Positions are identical to
 * the previous per-tick <line> rendering: major ticks run from
 * RULER_SIZE-10 to RULER_SIZE, minor ticks from RULER_SIZE-5 to
 * RULER_SIZE. Minor ticks outside the visible range are omitted, as before.
 */
export function buildRulerTickPaths(
  ticks: RulerTick[],
  pan: number,
  zoom: number,
  vertical: boolean,
  limit: number,
  verticalRulerSide: 'left' | 'right' = 'left'
): { major: string; minor: string } {
  const majorSegs: string[] = [];
  const minorSegs: string[] = [];
  for (const { value, minor } of ticks) {
    const s = pan + value * zoom;
    const ms = pan + minor * zoom;
    if (vertical) {
      if (verticalRulerSide === 'right') {
        majorSegs.push(`M0 ${s}H10`);
        if (ms >= RULER_SIZE && ms <= limit) {
          minorSegs.push(`M0 ${ms}H5`);
        }
      } else {
        majorSegs.push(`M${RULER_SIZE - 10} ${s}H${RULER_SIZE}`);
        if (ms >= RULER_SIZE && ms <= limit) {
          minorSegs.push(`M${RULER_SIZE - 5} ${ms}H${RULER_SIZE}`);
        }
      }
    } else {
      const minStart = verticalRulerSide === 'right' ? 0 : RULER_SIZE;
      majorSegs.push(`M${s} ${RULER_SIZE - 10}V${RULER_SIZE}`);
      if (ms >= minStart && ms <= limit) {
        minorSegs.push(`M${ms} ${RULER_SIZE - 5}V${RULER_SIZE}`);
      }
    }
  }
  return { major: majorSegs.join(''), minor: minorSegs.join('') };
}

/**
 * Top and left (or right) ruler scales, drawn in screen space.
 *
 * Subscribes to liveViewport so ticks track wheel/pinch zoom at 60fps.
 * Hover cursor marks update directly via DOM refs so pointer movement never
 * triggers React re-renders.
 */
export const CanvasRulersLayer: React.FC<CanvasRulersLayerProps> = React.memo(
  ({ showRulers, isLight, theme, width, height, verticalRulerSide = 'left' }) => {
    const isRight = verticalRulerSide === 'right';
    const clipIdPrefix = useId().replace(/:/g, '');
    const topClipId = `${clipIdPrefix}-topRulerClip`;
    const leftClipId = `${clipIdPrefix}-leftRulerClip`;
    const { zoom, pan } = useLiveRulerViewport();
    const safeZoom = zoom && zoom > 0 ? zoom : 1;

    const hoverXLineRef = useRef<SVGLineElement | null>(null);
    const hoverYLineRef = useRef<SVGLineElement | null>(null);
    const viewRef = useRef({ showRulers, pan, safeZoom, width, height, isRight });
    viewRef.current = { showRulers, pan, safeZoom, width, height, isRight };

    // The hover markers read the current viewport from viewRef, so this
    // effect subscribes once: re-running it on every pan/zoom frame
    // (the previous dep list) tore down and re-registered the hover
    // subscription on every frame of a wheel/pinch gesture.
    useEffect(() => {
      const updateHoverMarkers = () => {
        const { showRulers: shown, pan: p, safeZoom: z, width: w, height: h, isRight: rightSide } = viewRef.current;
        const pos = shown ? getHoverCanvasPos() : null;

        const xLine = hoverXLineRef.current;
        if (xLine) {
          if (pos) {
            const sx = p.x + pos.x * z;
            const minX = rightSide ? 0 : RULER_SIZE;
            const maxX = rightSide ? w - RULER_SIZE : w;
            if (sx >= minX && sx <= maxX) {
              xLine.setAttribute('x1', String(sx));
              xLine.setAttribute('x2', String(sx));
              xLine.style.display = '';
            } else {
              xLine.style.display = 'none';
            }
          } else {
            xLine.style.display = 'none';
          }
        }

        const yLine = hoverYLineRef.current;
        if (yLine) {
          if (pos) {
            const sy = p.y + pos.y * z;
            if (sy >= RULER_SIZE && sy <= h) {
              yLine.setAttribute('y1', String(sy));
              yLine.setAttribute('y2', String(sy));
              yLine.style.display = '';
            } else {
              yLine.style.display = 'none';
            }
          } else {
            yLine.style.display = 'none';
          }
        }
      };

      updateHoverMarkers();
      return subscribeHoverCanvasPos(updateHoverMarkers);
    }, []);

    const step = useMemo(() => {
      const candidate = STEP_CANDIDATES.find((c) => c * safeZoom >= 56);
      if (candidate !== undefined) return candidate;
      let fallback = STEP_CANDIDATES[STEP_CANDIDATES.length - 1];
      while (fallback * safeZoom < 56 && fallback < 1_000_000) {
        fallback *= 2;
      }
      return fallback;
    }, [safeZoom]);

    const xTicks = useMemo(() => {
      if (!showRulers || width <= 0) return [];
      const minScreenX = isRight ? 0 : RULER_SIZE;
      const maxScreenX = isRight ? width - RULER_SIZE : width;
      const minCanvas = Math.floor((minScreenX - pan.x) / safeZoom / step) * step - step;
      const maxCanvas = Math.ceil((maxScreenX - pan.x) / safeZoom / step) * step + step;
      const ticks: { value: number; minor: number }[] = [];
      for (let v = minCanvas; v <= maxCanvas; v += step) {
        ticks.push({ value: v, minor: v + step / 2 });
      }
      return ticks;
    }, [showRulers, width, pan.x, safeZoom, step, isRight]);

    const yTicks = useMemo(() => {
      if (!showRulers || height <= 0) return [];
      const minCanvas = Math.floor((RULER_SIZE - pan.y) / safeZoom / step) * step - step;
      const maxCanvas = Math.ceil((height - pan.y) / safeZoom / step) * step + step;
      const ticks: { value: number; minor: number }[] = [];
      for (let v = minCanvas; v <= maxCanvas; v += step) {
        ticks.push({ value: v, minor: v + step / 2 });
      }
      return ticks;
    }, [showRulers, height, pan.y, safeZoom, step]);

    // Tick lines as two path strings per axis (major/minor) so a ruler
    // re-render reconciles 2 <path> elements instead of one <g> per tick.
    const xTickPaths = useMemo(
      () => buildRulerTickPaths(xTicks, pan.x, safeZoom, false, isRight ? width - RULER_SIZE : width, verticalRulerSide),
      [xTicks, pan.x, safeZoom, width, isRight, verticalRulerSide]
    );
    const yTickPaths = useMemo(
      () => buildRulerTickPaths(yTicks, pan.y, safeZoom, true, height, verticalRulerSide),
      [yTicks, pan.y, safeZoom, height, verticalRulerSide]
    );

    if (!showRulers) return null;

    const strokePrimary =
      theme === 'gray-light'
        ? '#52525b'
        : theme === 'cool-light'
        ? '#475569'
        : theme === 'sepia'
        ? '#735641'
        : theme === 'warm'
        ? '#7c2d12'
        : theme === 'nord'
        ? '#81a1c1'
        : theme === 'navy'
        ? '#64748b'
        : theme === 'slate'
        ? '#71717a'
        : theme === 'monochrome'
        ? '#27272a'
        : theme === 'monochrome-dark'
        ? '#a1a1aa'
        : isLight
        ? '#64748b'
        : '#94a3b8';
    const fillText =
      theme === 'gray-light'
        ? '#3f3f46'
        : theme === 'cool-light'
        ? '#334155'
        : theme === 'sepia'
        ? '#5c4230'
        : theme === 'warm'
        ? '#6c270f'
        : theme === 'nord'
        ? '#d8dee9'
        : theme === 'navy'
        ? '#cbd5e1'
        : theme === 'slate'
        ? '#a1a1aa'
        : theme === 'monochrome'
        ? '#18181b'
        : theme === 'monochrome-dark'
        ? '#d4d4d8'
        : isLight
        ? '#475569'
        : '#94a3b8';
    const strokeMinor =
      theme === 'gray-light'
        ? '#c9cdd4'
        : theme === 'cool-light'
        ? '#cbd5e1'
        : theme === 'sepia'
        ? '#c7b599'
        : theme === 'warm'
        ? '#dfc0a0'
        : theme === 'nord'
        ? '#4c566a'
        : theme === 'navy'
        ? '#2b3c5e'
        : theme === 'slate'
        ? '#383b44'
        : theme === 'monochrome'
        ? '#d4d4d8'
        : theme === 'monochrome-dark'
        ? '#3f3f46'
        : isLight
        ? '#cbd5e1'
        : '#334155';
    const barFill =
      theme === 'gray-light'
        ? '#f4f5f7'
        : theme === 'cool-light'
        ? '#f8fbff'
        : theme === 'sepia'
        ? '#eae1d2'
        : theme === 'warm'
        ? '#f5e7d5'
        : theme === 'nord'
        ? '#242933'
        : theme === 'navy'
        ? '#0b1222'
        : theme === 'slate'
        ? '#18191d'
        : theme === 'monochrome'
        ? '#f4f4f5'
        : theme === 'monochrome-dark'
        ? '#111113'
        : isLight
        ? '#f4f6f5'
        : '#111a15';
    const barStroke =
      theme === 'gray-light'
        ? '#c9cdd4'
        : theme === 'cool-light'
        ? '#cbd5e1'
        : theme === 'sepia'
        ? '#d9caaf'
        : theme === 'warm'
        ? '#ebcfb2'
        : theme === 'nord'
        ? '#434c5e'
        : theme === 'navy'
        ? '#2b3c5e'
        : theme === 'slate'
        ? '#383b44'
        : theme === 'monochrome'
        ? '#a1a1aa'
        : theme === 'monochrome-dark'
        ? '#3f3f46'
        : isLight
        ? '#d5ddd9'
        : '#233329';
    const topBarX = isRight ? 0 : RULER_SIZE;
    const topBarW = Math.max(0, width - RULER_SIZE);
    const vertBarX = isRight ? Math.max(0, width - RULER_SIZE) : 0;

    return (
      <g className="canvas-rulers-layer select-none font-mono pointer-events-none">
        <defs>
          <clipPath id={topClipId}>
            <rect x={topBarX} y={0} width={topBarW} height={RULER_SIZE} />
          </clipPath>
          <clipPath id={leftClipId}>
            <rect x={0} y={RULER_SIZE} width={RULER_SIZE} height={Math.max(0, height - RULER_SIZE)} />
          </clipPath>
        </defs>

        {/* Top Ruler Bar Background */}
        <rect x={topBarX} y={0} width={topBarW} height={RULER_SIZE} fill={barFill} stroke={barStroke} strokeWidth={1} />
        {/* Vertical Ruler Bar Background */}
        <rect x={vertBarX} y={RULER_SIZE} width={RULER_SIZE} height={Math.max(0, height - RULER_SIZE)} fill={barFill} stroke={barStroke} strokeWidth={1} />

        {/* Top Ruler Ticks & Numbers */}
        <g clipPath={`url(#${topClipId})`}>
          <path d={xTickPaths.major} fill="none" stroke={strokePrimary} strokeWidth={1} />
          <path d={xTickPaths.minor} fill="none" stroke={strokeMinor} strokeWidth={1} />
          {xTicks.map(({ value: x }) => {
            const sx = pan.x + x * safeZoom;
            return (
              <text key={`top-num-${x}`} x={sx + 3} y={12} fill={fillText} fontSize={9}>
                {x}
              </text>
            );
          })}
          <line
            ref={hoverXLineRef}
            x1={0}
            y1={0}
            x2={0}
            y2={RULER_SIZE}
            stroke="#ef4444"
            strokeWidth={1.5}
            style={{ display: 'none' }}
          />
        </g>

        {/* Vertical Ruler Ticks & Numbers */}
        <g transform={isRight ? `translate(${vertBarX}, 0)` : undefined}>
          <g clipPath={`url(#${leftClipId})`}>
            <path d={yTickPaths.major} fill="none" stroke={strokePrimary} strokeWidth={1} />
            <path d={yTickPaths.minor} fill="none" stroke={strokeMinor} strokeWidth={1} />
            {yTicks.map(({ value: y }) => {
              const sy = pan.y + y * safeZoom;
              return (
                <text
                  key={`left-num-${y}`}
                  x={isRight ? RULER_SIZE - 3 : 3}
                  y={sy - 3}
                  textAnchor={isRight ? 'end' : 'start'}
                  fill={fillText}
                  fontSize={8.5}
                >
                  {y}
                </text>
              );
            })}
            <line
              ref={hoverYLineRef}
              x1={0}
              y1={0}
              x2={RULER_SIZE}
              y2={0}
              stroke="#ef4444"
              strokeWidth={1.5}
              style={{ display: 'none' }}
            />
          </g>
        </g>

        {/* Corner Intersection Cap */}
        <rect x={vertBarX} y={0} width={RULER_SIZE} height={RULER_SIZE} fill={barFill} stroke={barStroke} strokeWidth={1} />
      </g>
    );
  }
);
