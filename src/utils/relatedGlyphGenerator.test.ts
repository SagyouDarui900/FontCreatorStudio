import { describe, expect, it } from 'vitest';
import { GlyphData, PathContour } from '../types';
import {
  generateSelectedRelatedGlyphs,
  scanMissingRelatedGlyphs,
} from './relatedGlyphGenerator';

function rectContour(id: string): PathContour {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}-1`, x: 200, y: 200, handleIn: null, handleOut: null, type: 'corner' },
      { id: `${id}-2`, x: 750, y: 200, handleIn: null, handleOut: null, type: 'corner' },
      { id: `${id}-3`, x: 750, y: 800, handleIn: null, handleOut: null, type: 'corner' },
      { id: `${id}-4`, x: 200, y: 800, handleIn: null, handleOut: null, type: 'corner' },
    ],
  };
}

function makeGlyph(unicode: number, char: string, locked = false): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    advanceWidth: 1000,
    lsb: 50,
    locked,
    contours: [rectContour(`c-${unicode}`)],
  };
}

describe('relatedGlyphGenerator', () => {
  it('scans missing dakuten, handakuten, and small kana while counting locked skipped targets', () => {
    const kaCode = 'か'.codePointAt(0)!;
    const gaCode = 'が'.codePointAt(0)!;
    const haCode = 'は'.codePointAt(0)!;
    const baCode = 'ば'.codePointAt(0)!;
    const tsuCode = 'つ'.codePointAt(0)!;

    const glyphs: Record<number, GlyphData> = {
      [kaCode]: makeGlyph(kaCode, 'か'),
      [haCode]: makeGlyph(haCode, 'は'),
      // Existing locked empty or completed target: locked=true skipped
      [baCode]: {
        unicode: baCode,
        char: 'ば',
        name: 'uni3070',
        advanceWidth: 1000,
        lsb: 50,
        locked: true,
        contours: [],
      },
      [tsuCode]: makeGlyph(tsuCode, 'つ'),
    };

    const result = scanMissingRelatedGlyphs(glyphs);
    expect(result.lockedSkippedCount).toBe(1);
    const targetChars = result.candidates.map((c) => c.targetChar);
    expect(targetChars).toContain('が');
    expect(targetChars).toContain('ぱ');
    expect(targetChars).toContain('っ');
    expect(targetChars).toContain('づ');
    expect(targetChars).toContain('ゕ');
    expect(targetChars).not.toContain('ば');

    // Once が is completed, it disappears from missing candidates
    glyphs[gaCode] = makeGlyph(gaCode, 'が');
    const result2 = scanMissingRelatedGlyphs(glyphs);
    expect(result2.candidates.map((c) => c.targetChar)).not.toContain('が');
  });

  it('generates only selected targets and preserves unselected missing ones', () => {
    const haCode = 'は'.codePointAt(0)!;
    const tsuCode = 'つ'.codePointAt(0)!;
    const glyphs: Record<number, GlyphData> = {
      [haCode]: makeGlyph(haCode, 'は'),
      [tsuCode]: makeGlyph(tsuCode, 'つ'),
    };

    const { candidates } = scanMissingRelatedGlyphs(glyphs);
    const chosen = candidates.filter((c) => c.targetChar === 'ぱ' || c.targetChar === 'っ');
    const { updatedGlyphs, changedUnicodes } = generateSelectedRelatedGlyphs(glyphs, chosen, {
      unitsPerEm: 1000,
    });

    expect(changedUnicodes).toEqual(['ぱ'.codePointAt(0)!, 'っ'.codePointAt(0)!]);
    expect(updatedGlyphs['ぱ'.codePointAt(0)!]?.contours.length).toBeGreaterThan(1);
    expect(updatedGlyphs['っ'.codePointAt(0)!]?.contours.length).toBe(1);
    // Unselected missing glyphs remain absent
    expect(updatedGlyphs['ば'.codePointAt(0)!]).toBeUndefined();
    expect(updatedGlyphs['づ'.codePointAt(0)!]).toBeUndefined();
  });
});
