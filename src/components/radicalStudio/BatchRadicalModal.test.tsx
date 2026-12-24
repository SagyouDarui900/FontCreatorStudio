// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, vi } from 'vitest';
import { BatchRadicalModal, getDefaultBatchSelection } from './BatchRadicalModal';
import { GlyphData } from '../../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function render(node: React.ReactElement) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    cleanup: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function makeGlyph(char: string, contourCount: number): GlyphData {
  return {
    unicode: char.codePointAt(0) || 0,
    char,
    name: `uni${(char.codePointAt(0) || 0).toString(16).toUpperCase().padStart(4, '0')}`,
    contours: Array.from({ length: contourCount }, (_, i) => ({
      id: `c${i}`,
      closed: true,
      nodes: [],
    })) as GlyphData['contours'],
    advanceWidth: 1000,
    lsb: 50,
  };
}

describe('getDefaultBatchSelection', () => {
  it('excludes kanji that already have contours', () => {
    const allGlyphs: Record<number, GlyphData> = {
      [ '海'.codePointAt(0)! ]: makeGlyph('海', 3),
    };
    expect(getDefaultBatchSelection(['海', '洋', '泳'], allGlyphs)).toEqual(['洋', '泳']);
  });

  it('includes kanji whose glyph exists but has no contours', () => {
    const allGlyphs: Record<number, GlyphData> = {
      [ '海'.codePointAt(0)! ]: makeGlyph('海', 0),
    };
    expect(getDefaultBatchSelection(['海', '洋'], allGlyphs)).toEqual(['海', '洋']);
  });

  it('caps the selection at 30 kanji', () => {
    const list = Array.from({ length: 40 }, (_, i) => String.fromCodePoint(0x4e00 + i));
    expect(getDefaultBatchSelection(list, {}).length).toBe(30);
  });

  it('returns an empty selection when every candidate is already drawn', () => {
    const allGlyphs: Record<number, GlyphData> = {
      [ '海'.codePointAt(0)! ]: makeGlyph('海', 2),
      [ '洋'.codePointAt(0)! ]: makeGlyph('洋', 1),
    };
    expect(getDefaultBatchSelection(['海', '洋'], allGlyphs)).toEqual([]);
  });
});

describe('BatchRadicalModal default selection notice (L18)', () => {
  it('states that only up to 30 undrawn kanji are selected by default', () => {
    const { container, cleanup } = render(
      <BatchRadicalModal
        isOpen
        onClose={vi.fn()}
        radicalName="さんずい"
        sourceContours={[]}
        defaultKanjiList={['海', '洋', '泳']}
        allGlyphs={{}}
        onBatchInsert={vi.fn()}
        theme="light"
      />
    );
    try {
      expect(container.textContent).toContain(
        '既定では未作成の最大30字だけが選ばれています。「全選択」で候補の全文字を選べます。'
      );
      expect(container.textContent).toContain('全選択');
    } finally {
      cleanup();
    }
  });

  it('uses defaultPlacement and splits surrogate-pair characters cleanly on customInput', () => {
    const onBatchInsert = vi.fn();
    const sourceContours = [
      {
        id: 'c1',
        closed: true,
        nodes: [
          { id: 'n1', x: 100, y: 100, handleIn: null, handleOut: null, type: 'corner' as const },
          { id: 'n2', x: 300, y: 100, handleIn: null, handleOut: null, type: 'corner' as const },
          { id: 'n3', x: 300, y: 500, handleIn: null, handleOut: null, type: 'corner' as const },
        ],
      },
    ];
    const { container, cleanup } = render(
      <BatchRadicalModal
        isOpen
        onClose={vi.fn()}
        radicalName="くさかんむり"
        sourceContours={sourceContours}
        defaultKanjiList={[]}
        defaultPlacement="kanmuri"
        allGlyphs={{}}
        onBatchInsert={onBatchInsert}
        theme="light"
      />
    );
    try {
      const kanmuriButton = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('冠 (上)')
      );
      const henButton = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('偏 (左)')
      );
      expect(kanmuriButton?.className).toContain('bg-emerald-700');
      expect(henButton?.className).not.toContain('bg-emerald-700');

      const input = container.querySelector('input[type="text"]') as HTMLInputElement;
      expect(input).toBeTruthy();
      act(() => {
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          'value'
        )?.set;
        setter?.call(input, '𠆢花');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });

      const selectAllButton = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '全選択'
      );
      expect(selectAllButton).toBeTruthy();
      act(() => {
        selectAllButton!.click();
      });

      const submitButton = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('一括流し込み')
      );
      expect(submitButton).toBeTruthy();
      act(() => {
        submitButton!.click();
      });

      expect(onBatchInsert).toHaveBeenCalledTimes(1);
      expect(onBatchInsert.mock.calls[0][1]).toEqual(['𠆢', '花']);
    } finally {
      cleanup();
    }
  });

  it('offers center_small (60% center) placement option', () => {
    const onBatchInsert = vi.fn();
    const sourceContours = [
      {
        id: 'c1',
        closed: true,
        nodes: [
          { id: 'n1', x: 200, y: 240, handleIn: null, handleOut: null, type: 'corner' as const },
          { id: 'n2', x: 800, y: 240, handleIn: null, handleOut: null, type: 'corner' as const },
          { id: 'n3', x: 800, y: 760, handleIn: null, handleOut: null, type: 'corner' as const },
        ],
      },
    ];
    const { container, cleanup } = render(
      <BatchRadicalModal
        isOpen
        onClose={vi.fn()}
        radicalName="テスト部首"
        sourceContours={sourceContours}
        defaultKanjiList={['木']}
        allGlyphs={{}}
        onBatchInsert={onBatchInsert}
        theme="light"
      />
    );
    try {
      const centerBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('中央 (60%)')
      );
      expect(centerBtn).toBeTruthy();
      act(() => {
        centerBtn!.click();
      });
      const submitBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('一括流し込み')
      );
      act(() => {
        submitBtn!.click();
      });
      expect(onBatchInsert).toHaveBeenCalledTimes(1);
      const placed = onBatchInsert.mock.calls[0][0];
      const xs = placed[0].nodes.map((n: { x: number }) => n.x);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(600, 0);
    } finally {
      cleanup();
    }
  });
});
