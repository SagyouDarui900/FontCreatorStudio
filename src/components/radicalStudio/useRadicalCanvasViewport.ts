import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Point } from '../../types';
import { computeRadicalWheelViewport } from './radicalCanvasBrushFinalize';
import { stepRadicalCanvasZoom } from './radicalCanvasStateReset';

export interface UseRadicalCanvasViewportOptions {
  zoom: number;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  pan: Point;
  setPan: React.Dispatch<React.SetStateAction<Point>>;
  isSpacePressed: boolean;
}

export function useRadicalCanvasViewport({
  zoom,
  setZoom,
  pan,
  setPan,
  isSpacePressed,
}: UseRadicalCanvasViewportOptions) {
  const svgCanvasRef = useRef<SVGSVGElement>(null);
  const canvasContainerRef = useRef<HTMLDivElement>(null);

  const zoomRef = useRef<number>(zoom);
  const prevZoomPropRef = useRef<number>(zoom);
  if (prevZoomPropRef.current !== zoom) {
    prevZoomPropRef.current = zoom;
    zoomRef.current = zoom;
  }
  const panRef = useRef<Point>(pan);
  const prevPanPropRef = useRef<Point>(pan);
  if (prevPanPropRef.current !== pan) {
    prevPanPropRef.current = pan;
    panRef.current = pan;
  }

  // Pan and Drag State
  const [isPanning, setIsPanning] = useState(false);
  const isPanningRef = useRef(false);
  const panStartRef = useRef<Point>({ x: 0, y: 0 });
  const [isMoveAllPart, setIsMoveAllPart] = useState<boolean>(false);

  // Multi-touch gestures (pinch-zoom and pan on mobile/tablet touch screens)
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const touchPinchInitialDistRef = useRef<number | null>(null);
  const touchPinchInitialZoomRef = useRef<number>(1);
  const touchPinchInitialPanRef = useRef<Point>({ x: 0, y: 0 });
  const touchPinchInitialMidpointRef = useRef<Point>({ x: 0, y: 0 });
  const panZoomRafIdRef = useRef<number | null>(null);
  const pendingPanRef = useRef<Point | null>(null);
  const pendingZoomRef = useRef<number | null>(null);

  const schedulePanZoomCommit = useCallback((nextPan: Point | null, nextZoom: number | null) => {
    if (nextPan !== null) {
      pendingPanRef.current = nextPan;
      panRef.current = nextPan;
    }
    if (nextZoom !== null) {
      pendingZoomRef.current = nextZoom;
      zoomRef.current = nextZoom;
    }
    if (typeof requestAnimationFrame !== 'function') {
      if (pendingPanRef.current !== null) {
        setPan(pendingPanRef.current);
        pendingPanRef.current = null;
      }
      if (pendingZoomRef.current !== null) {
        setZoom(pendingZoomRef.current);
        pendingZoomRef.current = null;
      }
      return;
    }
    if (panZoomRafIdRef.current !== null) return;
    panZoomRafIdRef.current = requestAnimationFrame(() => {
      panZoomRafIdRef.current = null;
      if (pendingPanRef.current !== null) {
        const p = pendingPanRef.current;
        pendingPanRef.current = null;
        setPan(p);
      }
      if (pendingZoomRef.current !== null) {
        const z = pendingZoomRef.current;
        pendingZoomRef.current = null;
        setZoom(z);
      }
    });
  }, [setPan, setZoom]);

  const flushPanZoomCommit = useCallback(() => {
    if (panZoomRafIdRef.current !== null) {
      cancelAnimationFrame(panZoomRafIdRef.current);
      panZoomRafIdRef.current = null;
    }
    if (pendingPanRef.current !== null) {
      const p = pendingPanRef.current;
      pendingPanRef.current = null;
      setPan(p);
    }
    if (pendingZoomRef.current !== null) {
      const z = pendingZoomRef.current;
      pendingZoomRef.current = null;
      setZoom(z);
    }
  }, [setPan, setZoom]);

  useEffect(() => {
    return () => {
      if (panZoomRafIdRef.current !== null) {
        cancelAnimationFrame(panZoomRafIdRef.current);
        panZoomRafIdRef.current = null;
      }
    };
  }, []);

  // Screen to Canvas coordinate conversion helper
  const getCanvasCoordsFromClient = (clientX: number, clientY: number): Point => {
    if (!svgCanvasRef.current) return { x: 0, y: 0 };
    const rect = svgCanvasRef.current.getBoundingClientRect();
    const cx = clientX - rect.left;
    const cy = clientY - rect.top;
    const currentZoom = Number.isFinite(zoomRef.current) && zoomRef.current > 0 ? zoomRef.current : 1;
    return {
      x: (cx - panRef.current.x) / currentZoom,
      y: (cy - panRef.current.y) / currentZoom,
    };
  };

  // Screen to Canvas coordinate conversion
  const getCanvasCoords = (e: React.PointerEvent<SVGSVGElement>): Point => {
    return getCanvasCoordsFromClient(e.clientX, e.clientY);
  };

  const handleZoomStep = useCallback(
    (factor: number) =>
      stepRadicalCanvasZoom({
        factor,
        zoomRef,
        panRef,
        svgCanvasRef,
        canvasContainerRef,
        setPan,
        setZoom,
      }),
    [setPan, setZoom]
  );

  // Wheel zoom & pan on canvas. This is intentionally handled only here;
  // registering a second native listener causes every wheel gesture to apply twice.
  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const result = computeRadicalWheelViewport({
      deltaX: e.deltaX,
      deltaY: e.deltaY,
      deltaMode: e.deltaMode,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      shiftKey: e.shiftKey,
      isSpacePressed,
      clientX: e.clientX,
      clientY: e.clientY,
      rect: svgCanvasRef.current ? svgCanvasRef.current.getBoundingClientRect() : null,
      currentZoom: zoomRef.current,
      currentPan: panRef.current,
    });
    if (result.type === 'noop') return;
    if (result.type === 'zoom') {
      panRef.current = result.pan;
      zoomRef.current = result.zoom;
      setPan(result.pan);
      setZoom(result.zoom);
      return;
    }
    setPan((prev) => {
      const next = { x: prev.x - result.dx, y: prev.y - result.dy };
      panRef.current = next;
      return next;
    });
  };

  return {
    svgCanvasRef,
    canvasContainerRef,
    zoomRef,
    panRef,
    isPanning,
    setIsPanning,
    isPanningRef,
    panStartRef,
    isMoveAllPart,
    setIsMoveAllPart,
    activeTouchesRef,
    touchPinchInitialDistRef,
    touchPinchInitialZoomRef,
    touchPinchInitialPanRef,
    touchPinchInitialMidpointRef,
    schedulePanZoomCommit,
    flushPanZoomCommit,
    getCanvasCoordsFromClient,
    getCanvasCoords,
    handleZoomStep,
    handleWheel,
  };
}
