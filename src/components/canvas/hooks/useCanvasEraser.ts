import React, { useRef, useCallback, useEffect } from 'react';
import { PathContour, Point, ToolMode } from '../../../types';
import { eraseContoursAtPoint } from '../../../utils/path';
import { useCanvasEraserPrefs } from './useCanvasEraserPrefs';
import { useCanvasEraserCutPreview } from './useCanvasEraserCutPreview';
import {
  commitCutStrokeOnUp,
  filterSurvivingEraserSelection,
  updateCutMoveStroke,
} from './canvasEraserMoveAndCut';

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
  toolMode,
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
  const {
    eraserMode,
    eraserModeRef,
    setEraserMode,
    eraserSize,
    eraserSizeRef,
    setEraserSize,
    eraserStraightMode,
    setEraserStraightMode,
    isEraserStraightDrag,
    setIsEraserStraightDrag,
  } = useCanvasEraserPrefs(toolMode);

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

  const { scheduleCutPreviewDom, cancelCutPreviewDom } = useCanvasEraserCutPreview({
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
  });

  const selectedContourIdsRef = useRef(selectedContourIds);
  selectedContourIdsRef.current = selectedContourIds;

  const filterSurvivingSelection = useCallback(
    (survivingContours: PathContour[]) =>
      filterSurvivingEraserSelection({
        survivingContours,
        selectedContourIdsRef,
        setSelectedContourIds,
        setSelectedContourId,
        setSelectedNodeIds,
        setSelectedNodeId,
      }),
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
    eraserSizeRef,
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
  }, [cancelCutPreviewDom, flushPendingErase, setIsEraserStraightDrag]);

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
      eraserSizeRef,
      eraserStraightMode,
      filterSurvivingSelection,
      onChangeContours,
      onCommitHistory,
      selectedContourId,
      selectedContourIds,
      selectedNodeId,
      selectedNodeIds,
      setIsEraserStraightDrag,
      explicitlyReleasedPointersRef,
    ]
  );

  const handleEraserPointerMove = useCallback(
    (pos: Point, e?: React.PointerEvent<SVGSVGElement>) => {
      if (!isErasingRef.current) return false;

      const prevPos = lastErasePosRef.current || pos;

      if (eraserMode === 'cut') {
        updateCutMoveStroke({
          pos,
          prevPos,
          shiftHeld: Boolean(e?.shiftKey),
          eraserStraightMode,
          eraserStraightSessionRef,
          setIsEraserStraightDrag,
          lastRawCutPosRef,
          lastErasePosRef,
          eraserStartPosRef,
          eraserStrokePointsRef,
          activeEraserFreehandDRef,
          activeEraserGuideNeedsClearRef,
          activeEraserSvgDRef,
          scheduleCutPreviewDom,
        });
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
      setIsEraserStraightDrag,
    ]
  );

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
        const rawPts = eraserStrokePointsRef.current;
        eraserStrokePointsRef.current = [];
        commitCutStrokeOnUp({
          rawPts,
          eraserSize,
          usedStraight: usedStraight,
          contoursRef,
          onCommitHistory,
          onChangeContours,
          filterSurvivingSelection,
          showCanvasToast,
        });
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
      setIsEraserStraightDrag,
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
    [
      flushPendingErase,
      onUndo,
      resetEraserVisuals,
      setSelectedContourId,
      setSelectedContourIds,
      setSelectedNodeId,
      setSelectedNodeIds,
      explicitlyReleasedPointersRef,
    ]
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
