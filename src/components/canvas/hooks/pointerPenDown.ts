import type React from 'react';
import type { Point } from '../../../types';
import { setHoverCanvasPos } from '../hoverStore';
import { setPenInteractionMeta, setPenMousePos } from '../penMouseStore';
import type { PenDragHandleSession } from './usePointerPenHandleDrag';

export interface ApplyPenDownFeedbackParams {
  anchorPos: Point;
  clientX: number;
  clientY: number;
  pointerType: string;
  shiftKey: boolean;
  isClosingPath: boolean;
  session: PenDragHandleSession;
  penDragHandleSessionRef: React.MutableRefObject<PenDragHandleSession | null>;
  hoverCanvasPosRef: React.MutableRefObject<Point | null>;
  pendingHoverPosRef: React.MutableRefObject<Point | null>;
  showTouchLoupe: boolean;
  setTouchLoupeState: (state: {
    visible: boolean;
    screenX: number;
    screenY: number;
    canvasPos: Point;
  }) => void;
}

/**
 * Shared pen pointerdown side effects (drag session start, crosshair/rubber-band
 * store sync, and touch loupe activation) used across new-path, close-path,
 * re-edit-last, Spiro-append, and Bezier-append branches.
 */
export function applyPenDownFeedback({
  anchorPos,
  clientX,
  clientY,
  pointerType,
  shiftKey,
  isClosingPath,
  session,
  penDragHandleSessionRef,
  hoverCanvasPosRef,
  pendingHoverPosRef,
  showTouchLoupe,
  setTouchLoupeState,
}: ApplyPenDownFeedbackParams): void {
  penDragHandleSessionRef.current = session;
  setPenInteractionMeta({
    isDraggingHandle: false,
    isClosingPath,
    pointerType: pointerType || 'mouse',
    isShiftLocked: Boolean(shiftKey),
  });
  hoverCanvasPosRef.current = anchorPos;
  pendingHoverPosRef.current = anchorPos;
  setHoverCanvasPos(anchorPos);
  setPenMousePos(anchorPos);
  if (showTouchLoupe && pointerType === 'touch') {
    setTouchLoupeState({
      visible: true,
      screenX: clientX,
      screenY: clientY,
      canvasPos: anchorPos,
    });
  }
}
