import { describe, expect, it } from 'vitest';
import type { BezierNode } from '../../../types';
import {
  computeUpdatedPenHandleNodes,
  type PenDragHandleSession,
} from './usePointerPenHandleDrag';

function makeNode(id: string, x: number, y: number): BezierNode {
  return { id, x, y, type: 'corner', handleIn: null, handleOut: null };
}

describe('computeUpdatedPenHandleNodes', () => {
  it('ignores drags below the 3px screen threshold', () => {
    const session: PenDragHandleSession = {
      startPos: { x: 100, y: 100 },
      nodeId: 'n1',
      isDraggingHandle: false,
    };
    const res = computeUpdatedPenHandleNodes(
      [makeNode('n1', 100, 100)],
      session,
      { pos: { x: 101, y: 101 }, shiftKey: false, altKey: false },
      1
    );
    expect(res).toBeNull();
    expect(session.isDraggingHandle).toBe(false);
  });

  it('pulls symmetrical handles for smooth placement and locks angle on Shift', () => {
    const session: PenDragHandleSession = {
      startPos: { x: 100, y: 100 },
      nodeId: 'n1',
      isDraggingHandle: false,
    };
    const res = computeUpdatedPenHandleNodes(
      [makeNode('n1', 100, 100)],
      session,
      { pos: { x: 140, y: 103 }, shiftKey: true, altKey: false },
      1
    );
    expect(res?.selectedHandle).toBe('handleOut');
    const n1 = res!.nodes[0];
    expect(n1.type).toBe('smooth');
    expect(n1.handleOut!.y).toBeCloseTo(100, 1);
    expect(n1.handleIn!.y).toBeCloseTo(100, 1);
    expect(n1.handleOut!.x).toBeGreaterThan(135);
    expect(n1.handleIn!.x).toBeLessThan(65);
  });

  it('breaks handle symmetry into a corner node when Alt is held', () => {
    const session: PenDragHandleSession = {
      startPos: { x: 100, y: 100 },
      nodeId: 'n1',
      isDraggingHandle: false,
      lockedHandleIn: { x: 80, y: 100 },
    };
    const res = computeUpdatedPenHandleNodes(
      [makeNode('n1', 100, 100)],
      session,
      { pos: { x: 100, y: 150 }, shiftKey: false, altKey: true },
      1
    );
    const n1 = res!.nodes[0];
    expect(n1.type).toBe('corner');
    expect(n1.handleOut).toEqual({ x: 100, y: 150 });
    expect(n1.handleIn).toEqual({ x: 80, y: 100 });
  });

  it('retracts pulled handles cleanly back to corner when dragged back within 3px', () => {
    const session: PenDragHandleSession = {
      startPos: { x: 100, y: 100 },
      nodeId: 'n1',
      isDraggingHandle: false,
    };
    const pulled = computeUpdatedPenHandleNodes(
      [makeNode('n1', 100, 100)],
      session,
      { pos: { x: 140, y: 100 }, shiftKey: false, altKey: false },
      1
    );
    expect(session.isDraggingHandle).toBe(true);
    expect(pulled!.nodes[0].type).toBe('smooth');
    expect(pulled!.nodes[0].handleOut).toEqual({ x: 140, y: 100 });

    const retracted = computeUpdatedPenHandleNodes(
      pulled!.nodes,
      session,
      { pos: { x: 101, y: 101 }, shiftKey: false, altKey: false },
      1
    );
    expect(retracted).not.toBeNull();
    expect(session.isHandleCollapsed).toBe(true);
    expect(retracted!.selectedHandle).toBeNull();
    expect(retracted!.nodes[0].type).toBe('corner');
    expect(retracted!.nodes[0].handleOut).toBeNull();
    expect(retracted!.nodes[0].handleIn).toBeNull();
  });

  it('keeps corner cusp consistency when re-editing last node handleOut', () => {
    const session: PenDragHandleSession = {
      startPos: { x: 200, y: 200 },
      nodeId: 'n2',
      isDraggingHandle: false,
      isReEditingLast: true,
      lockedHandleIn: null,
    };
    const res = computeUpdatedPenHandleNodes(
      [makeNode('n2', 200, 200)],
      session,
      { pos: { x: 250, y: 200 }, shiftKey: false, altKey: false },
      1
    );
    expect(res!.nodes[0].type).toBe('corner');
    expect(res!.nodes[0].handleOut).toEqual({ x: 250, y: 200 });
    expect(res!.nodes[0].handleIn).toBeNull();
  });
});
