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
import { preloadPaper } from '../../../utils/paperLoader';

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
  selectedNodeIds?: string[];
  selectedNodeId?: string | null;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedNodeIds?: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  explicitlyReleasedPointersRef?: React.MutableRefObject<Map<number, number>>;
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
  selectedNodeIds,
  selectedNodeId,
  setSelectedContourIds,
  setSelectedContourId,
  setSelectedNodeIds,
  setSelectedNodeId,
  explicitlyReleasedPointersRef,
}: UseCanvasEraserOptions) {
  const { preferences } = useUserPreferences();
  const [eraserMode, setEraserModeState] = useState<'stroke' | 'cut' | 'node'>('stroke');
  const eraserModeRef = useRef<'stroke' | 'cut' | 'node'>(eraserMode);
  eraserModeRef.current = eraserMode;

  useEffect(() => {
    if (_toolMode === 'eraser') {
      preloadPaper();
    }
  }, [_toolMode]);

  const getMinEraserSize = useCallback((mode: 'stroke' | 'cut' | 'node') => (mode === 'cut' ? 4 : 8), []);

  const [rawEraserSize, setEraserSizeState] = useState<number>(() => {
    const saved = getStorageItem(STORAGE_KEYS.ERASER_SIZE);
    if (saved !== null) {
      const parsed = Number(saved);
      if (Number.isFinite(parsed)) {
        return Math.max(4, Math.min(160, Math.round(parsed)));
      }
    }
    return Math.max(8, Math.min(160, Math.round(preferences.defaultEraserSize ?? 36)));
  });
  // Preserve cut mode's smaller saved size (e.g. 4) without clobbering storage
  // when temporarily switching to stroke/node mode (min 8).
  const eraserSize = Math.max(getMinEraserSize(eraserMode), rawEraserSize);
  const eraserSizeRef = useRef<number>(eraserSize);
  eraserSizeRef.current = eraserSize;

  const setEraserSize: React.Dispatch<React.SetStateAction<number>> = useCallback((value) => {
    setEraserSizeState((prev) => {
      const minSize = getMinEraserSize(eraserModeRef.current);
      const effectivePrev = Math.max(minSize, prev);
      const rawNext = typeof value === 'function' ? value(effectivePrev) : value;
      const clamped = Math.max(minSize, Math.min(160, Math.round(rawNext)));
      setStorageItem(STORAGE_KEYS.ERASER_SIZE, String(clamped));
      return clamped;
    });
  }, [getMinEraserSize]);

  const setEraserMode = useCallback(
    (value: React.SetStateAction<'stroke' | 'cut' | 'node'>) => {
      setEraserModeState((prev) => {
        const next = typeof value === 'function' ? value(prev) : value;
        eraserModeRef.current = next;
        return next;
      });
    },
    []
  );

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
          setEraserSizeState(Math.max(4, Math.min(160, Math.round(parsed))));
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
  }, [getMinEraserSize]);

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
  const activeEraserFreehandDRef = useRef<string>('');
  const activeEraserGuideNeedsClearRef = useRef<boolean>(false);

  // B-new-4: pending stroke/node-mode erase, applied at most once per
  // frame. Pointermove used to run eraseContoursAtPoint (full
  // re-sampling of every contour plus the B-new-2 regroup) and
  // onChangeContours synchronously per move, so several moves in one
  // frame caused several re-renders. Moves now only record the latest
  // position; the rAF below applies one swept erase from the last
  // applied position to the latest position. The cut mode is
  // unaffected: it only records points during the move and cuts once
  // on pointerup.
  const pendingEraseRef = useRef<{ prevPos: Point; points: Point[] } | null>(null);
  const eraseRafRef = useRef<number | null>(null);
  const lastRawCutPosRef = useRef<Point | null>(null);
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
  }, []);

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

  const selectedContourIdsRef = useRef(selectedContourIds);
  selectedContourIdsRef.current = selectedContourIds;

  const filterSurvivingSelection = useCallback(
    (survivingContours: PathContour[]) => {
      const validContourIds = new Set(survivingContours.map((c) => c.id));
      setSelectedContourIds((prev) => {
        const next = prev.filter((id) => validContourIds.has(id));
        return next.length === prev.length ? prev : next;
      });
      const currentSelectedIds = selectedContourIdsRef.current;
      const survivingIds = currentSelectedIds
        ? currentSelectedIds.filter((id) => validContourIds.has(id))
        : null;
      if (survivingIds === null || survivingIds.length <= 1) {
        const fallbackId = survivingIds?.[0] ?? null;
        setSelectedContourId((prev) => (prev && validContourIds.has(prev) ? prev : fallbackId));
      }
      if (setSelectedNodeIds) {
        const validNodeIds = new Set<string>();
        for (const c of survivingContours) {
          for (const n of c.nodes) {
            validNodeIds.add(n.id);
          }
        }
        setSelectedNodeIds((prev) => {
          const next = prev.filter((id) => validNodeIds.has(id));
          return next.length === prev.length ? prev : next;
        });
      } else {
        setSelectedNodeId((prev) => {
          if (!prev) return null;
          return survivingContours.some((c) => c.nodes.some((n) => n.id === prev)) ? prev : null;
        });
      }
    },
    [setSelectedContourId, setSelectedContourIds, setSelectedNodeId, setSelectedNodeIds]
  );

  const applyPendingErase = useCallback(() => {
    const pending = pendingEraseRef.current;
    pendingEraseRef.current = null;
    if (!pending || pending.points.length === 0 || !isErasingRef.current) return;
    const eraseRadius = Math.max(2, eraserSizeRef.current / 2);
    let workingContours = contoursRef.current || [];
    let changed = false;
    let segStart = pending.prevPos;
    for (const segEnd of pending.points) {
      const next = eraseContoursAtPoint(
        workingContours,
        segEnd,
        eraseRadius,
        eraserMode,
        segStart
      );
      if (next !== workingContours) {
        workingContours = next;
        changed = true;
      }
      segStart = segEnd;
    }
    lastErasePosRef.current = pending.points[pending.points.length - 1];
    if (changed) {
      if (!erasedAnyInSessionRef.current) {
        onCommitHistory?.();
        erasedAnyInSessionRef.current = true;
      }
      contoursRef.current = workingContours;
      onChangeContours(workingContours, { skipHistory: true });
      filterSurvivingSelection(workingContours);
    }
  }, [
    contoursRef,
    eraserMode,
    filterSurvivingSelection,
    onChangeContours,
    onCommitHistory,
  ]);

  // Apply any pending erase synchronously: pointerup / cancel / reset
  // must not drop the last move's erase, and cancel's undo decision
  // must see it.
  const flushPendingErase = useCallback(() => {
    if (eraseRafRef.current !== null) {
      cancelAnimationFrame(eraseRafRef.current);
      eraseRafRef.current = null;
    }
    applyPendingErase();
  }, [applyPendingErase]);

  useEffect(() => {
    return () => {
      if (eraseRafRef.current !== null) {
        cancelAnimationFrame(eraseRafRef.current);
        eraseRafRef.current = null;
      }
      pendingEraseRef.current = null;
      if (cutPreviewRafRef.current !== null) {
        cancelAnimationFrame(cutPreviewRafRef.current);
        cutPreviewRafRef.current = null;
      }
      pendingCutPreviewRef.current = null;
    };
  }, []);

  const preSessionSelectionRef = useRef<{
    contourIds: string[];
    contourId: string | null;
    nodeIds: string[];
    nodeId: string | null;
  } | null>(null);

  const resetEraserVisuals = useCallback(() => {
    // Apply the last move's erase before tearing the session down, so
    // a tool switch mid-stroke does not drop it.
    flushPendingErase();
    cancelCutPreviewDom();
    isErasingRef.current = false;
    lastErasePosRef.current = null;
    lastRawCutPosRef.current = null;
    eraserStartPosRef.current = null;
    eraserStraightSessionRef.current = false;
    setIsEraserStraightDrag(false);
    activeEraserSvgDRef.current = '';
    activeEraserFreehandDRef.current = '';
    activeEraserGuideNeedsClearRef.current = false;
    if (activeEraserPathRef.current) {
      activeEraserPathRef.current.setAttribute('d', '');
    }
    if (activeEraserGuideRef.current) {
      activeEraserGuideRef.current.setAttribute('d', '');
    }
    eraserStrokePointsRef.current = [];
    erasedAnyInSessionRef.current = false;
    preSessionSelectionRef.current = null;
  }, [cancelCutPreviewDom, flushPendingErase]);

  const handleEraserPointerDown = useCallback(
    (pos: Point, e: React.PointerEvent<SVGSVGElement>) => {
      if (typeof e.pointerId === 'number') {
        explicitlyReleasedPointersRef?.current.delete(e.pointerId);
      }
      try {
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      } catch {}

      isErasingRef.current = true;
      erasedAnyInSessionRef.current = false;
      preSessionSelectionRef.current = {
        contourIds: selectedContourIds ?? [],
        contourId: selectedContourId ?? null,
        nodeIds: selectedNodeIds ?? [],
        nodeId: selectedNodeId ?? null,
      };
      lastErasePosRef.current = pos;
      lastRawCutPosRef.current = pos;
      eraserStartPosRef.current = pos;
      eraserStraightSessionRef.current =
        eraserMode === 'cut' && (eraserStraightMode || Boolean(e.shiftKey));
      setIsEraserStraightDrag(eraserStraightSessionRef.current);
      eraserStrokePointsRef.current = [pos];
      const eraseRadius = Math.max(2, eraserSizeRef.current / 2);

      if (eraserMode === 'cut') {
        const d = `M ${pos.x} ${pos.y} L ${pos.x + 0.1} ${pos.y}`;
        activeEraserSvgDRef.current = d;
        activeEraserFreehandDRef.current = `M ${pos.x} ${pos.y}`;
        activeEraserGuideNeedsClearRef.current = eraserStraightSessionRef.current;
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
          filterSurvivingSelection(updatedContours);
        }
      }
      return true;
    },
    [
      contoursRef,
      eraserMode,
      eraserSize,
      eraserStraightMode,
      filterSurvivingSelection,
      onChangeContours,
      onCommitHistory,
      selectedContourId,
      selectedContourIds,
      selectedNodeId,
      selectedNodeIds,
      explicitlyReleasedPointersRef,
    ]
  );

  const handleEraserPointerMove = useCallback(
    (pos: Point, e?: React.PointerEvent<SVGSVGElement>) => {
      if (!isErasingRef.current) return false;

      const prevPos = lastErasePosRef.current || pos;

      if (eraserMode === 'cut') {
        lastRawCutPosRef.current = pos;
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
          activeEraserFreehandDRef.current = '';
          activeEraserGuideNeedsClearRef.current = true;
          const d = `M ${startPos.x} ${startPos.y} L ${endPos.x} ${endPos.y}`;
          activeEraserSvgDRef.current = d;
          scheduleCutPreviewDom(d, d);
        } else {
          const pts = eraserStrokePointsRef.current;
          const prevAdded = pts[pts.length - 1];
          if (prevAdded && Math.hypot(pos.x - prevAdded.x, pos.y - prevAdded.y) < 0.5) {
            return true;
          }
          lastErasePosRef.current = pos;
          pts.push(pos);
          if (!activeEraserFreehandDRef.current) {
            let rebuilt = `M ${pts[0].x} ${pts[0].y}`;
            for (let i = 1; i < pts.length; i++) {
              rebuilt += ` L ${pts[i].x} ${pts[i].y}`;
            }
            activeEraserFreehandDRef.current = rebuilt;
          } else {
            activeEraserFreehandDRef.current += ` L ${pos.x} ${pos.y}`;
          }
          const d = activeEraserFreehandDRef.current;
          activeEraserSvgDRef.current = d;
          let guideD: string | null = null;
          if (activeEraserGuideNeedsClearRef.current) {
            activeEraserGuideNeedsClearRef.current = false;
            guideD = '';
          }
          scheduleCutPreviewDom(d, guideD);
        }
      } else {
        // Stroke / node mode: record every point in the frame so fast
        // curved or zig-zag drags never drop intermediate segments.
        eraserStrokePointsRef.current.push(pos);
        if (pendingEraseRef.current === null) {
          pendingEraseRef.current = { prevPos, points: [pos] };
        } else {
          pendingEraseRef.current.points.push(pos);
        }
        if (eraseRafRef.current === null) {
          eraseRafRef.current = requestAnimationFrame(() => {
            eraseRafRef.current = null;
            applyPendingErase();
          });
        }
      }
      return true;
    },
    [
      applyPendingErase,
      eraserMode,
      eraserStraightMode,
      scheduleCutPreviewDom,
    ]
  );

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
  }, [eraserStraightMode, scheduleCutPreviewDom]);

  const handleEraserPointerUp = useCallback(
    (e?: React.PointerEvent<SVGSVGElement>) => {
      if (!isErasingRef.current) return false;

      // Apply the last move's erase before finishing the session, so
      // the final segment is not lost when pointerup arrives within
      // the same frame as the last move.
      flushPendingErase();
      cancelCutPreviewDom();

      try {
        if (e && (e.currentTarget as Element).hasPointerCapture?.(e.pointerId)) {
          explicitlyReleasedPointersRef?.current.set(e.pointerId, Date.now());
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
      lastRawCutPosRef.current = null;
      eraserStartPosRef.current = null;
      eraserStraightSessionRef.current = false;
      setIsEraserStraightDrag(false);
      activeEraserSvgDRef.current = '';
      activeEraserFreehandDRef.current = '';
      activeEraserGuideNeedsClearRef.current = false;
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
          filterSurvivingSelection(updated);
          showCanvasToast(usedStraight && hasDragSegment ? '直線でパスを切断・削り取りました' : 'パスを削り・分割しました');
        }
      } else if (erasedAnyInSessionRef.current) {
        erasedAnyInSessionRef.current = false;
        filterSurvivingSelection(contoursRef.current || []);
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
      cancelCutPreviewDom,
      filterSurvivingSelection,
      flushPendingErase,
      onChangeContours,
      onCommitHistory,
      showCanvasToast,
      explicitlyReleasedPointersRef,
    ]
  );

  const handleEraserPointerCancel = useCallback(
    (e?: React.PointerEvent<SVGSVGElement>) => {
      if (!isErasingRef.current) return false;

      try {
        if (e && (e.currentTarget as Element).hasPointerCapture?.(e.pointerId)) {
          explicitlyReleasedPointersRef?.current.set(e.pointerId, Date.now());
          (e.currentTarget as Element).releasePointerCapture(e.pointerId);
        }
      } catch {}

      // Flush before reading hadCommitted: the last move's erase may
      // still be pending, and the undo below must revert it too.
      flushPendingErase();

      const hadCommitted = erasedAnyInSessionRef.current;
      const prevSelection = preSessionSelectionRef.current;
      resetEraserVisuals();

      if (hadCommitted) {
        onUndo?.();
        if (prevSelection) {
          if (prevSelection.contourIds.length > 0) {
            setSelectedContourIds(prevSelection.contourIds);
          } else {
            setSelectedContourId(prevSelection.contourId);
          }
          if (setSelectedNodeIds) {
            if (prevSelection.nodeIds.length > 0) {
              setSelectedNodeIds(prevSelection.nodeIds);
            } else {
              setSelectedNodeId(prevSelection.nodeId);
            }
          } else {
            setSelectedNodeId(prevSelection.nodeId);
          }
        }
      }
      return true;
    },
    [flushPendingErase, onUndo, resetEraserVisuals, setSelectedContourId, setSelectedContourIds, setSelectedNodeId, setSelectedNodeIds, explicitlyReleasedPointersRef]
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
