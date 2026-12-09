// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PenScratchpad } from './PenScratchpad';
import { UserPenPreset } from '../../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const createTestPreset = (): UserPenPreset => ({
  id: 'test-preset',
  name: 'テストペン',
  brushStyle: 'brush',
  brushWidth: 24,
  pressureSensitivity: 'normal',
  autoSmoothBrush: false,
  smoothStrength: 'mild',
  smoothPreserveCorners: true,
  autoUnionBrush: false,
});

function dispatchPointer(
  target: HTMLElement,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  opts: {
    clientX: number;
    clientY: number;
    pointerId?: number;
    pointerType?: string;
    pressure?: number;
    button?: number;
  }
) {
  const PointerEventCtor = window.PointerEvent || window.MouseEvent;
  const ev = new PointerEventCtor(type, {
    bubbles: true,
    cancelable: true,
    clientX: opts.clientX,
    clientY: opts.clientY,
    button: opts.button ?? 0,
  });
  Object.defineProperty(ev, 'pointerId', { value: opts.pointerId ?? 1 });
  Object.defineProperty(ev, 'pointerType', { value: opts.pointerType ?? 'touch' });
  Object.defineProperty(ev, 'pressure', { value: opts.pressure ?? 0.6 });
  target.dispatchEvent(ev);
}

describe('PenScratchpad pointercancel cleanup', () => {
  let container: HTMLDivElement;
  let fillMock: ReturnType<typeof vi.fn>;
  let clearRectMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);

    fillMock = vi.fn();
    clearRectMock = vi.fn();

    vi.stubGlobal(
      'Path2D',
      class MockPath2D {
        d: string;
        constructor(d = '') {
          this.d = d;
        }
      }
    );

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      return {
        save: vi.fn(),
        restore: vi.fn(),
        setTransform: vi.fn(),
        clearRect: clearRectMock,
        fill: fillMock,
        fillStyle: '#000',
      } as unknown as CanvasRenderingContext2D;
    });

    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 320,
      bottom: 400,
      width: 320,
      height: 400,
      toJSON: () => ({}),
    } as DOMRect);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    container.remove();
  });

  it('discards an interrupted stroke on pointercancel, releases pointer capture, and does not connect to the next stroke', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        <PenScratchpad
          workingPreset={createTestPreset()}
          isLight={true}
          mobileView="scratchpad"
          showToast={vi.fn()}
        />
      );
    });

    const canvas = container.querySelector('canvas') as HTMLCanvasElement;
    const undoBtn = container.querySelector('button[aria-label="直前の1画を取り消す"]') as HTMLButtonElement;
    const clearBtn = container.querySelector('button[aria-label="試し書きを消去"]') as HTMLButtonElement;

    const capturedIds = new Set<number>();
    canvas.setPointerCapture = vi.fn((id: number) => {
      capturedIds.add(id);
    });
    canvas.hasPointerCapture = vi.fn((id: number) => capturedIds.has(id));
    canvas.releasePointerCapture = vi.fn((id: number) => {
      capturedIds.delete(id);
    });

    // Begin first stroke with pointerId=11 then cancel mid-stroke
    act(() => {
      dispatchPointer(canvas, 'pointerdown', {
        clientX: 20,
        clientY: 20,
        pointerId: 11,
        pointerType: 'pen',
        pressure: 0.75,
      });
      dispatchPointer(canvas, 'pointermove', {
        clientX: 80,
        clientY: 80,
        pointerId: 11,
        pointerType: 'pen',
        pressure: 0.8,
      });
    });

    expect(canvas.setPointerCapture).toHaveBeenCalledWith(11);
    expect(fillMock).toHaveBeenCalled();

    fillMock.mockClear();

    act(() => {
      dispatchPointer(canvas, 'pointercancel', {
        clientX: 80,
        clientY: 80,
        pointerId: 11,
        pointerType: 'pen',
        pressure: 0,
      });
    });

    // Pointer capture released, pressure reset to 0%, no stroke committed, and live points cleared
    expect(canvas.hasPointerCapture).toHaveBeenCalledWith(11);
    expect(canvas.releasePointerCapture).toHaveBeenCalledWith(11);
    expect(undoBtn.disabled).toBe(true);
    expect(clearBtn.disabled).toBe(true);
    expect(container.textContent).toContain('0%');
    expect(fillMock).not.toHaveBeenCalled();

    // Starting a new stroke at (220, 220) only draws after moving cleanly from the new point
    act(() => {
      dispatchPointer(canvas, 'pointerdown', {
        clientX: 220,
        clientY: 220,
        pointerId: 12,
        pointerType: 'pen',
        pressure: 0.5,
      });
    });

    // Only 1 point in the new stroke -> must NOT render a line connecting from (80, 80)
    expect(fillMock).not.toHaveBeenCalled();

    act(() => {
      dispatchPointer(canvas, 'pointermove', {
        clientX: 260,
        clientY: 260,
        pointerId: 12,
        pointerType: 'pen',
        pressure: 0.65,
      });
      dispatchPointer(canvas, 'pointerup', {
        clientX: 260,
        clientY: 260,
        pointerId: 12,
        pointerType: 'pen',
        pressure: 0,
      });
    });

    expect(fillMock).toHaveBeenCalled();
    expect(undoBtn.disabled).toBe(false);
    expect(clearBtn.disabled).toBe(false);
    expect(canvas.releasePointerCapture).toHaveBeenCalledWith(12);
    expect(container.textContent).toContain('0%');

    act(() => {
      root.unmount();
    });
  });

  it('ignores secondary touch/palm pointers while drawing and preserves primary stroke', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        <PenScratchpad
          workingPreset={createTestPreset()}
          isLight={true}
          mobileView="scratchpad"
          showToast={vi.fn()}
        />
      );
    });

    const canvas = container.querySelector('canvas') as HTMLCanvasElement;
    const undoBtn = container.querySelector('button[aria-label="直前の1画を取り消す"]') as HTMLButtonElement;

    const capturedIds = new Set<number>();
    canvas.setPointerCapture = vi.fn((id: number) => {
      capturedIds.add(id);
    });
    canvas.hasPointerCapture = vi.fn((id: number) => capturedIds.has(id));
    canvas.releasePointerCapture = vi.fn((id: number) => {
      capturedIds.delete(id);
    });

    act(() => {
      dispatchPointer(canvas, 'pointerdown', {
        clientX: 30,
        clientY: 30,
        pointerId: 1,
        pointerType: 'pen',
        pressure: 0.7,
      });
      dispatchPointer(canvas, 'pointermove', {
        clientX: 70,
        clientY: 70,
        pointerId: 1,
        pointerType: 'pen',
        pressure: 0.7,
      });
      // Secondary palm touch down and cancel should be ignored for primary stroke state
      dispatchPointer(canvas, 'pointerdown', {
        clientX: 180,
        clientY: 180,
        pointerId: 2,
        pointerType: 'touch',
        pressure: 0.5,
      });
      dispatchPointer(canvas, 'pointercancel', {
        clientX: 180,
        clientY: 180,
        pointerId: 2,
        pointerType: 'touch',
        pressure: 0,
      });
      // Primary pen finishes normally
      dispatchPointer(canvas, 'pointerup', {
        clientX: 70,
        clientY: 70,
        pointerId: 1,
        pointerType: 'pen',
        pressure: 0,
      });
    });

    expect(undoBtn.disabled).toBe(false);
    expect(canvas.releasePointerCapture).toHaveBeenCalledWith(1);

    act(() => {
      root.unmount();
    });
  });
});
