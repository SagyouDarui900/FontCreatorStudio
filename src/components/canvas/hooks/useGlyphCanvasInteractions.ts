import { useState, useRef, useCallback } from 'react';
import { setPenMousePos, resetPenInteractionMeta } from '../penMouseStore';
import { useCanvasPointerDispatcher } from './useCanvasPointerDispatcher';
import { useCanvasCursorAndMenu } from './useCanvasCursorAndMenu';
import { useToolModeCleanup } from './useToolModeCleanup';
import { useCanvasNativeGestures } from './useCanvasNativeGestures';
import { useCanvasShortcuts } from './useCanvasShortcuts';
import {
  buildCanvasShortcutsOptions,
  buildCursorAndMenuOptions,
  buildNativeGesturesOptions,
  buildPointerDispatcherOptions,
  buildToolModeCleanupOptions,
} from './buildGlyphCanvasInteractionArgs';
import type { UseGlyphCanvasInteractionsOptions } from './useGlyphCanvasInteractionsTypes';

export type { UseGlyphCanvasInteractionsOptions } from './useGlyphCanvasInteractionsTypes';

/**
 * Orchestrates pointer dispatching, cursor/context-menu handling, tool-mode
 * cleanup, native wheel/touch gestures, and keyboard shortcuts for GlyphCanvas.
 */
export function useGlyphCanvasInteractions(opts: UseGlyphCanvasInteractionsOptions) {
  const {
    registerChildPointerDownRef,
    handleNodeDragCancel,
    cancelTransformSession,
    resetBrushDrawing,
    activeBrushPathRef,
    drawingReticleRef,
    handleEraserPointerCancel,
    isErasingRef,
    lastErasePosRef,
    resetEraserVisuals,
    eraserReticleRef,
    generalCrosshairRef,
    resetShapeCreation,
    setRulerMeasurement,
    setIsPanning,
    resetTraceDragState,
    cancelDraggingGuideline,
    setMarqueeSelection,
    setActiveSnapGuides,
    setTouchLoupeState,
  } = opts;

  const [contextMenuState, setContextMenuState] = useState<{ x: number; y: number } | null>(null);
  const handleCloseContextMenu = useCallback(() => setContextMenuState(null), []);
  const handledNativePointerEventsRef = useRef<WeakSet<Event>>(new WeakSet());

  const {
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    handleMetricsPointerUp,
    handleMetricsPointerCancel,
    registerChildPointerDown,
    clearHoverPos,
    isPenDrawingRef,
    lastPenActiveTimeRef,
    touchPointersRef,
    pointerTypesRef,
    isTwoFingerGestureRef,
    twoFingerCooldownUntilRef,
    activeDrawingPointerIdRef,
    activePanPointerIdRef,
  } = useCanvasPointerDispatcher(
    buildPointerDispatcherOptions(opts, {
      contextMenuState,
      handleCloseContextMenu,
      handledNativePointerEventsRef,
    })
  );
  registerChildPointerDownRef.current = registerChildPointerDown;

  const {
    getCanvasCursor,
    handleCanvasContextMenu,
    clearCanvasLongPress,
    handleCanvasTouchStart,
    handleCanvasTouchMove,
  } = useCanvasCursorAndMenu(
    buildCursorAndMenuOptions(opts, {
      isTwoFingerGestureRef,
      lastPenActiveTimeRef,
      isPenDrawingRef,
      contextMenuState,
      setContextMenuState,
    })
  );

  const handlePointerLeave = useCallback(() => {
    if (generalCrosshairRef.current) generalCrosshairRef.current.style.display = 'none';
    if (eraserReticleRef.current) eraserReticleRef.current.style.display = 'none';
    if (drawingReticleRef.current) drawingReticleRef.current.style.display = 'none';
    clearHoverPos();
    setPenMousePos(null);
    resetPenInteractionMeta();
  }, [clearHoverPos, drawingReticleRef, eraserReticleRef, generalCrosshairRef]);

  const { handleLostPointerCapture } = useToolModeCleanup(
    buildToolModeCleanupOptions(opts, {
      isPenDrawingRef,
      isTwoFingerGestureRef,
      activeDrawingPointerIdRef,
      handleMetricsPointerUp,
      handleMetricsPointerCancel,
    })
  );

  const handleWindowPointerEndRef = useRef<(() => void) | undefined>(undefined);
  handleWindowPointerEndRef.current = handleLostPointerCapture;
  const handleWindowPointerCancelRef = useRef<(() => void) | undefined>(undefined);
  handleWindowPointerCancelRef.current = () => {
    if (isTwoFingerGestureRef.current) return;
    activeDrawingPointerIdRef.current = null;
    handleNodeDragCancel();
    cancelTransformSession();
    resetBrushDrawing();
    if (activeBrushPathRef.current) {
      activeBrushPathRef.current.setAttribute('d', '');
    }
    if (drawingReticleRef.current) drawingReticleRef.current.style.display = 'none';
    if (!handleEraserPointerCancel()) {
      isErasingRef.current = false;
      lastErasePosRef.current = null;
      resetEraserVisuals();
    }
    if (eraserReticleRef.current) eraserReticleRef.current.style.display = 'none';
    if (generalCrosshairRef.current) generalCrosshairRef.current.style.display = 'none';
    resetShapeCreation();
    setRulerMeasurement(null);
    isPenDrawingRef.current = false;
    setIsPanning(false);
    resetTraceDragState();
    handleMetricsPointerCancel();
    cancelDraggingGuideline();
    setMarqueeSelection(null);
    setActiveSnapGuides((prev) => (prev.length === 0 ? prev : []));
    setTouchLoupeState((prev) => (prev.visible ? { ...prev, visible: false } : prev));
  };

  useCanvasNativeGestures(
    buildNativeGesturesOptions(opts, {
      touchPointersRef,
      pointerTypesRef,
      isTwoFingerGestureRef,
      twoFingerCooldownUntilRef,
      isPenDrawingRef,
      lastPenActiveTimeRef,
      onWindowPointerEndRef: handleWindowPointerEndRef,
      onWindowPointerCancelRef: handleWindowPointerCancelRef,
      handledNativePointerEventsRef,
      activeDrawingPointerIdRef,
      activePanPointerIdRef,
    })
  );

  useCanvasShortcuts(
    buildCanvasShortcutsOptions(opts, {
      isContextMenuOpen: contextMenuState !== null,
      handleMetricsPointerCancel,
    })
  );

  return {
    contextMenuState,
    handleCloseContextMenu,
    registerChildPointerDown,
    handleMetricsPointerCancel,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    handlePointerLeave,
    handleLostPointerCapture,
    getCanvasCursor,
    handleCanvasContextMenu,
    clearCanvasLongPress,
    handleCanvasTouchStart,
    handleCanvasTouchMove,
  };
}
