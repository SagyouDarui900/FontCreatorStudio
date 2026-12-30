import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Point, PathContour, ToolMode, GridSettings, SnapGuideLine, CustomGuideline, SnapMetrics } from '../../../types';
import {
  DEFAULT_SHAPE_PARAMETERS,
  ShapeParameters,
  createShapeContoursFromPoints,
  isShapeToolMode,
} from '../../../utils/path';
import { snapSinglePoint, getSnapThreshold } from '../../../utils/snap';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';

export { isShapeToolMode };

interface UseShapeCreationOptions {
  toolMode: ToolMode;
  brushWidth: number;
  zoom: number;
  unitsPerEm?: number;
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  snapMetrics: SnapMetrics;
  customGuidelines: CustomGuideline[];
  gridSettings: GridSettings;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  setActiveSnapGuides: (guides: SnapGuideLine[]) => void;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
}

export function useShapeCreation({
  toolMode,
  brushWidth: _brushWidth,
  zoom,
  unitsPerEm = 1000,
  contours,
  contoursRef,
  snapMetrics,
  customGuidelines,
  gridSettings,
  onChangeContours,
  onCommitHistory,
  setActiveSnapGuides,
  setSelectedContourIds,
  setSelectedContourId,
}: UseShapeCreationOptions) {
  const isShapeTool = isShapeToolMode(toolMode);

  // snapThresholdPx is read through a ref so the pointer callbacks always
  // see the current value without re-creating them on every change.
  const { preferences } = useUserPreferences();
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;

  const [shapeStartPoint, setShapeStartPoint] = useState<Point | null>(null);
  const [shapeCurrentPoint, setShapeCurrentPoint] = useState<Point | null>(null);
  const latestShapePointRef = useRef<Point | null>(null);
  const shapeRafRef = useRef<number | null>(null);
  const [isShiftLockRatio, setIsShiftLockRatio] = useState<boolean>(false);
  const [isAltFromCenter, setIsAltFromCenter] = useState<boolean>(false);
  const [shapeParams, setShapeParams] = useState<ShapeParameters>(DEFAULT_SHAPE_PARAMETERS);
  const [dragKeyModifiers, setDragKeyModifiers] = useState<{ shiftKey: boolean; altKey: boolean }>({
    shiftKey: false,
    altKey: false,
  });
  const dragKeyModifiersRef = useRef<{ shiftKey: boolean; altKey: boolean }>({
    shiftKey: false,
    altKey: false,
  });
  dragKeyModifiersRef.current = dragKeyModifiers;

  useEffect(() => {
    return () => {
      if (shapeRafRef.current != null) {
        cancelAnimationFrame(shapeRafRef.current);
      }
    };
  }, []);

  // Keep Shift/Alt preview modifiers live even while the pointer is held still
  useEffect(() => {
    if (!isShapeTool || !shapeStartPoint) return;
    const syncModifiers = (e: KeyboardEvent) => {
      const next = { shiftKey: e.shiftKey, altKey: e.altKey };
      dragKeyModifiersRef.current = next;
      setDragKeyModifiers((prev) =>
        prev.shiftKey === next.shiftKey && prev.altKey === next.altKey ? prev : next
      );
    };
    const clearModifiers = () => {
      const next = { shiftKey: false, altKey: false };
      dragKeyModifiersRef.current = next;
      setDragKeyModifiers((prev) =>
        !prev.shiftKey && !prev.altKey ? prev : next
      );
    };
    window.addEventListener('keydown', syncModifiers);
    window.addEventListener('keyup', syncModifiers);
    window.addEventListener('blur', clearModifiers);
    return () => {
      window.removeEventListener('keydown', syncModifiers);
      window.removeEventListener('keyup', syncModifiers);
      window.removeEventListener('blur', clearModifiers);
    };
  }, [isShapeTool, shapeStartPoint]);

  const getShapeContoursFromPoints = useCallback(
    (
      mode: ToolMode,
      p1: Point,
      p2: Point,
      options?: { shiftKey?: boolean; altKey?: boolean; ignoreCenterMode?: boolean }
    ): PathContour[] => {
      return createShapeContoursFromPoints(mode, p1, p2, {
        shiftKey: options?.shiftKey,
        altKey: options?.altKey,
        ignoreCenterMode: options?.ignoreCenterMode,
        forceSquare: isShiftLockRatio,
        fromCenter: isAltFromCenter,
        lineWidth: shapeParams.lineWidth,
        params: shapeParams,
      });
    },
    [isAltFromCenter, isShiftLockRatio, shapeParams]
  );

  const handleShapePointerDown = useCallback((pos: Point, e: React.PointerEvent) => {
    if (!isShapeTool) return false;
    // M12: the start point snaps like the end point does, so the first
    // corner sits on a guide/grid line. A click-create is then centered
    // on the snapped start point as well.
    let startPos = pos;
    if (!e.altKey && (gridSettings.snapToGuides === true || gridSettings.snapToGrid)) {
      const currentContours = contoursRef.current || contours;
      const snapResult = snapSinglePoint(
        pos,
        currentContours,
        snapMetrics,
        customGuidelines,
        getSnapThreshold(zoom, preferencesRef.current.snapThresholdPx),
        gridSettings
      );
      startPos = snapResult.point;
      setActiveSnapGuides(snapResult.activeGuides);
    }
    latestShapePointRef.current = startPos;
    setShapeStartPoint(startPos);
    setShapeCurrentPoint(startPos);
    const nextMods = { shiftKey: e.shiftKey, altKey: e.altKey };
    dragKeyModifiersRef.current = nextMods;
    setDragKeyModifiers(nextMods);
    return true;
  }, [contours, contoursRef, customGuidelines, gridSettings, isShapeTool, setActiveSnapGuides, snapMetrics, zoom]);

  const handleShapePointerMove = useCallback(
    (pos: Point, e: React.PointerEvent) => {
      if (!isShapeTool || !shapeStartPoint) return false;

      const nextMods = { shiftKey: e.shiftKey, altKey: e.altKey };
      dragKeyModifiersRef.current = nextMods;
      setDragKeyModifiers((prev) =>
        prev.shiftKey === nextMods.shiftKey && prev.altKey === nextMods.altKey ? prev : nextMods
      );
      let snapPos = pos;
      // M13: Alt disables snapping here too. Alt keeps its other role
      // (draw from center, via isAltFromCenter/dragKeyModifiers), so
      // both behaviors coexist: Alt + drag draws from the center
      // without snapping.
      if (!e.altKey && (gridSettings.snapToGuides === true || gridSettings.snapToGrid === true)) {
        const currentContours = contoursRef.current || contours;
        const snapResult = snapSinglePoint(
          pos,
          currentContours,
          snapMetrics,
          customGuidelines,
          getSnapThreshold(zoom, preferencesRef.current.snapThresholdPx),
          gridSettings
        );
        snapPos = snapResult.point;
        setActiveSnapGuides(snapResult.activeGuides);
      } else {
        setActiveSnapGuides([]);
      }
      latestShapePointRef.current = snapPos;
      if (shapeRafRef.current == null) {
        shapeRafRef.current = requestAnimationFrame(() => {
          shapeRafRef.current = null;
          setShapeCurrentPoint(latestShapePointRef.current || snapPos);
        });
      }
      return true;
    },
    [contours, contoursRef, customGuidelines, gridSettings, isShapeTool, setActiveSnapGuides, shapeStartPoint, snapMetrics, zoom]
  );

  const handleShapePointerUp = useCallback(
    (_e: React.PointerEvent) => {
      const endPoint = latestShapePointRef.current || shapeCurrentPoint;
      if (!isShapeTool || !shapeStartPoint || !endPoint) return false;

      if (shapeRafRef.current != null) {
        cancelAnimationFrame(shapeRafRef.current);
        shapeRafRef.current = null;
      }
      const dist = Math.hypot(
        endPoint.x - shapeStartPoint.x,
        endPoint.y - shapeStartPoint.y
      );
      // L11: the click-vs-drag threshold must be constant on screen
      // (10 screen px), not 10 canvas units, or it is 30 screen px at
      // zoom 3 and 5.5 screen px at zoom 0.55.
      const isClickCreate = dist < 10 / (zoom || 1);
      const clickHalf = Math.max(40, Math.round((unitsPerEm || 1000) * 0.09));
      const p1 = isClickCreate
        ? toolMode === 'line'
          ? { x: shapeStartPoint.x - clickHalf, y: shapeStartPoint.y }
          : { x: shapeStartPoint.x - clickHalf, y: shapeStartPoint.y - clickHalf }
        : shapeStartPoint;
      const p2 = isClickCreate
        ? toolMode === 'line'
          ? { x: shapeStartPoint.x + clickHalf, y: shapeStartPoint.y }
          : { x: shapeStartPoint.x + clickHalf, y: shapeStartPoint.y + clickHalf }
        : endPoint;

      const committedMods = dragKeyModifiersRef.current;
      const newContours = getShapeContoursFromPoints(toolMode, p1, p2, {
        shiftKey: committedMods.shiftKey,
        altKey: committedMods.altKey,
        ignoreCenterMode: isClickCreate,
      });
      const currentContours = contoursRef.current || [];
      const nextContours = [...currentContours, ...newContours];
      onCommitHistory?.();
      contoursRef.current = nextContours;
      onChangeContours(nextContours, { skipHistory: true });
      setSelectedContourIds(newContours.map((c) => c.id));
      setSelectedContourId(newContours[0]?.id ?? null);
      latestShapePointRef.current = null;
      setShapeStartPoint(null);
      setShapeCurrentPoint(null);
      dragKeyModifiersRef.current = { shiftKey: false, altKey: false };
      setDragKeyModifiers({ shiftKey: false, altKey: false });
      setActiveSnapGuides([]);
      return true;
    },
    [
      contoursRef,
      getShapeContoursFromPoints,
      isShapeTool,
      onChangeContours,
      onCommitHistory,
      setActiveSnapGuides,
      setSelectedContourId,
      setSelectedContourIds,
      shapeCurrentPoint,
      shapeStartPoint,
      toolMode,
      unitsPerEm,
      zoom,
    ]
  );

  // Active shape preview contours for live SVG rendering
  const activeShapeContours = React.useMemo(() => {
    if (!isShapeTool || !shapeStartPoint || !shapeCurrentPoint) return [];
    return getShapeContoursFromPoints(toolMode, shapeStartPoint, shapeCurrentPoint, dragKeyModifiers);
  }, [dragKeyModifiers, getShapeContoursFromPoints, isShapeTool, shapeCurrentPoint, shapeStartPoint, toolMode]);

  const reset = useCallback(() => {
    latestShapePointRef.current = null;
    setShapeStartPoint(null);
    setShapeCurrentPoint(null);
    dragKeyModifiersRef.current = { shiftKey: false, altKey: false };
    setDragKeyModifiers({ shiftKey: false, altKey: false });
    setActiveSnapGuides([]);
    if (shapeRafRef.current != null) {
      cancelAnimationFrame(shapeRafRef.current);
      shapeRafRef.current = null;
    }
  }, [setActiveSnapGuides]);

  return {
    isShapeTool,
    shapeStartPoint,
    shapeCurrentPoint,
    setShapeStartPoint,
    setShapeCurrentPoint,
    handleShapePointerDown,
    handleShapePointerMove,
    handleShapePointerUp,
    activeShapeContours,
    getShapeContoursFromPoints,
    isShiftLockRatio,
    setIsShiftLockRatio,
    isAltFromCenter,
    setIsAltFromCenter,
    shapeParams,
    setShapeParams,
    reset,
  };
}
