import React, { useMemo } from 'react';
import { PathContour, Point } from '../../../types';
import { ThemeMode, isLightTheme } from '../../../utils/theme';
import { MainGlyphContoursLayer } from '../MainGlyphContoursLayer';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
import { getAnchorColorPalette } from '../../../utils/userPreferences';
import { getPenCloseThreshold, PEN_CLOSE_MIN_NODES } from '../penMouseStore';
import { useLiveViewportZoom } from '../viewportStore';

export interface TouchLoupeState {
  visible: boolean;
  screenX: number;
  screenY: number;
  canvasPos: Point | null;
}

export interface CanvasTouchLoupeProps {
  enabled?: boolean;
  touchLoupeState: TouchLoupeState;
  contours: PathContour[];
  theme: ThemeMode;
  isOutlineMode: boolean;
  selectedContourIds?: string[];
  selectedNodeId?: string | null;
  selectedNodeIds?: string[];
  nodeStyle?: 'clean' | 'full' | 'selected_only';
  activePenContour?: PathContour | null;
  penSvgPath?: string;
  upm?: number;
  gridSize?: number;
  containerRef?: React.RefObject<HTMLDivElement | null>;
}

export const CanvasTouchLoupe: React.FC<CanvasTouchLoupeProps> = React.memo(
  ({ enabled = true, touchLoupeState, ...rest }) => {
    // Bail out before subscribing to live viewport zoom or user preferences so
    // zooming/panning never triggers idle re-renders while the loupe is hidden.
    if (!enabled || !touchLoupeState.visible || !touchLoupeState.canvasPos) {
      return null;
    }
    return <CanvasTouchLoupeContent touchLoupeState={touchLoupeState} {...rest} />;
  }
);

const CanvasTouchLoupeContent: React.FC<Omit<CanvasTouchLoupeProps, 'enabled'>> = ({
  touchLoupeState,
  contours,
  theme,
  isOutlineMode,
  selectedContourIds = [],
  selectedNodeId = null,
  selectedNodeIds = [],
  nodeStyle = 'clean',
  activePenContour = null,
  penSvgPath = '',
  upm = 1000,
  gridSize = 10,
  containerRef,
}) => {
    const { preferences } = useUserPreferences();
    const liveZoom = useLiveViewportZoom();
    const canvasPos = touchLoupeState.canvasPos!;

    const loupeSize = Math.max(80, Math.min(200, Math.round(preferences.touchLoupeSize ?? 120)));
    const halfLoupe = loupeSize / 2;

    const isLight = isLightTheme(theme);
    const isClean = nodeStyle === 'clean';
    const anchorPalette = useMemo(
      () => getAnchorColorPalette(preferences.anchorColorTheme, isClean, isLight),
      [preferences.anchorColorTheme, isClean, isLight]
    );
    const selectedNodeIdSet = useMemo(
      () => (selectedNodeIds.length > 0 ? new Set(selectedNodeIds) : null),
      [selectedNodeIds]
    );
    const vvWidth = typeof window !== 'undefined' ? (window.visualViewport?.width ?? window.innerWidth) : 375;
    const vvHeight = typeof window !== 'undefined' ? (window.visualViewport?.height ?? window.innerHeight) : 667;
    const vvOffsetLeft = typeof window !== 'undefined' ? (window.visualViewport?.offsetLeft ?? 0) : 0;
    const vvOffsetTop = typeof window !== 'undefined' ? (window.visualViewport?.offsetTop ?? 0) : 0;
    const containerRect = containerRef?.current?.getBoundingClientRect();

    const minLeft = Math.max(vvOffsetLeft + 12, containerRect ? containerRect.left + 8 : vvOffsetLeft + 12);
    const maxLeft = Math.max(
      minLeft,
      Math.min(vvOffsetLeft + vvWidth, containerRect ? containerRect.right : vvOffsetLeft + vvWidth) - (loupeSize + 8)
    );
    const minTop = Math.max(vvOffsetTop + 48, containerRect ? containerRect.top + 8 : vvOffsetTop + 48);
    const maxTop = Math.max(
      minTop,
      Math.min(vvOffsetTop + vvHeight, containerRect ? containerRect.bottom : vvOffsetTop + vvHeight) - (loupeSize + 8)
    );

    const leftPos = Math.max(
      minLeft,
      Math.min(maxLeft, touchLoupeState.screenX - halfLoupe)
    );
    const topPos = Math.max(
      minTop,
      Math.min(maxTop, touchLoupeState.screenY - (loupeSize + 25))
    );

    const cx = canvasPos.x;
    const cy = canvasPos.y;
    const safeUpm = upm && upm > 0 ? upm : 1000;
    const halfView = Math.max(15, Math.round(30 * (safeUpm / 1000)));
    const viewSpan = halfView * 2;
    const safeGridSize = gridSize && gridSize > 0 ? gridSize : 10;
    const loupeGridStep =
      safeGridSize <= viewSpan / 2 ? Math.max(5, safeGridSize) : Math.max(5, Math.round(viewSpan / 6));
    const minX = cx - halfView;
    const minY = cy - halfView;
    const maxX = cx + halfView;
    const maxY = cy + halfView;
    const gridStartX = Math.floor(minX / loupeGridStep) * loupeGridStep;
    const gridStartY = Math.floor(minY / loupeGridStep) * loupeGridStep;
    const gridLinesX: number[] = [];
    const gridLinesY: number[] = [];
    for (let x = gridStartX; x <= maxX; x += loupeGridStep) gridLinesX.push(x);
    for (let y = gridStartY; y <= maxY; y += loupeGridStep) gridLinesY.push(y);

    const visibleNodeContours = useMemo(
      () =>
        selectedContourIds.length > 0
          ? contours.filter((c) => selectedContourIds.includes(c.id))
          : contours,
      [contours, selectedContourIds]
    );

    const penLastNode =
      activePenContour && activePenContour.nodes.length > 0
        ? activePenContour.nodes[activePenContour.nodes.length - 1]
        : null;
    const penFirstNode =
      activePenContour && activePenContour.nodes.length > 0
        ? activePenContour.nodes[0]
        : null;
    const penCloseThreshold = getPenCloseThreshold(liveZoom, 'touch');
    const isPenNearStart = Boolean(
      penFirstNode &&
        activePenContour &&
        activePenContour.nodes.length >= PEN_CLOSE_MIN_NODES &&
        Math.hypot(cx - penFirstNode.x, cy - penFirstNode.y) <= penCloseThreshold
    );
    const penTargetPoint =
      isPenNearStart && penFirstNode
        ? { x: penFirstNode.x, y: penFirstNode.y }
        : { x: cx, y: cy };
    const hasMirroredLastOut = Boolean(
      isPenNearStart &&
        penLastNode &&
        !penLastNode.handleOut &&
        penLastNode.handleIn &&
        (penLastNode.type === 'smooth' || penLastNode.type === 'symmetric')
    );
    const hasMirroredFirstIn = Boolean(
      isPenNearStart &&
        penFirstNode &&
        !penFirstNode.handleIn &&
        penFirstNode.handleOut &&
        (penFirstNode.type === 'smooth' || penFirstNode.type === 'symmetric')
    );
    const previewLastOut = penLastNode?.handleOut
      ? penLastNode.handleOut
      : hasMirroredLastOut && penLastNode?.handleIn
      ? {
          x: Number((penLastNode.x - (penLastNode.handleIn.x - penLastNode.x)).toFixed(2)),
          y: Number((penLastNode.y - (penLastNode.handleIn.y - penLastNode.y)).toFixed(2)),
        }
      : null;
    const previewFirstIn = penFirstNode?.handleIn
      ? penFirstNode.handleIn
      : hasMirroredFirstIn && penFirstNode?.handleOut
      ? {
          x: Number((penFirstNode.x - (penFirstNode.handleOut.x - penFirstNode.x)).toFixed(2)),
          y: Number((penFirstNode.y - (penFirstNode.handleOut.y - penFirstNode.y)).toFixed(2)),
        }
      : null;
    const hasBezierRubberband = Boolean(
      penLastNode && (previewLastOut || (isPenNearStart && previewFirstIn))
    );
    const rubberCp1 = previewLastOut ?? (penLastNode ? { x: penLastNode.x, y: penLastNode.y } : { x: 0, y: 0 });
    const rubberCp2 =
      isPenNearStart && previewFirstIn ? previewFirstIn : penTargetPoint;

    return (
      <div
        style={{
          position: 'fixed',
          left: leftPos,
          top: topPos,
          width: loupeSize,
          height: loupeSize,
          pointerEvents: 'none',
        }}
        className={`z-50 rounded-full border-2 border-emerald-500 overflow-hidden flex flex-col items-center justify-center select-none ${
          isLight ? 'bg-white' : 'bg-stone-900'
        }`}
      >
        <svg
          width={loupeSize}
          height={loupeSize}
          viewBox={`${minX} ${minY} ${viewSpan} ${viewSpan}`}
          className={`w-full h-full ${isLight ? 'bg-[var(--fcs-surface-subtle)]' : 'bg-stone-950'}`}
        >
          {/* Subtle reference grid scaled to UPM / gridSize */}
          {gridLinesX.map((gx) => (
            <line
              key={`lgx-${gx}`}
              x1={gx}
              y1={minY}
              x2={gx}
              y2={maxY}
              stroke={isLight ? 'rgba(16,185,129,0.14)' : 'rgba(52,211,153,0.14)'}
              strokeWidth="0.4"
            />
          ))}
          {gridLinesY.map((gy) => (
            <line
              key={`lgy-${gy}`}
              x1={minX}
              y1={gy}
              x2={maxX}
              y2={gy}
              stroke={isLight ? 'rgba(16,185,129,0.14)' : 'rgba(52,211,153,0.14)'}
              strokeWidth="0.4"
            />
          ))}

          <MainGlyphContoursLayer
            contours={contours}
            isLight={isLight}
            theme={theme}
            outlineOnly={isOutlineMode}
          />

          {/* Active Bezier Nodes & Handles */}
          {visibleNodeContours.map((contour) =>
            contour.nodes.map((node) => {
              if (Math.abs(node.x - cx) > halfView * 1.5 || Math.abs(node.y - cy) > halfView * 1.5) return null;
              const isSelected = selectedNodeIdSet
                ? selectedNodeIdSet.has(node.id)
                : node.id === selectedNodeId;
              const isSmooth = node.type === 'smooth' || node.type === 'symmetric';
              const nodeR = isSelected ? 1.8 : 1.3;
              const handleLineColor = isSelected ? anchorPalette.handleLineSelected : anchorPalette.handleLine;
              return (
                <g key={`ln-${node.id}`}>
                  {node.handleIn && (
                    <>
                      <line
                        x1={node.x}
                        y1={node.y}
                        x2={node.handleIn.x}
                        y2={node.handleIn.y}
                        stroke={handleLineColor}
                        strokeWidth="0.5"
                      />
                      <circle
                        cx={node.handleIn.x}
                        cy={node.handleIn.y}
                        r="1.1"
                        fill={anchorPalette.handleFill}
                        stroke="#ffffff"
                        strokeWidth="0.45"
                      />
                    </>
                  )}
                  {node.handleOut && (
                    <>
                      <line
                        x1={node.x}
                        y1={node.y}
                        x2={node.handleOut.x}
                        y2={node.handleOut.y}
                        stroke={handleLineColor}
                        strokeWidth="0.5"
                      />
                      <circle
                        cx={node.handleOut.x}
                        cy={node.handleOut.y}
                        r="1.1"
                        fill={anchorPalette.handleFill}
                        stroke="#ffffff"
                        strokeWidth="0.45"
                      />
                    </>
                  )}
                  {isSmooth ? (
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={nodeR}
                      fill={
                        isSelected
                          ? anchorPalette.selectedFill
                          : isClean
                          ? anchorPalette.cleanFill
                          : anchorPalette.smoothFill
                      }
                      stroke={anchorPalette.stroke}
                      strokeWidth="0.6"
                    />
                  ) : (
                    <rect
                      x={node.x - nodeR}
                      y={node.y - nodeR}
                      width={nodeR * 2}
                      height={nodeR * 2}
                      rx={0.4}
                      fill={isSelected ? anchorPalette.selectedFill : anchorPalette.cornerFill}
                      stroke={anchorPalette.stroke}
                      strokeWidth="0.6"
                    />
                  )}
                </g>
              );
            })
          )}

          {/* In-Progress Pen Contour inside Loupe */}
          {activePenContour && (
            <g>
              {penSvgPath && activePenContour.nodes.length > 1 && (
                <path
                  d={penSvgPath}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {penLastNode && Math.hypot(penTargetPoint.x - penLastNode.x, penTargetPoint.y - penLastNode.y) > 0.5 && (
                hasBezierRubberband ? (
                  <path
                    d={`M ${penLastNode.x} ${penLastNode.y} C ${rubberCp1.x} ${rubberCp1.y}, ${rubberCp2.x} ${rubberCp2.y}, ${penTargetPoint.x} ${penTargetPoint.y}`}
                    fill="none"
                    stroke="#0ea5e9"
                    strokeWidth="0.9"
                    strokeDasharray="2 1.5"
                  />
                ) : (
                  <line
                    x1={penLastNode.x}
                    y1={penLastNode.y}
                    x2={penTargetPoint.x}
                    y2={penTargetPoint.y}
                    stroke="#0ea5e9"
                    strokeWidth="0.9"
                    strokeDasharray="2 1.5"
                  />
                )
              )}
              {activePenContour.nodes.map((node, idx) => {
                const isFirst = idx === 0;
                const isLast = idx === activePenContour.nodes.length - 1;
                return (
                  <g key={`lpen-${node.id}`}>
                    {node.handleIn && (
                      <>
                        <line
                          x1={node.x}
                          y1={node.y}
                          x2={node.handleIn.x}
                          y2={node.handleIn.y}
                          stroke="#0284c7"
                          strokeWidth="0.6"
                        />
                        <circle
                          cx={node.handleIn.x}
                          cy={node.handleIn.y}
                          r="1.2"
                          fill="#ffffff"
                          stroke="#0284c7"
                          strokeWidth="0.6"
                        />
                      </>
                    )}
                    {node.handleOut && (
                      <>
                        <line
                          x1={node.x}
                          y1={node.y}
                          x2={node.handleOut.x}
                          y2={node.handleOut.y}
                          stroke="#f59e0b"
                          strokeWidth="0.6"
                        />
                        <circle
                          cx={node.handleOut.x}
                          cy={node.handleOut.y}
                          r="1.2"
                          fill="#ffffff"
                          stroke="#f59e0b"
                          strokeWidth="0.6"
                        />
                      </>
                    )}
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={isFirst ? 2.4 : 1.8}
                      fill={isFirst ? '#10b981' : isLast ? '#f59e0b' : '#0284c7'}
                      stroke="#ffffff"
                      strokeWidth="0.6"
                    />
                  </g>
                );
              })}
              {isPenNearStart && penFirstNode && (
                <circle
                  cx={penFirstNode.x}
                  cy={penFirstNode.y}
                  r="4.2"
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="0.8"
                />
              )}
            </g>
          )}

          {/* Precision Crosshairs */}
          <line
            x1={cx - halfView * 0.83}
            y1={cy}
            x2={cx + halfView * 0.83}
            y2={cy}
            stroke="#10b981"
            strokeWidth="0.75"
            strokeDasharray="2 1"
          />
          <line
            x1={cx}
            y1={cy - halfView * 0.83}
            x2={cx}
            y2={cy + halfView * 0.83}
            stroke="#10b981"
            strokeWidth="0.75"
            strokeDasharray="2 1"
          />
          {/* Target Reticle */}
          <circle
            cx={cx}
            cy={cy}
            r="2.2"
            fill="#10b981"
            stroke="#ffffff"
            strokeWidth="0.6"
          />
        </svg>
        <div
          className={`absolute bottom-1 text-[9.5px] font-mono font-bold px-2 py-0.5 rounded-full border tabular-nums ${
            isLight
              ? 'bg-white/90 text-emerald-700 border-emerald-400/50'
              : 'bg-black/85 text-emerald-400 border-emerald-500/30'
          }`}
        >
          X:{Math.round(cx)} Y:{Math.round(cy)}
        </div>
      </div>
    );
  };
