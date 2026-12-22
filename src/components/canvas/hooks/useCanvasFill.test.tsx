// @vitest-environment jsdom
import React, { useState } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi } from 'vitest';
import type { PathContour } from '../../../types';
import { createRectContour, reverseContour } from '../../../utils/path';
import { useCanvasFill } from './useCanvasFill';
import { FillSubToolbar } from '../subtoolbars/FillSubToolbar';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function FillHarness({
  initialContours,
  onCommitHistory,
  showCanvasToast,
  onChangeSpy,
}: {
  initialContours: PathContour[];
  onCommitHistory: () => void;
  showCanvasToast: (msg: string, sub?: string) => void;
  onChangeSpy: (contours: PathContour[]) => void;
}) {
  const [contours, setContours] = useState<PathContour[]>(initialContours);
  const { fillMode, setFillMode, handleFillPointerDown } = useCanvasFill({
    contours,
    onChangeContours: (next) => {
      setContours(next);
      onChangeSpy(next);
    },
    onCommitHistory,
    showCanvasToast,
  });

  return (
    <div>
      <FillSubToolbar
        fillMode={fillMode}
        setFillMode={setFillMode}
        showCanvasToast={showCanvasToast}
      />
      <button
        type="button"
        data-testid="click-300-300"
        onClick={() => handleFillPointerDown({ x: 300, y: 300 })}
      >
        Click 300,300
      </button>
      <button
        type="button"
        data-testid="click-outside"
        onClick={() => handleFillPointerDown({ x: 50, y: 50 })}
      >
        Click Outside
      </button>
      <span data-testid="contour-count">{contours.length}</span>
    </div>
  );
}

describe('useCanvasFill & FillSubToolbar', () => {
  it('toggles between merge and separate modes, commits history only on valid fills, and shows feedback toasts', () => {
    const outer = createRectContour(100, 100, 500, 500);
    const hole = reverseContour(createRectContour(200, 200, 400, 400));

    const onCommitHistory = vi.fn();
    const showCanvasToast = vi.fn();
    const onChangeSpy = vi.fn();

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <FillHarness
          initialContours={[outer, hole]}
          onCommitHistory={onCommitHistory}
          showCanvasToast={showCanvasToast}
          onChangeSpy={onChangeSpy}
        />
      );
    });

    const mergeBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('結合して塗る')
    )!;
    const separateBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('新規輪郭')
    )!;

    expect(mergeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(separateBtn.getAttribute('aria-pressed')).toBe('false');

    // Click outside (not enclosed): should NOT commit history or change contours
    act(() => {
      host.querySelector<HTMLButtonElement>('[data-testid="click-outside"]')!.click();
    });
    expect(onCommitHistory).not.toHaveBeenCalled();
    expect(onChangeSpy).not.toHaveBeenCalled();
    expect(showCanvasToast).toHaveBeenCalledWith(
      '閉じた領域が見つかりません',
      expect.any(String)
    );

    // Switch to separate mode
    act(() => {
      separateBtn.click();
    });
    expect(mergeBtn.getAttribute('aria-pressed')).toBe('false');
    expect(separateBtn.getAttribute('aria-pressed')).toBe('true');

    // Fill existing hole in separate mode -> adds 1 new contour (total 3)
    act(() => {
      host.querySelector<HTMLButtonElement>('[data-testid="click-300-300"]')!.click();
    });
    expect(onCommitHistory).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[data-testid="contour-count"]')?.textContent).toBe('3');
    expect(showCanvasToast).toHaveBeenLastCalledWith('穴（中抜き）に新しい塗り輪郭を追加しました');

    act(() => {
      root.unmount();
    });
    host.remove();
  });
});
