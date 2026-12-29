import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { GridSettings, PathContour, Point, ToolMode } from '../../../types';
import {
  HIGH_CONTRAST_GRAB_CURSOR,
  HIGH_CONTRAST_GRABBING_CURSOR,
  HIGH_CONTRAST_PEN_CURSOR,
  HIGH_CONTRAST_NODE_CURSOR,
  HIGH_CONTRAST_ANCHOR_ERASER_CURSOR,
  HIGH_CONTRAST_ERASER_CURSOR,
  HIGH_CONTRAST_FILL_CURSOR,
  HIGH_CONTRAST_CROSSHAIR_CURSOR,
} from '../cursors';
import { hitTestContours } from '../canvasHitTest';
import { CANVAS_LONG_PRESS_MS, isLongPressMoveCancelled } from '../glyphCanvasMemo';

export interface UseCanvasCursorAndMenuOptions {
  gridSettings: Pick<GridSettings, 'showCursorCrosshair' | 'highContrastCursor'>;
  toolMode: ToolMode;
  eraserMode: string;
  isPanning: boolean;
  isSpacePressed: boolean;
  isShapeTool: boolean;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  contours: PathContour[];
  zoom: number;
  zoomRef: React.MutableRefObject<number>;
  activePenContour: PathContour | null;
  selectedContourIds: string[];
  selectedNodeIds: string[];
  handleNodeDragCancel: () => boolean;
  cancelTransformSession: () => void;
  handleFinishPenContour: (close: boolean) => void;
  handleResetPenContour: () => void;
  marqueeSelection: { start: Point; current: Point } | null;
  setMarqueeSelection: (val: { start: Point; current: Point } | null) => void;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedNodeIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<'node' | 'handleIn' | 'handleOut' | null>>;
  isAnyModalOpenRef: React.MutableRefObject<boolean>;
  isTwoFingerGestureRef: React.MutableRefObject<boolean>;
  nodeDragSessionRef: React.MutableRefObject<unknown>;
  lastPenActiveTimeRef: React.MutableRefObject<number>;
  isPenDrawingRef: React.MutableRefObject<boolean>;
  palmRejectionMode: string;
  longPressDelayMs?: number;
  contextMenuState?: { x: number; y: number } | null;
  setContextMenuState?: React.Dispatch<React.SetStateAction<{ x: number; y: number } | null>>;
}

/**
 * Manages the canvas cursor appearance, right-click context menu hit-testing,
 * and touch long-press gesture handling (including marquee cancellation).
 */
export function useCanvasCursorAndMenu({
  gridSettings,
  toolMode,
  eraserMode,
  isPanning,
  isSpacePressed,
  isShapeTool,
  screenToCanvas,
  contours,
  zoom,
  zoomRef,
  activePenContour,
  selectedContourIds,
  selectedNodeIds,
  handleNodeDragCancel,
  cancelTransformSession,
  handleFinishPenContour,
  handleResetPenContour,
  marqueeSelection,
  setMarqueeSelection,
  setSelectedContourIds,
  setSelectedContourId,
  setSelectedNodeId,
  setSelectedNodeIds,
  setSelectedHandleType,
  isAnyModalOpenRef,
  isTwoFingerGestureRef,
  nodeDragSessionRef,
  lastPenActiveTimeRef,
  isPenDrawingRef,
  palmRejectionMode,
  longPressDelayMs,
  contextMenuState: externalContextMenuState,
  setContextMenuState: externalSetContextMenuState,
}: UseCanvasCursorAndMenuOptions) {
  const getCanvasCursor = useCallback(() => {
    const isReticleEnabled = gridSettings.showCursorCrosshair !== false;
    const isHighContrast = gridSettings.highContrastCursor !== false;

    if (isSpacePressed || toolMode === 'hand' || isPanning) {
      if (isHighContrast) {
        return isPanning ? HIGH_CONTRAST_GRABBING_CURSOR : HIGH_CONTRAST_GRAB_CURSOR;
      }
      return isPanning ? 'grabbing' : 'grab';
    }

    if (!isReticleEnabled) {
      return 'default';
    }

    if (toolMode === 'pen' || toolMode === 'brush') {
      return isHighContrast ? HIGH_CONTRAST_PEN_CURSOR : 'crosshair';
    }
    if (toolMode === 'node') return isHighContrast ? HIGH_CONTRAST_NODE_CURSOR : 'default';
    if (toolMode === 'select') return isHighContrast ? HIGH_CONTRAST_NODE_CURSOR : 'default';
    if (toolMode === 'eraser') {
      if (eraserMode === 'node') {
        return isHighContrast ? HIGH_CONTRAST_ANCHOR_ERASER_CURSOR : 'crosshair';
      }
      return isHighContrast ? HIGH_CONTRAST_ERASER_CURSOR : 'crosshair';
    }
    if (toolMode === 'fill') {
      return isHighContrast ? HIGH_CONTRAST_FILL_CURSOR : 'crosshair';
    }
    if (toolMode === 'trace_adjust') {
      return 'move';
    }
    if (isShapeTool || toolMode === 'ruler') {
      return isHighContrast ? HIGH_CONTRAST_CROSSHAIR_CURSOR : 'crosshair';
    }
    return 'default';
  }, [
    gridSettings.highContrastCursor,
    gridSettings.showCursorCrosshair,
    toolMode,
    eraserMode,
    isPanning,
    isSpacePressed,
    isShapeTool,
  ]);

  const [internalContextMenuState, setInternalContextMenuState] = useState<{ x: number; y: number } | null>(null);
  const contextMenuState = externalContextMenuState !== undefined ? externalContextMenuState : internalContextMenuState;
  const setContextMenuState = externalSetContextMenuState ?? setInternalContextMenuState;
  const canvasLongPressOpenedAtRef = useRef(0);

  const handleCanvasContextMenu = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      if (
        e.nativeEvent instanceof Event &&
        canvasLongPressOpenedAtRef.current > 0 &&
        Date.now() - canvasLongPressOpenedAtRef.current < 1000
      ) {
        canvasLongPressOpenedAtRef.current = 0;
        return;
      }
      handleNodeDragCancel();
      cancelTransformSession();
      setMarqueeSelection(null);
      if (toolMode === 'pen' && activePenContour && activePenContour.nodes.length > 0) {
        setContextMenuState({ x: e.clientX, y: e.clientY });
        return;
      }
      if (activePenContour) {
        if (activePenContour.nodes.length >= 2) {
          handleFinishPenContour(false);
        } else {
          handleResetPenContour();
        }
      }

      const pos = screenToCanvas(e.clientX, e.clientY);
      const liveZoom = zoomRef.current || zoom || 1;

      if (toolMode === 'node') {
        const nodeRadius = 16 / liveZoom;
        for (let ci = contours.length - 1; ci >= 0; ci--) {
          const contour = contours[ci];
          for (let ni = contour.nodes.length - 1; ni >= 0; ni--) {
            const node = contour.nodes[ni];
            if (Math.hypot(pos.x - node.x, pos.y - node.y) <= nodeRadius) {
              setSelectedContourIds((prev) =>
                prev.length > 1 && prev.includes(contour.id) ? prev : [contour.id]
              );
              setSelectedNodeIds((prev) =>
                prev.includes(node.id) ? prev : [node.id]
              );
              setSelectedHandleType(null);
              setContextMenuState({ x: e.clientX, y: e.clientY });
              return;
            }
          }
        }
      }

      const hitId = hitTestContours(contours, pos, Math.max(6, 10 / liveZoom));
      if (hitId) {
        const keptContourIds =
          selectedContourIds.length > 1 && selectedContourIds.includes(hitId)
            ? selectedContourIds
            : [hitId];
        setSelectedContourIds(keptContourIds);
        const keptSet = new Set(keptContourIds);
        const validNodeIdsInSelection = new Set(
          contours.filter((c) => keptSet.has(c.id)).flatMap((c) => c.nodes.map((n) => n.id))
        );
        const nextNodeIds =
          toolMode === 'node' && selectedContourIds.includes(hitId)
            ? selectedNodeIds.filter((id) => validNodeIdsInSelection.has(id))
            : [];
        if (nextNodeIds.length === 0) {
          setSelectedNodeIds([]);
        } else {
          setSelectedNodeIds(nextNodeIds);
        }
        setSelectedHandleType(null);
      } else {
        setSelectedContourIds([]);
        setSelectedContourId(null);
        setSelectedNodeId(null);
        setSelectedNodeIds([]);
        setSelectedHandleType(null);
      }
      setContextMenuState({ x: e.clientX, y: e.clientY });
    },
    [
      screenToCanvas,
      contours,
      zoom,
      zoomRef,
      toolMode,
      activePenContour,
      selectedContourIds,
      selectedNodeIds,
      handleNodeDragCancel,
      cancelTransformSession,
      handleFinishPenContour,
      handleResetPenContour,
      setMarqueeSelection,
      setSelectedContourIds,
      setSelectedContourId,
      setSelectedNodeId,
      setSelectedNodeIds,
      setSelectedHandleType,
      setContextMenuState,
    ]
  );

  const handleCloseContextMenu = useCallback(() => setContextMenuState(null), [setContextMenuState]);

  const canvasLongPressTimerRef = useRef<number | null>(null);
  const canvasTouchStartPosRef = useRef<{ x: number; y: number } | null>(null);

  const clearCanvasLongPress = useCallback(() => {
    if (canvasLongPressTimerRef.current !== null) {
      window.clearTimeout(canvasLongPressTimerRef.current);
      canvasLongPressTimerRef.current = null;
    }
    canvasTouchStartPosRef.current = null;
  }, []);

  useEffect(() => clearCanvasLongPress, [clearCanvasLongPress]);

  const handleCanvasTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length !== 1 || isAnyModalOpenRef.current) {
        clearCanvasLongPress();
        return;
      }
      if (toolMode !== 'select' && toolMode !== 'node') return;
      if (isTwoFingerGestureRef.current || nodeDragSessionRef.current) {
        clearCanvasLongPress();
        return;
      }
      const now = Date.now();
      const isPenRecentlyActive = now - lastPenActiveTimeRef.current < 1500;
      const isDirectStylusOverlap = isPenDrawingRef.current || now - lastPenActiveTimeRef.current < 80;
      const isPalmBlocked =
        isDirectStylusOverlap ||
        palmRejectionMode === 'strict_pen_only' ||
        (palmRejectionMode === 'auto' && isPenRecentlyActive);
      if (isPalmBlocked) return;

      const targetEl = e.target as HTMLElement;
      if (targetEl.closest('button, a, input, select, textarea, [role="button"]')) return;
      const touch = e.touches[0] as Touch & { touchType?: string };
      if (touch.touchType === 'stylus') return;
      const clientX = touch.clientX;
      const clientY = touch.clientY;
      canvasLongPressOpenedAtRef.current = 0;
      canvasTouchStartPosRef.current = { x: clientX, y: clientY };
      clearCanvasLongPress();
      canvasLongPressTimerRef.current = window.setTimeout(() => {
        if (isTwoFingerGestureRef.current || nodeDragSessionRef.current || isAnyModalOpenRef.current) {
          return;
        }
        canvasLongPressOpenedAtRef.current = Date.now();
        const syntheticEvent = {
          preventDefault: () => {},
          stopPropagation: () => {},
          clientX,
          clientY,
        } as unknown as React.MouseEvent;
        handleCanvasContextMenu(syntheticEvent);
      }, longPressDelayMs ?? CANVAS_LONG_PRESS_MS);
    },
    [
      clearCanvasLongPress,
      toolMode,
      palmRejectionMode,
      handleCanvasContextMenu,
      isAnyModalOpenRef,
      isTwoFingerGestureRef,
      nodeDragSessionRef,
      isPenDrawingRef,
      lastPenActiveTimeRef,
      longPressDelayMs,
    ]
  );

  const handleCanvasTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (!canvasTouchStartPosRef.current || e.touches.length !== 1) return;
      const touch = e.touches[0];
      if (
        isLongPressMoveCancelled(canvasTouchStartPosRef.current, {
          x: touch.clientX,
          y: touch.clientY,
        })
      ) {
        clearCanvasLongPress();
      }
    },
    [clearCanvasLongPress]
  );

  // Stop any pending long-press as soon as a marquee drag exceeds 4 screen px.
  useEffect(() => {
    if (!marqueeSelection) return;
    const boxW = Math.abs(marqueeSelection.current.x - marqueeSelection.start.x);
    const boxH = Math.abs(marqueeSelection.current.y - marqueeSelection.start.y);
    const marqueeThreshold = 4 / (zoom || 1);
    if (boxW > marqueeThreshold || boxH > marqueeThreshold) {
      clearCanvasLongPress();
    }
  }, [marqueeSelection, zoom, clearCanvasLongPress]);

  return {
    getCanvasCursor,
    contextMenuState,
    setContextMenuState,
    handleCanvasContextMenu,
    handleCloseContextMenu,
    clearCanvasLongPress,
    handleCanvasTouchStart,
    handleCanvasTouchMove,
  };
}
