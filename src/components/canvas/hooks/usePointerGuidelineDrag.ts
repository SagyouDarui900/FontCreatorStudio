import { useCallback } from 'react';
import { Point } from '../../../types';

export interface UsePointerGuidelineDragOptions {
  draggingGuidelineId: string | null;
  setDraggingGuidelineId: (id: string | null) => void;
  updateDraggingGuideline: (pos: Point) => boolean;
  /**
   * M6/L17: finalize the drag (round + snap) on pointer up. When
   * provided it also clears the dragging id; without it, pointer up
   * only clears the id as before.
   */
  finishDraggingGuideline?: () => boolean;
}

export function usePointerGuidelineDrag({
  setDraggingGuidelineId,
  updateDraggingGuideline,
  finishDraggingGuideline,
}: UsePointerGuidelineDragOptions) {
  // Update guideline drag position on pointer move
  const handleGuidelinePointerMove = useCallback(
    (pos: Point): boolean => {
      return updateDraggingGuideline(pos);
    },
    [updateDraggingGuideline]
  );

  // Terminate guideline drag on pointer up
  const handleGuidelinePointerUp = useCallback(() => {
    if (finishDraggingGuideline) {
      finishDraggingGuideline();
      return;
    }
    setDraggingGuidelineId(null);
  }, [finishDraggingGuideline, setDraggingGuidelineId]);

  return {
    handleGuidelinePointerMove,
    handleGuidelinePointerUp,
  };
}
