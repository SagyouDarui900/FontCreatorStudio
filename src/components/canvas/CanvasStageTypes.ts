import React from 'react';
import {
  PathContour,
  BezierNode,
  Point,
  ToolMode,
  TraceSettings,
  GridSettings,
  SnapGuideLine,
  CustomGuideline,
  GlyphOverlaySettings,
  FontProject,
  RulerMeasurement,
  DraftLayer,
  GlyphAnchor,
} from '../../types';
import { ThemeMode } from '../../utils/theme';
import { TraceResizeHandle } from './TraceReferenceLayer';
import type { NodeDragSession } from '../../hooks/useNodeEditing';
import type { TransformHandleType } from './hooks/useTransformSession';

export interface CanvasSvgStageProps {
  canvasGroupRef: React.RefObject<SVGGElement | null>;
  pan: Point;
  zoom: number;
  panRef?: React.RefObject<Point>;
  zoomRef?: React.RefObject<number>;
  upm: number;
  theme: ThemeMode;
  isLight: boolean;
  selectionColor: string;
  inkFillColor: string;
  getCanvasCursor: () => string;
  handlePointerDown: (e: React.PointerEvent<SVGSVGElement>) => void;
  handlePointerMove: (e: React.PointerEvent<SVGSVGElement>) => void;
  handlePointerUp: (e: React.PointerEvent<SVGSVGElement>) => void;
  handlePointerCancel: (e: React.PointerEvent<SVGSVGElement>) => void;
  handlePointerLeave: () => void;
  handleLostPointerCapture: (e?: React.PointerEvent<SVGSVGElement>) => void;
  isAnyModalOpen: boolean;
  screenToCanvas: (x: number, y: number) => Point;
  toolMode: ToolMode;
  generalCrosshairRef?: React.RefObject<SVGGElement | null>;
  drawingReticleRef: React.RefObject<SVGGElement | null>;
  eraserReticleRef: React.RefObject<SVGGElement | null>;
  isSpacePressed: boolean;
  isPanning: boolean;
  gridSettings: GridSettings;
  activeChar?: string;
  selectedUnicode?: number;
  advanceWidth: number;
  lsb: number;
  overlaySettings?: GlyphOverlaySettings;
  project?: FontProject;
  traceSettings?: TraceSettings;
  handlePointerDownTraceImage: (e: React.PointerEvent) => void;
  handlePointerDownTraceResize: (e: React.PointerEvent, handle: TraceResizeHandle) => void;
  handleResetTracePosition: () => void;
  isResizingTrace: boolean;
  onTraceImageError?: () => void;
  customGuidelines: CustomGuideline[];
  isGuideEraserActive: boolean;
  lockGuidelines: boolean;
  isShapeTool: boolean;
  handlePointerDownGuide: (e: React.PointerEvent, guideId: string) => void;
  handleDoubleClickGuide: (e: React.MouseEvent, guideId: string) => void;
  handleDeleteGuideline: (id: string) => void;
  rulerMeasurement: RulerMeasurement | null;
  handleDrawRulerAsStroke: () => void;
  handleConvertRulerToGuideline: () => void;
  setRulerMeasurement: React.Dispatch<React.SetStateAction<RulerMeasurement | null>>;
  contours: PathContour[];
  contoursRef?: React.MutableRefObject<PathContour[]>;
  isOutlineMode: boolean;
  selectedContourIds: string[];
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  setSelectedContourId: (id: string | null) => void;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  selectedContourId: string | null;
  selectedNodeId: string | null;
  selectedNodeIds?: string[];
  setSelectedNodeId: (id: string | null) => void;
  selectedHandleType: 'node' | 'handleIn' | 'handleOut' | null;
  setSelectedHandleType: (type: 'node' | 'handleIn' | 'handleOut' | null) => void;
  nodeDragSessionRef: React.MutableRefObject<NodeDragSession | null>;
  handleInsertNodeOnContour?: (e: React.PointerEvent, contour: PathContour) => boolean;
  onCommitHistory?: () => void;
  showCanvasToast: (msg: string, sub?: string) => void;
  handleTransformPointerDown: (
    e: React.PointerEvent,
    handle: TransformHandleType,
    overrideTargetIds?: string[]
  ) => void;
  onSetToolMode?: (mode: ToolMode) => void;
  marqueeSelection: { start: Point; current: Point } | null;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  stabilizerOverlayRef?: React.RefObject<SVGGElement | null>;
  activeEraserPathRef: React.RefObject<SVGPathElement | null>;
  activeEraserGuideRef?: React.RefObject<SVGPathElement | null>;
  eraserSize: number;
  activeShapeContours: PathContour[];
  shapeStartPoint?: Point | null;
  shapeCurrentPoint?: Point | null;
  rotateDisplayAngle: number | null;
  showNodes: boolean;
  eraserMode: 'stroke' | 'cut' | 'all' | 'node';
  eraserStraightMode?: boolean;
  // True while the in-progress cut drag is straight (toggle ON, or Shift held
  // during the drag). Drives the preview line caps; see useCanvasEraser.
  isEraserStraightDrag?: boolean;
  nodeStyle: 'clean' | 'full' | 'selected_only';
  startNodeOrHandleDrag: (
    e: React.PointerEvent,
    contour: PathContour,
    node: BezierNode,
    handleType: 'node' | 'handleIn' | 'handleOut'
  ) => void;
  handleToggleNodeType: (contourId: string, nodeId: string) => void;
  handleNodePointerDownOnCanvas?: (
    pos: Point,
    e: React.PointerEvent,
    options?: { skipDeselectOnMiss?: boolean }
  ) => boolean;
  handleNodeDoubleClickOnCanvas?: (pos: Point, e?: React.MouseEvent) => boolean;
  activePenContour: PathContour | null;
  penSvgPath: string;
  penStrokeWidth: number;
  penCapStyle: 'round' | 'butt' | 'square';
  penMode?: 'bezier' | 'corner' | 'spiro';
  brushWidth: number;
  activeSnapGuides: SnapGuideLine[];
  isGlyphLocked?: boolean;
  registerChildPointerDown?: (e: React.PointerEvent) => boolean;
  draftLayers?: DraftLayer[];
  simplifyPreviewContours?: PathContour[] | null;
  anchors?: GlyphAnchor[];
  showAnchors?: boolean;
  onChangeAnchors?: (anchors: GlyphAnchor[], options?: { skipHistory?: boolean }) => void;
  showCentroid?: boolean;
}
