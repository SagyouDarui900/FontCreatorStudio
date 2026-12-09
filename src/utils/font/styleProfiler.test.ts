import { describe, expect, it } from 'vitest';
import { GlyphData, PathContour } from '../../types';
import { analyzeProjectWritingStyle } from './styleProfiler';

function rect(id: string, minX: number, minY: number, maxX: number, maxY: number): PathContour {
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

function makeFrameGlyph(
  unicode: number,
  char: string,
  outerMin: number,
  outerMax: number,
  strokeWidth: number
): GlyphData {
  // Hollow square frame of exact thickness `strokeWidth`:
  // Area A = S^2 - (S - 2W)^2, Perimeter L = 4S + 4(S - 2W) => 2A / L = W
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    advanceWidth: 1000,
    lsb: outerMin,
    contours: [
      rect(`${unicode}-outer`, outerMin, outerMin, outerMax, outerMax),
      rect(
        `${unicode}-inner`,
        outerMin + strokeWidth,
        outerMin + strokeWidth,
        outerMax - strokeWidth,
        outerMax - strokeWidth
      ),
    ],
  };
}

describe('styleProfiler', () => {
  it('returns null when no completed glyphs exist', () => {
    expect(analyzeProjectWritingStyle({}, 1000)).toBeNull();
  });

  it('extracts stroke width via W ≈ 2A/L and separate Kana/Kanji face ratios accurately', () => {
    const glyphs: Record<number, GlyphData> = {
      // Kana 76% box (120..880 -> 760px) with strokeWidth 28
      ['あ'.codePointAt(0)!]: makeFrameGlyph('あ'.codePointAt(0)!, 'あ', 120, 880, 28),
      ['か'.codePointAt(0)!]: makeFrameGlyph('か'.codePointAt(0)!, 'か', 120, 880, 28),
      // Kanji 86% box (70..930 -> 860px) with strokeWidth 28
      ['漢'.codePointAt(0)!]: makeFrameGlyph('漢'.codePointAt(0)!, '漢', 70, 930, 28),
      ['字'.codePointAt(0)!]: makeFrameGlyph('字'.codePointAt(0)!, '字', 70, 930, 28),
    };

    const profile = analyzeProjectWritingStyle(glyphs, 1000);
    expect(profile).not.toBeNull();
    expect(profile!.analyzedGlyphCount).toBe(4);
    expect(profile!.kanaGlyphCount).toBe(2);
    expect(profile!.kanjiGlyphCount).toBe(2);
    expect(profile!.avgStrokeWidthPx).toBe(28);
    expect(profile!.recommendedBrushWidth).toBe(28);
    expect(profile!.kanaFaceRatioPct).toBe(76);
    expect(profile!.kanjiFaceRatioPct).toBe(86);
    expect(profile!.recommendedKanaFrameRatio).toBe(0.76);
    expect(profile!.recommendedKanjiFrameRatio).toBe(0.86);
    expect(profile!.avgInkDensityPct).toBeGreaterThan(5);
  });
});
