import React, { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { PathContour, Point, ToolMode } from '../../types';
import { contoursToSvgPath } from '../../utils/path';
import { getContourPrecompute } from '../../utils/path/bounds';
import { getHoverCanvasPos, subscribeHoverCanvasPos } from './hoverStore';
import { getLiveViewport, INITIAL_LIVE_ZOOM, subscribeLiveZoom } from './viewportStore';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import { getAnchorColorPalette } from '../../utils/userPreferences';
import { isGpuCssTransformActive } from './hooks/gpuSvgTransform';
import { HIGH_DENSITY_NODE_THRESHOLD, countVisibleBezierNodes } from './BezierNodeCanvasOverlay';
import {
  ContourNodesGroup,
  type HandleToggleNodeType,
  type StartNodeOrHandleDrag,
  type StartNodeOrHandleDragByContourId,
} from './BezierNodeControlItem';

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
  forceCanvasMode?: boolean;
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
  forceCanvasMode,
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
  const contoursById = useMemo(
    () => new Map(contours.map((c) => [c.id, c])),
    [contours]
  );
  const contoursByIdRef = useRef<Map<string, PathContour>>(contoursById);
  contoursByIdRef.current = contoursById;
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

  const isEraserNodeMode = toolMode === 'eraser' && eraserMode === 'node';
  const eraserRadius = Math.max(2, eraserSize / 2);
  const isNodeInteractive = toolMode === 'select' || toolMode === 'node';
  const isHandleInteractive = toolMode === 'select' || toolMode === 'node' || toolMode === 'pen';
  const groupStyle = useMemo(
    () => ({ '--bezier-node-scale': String(currentNodeScale) }) as React.CSSProperties,
    [currentNodeScale]
  );

  const isHighDensityMode = useMemo(() => {
    if (forceCanvasMode !== undefined) return forceCanvasMode;
    return (
      countVisibleBezierNodes(contours, {
        showNodes: true,
        toolMode,
        eraserMode,
        nodeStyle,
        selectedContourId,
        selectedContourIds,
      }) > HIGH_DENSITY_NODE_THRESHOLD
    );
  }, [forceCanvasMode, contours, toolMode, eraserMode, nodeStyle, selectedContourId, selectedContourIds]);

  return (
    <g
      ref={controlsGroupRef}
      className="bezier-controls select-none"
      data-render-mode={isHighDensityMode ? 'canvas' : 'svg'}
      style={groupStyle}
    >
        {/* When in Anchor Point Eraser Mode, render high-contrast path trajectory guide lines connecting all nodes */}
        {isEraserNodeMode && (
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

        {!isHighDensityMode && contours.map((contour) => {
          const isContourActive = selectedContourIdSet
            ? selectedContourIdSet.has(contour.id)
            : contour.id === selectedContourId;

          // When in selected_only style, skip unselected contours entirely (unless in eraser node mode where all nodes must be visible for deletion)
          if (nodeStyle === 'selected_only' && !isContourActive && !isEraserNodeMode) {
            return null;
          }

          let contourEraserHoverPos: Point | null = null;
          if (isEraserNodeMode && hoverCanvasPos) {
            const bbox = getContourPrecompute(contour).bbox;
            if (
              hoverCanvasPos.x >= bbox.minX - eraserRadius &&
              hoverCanvasPos.x <= bbox.maxX + eraserRadius &&
              hoverCanvasPos.y >= bbox.minY - eraserRadius &&
              hoverCanvasPos.y <= bbox.maxY + eraserRadius
            ) {
              contourEraserHoverPos = hoverCanvasPos;
            }
          }

          const contourSelectedNodeIdSet =
            selectedNodeIdSet && contour.nodes.some((n) => selectedNodeIdSet.has(n.id))
              ? selectedNodeIdSet
              : null;
          const contourSelectedNodeId =
            !selectedNodeIdSet && selectedNodeId && contour.nodes.some((n) => n.id === selectedNodeId)
              ? selectedNodeId
              : null;

          return (
            <ContourNodesGroup
              key={contour.id}
              contour={contour}
              isContourActive={isContourActive}
              isEraserNodeMode={isEraserNodeMode}
              eraserHoverPos={contourEraserHoverPos}
              eraserRadius={eraserRadius}
              isNodeInteractive={isNodeInteractive}
              isHandleInteractive={isHandleInteractive}
              nodeStyle={nodeStyle}
              isGlyphLocked={isGlyphLocked}
              contourSelectedNodeId={contourSelectedNodeId}
              contourSelectedNodeIdSet={contourSelectedNodeIdSet}
              dragRef={dragByContourIdRef}
              toggleRef={toggleRef}
              palette={anchorPalette}
            />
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
