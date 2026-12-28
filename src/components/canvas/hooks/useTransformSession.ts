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
import { transformSpiroMeta } from '../../../utils/path/stroke_modules/spiro';
import {
  snapContourMovement,
  snapSinglePoint,
  getSnapThreshold,
  createSnapTargetCache,
  type SnapTargetCache,
} from '../../../utils/snap';
import { getLiveViewport } from '../viewportStore';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';

function areSnapGuidesEqual(a: SnapGuideLine[], b: SnapGuideLine[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ga = a[i];
    const gb = b[i];
    if (
      ga.id !== gb.id ||
      ga.type !== gb.type ||
      ga.position !== gb.position ||
      ga.targetType !== gb.targetType ||
      ga.targetName !== gb.targetName ||
      ga.snapPoint?.x !== gb.snapPoint?.x ||
      ga.snapPoint?.y !== gb.snapPoint?.y
    ) {
      return false;
    }
  }
  return true;
}

export type TransformHandleType =
  | 'move'
  | 'rotate'
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w';

export interface TransformSessionData {
  handle: TransformHandleType;
  startPoint: Point;
  initialBBox: ReturnType<typeof getContoursBoundingBox>;
  initialContours: PathContour[];
  targetIds: string[];
  allInitialNodes?: Point[];
  pointerId?: number;
  pointerType?: string;
  hasActivated?: boolean;
}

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
      const { pos, altKey, shiftKey, targetIds: activeTargetIds } = move;
      const activeTargetIdSet = new Set(activeTargetIds);
      const currentContours = contoursRef?.current || contours;
      const { handle, startPoint, initialBBox, initialContours, allInitialNodes: precomputedNodes } =
        activeSession;
      const rawDx = pos.x - startPoint.x;
      const rawDy = pos.y - startPoint.y;

      if (handle === 'move') {
        let finalDx = rawDx;
        let finalDy = rawDy;

        if (!altKey && (Boolean(gridSettings.snapToGuides) || Boolean(gridSettings.snapToGrid))) {
          const otherContours = currentContours.filter((c) => !activeTargetIdSet.has(c.id));
          const liveZoom = Math.max(0.1, zoomRef?.current || getLiveViewport()?.zoom || zoom || 1);
          const snapThreshold = getSnapThreshold(liveZoom, preferencesRef.current.snapThresholdPx);
          const allInitialNodes = precomputedNodes || initialContours.flatMap((c) => c.nodes);
          const snapResult = snapContourMovement(
            initialBBox,
            rawDx,
            rawDy,
            otherContours,
            snapMetrics,
            customGuidelines,
            snapThreshold,
            allInitialNodes,
            gridSettings,
            snapTargetCacheRef.current!
          );
          finalDx = snapResult.dx;
          finalDy = snapResult.dy;
          pendingTransformGuidesRef.current = snapResult.activeGuides;
        } else {
          pendingTransformGuidesRef.current = [];
        }

        const updatedMap = new Map<string, PathContour>();
        for (const ic of initialContours) {
          updatedMap.set(ic.id, {
            ...ic,
            nodes: ic.nodes.map((n) => ({
              ...n,
              x: Math.round(n.x + finalDx),
              y: Math.round(n.y + finalDy),
              handleIn: n.handleIn
                ? { x: Math.round(n.handleIn.x + finalDx), y: Math.round(n.handleIn.y + finalDy) }
                : null,
              handleOut: n.handleOut
                ? { x: Math.round(n.handleOut.x + finalDx), y: Math.round(n.handleOut.y + finalDy) }
                : null,
            })),
            ...(ic.spiroMeta?.enabled
              ? {
                  spiroMeta: transformSpiroMeta(
                    ic.spiroMeta,
                    (p) => ({ x: p.x + finalDx, y: p.y + finalDy }),
                    Math.round
                  ),
                }
              : {}),
          });
        }

        const nextContours = currentContours.map((c) => updatedMap.get(c.id) || c);
        if (contoursRef) {
          contoursRef.current = nextContours;
        }
        pendingTransformContoursRef.current = nextContours;
        return;
      }

      if (handle === 'rotate') {
        pendingTransformGuidesRef.current = [];
        const { centerX, centerY } = initialBBox;
        const startAngle = Math.atan2(startPoint.y - centerY, startPoint.x - centerX);
        const currAngle = Math.atan2(pos.y - centerY, pos.x - centerX);
        let delta = currAngle - startAngle;

        if (shiftKey) {
          const step = (15 * Math.PI) / 180;
          delta = Math.round(delta / step) * step;
        }

        const deg = Math.round((delta * 180) / Math.PI);
        pendingRotateAngleRef.current = deg;

        const cos = Math.cos(delta);
        const sin = Math.sin(delta);

        const rotPoint = (p: Point) => {
          const rx = p.x - centerX;
          const ry = p.y - centerY;
          return {
            x: Math.round(centerX + rx * cos - ry * sin),
            y: Math.round(centerY + rx * sin + ry * cos),
          };
        };

        const updatedMap = new Map<string, PathContour>();
        for (const ic of initialContours) {
          updatedMap.set(ic.id, {
            ...ic,
            nodes: ic.nodes.map((n) => ({
              ...n,
              ...rotPoint({ x: n.x, y: n.y }),
              handleIn: n.handleIn ? rotPoint(n.handleIn) : null,
              handleOut: n.handleOut ? rotPoint(n.handleOut) : null,
            })),
            ...(ic.spiroMeta?.enabled
              ? { spiroMeta: transformSpiroMeta(ic.spiroMeta, rotPoint) }
              : {}),
          });
        }

        const nextContours = currentContours.map((c) => updatedMap.get(c.id) || c);
        if (contoursRef) {
          contoursRef.current = nextContours;
        }
        pendingTransformContoursRef.current = nextContours;
        return;
      }

      // Handle Resizing (8 Handles: nw, n, ne, e, se, s, sw, w)
      const { minX, minY, maxX, maxY, width, height } = initialBBox;
      const hasWidth = width >= 1e-3;
      const hasHeight = height >= 1e-3;
      const safeW = Math.max(1, width);
      const safeH = Math.max(1, height);
      const minW = Math.min(8, safeW);
      const minH = Math.min(8, safeH);

      // Compute the target edge relative to the initial bounding-box edge so
      // clicking anywhere inside a padded handle hitbox never introduces an
      // instant offset stretch on the first drag frame.
      const edgeTargetX =
        handle === 'e' || handle === 'ne' || handle === 'se'
          ? maxX + rawDx
          : handle === 'w' || handle === 'nw' || handle === 'sw'
          ? minX + rawDx
          : pos.x;
      const edgeTargetY =
        handle === 's' || handle === 'se' || handle === 'sw'
          ? maxY + rawDy
          : handle === 'n' || handle === 'ne' || handle === 'nw'
          ? minY + rawDy
          : pos.y;

      let snapX = edgeTargetX;
      let snapY = edgeTargetY;

      const isHorizontalOnly = handle === 'e' || handle === 'w';
      const isVerticalOnly = handle === 'n' || handle === 's';
      let activeResizeGuides: SnapGuideLine[] = [];

      if (
        !altKey &&
        (Boolean(gridSettings.snapToGuides) || Boolean(gridSettings.snapToGrid)) &&
        !(isHorizontalOnly && !hasWidth) &&
        !(isVerticalOnly && !hasHeight) &&
        (hasWidth || hasHeight)
      ) {
        const otherContours = currentContours.filter((c) => !activeTargetIdSet.has(c.id));
        const liveZoom = Math.max(0.1, zoomRef?.current || getLiveViewport()?.zoom || zoom || 1);
        const snapThreshold = getSnapThreshold(liveZoom, preferencesRef.current.snapThresholdPx);
        const snapResult = snapSinglePoint(
          { x: edgeTargetX, y: edgeTargetY },
          otherContours,
          snapMetrics,
          customGuidelines,
          snapThreshold,
          gridSettings,
          undefined,
          undefined,
          snapTargetCacheRef.current!
        );
        if (isHorizontalOnly) {
          snapX = snapResult.point.x;
          activeResizeGuides = snapResult.activeGuides.filter((g) => g.type === 'v');
        } else if (isVerticalOnly) {
          snapY = snapResult.point.y;
          activeResizeGuides = snapResult.activeGuides.filter((g) => g.type === 'h');
        } else {
          snapX = snapResult.point.x;
          snapY = snapResult.point.y;
          activeResizeGuides = snapResult.activeGuides.filter((g) =>
            g.type === 'v' ? hasWidth : hasHeight
          );
        }
      }

      let scaleX = 1;
      let scaleY = 1;
      let anchorX = minX;
      let anchorY = minY;

      const isPreserveAspect = shiftKey;

      const computeAspectScale = (
        newW: number,
        newH: number
      ): { scale: number; axis: 'x' | 'y' } => {
        const minScale =
          !hasWidth
            ? minH / safeH
            : !hasHeight
            ? minW / safeW
            : Math.min(minW / safeW, minH / safeH);
        const clampedMin = Math.min(1, minScale);
        if (!hasWidth) {
          return { scale: Math.max(clampedMin, newH / safeH), axis: 'y' };
        }
        if (!hasHeight) {
          return { scale: Math.max(clampedMin, newW / safeW), axis: 'x' };
        }
        const sx = newW / safeW;
        const sy = newH / safeH;
        const useX = Math.abs(sx - 1) >= Math.abs(sy - 1);
        return { scale: Math.max(clampedMin, useX ? sx : sy), axis: useX ? 'x' : 'y' };
      };

      const applyCornerScale = (newW: number, newH: number) => {
        if (isPreserveAspect) {
          const { scale, axis } = computeAspectScale(newW, newH);
          scaleX = hasWidth ? scale : 1;
          scaleY = hasHeight ? scale : 1;
          activeResizeGuides = activeResizeGuides.filter((g) =>
            axis === 'x' ? g.type === 'v' : g.type === 'h'
          );
        } else {
          scaleX = hasWidth ? newW / safeW : 1;
          scaleY = hasHeight ? newH / safeH : 1;
        }
      };

      switch (handle) {
        case 'se': {
          anchorX = minX;
          anchorY = minY;
          const newW = Math.max(minW, snapX - minX);
          const newH = Math.max(minH, snapY - minY);
          applyCornerScale(newW, newH);
          break;
        }
        case 'nw': {
          anchorX = maxX;
          anchorY = maxY;
          const newW = Math.max(minW, maxX - snapX);
          const newH = Math.max(minH, maxY - snapY);
          applyCornerScale(newW, newH);
          break;
        }
        case 'ne': {
          anchorX = minX;
          anchorY = maxY;
          const newW = Math.max(minW, snapX - minX);
          const newH = Math.max(minH, maxY - snapY);
          applyCornerScale(newW, newH);
          break;
        }
        case 'sw': {
          anchorX = maxX;
          anchorY = minY;
          const newW = Math.max(minW, maxX - snapX);
          const newH = Math.max(minH, snapY - minY);
          applyCornerScale(newW, newH);
          break;
        }
        case 'e': {
          anchorX = minX;
          anchorY = minY;
          const newW = Math.max(minW, snapX - minX);
          scaleX = hasWidth ? newW / safeW : 1;
          scaleY = 1;
          break;
        }
        case 'w': {
          anchorX = maxX;
          anchorY = minY;
          const newW = Math.max(minW, maxX - snapX);
          scaleX = hasWidth ? newW / safeW : 1;
          scaleY = 1;
          break;
        }
        case 's': {
          anchorX = minX;
          anchorY = minY;
          const newH = Math.max(minH, snapY - minY);
          scaleX = 1;
          scaleY = hasHeight ? newH / safeH : 1;
          break;
        }
        case 'n': {
          anchorX = minX;
          anchorY = maxY;
          const newH = Math.max(minH, maxY - snapY);
          scaleX = 1;
          scaleY = hasHeight ? newH / safeH : 1;
          break;
        }
      }

      pendingTransformGuidesRef.current = activeResizeGuides;

      const transformPoint = (p: Point): Point => {
        let nx: number;
        let ny: number;
        if (handle === 'nw' || handle === 'w' || handle === 'sw') {
          nx = anchorX - (anchorX - p.x) * scaleX;
        } else {
          nx = anchorX + (p.x - anchorX) * scaleX;
        }

        if (handle === 'nw' || handle === 'n' || handle === 'ne') {
          ny = anchorY - (anchorY - p.y) * scaleY;
        } else {
          ny = anchorY + (p.y - anchorY) * scaleY;
        }

        return { x: Math.round(nx), y: Math.round(ny) };
      };

      const updatedMap = new Map<string, PathContour>();
      for (const ic of initialContours) {
        updatedMap.set(ic.id, {
          ...ic,
          nodes: ic.nodes.map((n) => ({
            ...n,
            ...transformPoint({ x: n.x, y: n.y }),
            handleIn: n.handleIn ? transformPoint(n.handleIn) : null,
            handleOut: n.handleOut ? transformPoint(n.handleOut) : null,
          })),
          ...(ic.spiroMeta?.enabled
            ? { spiroMeta: transformSpiroMeta(ic.spiroMeta, transformPoint) }
            : {}),
        });
      }

      const nextContours = currentContours.map((c) => updatedMap.get(c.id) || c);
      if (contoursRef) {
        contoursRef.current = nextContours;
      }
      pendingTransformContoursRef.current = nextContours;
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
