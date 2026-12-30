import React, { useRef, useState, useEffect, useCallback } from 'react';
import { PenTool, RotateCcw, Undo2 } from 'lucide-react';
import { UserPenPreset, StrokePoint } from '../../types';
import { strokePointsToOutline, contoursToSvgPath } from '../../utils/path';
import {
  calibrateStylusPressure,
  computeMouseSpeedPressure,
  blendStrokePressure,
  isRawNonStylusPressure,
  getBrushEventTimeStamp,
  getBrushContourPoints,
  effectiveSmoothingForPreset,
  classifyBrushTap,
} from '../../utils/brush';

interface PenScratchpadProps {
  workingPreset: UserPenPreset;
  isLight: boolean;
  mobileView: 'params' | 'scratchpad';
  showToast: (msg: string) => void;
}

export const PenScratchpad: React.FC<PenScratchpadProps> = ({
  workingPreset,
  isLight,
  mobileView,
  showToast,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const scratchpadCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const logicalSizeRef = useRef<{ width: number; height: number }>({ width: 320, height: 400 });
  const isDrawingScratchpadRef = useRef<boolean>(false);
  const activePointerIdRef = useRef<number | null>(null);
  const scratchpadPointsRef = useRef<StrokePoint[]>([]);
  const scratchpadContoursRef = useRef<string[]>([]);
  const scratchpadSmoothSpeedRef = useRef<number>(0.5);
  const scratchpadSpeedAnchorRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const scratchpadStartTimeRef = useRef<number>(0);
  const scratchpadStartPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const scratchpadContactSizeRef = useRef<number | undefined>(undefined);
  const redrawRafIdRef = useRef<number | null>(null);
  const pendingLivePressureRef = useRef<number | null>(null);
  const [livePressure, setLivePressure] = useState<number>(0);
  const [strokeCount, setStrokeCount] = useState<number>(0);

  const cancelScheduledRedraw = useCallback(() => {
    if (redrawRafIdRef.current !== null) {
      cancelAnimationFrame(redrawRafIdRef.current);
      redrawRafIdRef.current = null;
    }
    pendingLivePressureRef.current = null;
  }, []);

  const releaseScratchpadCapture = useCallback((target: EventTarget | null, pointerId: number) => {
    const el = (target as Element | null) ?? scratchpadCanvasRef.current;
    if (!el) return;
    try {
      if (typeof el.hasPointerCapture === 'function') {
        if (el.hasPointerCapture(pointerId)) {
          el.releasePointerCapture(pointerId);
        }
      } else if (typeof el.releasePointerCapture === 'function') {
        el.releasePointerCapture(pointerId);
      }
    } catch (_) {}
  }, []);

  const getLocalCoords = useCallback((clientX: number, clientY: number) => {
    const rect = scratchpadCanvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return { x: 0, y: 0 };
    }
    const scaleX = logicalSizeRef.current.width / rect.width;
    const scaleY = logicalSizeRef.current.height / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  }, []);

  const computeInitialScratchPressure = useCallback((e: React.PointerEvent<HTMLCanvasElement>): number => {
    if (workingPreset.pressureSensitivity === 'off') return 0.5;
    if (e.pointerType === 'pen') {
      return calibrateStylusPressure(typeof e.pressure === 'number' ? e.pressure : 0);
    }
    if (isRawNonStylusPressure(e.pointerType, e.pressure)) {
      return e.pressure;
    }
    return 0.55;
  }, [workingPreset.pressureSensitivity]);

  const redrawScratchpad = useCallback(() => {
    const canvas = scratchpadCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = canvas.width / Math.max(1, logicalSizeRef.current.width);
    ctx.save?.();
    ctx.setTransform?.(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform?.(dpr, 0, 0, dpr, 0, 0);

    // Draw committed stroke paths
    ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
    for (const pathStr of scratchpadContoursRef.current) {
      try {
        const p2d = new Path2D(pathStr);
        ctx.fill(p2d, 'nonzero');
      } catch (_) {}
    }

    // Draw current in-progress stroke
    if (scratchpadPointsRef.current.length >= 2) {
      const liveContour = strokePointsToOutline(
        getBrushContourPoints(scratchpadPointsRef.current),
        workingPreset.brushWidth,
        workingPreset.brushStyle,
        true,
        workingPreset.pressureSensitivity,
        workingPreset.pressureCurve,
        effectiveSmoothingForPreset(workingPreset),
        { customPreset: workingPreset }
      );
      const livePath = contoursToSvgPath([liveContour]);
      if (livePath) {
        ctx.fillStyle = isLight ? '#0f172a' : '#f8fafc';
        try {
          const p2d = new Path2D(livePath);
          ctx.fill(p2d, 'nonzero');
        } catch (_) {}
      }
    }
    ctx.restore?.();
  }, [isLight, workingPreset]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = scratchpadCanvasRef.current;
    if (!container || !canvas) return;

    const syncCanvasResolution = () => {
      const rect = container.getBoundingClientRect();
      const cssW = Math.max(1, Math.round(rect.width || 320));
      const cssH = Math.max(1, Math.round(rect.height || 400));
      const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      logicalSizeRef.current = { width: cssW, height: cssH };
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      redrawScratchpad();
    };

    syncCanvasResolution();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => syncCanvasResolution());
    observer.observe(container);
    return () => observer.disconnect();
  }, [mobileView, redrawScratchpad]);

  useEffect(() => {
    redrawScratchpad();
  }, [redrawScratchpad]);

  useEffect(() => {
    return () => {
      cancelScheduledRedraw();
    };
  }, [cancelScheduledRedraw]);

  const scheduleRedrawWithPressure = useCallback(
    (pressure: number) => {
      pendingLivePressureRef.current = pressure;
      if (redrawRafIdRef.current !== null) {
        return;
      }
      // Leading-edge commit + same-frame rAF coalescing so high-polling styluses
      // stay responsive without queuing redundant full outline rebuilds.
      let didRunSync = false;
      if (typeof requestAnimationFrame === 'function') {
        const rafId = requestAnimationFrame(() => {
          didRunSync = true;
          redrawRafIdRef.current = null;
          const pending = pendingLivePressureRef.current;
          pendingLivePressureRef.current = null;
          if (pending !== null) {
            setLivePressure(pending);
          }
          redrawScratchpad();
        });
        if (!didRunSync) {
          redrawRafIdRef.current = rafId;
          const pending = pendingLivePressureRef.current;
          pendingLivePressureRef.current = null;
          if (pending !== null) {
            setLivePressure(pending);
          }
          redrawScratchpad();
        }
      } else {
        pendingLivePressureRef.current = null;
        setLivePressure(pressure);
        redrawScratchpad();
      }
    },
    [redrawScratchpad]
  );

  const handleScratchpadPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && typeof e.button === 'number' && e.button !== 0) return;
    if (
      isDrawingScratchpadRef.current &&
      activePointerIdRef.current !== null &&
      e.pointerId !== activePointerIdRef.current
    ) {
      return;
    }
    e.preventDefault();
    const canvas = scratchpadCanvasRef.current;
    if (!canvas) return;
    activePointerIdRef.current = e.pointerId;
    try {
      ((e.currentTarget as Element | null) ?? (e.target as Element)).setPointerCapture(e.pointerId);
    } catch (_) {}

    const eventTime = getBrushEventTimeStamp(e.timeStamp);
    const { x, y } = getLocalCoords(e.clientX, e.clientY);
    const startContact = Math.max(
      typeof e.width === 'number' ? e.width : 0,
      typeof e.height === 'number' ? e.height : 0
    );
    scratchpadStartTimeRef.current =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
    scratchpadStartPosRef.current = { x, y };
    scratchpadContactSizeRef.current = startContact > 1 ? startContact : undefined;
    scratchpadPointsRef.current = [];
    scratchpadSmoothSpeedRef.current = 0.5;
    scratchpadSpeedAnchorRef.current = { x, y, time: eventTime };

    const initialPressure = computeInitialScratchPressure(e);
    isDrawingScratchpadRef.current = true;
    setLivePressure(initialPressure);
    scratchpadPointsRef.current = [{ x, y, pressure: initialPressure, time: eventTime, pointerType: e.pointerType }];
    redrawScratchpad();
  };

  const handleScratchpadPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingScratchpadRef.current) return;
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
    e.preventDefault();
    if (!scratchpadCanvasRef.current) return;

    const nativeEv = (e.nativeEvent || e) as PointerEvent;
    const rawEvents = typeof nativeEv?.getCoalescedEvents === 'function' ? nativeEv.getCoalescedEvents() : null;
    const eventsToProcess = rawEvents && rawEvents.length > 0 ? rawEvents : [e];

    let lastP = scratchpadPointsRef.current[scratchpadPointsRef.current.length - 1];
    let latestPressure = livePressure;
    let added = false;

    for (let k = 0; k < eventsToProcess.length; k++) {
      const ev = eventsToProcess[k];
      const contactSize = Math.max(
        typeof ev.width === 'number' ? ev.width : 0,
        typeof ev.height === 'number' ? ev.height : 0
      );
      if (contactSize > 1) {
        scratchpadContactSizeRef.current = Math.max(scratchpadContactSizeRef.current ?? 0, contactSize);
      }
      const pointerType = ev.pointerType || e.pointerType;
      const evTime = getBrushEventTimeStamp(ev.timeStamp);
      let pos = getLocalCoords(ev.clientX, ev.clientY);

      if ((pointerType === 'mouse' || pointerType === 'touch') && lastP) {
        pos = {
          x: pos.x * 0.75 + lastP.x * 0.25,
          y: pos.y * 0.75 + lastP.y * 0.25,
        };
      }

      if (lastP) {
        const dx = pos.x - lastP.x;
        const dy = pos.y - lastP.y;
        if (dx * dx + dy * dy < 1.5 * 1.5) {
          if (pointerType === 'pen' && workingPreset.pressureSensitivity !== 'off') {
            const rawPres = calibrateStylusPressure(typeof ev.pressure === 'number' ? ev.pressure : 0);
            const blendedPres = blendStrokePressure(
              pointerType,
              workingPreset.pressureSensitivity,
              rawPres,
              lastP.pressure
            );
            if (Math.abs(blendedPres - (lastP.pressure ?? 0.5)) >= 0.03) {
              lastP.pressure = blendedPres;
              lastP.time = evTime;
              latestPressure = blendedPres;
              added = true;
            }
          }
          continue;
        }
      }

      let pres: number;
      if (workingPreset.pressureSensitivity === 'off') {
        pres = 0.5;
      } else if (pointerType === 'pen') {
        const rawPres = calibrateStylusPressure(typeof ev.pressure === 'number' ? ev.pressure : 0);
        pres = blendStrokePressure(pointerType, workingPreset.pressureSensitivity, rawPres, lastP?.pressure);
      } else if (isRawNonStylusPressure(pointerType, ev.pressure)) {
        pres = blendStrokePressure(pointerType, workingPreset.pressureSensitivity, ev.pressure, lastP?.pressure);
      } else {
        const anchor =
          scratchpadSpeedAnchorRef.current ||
          (lastP ? { x: lastP.x, y: lastP.y, time: lastP.time ?? evTime } : null);
        if (anchor) {
          const dt = evTime - anchor.time;
          if (dt >= 8) {
            const ds = Math.hypot(pos.x - anchor.x, pos.y - anchor.y);
            const { smoothSpeed, rawPressure } = computeMouseSpeedPressure(
              dt,
              ds,
              scratchpadSmoothSpeedRef.current
            );
            scratchpadSmoothSpeedRef.current = smoothSpeed;
            scratchpadSpeedAnchorRef.current = { x: pos.x, y: pos.y, time: evTime };
            pres = blendStrokePressure(pointerType, workingPreset.pressureSensitivity, rawPressure, lastP?.pressure);
          } else {
            pres = typeof lastP?.pressure === 'number' ? lastP.pressure : 0.55;
          }
        } else {
          scratchpadSpeedAnchorRef.current = { x: pos.x, y: pos.y, time: evTime };
          pres = typeof lastP?.pressure === 'number' ? lastP.pressure : 0.55;
        }
      }

      const ptItem: StrokePoint = {
        x: pos.x,
        y: pos.y,
        pressure: pres,
        time: evTime,
        pointerType,
      };
      scratchpadPointsRef.current.push(ptItem);
      lastP = ptItem;
      latestPressure = pres;
      added = true;
    }

    if (added) {
      scheduleRedrawWithPressure(latestPressure);
    }
  };

  const handleScratchpadPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingScratchpadRef.current) return;
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
    e.preventDefault();
    cancelScheduledRedraw();
    isDrawingScratchpadRef.current = false;
    activePointerIdRef.current = null;
    scratchpadSpeedAnchorRef.current = null;

    if (
      scratchpadPointsRef.current.length > 0 &&
      typeof e.clientX === 'number' &&
      Number.isFinite(e.clientX) &&
      typeof e.clientY === 'number' &&
      Number.isFinite(e.clientY)
    ) {
      const pointerType = e.pointerType;
      const contactSize = Math.max(
        typeof e.width === 'number' ? e.width : 0,
        typeof e.height === 'number' ? e.height : 0
      );
      if (contactSize > 1) {
        scratchpadContactSizeRef.current = Math.max(scratchpadContactSizeRef.current ?? 0, contactSize);
      }
      const evTime = getBrushEventTimeStamp(e.timeStamp);
      let pos = getLocalCoords(e.clientX, e.clientY);
      const lastP = scratchpadPointsRef.current[scratchpadPointsRef.current.length - 1];
      if ((pointerType === 'mouse' || pointerType === 'touch') && lastP) {
        pos = {
          x: pos.x * 0.75 + lastP.x * 0.25,
          y: pos.y * 0.75 + lastP.y * 0.25,
        };
      }
      const dx = pos.x - lastP.x;
      const dy = pos.y - lastP.y;
      let pres = lastP.pressure ?? 0.5;
      if (workingPreset.pressureSensitivity === 'off') {
        pres = 0.5;
      } else if (pointerType === 'pen') {
        const rawPres = calibrateStylusPressure(typeof e.pressure === 'number' ? e.pressure : 0);
        pres = blendStrokePressure(pointerType, workingPreset.pressureSensitivity, rawPres, lastP.pressure);
      }
      if (dx * dx + dy * dy < 1.5 * 1.5) {
        if (
          pointerType === 'pen' &&
          workingPreset.pressureSensitivity !== 'off' &&
          Math.abs(pres - (lastP.pressure ?? 0.5)) >= 0.03
        ) {
          lastP.pressure = pres;
          lastP.time = evTime;
        }
      } else {
        scratchpadPointsRef.current.push({ x: pos.x, y: pos.y, pressure: pres, time: evTime, pointerType });
      }
    }

    if (scratchpadPointsRef.current.length > 0) {
      const nowMs =
        typeof performance !== 'undefined' && typeof performance.now === 'function'
          ? performance.now()
          : Date.now();
      const duration = Math.max(0, nowMs - scratchpadStartTimeRef.current);
      const pts = scratchpadPointsRef.current;
      const classification = classifyBrushTap(
        pts,
        scratchpadStartPosRef.current,
        duration,
        pts[0]?.pointerType,
        scratchpadContactSizeRef.current,
        1
      );
      if (classification !== 'accidental') {
        const commitPts = classification === 'tapDot' ? [pts[0]] : pts;
        const contour = strokePointsToOutline(
          getBrushContourPoints(commitPts),
          workingPreset.brushWidth,
          workingPreset.brushStyle,
          true,
          workingPreset.pressureSensitivity,
          workingPreset.pressureCurve,
          effectiveSmoothingForPreset(workingPreset),
          { customPreset: workingPreset }
        );
        const pathStr = contoursToSvgPath([contour]);
        if (pathStr) {
          scratchpadContoursRef.current.push(pathStr);
          setStrokeCount(scratchpadContoursRef.current.length);
        }
      }
    }
    scratchpadContactSizeRef.current = undefined;
    scratchpadPointsRef.current = [];
    setLivePressure(0);
    releaseScratchpadCapture(e.currentTarget ?? e.target, e.pointerId);
    redrawScratchpad();
  };

  const handleScratchpadPointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) {
      releaseScratchpadCapture(e.currentTarget ?? e.target, e.pointerId);
      return;
    }
    e.preventDefault();
    cancelScheduledRedraw();
    isDrawingScratchpadRef.current = false;
    activePointerIdRef.current = null;
    scratchpadPointsRef.current = [];
    scratchpadSpeedAnchorRef.current = null;
    scratchpadContactSizeRef.current = undefined;
    scratchpadSmoothSpeedRef.current = 0.5;
    setLivePressure(0);
    releaseScratchpadCapture(e.currentTarget ?? e.target, e.pointerId);
    redrawScratchpad();
  };

  const handleScratchpadLostPointerCapture = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingScratchpadRef.current) return;
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
    cancelScheduledRedraw();
    isDrawingScratchpadRef.current = false;
    activePointerIdRef.current = null;
    scratchpadPointsRef.current = [];
    scratchpadSpeedAnchorRef.current = null;
    scratchpadSmoothSpeedRef.current = 0.5;
    setLivePressure(0);
    redrawScratchpad();
  };

  const handleUndoScratchpad = () => {
    if (scratchpadContoursRef.current.length === 0) return;
    scratchpadContoursRef.current.pop();
    setStrokeCount(scratchpadContoursRef.current.length);
    redrawScratchpad();
  };

  const handleClearScratchpad = () => {
    cancelScheduledRedraw();
    isDrawingScratchpadRef.current = false;
    activePointerIdRef.current = null;
    scratchpadContoursRef.current = [];
    scratchpadPointsRef.current = [];
    scratchpadSpeedAnchorRef.current = null;
    setLivePressure(0);
    setStrokeCount(0);
    redrawScratchpad();
    showToast('試し書きキャンバスを消去しました');
  };

  return (
    <div
      className={`w-full md:w-68 lg:w-72 border-t md:border-t-0 md:border-l border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-[var(--fcs-surface-inset)]/60 p-2 flex flex-col shrink-0 ${
        mobileView === 'params' ? 'hidden md:flex' : 'flex'
      }`}
    >
      <div className="flex items-center justify-between pb-1.5">
        <span className="text-xs font-bold text-stone-700 dark:text-stone-300 flex items-center space-x-1">
          <PenTool className="w-3.5 h-3.5 text-emerald-500" />
          <span>試し書きキャンバス</span>
        </span>
        <div className="flex items-center space-x-1">
          <button
            type="button"
            onClick={handleUndoScratchpad}
            disabled={strokeCount === 0}
            className="p-1 rounded hover:bg-stone-200 dark:hover:bg-stone-800 text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
            title="直前の1画を取り消す"
            aria-label="直前の1画を取り消す"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleClearScratchpad}
            disabled={strokeCount === 0}
            className="p-1 rounded hover:bg-stone-200 dark:hover:bg-stone-800 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
            title="試し書きを消去"
            aria-label="試し書きを消去"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Canvas Scratchpad Container */}
      <div
        ref={containerRef}
        className="relative flex-1 rounded-lg border border-stone-200 dark:border-stone-800 overflow-hidden bg-white dark:bg-stone-950 min-h-[180px]"
      >
        <canvas
          ref={scratchpadCanvasRef}
          width={320}
          height={400}
          onPointerDown={handleScratchpadPointerDown}
          onPointerMove={handleScratchpadPointerMove}
          onPointerUp={handleScratchpadPointerUp}
          onPointerCancel={handleScratchpadPointerCancel}
          onLostPointerCapture={handleScratchpadLostPointerCapture}
          className="w-full h-full cursor-crosshair touch-none block"
        />
        <div className="absolute bottom-1.5 right-2 text-[10px] text-stone-400 dark:text-stone-600 pointer-events-none">
          マウス・ペン・タッチ対応
        </div>
      </div>

      {/* Live Pressure Meter */}
      <div className="pt-1.5 flex items-center space-x-2 text-[10px] text-stone-500">
        <span>リアルタイム筆圧:</span>
        <div className="flex-1 h-1.5 bg-stone-200 dark:bg-stone-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-emerald-500"
            style={{ width: `${Math.round(livePressure * 100)}%` }}
          />
        </div>
        <span className="font-mono tabular-nums w-8 text-right font-bold text-emerald-600 dark:text-emerald-400">
          {Math.round(livePressure * 100)}%
        </span>
      </div>
    </div>
  );
};

