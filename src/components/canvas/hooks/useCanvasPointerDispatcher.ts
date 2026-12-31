import {
  DOUBLE_TAP_MAX_INTERVAL_MS,
  DOUBLE_TAP_MAX_DISTANCE_PX,
  isDoubleTap,
} from './pointerDispatcherTypes';
import type {
  TapPoint,
  UseCanvasPointerDispatcherOptions,
} from './pointerDispatcherTypes';
import { usePointerDispatcherState } from './pointerDispatcher/usePointerDispatcherState';
import { usePointerDownHandlers } from './pointerDispatcher/usePointerDownHandlers';
import { usePointerMoveUpCancelHandlers } from './pointerDispatcher/usePointerMoveUpCancelHandlers';

export {
  DOUBLE_TAP_MAX_INTERVAL_MS,
  DOUBLE_TAP_MAX_DISTANCE_PX,
  isDoubleTap,
};
export type { TapPoint, UseCanvasPointerDispatcherOptions };

export function useCanvasPointerDispatcher(opts: UseCanvasPointerDispatcherOptions) {
  const state = usePointerDispatcherState(opts);
  const { registerChildPointerDown, handlePointerDown } = usePointerDownHandlers(opts, state);
  const {
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
  } = usePointerMoveUpCancelHandlers(opts, state);

  return {
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    handleMetricsPointerUp: state.handleMetricsPointerUp,
    handleMetricsPointerCancel: state.handleMetricsPointerCancel,
    registerChildPointerDown,
    clearHoverPos: state.clearHoverPos,
    isPenDrawingRef: state.isPenDrawingRef,
    lastPenActiveTimeRef: state.lastPenActiveTimeRef,
    touchPointersRef: state.touchPointersRef,
    pointerTypesRef: state.pointerTypesRef,
    isTwoFingerGestureRef: state.isTwoFingerGestureRef,
    twoFingerCooldownUntilRef: state.twoFingerCooldownUntilRef,
    activeDrawingPointerIdRef: state.activeDrawingPointerIdRef,
    activePanPointerIdRef: state.activePanPointerIdRef,
  };
}
