import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Point } from '../../../types';
import { clampPanToViewport, MIN_CANVAS_ZOOM, MAX_CANVAS_ZOOM } from './viewportMath';
import { setLiveViewport, clearLiveViewport, getLiveViewport } from '../viewportStore';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
import {
  isGpuGestureActive,
  isGpuCssTransformActive,
  isDirectViewportGestureActive,
  invalidateGpuCssGesture,
  invalidateDirectViewportGesture,
  clearSvgOverscan,
  setSvgGesturingAttr,
  cancelAllViewportRafs,
} from './gpuSvgTransform';

interface UseCanvasViewportOptions {
  upm: number;
  showRulers?: boolean;
  canvasGroupRef?: React.RefObject<SVGGElement | null>;
}

const RULER_BAR_SIZE = 28;

export function useCanvasViewport({ upm, showRulers = true, canvasGroupRef }: UseCanvasViewportOptions) {
  const { preferences } = useUserPreferences();
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const containerRectRef = useRef<DOMRect | null>(null);
  const containerDimensionsRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });

  const [zoom, setZoomState] = useState<number>(0.55);
  const [pan, setPanState] = useState<Point>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState<boolean>(false);
  // Ref mirror of isPanning for the resize effects below, which are
  // registered once and must see the current hand-pan state.
  const isPanningRef = useRef<boolean>(isPanning);
  isPanningRef.current = isPanning;
  const panStartRef = useRef<Point>({ x: 0, y: 0 });
  const hasUserAdjustedRef = useRef<boolean>(false);
  const lastAutoFitViewportRef = useRef<{ zoom: number; pan: Point } | null>(null);

  const setZoom: React.Dispatch<React.SetStateAction<number>> = useCallback((value) => {
    hasUserAdjustedRef.current = true;
    setZoomState(value);
  }, []);

  const setPan: React.Dispatch<React.SetStateAction<Point>> = useCallback((value) => {
    hasUserAdjustedRef.current = true;
    setPanState(value);
  }, []);

  const zoomRef = useRef<number>(zoom);
  // During a GPU gesture (wheel / pinch) the refs hold the in-progress target
  // zoom/pan while React state still holds the pre-gesture values; the gesture
  // commits them via setZoom/setPan when it ends. A re-render in between
  // (toast, hover, status bar, ...) must not reset the refs to the stale
  // React state, or the gesture's accumulated zoom is lost at commit time and
  // the canvas snaps back to the pre-gesture zoom.
  if (!isGpuGestureActive()) {
    zoomRef.current = zoom;
  }

  const panRef = useRef<Point>(pan);
  if (!isGpuGestureActive() && !isPanning) {
    panRef.current = pan;
  }

  const showRulersRef = useRef<boolean>(showRulers);
  showRulersRef.current = showRulers;

  useEffect(() => {
    setLiveViewport(zoom, pan);
  }, [zoom, pan]);

  // Initialize the live viewport store synchronously on first render so
  // subscribed layers read the correct zoom/pan before the first paint and
  // never need a zoom/pan prop fallback. Idempotent: only writes while the
  // store is empty (fresh mount); the values are the current React state,
  // so a discarded concurrent render leaves exactly what the next render
  // would produce. Later renders are synced by the [zoom, pan] effect above.
  if (getLiveViewport() === null) {
    setLiveViewport(zoom, pan);
  }

  useEffect(() => {
    return () => {
      clearLiveViewport();
    };
  }, []);

  const invalidateContainerRect = useCallback(() => {
    containerRectRef.current = null;
  }, []);

  const getContainerRectFast = useCallback((): { left: number; top: number; width: number; height: number } | null => {
    if (containerRectRef.current) {
      return containerRectRef.current;
    }
    if (!containerRef.current) return null;
    const rect = containerRef.current.getBoundingClientRect();
    containerRectRef.current = rect;
    if (rect.width > 0 && rect.height > 0) {
      containerDimensionsRef.current = { width: rect.width, height: rect.height };
    }
    return rect;
  }, []);

  // Boundary Clamping for Viewport Panning (uses cached dimensions to avoid forced reflows during 60-120fps pinch/pan)
  const clampPan = useCallback(
    (p: Point, currentZoom: number): Point => {
      let cWidth = containerDimensionsRef.current.width;
      let cHeight = containerDimensionsRef.current.height;
      if (cWidth <= 0 || cHeight <= 0) {
        const rect = getContainerRectFast();
        if (!rect) return p;
        cWidth = rect.width;
        cHeight = rect.height;
      }
      return clampPanToViewport(p, currentZoom, upm, cWidth, cHeight);
    },
    [upm, getContainerRectFast]
  );

  // Commits any in-flight GPU gesture transform to the <g> before a
  // React-driven viewport change (zoom button, fit/100%). During a gesture
  // the <g> holds the pre-gesture base while the delta lives in the svg CSS
  // transform; changing zoom/pan via React state without committing first
  // would leave the stale delta composed on top of the new <g> (doubled zoom
  // until the gesture's commit timer fires). Each in-flight gesture kind is
  // invalidated on its own (finding 29): ending a wheel must not bump the
  // generation or clear the pinch count of a concurrently running pinch,
  // and vice versa.
  const commitPendingGpuTransform = useCallback(() => {
    const g = canvasGroupRef?.current;
    if (!g) return;
    const cssActive = isGpuCssTransformActive();
    const directActive = isDirectViewportGestureActive();
    if (!cssActive && !directActive) return;
    // Stop the wheel / pinch / hand-pan rAFs first and drop their queued
    // updates: without this a stale frame fires after the commit and
    // rewrites <g> (and the live viewport) from the pre-reset target.
    cancelAllViewportRafs();
    const svgEl = g.ownerSVGElement;
    if (svgEl) {
      svgEl.style.transform = '';
      clearSvgOverscan(svgEl);
      setSvgGesturingAttr(svgEl, false);
    }
    g.setAttribute('transform', `translate(${panRef.current.x}, ${panRef.current.y}) scale(${zoomRef.current})`);
    if (cssActive) invalidateGpuCssGesture();
    if (directActive) invalidateDirectViewportGesture();
  }, [canvasGroupRef]);

  // Auto-center canvas on initial mount, resize, or drawer toggle with optimal zoom
  const resetView = useCallback(
    (mode?: 'fit' | 'width' | '100%', explicitW?: number, explicitH?: number, isAutoStartup = false) => {
      commitPendingGpuTransform();
      const targetMode = mode ?? prefsRef.current.startupZoomMode ?? 'fit';
      const minZ = prefsRef.current.minZoom ?? MIN_CANVAS_ZOOM;
      const maxZ = prefsRef.current.maxZoom ?? MAX_CANVAS_ZOOM;

      let cWidth = explicitW && explicitW > 0 ? explicitW : 0;
      let cHeight = explicitH && explicitH > 0 ? explicitH : 0;

      if (cWidth <= 0 || cHeight <= 0) {
        if (containerRef.current) {
          const rect = containerRef.current.getBoundingClientRect();
          containerRectRef.current = rect;
          if (rect.width > 0) cWidth = rect.width;
          if (rect.height > 0) cHeight = rect.height;
        }
      }

      // Safe fallback if measured in an unlaid-out iframe container
      if (cWidth <= 0) {
        cWidth = containerRef.current?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 800) || 800;
      }
      if (cHeight <= 0) {
        cHeight = containerRef.current?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight - 100 : 600) || 600;
      }

      if (cWidth > 0 && cHeight > 0) {
        containerDimensionsRef.current = { width: cWidth, height: cHeight };
      }

      const rulerInset = showRulersRef.current ? RULER_BAR_SIZE : 0;
      const availW = Math.max(120, cWidth - rulerInset);
      const availH = Math.max(120, cHeight - rulerInset);

      if (targetMode === '100%') {
        hasUserAdjustedRef.current = !isAutoStartup;
        const unitZoom = Math.max(minZ, Math.min(maxZ, 1.0));
        const nextPan = {
          x: Math.round(rulerInset + (availW - upm * unitZoom) / 2),
          y: Math.round(rulerInset + (availH - upm * unitZoom) / 2),
        };
        zoomRef.current = unitZoom;
        panRef.current = nextPan;
        if (isAutoStartup) {
          lastAutoFitViewportRef.current = { zoom: unitZoom, pan: nextPan };
        }
        setLiveViewport(unitZoom, nextPan);
        setZoomState((prev) => (prev === unitZoom ? prev : unitZoom));
        setPanState((prev) => (prev.x === nextPan.x && prev.y === nextPan.y ? prev : nextPan));
        return;
      }

      if (targetMode === 'width') {
        hasUserAdjustedRef.current = !isAutoStartup;
        const margin = cWidth < 640 ? 16 : 36;
        const widthZoom = Math.max(minZ, Math.min(Math.min(3.5, maxZ), (availW - margin) / upm));
        const nextPan = {
          x: Math.round(rulerInset + (availW - upm * widthZoom) / 2),
          y: Math.round(rulerInset + Math.max(16, (availH - upm * widthZoom) / 2)),
        };
        zoomRef.current = widthZoom;
        panRef.current = nextPan;
        if (isAutoStartup) {
          lastAutoFitViewportRef.current = { zoom: widthZoom, pan: nextPan };
        }
        setLiveViewport(widthZoom, nextPan);
        setZoomState((prev) => (prev === widthZoom ? prev : widthZoom));
        setPanState((prev) => (prev.x === nextPan.x && prev.y === nextPan.y ? prev : nextPan));
        return;
      }

      // Default 'fit': center in the non-ruler viewport area with comfortable margin
      hasUserAdjustedRef.current = false;
      const margin =
        cWidth < 640
          ? prefsRef.current.fitPaddingCompact ?? 20
          : prefsRef.current.fitPaddingWide ?? 44;
      const idealZoom = Math.min(
        Math.max(minZ, (availW - margin) / upm),
        Math.max(minZ, (availH - margin) / upm)
      );
      const clampedZoom = Math.max(minZ, Math.min(Math.min(3.5, maxZ), idealZoom));
      const nextPan = {
        x: Math.round(rulerInset + (availW - upm * clampedZoom) / 2),
        y: Math.round(rulerInset + (availH - upm * clampedZoom) / 2),
      };
      zoomRef.current = clampedZoom;
      panRef.current = nextPan;
      lastAutoFitViewportRef.current = { zoom: clampedZoom, pan: nextPan };
      setLiveViewport(clampedZoom, nextPan);
      setZoomState((prev) => (prev === clampedZoom ? prev : clampedZoom));
      setPanState((prev) => (prev.x === nextPan.x && prev.y === nextPan.y ? prev : nextPan));
    },
    [upm, commitPendingGpuTransform]
  );

  // Smooth centered zoom step helper
  const handleZoomStep = useCallback(
    (factor: number) => {
      if (!Number.isFinite(factor) || factor <= 0) return;
      commitPendingGpuTransform();
      const rect = getContainerRectFast();
      if (!rect) return;
      hasUserAdjustedRef.current = true;
      const centerX = rect.width / 2;
      const centerY = rect.height / 2;
      const minZ = prefsRef.current.minZoom ?? MIN_CANVAS_ZOOM;
      const maxZ = prefsRef.current.maxZoom ?? MAX_CANVAS_ZOOM;
      const prevZoom = Number.isFinite(zoomRef.current) && zoomRef.current > 0 ? zoomRef.current : 1;
      const nextZoom = Math.max(minZ, Math.min(maxZ, prevZoom * factor));
      const scale = nextZoom / prevZoom;
      const prevPan = panRef.current;
      const nextPan = clampPan(
        {
          x: centerX - (centerX - prevPan.x) * scale,
          y: centerY - (centerY - prevPan.y) * scale,
        },
        nextZoom
      );
      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      setLiveViewport(nextZoom, nextPan);
      setZoomState(nextZoom);
      setPanState(nextPan);
    },
    [clampPan, getContainerRectFast, commitPendingGpuTransform]
  );

  // Screen to Canvas Coordinates Converter (uses cached rect during active gestures)
  const screenToCanvas = useCallback((clientX: number, clientY: number): Point => {
    const rect = getContainerRectFast();
    if (!rect) return { x: 0, y: 0 };
    const currentZoom = zoomRef.current || 1;
    const currentPan = panRef.current || { x: 0, y: 0 };
    const x = (clientX - rect.left - currentPan.x) / currentZoom;
    const y = (clientY - rect.top - currentPan.y) / currentZoom;
    return { x, y };
  }, [getContainerRectFast]);

  // Canvas to Screen Coordinates Converter
  const canvasToScreen = useCallback((canvasX: number, canvasY: number): Point => {
    const rect = getContainerRectFast();
    if (!rect) return { x: 0, y: 0 };
    const currentZoom = zoomRef.current || 1;
    const currentPan = panRef.current || { x: 0, y: 0 };
    return {
      x: rect.left + currentPan.x + canvasX * currentZoom,
      y: rect.top + currentPan.y + canvasY * currentZoom,
    };
  }, [getContainerRectFast]);

  // Invalidate cached container rect on window resize/orientation change or scrolling.
  // A5: a resize keeps the current zoom and pan. Fit is only applied when
  // the container has no size yet (initial layout); the initial mount
  // effect below handles the first fit.
  useEffect(() => {
    // Retry timer for a window resize that arrived during a pinch (finding
    // 16). Kept in the effect closure; cleared on unmount below.
    let windowResizeRetryTimer: ReturnType<typeof setTimeout> | null = null;
    const handleInvalidateContainerRect = () => {
      containerRectRef.current = null;
    };
    const handleWindowResize = () => {
      containerRectRef.current = null;
      if (containerRef.current) {
        // A pinch holds the viewport in its GPU CSS state; fitting or
        // clamping now would fight the gesture's base, so defer until
        // it ends and re-clamp then (finding 16). A plain wheel gesture
        // writes panRef directly, so the clamp below is safe while one
        // is in flight and needs no deferral (finding 29).
        if (isGpuCssTransformActive()) {
          scheduleWindowResizeRetry();
          return;
        }
        const rect = containerRef.current.getBoundingClientRect();
        containerRectRef.current = rect;
        if (rect.width > 0 && rect.height > 0) {
          containerDimensionsRef.current = { width: rect.width, height: rect.height };
          if (!hasUserAdjustedRef.current) {
            resetView(prefsRef.current.startupZoomMode, rect.width, rect.height, true);
          } else {
            const clamped = clampPan(panRef.current, zoomRef.current);
            if (clamped.x !== panRef.current.x || clamped.y !== panRef.current.y) {
              panRef.current = clamped;
              setLiveViewport(zoomRef.current, clamped);
              // During a wheel / hand-pan gesture the refs hold the
              // in-progress target and the gesture's own commit applies
              // them to React state, so do not call setPanState here:
              // it would re-render the whole canvas mid-gesture. When
              // no gesture is active, the state update is needed, or
              // the next render would reset panRef from stale state.
              if (!isGpuGestureActive() && !isPanningRef.current) {
                setPanState(clamped);
              }
            }
          }
        } else {
          resetView(prefsRef.current.startupZoomMode, rect.width, rect.height, true);
        }
      }
    };
    // Re-runs the resize handling once the pinch ends. Bounded (25 x
    // 120ms): if the gesture outlasts the window, the resize is dropped
    // rather than retried forever.
    function scheduleWindowResizeRetry() {
      if (windowResizeRetryTimer !== null) return;
      let attempts = 0;
      const tick = () => {
        windowResizeRetryTimer = null;
        if (isGpuCssTransformActive()) {
          attempts++;
          if (attempts < 25) {
            windowResizeRetryTimer = setTimeout(tick, 120);
          }
          return;
        }
        handleWindowResize();
      };
      windowResizeRetryTimer = setTimeout(tick, 120);
    }
    window.addEventListener('resize', handleWindowResize);
    window.addEventListener('scroll', handleInvalidateContainerRect, { capture: true, passive: true });
    return () => {
      window.removeEventListener('resize', handleWindowResize);
      window.removeEventListener('scroll', handleInvalidateContainerRect, { capture: true });
      if (windowResizeRetryTimer !== null) {
        clearTimeout(windowResizeRetryTimer);
      }
    };
  }, [resetView, clampPan]);

  // Auto-recenter and fit canvas whenever project UPM (canvas size) changes
  const prevUpmRef = useRef<number>(upm);
  useEffect(() => {
    if (prevUpmRef.current !== upm) {
      prevUpmRef.current = upm;
      resetView(prefsRef.current.startupZoomMode, undefined, undefined, true);
    }
  }, [upm, resetView]);

  // Auto-fit on initial mount with rAF and timeouts to handle iframe layout delays,
  // without overwriting early user zoom/pan adjustments.
  useEffect(() => {
    const shouldAutoFitOnMount = () => {
      if (hasUserAdjustedRef.current || isGpuGestureActive()) return false;
      const lastFit = lastAutoFitViewportRef.current;
      if (
        lastFit &&
        (Math.abs(zoomRef.current - lastFit.zoom) > 1e-4 ||
          Math.abs(panRef.current.x - lastFit.pan.x) > 0.5 ||
          Math.abs(panRef.current.y - lastFit.pan.y) > 0.5)
      ) {
        return false;
      }
      return true;
    };

    if (shouldAutoFitOnMount()) {
      resetView(prefsRef.current.startupZoomMode, undefined, undefined, true);
    }
    const rafId = requestAnimationFrame(() => {
      if (shouldAutoFitOnMount()) resetView(prefsRef.current.startupZoomMode, undefined, undefined, true);
    });
    const t1 = setTimeout(() => {
      if (shouldAutoFitOnMount()) resetView(prefsRef.current.startupZoomMode, undefined, undefined, true);
    }, 60);
    const t2 = setTimeout(() => {
      if (shouldAutoFitOnMount()) resetView(prefsRef.current.startupZoomMode, undefined, undefined, true);
    }, 240);
    // If a gesture was in flight for all three attempts above, the fit
    // never ran and would never be retried. Keep polling while a gesture
    // is active so the mount fit still happens once it ends (finding 29).
    // Bounded (100 x 100ms); stops at once when the fit is no longer
    // wanted for another reason (user adjusted, fit already applied).
    let mountFitRetries = 0;
    const mountFitRetryId = window.setInterval(() => {
      if (shouldAutoFitOnMount()) {
        resetView(prefsRef.current.startupZoomMode, undefined, undefined, true);
        window.clearInterval(mountFitRetryId);
        return;
      }
      mountFitRetries++;
      if (mountFitRetries >= 100 || !isGpuGestureActive()) {
        window.clearInterval(mountFitRetryId);
      }
    }, 100);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(t1);
      clearTimeout(t2);
      window.clearInterval(mountFitRetryId);
    };
  }, [resetView]);

  // ResizeObserver to adapt cleanly when sidebar drawers slide open or close, or orientation changes
  useEffect(() => {
    if (!containerRef.current) return;
    const ro = new ResizeObserver((entries) => {
      containerRectRef.current = null;
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          const prev = containerDimensionsRef.current;
          const sizeChanged = Math.abs(prev.width - width) > 1 || Math.abs(prev.height - height) > 1;
          containerDimensionsRef.current = { width, height };
          // Re-fit when container gets its first layout OR changes size before
          // the user manually pans/zooms (e.g. sidebar drawer opening on mount).
          // Only a GPU CSS gesture (pinch) blocks this: a plain wheel gesture
          // writes panRef directly, so fitting / clamping during one is safe
          // and a resize that arrived mid-wheel must not wait for the next
          // size change to be clamped (finding 29).
          if (!isGpuCssTransformActive() && (prev.width === 0 || prev.height === 0 || (!hasUserAdjustedRef.current && sizeChanged))) {
            resetView(prefsRef.current.startupZoomMode, width, height, true);
          } else if (!isGpuCssTransformActive()) {
            const clamped = clampPan(panRef.current, zoomRef.current);
            if (clamped.x !== panRef.current.x || clamped.y !== panRef.current.y) {
              panRef.current = clamped;
              setLiveViewport(zoomRef.current, clamped);
              // Same gesture deferral as the window-resize path above:
              // the clamp is already visible through panRef / the live
              // viewport, and the gesture commit applies it to React
              // state when it ends.
              if (!isGpuGestureActive() && !isPanningRef.current) {
                setPanState(clamped);
              }
            }
          }
        }
      }
    });
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, [resetView, clampPan]);

  return {
    containerRef,
    containerRectRef,
    containerDimensionsRef,
    getContainerRectFast,
    invalidateContainerRect,
    zoom,
    setZoom,
    zoomRef,
    pan,
    setPan,
    panRef,
    panStartRef,
    isPanning,
    setIsPanning,
    clampPan,
    resetView,
    handleZoomStep,
    screenToCanvas,
    canvasToScreen,
  };
}
