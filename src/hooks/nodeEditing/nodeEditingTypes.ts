import React from 'react';
import {
  BezierNode,
  PathContour,
  Point,
  ToolMode,
  GridSettings,
  SnapGuideLine,
  CustomGuideline,
} from '../../types';
import { type NodeDragSession } from './computeNodeDragFrame';

export interface TouchLoupeState {
  visible: boolean;
  screenX: number;
  screenY: number;
  canvasPos: Point | null;
}

export interface PendingDragMovePayload {
  pos: Point;
  shiftKey: boolean;
  altKey: boolean;
  pointerType: string;
  clientX: number;
  clientY: number;
}

export function areSnapGuidesEqual(a: SnapGuideLine[], b: SnapGuideLine[]): boolean {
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

export interface UseNodeEditingOptions {
  toolMode: ToolMode;
  zoom: number;
  zoomRef?: React.MutableRefObject<number>;
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  // Drops the phantom undo entry a cancelled drag leaves behind, mirroring
  // cancelTransformSession. Only removes the top entry when it still
  // matches the restored contours.
  onDiscardLastHistory?: (initialContours: PathContour[]) => void;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  gridSettings: GridSettings;
  snapMetrics: {
    lsb: number;
    advanceWidth: number;
    baseline: number;
    ascender: number;
    capHeight: number;
    xHeight: number;
    descender: number;
  };
  customGuidelines?: CustomGuideline[];
  showCanvasToast: (message: string, subText?: string) => void;
  onDeleteSelectedContour?: () => void;
  setActiveSnapGuides?: React.Dispatch<React.SetStateAction<SnapGuideLine[]>>;
  isGlyphLocked?: boolean;
  showTouchLoupe?: boolean;
  showNodes?: boolean;
  nodeStyle?: 'full' | 'clean' | 'selected_only';
  registerChildPointerDown?: (e: React.PointerEvent) => boolean;
}

export interface UseNodeEditingReturn {
  // Selection state
  selectedContourIds: string[];
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  selectedContourId: string | null;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
  selectedNodeIds: string[];
  setSelectedNodeIds: React.Dispatch<React.SetStateAction<string[]>>;
  selectedNodeId: string | null;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  selectedHandleType: 'node' | 'handleIn' | 'handleOut' | null;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<'node' | 'handleIn' | 'handleOut' | null>>;

  // Touch loupe magnifier state
  touchLoupeState: TouchLoupeState;
  setTouchLoupeState: React.Dispatch<React.SetStateAction<TouchLoupeState>>;

  // Drag session ref and pending contours
  nodeDragSessionRef: React.MutableRefObject<NodeDragSession | null>;
  pendingContoursRef: React.MutableRefObject<PathContour[] | null>;

  // Node & handle interaction handlers
  startNodeOrHandleDrag: (
    e: React.PointerEvent,
    contour: PathContour,
    node: BezierNode,
    handleType: 'node' | 'handleIn' | 'handleOut'
  ) => void;
  handleNodePointerDownOnCanvas: (
    pos: Point,
    e: React.PointerEvent,
    options?: { skipDeselectOnMiss?: boolean }
  ) => boolean;
  handleNodeDoubleClickOnCanvas: (pos: Point, e?: React.MouseEvent) => boolean;
  handleInsertNodeOnContour: (e: React.PointerEvent, contour: PathContour) => boolean;
  handleNodeDragMove: (e: React.PointerEvent, pos: Point) => boolean;
  handleNodeDragEnd: () => boolean;
  // Cancels an in-progress node/handle drag and restores the pre-drag
  // contour. Returns true when a drag was actually cancelled.
  handleNodeDragCancel: () => boolean;
  handleToggleNodeType: (contourId?: string, nodeId?: string) => void;
  handleCycleSpiroPointType: (contourId?: string, nodeId?: string) => void;
  handleAddNodeToSelected: () => void;
  handleDeleteSelectedNode: () => void;
  handleNudgeSelectedNode: (dx: number, dy: number) => boolean;
  clearNodeSelection: () => void;
}
