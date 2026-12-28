import type React from 'react';
import { useEffect, useRef } from 'react';
import type { PathContour } from '../../../types';

export interface UseCanvasSelectionSyncOptions {
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  nodeDragSessionRef: React.MutableRefObject<unknown>;
  isTransformSessionActiveRef: React.MutableRefObject<boolean>;
  isErasingRef: React.MutableRefObject<boolean>;
  dragPreviewContoursRef: React.MutableRefObject<PathContour[] | null>;
  setDragPreviewContours: (contours: PathContour[] | null) => void;
  activeBrushPathRef: React.MutableRefObject<SVGPathElement | null>;
  activeBrushSvgDRef: React.MutableRefObject<string>;
  brushStrokePointsRef: React.MutableRefObject<unknown[]>;
  resetEraserVisuals: () => void;
  selectedContourIds: string[];
  selectedNodeId: string | null;
  selectedHandleType: 'node' | 'handleIn' | 'handleOut' | null;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedNodeIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<'node' | 'handleIn' | 'handleOut' | null>>;
  onSelectionChange?: (selection: {
    contourIds: string[];
    nodeId: string | null;
    handleType: 'node' | 'handleIn' | 'handleOut' | null;
  }) => void;
}

/**
 * Keeps contour/node selection synchronized with the live contour array and
 * forwards deduplicated selection updates to the parent via `onSelectionChange`.
 */
export function useCanvasSelectionSync({
  contours,
  contoursRef,
  nodeDragSessionRef,
  isTransformSessionActiveRef,
  isErasingRef,
  dragPreviewContoursRef,
  setDragPreviewContours,
  activeBrushPathRef,
  activeBrushSvgDRef,
  brushStrokePointsRef,
  resetEraserVisuals,
  selectedContourIds,
  selectedNodeId,
  selectedHandleType,
  setSelectedContourIds,
  setSelectedNodeIds,
  setSelectedHandleType,
  onSelectionChange,
}: UseCanvasSelectionSyncOptions): void {
  useEffect(() => {
    if (!nodeDragSessionRef.current && !isTransformSessionActiveRef.current && !isErasingRef.current) {
      dragPreviewContoursRef.current = null;
      setDragPreviewContours(null);
    }
    contoursRef.current = dragPreviewContoursRef.current ?? contours;
    if (!contours || contours.length === 0) {
      if (activeBrushPathRef.current) {
        activeBrushPathRef.current.setAttribute('d', '');
      }
      activeBrushSvgDRef.current = '';
      resetEraserVisuals();
      brushStrokePointsRef.current = [];
      setSelectedContourIds((prev) => (prev.length === 0 ? prev : []));
      setSelectedNodeIds((prev) => (prev.length === 0 ? prev : []));
      setSelectedHandleType((prev) => (prev === null ? prev : null));
      return;
    }

    setSelectedContourIds((prev) => {
      if (prev.length === 0) return prev;
      const validContourIds = new Set(contours.map((c) => c.id));
      const next = prev.filter((id) => validContourIds.has(id));
      return next.length === prev.length ? prev : next;
    });
    setSelectedNodeIds((prev) => {
      if (prev.length === 0) return prev;
      const validNodeIds = new Set<string>();
      for (const c of contours) {
        for (const n of c.nodes) {
          validNodeIds.add(n.id);
        }
      }
      const next = prev.filter((id) => validNodeIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [
    contours,
    contoursRef,
    nodeDragSessionRef,
    isTransformSessionActiveRef,
    isErasingRef,
    dragPreviewContoursRef,
    setDragPreviewContours,
    activeBrushPathRef,
    activeBrushSvgDRef,
    brushStrokePointsRef,
    resetEraserVisuals,
    setSelectedContourIds,
    setSelectedNodeIds,
    setSelectedHandleType,
  ]);

  const lastNotifiedSelectionRef = useRef<{
    contourIds: string[];
    nodeId: string | null;
    handleType: 'node' | 'handleIn' | 'handleOut' | null;
  } | null>(null);

  useEffect(() => {
    if (!onSelectionChange) return;
    const prev = lastNotifiedSelectionRef.current;
    if (
      prev &&
      prev.nodeId === selectedNodeId &&
      prev.handleType === selectedHandleType &&
      prev.contourIds.length === selectedContourIds.length &&
      prev.contourIds.every((id, idx) => id === selectedContourIds[idx])
    ) {
      return;
    }
    const next = {
      contourIds: selectedContourIds,
      nodeId: selectedNodeId,
      handleType: selectedHandleType,
    };
    lastNotifiedSelectionRef.current = next;
    onSelectionChange(next);
  }, [selectedContourIds, selectedNodeId, selectedHandleType, onSelectionChange]);
}
