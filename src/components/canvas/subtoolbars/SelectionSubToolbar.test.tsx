// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SelectionSubToolbar } from './SelectionSubToolbar';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('SelectionSubToolbar contextual disabled states & labels', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  function renderToolbar(selectedIds: string[]) {
    const root = createRoot(container);
    act(() => {
      root.render(
        <SelectionSubToolbar
          toolMode="select"
          selectedContourIds={selectedIds}
          setSelectedContourIds={vi.fn()}
          setSelectedContourId={vi.fn()}
          setSelectedNodeId={vi.fn()}
          setSelectedHandleType={vi.fn()}
          showCanvasToast={vi.fn()}
          handleMergeSelectedContours={vi.fn()}
          handleSubtractSelectedContours={vi.fn()}
          handleIntersectSelectedContours={vi.fn()}
          handleSmoothStrokeSelected={vi.fn()}
          handleConvertToCornersSelected={vi.fn()}
          handleConvertToSmoothSelected={vi.fn()}
          handleExpandStrokeSelected={vi.fn()}
          handleReverseWindingSelected={vi.fn()}
          handleFlipHSelected={vi.fn()}
          handleFlipVSelected={vi.fn()}
          handleRotateSelected={vi.fn()}
          handleSlantSelected={vi.fn()}
          handleDuplicateSelected={vi.fn()}
          handleDeleteSelected={vi.fn()}
          penStrokeWidth={36}
          smoothStrength="standard"
          smoothPreserveCorners={true}
          handleAlignSelected={vi.fn()}
          handleDistributeSelected={vi.fn()}
        />
      );
    });
    return root;
  }

  it('keeps multi-contour boolean, align, and distribute buttons visible with disabled state & tooltips on 1 contour', () => {
    const root = renderToolbar(['c1']);

    expect(container.textContent).not.toContain('描画開始で選択解除');
    expect(container.textContent).toContain('解除');
    expect(container.textContent).toContain('白抜き解消');
    expect(container.textContent).toContain('輪郭化');

    const subtractBtn = container.querySelector('button[title="型抜きには2つ以上のパスを選択してください"]') as HTMLButtonElement | null;
    const intersectBtn = container.querySelector('button[title="交差には2つ以上のパスを選択してください"]') as HTMLButtonElement | null;
    const alignLeftBtn = container.querySelector('button[title="2つ以上のパスを選択すると整列できます"]') as HTMLButtonElement | null;
    const distHBtn = container.querySelector('button[title="3つ以上のパスを選択すると等間隔に分布できます"]') as HTMLButtonElement | null;

    expect(subtractBtn?.disabled).toBe(true);
    expect(intersectBtn?.disabled).toBe(true);
    expect(alignLeftBtn?.disabled).toBe(true);
    expect(distHBtn?.disabled).toBe(true);

    act(() => {
      root.unmount();
    });
  });

  it('enables boolean & alignment on 2 contours and distribution on 3 contours', () => {
    const root = renderToolbar(['c1', 'c2']);
    expect(container.textContent).toContain('合体');
    const subtractBtn = container.querySelector('button[title="前面のパスで背面のパスを型抜き（差分）"]') as HTMLButtonElement | null;
    const distHDisabled = container.querySelector('button[title="3つ以上のパスを選択すると等間隔に分布できます"]') as HTMLButtonElement | null;
    expect(subtractBtn?.disabled).toBe(false);
    expect(distHDisabled?.disabled).toBe(true);

    act(() => {
      root.render(
        <SelectionSubToolbar
          toolMode="select"
          selectedContourIds={['c1', 'c2', 'c3']}
          setSelectedContourIds={vi.fn()}
          setSelectedContourId={vi.fn()}
          setSelectedNodeId={vi.fn()}
          setSelectedHandleType={vi.fn()}
          showCanvasToast={vi.fn()}
          handleMergeSelectedContours={vi.fn()}
          handleSubtractSelectedContours={vi.fn()}
          handleIntersectSelectedContours={vi.fn()}
          handleSmoothStrokeSelected={vi.fn()}
          handleConvertToCornersSelected={vi.fn()}
          handleConvertToSmoothSelected={vi.fn()}
          handleExpandStrokeSelected={vi.fn()}
          handleReverseWindingSelected={vi.fn()}
          handleFlipHSelected={vi.fn()}
          handleFlipVSelected={vi.fn()}
          handleRotateSelected={vi.fn()}
          handleSlantSelected={vi.fn()}
          handleDuplicateSelected={vi.fn()}
          handleDeleteSelected={vi.fn()}
          penStrokeWidth={36}
          smoothStrength="standard"
          smoothPreserveCorners={true}
          handleAlignSelected={vi.fn()}
          handleDistributeSelected={vi.fn()}
        />
      );
    });

    const distHEnabled = container.querySelector('button[title="水平等間隔に分布"]') as HTMLButtonElement | null;
    const distVEnabled = container.querySelector('button[title="垂直等間隔に分布"]') as HTMLButtonElement | null;
    expect(distHEnabled?.disabled).toBe(false);
    expect(distVEnabled?.disabled).toBe(false);

    act(() => {
      root.unmount();
    });
  });
});
