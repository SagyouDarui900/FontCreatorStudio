import { describe, expect, it } from 'vitest';
import {
  deriveProjectPaltMetrics,
  deriveProjectVpalMetrics,
  computeGlyphSafeScale,
  clampUnitsPerEm,
  scaleStoredProportionalMetric,
} from './metrics';
import { FontProject, PathContour } from '../../types';

function makeProject(glyphs: FontProject['glyphs']): FontProject {
  return {
    id: 'test-project',
    name: 'Test Project',
    createdAt: 0,
    updatedAt: 0,
    metadata: {
      familyName: 'TestFont',
      styleName: 'Regular',
      designer: '',
      copyright: '',
      version: '1.0',
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      lineGap: 100,
      capHeight: 700,
      xHeight: 500,
    },
    glyphs,
  };
}

const rect: PathContour = {
  id: 'c1',
  closed: true,
  nodes: [
    { id: 'n1', x: 100, y: 100, type: 'corner' },
    { id: 'n2', x: 500, y: 100, type: 'corner' },
    { id: 'n3', x: 500, y: 600, type: 'corner' },
    { id: 'n4', x: 100, y: 600, type: 'corner' },
  ],
};

describe('deriveProjectPaltMetrics / deriveProjectVpalMetrics scaleFactor (E-H1)', () => {
  it('scales the proportional advance to the exported outline scale', () => {
    const project = makeProject({
      65: { char: 'A', name: 'A', unicode: 65, advanceWidth: 1000, lsb: 50, contours: [rect] },
    });
    // Outline 400 wide, 5% padding (50 each side): 1.0 -> 500.
    expect(deriveProjectPaltMetrics(project).map((m) => m.proportionalAdvance)).toEqual([500]);
    // The outline spans y 100..600, so the per-glyph safeScale at
    // 1.35 is min(1.35, (450-20)/350) = 1.2286, not 1.35: the outline
    // is 491 wide with scaled padding 61 each side, so 614.
    expect(deriveProjectPaltMetrics(project, 5, 1.35).map((m) => m.proportionalAdvance)).toEqual([
      614,
    ]);
    expect(deriveProjectPaltMetrics(project, 5, 1.35).map((m) => m.deltaAdvance)).toEqual([-386]);
    // Outline 500 high: 1.0 -> 600, 1.35 -> 737 with the same safeScale.
    expect(deriveProjectVpalMetrics(project).map((m) => m.proportionalAdvance)).toEqual([600]);
    expect(deriveProjectVpalMetrics(project, 5, 1.35).map((m) => m.proportionalAdvance)).toEqual([
      737,
    ]);
  });

  it('treats an invalid scaleFactor as 1.0', () => {
    const project = makeProject({
      65: { char: 'A', name: 'A', unicode: 65, advanceWidth: 1000, lsb: 50, contours: [rect] },
    });
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(deriveProjectPaltMetrics(project, 5, bad).map((m) => m.proportionalAdvance)).toEqual([
        500,
      ]);
      expect(deriveProjectVpalMetrics(project, 5, bad).map((m) => m.proportionalAdvance)).toEqual([
        600,
      ]);
    }
  });

  it('never scales the proportional advance past the advance width', () => {
    // A short outline close to the anchor (y 400..500) is not clamped
    // by the safeScale band at 10x (safeScale 8.6), so the raw scaled
    // advance would be 4300; palt only tightens within the advance.
    const shortRect: PathContour = {
      id: 'c-short',
      closed: true,
      nodes: [
        { id: 'n1', x: 100, y: 400, type: 'corner' },
        { id: 'n2', x: 500, y: 400, type: 'corner' },
        { id: 'n3', x: 500, y: 500, type: 'corner' },
        { id: 'n4', x: 100, y: 500, type: 'corner' },
      ],
    };
    const project = makeProject({
      65: { char: 'A', name: 'A', unicode: 65, advanceWidth: 1000, lsb: 50, contours: [shortRect] },
    });
    expect(deriveProjectPaltMetrics(project, 5, 10).map((m) => m.proportionalAdvance)).toEqual([
      1000,
    ]);
  });

  it('uses the per-glyph safeScale, not the full export scale, for a tall outline', () => {
    // The rect spans y 100..600: at 1.35 the safeScale is
    // min(1.35, (450-20)/350) = 1.2286, so the proportional advance
    // is 614, the same value the compiled outline actually has.
    // A short outline near the anchor gets the full 1.35 instead.
    const shortRect: PathContour = {
      id: 'c-short',
      closed: true,
      nodes: [
        { id: 'n1', x: 100, y: 400, type: 'corner' },
        { id: 'n2', x: 500, y: 400, type: 'corner' },
        { id: 'n3', x: 500, y: 500, type: 'corner' },
        { id: 'n4', x: 100, y: 500, type: 'corner' },
      ],
    };
    const tallProject = makeProject({
      65: { char: 'A', name: 'A', unicode: 65, advanceWidth: 1000, lsb: 50, contours: [rect] },
    });
    const shortProject = makeProject({
      65: { char: 'A', name: 'A', unicode: 65, advanceWidth: 1000, lsb: 50, contours: [shortRect] },
    });
    expect(deriveProjectPaltMetrics(tallProject, 5, 1.35).map((m) => m.proportionalAdvance)).toEqual([
      614,
    ]);
    // Short outline: 400 * 1.35 + 50 * 1.35 * 2 = 675.
    expect(deriveProjectPaltMetrics(shortProject, 5, 1.35).map((m) => m.proportionalAdvance)).toEqual([
      675,
    ]);
  });
});

describe('computeGlyphSafeScale / clampUnitsPerEm / scaleStoredProportionalMetric', () => {
  it('clamps the scale so the expanded outline stays in the 0.02..0.98 em band', () => {
    // Anchor 450, top clamp 20: a bbox starting at y 100 allows
    // (450-20)/350 = 1.2286 at most.
    expect(computeGlyphSafeScale({ minY: 100, maxY: 600 }, 1000, 1.35)).toBeCloseTo(1.2286, 4);
    // A bbox close to the anchor is not clamped.
    expect(computeGlyphSafeScale({ minY: 400, maxY: 500 }, 1000, 1.35)).toBe(1.35);
    // A scale of 1 or below is never raised to 1.
    expect(computeGlyphSafeScale({ minY: 100, maxY: 600 }, 1000, 0.5)).toBe(0.5);
    expect(computeGlyphSafeScale({ minY: 100, maxY: 600 }, 1000, 1)).toBe(1);
  });

  it('clamps unitsPerEm to the range compileFont uses', () => {
    expect(clampUnitsPerEm(1000)).toBe(1000);
    expect(clampUnitsPerEm(30000)).toBe(16384);
    expect(clampUnitsPerEm(10)).toBe(16);
    expect(clampUnitsPerEm(undefined)).toBe(1000);
    expect(clampUnitsPerEm(-5)).toBe(1000);
  });

  it('derives padding from the clamped UPM, not the raw metadata UPM', () => {
    const project = makeProject({
      65: { char: 'A', name: 'A', unicode: 65, advanceWidth: 10000, lsb: 50, contours: [rect] },
    });
    project.metadata.unitsPerEm = 30000;
    // Clamped UPM 16384 -> padding 819 each side: 400 + 819 * 2 = 2038.
    expect(deriveProjectPaltMetrics(project).map((m) => m.proportionalAdvance)).toEqual([2038]);
  });

  it('scales a stored metric with the given per-glyph scale and caps at the advance', () => {
    const item = {
      unicode: 65,
      char: 'A',
      originalAdvance: 1000,
      proportionalAdvance: 500,
      xPlacement: -50,
      deltaAdvance: -500,
      opticalMarginLeft: 100,
      opticalMarginRight: 400,
      enabled: true,
    };
    expect(scaleStoredProportionalMetric(item, 1.2286).proportionalAdvance).toBe(614);
    expect(scaleStoredProportionalMetric(item, 1).proportionalAdvance).toBe(500);
    expect(scaleStoredProportionalMetric(item, 10).proportionalAdvance).toBe(1000);
  });
});

describe('deriveProjectPaltMetrics / deriveProjectVpalMetrics invalid Unicode (L41)', () => {
  it('skips a glyph whose Unicode is above 0x10FFFF instead of throwing RangeError', () => {
    const project = makeProject({
      65: { char: 'A', name: 'A', unicode: 65, advanceWidth: 1000, lsb: 50, contours: [rect] },
      0x110000: { char: '', name: 'bad', unicode: 0x110000, advanceWidth: 1000, lsb: 50, contours: [rect] },
    });
    expect(() => deriveProjectPaltMetrics(project)).not.toThrow();
    expect(() => deriveProjectVpalMetrics(project)).not.toThrow();
    expect(deriveProjectPaltMetrics(project).map((m) => m.unicode)).toEqual([65]);
    expect(deriveProjectVpalMetrics(project).map((m) => m.unicode)).toEqual([65]);
  });

  it('does not throw when metadata is missing', () => {
    const project = makeProject({
      65: { char: 'A', name: 'A', unicode: 65, advanceWidth: 1000, lsb: 50, contours: [rect] },
    });
    delete (project as any).metadata;
    expect(() => deriveProjectPaltMetrics(project)).not.toThrow();
    expect(() => deriveProjectVpalMetrics(project)).not.toThrow();
  });

  it('derives palt and vpal metrics for pixel-only glyphs with empty contours', () => {
    const data = new Array(16).fill(0);
    // 2x2 center block inside a 4x4 grid (advanceWidth 1000)
    data[1 * 4 + 1] = 1;
    data[1 * 4 + 2] = 1;
    data[2 * 4 + 1] = 1;
    data[2 * 4 + 2] = 1;
    const project = makeProject({
      0x3042: {
        char: 'あ',
        name: 'uni3042',
        unicode: 0x3042,
        advanceWidth: 1000,
        lsb: 0,
        contours: [],
        pixelData: { width: 4, height: 4, data },
      },
    });
    const palt = deriveProjectPaltMetrics(project);
    const vpal = deriveProjectVpalMetrics(project);
    expect(palt).toHaveLength(1);
    expect(palt[0].proportionalAdvance).toBeLessThan(1000);
    expect(palt[0].proportionalAdvance).toBeGreaterThan(0);
    expect(vpal).toHaveLength(1);
    expect(vpal[0].proportionalAdvance).toBeLessThan(1000);
    expect(vpal[0].proportionalAdvance).toBeGreaterThan(0);
  });
});
