import { describe, it, expect } from 'vitest';
import {
  buildMergedFontProject,
  classifyMergeRange,
  computeFontMergePreview,
  DEFAULT_MERGE_RANGES,
} from './fontMerge';
import type { FontProject, PathContour } from '../../types';

function makeRect(x: number, y: number, w: number, h: number, id = 'r'): PathContour {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}-0`, x, y, type: 'corner' },
      { id: `${id}-1`, x: x + w, y, type: 'corner' },
      { id: `${id}-2`, x: x + w, y: y + h, type: 'corner' },
      { id: `${id}-3`, x, y: y + h, type: 'corner' },
    ],
  };
}

function makeProject(
  name: string,
  upm: number,
  glyphEntries: Array<{ char: string; w: number; advanceWidth?: number }>,
  kerning: Record<string, number> = {}
): FontProject {
  const glyphs: FontProject['glyphs'] = {};
  for (const e of glyphEntries) {
    const u = e.char.codePointAt(0)!;
    glyphs[u] = {
      unicode: u,
      char: e.char,
      name: `u${u.toString(16)}`,
      advanceWidth: e.advanceWidth ?? upm,
      lsb: 0,
      contours: [makeRect(0, 0, e.w, e.w, `${name}-${u}`)],
      updatedAt: 1,
    };
  }
  return {
    id: name,
    name,
    metadata: {
      familyName: name,
      styleName: 'Regular',
      version: '1.0',
      unitsPerEm: upm,
      ascender: Math.round(upm * 0.88),
      descender: -Math.round(upm * 0.12),
      lineGap: 0,
      capHeight: Math.round(upm * 0.72),
      xHeight: Math.round(upm * 0.5),
      copyright: '',
      designer: '',
    },
    glyphs,
    kerning,
    createdAt: 1,
    updatedAt: 1,
  };
}

describe('fontMerge', () => {
  it('classifies hiragana, latin, and joyo kanji ranges', () => {
    expect(classifyMergeRange('あ'.codePointAt(0)!)).toBe('hiragana');
    expect(classifyMergeRange('A'.codePointAt(0)!)).toBe('latin');
    expect(classifyMergeRange('永'.codePointAt(0)!)).toBe('joyo');
  });

  it('keeps base glyphs in preferBase mode and replaces them in preferSecondary mode', () => {
    const base = makeProject('Base', 1000, [
      { char: 'あ', w: 500 },
      { char: '永', w: 400 },
    ]);
    const secondary = makeProject('Secondary', 1000, [
      { char: 'あ', w: 800 },
      { char: '永', w: 700 },
      { char: '国', w: 750 },
    ]);

    const ranges = { ...DEFAULT_MERGE_RANGES, hiragana: false, joyo: true };
    const previewBase = computeFontMergePreview(base, secondary, {
      conflictMode: 'preferBase',
      selectedRanges: ranges,
    });
    expect(previewBase.keptBaseCount).toBe(2);
    expect(previewBase.addedFromSecondaryCount).toBe(1);
    expect(previewBase.replacedBySecondaryCount).toBe(0);
    expect(previewBase.totalOutputCount).toBe(3);

    const previewSec = computeFontMergePreview(base, secondary, {
      conflictMode: 'preferSecondary',
      selectedRanges: ranges,
    });
    expect(previewSec.keptBaseCount).toBe(1);
    expect(previewSec.addedFromSecondaryCount).toBe(1);
    expect(previewSec.replacedBySecondaryCount).toBe(1);
  });

  it('scales secondary contours and advanceWidth when UPM differs', () => {
    const base = makeProject('Base', 1000, [{ char: 'あ', w: 500 }]);
    const secondary = makeProject('Sec2000', 2000, [{ char: '国', w: 1000, advanceWidth: 1600 }]);

    const { project: merged, mergedUnicodes } = buildMergedFontProject(base, secondary, {
      conflictMode: 'preferBase',
      selectedRanges: { ...DEFAULT_MERGE_RANGES, joyo: true },
      secondaryScale: 1.0,
      secondaryOffsetY: 0,
      scaleAdvanceWidth: true,
      mergeKerning: true,
      outputFamilyName: 'Composite Test',
    });

    expect(mergedUnicodes).toEqual(['国'.codePointAt(0)!]);
    expect(merged.metadata.familyName).toBe('Composite Test');
    const g = merged.glyphs['国'.codePointAt(0)!];
    expect(g).toBeDefined();
    expect(g.advanceWidth).toBe(800);
    const xs = g.contours![0].nodes.map((n) => n.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(500, 0);
    expect(g.lsb).toBe(Math.round(Math.min(...xs)));
  });

  it('does not overwrite untouched base-only kerning pairs during merge', () => {
    const base = makeProject(
      'Base',
      1000,
      [
        { char: 'あ', w: 500 },
        { char: 'い', w: 500 },
      ],
      { 'あ,い': -25 }
    );
    const secondary = makeProject(
      'Sec',
      1000,
      [
        { char: 'あ', w: 500 },
        { char: 'い', w: 500 },
        { char: '国', w: 600 },
      ],
      { 'あ,い': -90, 'あ,国': -40 }
    );

    const { project: merged } = buildMergedFontProject(base, secondary, {
      conflictMode: 'preferSecondary',
      selectedRanges: { ...DEFAULT_MERGE_RANGES, hiragana: false, joyo: true },
      secondaryScale: 1.0,
      secondaryOffsetY: 0,
      scaleAdvanceWidth: true,
      mergeKerning: true,
    });

    expect(merged.kerning?.['あ,い']).toBe(-25);
    expect(merged.kerning?.['あ,国']).toBe(-40);
  });

  it('does not replace locked base glyphs in preferSecondary mode', () => {
    const base = makeProject('Base', 1000, [
      { char: '永', w: 400 },
      { char: '国', w: 400 },
    ]);
    base.glyphs['永'.codePointAt(0)!].locked = true;

    const secondary = makeProject('Sec', 1000, [
      { char: '永', w: 900 },
      { char: '国', w: 900 },
    ]);

    const ranges = { ...DEFAULT_MERGE_RANGES, joyo: true };
    const preview = computeFontMergePreview(base, secondary, {
      conflictMode: 'preferSecondary',
      selectedRanges: ranges,
    });
    expect(preview.keptBaseCount).toBe(1);
    expect(preview.replacedBySecondaryCount).toBe(1);
    expect(preview.skippedSecondaryCount).toBe(1);
    expect(preview.sourceByUnicode.get('永'.codePointAt(0)!)).toBe('base');
    expect(preview.sourceByUnicode.get('国'.codePointAt(0)!)).toBe('secondary');

    const { project: merged, mergedUnicodes } = buildMergedFontProject(base, secondary, {
      conflictMode: 'preferSecondary',
      selectedRanges: ranges,
      secondaryScale: 1.0,
      secondaryOffsetY: 0,
      scaleAdvanceWidth: true,
      mergeKerning: false,
    });
    expect(mergedUnicodes).toEqual(['国'.codePointAt(0)!]);
    const lockedXs = merged.glyphs['永'.codePointAt(0)!].contours![0].nodes.map((n) => n.x);
    expect(Math.max(...lockedXs) - Math.min(...lockedXs)).toBe(400);
  });

  it('parses U+XXXX,U+YYYY and decimal underscore kerning keys and skips malformed or empty-glyph pairs', () => {
    const base = makeProject('Base', 1000, [{ char: 'A', w: 500 }]);
    const vCode = 'V'.codePointAt(0)!;
    // Empty placeholder glyph for 'W'
    const wCode = 'W'.codePointAt(0)!;
    base.glyphs[wCode] = {
      unicode: wCode,
      char: 'W',
      name: 'W',
      advanceWidth: 500,
      lsb: 0,
      contours: [],
      updatedAt: 1,
    };

    const secondary = makeProject(
      'Sec',
      1000,
      [
        { char: 'A', w: 500 },
        { char: 'V', w: 500 },
      ],
      {
        'U+0041,U+0056': -60,
        [`${vCode}_65`]: -35,
        'U+0041,U+0057': -50,
        ',,A': -20,
      }
    );

    const { project: merged } = buildMergedFontProject(base, secondary, {
      conflictMode: 'preferBase',
      selectedRanges: { ...DEFAULT_MERGE_RANGES, latin: true },
      secondaryScale: 1.0,
      secondaryOffsetY: 0,
      scaleAdvanceWidth: true,
      mergeKerning: true,
    });

    expect(merged.kerning?.['U+0041,U+0056']).toBe(-60);
    expect(merged.kerning?.[`${vCode}_65`]).toBe(-35);
    expect(merged.kerning?.['U+0041,U+0057']).toBeUndefined();
    expect(merged.kerning?.[',,A']).toBeUndefined();
  });
});
