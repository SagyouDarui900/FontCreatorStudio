import React, { useRef, useCallback, useEffect } from 'react';
import { Point } from '../../../types';
import { snapToStraightAngle } from '../../../utils/path';

interface UseCanvasEraserCutPreviewOptions {
  eraserStraightMode: boolean;
  eraserModeRef: React.MutableRefObject<'stroke' | 'cut' | 'node'>;
  isErasingRef: React.MutableRefObject<boolean>;
  lastErasePosRef: React.MutableRefObject<Point | null>;
  lastRawCutPosRef: React.MutableRefObject<Point | null>;
  eraserStartPosRef: React.MutableRefObject<Point | null>;
  eraserStraightSessionRef: React.MutableRefObject<boolean>;
  eraserStrokePointsRef: React.MutableRefObject<Point[]>;
  activeEraserPathRef: React.RefObject<SVGPathElement | null>;
  activeEraserGuideRef: React.RefObject<SVGPathElement | null>;
  activeEraserSvgDRef: React.MutableRefObject<string>;
  activeEraserFreehandDRef: React.MutableRefObject<string>;
  activeEraserGuideNeedsClearRef: React.MutableRefObject<boolean>;
  setIsEraserStraightDrag: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useCanvasEraserCutPreview({
  eraserStraightMode,
  eraserModeRef,
  isErasingRef,
  lastErasePosRef,
  lastRawCutPosRef,
  eraserStartPosRef,
  eraserStraightSessionRef,
  eraserStrokePointsRef,
  activeEraserPathRef,
  activeEraserGuideRef,
  activeEraserSvgDRef,
  activeEraserFreehandDRef,
  activeEraserGuideNeedsClearRef,
  setIsEraserStraightDrag,
}: UseCanvasEraserCutPreviewOptions) {
  const pendingCutPreviewRef = useRef<{ mainD: string; guideD: string | null } | null>(null);
  const cutPreviewRafRef = useRef<number | null>(null);

  const flushCutPreviewDom = useCallback(() => {
    const pending = pendingCutPreviewRef.current;
    pendingCutPreviewRef.current = null;
    if (!pending || !isErasingRef.current) return;
    if (activeEraserPathRef.current) {
      activeEraserPathRef.current.setAttribute('d', pending.mainD);
    }
    if (pending.guideD !== null && activeEraserGuideRef.current) {
      activeEraserGuideRef.current.setAttribute('d', pending.guideD);
    }
  }, [activeEraserGuideRef, activeEraserPathRef, isErasingRef]);

  const scheduleCutPreviewDom = useCallback(
    (mainD: string, guideD: string | null) => {
      pendingCutPreviewRef.current = { mainD, guideD };
      if (cutPreviewRafRef.current === null) {
        let didRunSync = false;
        const rafId = requestAnimationFrame(() => {
          didRunSync = true;
          cutPreviewRafRef.current = null;
          flushCutPreviewDom();
        });
        if (!didRunSync) {
          cutPreviewRafRef.current = rafId;
          flushCutPreviewDom();
        }
      }
    },
    [flushCutPreviewDom]
  );

  const cancelCutPreviewDom = useCallback(() => {
    if (cutPreviewRafRef.current !== null) {
      cancelAnimationFrame(cutPreviewRafRef.current);
      cutPreviewRafRef.current = null;
    }
    pendingCutPreviewRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      if (cutPreviewRafRef.current !== null) {
        cancelAnimationFrame(cutPreviewRafRef.current);
        cutPreviewRafRef.current = null;
      }
      pendingCutPreviewRef.current = null;
    };
  }, []);

  // Keep straight-cut preview and snapping synchronized when Shift is toggled
  // while the pointer is held stationary during a cut drag.
  useEffect(() => {
    const syncShiftKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Shift') return;
      if (!isErasingRef.current || eraserModeRef.current !== 'cut') return;
      const startPos = eraserStartPosRef.current;
      const rawPos = lastRawCutPosRef.current;
      if (!startPos || !rawPos) return;
      const shiftHeld = ev.type === 'keydown' ? true : Boolean(ev.shiftKey);
      const isStraight = eraserStraightMode || shiftHeld;
      if (eraserStraightSessionRef.current !== isStraight) {
        setIsEraserStraightDrag(isStraight);
      }
      eraserStraightSessionRef.current = isStraight;

      if (isStraight) {
        const endPos = shiftHeld
          ? (() => {
              const snapped = snapToStraightAngle(startPos.x, startPos.y, rawPos.x, rawPos.y);
              return { x: snapped.x, y: snapped.y };
            })()
          : rawPos;
        lastErasePosRef.current = endPos;
        eraserStrokePointsRef.current = [startPos, endPos];
        activeEraserFreehandDRef.current = '';
        activeEraserGuideNeedsClearRef.current = true;
        const d = `M ${startPos.x} ${startPos.y} L ${endPos.x} ${endPos.y}`;
        activeEraserSvgDRef.current = d;
        scheduleCutPreviewDom(d, d);
      } else {
        const d = `M ${startPos.x} ${startPos.y} L ${rawPos.x} ${rawPos.y}`;
        lastErasePosRef.current = rawPos;
        eraserStrokePointsRef.current = [startPos, rawPos];
        activeEraserFreehandDRef.current = d;
        activeEraserGuideNeedsClearRef.current = false;
        activeEraserSvgDRef.current = d;
        scheduleCutPreviewDom(d, '');
      }
    };
    window.addEventListener('keydown', syncShiftKey);
    window.addEventListener('keyup', syncShiftKey);
    return () => {
      window.removeEventListener('keydown', syncShiftKey);
      window.removeEventListener('keyup', syncShiftKey);
    };
  }, [
    activeEraserFreehandDRef,
    activeEraserGuideNeedsClearRef,
    activeEraserSvgDRef,
    eraserModeRef,
    eraserStartPosRef,
    eraserStraightMode,
    eraserStraightSessionRef,
    eraserStrokePointsRef,
    isErasingRef,
    lastErasePosRef,
    lastRawCutPosRef,
    scheduleCutPreviewDom,
    setIsEraserStraightDrag,
  ]);

  return {
    scheduleCutPreviewDom,
    cancelCutPreviewDom,
  };
}
