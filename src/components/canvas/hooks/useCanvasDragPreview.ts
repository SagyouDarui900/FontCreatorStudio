import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PathContour } from '../../../types';
import type { NodeDragSession } from '../../../hooks/useNodeEditing';

export interface UseCanvasDragPreviewOptions {
  selectedUnicode: number;
  activeIvsKey?: string | null;
  lsb: number;
  advanceWidth: number;
  contoursRef: React.MutableRefObject<PathContour[]>;
  propsContoursRef: React.MutableRefObject<PathContour[]>;
  onChangeContoursRef: React.MutableRefObject<
    (contours: PathContour[], options?: { skipHistory?: boolean }) => void
  >;
  onChangeLsbRef: React.MutableRefObject<
    ((val: number, options?: { skipHistory?: boolean }) => void) | undefined
  >;
  onChangeAdvanceWidthRef: React.MutableRefObject<
    ((val: number, options?: { skipHistory?: boolean }) => void) | undefined
  >;
  onDiscardLastHistoryRef: React.MutableRefObject<
    ((initialContours: PathContour[]) => boolean | void) | undefined
  >;
}

/**
 * Local 60fps drag preview buffer for live node, transform, eraser, and
 * metrics drags so per-frame updates avoid triggering ProjectContext re-renders.
 */
export function useCanvasDragPreview({
  selectedUnicode,
  activeIvsKey,
  lsb,
  advanceWidth,
  contoursRef,
  propsContoursRef,
  onChangeContoursRef,
  onChangeLsbRef,
  onChangeAdvanceWidthRef,
  onDiscardLastHistoryRef,
}: UseCanvasDragPreviewOptions) {
  const [draggingMetric, setDraggingMetric] = useState<'lsb' | 'rsb' | null>(null);
  const draggingMetricRef = useRef<'lsb' | 'rsb' | null>(null);
  const [dragPreviewMetrics, setDragPreviewMetrics] = useState<{
    lsb?: number;
    advanceWidth?: number;
  } | null>(null);
  const dragPreviewMetricsRef = useRef<{ lsb?: number; advanceWidth?: number } | null>(null);

  const handleSetDraggingMetric = useCallback(
    (next: React.SetStateAction<'lsb' | 'rsb' | null>) => {
      setDraggingMetric((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        draggingMetricRef.current = resolved;
        return resolved;
      });
    },
    []
  );

  const [dragPreviewContours, setDragPreviewContours] = useState<PathContour[] | null>(null);
  const dragPreviewContoursRef = useRef<PathContour[] | null>(null);
  const isTransformSessionActiveRef = useRef<boolean>(false);
  const activeNodeDragSessionRef = useRef<React.MutableRefObject<NodeDragSession | null> | null>(
    null
  );
  const activeIsErasingRef = useRef<React.MutableRefObject<boolean> | null>(null);

  useEffect(() => {
    dragPreviewContoursRef.current = null;
    setDragPreviewContours(null);
    dragPreviewMetricsRef.current = null;
    setDragPreviewMetrics(null);
    draggingMetricRef.current = null;
    isTransformSessionActiveRef.current = false;
  }, [selectedUnicode, activeIvsKey]);

  const applyContourPreview = useCallback(
    (
      isActive: boolean,
      nextContours: PathContour[],
      options?: { skipHistory?: boolean }
    ) => {
      if (options?.skipHistory && isActive) {
        dragPreviewContoursRef.current = nextContours;
        contoursRef.current = nextContours;
        setDragPreviewContours(nextContours);
        return;
      }
      dragPreviewContoursRef.current = null;
      setDragPreviewContours(null);
      contoursRef.current = nextContours;
      onChangeContoursRef.current(nextContours, options);
    },
    [contoursRef, onChangeContoursRef]
  );

  const handleNodeDragChangeContours = useCallback(
    (nextContours: PathContour[], options?: { skipHistory?: boolean }) =>
      applyContourPreview(Boolean(activeNodeDragSessionRef.current?.current), nextContours, options),
    [applyContourPreview]
  );

  const handleTransformChangeContours = useCallback(
    (nextContours: PathContour[], options?: { skipHistory?: boolean }) =>
      applyContourPreview(isTransformSessionActiveRef.current, nextContours, options),
    [applyContourPreview]
  );

  const handleEraserChangeContours = useCallback(
    (nextContours: PathContour[], options?: { skipHistory?: boolean }) =>
      applyContourPreview(Boolean(activeIsErasingRef.current?.current), nextContours, options),
    [applyContourPreview]
  );

  const handleMetricsDragChangeLsb = useCallback(
    (val: number, options?: { skipHistory?: boolean }) => {
      if (options?.skipHistory && draggingMetricRef.current !== null) {
        const next = { ...dragPreviewMetricsRef.current, lsb: val };
        dragPreviewMetricsRef.current = next;
        setDragPreviewMetrics(next);
        return;
      }
      dragPreviewMetricsRef.current = null;
      setDragPreviewMetrics(null);
      onChangeLsbRef.current?.(val, options);
    },
    [onChangeLsbRef]
  );

  const handleMetricsDragChangeAdvanceWidth = useCallback(
    (val: number, options?: { skipHistory?: boolean }) => {
      if (options?.skipHistory && draggingMetricRef.current !== null) {
        const next = { ...dragPreviewMetricsRef.current, advanceWidth: val };
        dragPreviewMetricsRef.current = next;
        setDragPreviewMetrics(next);
        return;
      }
      dragPreviewMetricsRef.current = null;
      setDragPreviewMetrics(null);
      onChangeAdvanceWidthRef.current?.(val, options);
    },
    [onChangeAdvanceWidthRef]
  );

  const handleCommitMetricsDrag = useCallback(() => {
    const pending = dragPreviewMetricsRef.current;
    dragPreviewMetricsRef.current = null;
    setDragPreviewMetrics(null);
    if (!pending) return;
    if (pending.lsb !== undefined) {
      onChangeLsbRef.current?.(pending.lsb, { skipHistory: true });
    }
    if (pending.advanceWidth !== undefined) {
      onChangeAdvanceWidthRef.current?.(pending.advanceWidth, { skipHistory: true });
    }
  }, [onChangeLsbRef, onChangeAdvanceWidthRef]);

  const handleCancelMetricsDrag = useCallback(
    (hadCommittedHistory: boolean) => {
      dragPreviewMetricsRef.current = null;
      setDragPreviewMetrics(null);
      if (hadCommittedHistory) {
        onDiscardLastHistoryRef.current?.(propsContoursRef.current);
      }
    },
    [onDiscardLastHistoryRef, propsContoursRef]
  );

  return {
    draggingMetric,
    handleSetDraggingMetric,
    dragPreviewContours,
    setDragPreviewContours,
    dragPreviewContoursRef,
    isTransformSessionActiveRef,
    activeNodeDragSessionRef,
    activeIsErasingRef,
    handleNodeDragChangeContours,
    handleTransformChangeContours,
    handleEraserChangeContours,
    handleMetricsDragChangeLsb,
    handleMetricsDragChangeAdvanceWidth,
    handleCommitMetricsDrag,
    handleCancelMetricsDrag,
    stageLsb: dragPreviewMetrics?.lsb ?? lsb,
    stageAdvanceWidth: dragPreviewMetrics?.advanceWidth ?? advanceWidth,
  };
}
