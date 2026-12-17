import { describe, expect, it } from 'vitest';
import { getImmutableCompletedGlyphStats } from './glyphCompletion';
import { calculateJisProgress, calculateJisProgressFromChars } from '../data/jisKanjiSets';
import { FontProject, GlyphData } from '../types';

function makeGlyph(unicode: number, char: string, hasContour: boolean, xOffset = 0): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    advanceWidth: 1000,
    lsb: 50,
    modified: hasContour,
    contours: hasContour
      ? [
          {
            id: `c-${unicode}`,
            closed: true,
            nodes: [
              { id: 'n1', x: 100 + xOffset, y: 100, type: 'corner' },
              { id: 'n2', x: 400 + xOffset, y: 100, type: 'corner' },
              { id: 'n3', x: 400 + xOffset, y: 400, type: 'corner' },
            ],
          },
        ]
      : [],
  };
}

describe('getImmutableCompletedGlyphStats & cached JIS progress', () => {
  it('preserves completed Set identities when contours of an already completed glyph change', () => {
    const glyphs1: FontProject['glyphs'] = {
      0x4e9c: makeGlyph(0x4e9c, '亜', true, 0),
      0x4e00: makeGlyph(0x4e00, '一', false, 0),
    };
    const stats1 = getImmutableCompletedGlyphStats(glyphs1);
    const jis1 = calculateJisProgressFromChars(stats1.completedChars);

    // Editing coordinates of an already completed glyph keeps the exact same Set & JIS summary
    const glyphs2: FontProject['glyphs'] = {
      ...glyphs1,
      0x4e9c: makeGlyph(0x4e9c, '亜', true, 25),
    };
    const stats2 = getImmutableCompletedGlyphStats(glyphs2);
    const jis2 = calculateJisProgressFromChars(stats2.completedChars);

    expect(stats2.completedUnicodes).toBe(stats1.completedUnicodes);
    expect(stats2.completedChars).toBe(stats1.completedChars);
    expect(jis2).toBe(jis1);
    expect(jis2.jouyou.completed).toBe(1);

    // Completing a new Jouyou kanji updates both the sets and the JIS summary
    const glyphs3: FontProject['glyphs'] = {
      ...glyphs2,
      0x4e00: makeGlyph(0x4e00, '一', true, 0),
    };
    const stats3 = getImmutableCompletedGlyphStats(glyphs3);
    const jis3 = calculateJisProgress(glyphs3);

    expect(stats3.completedUnicodes).not.toBe(stats2.completedUnicodes);
    expect(stats3.completedCount).toBe(2);
    expect(jis3.jouyou.completed).toBe(2);
  });
});
