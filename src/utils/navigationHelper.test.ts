import { describe, expect, it } from 'vitest';
import { getNextUncompletedGlyphNav, getPrevUncompletedGlyphNav } from './navigationHelper';
import { UNICODE_CATEGORIES } from '../data/unicodeTables';
import { GlyphData } from '../types';

function makePixelGlyph(unicode: number, char: string, filled: boolean): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    contours: [],
    advanceWidth: 1000,
    lsb: 0,
    pixelData: {
      width: 2,
      height: 2,
      data: filled ? [1, 0, 0, 0] : [0, 0, 0, 0],
    },
  };
}

function makeVectorGlyph(unicode: number, char: string): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    contours: [
      {
        id: `c_${unicode}`,
        closed: true,
        nodes: [
          { id: 'n1', x: 0, y: 0, type: 'corner' },
          { id: 'n2', x: 100, y: 0, type: 'corner' },
          { id: 'n3', x: 100, y: 100, type: 'corner' },
        ],
      },
    ],
    advanceWidth: 1000,
    lsb: 0,
  };
}

describe('navigationHelper uncompleted glyph navigation', () => {
  const hiragana = UNICODE_CATEGORIES.find((c) => c.id === 'hiragana')!;

  it('skips both vector glyphs and filled pixel-only glyphs when finding next/prev uncompleted glyph', () => {
    // 'あ' (0x3042) -> 'ぃ' / 'い' etc. Let's inspect actual first 4 entries of hiragana category:
    const a = 0x3042; // あ
    const i = 0x3044; // い
    const u = 0x3046; // う
    const e = 0x3048; // え

    // Fill every glyph between 0x3041..0x3048 except 0x3048 (not started) and 0x3046 (empty pixel grid)
    const glyphs: Record<number, GlyphData> = {
      0x3041: makeVectorGlyph(0x3041, 'ぁ'),
      [a]: makeVectorGlyph(a, 'あ'),
      0x3043: makePixelGlyph(0x3043, 'ぃ', true),
      [i]: makePixelGlyph(i, 'い', true),
      0x3045: makePixelGlyph(0x3045, 'ぅ', true),
      [u]: makePixelGlyph(u, 'う', false), // empty pixel grid -> uncompleted
      0x3047: makePixelGlyph(0x3047, 'ぇ', true),
      [e]: { unicode: e, char: 'え', name: 'uni3048', contours: [], advanceWidth: 1000, lsb: 0 },
    };

    const nextFromA = getNextUncompletedGlyphNav(a, glyphs, hiragana);
    expect(nextFromA?.unicode).toBe(u);

    const prevFromE = getPrevUncompletedGlyphNav(e, glyphs, hiragana);
    expect(prevFromE?.unicode).toBe(u);
  });
});
