import type React from 'react';
import type { BezierNode, CustomPart, PathContour, Point } from '../../types';
import { PEN_CLOSE_MIN_NODES } from '../canvas/penMouseStore';
import { applyClosingHandleSymmetry } from '../canvas/hooks/usePenTool';
import {
  expandStrokeContours,
  hasContourIntersections,
  normalizeGlyphContoursWinding,
  unionContours,
} from '../../utils/path';

export interface PenDragSession {
  startPos: Point;
  nodeId: string;
  isDraggingHandle: boolean;
  isClosingPath?: boolean;
  isReEditingLast?: boolean;
  lockedHandleIn?: Point | null;
  originalStartNode?: BezierNode;
  hadHandleOutBeforeReEdit?: boolean;
  hasBrokenHandleSymmetry?: boolean;
  isHandleCollapsed?: boolean;
  preContourSnapshot?: PathContour | null;
}

export interface RadicalPenActionsContext {
  activePart: CustomPart | null;
  isAutoUnionMode: boolean;
  penStrokeWidth: number;
  penCapStyle: 'round' | 'butt' | 'square';
  penHudPos: { x: number; y: number } | null;
  canvasContainerRef: React.RefObject<HTMLDivElement | null>;
  activePenContourRef: React.MutableRefObject<PathContour | null>;
  penDragSessionRef: React.MutableRefObject<PenDragSession | null>;
  isPenDraggingHandleRef: React.MutableRefObject<boolean>;
  selectedContourIdRef: React.MutableRefObject<string | null>;
  selectedNodeIdRef: React.MutableRefObject<string | null>;
  isDraggingPenHudRef: React.MutableRefObject<boolean>;
  penHudDragOffsetRef: React.MutableRefObject<{ x: number; y: number }>;
  setIsPenDraggingHandle: (dragging: boolean) => void;
  setActivePenContour: (contour: PathContour | null) => void;
  setPenMousePos: (pos: Point | null) => void;
  setIsPenNearFirstNode: (near: boolean) => void;
  setSelectedContourId: (id: string | null) => void;
  setSelectedNodeId: (id: string | null) => void;
  setShowPenStrokeMenu: (show: boolean) => void;
  setPenHudPos: (pos: { x: number; y: number } | null) => void;
  commitPartChange: (contours: PathContour[]) => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

/**
 * Create pen tool contour finalization, undo/reset, and floating HUD drag handlers
 * for the Radical Studio canvas.
 */
export function createRadicalPenActions(ctx: RadicalPenActionsContext) {
  const {
    activePart,
    isAutoUnionMode,
    penStrokeWidth,
    penCapStyle,
    penHudPos,
    canvasContainerRef,
    activePenContourRef,
    penDragSessionRef,
    isPenDraggingHandleRef,
    selectedContourIdRef,
    selectedNodeIdRef,
    isDraggingPenHudRef,
    penHudDragOffsetRef,
    setIsPenDraggingHandle,
    setActivePenContour,
    setPenMousePos,
    setIsPenNearFirstNode,
    setSelectedContourId,
    setSelectedNodeId,
    setShowPenStrokeMenu,
    setPenHudPos,
    commitPartChange,
    notify,
  } = ctx;

  const finalizeClosedPartPenContour = (
    contour: PathContour,
    skipStartMirror: boolean,
    successMsg: string
  ) => {
    if (!activePart) return;
    const closedNodes = applyClosingHandleSymmetry(contour.nodes, skipStartMirror);
    const finished: PathContour = {
      ...contour,
      closed: true,
      nodes: closedNodes,
    };
    let committedContours: PathContour[] | null = null;
    let nextSelectedId: string | null = finished.id;
    if (isAutoUnionMode && (activePart.contours.length > 0 || hasContourIntersections([finished]))) {
      try {
        const unioned = unionContours(
          activePart.contours.length > 0 ? [...activePart.contours, finished] : [finished],
          1.2,
          activePart.contours.length === 0
        );
        if (unioned && unioned.length > 0) {
          committedContours = normalizeGlyphContoursWinding(unioned);
          nextSelectedId = committedContours[0]?.id ?? null;
        }
      } catch {
        // fallback to direct append below
      }
    }
    if (!committedContours) {
      committedContours = [...activePart.contours, finished];
    }
    activePenContourRef.current = null;
    penDragSessionRef.current = null;
    isPenDraggingHandleRef.current = false;
    setIsPenDraggingHandle(false);
    commitPartChange(committedContours);
    setActivePenContour(null);
    selectedContourIdRef.current = nextSelectedId;
    setSelectedContourId(nextSelectedId);
    selectedNodeIdRef.current = null;
    setSelectedNodeId(null);
    setPenMousePos(null);
    setIsPenNearFirstNode(false);
    notify(successMsg, 'success');
  };

  const handleUndoPartPenNode = () => {
    const currentPenContour = activePenContourRef.current;
    if (!currentPenContour) return;
    if (currentPenContour.nodes.length <= 1) {
      activePenContourRef.current = null;
      penDragSessionRef.current = null;
      isPenDraggingHandleRef.current = false;
      setIsPenDraggingHandle(false);
      setActivePenContour(null);
      setPenMousePos(null);
      setIsPenNearFirstNode(false);
      selectedNodeIdRef.current = null;
      setSelectedNodeId(null);
    } else {
      const removedNode = currentPenContour.nodes[currentPenContour.nodes.length - 1];
      const remaining = currentPenContour.nodes.slice(0, -1);
      const nextContour = {
        ...currentPenContour,
        nodes: remaining,
      };
      activePenContourRef.current = nextContour;
      if (
        penDragSessionRef.current &&
        (penDragSessionRef.current.nodeId === removedNode.id ||
          (penDragSessionRef.current.isClosingPath && remaining.length < PEN_CLOSE_MIN_NODES))
      ) {
        penDragSessionRef.current = null;
        isPenDraggingHandleRef.current = false;
        setIsPenDraggingHandle(false);
      }
      if (remaining.length < PEN_CLOSE_MIN_NODES) {
        setIsPenNearFirstNode(false);
      }
      setActivePenContour(nextContour);
      const lastId = remaining[remaining.length - 1].id;
      selectedNodeIdRef.current = lastId;
      setSelectedNodeId(lastId);
    }
  };

  const handleResetPartPenContour = () => {
    activePenContourRef.current = null;
    penDragSessionRef.current = null;
    isPenDraggingHandleRef.current = false;
    setIsPenDraggingHandle(false);
    setActivePenContour(null);
    setPenMousePos(null);
    setIsPenNearFirstNode(false);
    selectedNodeIdRef.current = null;
    setSelectedNodeId(null);
  };

  const handleFinishPartPenContour = (closed: boolean = false, customWidth?: number) => {
    const currentPenContour = activePenContourRef.current;
    if (!currentPenContour || currentPenContour.nodes.length < 2 || !activePart) return;
    activePenContourRef.current = null;
    penDragSessionRef.current = null;
    isPenDraggingHandleRef.current = false;
    setIsPenDraggingHandle(false);
    setShowPenStrokeMenu(false);
    const targetWidth = customWidth ?? penStrokeWidth;

    if (!closed) {
      try {
        const rawContour: PathContour = {
          ...currentPenContour,
          closed: false,
        };
        const expanded = expandStrokeContours([rawContour], targetWidth, penCapStyle);
        if (expanded && expanded.length > 0) {
          const resultContours = expanded;
          if (isAutoUnionMode && activePart.contours.length > 0) {
            try {
              const unioned = unionContours([...activePart.contours, ...expanded]);
              if (unioned && unioned.length > 0) {
                commitPartChange(normalizeGlyphContoursWinding(unioned));
                setActivePenContour(null);
                setPenMousePos(null);
                setIsPenNearFirstNode(false);
                selectedContourIdRef.current = null;
                setSelectedContourId(null);
                selectedNodeIdRef.current = null;
                setSelectedNodeId(null);
                return;
              }
            } catch {
              // fallback to direct append below
            }
          }
          commitPartChange([...activePart.contours, ...resultContours]);
          setActivePenContour(null);
          setPenMousePos(null);
          setIsPenNearFirstNode(false);
          selectedContourIdRef.current = resultContours[0].id;
          setSelectedContourId(resultContours[0].id);
          selectedNodeIdRef.current = null;
          setSelectedNodeId(null);
          return;
        }
        notify('ストロークの輪郭化に失敗したため、開いたパスのまま追加しました', 'warning');
      } catch (err) {
        console.warn('Part stroke expansion fallback:', err);
        notify('ストロークの輪郭化に失敗したため、開いたパスのまま追加しました', 'warning');
      }
    }

    if (closed) {
      finalizeClosedPartPenContour(currentPenContour, false, 'パスを閉じました');
      return;
    }

    const finished: PathContour = {
      ...currentPenContour,
      closed: false,
    };
    commitPartChange([...activePart.contours, finished]);
    setActivePenContour(null);
    setPenMousePos(null);
    setIsPenNearFirstNode(false);
    selectedContourIdRef.current = finished.id;
    setSelectedContourId(finished.id);
    selectedNodeIdRef.current = null;
    setSelectedNodeId(null);
  };

  const handlePartPenHudPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    isDraggingPenHudRef.current = true;
    const target = e.currentTarget as HTMLElement;
    try {
      target.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }

    const containerRect = canvasContainerRef.current?.getBoundingClientRect();
    const currentLeft =
      penHudPos?.x ?? (containerRect ? Math.max(16, (containerRect.width - 340) / 2) : 40);
    const currentTop = penHudPos?.y ?? 20;

    penHudDragOffsetRef.current = {
      x: e.clientX - currentLeft,
      y: e.clientY - currentTop,
    };
  };

  const handlePartPenHudPointerMove = (e: React.PointerEvent) => {
    if (!isDraggingPenHudRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    if (!canvasContainerRef.current) return;

    const containerRect = canvasContainerRef.current.getBoundingClientRect();
    let newX = e.clientX - penHudDragOffsetRef.current.x;
    let newY = e.clientY - penHudDragOffsetRef.current.y;

    const hudWidth = containerRect.width < 640 ? 300 : 260;
    newX = Math.max(8, Math.min(containerRect.width - hudWidth, newX));
    newY = Math.max(8, Math.min(containerRect.height - 44, newY));

    setPenHudPos({ x: newX, y: newY });
  };

  const handlePartPenHudPointerUp = (e: React.PointerEvent) => {
    if (isDraggingPenHudRef.current) {
      isDraggingPenHudRef.current = false;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  return {
    finalizeClosedPartPenContour,
    handleUndoPartPenNode,
    handleResetPartPenContour,
    handleFinishPartPenContour,
    handlePartPenHudPointerDown,
    handlePartPenHudPointerMove,
    handlePartPenHudPointerUp,
  };
}
