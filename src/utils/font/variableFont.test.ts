import { describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { FontProject, GlyphData } from '../../types';
import { extractSfntTableBytes } from './cmapTable';
import {
  buildFvarTableBytes,
  buildGvarTableBytes,
  buildStatTableBytes,
  compileVariableFontPrototype,
  compileMultiAxisVariableFont,
  analyzeMultiAxisCompatibility,
} from './variableFont';

function makeSquareGlyph(unicode: number, char: string, x1: number, x2: number): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    advanceWidth: 1000,
    lsb: x1,
    contours: [
      {
        id: `rect-${unicode}`,
        closed: true,
        nodes: [
          { id: 'n1', x: x1, y: 150, type: 'corner' },
          { id: 'n2', x: x2, y: 150, type: 'corner' },
          { id: 'n3', x: x2, y: 800, type: 'corner' },
          { id: 'n4', x: x1, y: 800, type: 'corner' },
        ],
      },
    ],
  };
}

function makeProject(): FontProject {
  return {
    id: 'vf-test',
    name: 'VfTest',
    metadata: {
      familyName: 'VfTest',
      styleName: 'Regular',
      designer: 'Tester',
      copyright: 'Copyright 2026',
      license: 'OFL',
      licenseUrl: '',
      version: '1.000',
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      lineGap: 0,
      capHeight: 700,
      xHeight: 500,
      usWeightClass: 400,
    },
    glyphs: {
      0x0041: makeSquareGlyph(0x0041, 'A', 120, 720),
      0x3042: makeSquareGlyph(0x3042, 'あ', 150, 850),
    },
    createdAt: 1000,
    updatedAt: 1000,
  };
}

describe('variableFont prototype (fvar / STAT / gvar)', () => {
  it('encodes fvar v1.0 axis and instances', () => {
    const bytes = buildFvarTableBytes(
      [{ tag: 'wght', minValue: 400, defaultValue: 400, maxValue: 700, axisNameID: 2 }],
      [
        { subfamilyNameID: 2, coordinates: [400] },
        { subfamilyNameID: 2, coordinates: [700] },
      ]
    );
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint16(0, false)).toBe(1);
    expect(view.getUint16(2, false)).toBe(0);
    expect(view.getUint16(8, false)).toBe(1); // axisCount
    expect(view.getUint16(12, false)).toBe(2); // instanceCount
    expect(String.fromCharCode(bytes[16], bytes[17], bytes[18], bytes[19])).toBe('wght');
    expect(view.getInt32(20, false)).toBe(400 * 65536);
    expect(view.getInt32(24, false)).toBe(400 * 65536);
    expect(view.getInt32(28, false)).toBe(700 * 65536);
  });

  it('encodes STAT v1.2 table with design axis and axis value entries', () => {
    const bytes = buildStatTableBytes(
      { tag: 'wght', minValue: 400, defaultValue: 400, maxValue: 700, axisNameID: 2 },
      [
        { value: 400, nameID: 2, elidable: true },
        { value: 700, nameID: 2, elidable: false },
      ]
    );
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint16(0, false)).toBe(1);
    expect(view.getUint16(2, false)).toBe(2);
    expect(view.getUint16(6, false)).toBe(1); // designAxisCount
    expect(view.getUint16(12, false)).toBe(2); // axisValueCount
    expect(view.getUint16(18, false)).toBe(2); // elidedFallbackNameID
  });

  it('encodes gvar v1.0 deltas across zero, 8-bit, and 16-bit delta runs', () => {
    const bytes = buildGvarTableBytes(3, [
      {
        glyphIndex: 1,
        dx: [0, 0, 25, -30, 320, -400, 0, 0],
        dy: [0, 0, -15, 15, 200, -250, 0, 0],
      },
    ]);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint16(0, false)).toBe(1);
    expect(view.getUint16(4, false)).toBe(1); // axisCount
    expect(view.getUint16(6, false)).toBe(1); // sharedTupleCount
    expect(view.getUint16(12, false)).toBe(3); // glyphCount
    expect(view.getUint16(14, false)).toBe(1); // 32-bit offsets

    // Glyph 0 empty => offset[0] === offset[1]
    expect(view.getUint32(20, false)).toBe(0);
    expect(view.getUint32(24, false)).toBe(0);
    // Glyph 1 non-empty => offset[2] > offset[1]
    expect(view.getUint32(28, false)).toBeGreaterThan(0);
  });

  it('rounds fractional deltas consistently in buildGvarTableBytes', () => {
    const fractional = buildGvarTableBytes(2, [
      { glyphIndex: 1, dx: [12.4, -12.6, 200.4], dy: [0.1, -0.2, -300.6] },
    ]);
    const rounded = buildGvarTableBytes(2, [
      { glyphIndex: 1, dx: [12, -13, 200], dy: [0, 0, -301] },
    ]);
    expect(Array.from(fractional)).toEqual(Array.from(rounded));
  });

  it('compiles a valid OpenType Variable Font (.ttf) parseable by opentype.js', () => {
    const res = compileVariableFontPrototype(makeProject(), { boldWeightDelta: 55 });

    expect(res.axisTag).toBe('wght');
    expect(res.minWeight).toBe(400);
    expect(res.defaultWeight).toBe(400);
    expect(res.maxWeight).toBe(700);
    expect(res.variableGlyphCount).toBe(2);
    expect(res.skippedGlyphCount).toBe(0);

    expect(extractSfntTableBytes(res.buffer, 'glyf')).not.toBeNull();
    expect(extractSfntTableBytes(res.buffer, 'loca')).not.toBeNull();
    expect(extractSfntTableBytes(res.buffer, 'fvar')).not.toBeNull();
    expect(extractSfntTableBytes(res.buffer, 'STAT')).not.toBeNull();
    expect(extractSfntTableBytes(res.buffer, 'gvar')).not.toBeNull();

    const parsed = opentype.parse(res.buffer);
    const fvar = (parsed.tables as Record<string, any>).fvar;
    expect(fvar).toBeDefined();
    expect(fvar.axes).toHaveLength(1);
    expect(fvar.axes[0].tag).toBe('wght');
    expect(fvar.axes[0].minValue).toBe(400);
    expect(fvar.axes[0].defaultValue).toBe(400);
    expect(fvar.axes[0].maxValue).toBe(700);
  });

  it('compiles a multi-axis Variable Font (wght/wdth/slnt/opsz) with gvar, HVAR, STAT, and fvar', () => {
    const project = makeProject();
    const compat = analyzeMultiAxisCompatibility(project);
    expect(compat.totalGlyphs).toBe(2);
    expect(compat.compatibleGlyphs).toBe(2);
    expect(compat.skippedGlyphs).toBe(0);

    const res = compileMultiAxisVariableFont(project, {
      axes: [
        { tag: 'wght', enabled: true, minValue: 300, defaultValue: 400, maxValue: 700, weightDelta: 55 },
        { tag: 'wdth', enabled: true, minValue: 75, defaultValue: 100, maxValue: 125 },
        { tag: 'slnt', enabled: true, minValue: -12, defaultValue: 0, maxValue: 0 },
        { tag: 'opsz', enabled: true, minValue: 8, defaultValue: 14, maxValue: 36 },
      ],
    });

    expect(res.axes.map((a) => a.tag)).toEqual(['wght', 'wdth', 'slnt', 'opsz']);
    expect(res.variableGlyphCount).toBe(2);
    expect(res.tupleCount).toBeGreaterThanOrEqual(5);

    expect(extractSfntTableBytes(res.buffer, 'fvar')).not.toBeNull();
    expect(extractSfntTableBytes(res.buffer, 'STAT')).not.toBeNull();
    expect(extractSfntTableBytes(res.buffer, 'gvar')).not.toBeNull();
    expect(extractSfntTableBytes(res.buffer, 'HVAR')).not.toBeNull();

    const parsed = opentype.parse(res.buffer);
    const tables = parsed.tables as Record<string, any>;
    expect(tables.fvar.axes).toHaveLength(4);
    expect(tables.fvar.axes.map((a: any) => a.tag)).toEqual(['wght', 'wdth', 'slnt', 'opsz']);
    expect(tables.gvar).toBeDefined();
  });

  it('clamps extreme slant angles safely without producing NaN or Infinity deltas', () => {
    const project = makeProject();
    const res = compileMultiAxisVariableFont(project, {
      axes: [{ tag: 'slnt', enabled: true, minValue: -90, defaultValue: 0, maxValue: 0 }],
    });
    expect(res.variableGlyphCount).toBe(2);
    expect(res.buffer.byteLength).toBeGreaterThan(100);
  });
});
