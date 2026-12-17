// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MetricsWindowModal } from './MetricsWindowModal';
import { createDefaultProject } from '../utils/font/projectDefaults';
import { FontProject } from '../types';
import { isInteractionActive, resetActiveInteractionStoreForTests } from '../utils/activeInteractionStore';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function makeTestProject(): FontProject {
  const base = createDefaultProject();
  return {
    ...base,
    id: 'metrics-window-test',
    glyphs: {
      0x3042: {
        unicode: 0x3042,
        char: 'あ',
        name: 'uni3042',
        advanceWidth: 1000,
        lsb: 100,
        modified: true,
        contours: [
          {
            id: 'c-a',
            closed: true,
            nodes: [
              { id: 'n1', x: 100, y: 200, type: 'corner' },
              { id: 'n2', x: 800, y: 200, type: 'corner' },
              { id: 'n3', x: 800, y: 800, type: 'corner' },
              { id: 'n4', x: 100, y: 800, type: 'corner' },
            ],
          },
        ],
      },
      0x3044: {
        unicode: 0x3044,
        char: 'い',
        name: 'uni3044',
        advanceWidth: 1000,
        lsb: 100,
        modified: true,
        contours: [
          {
            id: 'c-i',
            closed: true,
            nodes: [
              { id: 'n1', x: 120, y: 220, type: 'corner' },
              { id: 'n2', x: 750, y: 220, type: 'corner' },
              { id: 'n3', x: 750, y: 780, type: 'corner' },
              { id: 'n4', x: 120, y: 780, type: 'corner' },
            ],
          },
        ],
      },
    },
  };
}

describe('MetricsWindowModal drag buffering', () => {
  let container: HTMLDivElement | null = null;
  let root: ReturnType<typeof createRoot> | null = null;
  let rafQueue: FrameRequestCallback[] = [];

  beforeEach(() => {
    rafQueue = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  });

  afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
    container = null;
    root = null;
    resetActiveInteractionStoreForTests();
    vi.restoreAllMocks();
  });

  it('buffers advance width drags locally during pointermove and commits once on pointerup', () => {
    let project = makeTestProject();
    const setProject = vi.fn((update: React.SetStateAction<FontProject>) => {
      project = typeof update === 'function' ? update(project) : update;
    });
    const onCommitAtomicBatch = vi.fn();
    const onMetricsChanged = vi.fn();

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root!.render(
        <MetricsWindowModal
          isOpen
          onClose={vi.fn()}
          project={project}
          setProject={setProject}
          theme="light"
          onCommitAtomicBatch={onCommitAtomicBatch}
          onMetricsChanged={onMetricsChanged}
        />
      );
    });

    const handle = container.querySelector('[data-testid="metrics-drag-handle-advance"]');
    expect(handle).not.toBeNull();

    act(() => {
      handle!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 100 }));
    });
    expect(isInteractionActive()).toBe(true);

    // Move right by ~9.6px at scale 0.096 => +100 font units
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 105, clientY: 100 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 109.6, clientY: 100 }));
    });

    // Zero project writes or history commits during move
    expect(setProject).not.toHaveBeenCalled();
    expect(onCommitAtomicBatch).not.toHaveBeenCalled();

    // Flushing rAF updates the local preview text without touching project
    act(() => {
      const pending = [...rafQueue];
      rafQueue = [];
      pending.forEach((cb) => cb(performance.now()));
    });
    expect(setProject).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Adv 1100');

    // Releasing commits once with the final value and clears active interaction
    act(() => {
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 109.6, clientY: 100 }));
    });
    expect(isInteractionActive()).toBe(false);
    expect(onCommitAtomicBatch).toHaveBeenCalledTimes(1);
    expect(setProject).toHaveBeenCalledTimes(1);
    expect(onMetricsChanged).toHaveBeenCalledTimes(1);
    expect(project.glyphs[0x3042].advanceWidth).toBe(1100);
  });

  it('discards LSB preview without project mutations when cancelled via pointercancel', () => {
    let project = makeTestProject();
    const setProject = vi.fn((update: React.SetStateAction<FontProject>) => {
      project = typeof update === 'function' ? update(project) : update;
    });
    const onCommitAtomicBatch = vi.fn();

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root!.render(
        <MetricsWindowModal
          isOpen
          onClose={vi.fn()}
          project={project}
          setProject={setProject}
          theme="light"
          onCommitAtomicBatch={onCommitAtomicBatch}
        />
      );
    });

    const handle = container.querySelector('[data-testid="metrics-drag-handle-lsb"]');
    expect(handle).not.toBeNull();

    act(() => {
      handle!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 50, clientY: 50 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 59.6, clientY: 50 }));
      const pending = [...rafQueue];
      rafQueue = [];
      pending.forEach((cb) => cb(performance.now()));
    });

    expect(container.textContent).toContain('LSB 200');
    expect(setProject).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
    });

    expect(isInteractionActive()).toBe(false);
    expect(setProject).not.toHaveBeenCalled();
    expect(onCommitAtomicBatch).not.toHaveBeenCalled();
    expect(container.textContent).toContain('LSB 100');
  });
});
