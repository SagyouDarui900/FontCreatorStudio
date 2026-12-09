import { describe, expect, it } from 'vitest';
import { GlyphData, PathContour } from '../types';
import { measureOpticalPairGap, scanAutoKerningCandidates } from './autoKerningScanner';

function rectContour(id: string, minX: number, minY: number, maxX: number, maxY: number): PathContour {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}-1`, x: minX, y: minY, handleIn: null, handleOut: null, type: 'corner' },
      { id: `${id}-2`, x: maxX, y: minY, handleIn: null, handleOut: null, type: 'corner' },
      { id: `${id}-3`, x: maxX, y: maxY, handleIn: null, handleOut: null, type: 'corner' },
      { id: `${id}-4`, x: minX, y: maxY, handleIn: null, handleOut: null, type: 'corner' },
    ],
  };
}

function makeGlyph(
  unicode: number,
  char: string,
  contours: PathContour[],
  advanceWidth = 1000
): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    advanceWidth,
    lsb: 50,
    contours,
  };
}

describe('autoKerningScanner', () => {
  it('measures scanline optical gap accurately including overlapping collision pairs', () => {
    const left = [rectContour('l', 100, 100, 620, 700)];
    const right = [rectContour('r', 20, 100, 400, 700)];
    // At advanceWidth=550, right begins at 550+20=570 while left ends at 620 -> overlap -50
    const measured = measureOpticalPairGap(left, right, 550, 16);
    expect(measured).not.toBeNull();
    expect(Math.round(measured!.minGap)).toBe(-50);
  });

  it('detects collision pairs and too-wide pairs and sorts collisions first', () => {
    const glyphs: Record<number, GlyphData> = {
      // A collides into V: A ends at 650, advanceWidth 600, V starts at 10 -> rawMinGap = -40
      0x41: makeGlyph(0x41, 'A', [rectContour('a', 50, 100, 650, 800)], 600),
      0x56: makeGlyph(0x56, 'V', [rectContour('v', 10, 100, 500, 800)], 600),
      // T + o has wide gap: T ends at 450, advanceWidth 700, o starts at 200 -> rawMinGap = 450
      0x54: makeGlyph(0x54, 'T', [rectContour('t', 50, 100, 450, 800)], 700),
      0x6f: makeGlyph(0x6f, 'o', [rectContour('o', 200, 400, 550, 800)], 650),
    };

    const candidates = scanAutoKerningCandidates(glyphs, 1000, new Map(), {});
    const av = candidates.find((c) => c.leftChar === 'A' && c.rightChar === 'V');
    const to = candidates.find((c) => c.leftChar === 'T' && c.rightChar === 'o');

    expect(av).toBeDefined();
    expect(av!.issue).toBe('collision');
    expect(av!.rawMinGap).toBe(-40);
    // targetMinGap = 60 -> 60 - (-40) = +100
    expect(av!.suggestedKern).toBe(100);

    expect(to).toBeDefined();
    expect(to!.issue).toBe('too_wide');
    expect(to!.rawMinGap).toBe(450);
    // suggestedKern is negative to tighten wide gap (clamped at -350)
    expect(to!.suggestedKern).toBe(-350);

    // Collision issue precedes non-collision issue
    expect(candidates.indexOf(av!)).toBeLessThan(candidates.indexOf(to!));
  });

  it('formats comma pairs safely as U+002C,U+0041 and accounts for existing kerning', () => {
    const glyphs: Record<number, GlyphData> = {
      0x2c: makeGlyph(0x2c, ',', [rectContour('comma', 50, 650, 200, 820)], 500),
      0x41: makeGlyph(0x41, 'A', [rectContour('a', 150, 100, 550, 800)], 650),
    };
    const existingMap = new Map<string, number>([[`${0x2c}:${0x41}`, -100]]);
    const candidates = scanAutoKerningCandidates(
      glyphs,
      1000,
      existingMap,
      { 'U+002C,U+0041': -100 },
      { targetMinGapRatio: 0.06, minSuggestedAbsUnits: 20 }
    );
    const commaA = candidates.find((c) => c.leftCode === 0x2c && c.rightCode === 0x41);
    expect(commaA).toBeDefined();
    expect(commaA!.pairKey).toBe('U+002C,U+0041');
    expect(commaA!.isRegistered).toBe(true);
    expect(commaA!.existingKern).toBe(-100);
    expect(commaA!.rawMinGap).toBe(450);
    expect(commaA!.currentMinGap).toBe(350);
  });

  it('excludes pairs below minSuggestedAbsUnits unless currently colliding', () => {
    const glyphs: Record<number, GlyphData> = {
      // rawMinGap = 600 - 610 + 70 = 60, exact match for 0.06 * 1000 = 60
      0x41: makeGlyph(0x41, 'A', [rectContour('a', 50, 100, 610, 800)], 600),
      0x56: makeGlyph(0x56, 'V', [rectContour('v', 70, 100, 500, 800)], 600),
    };
    const candidates = scanAutoKerningCandidates(glyphs, 1000, new Map(), {}, {
      targetMinGapRatio: 0.06,
      minSuggestedAbsUnits: 20,
    });
    const av = candidates.find((c) => c.leftChar === 'A' && c.rightChar === 'V');
    expect(av).toBeUndefined();
  });
});
