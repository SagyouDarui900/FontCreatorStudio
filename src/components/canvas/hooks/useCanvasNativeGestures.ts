import { useEffect } from 'react';
import { Point, ToolMode, TraceSettings } from '../../../types';
import { computeWheelZoomTransform } from './viewportMath';
import { clampTraceScale } from '../traceOptions';
import { clampBrushWidth } from '../../../utils/presetData';
import { setLiveViewport, setLiveRulerViewport } from '../viewportStore';
import {
  GpuSvgTransformState,
  setSvgGesturingAttr,
  clearSvgOverscan,
  beginGpuSvgGestureTransform,
  applyGpuSvgGestureTransform,
  commitGpuSvgGestureTransform,
  endGpuGesture,
  getGpuTransformGeneration,
  beginPendingWheelZoom,
  endPendingWheelZoom,
  beginDirectViewportGesture,
  endDirectViewportGesture,
} from './gpuSvgTransform';

export interface UseCanvasNativeGesturesProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  canvasGroupRef: React.RefObject<SVGGElement | null>;
  getContainerRectFast: () => { left: number; top: number; width: number; height: number } | null;
  upm: number;
  isAnyModalOpenRef: React.RefObject<boolean>;
  toolModeRef: React.RefObject<ToolMode>;
  brushWidthRef: React.RefObject<number>;
  eraserSizeRef: React.RefObject<number>;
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
}

export function useCanvasNativeGestures({
  containerRef,
  canvasGroupRef,
  getContainerRectFast,
  upm,
  isAnyModalOpenRef,
  toolModeRef,
  brushWidthRef,
  eraserSizeRef,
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
}: UseCanvasNativeGesturesProps) {
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let wheelRafId: number | null = null;
    let wheelCommitTimer: ReturnType<typeof setTimeout> | null = null;
    let wheelPendingBase: { zoom: number; pan: Point; vw: number; vh: number } | null = null;
    let isWheelPanActive = false;
    let hasPendingWheelZoom = false;
    let wheelGestureGeneration = getGpuTransformGeneration();
    const wheelGpuStateRef: { current: GpuSvgTransformState | null } = { current: null };

    const setSvgGesturing = (active: boolean) => {
      setSvgGesturingAttr(canvasGroupRef.current?.ownerSVGElement, active);
    };

    const clearPendingWheelZoom = () => {
      if (hasPendingWheelZoom) {
        endPendingWheelZoom();
        hasPendingWheelZoom = false;
      }
      wheelPendingBase = null;
    };

    const stopWheelPan = () => {
      if (isWheelPanActive) {
        endDirectViewportGesture();
        isWheelPanActive = false;
      }
    };

    const syncGenerationIfInvalidated = () => {
      const currentGen = getGpuTransformGeneration();
      if (wheelGestureGeneration !== currentGen) {
        wheelGpuStateRef.current = null;
        clearPendingWheelZoom();
        stopWheelPan();
        wheelGestureGeneration = currentGen;
        return true;
      }
      return false;
    };

    const applyDirectViewportTransform = () => {
      if (wheelGestureGeneration !== getGpuTransformGeneration()) {
        wheelGpuStateRef.current = null;
        clearPendingWheelZoom();
        stopWheelPan();
        return;
      }
      const g = canvasGroupRef.current;
      if (!g) {
        clearPendingWheelZoom();
        stopWheelPan();
        setLiveViewport(zoomRef.current, panRef.current);
        setZoom(zoomRef.current);
        setPan(panRef.current);
        return;
      }
      setLiveRulerViewport(zoomRef.current, panRef.current);
      if (isWheelPanActive) {
        // Plain mouse wheel / trackpad scroll updates <g transform> directly
        // without expanding <svg> bounds/viewBox or toggling data-gesturing,
        // eliminating GPU layer reallocation & reticle/antialiasing flicker.
        g.setAttribute('transform', `translate(${panRef.current.x}, ${panRef.current.y}) scale(${zoomRef.current})`);
        return;
      }
      if (!wheelGpuStateRef.current) {
        const fallbackRect = getContainerRectFast();
        const base = wheelPendingBase ?? {
          zoom: zoomRef.current,
          pan: { x: panRef.current.x, y: panRef.current.y },
          vw: fallbackRect?.width || 0,
          vh: fallbackRect?.height || 0,
        };
        clearPendingWheelZoom();
        beginGpuSvgGestureTransform(g, base.zoom, base.pan, base.vw, base.vh, wheelGpuStateRef, false);
      } else {
        clearPendingWheelZoom();
      }
      const rect = getContainerRectFast();
      applyGpuSvgGestureTransform({
        g,
        targetZoom: zoomRef.current,
        targetPan: panRef.current,
        vw: rect?.width || wheelGpuStateRef.current?.vw || 0,
        vh: rect?.height || wheelGpuStateRef.current?.vh || 0,
        stateRef: wheelGpuStateRef,
        enableGesturingAttr: false,
      });
    };

    const commitWheelViewport = () => {
      wheelCommitTimer = null;
      if (wheelRafId !== null) {
        cancelAnimationFrame(wheelRafId);
        wheelRafId = null;
      }
      if (isTwoFingerGestureRef.current) {
        // The pinch owns the viewport now; discard the wheel's GPU state.
        // Only end the count when the wheel actually had a state (its rAF
        // may have been cancelled before begin ran); the pinch's own count
        // must stay untouched.
        if (wheelGpuStateRef.current) {
          endGpuGesture();
        }
        clearPendingWheelZoom();
        stopWheelPan();
        wheelGpuStateRef.current = null;
        return;
      }
      if (wheelGestureGeneration !== getGpuTransformGeneration()) {
        // React-driven viewport change (zoom button, fit/100%) already
        // committed & invalidated this gesture; do not overwrite its target.
        wheelGpuStateRef.current = null;
        clearPendingWheelZoom();
        stopWheelPan();
        return;
      }
      const g = canvasGroupRef.current;
      if (isWheelPanActive) {
        stopWheelPan();
        if (g) {
          g.setAttribute('transform', `translate(${panRef.current.x}, ${panRef.current.y}) scale(${zoomRef.current})`);
        }
      } else {
        clearPendingWheelZoom();
        if (g) {
          commitGpuSvgGestureTransform(g, zoomRef.current, panRef.current, wheelGpuStateRef);
        } else {
          wheelGpuStateRef.current = null;
        }
        setSvgGesturing(false);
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

      // 1. Trace Adjust Mode (when not holding Ctrl / Cmd)
      if (toolModeRef.current === 'trace_adjust' && onChangeTraceSettingsRef.current && !e.ctrlKey && !e.metaKey) {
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
        if (now - lastAltWheelAt > 300) {
          altWheelDeltaAccum = 0;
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
          setEraserSize((prev) => {
            const next = Math.max(8, Math.min(160, prev + sizeDelta));
            emitAltToast(`消しゴムサイズ: ${next}px`);
            return next;
          });
        } else {
          if (onChangeBrushWidthRef.current) {
            const currentW = brushWidthRef.current || 28;
            const nextW = clampBrushWidth(currentW + sizeDelta);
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

      syncGenerationIfInvalidated();

      // 3. Ctrl / Cmd + Wheel (including Trackpad two-finger pinch): Smooth GPU-batched Zoom
      if (e.ctrlKey || e.metaKey) {
        if (isWheelPanActive) {
          if (wheelRafId !== null) {
            cancelAnimationFrame(wheelRafId);
            wheelRafId = null;
          }
          stopWheelPan();
          const g = canvasGroupRef.current;
          if (g) {
            g.setAttribute('transform', `translate(${panRef.current.x}, ${panRef.current.y}) scale(${zoomRef.current})`);
          }
          setLiveViewport(zoomRef.current, panRef.current);
          setPan(panRef.current);
        }

        // Capture pre-gesture viewport before mutating refs for GPU CSS delta transform
        if (!wheelGpuStateRef.current && !wheelPendingBase) {
          wheelPendingBase = {
            zoom: zoomRef.current,
            pan: { x: panRef.current.x, y: panRef.current.y },
            vw: rect.width,
            vh: rect.height,
          };
          if (!hasPendingWheelZoom) {
            hasPendingWheelZoom = true;
            beginPendingWheelZoom();
          }
        }

        const result = computeWheelZoomTransform({
          currentZoom: zoomRef.current,
          currentPan: panRef.current,
          deltaY,
          mouseX,
          mouseY,
          upm,
          viewportWidth: rect.width,
          viewportHeight: rect.height,
        });
        zoomRef.current = result.zoom;
        panRef.current = result.pan;
        scheduleWheelTransform();
        return;
      }

      // Transition cleanly from an active Ctrl+Wheel GPU zoom to plain wheel pan
      if (wheelGpuStateRef.current || hasPendingWheelZoom) {
        if (wheelRafId !== null) {
          cancelAnimationFrame(wheelRafId);
          wheelRafId = null;
        }
        clearPendingWheelZoom();
        if (wheelGpuStateRef.current) {
          if (wheelGpuStateRef.current.generation === getGpuTransformGeneration() && canvasGroupRef.current) {
            commitGpuSvgGestureTransform(canvasGroupRef.current, zoomRef.current, panRef.current, wheelGpuStateRef);
          } else {
            wheelGpuStateRef.current = null;
          }
        }
        setSvgGesturing(false);
        setLiveViewport(zoomRef.current, panRef.current);
        setZoom(zoomRef.current);
        setPan(panRef.current);
      }

      if (!isWheelPanActive) {
        isWheelPanActive = true;
        beginDirectViewportGesture();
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
      setTouchLoupeState((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      if (e.type === 'pointercancel' && isErasingRef.current) {
        resetEraserVisuals();
      }
      if (e.pointerType === 'touch') {
        touchPointersRef.current.delete(e.pointerId);
        pointerTypesRef.current.delete(e.pointerId);
        if (touchPointersRef.current.size === 0) {
          if (wasTwoFinger) {
            twoFingerCooldownUntilRef.current = Date.now() + 150;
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
      } else if (e.pointerType === 'pen') {
        isPenDrawingRef.current = false;
        lastPenActiveTimeRef.current = Date.now();
      }
      if (!wasTwoFinger && !alreadyHandledOnSvg) {
        if (e.type === 'pointercancel' && onWindowPointerCancelRef?.current) {
          onWindowPointerCancelRef.current();
        } else {
          onWindowPointerEndRef?.current?.();
        }
      }
      if (isErasingRef.current) {
        resetEraserVisuals();
      }
    };

    window.addEventListener('pointerup', handleWindowPointerUpOrCancel);
    window.addEventListener('pointercancel', handleWindowPointerUpOrCancel);

    return () => {
      if (wheelRafId !== null) cancelAnimationFrame(wheelRafId);
      if (wheelCommitTimer !== null) clearTimeout(wheelCommitTimer);
      clearPendingWheelZoom();
      stopWheelPan();
      if (wheelGpuStateRef.current && canvasGroupRef.current) {
        commitGpuSvgGestureTransform(canvasGroupRef.current, zoomRef.current, panRef.current, wheelGpuStateRef);
      } else {
        if (wheelGpuStateRef.current && wheelGpuStateRef.current.generation === getGpuTransformGeneration()) {
          endGpuGesture();
        }
        wheelGpuStateRef.current = null;
        clearSvgOverscan(canvasGroupRef.current?.ownerSVGElement);
        setSvgGesturing(false);
      }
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
  ]);
}
