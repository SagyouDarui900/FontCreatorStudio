import React, { useState, useRef, useCallback, useEffect } from 'react';
import { PathContour, Point, ToolMode, ShapeType } from '../../types';
import {
  createShapeContoursFromPoints,
  isShapeToolMode,
  ShapeDragBuildOptions,
} from '../../utils/path';
import { snapStudioPointToGuides } from './radicalCanvasHelpers';

export interface UseRadicalCanvasShapeStateOptions {
  toolMode: ToolMode;
  brushWidth: number;
  isSnapEnabled: boolean;
  showGrid: boolean;
  gridSize?: number;
  setActiveSnapLines: React.Dispatch<React.SetStateAction<{ x: number | null; y: number | null }>>;
}

export function useRadicalCanvasShapeState({
  toolMode,
  brushWidth,
  isSnapEnabled,
  showGrid,
  gridSize,
  setActiveSnapLines,
}: UseRadicalCanvasShapeStateOptions) {
  const [shapeStartPoint, setShapeStartPoint] = useState<Point | null>(null);
  const shapeStartPointRef = useRef<Point | null>(null);
  const [shapeCurrentPoint, setShapeCurrentPoint] = useState<Point | null>(null);
  const shapeCurrentPointRef = useRef<Point | null>(null);
  const [shapeDragModifiers, setShapeDragModifiers] = useState<{ shiftKey: boolean; altKey: boolean }>({
    shiftKey: false,
    altKey: false,
  });
  const [isShapeShiftLockRatio, setIsShapeShiftLockRatio] = useState<boolean>(false);
  const [isShapeAltFromCenter, setIsShapeAltFromCenter] = useState<boolean>(false);
  const [activeShapeType, setActiveShapeType] = useState<ShapeType>('rect');
  const [showShapeMenu, setShowShapeMenu] = useState<boolean>(false);

  // Magnetic guide & grid snapping helper (M22, L19). Single
  // implementation; see the exported snapStudioPointToGuides.
  const snapToGuides = useCallback(
    (pos: Point, snapDist = 12): { point: Point; snapX: number | null; snapY: number | null } =>
      snapStudioPointToGuides(pos, snapDist, { isSnapEnabled, showGrid, gridSize }),
    [isSnapEnabled, showGrid, gridSize]
  );

  const isShapeTool = isShapeToolMode(toolMode);

  // Keep Shift/Alt preview modifiers live even while the pointer stays still
  useEffect(() => {
    if (!isShapeTool || !shapeStartPoint) return;
    const syncModifiers = (e: KeyboardEvent) => {
      setShapeDragModifiers((prev) =>
        prev.shiftKey === e.shiftKey && prev.altKey === e.altKey
          ? prev
          : { shiftKey: e.shiftKey, altKey: e.altKey }
      );
    };
    const clearModifiers = () => {
      setShapeDragModifiers((prev) =>
        !prev.shiftKey && !prev.altKey ? prev : { shiftKey: false, altKey: false }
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

  // Shape helper
  const getShapeContours = useCallback(
    (mode: ToolMode, p1: Point, p2: Point, options?: ShapeDragBuildOptions): PathContour[] => {
      return createShapeContoursFromPoints(mode, p1, p2, {
        shiftKey: options?.shiftKey,
        altKey: options?.altKey,
        ignoreCenterMode: options?.ignoreCenterMode,
        forceSquare: options?.forceSquare ?? isShapeShiftLockRatio,
        fromCenter: options?.fromCenter ?? isShapeAltFromCenter,
        lineWidth: options?.lineWidth ?? (brushWidth || 32),
      });
    },
    [brushWidth, isShapeAltFromCenter, isShapeShiftLockRatio]
  );

  const activeShapeContours = React.useMemo(() => {
    if (!isShapeTool || !shapeStartPoint || !shapeCurrentPoint) return [];
    return getShapeContours(toolMode, shapeStartPoint, shapeCurrentPoint, shapeDragModifiers);
  }, [getShapeContours, isShapeTool, shapeCurrentPoint, shapeDragModifiers, shapeStartPoint, toolMode]);

  const cancelShapeCreation = useCallback(() => {
    shapeStartPointRef.current = null;
    shapeCurrentPointRef.current = null;
    setShapeStartPoint(null);
    setShapeCurrentPoint(null);
    setShapeDragModifiers({ shiftKey: false, altKey: false });
    setActiveSnapLines({ x: null, y: null });
  }, [setActiveSnapLines]);

  return {
    shapeStartPoint,
    setShapeStartPoint,
    shapeStartPointRef,
    shapeCurrentPoint,
    setShapeCurrentPoint,
    shapeCurrentPointRef,
    setShapeDragModifiers,
    isShapeShiftLockRatio,
    setIsShapeShiftLockRatio,
    isShapeAltFromCenter,
    setIsShapeAltFromCenter,
    activeShapeType,
    setActiveShapeType,
    showShapeMenu,
    setShowShapeMenu,
    snapToGuides,
    getShapeContours,
    activeShapeContours,
    cancelShapeCreation,
  };
}
