import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  PathContour,
  Point,
  GridSettings,
  SnapGuideLine,
  CustomGuideline,
  SnapMetrics,
} from '../../../types';
import { getContoursBoundingBox } from '../../../utils/path';
import { createSnapTargetCache, type SnapTargetCache } from '../../../utils/snap';
import { getLiveViewport } from '../viewportStore';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
import {
  areSnapGuidesEqual,
  computeTransformSessionFrame,
  type TransformHandleType,
  type TransformSessionData,
} from './transformSessionGeometry';

export type { TransformHandleType, TransformSessionData };

export interface UseTransformSessionOptions {
  contours: PathContour[];
  contoursRef?: React.MutableRefObject<PathContour[]>;
  selectedContourIds: string[];
  screenToCanvas: (clientX: number, clientY: number) => Point;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  /** Remove the history entry a cancelled drag committed, if it matches the restored contours. */
  onDiscardLastHistory?: (initialContours: PathContour[]) => void;
  gridSettings: GridSettings;
  snapMetrics: SnapMetrics;
  customGuidelines: CustomGuideline[];
  zoom: number;
  zoomRef?: React.MutableRefObject<number>;
  setActiveSnapGuides: React.Dispatch<React.SetStateAction<SnapGuideLine[]>>;
  isGlyphLocked?: boolean;
  showCanvasToast?: (title: string, desc?: string) => void;
}

export function useTransformSession({
  contours,
  contoursRef,
  selectedContourIds,
  screenToCanvas,
  onChangeContours,
  onCommitHistory,
  onDiscardLastHistory,
  gridSettings,
  snapMetrics,
  customGuidelines,
  zoom,
  zoomRef,
  setActiveSnapGuides,
  isGlyphLocked = false,
  showCanvasToast,
}: UseTransformSessionOptions) {
  const [transformSession, setTransformSession] = useState<TransformSessionData | null>(null);
  const transformSessionRef = useRef<TransformSessionData | null>(null);
  const [rotateDisplayAngle, setRotateDisplayAngle] = useState<number | null>(null);
  const pendingTransformContoursRef = useRef<PathContour[] | null>(null);
  const pendingTransformGuidesRef = useRef<SnapGuideLine[] | null>(null);
  const pendingRotateAngleRef = useRef<number | null>(null);
  const pendingTransformMoveRef = useRef<{
    pos: Point;
    altKey: boolean;
    shiftKey: boolean;
    targetIds: string[];
  } | null>(null);
  const transformRafRef = useRef<number | null>(null);
  const hasCommittedTransformHistoryRef = useRef<boolean>(false);

  // Session-scoped snap target cache (B-new-3): during a transform
  // drag the other contours, metrics, guides and settings do not
  // change, so the snap target list is built once per session and
  // reused on every pointermove instead of rebuilt per call.
  const snapTargetCacheRef = useRef<SnapTargetCache | null>(null);
  if (snapTargetCacheRef.current === null) {
    snapTargetCacheRef.current = createSnapTargetCache();
  }

  // snapThresholdPx is read through a ref so the pointer callbacks always
  // see the current value without re-creating them on every change.
  const { preferences } = useUserPreferences();
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;

  useEffect(() => {
    return () => {
      if (transformRafRef.current != null) {
        cancelAnimationFrame(transformRafRef.current);
      }
    };
  }, []);

  const handleTransformPointerDown = useCallback(
    (
      e: React.PointerEvent,
      handle: TransformHandleType,
      overrideTargetIds?: string[]
    ): boolean => {
      if (e.pointerType === 'mouse' && e.button !== 0) return false;
      e.stopPropagation();
      if (isGlyphLocked) {
        showCanvasToast?.('この文字は編集ロックされています', '解除してから変形してください');
        return false;
      }
      const targetIds = overrideTargetIds || selectedContourIds;
      if (targetIds.length === 0) return false;
      const currentContours = contoursRef?.current || contours;
      const targetIdSet = new Set(targetIds);
      const targetContours = currentContours.filter((c) => targetIdSet.has(c.id));
      if (targetContours.length === 0) return false;

      try {
        const el = e.currentTarget as Element;
        (el.closest?.('svg') || el).setPointerCapture?.(e.pointerId);
      } catch {
        // Ignored
      }
      hasCommittedTransformHistoryRef.current = false;

      const bbox = getContoursBoundingBox(targetContours);
      const pos = screenToCanvas(e.clientX, e.clientY);
      const allInitialNodes = targetContours.flatMap((c) => c.nodes.map((n) => ({ x: n.x, y: n.y })));
      const nextSession: TransformSessionData = {
        handle,
        startPoint: pos,
        initialBBox: bbox,
        initialContours: targetContours,
        targetIds: [...targetIds],
        allInitialNodes,
        pointerId: typeof e.pointerId === 'number' ? e.pointerId : undefined,
        pointerType: e.pointerType,
        hasActivated: false,
      };
      transformSessionRef.current = nextSession;
      setTransformSession(nextSession);
      return true;
    },
    [isGlyphLocked, showCanvasToast, selectedContourIds, contours, contoursRef, screenToCanvas]
  );

  const computeTransformFrame = useCallback(
    (
      move: { pos: Point; altKey: boolean; shiftKey: boolean; targetIds: string[] },
      activeSession: TransformSessionData
    ) => {
      const currentContours = contoursRef?.current || contours;
      const liveZoom = Math.max(0.1, zoomRef?.current || getLiveViewport()?.zoom || zoom || 1);
      const result = computeTransformSessionFrame({
        move,
        activeSession,
        currentContours,
        gridSettings,
        snapMetrics,
        customGuidelines,
        liveZoom,
        snapThresholdPx: preferencesRef.current.snapThresholdPx,
        snapTargetCache: snapTargetCacheRef.current!,
      });
      pendingTransformGuidesRef.current = result.guides;
      if (result.rotateAngle !== undefined) {
        pendingRotateAngleRef.current = result.rotateAngle;
      }
      if (contoursRef) {
        contoursRef.current = result.nextContours;
      }
      pendingTransformContoursRef.current = result.nextContours;
    },
    [gridSettings, contours, contoursRef, zoom, zoomRef, snapMetrics, customGuidelines]
  );

  const handleTransformPointerMove = useCallback(
    (pos: Point, e: React.PointerEvent<SVGSVGElement>): boolean => {
      const activeSession = transformSessionRef.current || transformSession;
      const activeTargetIds =
        activeSession?.targetIds && activeSession.targetIds.length > 0
          ? activeSession.targetIds
          : selectedContourIds;
      if (!activeSession || activeTargetIds.length === 0) {
        return false;
      }

      if (
        activeSession.pointerId != null &&
        typeof e.pointerId === 'number' &&
        activeSession.pointerId !== e.pointerId
      ) {
        return false;
      }

      // If pointerup happened outside the canvas/iframe, a subsequent mouse
      // hover with buttons === 0 must end the stale transform instead of
      // continuing to stretch or move on hover.
      if (
        e.pointerType === 'mouse' &&
        typeof e.buttons === 'number' &&
        (e.buttons & 1) === 0
      ) {
        if (transformRafRef.current != null) {
          cancelAnimationFrame(transformRafRef.current);
          transformRafRef.current = null;
        }
        if (pendingTransformMoveRef.current) {
          const pendingMove = pendingTransformMoveRef.current;
          pendingTransformMoveRef.current = null;
          computeTransformFrame(pendingMove, activeSession);
        }
        pendingTransformGuidesRef.current = null;
        pendingRotateAngleRef.current = null;
        if (pendingTransformContoursRef.current) {
          if (!hasCommittedTransformHistoryRef.current) {
            onCommitHistory?.();
            hasCommittedTransformHistoryRef.current = true;
          }
          if (contoursRef) {
            contoursRef.current = pendingTransformContoursRef.current;
          }
          onChangeContours(pendingTransformContoursRef.current, { skipHistory: true });
          pendingTransformContoursRef.current = null;
        }
        hasCommittedTransformHistoryRef.current = false;
        transformSessionRef.current = null;
        setTransformSession(null);
        setRotateDisplayAngle((prev) => (prev === null ? prev : null));
        setActiveSnapGuides((prev) => (prev.length === 0 ? prev : []));
        return false;
      }

      const { startPoint } = activeSession;
      const rawDx = pos.x - startPoint.x;
      const rawDy = pos.y - startPoint.y;

      // Require a small screen-space drag threshold (3px) before mutating or
      // snapping so clicks, touch jitter, or immediate pinch transitions never
      // jump onto a nearby snap guide.
      if (!activeSession.hasActivated) {
        const liveZoom = Math.max(0.1, zoomRef?.current || getLiveViewport()?.zoom || zoom || 1);
        const dragThreshold = 3 / liveZoom;
        if (Math.hypot(rawDx, rawDy) < dragThreshold) {
          return true;
        }
        activeSession.hasActivated = true;
      }

      const movePayload = {
        pos,
        altKey: e.altKey,
        shiftKey: e.shiftKey,
        targetIds: activeTargetIds,
      };

      if (transformRafRef.current == null) {
        pendingTransformMoveRef.current = null;
        computeTransformFrame(movePayload, activeSession);
        let didRunSync = false;
        const rafId = requestAnimationFrame(() => {
          didRunSync = true;
          transformRafRef.current = null;
          const pendingMove = pendingTransformMoveRef.current;
          const liveSession = transformSessionRef.current || transformSession;
          if (pendingMove && liveSession) {
            pendingTransformMoveRef.current = null;
            computeTransformFrame(pendingMove, liveSession);
          }
          if (pendingTransformGuidesRef.current !== null) {
            const guidesToApply = pendingTransformGuidesRef.current;
            pendingTransformGuidesRef.current = null;
            setActiveSnapGuides((prev) =>
              areSnapGuidesEqual(prev, guidesToApply) ? prev : guidesToApply
            );
          }
          if (pendingRotateAngleRef.current !== null) {
            const degToApply = pendingRotateAngleRef.current;
            pendingRotateAngleRef.current = null;
            setRotateDisplayAngle((prev) => (prev === degToApply ? prev : degToApply));
          }
          if (pendingTransformContoursRef.current) {
            if (!hasCommittedTransformHistoryRef.current) {
              onCommitHistory?.();
              hasCommittedTransformHistoryRef.current = true;
            }
            onChangeContours(pendingTransformContoursRef.current, { skipHistory: true });
          }
        });
        if (!didRunSync) {
          transformRafRef.current = rafId;
        }
      } else {
        // Additional pointermove events arriving before the scheduled rAF
        // coalesce here and skip redundant snap/transform work.
        pendingTransformMoveRef.current = movePayload;
      }
      return true;
    },
    [
      transformSession,
      selectedContourIds,
      zoom,
      zoomRef,
      contoursRef,
      computeTransformFrame,
      setActiveSnapGuides,
      onChangeContours,
      onCommitHistory,
    ]
  );

  const handleTransformPointerUp = useCallback((): boolean => {
    const activeSession = transformSessionRef.current || transformSession;
    if (!activeSession) return false;
    if (transformRafRef.current != null) {
      cancelAnimationFrame(transformRafRef.current);
      transformRafRef.current = null;
    }
    if (pendingTransformMoveRef.current) {
      const pendingMove = pendingTransformMoveRef.current;
      pendingTransformMoveRef.current = null;
      computeTransformFrame(pendingMove, activeSession);
    }
    pendingTransformGuidesRef.current = null;
    pendingRotateAngleRef.current = null;
    if (pendingTransformContoursRef.current) {
      if (!hasCommittedTransformHistoryRef.current) {
        onCommitHistory?.();
        hasCommittedTransformHistoryRef.current = true;
      }
      if (contoursRef) {
        contoursRef.current = pendingTransformContoursRef.current;
      }
      onChangeContours(pendingTransformContoursRef.current, { skipHistory: true });
      pendingTransformContoursRef.current = null;
    }
    hasCommittedTransformHistoryRef.current = false;
    transformSessionRef.current = null;
    setTransformSession(null);
    setRotateDisplayAngle((prev) => (prev === null ? prev : null));
    setActiveSnapGuides([]);
    return true;
  }, [transformSession, computeTransformFrame, contoursRef, onChangeContours, onCommitHistory, setActiveSnapGuides]);

  const cancelTransformSession = useCallback((options?: { skipRestore?: boolean }) => {
    if (transformRafRef.current != null) {
      cancelAnimationFrame(transformRafRef.current);
      transformRafRef.current = null;
    }
    pendingTransformMoveRef.current = null;
    pendingTransformGuidesRef.current = null;
    pendingRotateAngleRef.current = null;
    pendingTransformContoursRef.current = null;
    // Capture whether the drag already committed history before resetting
    // the flag: only then is there a phantom entry to remove.
    const hadCommittedHistory = hasCommittedTransformHistoryRef.current;
    hasCommittedTransformHistoryRef.current = false;
    const activeSession = transformSessionRef.current || transformSession;
    transformSessionRef.current = null;
    if (activeSession && !options?.skipRestore) {
      const initialMap = new Map(activeSession.initialContours.map((c) => [c.id, c]));
      const currentContours = contoursRef?.current || contours;
      const restoredContours = currentContours.map((c) => initialMap.get(c.id) || c);
      if (contoursRef) {
        contoursRef.current = restoredContours;
      }
      onChangeContours(restoredContours, { skipHistory: true });
      if (hadCommittedHistory) {
        // The drag's RAF callback committed the pre-drag glyph and the
        // contours are now restored to exactly that state, so the top
        // undo entry is a phantom: drop it so the next Ctrl+Z undoes
        // the previous real edit instead of doing nothing.
        onDiscardLastHistory?.(activeSession.initialContours);
      }
    }
    setTransformSession(null);
    setRotateDisplayAngle((prev) => (prev === null ? prev : null));
    setActiveSnapGuides([]);
  }, [transformSession, contours, contoursRef, onChangeContours, onDiscardLastHistory, setActiveSnapGuides]);

  return {
    transformSession,
    setTransformSession,
    rotateDisplayAngle,
    handleTransformPointerDown,
    handleTransformPointerMove,
    handleTransformPointerUp,
    cancelTransformSession,
    reset: cancelTransformSession,
    pendingTransformContoursRef,
  };
}
