// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach } from 'vitest';
import { useRadicalStudioState } from './hooks/useRadicalStudioState';
import { CUSTOM_PARTS_STORAGE_KEY } from './types';
import { CustomPart, PathContour } from '../../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function makeSquareContour(id: string, offset: number): PathContour {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}-n1`, x: offset, y: offset, type: 'corner' },
      { id: `${id}-n2`, x: offset + 100, y: offset, type: 'corner' },
      { id: `${id}-n3`, x: offset + 100, y: offset + 100, type: 'corner' },
      { id: `${id}-n4`, x: offset, y: offset + 100, type: 'corner' },
    ],
  };
}

describe('useRadicalStudioState per-part undo/redo isolation', () => {
  beforeEach(() => {
    localStorage.clear();
    const initialParts: CustomPart[] = [
      {
        id: 'part-a',
        name: '部品A',
        category: 'other',
        contours: [makeSquareContour('c-a0', 100)],
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'part-b',
        name: '部品B',
        category: 'other',
        contours: [makeSquareContour('c-b0', 300)],
        createdAt: 2,
        updatedAt: 2,
      },
    ];
    localStorage.setItem(CUSTOM_PARTS_STORAGE_KEY, JSON.stringify(initialParts));
  });

  it('keeps separate undo and redo stacks per part across part switches', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    let api!: ReturnType<typeof useRadicalStudioState>;

    function Harness() {
      api = useRadicalStudioState({ selectedChar: '漢' });
      return null;
    }

    act(() => {
      root.render(<Harness />);
    });

    expect(api.activePart?.id).toBe('part-a');
    expect(api.undoStack).toHaveLength(0);

    // Edit part A
    act(() => {
      api.commitPartChange([makeSquareContour('c-a0', 100), makeSquareContour('c-a1', 150)]);
    });
    expect(api.activePart?.contours).toHaveLength(2);
    expect(api.undoStack).toHaveLength(1);

    // Switch to part B: its undo stack must be independent and empty
    act(() => {
      api.setSelectedPartId('part-b');
    });
    expect(api.activePart?.id).toBe('part-b');
    expect(api.undoStack).toHaveLength(0);

    // Edit part B
    act(() => {
      api.commitPartChange([makeSquareContour('c-b0', 300), makeSquareContour('c-b1', 350), makeSquareContour('c-b2', 400)]);
    });
    expect(api.activePart?.contours).toHaveLength(3);
    expect(api.undoStack).toHaveLength(1);

    // Switch back to part A: part A's undo stack is preserved intact
    act(() => {
      api.setSelectedPartId('part-a');
    });
    expect(api.activePart?.id).toBe('part-a');
    expect(api.undoStack).toHaveLength(1);

    // Undo in part A only reverts part A, leaving part B at 3 contours
    act(() => {
      api.handleUndo();
    });
    expect(api.parts.find((p) => p.id === 'part-a')?.contours).toHaveLength(1);
    expect(api.parts.find((p) => p.id === 'part-b')?.contours).toHaveLength(3);
    expect(api.redoStack).toHaveLength(1);

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
