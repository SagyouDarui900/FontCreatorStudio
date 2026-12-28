import { useEffect, useRef } from 'react';
import { Point, ToolMode, TraceSettings } from '../../../types';
import { computeWheelZoomTransform } from './viewportMath';
import { clampTraceScale } from '../traceOptions';
import { clampBrushWidth } from '../../../utils/presetData';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
import { setLiveViewport } from '../viewportStore';
import {
  setSvgGesturingAttr,
  clearSvgOverscan,
  endGpuGesture,
  getGpuTransformGeneration,
  beginDirectViewportGesture,
  endDirectViewportGesture,
  registerViewportRafCanceller,
  unregisterViewportRafCanceller,
  cancelViewportRaf,
} from './gpuSvgTransform';

export interface UseCanvasNativeGesturesProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  canvasGroupRef: React.RefObject<SVGGElement | null>;
  getContainerRectFast: () => { left: number; top: number; width: number; height: number } | null;
  upm: number;
  isAnyModalOpenRef: React.RefObject<boolean>;
  toolModeRef: React.RefObject<ToolMode>;
  traceEnabledRef?: React.RefObject<boolean>;
  brushWidthRef: React.RefObject<number>;
  eraserSizeRef: React.RefObject<number>;
  eraserModeRef?: React.RefObject<'stroke' | 'cut' | 'node'>;
  onChangeBrushWidthRef: React.RefObject<((w: number) => void) | undefined>;
  onChangeTraceSettingsRef: React.RefObject<React.Dispatch<React.SetStateAction<TraceSettings>> | undefined>;
  setEraserSize: React.Dispatch<React.SetStateAction<number>>;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  setPan: React.Dispatch<React.SetStateAction<Point>>;
  zoomRef: React.MutableRefObject<number>;
  panRef: React.MutableRefObject<Point>;
  clampPan: (p: Point, z: number) => Point;
  showCanvasToast: (msg: string, sub?: string) => void;
  setTouchLoupeState: React.Dispatch<React.SetStateAction<{ visible: boolean; screenX: number; screenY: number; canvasPos: Point | null }>>;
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

export function useCanvasNativeGestures({
  containerRef,
  canvasGroupRef,
  getContainerRectFast,
  upm,
  isAnyModalOpenRef,
  toolModeRef,
  traceEnabledRef,
  brushWidthRef,
  eraserSizeRef,
  eraserModeRef,
  onChangeBrushWidthRef,
  onChangeTraceSettingsRef,
  setEraserSize,
  setZoom,
  setPan,
  zoomRef,
  panRef,
  clampPan,
  showCanvasToast,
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
}: UseCanvasNativeGesturesProps) {
  // Wheel preferences (wheelBehavior / invertZoomDirection /
  // zoomSensitivity) are read through a ref so the native wheel listener
  // registered in the effect below always sees the current values without
  // re-registering the listener on every preferences change.
  const { preferences } = useUserPreferences();
  const wheelPrefsRef = useRef(preferences);
  wheelPrefsRef.current = preferences;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let wheelRafId: number | null = null;
    let wheelCommitTimer: ReturnType<typeof setTimeout> | null = null;
    let isWheelPanActive = false;
    let wheelGestureGeneration = getGpuTransformGeneration();

    const setSvgGesturing = (active: boolean) => {
      setSvgGesturingAttr(canvasGroupRef.current?.ownerSVGElement, active);
    };

    const stopWheelPan = () => {
      if (isWheelPanActive) {
        endDirectViewportGesture();
        isWheelPanActive = false;
      }
    };

    // Cancels the wheel rAF and its commit timer and drops the pending
    // wheel update. Registered so a pinch starting in the dispatcher (or
    // a React-driven viewport change via commitPendingGpuTransform) can
    // stop the wheel path instead of fighting it frame by frame.
    const cancelWheelRaf = () => {
      if (wheelRafId !== null) {
        cancelAnimationFrame(wheelRafId);
        wheelRafId = null;
      }
      if (wheelCommitTimer !== null) {
        clearTimeout(wheelCommitTimer);
        wheelCommitTimer = null;
      }
      stopWheelPan();
    };
    registerViewportRafCanceller('wheel', cancelWheelRaf);

    const syncGenerationIfInvalidated = () => {
      const currentGen = getGpuTransformGeneration();
      if (wheelGestureGeneration !== currentGen) {
        stopWheelPan();
        wheelGestureGeneration = currentGen;
        return true;
      }
      return false;
    };

    const applyDirectViewportTransform = () => {
      if (wheelGestureGeneration !== getGpuTransformGeneration()) {
        stopWheelPan();
        return;
      }
      const g = canvasGroupRef.current;
      if (!g) {
        stopWheelPan();
        setLiveViewport(zoomRef.current, panRef.current);
        setZoom(zoomRef.current);
        setPan(panRef.current);
        return;
      }
      setLiveViewport(zoomRef.current, panRef.current);
      g.setAttribute('transform', `translate(${panRef.current.x}, ${panRef.current.y}) scale(${zoomRef.current})`);
    };

    const commitWheelViewport = () => {
      wheelCommitTimer = null;
      if (wheelRafId !== null) {
        cancelAnimationFrame(wheelRafId);
        wheelRafId = null;
      }
      if (isTwoFingerGestureRef.current) {
        stopWheelPan();
        return;
      }
      if (wheelGestureGeneration !== getGpuTransformGeneration()) {
        stopWheelPan();
        return;
      }
      const g = canvasGroupRef.current;
      stopWheelPan();
      if (g) {
        g.setAttribute('transform', `translate(${panRef.current.x}, ${panRef.current.y}) scale(${zoomRef.current})`);
      }
      setLiveViewport(zoomRef.current, panRef.current);
      setZoom(zoomRef.current);
      setPan(panRef.current);
    };

    const scheduleWheelTransform = () => {
      if (wheelRafId === null) {
        wheelRafId = requestAnimationFrame(() => {
          wheelRafId = null;
          applyDirectViewportTransform();
        });
      }
      if (wheelCommitTimer !== null) {
        clearTimeout(wheelCommitTimer);
      }
      wheelCommitTimer = setTimeout(commitWheelViewport, 100);
    };

    const shouldBypassNativePreventDefault = (target: EventTarget | null) => {
      if (isAnyModalOpenRef.current) return true;
      if (target instanceof Element) {
        return Boolean(target.closest('[role="dialog"], [data-allow-native-scroll="true"]'));
      }
      return false;
    };

    const preventAll = (e: Event) => {
      if (shouldBypassNativePreventDefault(e.target)) return;
      if (e.cancelable) {
        e.preventDefault();
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (shouldBypassNativePreventDefault(e.target)) return;
      // Prevent browser native zoom & multi-touch gestures when touching canvas
      if (e.touches.length >= 2 && e.cancelable) {
        e.preventDefault();
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (shouldBypassNativePreventDefault(e.target)) return;
      // Inside canvas area, touches are strictly for drawing or 2-finger panning. Always prevent page scrolling/bouncing.
      if (e.cancelable) {
        e.preventDefault();
      }
    };

    let altWheelDeltaAccum = 0;
    let lastAltWheelAt = 0;
    let lastAltToastMsg = '';
    let lastAltToastAt = 0;
    let lastSyncedBrushWidth = brushWidthRef.current || 28;
    let optimisticBrushWidth = lastSyncedBrushWidth;
    const knownContainerPointerIds = new Set<number>();

    const handleContainerPointerDown = (e: PointerEvent) => {
      if (typeof e.pointerId === 'number') {
        knownContainerPointerIds.add(e.pointerId);
      }
    };

    const handleWheelNative = (e: WheelEvent) => {
      if (shouldBypassNativePreventDefault(e.target)) return;
      if (e.cancelable) {
        e.preventDefault();
      }

      if (isAnyModalOpenRef.current) return;
      const rect = getContainerRectFast();
      if (!rect) return;
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      let deltaX = e.deltaX;
      let deltaY = e.deltaY;
      if (e.deltaMode === 1) {
        deltaX *= 20;
        deltaY *= 20;
      } else if (e.deltaMode === 2) {
        deltaX *= 400;
        deltaY *= 400;
      }

      // 1. Trace Adjust Mode (when not holding Ctrl / Cmd and trace image is enabled)
      if (
        toolModeRef.current === 'trace_adjust' &&
        traceEnabledRef?.current !== false &&
        onChangeTraceSettingsRef.current &&
        !e.ctrlKey &&
        !e.metaKey
      ) {
        const delta = -Math.sign(deltaY) * 0.05;
        onChangeTraceSettingsRef.current((prev) => {
          const currentScale = prev.scale ?? 1;
          const nextScale = Math.round(clampTraceScale(currentScale + delta) * 100) / 100;
          return { ...prev, scale: nextScale };
        });
        return;
      }

      // 2. Alt + Wheel: Quick Brush / Eraser Size adjustment
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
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
        const sizeDelta = -Math.sign(altWheelDeltaAccum) * (e.shiftKey ? 10 : 2);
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
        return;
      }

      // A two-finger touch pinch owns the viewport gesture. The same physical
      // pinch also delivers ctrl+wheel events on Windows touchscreen laptops,
      // so the wheel path must not process them: it would mutate the same
      // zoom/pan refs and drive the same SVG transform with a different base,
      // fighting the pinch path frame by frame.
      if (isTwoFingerGestureRef.current && touchPointersRef.current.size >= 2) {
        return;
      }

      // wheelBehavior 'zoom' (CAD-style) swaps the plain-wheel and
      // Ctrl+wheel roles: plain wheel zooms and Ctrl+wheel pans. Shift
      // stays horizontal pan in both modes (handled below).
      const wantsZoom =
        wheelPrefsRef.current.wheelBehavior === 'zoom'
          ? !(e.ctrlKey || e.metaKey) && !e.shiftKey
          : e.ctrlKey || e.metaKey;

      if (wantsZoom && deltaY === 0) {
        return;
      }

      syncGenerationIfInvalidated();

      // A wheel starting now owns the viewport: stop a lingering pinch /
      // hand-pan rAF so it cannot rewrite <g> from its old target on the
      // next frame. (A genuine two-finger pinch already returned above.)
      cancelViewportRaf('dispatcher');

      if (!isWheelPanActive) {
        isWheelPanActive = true;
        beginDirectViewportGesture();
      }

      // 3. Wheel Zoom (flicker-free direct <g transform>)
      if (wantsZoom) {
        const prefs = wheelPrefsRef.current;
        const zoomDeltaY =
          (prefs.invertZoomDirection ? -deltaY : deltaY) * (prefs.zoomSensitivity ?? 1);
        const result = computeWheelZoomTransform({
          currentZoom: zoomRef.current,
          currentPan: panRef.current,
          deltaY: zoomDeltaY,
          mouseX,
          mouseY,
          upm,
          viewportWidth: rect.width,
          viewportHeight: rect.height,
          minZoom: prefs.minZoom,
          maxZoom: prefs.maxZoom,
        });
        zoomRef.current = result.zoom;
        panRef.current = result.pan;
        scheduleWheelTransform();
        return;
      }

      // 4. Shift + Wheel: Horizontal Scroll (Pan X)
      if (e.shiftKey) {
        const scrollAmount = Math.abs(deltaY) > Math.abs(deltaX) ? deltaY : deltaX;
        const nextPan = clampPan(
          {
            x: panRef.current.x - scrollAmount,
            y: panRef.current.y,
          },
          zoomRef.current
        );
        panRef.current = nextPan;
        scheduleWheelTransform();
        return;
      }

      // 5. Default Wheel (No modifier): Vertical Scroll (Pan Y) + Horizontal Scroll (deltaX)
      const nextPan = clampPan(
        {
          x: panRef.current.x - deltaX,
          y: panRef.current.y - deltaY,
        },
        zoomRef.current
      );
      panRef.current = nextPan;
      scheduleWheelTransform();
    };

    el.addEventListener('pointerdown', handleContainerPointerDown, { capture: true });
    el.addEventListener('gesturestart', preventAll, { passive: false });
    el.addEventListener('gesturechange', preventAll, { passive: false });
    el.addEventListener('gestureend', preventAll, { passive: false });
    el.addEventListener('touchstart', handleTouchStart, { passive: false });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('wheel', handleWheelNative, { passive: false });

    // Window level safety release: if finger, mouse, or pen is lifted outside canvas window or interrupted
    const handleWindowPointerUpOrCancel = (e: PointerEvent) => {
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

    window.addEventListener('pointerup', handleWindowPointerUpOrCancel);
    window.addEventListener('pointercancel', handleWindowPointerUpOrCancel);

    const canvasGroupEl = canvasGroupRef.current;

    return () => {
      unregisterViewportRafCanceller('wheel', cancelWheelRaf);
      if (wheelRafId !== null) cancelAnimationFrame(wheelRafId);
      if (wheelCommitTimer !== null) clearTimeout(wheelCommitTimer);
      stopWheelPan();
      clearSvgOverscan(canvasGroupEl?.ownerSVGElement);
      setSvgGesturing(false);
      el.removeEventListener('pointerdown', handleContainerPointerDown, { capture: true });
      el.removeEventListener('gesturestart', preventAll);
      el.removeEventListener('gesturechange', preventAll);
      el.removeEventListener('gestureend', preventAll);
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('wheel', handleWheelNative);
      window.removeEventListener('pointerup', handleWindowPointerUpOrCancel);
      window.removeEventListener('pointercancel', handleWindowPointerUpOrCancel);
    };
  }, [
    clampPan,
    showCanvasToast,
    containerRef,
    canvasGroupRef,
    getContainerRectFast,
    upm,
    isAnyModalOpenRef,
    toolModeRef,
    brushWidthRef,
    eraserSizeRef,
    eraserModeRef,
    onChangeBrushWidthRef,
    onChangeTraceSettingsRef,
    setEraserSize,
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
    traceEnabledRef,
  ]);
}
