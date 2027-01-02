import React from 'react';
import type { ThemeClasses } from '../../utils/theme';
import type { resolveCanvasMetrics } from '../../utils/font/constants';
import { isPixelOnlyGlyph } from '../../utils/glyphCompletion';
import type { StripGlyphLayout } from './MetricsNumericalTable';
import type { MetricsDragPreview, MetricsDragSession, WritingMode } from './types';

export interface MetricsTypesettingStripProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  svgWidthPx: number;
  svgHeightPx: number;
  stripTotalWidthFont: number;
  stripTotalHeightFont: number;
  topOriginOffset: number;
  scale: number;
  upm: number;
  canvasMetrics: ReturnType<typeof resolveCanvasMetrics>;
  writingMode: WritingMode;
  showGuides: boolean;
  isLight: boolean;
  themeClasses: ThemeClasses;
  layouts: StripGlyphLayout[];
  activeLayout: StripGlyphLayout | undefined;
  selectedIndex: number;
  setSelectedIndex: React.Dispatch<React.SetStateAction<number>>;
  dragPreview: MetricsDragPreview | null;
  interactionTokenRef: React.MutableRefObject<{ setActive: (active: boolean) => void }>;
  dragSessionRef: React.MutableRefObject<MetricsDragSession | null>;
}

export const MetricsTypesettingStrip: React.FC<MetricsTypesettingStripProps> = ({
  svgRef,
  svgWidthPx,
  svgHeightPx,
  stripTotalWidthFont,
  stripTotalHeightFont,
  topOriginOffset,
  scale,
  upm,
  canvasMetrics,
  writingMode,
  showGuides,
  isLight,
  themeClasses,
  layouts,
  activeLayout,
  selectedIndex,
  setSelectedIndex,
  dragPreview,
  interactionTokenRef,
  dragSessionRef,
}) => (
  <div
    className={`rounded-2xl border overflow-hidden ${themeClasses.border} ${
      isLight ? 'bg-white' : 'bg-stone-950'
    }`}
  >
    <div className="px-3 py-1.5 border-b border-stone-200/70 dark:border-stone-800 flex items-center justify-between text-[11px] font-mono">
      <span className={themeClasses.textMuted}>
        文字をクリックして選択 · 境界線を左右ドラッグして LSB / 送り幅 / カーニングを直接調整
      </span>
      {activeLayout && (
        <span className={`font-bold ${themeClasses.accentText} tabular-nums`}>
          選択中: 「{activeLayout.char}」 U+
          {activeLayout.unicode.toString(16).toUpperCase().padStart(4, '0')} · LSB {activeLayout.effectiveLsb} · Adv{' '}
          {writingMode === 'vertical' ? activeLayout.vertAdvance : activeLayout.advanceWidth} · RSB{' '}
          {activeLayout.rsb}
          {activeLayout.index > 0 ? ` · Kern ${activeLayout.kernWithPrev}` : ''}
        </span>
      )}
    </div>

    <div
      className="overflow-auto p-3"
      style={{ maxHeight: writingMode === 'vertical' ? '380px' : '270px' }}
    >
      <svg
        ref={svgRef}
        width={svgWidthPx}
        height={svgHeightPx}
        viewBox={`0 0 ${stripTotalWidthFont} ${stripTotalHeightFont}`}
        className="block select-none"
      >
        {/* Horizontal Metrics Reference Lines */}
        {showGuides && writingMode === 'horizontal' && (
          <g transform={`translate(0, ${topOriginOffset})`}>
            <line
              x1={0}
              y1={canvasMetrics.ascenderY}
              x2={stripTotalWidthFont}
              y2={canvasMetrics.ascenderY}
              stroke={isLight ? '#cbd5e1' : '#334155'}
              strokeDasharray="6 4"
              strokeWidth={1 / scale}
            />
            <line
              x1={0}
              y1={canvasMetrics.capHeightY}
              x2={stripTotalWidthFont}
              y2={canvasMetrics.capHeightY}
              stroke={isLight ? '#e2e8f0' : '#1e293b'}
              strokeDasharray="4 4"
              strokeWidth={1 / scale}
            />
            <line
              x1={0}
              y1={canvasMetrics.xHeightY}
              x2={stripTotalWidthFont}
              y2={canvasMetrics.xHeightY}
              stroke={isLight ? '#e2e8f0' : '#1e293b'}
              strokeDasharray="2 3"
              strokeWidth={1 / scale}
            />
            <line
              x1={0}
              y1={canvasMetrics.baselineY}
              x2={stripTotalWidthFont}
              y2={canvasMetrics.baselineY}
              stroke={isLight ? '#f87171' : '#ef4444'}
              strokeOpacity={0.7}
              strokeWidth={1.25 / scale}
            />
            <line
              x1={0}
              y1={canvasMetrics.descenderY}
              x2={stripTotalWidthFont}
              y2={canvasMetrics.descenderY}
              stroke={isLight ? '#cbd5e1' : '#334155'}
              strokeDasharray="6 4"
              strokeWidth={1 / scale}
            />
          </g>
        )}

        {/* Glyphs */}
        {layouts.map((item) => {
          const isSelected = item.index === selectedIndex;
          const gx = item.xStart;
          const gy = writingMode === 'horizontal' ? topOriginOffset : item.yStart;

          return (
            <g
              key={`${item.index}-${item.unicode}`}
              transform={`translate(${gx}, ${gy})`}
              onClick={() => setSelectedIndex(item.index)}
              className="cursor-pointer"
            >
              {/* Active Glyph Highlight Box */}
              <rect
                x={0}
                y={0}
                width={writingMode === 'horizontal' ? item.advanceWidth : upm}
                height={writingMode === 'horizontal' ? upm : item.vertAdvance}
                fill={
                  isSelected
                    ? isLight
                      ? 'rgba(16, 185, 129, 0.06)'
                      : 'rgba(16, 185, 129, 0.09)'
                    : 'transparent'
                }
                stroke={
                  isSelected
                    ? '#10b981'
                    : showGuides
                      ? isLight
                        ? 'rgba(148, 163, 184, 0.25)'
                        : 'rgba(100, 116, 139, 0.25)'
                      : 'transparent'
                }
                strokeWidth={(isSelected ? 1.5 : 0.75) / scale}
              />

              {/* Glyph Outline or Placeholder (active glyph body is directly draggable for X/Y nudging) */}
              {item.hasVector ? (() => {
                const moveDx =
                  dragPreview?.kind === 'moveBody' && dragPreview.unicode === item.unicode
                    ? dragPreview.dx
                    : 0;
                const moveDy =
                  dragPreview?.kind === 'moveBody' && dragPreview.unicode === item.unicode
                    ? dragPreview.dy
                    : 0;
                const tx = item.lsbShiftX + moveDx;
                const ty = moveDy;
                const canDragBody =
                  isSelected && Boolean(item.glyph && !item.glyph.locked && !isPixelOnlyGlyph(item.glyph));
                return (
                  <path
                    d={item.svgPath}
                    transform={tx !== 0 || ty !== 0 ? `translate(${tx}, ${ty})` : undefined}
                    data-testid={isSelected ? 'metrics-drag-body' : undefined}
                    className={canDragBody ? 'cursor-move' : undefined}
                    onPointerDown={
                      canDragBody
                        ? (e) => {
                            e.stopPropagation();
                            interactionTokenRef.current.setActive(true);
                            dragSessionRef.current = {
                              kind: 'moveBody',
                              unicode: item.unicode,
                              pointerId: e.pointerId,
                              startClientX: e.clientX,
                              startClientY: e.clientY,
                              startValue: 0,
                              latestValue: 0,
                              latestDx: 0,
                              latestDy: 0,
                              hasChanged: false,
                            };
                          }
                        : undefined
                    }
                    fill={
                      isSelected
                        ? isLight
                          ? '#0f172a'
                          : '#f8fafc'
                        : isLight
                          ? '#334155'
                          : '#cbd5e1'
                    }
                    fillRule="nonzero"
                  />
                );
              })() : (
                <g opacity={0.45}>
                  <rect
                    x={Math.round((writingMode === 'horizontal' ? item.advanceWidth : upm) * 0.15)}
                    y={Math.round(upm * 0.15)}
                    width={Math.round((writingMode === 'horizontal' ? item.advanceWidth : upm) * 0.7)}
                    height={Math.round(upm * 0.7)}
                    fill="none"
                    stroke={isLight ? '#94a3b8' : '#475569'}
                    strokeDasharray={`${6 / scale} ${4 / scale}`}
                    strokeWidth={1 / scale}
                  />
                  <text
                    x={(writingMode === 'horizontal' ? item.advanceWidth : upm) / 2}
                    y={upm * 0.56}
                    textAnchor="middle"
                    fontSize={upm * 0.42}
                    fill={isLight ? '#94a3b8' : '#64748b'}
                  >
                    {item.char}
                  </text>
                </g>
              )}

              {/* Interactive Drag Handles for Active Glyph */}
              {isSelected && writingMode === 'horizontal' && (
                <g>
                  {/* LSB Line & Drag Handle (only meaningful for unlocked vector glyphs) */}
                  {item.glyph && !item.glyph.locked && !isPixelOnlyGlyph(item.glyph) && (
                    <g
                      data-testid="metrics-drag-handle-lsb"
                      className="cursor-ew-resize"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        interactionTokenRef.current.setActive(true);
                        dragSessionRef.current = {
                          kind: 'lsb',
                          unicode: item.unicode,
                          pointerId: e.pointerId,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          startValue: item.effectiveLsb,
                          latestValue: item.effectiveLsb,
                          hasChanged: false,
                        };
                      }}
                    >
                      <line
                        x1={item.effectiveLsb}
                        y1={-24}
                        x2={item.effectiveLsb}
                        y2={upm + 24}
                        stroke="#0ea5e9"
                        strokeDasharray={`${4 / scale} ${3 / scale}`}
                        strokeWidth={1.5 / scale}
                      />
                      <rect
                        x={item.effectiveLsb - 14 / scale}
                        y={-28}
                        width={28 / scale}
                        height={18 / scale}
                        rx={3 / scale}
                        fill="#0ea5e9"
                      />
                      <text
                        x={item.effectiveLsb}
                        y={-28 + 12.5 / scale}
                        textAnchor="middle"
                        fontSize={10 / scale}
                        fontWeight="bold"
                        fill="#ffffff"
                      >
                        L
                      </text>
                    </g>
                  )}

                  {/* Advance Width Drag Handle */}
                  {item.glyph && !item.glyph.locked && (
                    <g
                      data-testid="metrics-drag-handle-advance"
                      className="cursor-ew-resize"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        interactionTokenRef.current.setActive(true);
                        dragSessionRef.current = {
                          kind: 'advance',
                          unicode: item.unicode,
                          pointerId: e.pointerId,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          startValue: item.advanceWidth,
                          latestValue: item.advanceWidth,
                          hasChanged: false,
                        };
                      }}
                    >
                      <line
                        x1={item.advanceWidth}
                        y1={-24}
                        x2={item.advanceWidth}
                        y2={upm + 24}
                        stroke="#10b981"
                        strokeWidth={2 / scale}
                      />
                      <rect
                        x={item.advanceWidth - 14 / scale}
                        y={upm + 8}
                        width={28 / scale}
                        height={18 / scale}
                        rx={3 / scale}
                        fill="#10b981"
                      />
                      <text
                        x={item.advanceWidth}
                        y={upm + 8 + 12.5 / scale}
                        textAnchor="middle"
                        fontSize={10 / scale}
                        fontWeight="bold"
                        fill="#ffffff"
                      >
                        W
                      </text>
                    </g>
                  )}

                  {/* Pair Kerning Handle on Left Boundary with Previous Char */}
                  {item.index > 0 && (
                    <g
                      data-testid="metrics-drag-handle-kern"
                      className="cursor-ew-resize"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        interactionTokenRef.current.setActive(true);
                        dragSessionRef.current = {
                          kind: 'kern',
                          unicode: item.unicode,
                          pointerId: e.pointerId,
                          prevChar: layouts[item.index - 1].char,
                          currChar: item.char,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          startValue: item.kernWithPrev,
                          latestValue: item.kernWithPrev,
                          hasChanged: false,
                        };
                      }}
                    >
                      <circle
                        cx={0}
                        cy={upm * 0.5}
                        r={9 / scale}
                        fill="#f59e0b"
                        stroke="#ffffff"
                        strokeWidth={1.5 / scale}
                      />
                      <text
                        x={0}
                        y={upm * 0.5 + 3.5 / scale}
                        textAnchor="middle"
                        fontSize={9 / scale}
                        fontWeight="bold"
                        fill="#ffffff"
                      >
                        K
                      </text>
                    </g>
                  )}
                </g>
              )}

              {/* Vertical Advance Drag Handle */}
              {isSelected && writingMode === 'vertical' && item.glyph && !item.glyph.locked && (
                <g
                  data-testid="metrics-drag-handle-vert"
                  className="cursor-ns-resize"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    interactionTokenRef.current.setActive(true);
                    dragSessionRef.current = {
                      kind: 'vertAdvance',
                      unicode: item.unicode,
                      pointerId: e.pointerId,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      startValue: item.vertAdvance,
                      latestValue: item.vertAdvance,
                      hasChanged: false,
                    };
                  }}
                >
                  <line
                    x1={0}
                    y1={item.vertAdvance}
                    x2={upm}
                    y2={item.vertAdvance}
                    stroke="#10b981"
                    strokeWidth={2 / scale}
                  />
                  <rect
                    x={upm + 6}
                    y={item.vertAdvance - 9 / scale}
                    width={34 / scale}
                    height={18 / scale}
                    rx={3 / scale}
                    fill="#10b981"
                  />
                  <text
                    x={upm + 6 + 17 / scale}
                    y={item.vertAdvance + 3.5 / scale}
                    textAnchor="middle"
                    fontSize={10 / scale}
                    fontWeight="bold"
                    fill="#ffffff"
                  >
                    VH
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  </div>
);
