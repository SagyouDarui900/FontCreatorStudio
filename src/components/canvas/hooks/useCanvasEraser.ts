import React, { useState, useRef, useCallback, useEffect } from 'react';
import { PathContour, Point, ToolMode } from '../../../types';
import {
  eraseContoursAtPoint,
  subtractEraserStrokeFromContours,
  snapToStraightAngle,
} from '../../../utils/path';
import { STORAGE_KEYS, getStorageItem, setStorageItem } from '../../../utils/storageKeys';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
import { DEFAULT_USER_PREFERENCES } from '../../../utils/userPreferences';

interface UseCanvasEraserOptions {
  toolMode: ToolMode;
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  onUndo?: () => void;
  showCanvasToast: (message: string, subText?: string) => void;
  selectedContourIds?: string[];
  selectedContourId?: string | null;
  selectedNodeId?: string | null;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
}

export function useCanvasEraser({
  toolMode: _toolMode,
  contours: _contours,
  contoursRef,
  onChangeContours,
  onCommitHistory,
  onUndo,
  showCanvasToast,
  selectedContourIds,
  selectedContourId,
  selectedNodeId,
  setSelectedContourIds,
  setSelectedContourId,
  setSelectedNodeId,
}: UseCanvasEraserOptions) {
  const { preferences } = useUserPreferences();
  const [eraserSize, setEraserSizeState] = useState<number>(() => {
    const saved = getStorageItem(STORAGE_KEYS.ERASER_SIZE);
    if (saved !== null) {
      const parsed = Number(saved);
      if (Number.isFinite(parsed)) {
        return Math.max(8, Math.min(160, Math.round(parsed)));
      }
    }
    return Math.max(8, Math.min(160, Math.round(preferences.defaultEraserSize ?? 36)));
  });
  const setEraserSize: React.Dispatch<React.SetStateAction<number>> = useCallback((value) => {
    setEraserSizeState((prev) => {
      const rawNext = typeof value === 'function' ? value(prev) : value;
      const clamped = Math.max(8, Math.min(160, Math.round(rawNext)));
      setStorageItem(STORAGE_KEYS.ERASER_SIZE, String(clamped));
      return clamped;
    });
  }, []);

  useEffect(() => {
    const syncEraser = (ev?: Event) => {
      const isResetAll =
        ev instanceof CustomEvent && Boolean((ev.detail as { resetAll?: boolean } | undefined)?.resetAll);
      const detail = (ev as CustomEvent<{ keys?: string[] }> | undefined)?.detail;
      if (!isResetAll && detail?.keys && !detail.keys.includes(STORAGE_KEYS.ERASER_SIZE.primary)) {
        return;
      }
      const saved = getStorageItem(STORAGE_KEYS.ERASER_SIZE);
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed)) {
          setEraserSizeState(Math.max(8, Math.min(160, Math.round(parsed))));
          return;
        }
      }
      if (isResetAll) {
        setEraserSizeState(DEFAULT_USER_PREFERENCES.defaultEraserSize);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.ERASER_SIZE.primary) syncEraser();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('fcs_local_prefs_changed', syncEraser);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('fcs_local_prefs_changed', syncEraser);
    };
  }, []);

  const [eraserMode, setEraserMode] = useState<'stroke' | 'cut' | 'node'>('stroke');
  const [eraserStraightMode, setEraserStraightMode] = useState<boolean>(false);
  // True while the in-progress cut drag is straight (toggle ON, or Shift held
  // during the drag). The preview in CanvasSvgStage reads this so its line
  // caps match what pointerup will commit. It is a state (not just the ref)
  // so the stage re-renders when the drag switches between straight/freehand.
  const [isEraserStraightDrag, setIsEraserStraightDrag] = useState<boolean>(false);

  const isErasingRef = useRef<boolean>(false);
  const erasedAnyInSessionRef = useRef<boolean>(false);
  const lastErasePosRef = useRef<Point | null>(null);
  const eraserStartPosRef = useRef<Point | null>(null);
  const eraserStraightSessionRef = useRef<boolean>(false);
  const eraserStrokePointsRef = useRef<Point[]>([]);
  const activeEraserPathRef = useRef<SVGPathElement | null>(null);
  const activeEraserGuideRef = useRef<SVGPathElement | null>(null);
  const activeEraserSvgDRef = useRef<string>('');
  const preSessionSelectionRef = useRef<{
    contourIds: string[];
    contourId: string | null;
    nodeId: string | null;
  } | null>(null);

  const resetEraserVisuals = useCallback(() => {
    isErasingRef.current = false;
    lastErasePosRef.current = null;
    eraserStartPosRef.current = null;
    eraserStraightSessionRef.current = false;
    setIsEraserStraightDrag(false);
    activeEraserSvgDRef.current = '';
    if (activeEraserPathRef.current) {
      activeEraserPathRef.current.setAttribute('d', '');
    }
    if (activeEraserGuideRef.current) {
      activeEraserGuideRef.current.setAttribute('d', '');
    }
    eraserStrokePointsRef.current = [];
    erasedAnyInSessionRef.current = false;
    preSessionSelectionRef.current = null;
  }, []);

  const handleEraserPointerDown = useCallback(
    (pos: Point, e: React.PointerEvent<SVGSVGElement>) => {
      try {
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      } catch {}

      isErasingRef.current = true;
      erasedAnyInSessionRef.current = false;
      preSessionSelectionRef.current = {
        contourIds: selectedContourIds ?? [],
        contourId: selectedContourId ?? null,
        nodeId: selectedNodeId ?? null,
      };
      lastErasePosRef.current = pos;
      eraserStartPosRef.current = pos;
      eraserStraightSessionRef.current =
        eraserMode === 'cut' && (eraserStraightMode || Boolean(e.shiftKey));
      setIsEraserStraightDrag(eraserStraightSessionRef.current);
      eraserStrokePointsRef.current = [pos];
      const eraseRadius = Math.max(2, eraserSize / 2);

      if (eraserMode === 'cut') {
        const d = `M ${pos.x} ${pos.y} L ${pos.x + 0.1} ${pos.y}`;
        activeEraserSvgDRef.current = d;
        if (activeEraserPathRef.current) {
          activeEraserPathRef.current.setAttribute('d', d);
        }
        if (activeEraserGuideRef.current) {
          activeEraserGuideRef.current.setAttribute(
            'd',
            eraserStraightSessionRef.current ? d : ''
          );
        }
      } else {
        const currentContours = contoursRef.current || [];
        const updatedContours = eraseContoursAtPoint(currentContours, pos, eraseRadius, eraserMode);
        if (updatedContours !== currentContours) {
          onCommitHistory?.();
          erasedAnyInSessionRef.current = true;
          contoursRef.current = updatedContours;
          onChangeContours(updatedContours, { skipHistory: true });
          setSelectedContourIds((prev) => prev.filter((id) => updatedContours.some((c) => c.id === id)));
          setSelectedContourId((prev) => (prev && updatedContours.some((c) => c.id === prev) ? prev : null));
          setSelectedNodeId((prev) => {
            if (!prev) return null;
            return updatedContours.some((c) => c.nodes.some((n) => n.id === prev)) ? prev : null;
          });
        }
      }
      return true;
    },
    [
      contoursRef,
      eraserMode,
      eraserSize,
      eraserStraightMode,
      onChangeContours,
      onCommitHistory,
      selectedContourId,
      selectedContourIds,
      selectedNodeId,
      setSelectedContourId,
      setSelectedContourIds,
      setSelectedNodeId,
    ]
  );

  const handleEraserPointerMove = useCallback(
    (pos: Point, e?: React.PointerEvent<SVGSVGElement>) => {
      if (!isErasingRef.current) return false;

      const eraseRadius = Math.max(2, eraserSize / 2);
      const prevPos = lastErasePosRef.current || pos;

      if (eraserMode === 'cut') {
        const shiftHeld = Boolean(e?.shiftKey);
        const isStraight = eraserStraightMode || shiftHeld;
        // Keep the preview state in step with the session ref, but only
        // re-render when the drag actually switches straight/freehand.
        if (eraserStraightSessionRef.current !== isStraight) {
          setIsEraserStraightDrag(isStraight);
        }
        eraserStraightSessionRef.current = isStraight;

        if (isStraight) {
          const startPos =
            eraserStartPosRef.current || eraserStrokePointsRef.current[0] || prevPos;
          const endPos = shiftHeld
            ? (() => {
                const snapped = snapToStraightAngle(startPos.x, startPos.y, pos.x, pos.y);
                return { x: snapped.x, y: snapped.y };
              })()
            : pos;

          lastErasePosRef.current = endPos;
          eraserStrokePointsRef.current = [startPos, endPos];
          const d = `M ${startPos.x} ${startPos.y} L ${endPos.x} ${endPos.y}`;
          activeEraserSvgDRef.current = d;
          if (activeEraserPathRef.current) {
            activeEraserPathRef.current.setAttribute('d', d);
          }
          if (activeEraserGuideRef.current) {
            activeEraserGuideRef.current.setAttribute('d', d);
          }
        } else {
          lastErasePosRef.current = pos;
          eraserStrokePointsRef.current.push(pos);
          if (eraserStrokePointsRef.current.length > 0) {
            const pts = eraserStrokePointsRef.current;
            let d = `M ${pts[0].x} ${pts[0].y}`;
            for (let i = 1; i < pts.length; i++) {
              d += ` L ${pts[i].x} ${pts[i].y}`;
            }
            activeEraserSvgDRef.current = d;
            if (activeEraserPathRef.current) {
              activeEraserPathRef.current.setAttribute('d', d);
            }
            if (activeEraserGuideRef.current) {
              activeEraserGuideRef.current.setAttribute('d', '');
            }
          }
        }
      } else {
        lastErasePosRef.current = pos;
        eraserStrokePointsRef.current.push(pos);
        const currentContours = contoursRef.current || [];
        const updatedContours = eraseContoursAtPoint(currentContours, pos, eraseRadius, eraserMode, prevPos);
        if (updatedContours !== currentContours) {
          if (!erasedAnyInSessionRef.current) {
            onCommitHistory?.();
            erasedAnyInSessionRef.current = true;
          }
          contoursRef.current = updatedContours;
          onChangeContours(updatedContours, { skipHistory: true });
          setSelectedContourIds((prev) => prev.filter((id) => updatedContours.some((c) => c.id === id)));
          setSelectedContourId((prev) => (prev && updatedContours.some((c) => c.id === prev) ? prev : null));
          setSelectedNodeId((prev) => {
            if (!prev) return null;
            return updatedContours.some((c) => c.nodes.some((n) => n.id === prev)) ? prev : null;
          });
        }
      }
      return true;
    },
    [
      contoursRef,
      eraserMode,
      eraserSize,
      eraserStraightMode,
      onChangeContours,
      onCommitHistory,
      setSelectedContourId,
      setSelectedContourIds,
      setSelectedNodeId,
    ]
  );

  const handleEraserPointerUp = useCallback(
    (e?: React.PointerEvent<SVGSVGElement>) => {
      if (!isErasingRef.current) return false;

      try {
        if (e && (e.currentTarget as Element).hasPointerCapture?.(e.pointerId)) {
          (e.currentTarget as Element).releasePointerCapture(e.pointerId);
        }
      } catch {}

      // M3: whether the cut was straight is decided only by what the drag
      // recorded (the session ref, set on every pointermove, and the toggle).
      // The Shift state at pointerup must not take part: pressing Shift only
      // at release must not turn a freehand cut straight, and releasing Shift
      // just before release must not turn a straight drag freehand.
      const usedStraight = eraserStraightSessionRef.current || eraserStraightMode;

      isErasingRef.current = false;
      lastErasePosRef.current = null;
      eraserStartPosRef.current = null;
      eraserStraightSessionRef.current = false;
      setIsEraserStraightDrag(false);
      activeEraserSvgDRef.current = '';
      if (activeEraserPathRef.current) {
        activeEraserPathRef.current.setAttribute('d', '');
      }
      if (activeEraserGuideRef.current) {
        activeEraserGuideRef.current.setAttribute('d', '');
      }

      if (eraserMode === 'cut' && eraserStrokePointsRef.current.length > 0) {
        const eraseRadius = Math.max(2, eraserSize / 2);
        const rawPts = eraserStrokePointsRef.current;
        eraserStrokePointsRef.current = [];
        const hasDragSegment =
          rawPts.length >= 2 &&
          Math.hypot(
            rawPts[rawPts.length - 1].x - rawPts[0].x,
            rawPts[rawPts.length - 1].y - rawPts[0].y
          ) >= 1;
        // M3: a 'butt' cap only applies to a 2-point stroke (see
        // vectorBoolean.ts: a flat cut rect is built only for exactly 2
        // points; 3+ points fall back to round capsules). A straight cut can
        // still hold 3+ points when the toggle was switched on mid-drag, so
        // collapse such a stroke to [start, end] before cutting.
        const pts =
          rawPts.length === 1
            ? [rawPts[0], { x: rawPts[0].x + 0.1, y: rawPts[0].y + 0.1 }]
            : usedStraight && hasDragSegment && rawPts.length > 2
              ? [rawPts[0], rawPts[rawPts.length - 1]]
              : rawPts;
        const capStyle = usedStraight && hasDragSegment ? 'butt' : 'round';
        const currentContours = contoursRef.current || [];
        const updated = subtractEraserStrokeFromContours(currentContours, pts, eraseRadius, capStyle);
        if (updated !== currentContours) {
          onCommitHistory?.();
          contoursRef.current = updated;
          onChangeContours(updated, { skipHistory: true });
          // M12: a cut re-ids split contours, so filter the selection
          // against the surviving ids like the stroke/node modes do.
          // Otherwise the selection keeps pointing at ids that no longer
          // exist and transform handles / Delete stop working.
          setSelectedContourIds((prev) => prev.filter((id) => updated.some((c) => c.id === id)));
          setSelectedContourId((prev) => (prev && updated.some((c) => c.id === prev) ? prev : null));
          setSelectedNodeId((prev) => {
            if (!prev) return null;
            return updated.some((c) => c.nodes.some((n) => n.id === prev)) ? prev : null;
          });
          showCanvasToast(usedStraight && hasDragSegment ? '直線でパスを切断・削り取りました' : 'パスを削り・分割しました');
        }
      } else if (erasedAnyInSessionRef.current) {
        erasedAnyInSessionRef.current = false;
        setSelectedContourIds((prev) =>
          prev.filter((id) => (contoursRef.current || []).some((c) => c.id === id))
        );
        setSelectedContourId((prev) =>
          prev && (contoursRef.current || []).some((c) => c.id === prev) ? prev : null
        );
        setSelectedNodeId((prev) => {
          if (!prev) return null;
          return (contoursRef.current || []).some((c) => c.nodes.some((n) => n.id === prev)) ? prev : null;
        });
      }
      eraserStrokePointsRef.current = [];
      preSessionSelectionRef.current = null;
      return true;
    },
    [
      contoursRef,
      eraserMode,
      eraserSize,
      eraserStraightMode,
      onChangeContours,
      onCommitHistory,
      setSelectedContourId,
      setSelectedContourIds,
      setSelectedNodeId,
      showCanvasToast,
    ]
  );

  const handleEraserPointerCancel = useCallback(
    (e?: React.PointerEvent<SVGSVGElement>) => {
      if (!isErasingRef.current) return false;

      try {
        if (e && (e.currentTarget as Element).hasPointerCapture?.(e.pointerId)) {
          (e.currentTarget as Element).releasePointerCapture(e.pointerId);
        }
      } catch {}

      const hadCommitted = erasedAnyInSessionRef.current;
      const prevSelection = preSessionSelectionRef.current;
      resetEraserVisuals();

      if (hadCommitted) {
        onUndo?.();
        if (prevSelection) {
          setSelectedContourIds(prevSelection.contourIds);
          setSelectedContourId(prevSelection.contourId);
          setSelectedNodeId(prevSelection.nodeId);
        }
      }
      return true;
    },
    [onUndo, resetEraserVisuals, setSelectedContourId, setSelectedContourIds, setSelectedNodeId]
  );

  return {
    eraserSize,
    setEraserSize,
    eraserMode,
    setEraserMode,
    eraserStraightMode,
    setEraserStraightMode,
    isEraserStraightDrag,
    isErasingRef,
    lastErasePosRef,
    eraserStrokePointsRef,
    activeEraserPathRef,
    activeEraserGuideRef,
    activeEraserSvgDRef,
    resetEraserVisuals,
    reset: resetEraserVisuals,
    handleEraserPointerDown,
    handleEraserPointerMove,
    handleEraserPointerUp,
    handleEraserPointerCancel,
  };
}
