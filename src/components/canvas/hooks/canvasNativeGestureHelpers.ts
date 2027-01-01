import React from 'react';
import { Point, ToolMode } from '../../../types';
import { clampBrushWidth } from '../../../utils/presetData';
import { setLiveViewport } from '../viewportStore';
import {
  clearSvgOverscan,
  endGpuGesture,
  cancelViewportRaf,
} from './gpuSvgTransform';

export function createAltWheelSizeHandler(params: {
  brushWidthRef: React.RefObject<number>;
  toolModeRef: React.RefObject<ToolMode>;
  eraserModeRef?: React.RefObject<'stroke' | 'cut' | 'node'>;
  onChangeBrushWidthRef: React.RefObject<((w: number) => void) | undefined>;
  setEraserSize: React.Dispatch<React.SetStateAction<number>>;
  showCanvasToast: (msg: string, sub?: string) => void;
}) {
  const {
    brushWidthRef,
    toolModeRef,
    eraserModeRef,
    onChangeBrushWidthRef,
    setEraserSize,
    showCanvasToast,
  } = params;

  let altWheelDeltaAccum = 0;
  let lastAltWheelAt = 0;
  let lastAltToastMsg = '';
  let lastAltToastAt = 0;
  let lastSyncedBrushWidth = brushWidthRef.current || 28;
  let optimisticBrushWidth = lastSyncedBrushWidth;

  return (deltaY: number, shiftKey: boolean) => {
    const now = Date.now();
    const propBrushW = brushWidthRef.current || 28;
    if (now - lastAltWheelAt > 300) {
      altWheelDeltaAccum = 0;
      lastSyncedBrushWidth = propBrushW;
      optimisticBrushWidth = propBrushW;
    } else if (propBrushW !== lastSyncedBrushWidth) {
      lastSyncedBrushWidth = propBrushW;
      optimisticBrushWidth = propBrushW;
    }
    lastAltWheelAt = now;
    altWheelDeltaAccum += deltaY;
    if (Math.abs(altWheelDeltaAccum) < 25) {
      return;
    }
    const sizeDelta = -Math.sign(altWheelDeltaAccum) * (shiftKey ? 10 : 2);
    altWheelDeltaAccum = 0;

    const emitAltToast = (msg: string) => {
      if (msg !== lastAltToastMsg || now - lastAltToastAt > 80) {
        lastAltToastMsg = msg;
        lastAltToastAt = now;
        showCanvasToast(msg);
      }
    };

    if (toolModeRef.current === 'eraser') {
      const minSize = eraserModeRef?.current === 'cut' ? 4 : 8;
      setEraserSize((prev) => {
        const next = Math.max(minSize, Math.min(160, prev + sizeDelta));
        emitAltToast(`消しゴムサイズ: ${next}px`);
        return next;
      });
    } else {
      if (onChangeBrushWidthRef.current) {
        const nextW = clampBrushWidth(optimisticBrushWidth + sizeDelta);
        optimisticBrushWidth = nextW;
        onChangeBrushWidthRef.current(nextW);
        emitAltToast(`筆太さ: ${nextW}px`);
      }
    }
  };
}

export interface WindowPointerEndHandlerParams {
  knownContainerPointerIds: Set<number>;
  canvasGroupRef: React.RefObject<SVGGElement | null>;
  setSvgGesturing: (active: boolean) => void;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  setPan: React.Dispatch<React.SetStateAction<Point>>;
  zoomRef: React.MutableRefObject<number>;
  panRef: React.MutableRefObject<Point>;
  setTouchLoupeState: React.Dispatch<
    React.SetStateAction<{ visible: boolean; screenX: number; screenY: number; canvasPos: Point | null }>
  >;
  isErasingRef: React.MutableRefObject<boolean>;
  resetEraserVisuals: () => void;
  touchPointersRef: React.MutableRefObject<Map<number, Point>>;
  pointerTypesRef: React.MutableRefObject<Map<number, string>>;
  isTwoFingerGestureRef: React.MutableRefObject<boolean>;
  twoFingerCooldownUntilRef: React.MutableRefObject<number>;
  isPenDrawingRef: React.MutableRefObject<boolean>;
  lastPenActiveTimeRef: React.MutableRefObject<number>;
  onWindowPointerEndRef?: React.RefObject<(() => void) | undefined>;
  onWindowPointerCancelRef?: React.RefObject<(() => void) | undefined>;
  handledNativePointerEventsRef?: React.RefObject<WeakSet<Event>>;
  activeDrawingPointerIdRef?: React.RefObject<number | null>;
  activePanPointerIdRef?: React.RefObject<number | null>;
}

export function createWindowPointerEndHandler(params: WindowPointerEndHandlerParams) {
  const {
    knownContainerPointerIds,
    canvasGroupRef,
    setSvgGesturing,
    setZoom,
    setPan,
    zoomRef,
    panRef,
    setTouchLoupeState,
    isErasingRef,
    resetEraserVisuals,
    touchPointersRef,
    pointerTypesRef,
    isTwoFingerGestureRef,
    twoFingerCooldownUntilRef,
    isPenDrawingRef,
    lastPenActiveTimeRef,
    onWindowPointerEndRef,
    onWindowPointerCancelRef,
    handledNativePointerEventsRef,
    activeDrawingPointerIdRef,
    activePanPointerIdRef,
  } = params;

  return (e: PointerEvent) => {
    const wasTwoFinger = isTwoFingerGestureRef.current;
    const alreadyHandledOnSvg = Boolean(handledNativePointerEventsRef?.current?.has(e));
    const pointerId = typeof e.pointerId === 'number' ? e.pointerId : null;
    const originatedOnContainer =
      pointerId !== null ? knownContainerPointerIds.delete(pointerId) : false;
    const hasPointerIsolation = Boolean(activeDrawingPointerIdRef || activePanPointerIdRef);
    const activeDrawId = activeDrawingPointerIdRef?.current ?? null;
    const activePanId = activePanPointerIdRef?.current ?? null;
    const isForeignToActiveGesture =
      !wasTwoFinger &&
      hasPointerIsolation &&
      pointerId !== null &&
      ((activeDrawId !== null && activeDrawId !== pointerId) ||
        (activePanId !== null && activePanId !== pointerId));

    if (isForeignToActiveGesture) {
      return;
    }

    const shouldFireWindowEndFallback =
      !wasTwoFinger &&
      !alreadyHandledOnSvg &&
      (!hasPointerIsolation ||
        originatedOnContainer ||
        (pointerId !== null && (activeDrawId === pointerId || activePanId === pointerId)));

    if (!hasPointerIsolation || originatedOnContainer || wasTwoFinger) {
      setTouchLoupeState((prev) => (prev.visible ? { ...prev, visible: false } : prev));
    }
    if (e.type === 'pointercancel' && isErasingRef.current && shouldFireWindowEndFallback) {
      resetEraserVisuals();
    }
    if (e.pointerType === 'touch') {
      touchPointersRef.current.delete(e.pointerId);
      pointerTypesRef.current.delete(e.pointerId);
      if (touchPointersRef.current.size === 0) {
        if (wasTwoFinger) {
          twoFingerCooldownUntilRef.current = Date.now() + 150;
          cancelViewportRaf('dispatcher');
          setSvgGesturing(false);
          const g = canvasGroupRef.current;
          if (g) {
            const svgEl = g.ownerSVGElement;
            if (svgEl) {
              if (svgEl.style.transform) {
                svgEl.style.transform = '';
              }
              clearSvgOverscan(svgEl);
            }
            g.setAttribute('transform', `translate(${panRef.current.x}, ${panRef.current.y}) scale(${zoomRef.current})`);
          }
          // This is the fallback for a pinch that ended outside the canvas
          // (the dispatcher's own pointerup did not run). The pinch's GPU
          // gesture state is ended here so the viewport refs sync again.
          endGpuGesture();
          setLiveViewport(zoomRef.current, panRef.current);
          setZoom(zoomRef.current);
          setPan(panRef.current);
        }
        isTwoFingerGestureRef.current = false;
      }
    } else if (e.pointerType === 'pen' && shouldFireWindowEndFallback) {
      isPenDrawingRef.current = false;
      lastPenActiveTimeRef.current = Date.now();
    }
    if (shouldFireWindowEndFallback) {
      if (e.type === 'pointercancel' && onWindowPointerCancelRef?.current) {
        onWindowPointerCancelRef.current();
      } else {
        onWindowPointerEndRef?.current?.();
      }
    }
    if (isErasingRef.current && shouldFireWindowEndFallback) {
      resetEraserVisuals();
    }
  };
}
