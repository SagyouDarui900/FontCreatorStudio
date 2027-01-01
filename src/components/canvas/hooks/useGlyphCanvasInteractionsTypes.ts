import React from 'react';
import type {
  CustomGuideline,
  GridSettings,
  PathContour,
  Point,
  RulerMeasurement,
  SnapGuideLine,
  SnapMetrics,
  SpiroPointType,
  StrokePoint,
  ToolMode,
  TraceSettings,
} from '../../../types';
import type { NodeDragSession } from '../../../hooks/useNodeEditing';
import type { TouchLoupeState } from './useToolModeCleanup';
import type { TransformSessionData } from './useTransformSession';

export interface UseGlyphCanvasInteractionsOptions {
  zoom: number;
  pan: { x: number; y: number };
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  setPan: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>;
  zoomRef: React.MutableRefObject<number>;
  panRef: React.MutableRefObject<Point>;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  resetView: (mode?: 'fit' | '100%' | 'width') => void;
  handleZoomStep: (factor: number) => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
  canvasGroupRef: React.RefObject<SVGGElement | null>;
  getContainerRectFast: () => { left: number; top: number; width: number; height: number } | null;
  invalidateContainerRect: () => void;
  upm: number;
  clampPan: (p: Point, z: number) => Point;
  isSpacePressed: boolean;
  setIsSpacePressed: (pressed: boolean) => void;
  isPanning: boolean;
  setIsPanning: React.Dispatch<React.SetStateAction<boolean>>;
  panStartRef: React.MutableRefObject<Point>;
  toolMode: ToolMode;
  isShapeTool: boolean;
  eraserMode: 'stroke' | 'node' | 'cut';
  penMode: 'bezier' | 'corner' | 'spiro';
  spiroPointType: SpiroPointType;
  palmRejectionMode: 'auto' | 'strict_pen_only' | 'off';
  isStylusActive: boolean;
  setIsStylusActive: (active: boolean) => void;
  setLiveStylusPressure: (pressure: number) => void;
  selectedUnicode: number;
  activeIvsKey: string | null;
  effectiveIsAnyModalOpen: boolean;
  isAnyModalOpenRef: React.MutableRefObject<boolean>;
  longPressDelayMs?: number;
  registerChildPointerDownRef: React.MutableRefObject<((e: React.PointerEvent) => boolean) | null>;
  explicitlyReleasedPointersRef: React.MutableRefObject<Map<number, number>>;
  toolModeRef: React.MutableRefObject<ToolMode>;
  traceEnabledRef: React.MutableRefObject<boolean>;
  brushWidth: number;
  brushWidthRef: React.MutableRefObject<number>;
  eraserSizeRef: React.MutableRefObject<number>;
  eraserModeRef: React.MutableRefObject<'stroke' | 'cut' | 'node'>;
  onChangeBrushWidth?: (w: number) => void;
  onAdjustBrushSize?: (delta: number) => void;
  onChangeBrushWidthRef: React.MutableRefObject<((w: number) => void) | undefined>;
  onChangeTraceSettings?: React.Dispatch<React.SetStateAction<TraceSettings>>;
  onChangeTraceSettingsRef: React.MutableRefObject<React.Dispatch<React.SetStateAction<TraceSettings>> | undefined>;
  setEraserSize: React.Dispatch<React.SetStateAction<number>>;
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  selectedContourIds: string[];
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  selectedContourId: string | null;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
  selectedNodeId: string | null;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  selectedNodeIds: string[];
  setSelectedNodeIds: React.Dispatch<React.SetStateAction<string[]>>;
  selectedHandleType: 'handleIn' | 'handleOut' | 'node' | null;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<'handleIn' | 'handleOut' | 'node' | null>>;
  marqueeSelection: { start: Point; current: Point } | null;
  setMarqueeSelection: React.Dispatch<React.SetStateAction<{ start: Point; current: Point } | null>>;
  setTouchLoupeState: React.Dispatch<React.SetStateAction<TouchLoupeState>>;
  showTouchLoupe: boolean;
  showNodes: boolean;
  nodeStyle: 'full' | 'clean' | 'selected_only';
  stageLsb: number;
  stageAdvanceWidth: number;
  handleMetricsDragChangeLsb: (val: number, options?: { skipHistory?: boolean }) => void;
  handleMetricsDragChangeAdvanceWidth: (val: number, options?: { skipHistory?: boolean }) => void;
  handleCommitMetricsDrag: () => void;
  handleCancelMetricsDrag: (hadCommittedHistory: boolean) => void;
  draggingMetric: 'lsb' | 'rsb' | null;
  handleSetDraggingMetric: React.Dispatch<React.SetStateAction<'lsb' | 'rsb' | null>>;
  handleBrushPointerDown: (e: React.PointerEvent<SVGSVGElement>, pos: Point) => void;
  handleBrushPointerMove: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleBrushPointerUp: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  resetBrushDrawing: (options?: { clearLastPoint?: boolean }) => void;
  finalizeBrushDrawing: () => boolean;
  brushStrokePointsRef: React.MutableRefObject<StrokePoint[]>;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  activeBrushSvgDRef: React.MutableRefObject<string>;
  handleNodePointerDownOnCanvas: (
    pos: Point,
    e: React.PointerEvent<SVGSVGElement>,
    options?: { skipDeselectOnMiss?: boolean }
  ) => boolean;
  handleNodeDragMove: (e: React.PointerEvent<SVGSVGElement>, pos: Point) => boolean;
  handleNodeDragEnd: () => boolean;
  handleNodeDragCancel: () => boolean;
  nodeDragSessionRef: React.MutableRefObject<NodeDragSession | null>;
  shapeStartPoint: Point | null;
  handleShapePointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => void;
  handleShapePointerMove: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => void;
  handleShapePointerUp: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  setShapeStartPoint: (p: Point | null) => void;
  setShapeCurrentPoint: (p: Point | null) => void;
  resetShapeCreation: () => void;
  isErasingRef: React.MutableRefObject<boolean>;
  lastErasePosRef: React.MutableRefObject<Point | null>;
  handleEraserPointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleEraserPointerMove: (pos: Point, e?: React.PointerEvent<SVGSVGElement>) => void;
  handleEraserPointerUp: (e?: React.PointerEvent<SVGSVGElement>) => boolean;
  handleEraserPointerCancel: (e?: React.PointerEvent<SVGSVGElement>) => boolean;
  handleFillPointerDown: (pos: Point, e?: React.PointerEvent<SVGSVGElement>) => boolean;
  eraserReticleRef: React.RefObject<SVGGElement | null>;
  drawingReticleRef: React.RefObject<SVGGElement | null>;
  generalCrosshairRef: React.RefObject<SVGGElement | null>;
  resetEraserVisuals: () => void;
  activePenContour: PathContour | null;
  setActivePenContour: (contour: PathContour | null) => void;
  penStrokeWidth: number;
  penCapStyle: 'round' | 'butt' | 'square';
  autoResolveBrushOverlap: boolean;
  handleFinishPenContour: (closed?: boolean) => void;
  handleResetPenContour: () => void;
  handleUndoPenNode: () => void;
  handleToggleActivePenLastNodeType?: () => void;
  transformSession: TransformSessionData | null;
  handleTransformPointerMove: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleTransformPointerUp: () => boolean;
  setTransformSession: React.Dispatch<React.SetStateAction<TransformSessionData | null>>;
  cancelTransformSession: (options?: { skipRestore?: boolean }) => void;
  pendingTransformContoursRef: React.MutableRefObject<PathContour[] | null>;
  rulerMeasurement: RulerMeasurement | null;
  setRulerMeasurement: (val: RulerMeasurement | null) => void;
  handleRulerPointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => void;
  handleRulerPointerMove: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleRulerPointerUp: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleDrawRulerAsStroke: () => void;
  lockGuidelines: boolean;
  draggingGuidelineId: string | null;
  setDraggingGuidelineId: (id: string | null) => void;
  updateDraggingGuideline: (pos: Point) => boolean;
  finishDraggingGuideline: () => boolean;
  cancelDraggingGuideline: () => void;
  setIsGuideEraserActive: (active: boolean) => void;
  isDraggingTrace: boolean;
  isResizingTrace: boolean;
  handleTracePointerMove: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  handlePointerDownTraceImage: (e: React.PointerEvent<SVGSVGElement>) => void;
  handleResetTracePosition: () => void;
  resetTraceDragState: (options?: { flush?: boolean }) => void;
  traceSettings: TraceSettings;
  gridSettings: GridSettings;
  onChangeGridSettings?: React.Dispatch<React.SetStateAction<GridSettings>>;
  snapMetrics: SnapMetrics;
  customGuidelines: CustomGuideline[];
  setActiveSnapGuides: React.Dispatch<React.SetStateAction<SnapGuideLine[]>>;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  showCanvasToast: (msg: string, desc?: string) => void;
  isGlyphLocked: boolean;
  setShowMobilePartSheet: (open: boolean) => void;
  onToggleZenMode?: () => void;
  handleDeleteSelectedNode: () => void;
  handleDeleteSelected: () => void;
  handleToggleNodeType: (contourId?: string, nodeId?: string) => void;
  handleSmoothStrokeSelected: () => void;
  onSelectPrevGlyph?: () => void;
  onSelectNextGlyph?: () => void;
  setShowNodes: React.Dispatch<React.SetStateAction<boolean>>;
  setOutlineOnly: React.Dispatch<React.SetStateAction<boolean>>;
  handleNudgeSelection: (dx: number, dy: number) => void;
}
