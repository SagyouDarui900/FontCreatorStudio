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
});
