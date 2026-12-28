import { useCallback, useRef } from 'react';
import type { Point } from '../../../types';
import { getHoverCanvasPos, setHoverCanvasPos } from '../hoverStore';
import { setPenMousePos } from '../penMouseStore';

interface UsePointerThrottledStoresOptions {
  setLiveStylusPressure: (val: number) => void;
}

/**
 * Batches high-frequency pointermove updates (live stylus pressure, hover
 * crosshair position, and pen rubber-band cursor) to at most once per
 * animation frame via rAF, avoiding per-event React re-renders.
 */
export function usePointerThrottledStores({
  setLiveStylusPressure,
}: UsePointerThrottledStoresOptions) {
  const lastPressureValRef = useRef<number | null>(null);
  const pressureRafIdRef = useRef<number | null>(null);
  const pendingPressureValRef = useRef<number | null>(null);

  const updateLivePressureThrottled = useCallback(
    (val: number) => {
      lastPressureValRef.current = val;
      pendingPressureValRef.current = val;
      if (pressureRafIdRef.current === null) {
        pressureRafIdRef.current = requestAnimationFrame(() => {
          pressureRafIdRef.current = null;
          if (pendingPressureValRef.current !== null) {
            setLiveStylusPressure(pendingPressureValRef.current);
          }
        });
      }
    },
    [setLiveStylusPressure]
  );

  const hoverCanvasPosRef = useRef<Point | null>(getHoverCanvasPos());
  const hoverRafIdRef = useRef<number | null>(null);
  const pendingHoverPosRef = useRef<Point | null>(null);

  const clearHoverPos = useCallback(() => {
    if (hoverRafIdRef.current !== null) {
      cancelAnimationFrame(hoverRafIdRef.current);
      hoverRafIdRef.current = null;
    }
    pendingHoverPosRef.current = null;
    hoverCanvasPosRef.current = null;
    setHoverCanvasPos(null);
  }, []);

  const pendingPenMousePosRef = useRef<Point | null>(null);
  const penMouseRafIdRef = useRef<number | null>(null);

  const schedulePenMousePos = useCallback((pos: Point | null) => {
    pendingPenMousePosRef.current = pos;
    if (penMouseRafIdRef.current === null) {
      penMouseRafIdRef.current = requestAnimationFrame(() => {
        penMouseRafIdRef.current = null;
        setPenMousePos(pendingPenMousePosRef.current);
      });
    }
  }, []);

  const cancelScheduledPenMousePos = useCallback(() => {
    if (penMouseRafIdRef.current !== null) {
      cancelAnimationFrame(penMouseRafIdRef.current);
      penMouseRafIdRef.current = null;
    }
    pendingPenMousePosRef.current = null;
  }, []);

  const updateHoverPos = useCallback((pos: Point) => {
    const currentHover = pendingHoverPosRef.current ?? hoverCanvasPosRef.current;
    if (
      !currentHover ||
      Math.abs(currentHover.x - pos.x) > 0.5 ||
      Math.abs(currentHover.y - pos.y) > 0.5
    ) {
      pendingHoverPosRef.current = pos;
      if (hoverRafIdRef.current === null) {
        hoverRafIdRef.current = requestAnimationFrame(() => {
          hoverRafIdRef.current = null;
          hoverCanvasPosRef.current = pendingHoverPosRef.current;
          setHoverCanvasPos(pendingHoverPosRef.current);
        });
      }
    }
  }, []);

  return {
    lastPressureValRef,
    pressureRafIdRef,
    pendingPressureValRef,
    updateLivePressureThrottled,
    hoverCanvasPosRef,
    hoverRafIdRef,
    pendingHoverPosRef,
    clearHoverPos,
    pendingPenMousePosRef,
    penMouseRafIdRef,
    schedulePenMousePos,
    cancelScheduledPenMousePos,
    updateHoverPos,
  };
}
