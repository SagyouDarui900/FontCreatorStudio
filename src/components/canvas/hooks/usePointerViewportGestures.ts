import type React from 'react';
import { useCallback, useEffect, useRef } from 'react';
import type { Point } from '../../../types';
import {
  GpuSvgTransformState,
  commitGpuSvgGestureTransform,
  getGpuTransformGeneration,
  registerViewportRafCanceller,
  setSvgGesturingAttr,
  unregisterViewportRafCanceller,
} from './gpuSvgTransform';

export interface UsePointerViewportGesturesOptions {
  isPanning: boolean;
  marqueeSelection: { start: Point; current: Point } | null;
  canvasGroupRef?: React.RefObject<SVGGElement | null>;
  panRef: React.MutableRefObject<Point>;
  zoomRef: React.MutableRefObject<number>;
}

/**
 * Holds synchronous marquee / two-finger pinch gesture refs, rAF schedulers,
 * and direct SVG DOM GPU-transform commit helpers shared across pointer handlers.
 */
export function usePointerViewportGestures({
  isPanning,
  marqueeSelection,
  canvasGroupRef,
  panRef,
  zoomRef,
}: UsePointerViewportGesturesOptions) {
  const isPanningRef = useRef<boolean>(isPanning);
  isPanningRef.current = isPanning;

  const marqueeSelectionRef = useRef<{ start: Point; current: Point } | null>(marqueeSelection);
  const marqueeRafIdRef = useRef<number | null>(null);
  const pendingMarqueeRef = useRef<{ start: Point; current: Point } | null>(null);
  if (pendingMarqueeRef.current === null) {
    marqueeSelectionRef.current = marqueeSelection;
  }

  const cancelMarqueeRaf = useCallback(() => {
    if (marqueeRafIdRef.current !== null) {
      cancelAnimationFrame(marqueeRafIdRef.current);
      marqueeRafIdRef.current = null;
    }
    pendingMarqueeRef.current = null;
  }, []);

  const touchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pointerTypesRef = useRef<Map<number, string>>(new Map());
  const isTwoFingerGestureRef = useRef<boolean>(false);
  const activeTwoFingerIdsRef = useRef<[number, number] | null>(null);
  const twoFingerLastDistRef = useRef<number | null>(null);
  const twoFingerLastCenterRef = useRef<{ x: number; y: number } | null>(null);
  const twoFingerStartDistRef = useRef<number | null>(null);
  const twoFingerStartCenterRef = useRef<{ x: number; y: number } | null>(null);
  const twoFingerCooldownUntilRef = useRef<number>(0);
  const twoFingerCachedContainerRectRef = useRef<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  const pinchRafIdRef = useRef<number | null>(null);
  const pendingPinchUpdateRef = useRef<{ zoom: number; pan: Point } | null>(null);
  const pinchBaseRef = useRef<GpuSvgTransformState | null>(null);
  const pendingViewportGenerationRef = useRef<number>(getGpuTransformGeneration());
  const lastHandPanPanRef = useRef<Point | null>(null);

  useEffect(() => {
    const cancelDispatcherRaf = () => {
      if (pinchRafIdRef.current !== null) {
        cancelAnimationFrame(pinchRafIdRef.current);
        pinchRafIdRef.current = null;
      }
      pendingPinchUpdateRef.current = null;
    };
    registerViewportRafCanceller('dispatcher', cancelDispatcherRaf);
    return () => unregisterViewportRafCanceller('dispatcher', cancelDispatcherRaf);
  }, []);

  const setSvgGesturing = useCallback(
    (active: boolean) => {
      setSvgGesturingAttr(canvasGroupRef?.current?.ownerSVGElement, active);
    },
    [canvasGroupRef]
  );

  const commitDirectPinchToDom = useCallback(() => {
    if (pinchRafIdRef.current !== null) {
      cancelAnimationFrame(pinchRafIdRef.current);
      pinchRafIdRef.current = null;
    }
    pendingPinchUpdateRef.current = null;
    const g = canvasGroupRef?.current;
    if (g) {
      const curPan = panRef.current as { x: number; y: number };
      commitGpuSvgGestureTransform(g, zoomRef.current, curPan, pinchBaseRef);
    } else {
      commitGpuSvgGestureTransform(
        null,
        zoomRef.current,
        panRef.current as { x: number; y: number },
        pinchBaseRef
      );
    }
  }, [canvasGroupRef, panRef, zoomRef]);

  return {
    isPanningRef,
    marqueeSelectionRef,
    marqueeRafIdRef,
    pendingMarqueeRef,
    cancelMarqueeRaf,
    touchPointersRef,
    pointerTypesRef,
    isTwoFingerGestureRef,
    activeTwoFingerIdsRef,
    twoFingerLastDistRef,
    twoFingerLastCenterRef,
    twoFingerStartDistRef,
    twoFingerStartCenterRef,
    twoFingerCooldownUntilRef,
    twoFingerCachedContainerRectRef,
    pinchRafIdRef,
    pendingPinchUpdateRef,
    pinchBaseRef,
    pendingViewportGenerationRef,
    lastHandPanPanRef,
    setSvgGesturing,
    commitDirectPinchToDom,
  };
}
