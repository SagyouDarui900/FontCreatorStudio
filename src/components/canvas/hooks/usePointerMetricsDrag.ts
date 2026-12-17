import React, { useCallback, useRef } from 'react';
import { Point, ToolMode } from '../../../types';

export interface UsePointerMetricsDragOptions {
  zoom: number;
  lsb: number;
  advanceWidth: number;
  onChangeLsb: (val: number, options?: { skipHistory?: boolean }) => void;
  onChangeAdvanceWidth: (val: number, options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  onCommitMetricsDrag?: () => void;
  onCancelMetricsDrag?: (hadCommittedHistory: boolean) => void;
  draggingMetric: 'lsb' | 'rsb' | null;
  setDraggingMetric: (m: 'lsb' | 'rsb' | null) => void;
  lockGuidelines: boolean;
  toolMode: ToolMode;
  isDrawingTool: boolean;
  upm?: number;
  showCanvasToast: (msg: string, desc?: string) => void;
}

export function usePointerMetricsDrag({
  zoom,
  lsb,
  advanceWidth,
  onChangeLsb,
  onChangeAdvanceWidth,
  onCommitHistory,
  onCommitMetricsDrag,
  onCancelMetricsDrag,
  draggingMetric,
  setDraggingMetric,
  lockGuidelines,
  toolMode,
  isDrawingTool,
  upm = 1000,
  showCanvasToast,
}: UsePointerMetricsDragOptions) {
  const hasCommittedMetricHistoryRef = useRef<boolean>(false);

  // Hit-test and start dragging LSB or RSB line on pointer down.
  // The LSB/Adv lines are drawn from verticalTopY to verticalBottomY
  // (MetricsGuidesLayer): verticalTopY is always 0 (ascenderY resolves
  // to 0, see resolveCanvasMetrics), and verticalBottomY is at least the
  // UPM. The hook only knows the UPM, not the descender, so the lower
  // bound allows a 25% UPM margin below the EM box for deep descenders.
  // Pointer-downs far above or below the drawn lines no longer start a
  // metric drag (M18).
  const handleMetricsPointerDown = useCallback(
    (pos: Point, e: React.PointerEvent<SVGSVGElement>): boolean => {
      const isTouch = e.pointerType === 'touch';
      const metricHitDist = isTouch ? Math.max(30 / zoom, 26) : 18 / zoom;
      // Ruler mode is excluded here (M18): the dispatcher calls this
      // before the ruler handler, so a click near an LSB/Adv line in
      // ruler mode used to drag the metric instead of starting a
      // measurement. Metrics are still draggable in select mode.
      const isMetricDragAllowed = !lockGuidelines && !isDrawingTool && toolMode === 'select';
      const metricTopY = -metricHitDist;
      const metricBottomY = upm + Math.round(upm * 0.25);
      const isWithinLineYRange = pos.y >= metricTopY && pos.y <= metricBottomY;

      if (isMetricDragAllowed && isWithinLineYRange) {
        if (Math.abs(pos.x - lsb) <= metricHitDist) {
          hasCommittedMetricHistoryRef.current = false;
          setDraggingMetric('lsb');
          return true;
        }
        if (Math.abs(pos.x - advanceWidth) <= metricHitDist) {
          hasCommittedMetricHistoryRef.current = false;
          setDraggingMetric('rsb');
          return true;
        }
      } else if (
        lockGuidelines &&
        toolMode === 'select' &&
        isWithinLineYRange &&
        (Math.abs(pos.x - lsb) <= metricHitDist || Math.abs(pos.x - advanceWidth) <= metricHitDist)
      ) {
        showCanvasToast('ガイド・文字幅線はロックされています', 'ヘッダーの鍵アイコンでロック解除できます');
      }

      return false;
    },
    [zoom, lsb, advanceWidth, lockGuidelines, isDrawingTool, toolMode, upm, setDraggingMetric, showCanvasToast]
  );

  // Update LSB or RSB position while dragging
  const handleMetricsPointerMove = useCallback(
    (pos: Point): boolean => {
      const roundedX = Math.round(pos.x);
      const maxAdv = Math.max(2000, upm * 3);
      const minLsb = -Math.round(upm * 0.5);
      if (draggingMetric === 'lsb') {
        if (!hasCommittedMetricHistoryRef.current) {
          onCommitHistory?.();
          hasCommittedMetricHistoryRef.current = true;
        }
        onChangeLsb(Math.max(minLsb, Math.min(roundedX, advanceWidth - 50)), { skipHistory: true });
        return true;
      }
      if (draggingMetric === 'rsb') {
        if (!hasCommittedMetricHistoryRef.current) {
          onCommitHistory?.();
          hasCommittedMetricHistoryRef.current = true;
        }
        onChangeAdvanceWidth(Math.max(50, Math.max(lsb + 50, Math.min(maxAdv, roundedX))), { skipHistory: true });
        return true;
      }
      return false;
    },
    [draggingMetric, advanceWidth, lsb, upm, onChangeLsb, onChangeAdvanceWidth, onCommitHistory]
  );

  // Terminate metric drag on pointer up
  const handleMetricsPointerUp = useCallback(() => {
    hasCommittedMetricHistoryRef.current = false;
    setDraggingMetric(null);
    onCommitMetricsDrag?.();
  }, [setDraggingMetric, onCommitMetricsDrag]);

  const handleMetricsPointerCancel = useCallback(() => {
    const hadCommitted = hasCommittedMetricHistoryRef.current;
    hasCommittedMetricHistoryRef.current = false;
    setDraggingMetric(null);
    onCancelMetricsDrag?.(hadCommitted);
  }, [setDraggingMetric, onCancelMetricsDrag]);

  return {
    handleMetricsPointerDown,
    handleMetricsPointerMove,
    handleMetricsPointerUp,
    handleMetricsPointerCancel,
  };
}
