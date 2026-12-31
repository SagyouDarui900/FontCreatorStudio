import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  GridSettings,
  PathContour,
  Point,
  ToolMode,
} from '../../types';
import {
  getContourSvgPath,
  getContoursBoundingBox,
  isPointNearContour,
} from '../../utils/path';
import {
  getLiveViewport,
  useLiveZoomCssVars,
} from './viewportStore';
import {
  HIGH_DENSITY_NODE_THRESHOLD,
  countVisibleBezierNodes,
} from './BezierNodeCanvasOverlay';

interface UseCanvasStageEventsParams {
  contours: PathContour[];
  contoursRef?: React.MutableRefObject<PathContour[]>;
  toolMode: ToolMode;
  selectedContourId: string | null;
  selectedContourIds: string[];
  showNodes: boolean;
  eraserMode: 'stroke' | 'cut' | 'all' | 'node';
  nodeStyle: 'clean' | 'full' | 'selected_only';
  handleNodePointerDownOnCanvas?: (
    pos: Point,
    e: React.PointerEvent,
    options?: { skipDeselectOnMiss?: boolean }
  ) => boolean;
  handleNodeDoubleClickOnCanvas?: (pos: Point, e?: React.MouseEvent) => boolean;
  gridSettings: GridSettings;
  isSpacePressed: boolean;
  isPanning: boolean;
  screenToCanvas: (x: number, y: number) => Point;
  drawingReticleRef: React.RefObject<SVGGElement | null>;
  eraserReticleRef: React.RefObject<SVGGElement | null>;
  generalCrosshairRef?: React.RefObject<SVGGElement | null>;
  isAnyModalOpen: boolean;
  zoom: number;
  zoomRef?: React.RefObject<number>;
  onSetToolMode?: (mode: ToolMode) => void;
  setSelectedContourId: (id: string | null) => void;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedHandleType: (type: 'node' | 'handleIn' | 'handleOut' | null) => void;
  showCanvasToast: (msg: string, sub?: string) => void;
}

export function useCanvasStageEvents({
  contours,
  contoursRef,
  toolMode,
  selectedContourId,
  selectedContourIds,
  showNodes,
  eraserMode,
  nodeStyle,
  handleNodePointerDownOnCanvas,
  handleNodeDoubleClickOnCanvas,
  gridSettings,
  isSpacePressed,
  isPanning,
  screenToCanvas,
  drawingReticleRef,
  eraserReticleRef,
  generalCrosshairRef,
  isAnyModalOpen,
  zoom,
  zoomRef,
  onSetToolMode,
  setSelectedContourId,
  setSelectedContourIds,
  setSelectedNodeId,
  setSelectedHandleType,
  showCanvasToast,
}: UseCanvasStageEventsParams) {
  // Per-contour path strings, cached by contour object identity (see
  // getContourSvgPath in utils/path/svg.ts): a drag frame hands out a
  // new contours array, but unchanged contours keep their identity, so
  // this map rebuilds without any per-coordinate formatting. The old
  // content-keyed lookup rebuilt its key from every coordinate
  // (toFixed per node) on every frame.
  const contourSvgMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of contours) {
      map.set(c.id, getContourSvgPath(c));
    }
    return map;
  }, [contours]);

  // Stable callbacks for memoized layers: inline arrows here would create a
  // new reference on every stage render and defeat the layers' React.memo.
  const selContours = useMemo(
    () =>
      toolMode === 'select' && selectedContourIds.length > 0
        ? contours.filter((c) => selectedContourIds.includes(c.id) && c.nodes.length > 0)
        : [],
    [toolMode, contours, selectedContourIds]
  );

  const selContoursBBox = useMemo(
    () => (selContours.length > 0 ? getContoursBoundingBox(selContours) : null),
    [selContours]
  );

  const isHighDensityNodes = useMemo(
    () =>
      countVisibleBezierNodes(contours, {
        showNodes,
        toolMode,
        eraserMode,
        nodeStyle,
        selectedContourId,
        selectedContourIds,
      }) > HIGH_DENSITY_NODE_THRESHOLD,
    [contours, showNodes, toolMode, eraserMode, nodeStyle, selectedContourId, selectedContourIds]
  );

  const handleTryCanvasNodePointerDown = useMemo(
    () =>
      isHighDensityNodes && handleNodePointerDownOnCanvas
        ? (pos: Point, e: React.PointerEvent) =>
            handleNodePointerDownOnCanvas(pos, e, { skipDeselectOnMiss: true })
        : undefined,
    [isHighDensityNodes, handleNodePointerDownOnCanvas]
  );

  const handleTryCanvasNodeDoubleClick = useMemo(
    () =>
      isHighDensityNodes && handleNodeDoubleClickOnCanvas
        ? handleNodeDoubleClickOnCanvas
        : undefined,
    [isHighDensityNodes, handleNodeDoubleClickOnCanvas]
  );

  // Viewport size for the rulers, which live outside the panning/zooming
  // <g> below so they stay fixed at the top and left edges of the screen.
  const svgRef = useRef<SVGSVGElement | null>(null);
  // Keep the live-zoom CSS variables in sync on the <svg> so layers that
  // size themselves in constant screen pixels (grid fade, guide labels,
  // hit strokes) track wheel/pinch gestures without re-rendering.
  useLiveZoomCssVars(svgRef);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    // Measure the clipped container rather than the <svg> itself so GPU
    // overscan expansion during zoom-out gestures never alters ruler bounds.
    const target = el.parentElement ?? el;
    const update = () => {
      const width = target.clientWidth;
      const height = target.clientHeight;
      setViewportSize((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height }
      );
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    let rafId: number | null = null;
    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        update();
      });
    };
    const observer = new ResizeObserver(scheduleUpdate);
    observer.observe(target);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  const handleStagePointerEnter = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!gridSettings.showCursorCrosshair || isSpacePressed || isPanning) return;
    const pos = screenToCanvas(e.clientX, e.clientY);
    if (toolMode === 'brush' && drawingReticleRef.current) {
      drawingReticleRef.current.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);
      drawingReticleRef.current.style.display = '';
    } else if (toolMode === 'eraser' && eraserReticleRef.current) {
      eraserReticleRef.current.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);
      eraserReticleRef.current.style.display = '';
    } else if (
      generalCrosshairRef?.current &&
      toolMode !== 'brush' &&
      toolMode !== 'eraser' &&
      toolMode !== 'hand' &&
      toolMode !== 'trace_adjust'
    ) {
      generalCrosshairRef.current.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);
      generalCrosshairRef.current.style.display = '';
    }
  };

  const handleStageDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (isAnyModalOpen || e.button !== 0) return;
    if (toolMode === 'node') {
      if (isHighDensityNodes && handleNodeDoubleClickOnCanvas) {
        const clickPos = screenToCanvas(e.clientX, e.clientY);
        if (handleNodeDoubleClickOnCanvas(clickPos, e)) {
          e.stopPropagation();
        }
      }
      return;
    }
    if (toolMode !== 'select') return;
    const clickPos = screenToCanvas(e.clientX, e.clientY);
    const currentZoom = zoomRef?.current || getLiveViewport()?.zoom || zoom || 1;
    const safeDblZoom = Math.max(0.1, currentZoom);
    const hitDist = 12 / safeDblZoom;
    const liveContours = contoursRef?.current || contours;
    let hitContour = undefined;
    for (let i = liveContours.length - 1; i >= 0; i--) {
      if (isPointNearContour(clickPos, liveContours[i], hitDist)) {
        hitContour = liveContours[i];
        break;
      }
    }
    if (hitContour) {
      if (onSetToolMode) {
        onSetToolMode('node');
      }
      setSelectedContourId(hitContour.id);
      setSelectedContourIds([hitContour.id]);
      setSelectedNodeId(null);
      setSelectedHandleType(null);
      showCanvasToast('ノード編集モードに切り替えました', 'アンカーポイントとハンドルを直接編集できます');
    }
  };

  return {
    svgRef,
    viewportSize,
    contourSvgMap,
    selContoursBBox,
    isHighDensityNodes,
    handleTryCanvasNodePointerDown,
    handleTryCanvasNodeDoubleClick,
    handleStagePointerEnter,
    handleStageDoubleClick,
  };
}
