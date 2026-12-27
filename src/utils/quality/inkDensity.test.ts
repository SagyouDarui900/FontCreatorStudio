import { describe, it, expect } from 'vitest';
import {
  analyzeProjectInkDensity,
  classifyInkCategory,
  measureContoursInkDensity,
} from './inkDensity';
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

function makeProjectWithGlyphs(glyphMap: Record<number, PathContour[]>): FontProject {
  const glyphs: FontProject['glyphs'] = {};
  for (const [k, contours] of Object.entries(glyphMap)) {
    const u = Number(k);
    glyphs[u] = {
      unicode: u,
      char: String.fromCodePoint(u),
      name: `u${u.toString(16)}`,
      advanceWidth: 1000,
      lsb: 0,
      contours,
      updatedAt: 1,
    };
  }
  return {
    id: 'test-ink',
    name: 'InkTest',
    metadata: {
      familyName: 'InkTest',
      styleName: 'Regular',
      version: '1.0',
      unitsPerEm: 1000,
      ascender: 880,
      descender: -120,
      lineGap: 0,
      capHeight: 720,
      xHeight: 500,
      copyright: '',
      designer: '',
    },
    glyphs,
    kerning: {},
    createdAt: 1,
    updatedAt: 1,
  };
}

describe('inkDensity', () => {
  it('classifies script categories accurately', () => {
    expect(classifyInkCategory('あ'.codePointAt(0)!)).toBe('hiragana');
    expect(classifyInkCategory('ア'.codePointAt(0)!)).toBe('katakana');
    expect(classifyInkCategory('永'.codePointAt(0)!)).toBe('kanji');
    expect(classifyInkCategory('A'.codePointAt(0)!)).toBe('latin');
    expect(classifyInkCategory('5'.codePointAt(0)!)).toBe('digit');
    expect(classifyInkCategory('。'.codePointAt(0)!)).toBe('punctuation');
    expect(classifyInkCategory(0x309b)).toBe('punctuation');
    expect(classifyInkCategory(0x309c)).toBe('punctuation');
  });

  it('measures ink ratio deterministically with nonzero winding', () => {
    const res = measureContoursInkDensity([makeRect(100, 100, 500, 500)], 1000, 48);
    expect(res.emInkRatio).toBeGreaterThan(0.22);
    expect(res.emInkRatio).toBeLessThan(0.28);
    expect(res.bboxInkRatio).toBeGreaterThan(0.95);
    expect(res.estimatedStrokeWidth).toBeGreaterThan(0);
  });

  it('flags dark and light outliers relative to category median', () => {
    const project = makeProjectWithGlyphs({
      ['あ'.codePointAt(0)!]: [makeRect(200, 200, 300, 300)], // 0.09
      ['い'.codePointAt(0)!]: [makeRect(200, 200, 310, 310)], // ~0.096
      ['う'.codePointAt(0)!]: [makeRect(200, 200, 300, 300)], // 0.09
      ['え'.codePointAt(0)!]: [makeRect(100, 100, 700, 700)], // 0.49 => tooDark
      ['お'.codePointAt(0)!]: [makeRect(400, 400, 100, 100)], // 0.01 => tooLight
    });

    const report = analyzeProjectInkDensity(project, { thresholdPercent: 25, gridSize: 40 });
    expect(report.totalAnalyzed).toBe(5);
    expect(report.darkCount).toBe(1);
    expect(report.lightCount).toBe(1);
    const eItem = report.items.find((i) => i.char === 'え');
    const oItem = report.items.find((i) => i.char === 'お');
    expect(eItem?.status).toBe('tooDark');
    expect(eItem!.suggestedWeightDelta).toBeLessThan(0);
    expect(oItem?.status).toBe('tooLight');
    expect(oItem!.suggestedWeightDelta).toBeGreaterThan(0);
  });
});
