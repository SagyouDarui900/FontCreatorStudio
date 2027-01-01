import React, { useCallback, useRef } from 'react';
import { runPointerCancelAction } from '../pointerCancelAction';
import { runStagePointerMove } from '../pointerStageMoveAction';
import { runStagePointerUp } from '../pointerStageUpAction';
import type { UseCanvasPointerDispatcherOptions } from '../pointerDispatcherTypes';
import type { PointerDispatcherState } from './usePointerDispatcherState';
import {
  buildPointerCancelInput,
  buildStagePointerMoveInput,
  buildStagePointerUpInput,
} from './buildPointerDispatcherContexts';

export function usePointerMoveUpCancelHandlers(
  opts: UseCanvasPointerDispatcherOptions,
  state: PointerDispatcherState
) {
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const stateRef = useRef(state);
  stateRef.current = state;

  const handlePointerMove = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    runStagePointerMove(buildStagePointerMoveInput(optsRef.current, stateRef.current), e);
  }, []);

  const handlePointerUp = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    runStagePointerUp(buildStagePointerUpInput(optsRef.current, stateRef.current, e), e);
  }, []);

  const handlePointerCancel = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    runPointerCancelAction(buildPointerCancelInput(optsRef.current, stateRef.current, e));
  }, []);

  return {
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
  };
}
