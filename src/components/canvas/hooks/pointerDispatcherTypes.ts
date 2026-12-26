import type React from 'react';
import type {
  Point,
  PathContour,
  ToolMode,
  GridSettings,
  SnapGuideLine,
  CustomGuideline,
  SnapMetrics,
  RulerMeasurement,
  TraceSettings,
  SpiroPointType,
} from '../../../types';

/** Double-tap window for the touch Fit / 100% toggle. */
export const DOUBLE_TAP_MAX_INTERVAL_MS = 300;
/** Two taps count as one double-tap only within this screen distance. */
export const DOUBLE_TAP_MAX_DISTANCE_PX = 16;

export interface TapPoint {
  time: number;
  x: number;
  y: number;
}

/**
 * Pure double-tap check: the second tap must land soon enough after the
 * first and close enough to it on screen. Without the distance check,
 * two quick taps at unrelated positions would also toggle the view.
 */
export function isDoubleTap(prev: TapPoint | null, next: TapPoint): boolean {
  if (!prev) return false;
  const dt = next.time - prev.time;
  if (dt < 0 || dt >= DOUBLE_TAP_MAX_INTERVAL_MS) return false;
  const dx = next.x - prev.x;
  const dy = next.y - prev.y;
  return dx * dx + dy * dy <= DOUBLE_TAP_MAX_DISTANCE_PX * DOUBLE_TAP_MAX_DISTANCE_PX;
}

export interface UseCanvasPointerDispatcherOptions {
  // Viewport
  zoom: number;
  pan: { x: number; y: number };
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  setPan: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>;
  zoomRef: React.MutableRefObject<number>;
  panRef: React.MutableRefObject<{ x: number; y: number }> | React.MutableRefObject<any>;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  resetView: (mode?: 'fit' | '100%' | 'width') => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
  canvasGroupRef?: React.RefObject<SVGGElement | null>;
  getContainerRectFast?: () => { left: number; top: number; width: number; height: number } | null;
  invalidateContainerRect?: () => void;
  upm?: number;
  clampPan?: (p: Point, z: number) => Point;

  // Panning & Space
  isSpacePressed: boolean;
  isPanning: boolean;
  setIsPanning: React.Dispatch<React.SetStateAction<boolean>>;
  panStartRef: React.MutableRefObject<Point>;

  // Tool Modes
  toolMode: ToolMode;
  isShapeTool: boolean;
  eraserMode: 'stroke' | 'node' | 'cut' | string;
  penMode?: 'bezier' | 'corner' | 'spiro';
  spiroPointType?: SpiroPointType;

  // Stylus & Palm Rejection
  palmRejectionMode: 'auto' | 'strict_pen_only' | 'off';
  isStylusActive: boolean;
  setIsStylusActive: (active: boolean) => void;
  setLiveStylusPressure: (pressure: number) => void;

  // Selection & Node Editing
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  selectedContourIds: string[];
  setSelectedContourIds: (ids: string[]) => void;
  selectedContourId: string | null;
  setSelectedContourId: (id: string | null) => void;
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  selectedNodeIds?: string[];
  setSelectedNodeIds?: (ids: string[]) => void;
  selectedHandleType: 'handleIn' | 'handleOut' | 'node' | null;
  setSelectedHandleType: (type: 'handleIn' | 'handleOut' | 'node' | null) => void;
  marqueeSelection: { start: Point; current: Point } | null;
  setMarqueeSelection: React.Dispatch<React.SetStateAction<{ start: Point; current: Point } | null>>;
  setTouchLoupeState: React.Dispatch<React.SetStateAction<any>>;
  showTouchLoupe?: boolean;
  showNodes?: boolean;
  nodeStyle?: 'full' | 'clean' | 'selected_only';

  // Metrics
  lsb: number;
  advanceWidth: number;
  onChangeLsb: (val: number, options?: { skipHistory?: boolean }) => void;
  onChangeAdvanceWidth: (val: number, options?: { skipHistory?: boolean }) => void;
  onCommitMetricsDrag?: () => void;
  onCancelMetricsDrag?: (hadCommittedHistory: boolean) => void;
  draggingMetric: 'lsb' | 'rsb' | null;
  setDraggingMetric: React.Dispatch<React.SetStateAction<'lsb' | 'rsb' | null>>;

  // Tool Sub-hooks
  handleBrushPointerDown: (e: React.PointerEvent<SVGSVGElement>, pos: Point) => void;
  handleBrushPointerMove: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleBrushPointerUp: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  resetBrushDrawing?: () => void;
  brushStrokePointsRef: React.MutableRefObject<any[]>;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;

  handleNodePointerDownOnCanvas: (pos: Point, e: React.PointerEvent<SVGSVGElement>, options?: { skipDeselectOnMiss?: boolean }) => boolean;
  handleNodeDragMove: (e: React.PointerEvent<SVGSVGElement>, pos: Point) => boolean;
  handleNodeDragEnd: () => void;
  // H6: cancels an in-progress node drag and restores the pre-drag
  // contour. Used by handlePointerCancel instead of just dropping the
  // session ref. Optional: falls back to dropping the session ref.
  handleNodeDragCancel?: () => boolean | void;
  nodeDragSessionRef: React.MutableRefObject<any>;

  shapeStartPoint: Point | null;
  handleShapePointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => void;
  handleShapePointerMove: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => void;
  handleShapePointerUp: (e: React.PointerEvent<SVGSVGElement>) => boolean | void;
  setShapeStartPoint: (p: Point | null) => void;
  setShapeCurrentPoint: (p: Point | null) => void;

  isErasingRef: React.MutableRefObject<boolean>;
  lastErasePosRef: React.MutableRefObject<Point | null>;
  handleEraserPointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean | void;
  handleEraserPointerMove: (pos: Point, e?: React.PointerEvent<SVGSVGElement>) => void;
  handleEraserPointerUp: (e?: React.PointerEvent<SVGSVGElement>) => boolean | void;
  handleEraserPointerCancel?: (e?: React.PointerEvent<SVGSVGElement>) => boolean | void;
  handleFillPointerDown?: (pos: Point, e?: React.PointerEvent<SVGSVGElement>) => boolean | void;
  eraserReticleRef: React.RefObject<SVGGElement | null>;
  drawingReticleRef: React.RefObject<SVGGElement | null>;
  generalCrosshairRef?: React.RefObject<SVGGElement | null>;
  resetEraserVisuals: () => void;

  activePenContour: PathContour | null;
  setActivePenContour: (contour: PathContour | null) => void;
  penStrokeWidth: number;
  penCapStyle: 'round' | 'butt' | 'square';
  autoResolveBrushOverlap: boolean;

  handleTransformPointerMove: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleTransformPointerUp: () => boolean;
  setTransformSession: (session: any) => void;
  // A2: cancels the transform session and clears pendingTransformContoursRef.
  // Optional: when not wired, the dispatcher falls back to setTransformSession(null).
  cancelTransformSession?: () => void;

  rulerMeasurement?: RulerMeasurement | null;
  handleRulerPointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => void;
  handleRulerPointerMove: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean | void;
  handleRulerPointerUp: (e: React.PointerEvent<SVGSVGElement>) => void;

  lockGuidelines: boolean;
  draggingGuidelineId: string | null;
  setDraggingGuidelineId: (id: string | null) => void;
  updateDraggingGuideline: (pos: Point) => boolean;
  finishDraggingGuideline?: () => boolean;

  isDraggingTrace: boolean;
  isResizingTrace: boolean;
  handleTracePointerMove: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  // Starts a trace drag from anywhere on the canvas in trace_adjust mode,
  // including outside the underdrawing frame.
  handleTraceAdjustPointerDown?: (e: React.PointerEvent<SVGSVGElement>) => void;
  resetTraceDragState: () => void;
  traceSettings: TraceSettings;
  onChangeTraceSettings?: React.Dispatch<React.SetStateAction<TraceSettings>>;

  // Environment & Settings
  gridSettings: GridSettings;
  snapMetrics: SnapMetrics;
  customGuidelines: CustomGuideline[];
  setActiveSnapGuides: (guides: SnapGuideLine[]) => void;

  // History & Toasts
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  showCanvasToast: (msg: string, desc?: string) => void;
  isGlyphLocked?: boolean;
  // C3: while the canvas context menu is open, pointerdown only closes the
  // menu instead of starting a draw or selection action.
  isContextMenuOpen?: boolean;
  onCloseContextMenu?: () => void;
  handledNativePointerEventsRef?: React.MutableRefObject<WeakSet<Event>>;
  explicitlyReleasedPointersRef?: React.MutableRefObject<Map<number, number>>;
}
