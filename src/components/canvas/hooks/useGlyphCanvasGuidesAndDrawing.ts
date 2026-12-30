import React, { useEffect, useRef } from 'react';
import type {
  BrushStyle,
  CustomGuideline,
  GridSettings,
  PathContour,
  Point,
  PressureCurveConfig,
  SnapGuideLine,
  SnapMetrics,
  ToolMode,
  UserPenPreset,
} from '../../../types';
import { useBrushDrawing } from '../../../hooks/useBrushDrawing';
import { useCustomGuidelines } from './useCustomGuidelines';
import { useRulerMeasure } from './useRulerMeasure';
import { usePenTool } from './usePenTool';
import { useCanvasFill } from './useCanvasFill';
import { useShapeCreation } from './useShapeCreation';

export interface UseGlyphCanvasGuidesAndDrawingOptions {
  upm: number;
  toolMode: ToolMode;
  isShapeTool: boolean;
  zoom: number;
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  customGuidelinesProp?: CustomGuideline[];
  onChangeCustomGuidelines?: React.Dispatch<React.SetStateAction<CustomGuideline[]>>;
  gridSettings: GridSettings;
  snapMetrics: SnapMetrics;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  containerRef: React.RefObject<HTMLDivElement | null>;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  showCanvasToast: (msg: string, desc?: string) => void;
  setActiveSnapGuides: React.Dispatch<React.SetStateAction<SnapGuideLine[]>>;
  brushWidth: number;
  brushStyle: BrushStyle;
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  pressureCurve?: PressureCurveConfig;
  smoothingIntensity: number;
  stabilizerStrength?: number;
  autoSmoothBrush: boolean;
  smoothStrength: 'mild' | 'standard' | 'strong';
  autoUnionBrush: boolean;
  activePenPreset?: UserPenPreset | null;
  setIsStylusActive: (active: boolean) => void;
  isStylusActive: boolean;
  setLiveStylusPressure: (pressure: number | null) => void;
  autoResolveBrushOverlap: boolean;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<'handleIn' | 'handleOut' | 'node' | null>>;
  isGlyphLocked: boolean;
  resetCanvasLocalPrefs: () => void;
  onRegisterResetCanvasPrefs?: (reset: () => void) => void;
}

/**
 * Bundles guideline, ruler, brush, pen, fill, and shape drawing hooks
 * along with the canvas drawing-preference reset registration.
 */
export function useGlyphCanvasGuidesAndDrawing({
  upm,
  toolMode,
  isShapeTool,
  zoom,
  contours,
  contoursRef,
  customGuidelinesProp,
  onChangeCustomGuidelines,
  gridSettings,
  snapMetrics,
  screenToCanvas,
  containerRef,
  onChangeContours,
  onCommitHistory,
  showCanvasToast,
  setActiveSnapGuides,
  brushWidth,
  brushStyle,
  pressureSensitivity,
  pressureCurve,
  smoothingIntensity,
  stabilizerStrength = 0,
  autoSmoothBrush,
  smoothStrength,
  autoUnionBrush,
  activePenPreset,
  setIsStylusActive,
  isStylusActive,
  setLiveStylusPressure,
  autoResolveBrushOverlap,
  setSelectedContourId,
  setSelectedContourIds,
  setSelectedNodeId,
  setSelectedHandleType,
  isGlyphLocked,
  resetCanvasLocalPrefs,
  onRegisterResetCanvasPrefs,
}: UseGlyphCanvasGuidesAndDrawingOptions) {
  const {
    customGuidelines,
    setCustomGuidelines,
    lockGuidelines,
    setLockGuidelines,
    draggingGuidelineId,
    setDraggingGuidelineId,
    isGuideEraserActive,
    setIsGuideEraserActive,
    handleDeleteGuideline,
    handleClearAllGuidelines,
    handlePointerDownGuide,
    handleDoubleClickGuide,
    updateDraggingGuideline,
    finishDraggingGuideline,
    cancelDraggingGuideline,
  } = useCustomGuidelines({
    upm,
    toolMode,
    isShapeTool,
    showCanvasToast,
    customGuidelines: customGuidelinesProp,
    onCustomGuidelinesChange: onChangeCustomGuidelines,
    gridSettings,
    snapMetrics,
    zoom,
  });

  const {
    rulerMeasurement,
    setRulerMeasurement,
    brushStraightMode,
    setBrushStraightMode,
    handleRulerPointerDown,
    handleRulerPointerMove,
    handleRulerPointerUp,
    handleCreateGuidelineFromRuler,
  } = useRulerMeasure({
    contours,
    contoursRef,
    snapMetrics,
    customGuidelines,
    setCustomGuidelines,
    gridSettings,
    zoom,
    upm,
    setActiveSnapGuides,
    showCanvasToast,
  });

  const {
    brushStrokePointsRef,
    activeBrushPathRef,
    activeBrushSvgDRef,
    stabilizerOverlayRef,
    resetBrushDrawing,
    finalizeBrushDrawing,
    handleBrushPointerDown,
    handleBrushPointerMove,
    handleBrushPointerUp,
  } = useBrushDrawing({
    toolMode,
    brushWidth,
    brushStyle,
    pressureSensitivity,
    pressureCurve,
    smoothingIntensity,
    stabilizerStrength,
    zoom,
    autoSmoothBrush,
    smoothStrength,
    autoUnionBrush,
    activePenPreset,
    brushStraightMode,
    customGuidelines,
    gridSettings,
    screenToCanvas,
    contoursRef,
    onChangeContours,
    onCommitHistory,
    setIsStylusActive,
    isStylusActive,
    onPressureUpdate: setLiveStylusPressure,
  });

  const {
    penStrokeWidth,
    handleSetPenStrokeWidth,
    handleResetPenStrokeWidth,
    penCapStyle,
    handleSetPenCapStyle,
    activePenContour,
    setActivePenContour,
    handleUndoPenNode,
    handleToggleActivePenLastNodeType,
    handleResetPenContour,
    handleFinishPenContour,
    penSvgPath,
  } = usePenTool({
    toolMode,
    contours,
    contoursRef,
    autoResolveBrushOverlap,
    containerRef,
    onChangeContours,
    onCommitHistory,
    showCanvasToast,
    setSelectedContourId,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    isGlyphLocked,
  });

  const resetCanvasPrefsRef = useRef<() => void>(() => {});
  resetCanvasPrefsRef.current = () => {
    resetCanvasLocalPrefs();
    handleResetPenStrokeWidth();
  };
  useEffect(() => {
    onRegisterResetCanvasPrefs?.(() => resetCanvasPrefsRef.current());
  }, [onRegisterResetCanvasPrefs]);

  const { fillMode, setFillMode, handleFillPointerDown } = useCanvasFill({
    contours,
    contoursRef,
    onChangeContours,
    onCommitHistory,
    showCanvasToast,
  });

  const {
    shapeStartPoint,
    setShapeStartPoint,
    shapeCurrentPoint,
    setShapeCurrentPoint,
    handleShapePointerDown,
    handleShapePointerMove,
    handleShapePointerUp,
    activeShapeContours,
    isShiftLockRatio,
    setIsShiftLockRatio,
    isAltFromCenter,
    setIsAltFromCenter,
    shapeParams,
    setShapeParams,
    reset: resetShapeCreation,
  } = useShapeCreation({
    toolMode,
    brushWidth,
    zoom,
    unitsPerEm: upm,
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
  });

  return {
    customGuidelines,
    setCustomGuidelines,
    lockGuidelines,
    setLockGuidelines,
    draggingGuidelineId,
    setDraggingGuidelineId,
    isGuideEraserActive,
    setIsGuideEraserActive,
    handleDeleteGuideline,
    handleClearAllGuidelines,
    handlePointerDownGuide,
    handleDoubleClickGuide,
    updateDraggingGuideline,
    finishDraggingGuideline,
    cancelDraggingGuideline,
    rulerMeasurement,
    setRulerMeasurement,
    brushStraightMode,
    setBrushStraightMode,
    handleRulerPointerDown,
    handleRulerPointerMove,
    handleRulerPointerUp,
    handleConvertRulerToGuideline: handleCreateGuidelineFromRuler,
    brushStrokePointsRef,
    activeBrushPathRef,
    activeBrushSvgDRef,
    stabilizerOverlayRef,
    resetBrushDrawing,
    finalizeBrushDrawing,
    handleBrushPointerDown,
    handleBrushPointerMove,
    handleBrushPointerUp,
    penStrokeWidth,
    handleSetPenStrokeWidth,
    penCapStyle,
    handleSetPenCapStyle,
    activePenContour,
    setActivePenContour,
    handleUndoPenNode,
    handleToggleActivePenLastNodeType,
    handleResetPenContour,
    handleFinishPenContour,
    penSvgPath,
    fillMode,
    setFillMode,
    handleFillPointerDown,
    shapeStartPoint,
    setShapeStartPoint,
    shapeCurrentPoint,
    setShapeCurrentPoint,
    handleShapePointerDown,
    handleShapePointerMove,
    handleShapePointerUp,
    activeShapeContours,
    isShiftLockRatio,
    setIsShiftLockRatio,
    isAltFromCenter,
    setIsAltFromCenter,
    shapeParams,
    setShapeParams,
    resetShapeCreation,
  };
}
