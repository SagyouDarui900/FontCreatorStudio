import { useCallback, useEffect, useRef, useState } from 'react';
import { PathContour, Point, StrokePoint } from '../../types';
import { BrushStrokeConfig } from '../../hooks/useBrushDrawing';
import { getBrushContourPoints } from '../../utils/brush';
import { STORAGE_KEYS, getStorageItem } from '../../utils/storageKeys';
import type { PenDragSession } from './radicalPenActions';
import type { UseRadicalCanvasProps } from './radicalCanvasHelpers';

type UseRadicalCanvasToolRefsParams = Pick<
  UseRadicalCanvasProps,
  | 'brushWidth'
  | 'brushStyle'
  | 'pressureSensitivity'
  | 'pressureCurve'
  | 'smoothingIntensity'
  | 'autoSmoothBrush'
  | 'smoothStrength'
  | 'isAutoUnionMode'
  | 'activePenPreset'
  | 'selectedNodeId'
  | 'selectedContourId'
>;

export function useRadicalCanvasToolRefs({
  brushWidth,
  brushStyle,
  pressureSensitivity,
  pressureCurve,
  smoothingIntensity = 50,
  autoSmoothBrush,
  smoothStrength,
  isAutoUnionMode,
  activePenPreset,
  selectedNodeId,
  selectedContourId,
}: UseRadicalCanvasToolRefsParams) {
  // Node Dragging State
  const isDraggingNodeRef = useRef(false);

  // Node & Handle Selection Drag States
  const selectedHandleTypeRef = useRef<'node' | 'handleIn' | 'handleOut' | null>(null);
  const dragStartPointRef = useRef<Point>({ x: 0, y: 0 });
  const dragStartContoursRef = useRef<PathContour[] | null>(null);
  const dragCurrentContoursRef = useRef<PathContour[] | null>(null);

  // Contour Dragging State
  const isDraggingContourRef = useRef(false);

  // Brush / Shape / Pen tool in-progress state & high-performance drawing refs
  const isDrawingStrokeRef = useRef(false);
  const isPenDrawingRef = useRef(false);
  const brushStrokePointsRef = useRef<StrokePoint[]>([]);
  const brushFreehandPointsRef = useRef<StrokePoint[]>([]);
  const wasBrushStraightModeRef = useRef<boolean>(false);
  const brushStrokeConfigRef = useRef<BrushStrokeConfig | null>(null);
  const brushStrokePointerIdRef = useRef<number | null>(null);
  const brushStrokeStartTimeRef = useRef<number>(0);
  const brushStrokeStartPosRef = useRef<Point>({ x: 0, y: 0 });
  const brushTapContactSizeRef = useRef<number | undefined>(undefined);
  const lastBrushPointRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const activeBrushPathRef = useRef<SVGPathElement>(null);
  const brushRafIdRef = useRef<number | null>(null);
  const mouseSmoothSpeedRef = useRef<number>(0.5);
  const mouseSpeedAnchorRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const isPenDraggingHandleRef = useRef<boolean>(false);
  const [isPenDraggingHandle, setIsPenDraggingHandle] = useState<boolean>(false);
  const penDragSessionRef = useRef<PenDragSession | null>(null);
  const [isPenNearFirstNode, setIsPenNearFirstNode] = useState<boolean>(false);

  const selectedNodeIdRef = useRef<string | null>(selectedNodeId);
  selectedNodeIdRef.current = selectedNodeId;
  const selectedContourIdRef = useRef<string | null>(selectedContourId);
  selectedContourIdRef.current = selectedContourId;

  const noteBrushTapContactSize = useCallback((width?: number, height?: number) => {
    const size = Math.max(
      typeof width === 'number' ? width : 0,
      typeof height === 'number' ? height : 0
    );
    if (size > 1) {
      brushTapContactSizeRef.current = Math.max(
        brushTapContactSizeRef.current ?? 0,
        size
      );
    }
  }, []);

  const getActiveBrushConfig = useCallback((): BrushStrokeConfig => {
    return (
      brushStrokeConfigRef.current || {
        brushWidth,
        brushStyle,
        pressureSensitivity,
        pressureCurve,
        smoothingIntensity,
        autoSmoothBrush,
        smoothStrength,
        autoUnionBrush: isAutoUnionMode,
        activePenPreset,
      }
    );
  }, [
    brushWidth,
    brushStyle,
    pressureSensitivity,
    pressureCurve,
    smoothingIntensity,
    autoSmoothBrush,
    smoothStrength,
    isAutoUnionMode,
    activePenPreset,
  ]);

  const getBrushPreviewPoints = useCallback((points: StrokePoint[], _maxPoints = 180): StrokePoint[] => {
    return getBrushContourPoints(points);
  }, []);

  const [activePenContour, setActivePenContour] = useState<PathContour | null>(null);
  const activePenContourRef = useRef<PathContour | null>(null);
  activePenContourRef.current = activePenContour;
  const [penMousePos, setPenMousePos] = useState<Point | null>(null);
  const [penHudPos, setPenHudPos] = useState<{ x: number; y: number } | null>(null);
  const [penStrokeWidth, setPenStrokeWidth] = useState<number>(() => {
    const saved = getStorageItem(STORAGE_KEYS.PEN_STROKE_WIDTH);
    if (saved) {
      const val = parseInt(saved, 10);
      if (val >= 2 && val <= 300) return val;
    }
    return 40;
  });
  const [penCapStyle] = useState<'round' | 'butt' | 'square'>(() => {
    const saved = getStorageItem(STORAGE_KEYS.PEN_CAP_STYLE);
    if (saved === 'round' || saved === 'butt' || saved === 'square') return saved;
    return 'round';
  });
  const [showPenStrokeMenu, setShowPenStrokeMenu] = useState<boolean>(false);
  const isDraggingPenHudRef = useRef(false);
  const penHudDragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Eraser modes & settings
  const isErasingRef = useRef<boolean>(false);
  const eraserStartPosRef = useRef<Point | null>(null);
  const eraserStraightSessionRef = useRef<boolean>(false);
  const eraserStrokePointsRef = useRef<Point[]>([]);
  const eraserInitialContoursRef = useRef<PathContour[] | null>(null);
  const eraserCurrentContoursRef = useRef<PathContour[] | null>(null);
  const [eraserHoverPos, setEraserHoverPos] = useState<Point | null>(null);
  const activeEraserSvgDRef = useRef<string>('');
  const activeEraserPathRef = useRef<SVGPathElement | null>(null);
  const activeEraserGuideRef = useRef<SVGPathElement | null>(null);
  const eraserHoverPosRef = useRef<Point | null>(null);

  // Cancel pending animation frames on unmount
  useEffect(() => {
    return () => {
      if (brushRafIdRef.current !== null) {
        cancelAnimationFrame(brushRafIdRef.current);
        brushRafIdRef.current = null;
      }
    };
  }, []);

  return {
    isDraggingNodeRef,
    selectedHandleTypeRef,
    dragStartPointRef,
    dragStartContoursRef,
    dragCurrentContoursRef,
    isDraggingContourRef,
    isDrawingStrokeRef,
    isPenDrawingRef,
    brushStrokePointsRef,
    brushFreehandPointsRef,
    wasBrushStraightModeRef,
    brushStrokeConfigRef,
    brushStrokePointerIdRef,
    brushStrokeStartTimeRef,
    brushStrokeStartPosRef,
    brushTapContactSizeRef,
    lastBrushPointRef,
    activeBrushPathRef,
    brushRafIdRef,
    mouseSmoothSpeedRef,
    mouseSpeedAnchorRef,
    isPenDraggingHandleRef,
    isPenDraggingHandle,
    setIsPenDraggingHandle,
    penDragSessionRef,
    isPenNearFirstNode,
    setIsPenNearFirstNode,
    selectedNodeIdRef,
    selectedContourIdRef,
    noteBrushTapContactSize,
    getActiveBrushConfig,
    getBrushPreviewPoints,
    activePenContour,
    setActivePenContour,
    activePenContourRef,
    penMousePos,
    setPenMousePos,
    penHudPos,
    setPenHudPos,
    penStrokeWidth,
    setPenStrokeWidth,
    penCapStyle,
    showPenStrokeMenu,
    setShowPenStrokeMenu,
    isDraggingPenHudRef,
    penHudDragOffsetRef,
    isErasingRef,
    eraserStartPosRef,
    eraserStraightSessionRef,
    eraserStrokePointsRef,
    eraserInitialContoursRef,
    eraserCurrentContoursRef,
    eraserHoverPos,
    setEraserHoverPos,
    activeEraserSvgDRef,
    activeEraserPathRef,
    activeEraserGuideRef,
    eraserHoverPosRef,
  };
}
