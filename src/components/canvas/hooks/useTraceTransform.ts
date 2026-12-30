import React, { useState, useRef, useCallback, useEffect } from 'react';
import { TraceSettings } from '../../../types';
import { TraceResizeHandle } from '../TraceReferenceLayer';
import { getDefaultTraceScale } from '../traceCharMetrics';
import { clampTraceScale } from '../traceOptions';

interface UseTraceTransformOptions {
  upm: number;
  zoom: number;
  pan: { x: number; y: number };
  zoomRef?: React.RefObject<number>;
  panRef?: React.RefObject<{ x: number; y: number }>;
  containerRef: React.RefObject<HTMLDivElement | null>;
  traceSettings: TraceSettings;
  onChangeTraceSettings?: React.Dispatch<React.SetStateAction<TraceSettings>>;
  activeChar?: string;
  showCanvasToast: (message: string, subText?: string) => void;
}

export function useTraceTransform({
  upm,
  zoom,
  pan,
  zoomRef,
  panRef,
  containerRef,
  traceSettings,
  onChangeTraceSettings,
  activeChar,
  showCanvasToast,
}: UseTraceTransformOptions) {
  const [isDraggingTrace, setIsDraggingTrace] = useState<boolean>(false);
  const [isResizingTrace, setIsResizingTrace] = useState<boolean>(false);

  const traceDragStartRef = useRef<{
    clientX: number;
    clientY: number;
    initOffsetX: number;
    initOffsetY: number;
  }>({
    clientX: 0,
    clientY: 0,
    initOffsetX: 0,
    initOffsetY: 0,
  });

  const tracePointerIdRef = useRef<number | null>(null);
  const traceRafRef = useRef<number | null>(null);
  const pendingTraceUpdateRef = useRef<
    | { type: 'drag'; offsetX: number; offsetY: number }
    | { type: 'resize'; scale: number }
    | null
  >(null);

  useEffect(() => {
    return () => {
      if (traceRafRef.current !== null) {
        cancelAnimationFrame(traceRafRef.current);
        traceRafRef.current = null;
      }
    };
  }, []);

  const traceResizeStartRef = useRef<{
    clientX: number;
    clientY: number;
    initScale: number;
    initDist: number;
    centerScreenX: number;
    centerScreenY: number;
  }>({
    clientX: 0,
    clientY: 0,
    initScale: 1,
    initDist: 1,
    centerScreenX: 0,
    centerScreenY: 0,
  });

  const handlePointerDownTraceImage = useCallback(
    (e: React.PointerEvent) => {
      e.stopPropagation();
      try {
        const el = e.currentTarget as Element;
        (el.closest?.('svg') || el).setPointerCapture?.(e.pointerId);
      } catch {
        // Ignored
      }
      tracePointerIdRef.current = e.pointerId;
      setIsDraggingTrace(true);
      traceDragStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        initOffsetX: traceSettings.offsetX || 0,
        initOffsetY: traceSettings.offsetY || 0,
      };
    },
    [traceSettings.offsetX, traceSettings.offsetY]
  );

  // Corner handles only: every corner scales from the center by the
  // pointer distance ratio, so the handle kind does not change the math.
  const handlePointerDownTraceResize = useCallback(
    (e: React.PointerEvent, _handle: TraceResizeHandle) => {
      e.stopPropagation();
      try {
        const el = e.currentTarget as Element;
        (el.closest?.('svg') || el).setPointerCapture?.(e.pointerId);
      } catch {
        // Ignored
      }
      tracePointerIdRef.current = e.pointerId;
      setIsResizingTrace(true);
      const rect = containerRef.current?.getBoundingClientRect();
      const currentZoom = zoomRef?.current ?? zoom;
      const currentPan = panRef?.current ?? pan;
      const centerCanvasX = upm / 2 + (traceSettings.offsetX || 0);
      const centerCanvasY = upm / 2 + (traceSettings.offsetY || 0);
      const centerScreenX = (rect ? rect.left : 0) + currentPan.x + centerCanvasX * currentZoom;
      const centerScreenY = (rect ? rect.top : 0) + currentPan.y + centerCanvasY * currentZoom;
      const initDist = Math.hypot(e.clientX - centerScreenX, e.clientY - centerScreenY);

      traceResizeStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        initScale: traceSettings.scale ?? 1,
        initDist: Math.max(10, initDist),
        centerScreenX,
        centerScreenY,
      };
    },
    [zoom, pan, zoomRef, panRef, traceSettings.offsetX, traceSettings.offsetY, traceSettings.scale, upm, containerRef]
  );

  const handleResetTracePosition = useCallback(() => {
    if (!onChangeTraceSettings) return;
    onChangeTraceSettings((prev) => ({
      ...prev,
      offsetX: 0,
      offsetY: 0,
      rotation: 0,
    }));
    showCanvasToast('下絵の位置・回転をリセットしました (X:0, Y:0, 0°)');
  }, [onChangeTraceSettings, showCanvasToast]);

  const handleResetTraceAll = useCallback(() => {
    if (!onChangeTraceSettings) return;
    // Same default scale rule for image and character underdrawings.
    const defaultScale = getDefaultTraceScale(traceSettings.text || activeChar || '');
    onChangeTraceSettings((prev) => ({
      ...prev,
      offsetX: 0,
      offsetY: 0,
      scale: defaultScale,
      rotation: 0,
    }));
    showCanvasToast(`下絵の位置・回転・サイズ(${Math.round(defaultScale * 100)}%)をリセットしました`);
  }, [onChangeTraceSettings, showCanvasToast, traceSettings.text, activeChar]);

  const handleTracePointerMove = useCallback(
    (e: React.PointerEvent): boolean => {
      if (
        (isDraggingTrace || isResizingTrace) &&
        tracePointerIdRef.current !== null &&
        e.pointerId !== tracePointerIdRef.current
      ) {
        return false;
      }
      if (isDraggingTrace && onChangeTraceSettings) {
        const liveZoom = Math.max(0.01, zoomRef?.current ?? zoom);
        const deltaX = (e.clientX - traceDragStartRef.current.clientX) / liveZoom;
        const deltaY = (e.clientY - traceDragStartRef.current.clientY) / liveZoom;
        pendingTraceUpdateRef.current = {
          type: 'drag',
          offsetX: Math.round(traceDragStartRef.current.initOffsetX + deltaX),
          offsetY: Math.round(traceDragStartRef.current.initOffsetY + deltaY),
        };
      } else if (isResizingTrace && onChangeTraceSettings) {
        const { centerScreenX, centerScreenY, initDist, initScale } = traceResizeStartRef.current;
        const currentDist = Math.hypot(e.clientX - centerScreenX, e.clientY - centerScreenY);
        const ratio = currentDist / initDist;
        const rawScale = initScale * ratio;
        const nextScale = Math.round(clampTraceScale(rawScale) * 100) / 100;
        pendingTraceUpdateRef.current = {
          type: 'resize',
          scale: nextScale,
        };
      } else {
        return false;
      }

      if (traceRafRef.current === null) {
        traceRafRef.current = requestAnimationFrame(() => {
          traceRafRef.current = null;
          const pending = pendingTraceUpdateRef.current;
          if (!pending || !onChangeTraceSettings) return;
          pendingTraceUpdateRef.current = null;
          if (pending.type === 'drag') {
            onChangeTraceSettings((prev) => ({
              ...prev,
              offsetX: pending.offsetX,
              offsetY: pending.offsetY,
            }));
          } else {
            onChangeTraceSettings((prev) => ({
              ...prev,
              scale: pending.scale,
            }));
          }
        });
      }
      return true;
    },
    [isDraggingTrace, isResizingTrace, onChangeTraceSettings, zoom, zoomRef]
  );

  const resetTraceDragState = useCallback((options?: { flush?: boolean }) => {
    const shouldFlush = options?.flush !== false;
    tracePointerIdRef.current = null;
    if (traceRafRef.current !== null) {
      cancelAnimationFrame(traceRafRef.current);
      traceRafRef.current = null;
    }
    if (shouldFlush && pendingTraceUpdateRef.current && onChangeTraceSettings) {
      const pending = pendingTraceUpdateRef.current;
      pendingTraceUpdateRef.current = null;
      if (pending.type === 'drag') {
        onChangeTraceSettings((prev) => ({
          ...prev,
          offsetX: pending.offsetX,
          offsetY: pending.offsetY,
        }));
      } else {
        onChangeTraceSettings((prev) => ({
          ...prev,
          scale: pending.scale,
        }));
      }
    } else {
      pendingTraceUpdateRef.current = null;
    }
    setIsDraggingTrace(false);
    setIsResizingTrace(false);
  }, [onChangeTraceSettings]);

  return {
    isDraggingTrace,
    isResizingTrace,
    handlePointerDownTraceImage,
    handlePointerDownTraceResize,
    handleResetTracePosition,
    handleResetTraceAll,
    handleTracePointerMove,
    resetTraceDragState,
  };
}
