import React, { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { PathContour, BezierNode, Point, ToolMode, SpiroPointType } from '../../types';
import { contoursToSvgPath } from '../../utils/path';
import { getHoverCanvasPos, subscribeHoverCanvasPos } from './hoverStore';
import { getLiveViewport, INITIAL_LIVE_ZOOM, subscribeLiveZoom } from './viewportStore';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import { getAnchorColorPalette, type AnchorPalette } from '../../utils/userPreferences';
import { isGpuCssTransformActive } from './hooks/gpuSvgTransform';

const NOOP_UNSUB = () => () => {};
const NULL_POS = (): Point | null => null;

/**
 * Quantized 1/zoom, rounded in log space to 2% steps. Applied once on the
 * parent `.bezier-controls` group as `--bezier-node-scale` so handles keep
 * a constant screen size across zoom changes without re-rendering nodes.
 */
const ZOOM_QUANT_STEP = Math.log(1.02);

export function quantizeInverseZoom(zoom: number): number {
  if (!zoom || zoom <= 0 || !Number.isFinite(zoom)) return 1;
  const inv = 1 / zoom;
  return Math.exp(Math.round(Math.log(inv) / ZOOM_QUANT_STEP) * ZOOM_QUANT_STEP);
}

type StartNodeOrHandleDrag = (
  e: React.PointerEvent,
  contour: PathContour,
  node: BezierNode,
  handleType: 'node' | 'handleIn' | 'handleOut'
) => void;

type StartNodeOrHandleDragByContourId = (
  e: React.PointerEvent,
  contourId: string,
  node: BezierNode,
  handleType: 'node' | 'handleIn' | 'handleOut'
) => void;

type HandleToggleNodeType = (contourId: string, nodeId: string) => void;

interface NodeControlsProps {
  node: BezierNode;
  contourId: string;
  isSelected: boolean;
  isContourActive: boolean;
  isEraserNodeMode: boolean;
  isInsideEraser: boolean;
  isNodeInteractive: boolean;
  isHandleInteractive: boolean;
  nodeStyle: 'clean' | 'full' | 'selected_only';
  showHandles: boolean;
  isGlyphLocked: boolean;
  dragRef: React.MutableRefObject<StartNodeOrHandleDragByContourId>;
  toggleRef: React.MutableRefObject<HandleToggleNodeType>;
  palette: AnchorPalette;
  spiroType?: SpiroPointType;
}

/**
 * One node's controls (anchor dot, handle lines/dots, eraser ring).
 * Screen-pixel sizing is handled by `.bezier-node-scale` (`scale(var(--bezier-node-scale))`)
 * around each local `(0, 0)` origin, so zoom changes never bust React.memo or
 * touch per-node SVG attributes.
 */
const NodeControls: React.FC<NodeControlsProps> = React.memo(
  ({
    node,
    contourId,
    isSelected,
    isContourActive,
    isEraserNodeMode,
    isInsideEraser,
    isNodeInteractive,
    isHandleInteractive,
    nodeStyle,
    showHandles,
    isGlyphLocked,
    dragRef,
    toggleRef,
    palette,
    spiroType,
  }) => {
    if (isEraserNodeMode) {
      const eraseDotRadius = isInsideEraser ? 4.5 : 2.5;
      return (
        <g transform={`translate(${node.x}, ${node.y})`}>
          <g className="bezier-node-scale">
            {/* Targeted deletion ring when inside eraser sweep area */}
            {isInsideEraser && (
              <>
                <circle
                  cx={0}
                  cy={0}
                  r={8.5}
                  fill="rgba(244, 63, 94, 0.25)"
                  stroke="#f43f5e"
                  strokeWidth={1.5}
                  strokeDasharray="3 1.8"
                />
                {/* High-contrast deletion indicator */}
                <line
                  x1={-2.8}
                  y1={-2.8}
                  x2={2.8}
                  y2={2.8}
                  stroke="#ffffff"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                />
                <line
                  x1={2.8}
                  y1={-2.8}
                  x2={-2.8}
                  y2={2.8}
                  stroke="#ffffff"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                />
                <line
                  x1={-2.8}
                  y1={-2.8}
                  x2={2.8}
                  y2={2.8}
                  stroke="#e11d48"
                  strokeWidth={1.0}
                  strokeLinecap="round"
                />
                <line
                  x1={2.8}
                  y1={-2.8}
                  x2={-2.8}
                  y2={2.8}
                  stroke="#e11d48"
                  strokeWidth={1.0}
                  strokeLinecap="round"
                />
              </>
            )}
            {/* Anchor point dot */}
            <circle
              cx={0}
              cy={0}
              r={eraseDotRadius}
              fill={isInsideEraser ? '#e11d48' : palette.cleanFill}
              stroke="#ffffff"
              strokeWidth={1.1}
              className="pointer-events-none"
            />
          </g>
        </g>
      );
    }

    if (!isContourActive) {
      // Unselected contour: render crisp, tiny unobtrusive dot with generous invisible hit area
      const dotRadius = nodeStyle === 'full' ? 2.2 : 1.6;
      return (
        <g transform={`translate(${node.x}, ${node.y})`}>
          <g className="bezier-node-scale">
            {/* Invisible expanded hit area for touch/mouse ease */}
            <circle
              cx={0}
              cy={0}
              r={10}
              fill="transparent"
              className={isNodeInteractive ? 'cursor-pointer' : 'pointer-events-none'}
              pointerEvents={isNodeInteractive ? 'all' : 'none'}
              onPointerDown={(e) => {
                if (!isNodeInteractive || (e.pointerType === 'mouse' && e.button !== 0)) return;
                dragRef.current(e, contourId, node, 'node');
              }}
              onDoubleClick={(e) => {
                if (!isNodeInteractive) return;
                e.stopPropagation();
                toggleRef.current(contourId, node.id);
              }}
            />
            {/* Visual small anchor dot with subtle white border */}
            <circle
              cx={0}
              cy={0}
              r={dotRadius}
              fill={palette.unselectedDotFill}
              stroke="#ffffff"
              strokeWidth={0.8}
              className="pointer-events-none opacity-65"
            />
          </g>
        </g>
      );
    }

    // Active / Selected contour nodes
    const isClean = nodeStyle === 'clean';
    const isSmooth = node.type === 'smooth' || node.type === 'symmetric';

    // Compact screen-pixel dimensions (Clean vs Full)
    const anchorRadius = isSelected
      ? isClean
        ? 3.2
        : 3.8
      : isClean
      ? 2.3
      : 3.0;

    const ringRadius = anchorRadius + (isClean ? 2.0 : 2.2);
    const handleDotRadius = isClean ? 2.1 : 2.8;
    const anchorStrokeWidth = isClean ? 1.0 : 1.2;

    return (
      <g>
        {/* Anchor Node: Invisible generous hit box rendered underneath handle hit boxes so short handles remain grabbable */}
        <g transform={`translate(${node.x}, ${node.y})`}>
          <g className="bezier-node-scale">
            <circle
              cx={0}
              cy={0}
              r={14}
              fill="transparent"
              className={isNodeInteractive ? 'cursor-pointer' : 'pointer-events-none'}
              pointerEvents={isNodeInteractive ? 'all' : 'none'}
              onPointerDown={(e) => {
                if (!isNodeInteractive || (e.pointerType === 'mouse' && e.button !== 0)) return;
                dragRef.current(e, contourId, node, 'node');
              }}
              onDoubleClick={(e) => {
                if (!isNodeInteractive) return;
                e.stopPropagation();
                toggleRef.current(contourId, node.id);
              }}
            />
          </g>
        </g>

        {/* Control Handle Lines (handles shown if showHandles, or in node tool, or node is selected) */}
        {showHandles && (
          <>
            {node.handleIn && (
              <g>
                <line
                  x1={node.x}
                  y1={node.y}
                  x2={node.handleIn.x}
                  y2={node.handleIn.y}
                  stroke={isSelected ? palette.handleLineSelected : palette.handleLine}
                  // The width and dash lengths follow the same
                  // --bezier-node-scale variable as the node circles, so
                  // line and circles stay in proportion during wheel/pinch
                  // gestures (the variable is refreshed on live-zoom
                  // commit) and settle at 1 screen px afterwards. Without
                  // vector-effect the width is in canvas units and is
                  // scaled by the viewport zoom exactly like the circles'
                  // counter-scale, so the variable must be applied here.
                  style={{
                    strokeWidth: 'calc(var(--bezier-node-scale, 1) * 1px)',
                    strokeDasharray: isClean
                      ? 'calc(var(--bezier-node-scale, 1) * 3px) calc(var(--bezier-node-scale, 1) * 2px)'
                      : undefined,
                  }}
                  strokeOpacity={isSelected ? 0.9 : 0.6}
                />
                <g transform={`translate(${node.handleIn.x}, ${node.handleIn.y})`}>
                  <g className="bezier-node-scale">
                    {/* HandleIn Touch target */}
                    <circle
                      cx={0}
                      cy={0}
                      r={12}
                      fill="transparent"
                      className={isHandleInteractive ? (isGlyphLocked ? 'cursor-default' : 'cursor-move') : 'pointer-events-none'}
                      pointerEvents={isHandleInteractive ? 'all' : 'none'}
                      onPointerDown={(e) => {
                        if (!isHandleInteractive || (e.pointerType === 'mouse' && e.button !== 0)) return;
                        dragRef.current(e, contourId, node, 'handleIn');
                      }}
                    />
                    {/* HandleIn Circle dot */}
                    <circle
                      cx={0}
                      cy={0}
                      r={handleDotRadius}
                      fill={palette.handleFill}
                      stroke="#ffffff"
                      strokeWidth={1.0}
                      className="pointer-events-none"
                    />
                  </g>
                </g>
              </g>
            )}
            {node.handleOut && (
              <g>
                <line
                  x1={node.x}
                  y1={node.y}
                  x2={node.handleOut.x}
                  y2={node.handleOut.y}
                  stroke={isSelected ? palette.handleLineSelected : palette.handleLine}
                  // Same --bezier-node-scale sizing as the handleIn line
                  // above: width and dashes track the node circles.
                  style={{
                    strokeWidth: 'calc(var(--bezier-node-scale, 1) * 1px)',
                    strokeDasharray: isClean
                      ? 'calc(var(--bezier-node-scale, 1) * 3px) calc(var(--bezier-node-scale, 1) * 2px)'
                      : undefined,
                  }}
                  strokeOpacity={isSelected ? 0.9 : 0.6}
                />
                <g transform={`translate(${node.handleOut.x}, ${node.handleOut.y})`}>
                  <g className="bezier-node-scale">
                    {/* HandleOut Touch target */}
                    <circle
                      cx={0}
                      cy={0}
                      r={12}
                      fill="transparent"
                      className={isHandleInteractive ? (isGlyphLocked ? 'cursor-default' : 'cursor-move') : 'pointer-events-none'}
                      pointerEvents={isHandleInteractive ? 'all' : 'none'}
                      onPointerDown={(e) => {
                        if (!isHandleInteractive || (e.pointerType === 'mouse' && e.button !== 0)) return;
                        dragRef.current(e, contourId, node, 'handleOut');
                      }}
                    />
                    {/* HandleOut Circle dot */}
                    <circle
                      cx={0}
                      cy={0}
                      r={handleDotRadius}
                      fill={palette.handleFill}
                      stroke="#ffffff"
                      strokeWidth={1.0}
                      className="pointer-events-none"
                    />
                  </g>
                </g>
              </g>
            )}
          </>
        )}

        {/* Anchor Node Point Visual: Sleek dot with clear selection ring & geometric differentiation */}
        <g transform={`translate(${node.x}, ${node.y})`} className="pointer-events-none">
          <g className="bezier-node-scale">
            {/* Outer high-contrast highlight ring for selected node (retains shape) */}
            {isSelected &&
              (isSmooth ? (
                <circle
                  cx={0}
                  cy={0}
                  r={ringRadius}
                  fill="none"
                  stroke={palette.selectedRing}
                  strokeWidth={isClean ? 1.3 : 1.4}
                  strokeDasharray="2.5 1.8"
                />
              ) : (
                <rect
                  x={-ringRadius}
                  y={-ringRadius}
                  width={ringRadius * 2}
                  height={ringRadius * 2}
                  rx={1.2}
                  fill="none"
                  stroke={palette.selectedRing}
                  strokeWidth={isClean ? 1.3 : 1.4}
                  strokeDasharray="2.5 1.8"
                />
              ))}
            {/* Anchor Dot (Smooth = Circle, Corner = Square, Spiro = Constraint Marker) */}
            {spiroType ? (
              <>
                {spiroType === 'corner' ? (
                  <rect
                    x={-anchorRadius}
                    y={-anchorRadius}
                    width={anchorRadius * 2}
                    height={anchorRadius * 2}
                    fill={isSelected ? palette.selectedFill : '#f59e0b'}
                    stroke={palette.stroke}
                    strokeWidth={anchorStrokeWidth}
                  />
                ) : spiroType === 'g2' ? (
                  <polygon
                    points={`0,${-(anchorRadius + 1)} ${anchorRadius + 1},0 0,${anchorRadius + 1} ${-(anchorRadius + 1)},0`}
                    fill={isSelected ? palette.selectedFill : '#8b5cf6'}
                    stroke={palette.stroke}
                    strokeWidth={anchorStrokeWidth}
                  />
                ) : spiroType === 'left' ? (
                  <polygon
                    points={`${-(anchorRadius + 1.2)},0 ${anchorRadius + 0.8},${-(anchorRadius + 0.6)} ${anchorRadius + 0.8},${anchorRadius + 0.6}`}
                    fill={isSelected ? palette.selectedFill : '#10b981'}
                    stroke={palette.stroke}
                    strokeWidth={anchorStrokeWidth}
                  />
                ) : spiroType === 'right' ? (
                  <polygon
                    points={`${anchorRadius + 1.2},0 ${-(anchorRadius + 0.8)},${-(anchorRadius + 0.6)} ${-(anchorRadius + 0.8)},${anchorRadius + 0.6}`}
                    fill={isSelected ? palette.selectedFill : '#ec4899'}
                    stroke={palette.stroke}
                    strokeWidth={anchorStrokeWidth}
                  />
                ) : (
                  <>
                    <circle
                      cx={0}
                      cy={0}
                      r={anchorRadius + 1.4}
                      fill="none"
                      stroke="#06b6d4"
                      strokeWidth={0.9}
                    />
                    <circle
                      cx={0}
                      cy={0}
                      r={anchorRadius}
                      fill={isSelected ? palette.selectedFill : '#06b6d4'}
                      stroke={palette.stroke}
                      strokeWidth={anchorStrokeWidth}
                    />
                  </>
                )}
              </>
            ) : isSmooth ? (
              <circle
                cx={0}
                cy={0}
                r={anchorRadius}
                fill={isSelected ? palette.selectedFill : isClean ? palette.cleanFill : palette.smoothFill}
                stroke={palette.stroke}
                strokeWidth={anchorStrokeWidth}
              />
            ) : (
              <rect
                x={-anchorRadius}
                y={-anchorRadius}
                width={anchorRadius * 2}
                height={anchorRadius * 2}
                rx={0.6}
                fill={isSelected ? palette.selectedFill : palette.cornerFill}
                stroke={palette.stroke}
                strokeWidth={anchorStrokeWidth}
              />
            )}
          </g>
        </g>
      </g>
    );
  }
);

export interface BezierNodeControlsLayerProps {
  showNodes?: boolean;
  contours: PathContour[];
  contourSvgMap: Map<string, string>;
  toolMode: ToolMode;
  eraserMode: 'stroke' | 'cut' | 'all' | 'node' | 'point';
  eraserSize: number;
  selectedContourId: string | null;
  selectedContourIds?: string[];
  selectedNodeId: string | null;
  selectedNodeIds?: string[];
  nodeStyle: 'clean' | 'full' | 'selected_only';
  isLight: boolean;
  startNodeOrHandleDrag: StartNodeOrHandleDrag;
  handleToggleNodeType: HandleToggleNodeType;
  isGlyphLocked?: boolean;
}

const BezierNodeControlsInner: React.FC<
  BezierNodeControlsLayerProps & { isEraserNodeActive: boolean }
> = ({
  contours,
  contourSvgMap,
  toolMode,
  eraserMode,
  eraserSize,
  selectedContourId,
  selectedContourIds,
  selectedNodeId,
  selectedNodeIds,
  nodeStyle,
  isLight,
  startNodeOrHandleDrag,
  handleToggleNodeType,
  isGlyphLocked = false,
  isEraserNodeActive,
}) => {
  const hoverCanvasPos = useSyncExternalStore(
    isEraserNodeActive ? subscribeHoverCanvasPos : NOOP_UNSUB,
    isEraserNodeActive ? getHoverCanvasPos : NULL_POS
  );

  const { preferences } = useUserPreferences();
  // Anchor palette from the preferences color theme. Memoized so the
  // memoized NodeControls children keep their props stable; the default
  // theme reproduces the previous fixed colors exactly.
  const anchorPalette = useMemo(
    () => getAnchorColorPalette(preferences.anchorColorTheme, nodeStyle === 'clean', isLight),
    [preferences.anchorColorTheme, nodeStyle, isLight]
  );

  // M6 + O(1) zoom scaling: update `--bezier-node-scale` directly on the
  // parent `<g>` when live zoom commits, keeping anchors constant screen size
  // with zero React re-renders and zero per-node SVG DOM mutations.
  // The preference anchorScale multiplies the zoom compensation so the
  // user-chosen anchor size applies at every zoom level.
  const currentZoom = getLiveViewport()?.zoom ?? INITIAL_LIVE_ZOOM;
  const currentInvZoom = quantizeInverseZoom(
    currentZoom && currentZoom > 0 && Number.isFinite(currentZoom) ? currentZoom : 1
  );
  const currentNodeScale = currentInvZoom * preferences.anchorScale;
  const controlsGroupRef = useRef<SVGGElement | null>(null);
  // Last value written to the DOM by syncNodeScale. This ref is only
  // updated inside syncNodeScale, never during render: a render discarded
  // by React concurrency must not leave a value here that would make a
  // later sync skip a DOM update. The inline style from the last
  // committed render can also change the variable, so syncNodeScale
  // reconciles this ref with the value actually on the element before
  // deciding whether a write is needed.
  const lastAppliedNodeScaleRef = useRef<number | null>(null);

  useEffect(() => {
    const syncNodeScale = () => {
      if (isGpuCssTransformActive()) return;
      const el = controlsGroupRef.current;
      if (!el) return;
      const z = getLiveViewport()?.zoom ?? INITIAL_LIVE_ZOOM;
      const nextInv = quantizeInverseZoom(z && z > 0 && Number.isFinite(z) ? z : 1);
      const nextNodeScale = nextInv * preferences.anchorScale;
      const domRaw = el.style.getPropertyValue('--bezier-node-scale');
      const domValue = domRaw === '' ? NaN : Number(domRaw);
      if (Number.isFinite(domValue)) lastAppliedNodeScaleRef.current = domValue;
      if (nextNodeScale !== lastAppliedNodeScaleRef.current) {
        lastAppliedNodeScaleRef.current = nextNodeScale;
        el.style.setProperty('--bezier-node-scale', String(nextNodeScale));
      }
    };
    syncNodeScale();
    return subscribeLiveZoom(syncNodeScale);
  }, [preferences.anchorScale]);

  const selectedContourIdSet = useMemo(
    () => (selectedContourIds && selectedContourIds.length > 0 ? new Set(selectedContourIds) : null),
    [selectedContourIds]
  );
  const selectedNodeIdSet = useMemo(
    () => (selectedNodeIds && selectedNodeIds.length > 0 ? new Set(selectedNodeIds) : null),
    [selectedNodeIds]
  );

  // Callbacks are passed to memoized node children through refs so their
  // identity never breaks the memo; handlers read the latest callback.
  const dragRef = useRef(startNodeOrHandleDrag);
  dragRef.current = startNodeOrHandleDrag;
  const contoursByIdRef = useRef<Map<string, PathContour>>(new Map());
  contoursByIdRef.current = new Map(contours.map((c) => [c.id, c]));
  const dragByContourIdRef = useRef<StartNodeOrHandleDragByContourId>(
    (e, contourId, node, handleType) => {
      const liveContour = contoursByIdRef.current.get(contourId);
      if (liveContour) {
        dragRef.current(e, liveContour, node, handleType);
      }
    }
  );
  const toggleRef = useRef(handleToggleNodeType);
  toggleRef.current = handleToggleNodeType;

  return (
    <g
      ref={controlsGroupRef}
      className="bezier-controls select-none"
      style={{ '--bezier-node-scale': String(currentNodeScale) } as React.CSSProperties}
    >
        {/* When in Anchor Point Eraser Mode, render high-contrast path trajectory guide lines connecting all nodes */}
        {toolMode === 'eraser' && eraserMode === 'node' && (
          <g className="eraser-path-trajectory-guides pointer-events-none">
            {contours.map((contour) => {
              const pathD = contourSvgMap.get(contour.id) || contoursToSvgPath([contour]);
              return (
                <path
                  key={`eraser-guide-contour-${contour.id}`}
                  d={pathD}
                  fill="none"
                  stroke="#0ea5e9"
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                  vectorEffect="non-scaling-stroke"
                  className="opacity-80"
                />
              );
            })}
          </g>
        )}

        {contours.map((contour) => {
          const isContourActive = selectedContourIdSet
            ? selectedContourIdSet.has(contour.id)
            : contour.id === selectedContourId;
          const isEraserNodeMode = toolMode === 'eraser' && eraserMode === 'node';

          // When in selected_only style, skip unselected contours entirely (unless in eraser node mode where all nodes must be visible for deletion)
          if (nodeStyle === 'selected_only' && !isContourActive && !isEraserNodeMode) {
            return null;
          }

          // Node points and handles are always shown: the former
          // showPoints / showHandles settings had no UI and were fixed
          // to true, so they were removed from GridSettings.
          const isNodeInteractive = toolMode === 'select' || toolMode === 'node';
          const isHandleInteractive = toolMode === 'select' || toolMode === 'node' || toolMode === 'pen';

          return (
            <g key={contour.id}>
              {contour.nodes.map((node, nodeIdx) => {
                const isSelected = selectedNodeIdSet ? selectedNodeIdSet.has(node.id) : selectedNodeId === node.id;

                // In Anchor Eraser Mode: Check if node falls inside the eraser sweep circle
                const isInsideEraser =
                  isEraserNodeMode &&
                  hoverCanvasPos &&
                  Math.hypot(node.x - hoverCanvasPos.x, node.y - hoverCanvasPos.y) <= Math.max(2, eraserSize / 2);

                const spiroType =
                  contour.spiroMeta?.enabled &&
                  contour.spiroMeta.points.length === contour.nodes.length
                    ? contour.spiroMeta.points[nodeIdx]?.type
                    : undefined;

                return (
                  <NodeControls
                    key={node.id}
                    node={node}
                    contourId={contour.id}
                    isSelected={isSelected}
                    isContourActive={isContourActive}
                    isEraserNodeMode={isEraserNodeMode}
                    isInsideEraser={Boolean(isInsideEraser)}
                    isNodeInteractive={isNodeInteractive}
                    isHandleInteractive={isHandleInteractive}
                    nodeStyle={nodeStyle}
                    showHandles
                    isGlyphLocked={isGlyphLocked}
                    dragRef={dragByContourIdRef}
                    toggleRef={toggleRef}
                    palette={anchorPalette}
                    spiroType={spiroType}
                  />
                );
              })}
            </g>
          );
        })}
      </g>
    );
};

export const BezierNodeControlsLayer: React.FC<BezierNodeControlsLayerProps> = React.memo((props) => {
  const isEraserNodeActive = props.toolMode === 'eraser' && props.eraserMode === 'node';
  if (!props.showNodes && !isEraserNodeActive) {
    return null;
  }
  return <BezierNodeControlsInner {...props} isEraserNodeActive={isEraserNodeActive} />;
});
