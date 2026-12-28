import type React from 'react';
import type { PathContour, SnapGuideLine } from '../../../types';
import {
  hasContourIntersections,
  solveSpiroToBezierNodes,
  unionContours,
} from '../../../utils/path';
import {
  PEN_CLOSE_MIN_NODES,
  resetPenInteractionMeta,
  setPenMousePos,
} from '../penMouseStore';
import { applyClosingHandleSymmetry } from './usePenTool';
import type { PenDragHandleSession } from './usePointerPenHandleDrag';

export interface FinalizePenPointerUpOptions {
  altKey: boolean;
  isGlyphLocked: boolean;
  penMode?: string;
  autoResolveBrushOverlap?: boolean;
  penDragHandleSessionRef: React.MutableRefObject<PenDragHandleSession | null>;
  activePenContourRef: React.MutableRefObject<PathContour | null>;
  contoursRef: React.MutableRefObject<PathContour[]>;
  contoursLatestRef: React.MutableRefObject<PathContour[]>;
  penSnapGuidesActiveRef: React.MutableRefObject<boolean>;
  setActivePenContour: (contour: PathContour | null) => void;
  setSelectedContourId: (id: string | null) => void;
  setSelectedContourIds: (ids: string[]) => void;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedHandleType: (type: 'node' | 'handleIn' | 'handleOut' | null) => void;
  setActiveSnapGuides: (guides: SnapGuideLine[]) => void;
  cancelScheduledPenMousePos: () => void;
  onCommitHistory?: () => void;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  showCanvasToast: (message: string, subText?: string) => void;
}

/**
 * Resolve an active pen handle-drag session on pointerup: handle stale-session
 * guards, locked-glyph rejection, path closing (including optional self-merge),
 * re-edit corner toggling, and corner-vs-smooth vertex finalization.
 *
 * Returns `true` when pointerup handling is complete and the caller should return early.
 */
export function finalizePenPointerUp({
  altKey,
  isGlyphLocked,
  penMode,
  autoResolveBrushOverlap,
  penDragHandleSessionRef,
  activePenContourRef,
  contoursRef,
  contoursLatestRef,
  penSnapGuidesActiveRef,
  setActivePenContour,
  setSelectedContourId,
  setSelectedContourIds,
  setSelectedNodeId,
  setSelectedHandleType,
  setActiveSnapGuides,
  cancelScheduledPenMousePos,
  onCommitHistory,
  onChangeContours,
  showCanvasToast,
}: FinalizePenPointerUpOptions): boolean {
  const session = penDragHandleSessionRef.current;
  if (!session) return false;

  const currentContour = activePenContourRef.current;
  const isSessionStale =
    !currentContour ||
    (session.nodeCountAtStart !== undefined &&
      currentContour.nodes.length !== session.nodeCountAtStart) ||
    !currentContour.nodes.some((n) => n.id === session.nodeId) ||
    (session.isClosingPath && currentContour.nodes.length < PEN_CLOSE_MIN_NODES);

  if (currentContour && !isSessionStale) {
    if (isGlyphLocked && session.isClosingPath) {
      activePenContourRef.current = null;
      setActivePenContour(null);
      penDragHandleSessionRef.current = null;
      cancelScheduledPenMousePos();
      setPenMousePos(null);
      resetPenInteractionMeta();
      showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
      return true;
    }

    if (session.isClosingPath && currentContour.nodes.length < PEN_CLOSE_MIN_NODES) {
      showCanvasToast('パスを閉じるには3点以上が必要です', '2点のパスのまま続けられます');
    } else if (session.isClosingPath && currentContour.nodes.length >= PEN_CLOSE_MIN_NODES) {
      const isSpiroClosed = Boolean(currentContour.spiroMeta?.enabled);
      const nodes = isSpiroClosed
        ? solveSpiroToBezierNodes(currentContour.spiroMeta!.points, true)
        : applyClosingHandleSymmetry(
            [
              !session.isDraggingHandle && session.originalStartNode
                ? { ...session.originalStartNode }
                : { ...currentContour.nodes[0] },
              ...currentContour.nodes.slice(1),
            ],
            session.isDraggingHandle
          );

      const closedContour: PathContour = {
        ...currentContour,
        closed: true,
        nodes,
      };
      const baseContours = contoursRef.current || contoursLatestRef.current;
      let resultContours: PathContour[] = [closedContour];
      let didSelfMerge = false;
      if (autoResolveBrushOverlap && hasContourIntersections([closedContour])) {
        try {
          const selfMerged = unionContours([closedContour], 1.2, true);
          if (selfMerged && selfMerged.length > 0) {
            resultContours = selfMerged;
            didSelfMerge = true;
          }
        } catch (err) {
          console.warn('Pen self-merge fallback:', err);
        }
      }
      const nextContours = [...baseContours, ...resultContours];
      onCommitHistory?.();
      contoursRef.current = nextContours;
      onChangeContours(nextContours, { skipHistory: true });
      activePenContourRef.current = null;
      setActivePenContour(null);
      setSelectedContourId(resultContours[0]?.id ?? null);
      setSelectedContourIds(resultContours.map((c) => c.id));
      setSelectedNodeId(null);
      setSelectedHandleType(null);
      penSnapGuidesActiveRef.current = false;
      setActiveSnapGuides([]);
      penDragHandleSessionRef.current = null;
      cancelScheduledPenMousePos();
      setPenMousePos(null);
      resetPenInteractionMeta();
      showCanvasToast(
        didSelfMerge ? 'ペンパスを閉じて交差を結合しました' : 'ペンパスを閉じました（塗り輪郭）',
        didSelfMerge ? `${resultContours.length} 個の輪郭` : `${closedContour.nodes.length} 頂点`
      );
      return true;
    }

    if (session.isReEditingLast) {
      if (!session.isDraggingHandle && session.hadHandleOutBeforeReEdit) {
        const updatedNodes = currentContour.nodes.map((node) => {
          if (node.id !== session.nodeId) return node;
          return {
            ...node,
            type: 'corner' as const,
            handleOut: null,
          };
        });
        const updatedContour = { ...currentContour, nodes: updatedNodes };
        activePenContourRef.current = updatedContour;
        setActivePenContour(updatedContour);
        showCanvasToast('次セグメントを直線（角）に切替', 'このまま直線で続けられます');
      }
    } else if (currentContour.spiroMeta?.enabled || penMode === 'spiro') {
      // Keep Spiro solver synchronization intact
    } else if (penMode === 'corner' || !session.isDraggingHandle) {
      // Corner mode or single click (< 3px movement): Sharp corner vertex with no handles (linear segment)
      const updatedNodes = currentContour.nodes.map((node) => {
        if (node.id !== session.nodeId) return node;
        return {
          ...node,
          type: 'corner' as const,
          handleIn: null,
          handleOut: null,
        };
      });
      const updatedContour = { ...currentContour, nodes: updatedNodes };
      activePenContourRef.current = updatedContour;
      setActivePenContour(updatedContour);
    } else {
      // Dragged (>= 3px): Smooth cubic curve with symmetric handles (or corner if Alt pressed)
      const updatedNodes = currentContour.nodes.map((node) => {
        if (node.id !== session.nodeId) return node;
        return {
          ...node,
          type: altKey ? ('corner' as const) : ('smooth' as const),
        };
      });
      const updatedContour = { ...currentContour, nodes: updatedNodes };
      activePenContourRef.current = updatedContour;
      setActivePenContour(updatedContour);
    }
  }

  penDragHandleSessionRef.current = null;
  return false;
}
