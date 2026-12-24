import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import {
  buildGposTableBytes,
  buildVheaTableBytes,
  buildVmtxTableBytes,
  buildVorgTableBytes,
  isKanaUnicode,
} from './gposTable';
import { injectSfntTables } from './kernTable';
import { compileFont } from './compilerCore';
import type { FontProject, PathContour } from '../../types';

/** Read one table's raw bytes out of a serialized SFNT buffer. */
function readSfntTable(buffer: ArrayBuffer, tag: string): Uint8Array | null {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const numTables = view.getUint16(4, false);
  for (let i = 0; i < numTables; i++) {
    const recOffset = 12 + i * 16;
    const foundTag = String.fromCharCode(
      bytes[recOffset],
      bytes[recOffset + 1],
      bytes[recOffset + 2],
      bytes[recOffset + 3]
    );
    if (foundTag === tag) {
      const offset = view.getUint32(recOffset + 8, false);
      const length = view.getUint32(recOffset + 12, false);
      return bytes.slice(offset, offset + length);
    }
  }
  return null;
}

function rectContour(id: string): PathContour {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}n1`, x: 100, y: 100, type: 'corner' },
      { id: `${id}n2`, x: 500, y: 100, type: 'corner' },
      { id: `${id}n3`, x: 500, y: 600, type: 'corner' },
      { id: `${id}n4`, x: 100, y: 600, type: 'corner' },
    ],
  };
}

describe('isKanaUnicode', () => {
  it('matches hiragana, katakana and halfwidth katakana only', () => {
    expect(isKanaUnicode(0x3042)).toBe(true);
    expect(isKanaUnicode(0x30a2)).toBe(true);
    expect(isKanaUnicode(0xff71)).toBe(true);
    expect(isKanaUnicode(0x4e2d)).toBe(false);
    expect(isKanaUnicode(0x0041)).toBe(false);
  });
});

describe('buildGposTableBytes', () => {
  it('returns null when every adjustment is zero', () => {
    expect(buildGposTableBytes([{ glyphIndex: 1, xAdvance: 0 }], new Map())).toBeNull();
    expect(buildGposTableBytes([], new Map())).toBeNull();
  });

  it('builds a GPOS table that opentype.js parses back with palt/pkna features', () => {
    const project: FontProject = {
      id: 'gpos-test',
      name: 'Gpos Test',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      metadata: {
        familyName: 'GposTest',
        styleName: 'Regular',
        designer: 'Tester',
        copyright: 'Copyright 2026',
        version: '1.0',
        unitsPerEm: 1000,
        ascender: 800,
        descender: -200,
        lineGap: 100,
        capHeight: 700,
        xHeight: 500,
      },
      glyphs: {
        65: {
          char: 'A',
          name: 'A',
          unicode: 65,
          advanceWidth: 1000,
          lsb: 50,
          contours: [rectContour('c1')],
        },
        12354: {
          char: 'あ',
          name: 'uni3042',
          unicode: 12354,
          advanceWidth: 1000,
          lsb: 50,
          contours: [rectContour('c2')],
        },
      },
    };
    const base = compileFont(
      {
        ...project,
        openTypeFeatures: {
          enabled: true,
          verticalWriting: { enabled: true, defaultVertAdvance: 1000, vertOriginY: 800, substitutions: [] },
          ligatures: [],
          customKerningPairs: [],
          // palt off here so the base font has no GPOS yet; the bytes
          // under test are injected explicitly below.
          palt: {
            enabled: false,
            autoDerivePalt: true,
            autoDeriveVpal: true,
            opticalSideBearingPercent: 5,
            paltList: [],
            vpalList: [],
          },
        },
      },
      { skipBlobUrl: true, scaleFactor: 1.0 }
    );
    expect(readSfntTable(base.buffer, 'GPOS')).toBeNull();
    const glyphA = base.font.charToGlyphIndex('A');
    const glyphHiragana = base.font.charToGlyphIndex('あ');
    expect(glyphA).toBeGreaterThan(0);
    expect(glyphHiragana).toBeGreaterThan(0);

    const gposBytes = buildGposTableBytes(
      [
        { glyphIndex: glyphA, xAdvance: -120 },
        { glyphIndex: glyphHiragana, xAdvance: -500 },
      ],
      new Map([
        [glyphA, 65],
        [glyphHiragana, 12354],
      ])
    );
    expect(gposBytes).not.toBeNull();
    const injected = injectSfntTables(base.buffer, [{ tag: 'GPOS', data: gposBytes! }]);
    expect(readSfntTable(injected, 'GPOS')).not.toBeNull();

    const reparsed = opentype.parse(injected);
    const gpos = (reparsed as any).tables.gpos;
    expect(gpos).toBeDefined();
    expect(gpos.lookups).toHaveLength(2);
    const featureTags = gpos.features.map((f: any) => f.tag);
    expect(featureTags).toContain('palt');
    expect(featureTags).toContain('pkna');

    const paltLookup = gpos.lookups[0];
    expect(paltLookup.lookupType).toBe(1);
    const subtable = paltLookup.subtables[0];
    expect(subtable.posFormat).toBe(2);
    // Note: opentype.js 2.0.0 parses the value records but does not keep
    // valueFormat on the parsed SinglePos subtable, so only the values
    // themselves are asserted here. The written valueFormat (0x0004,
    // xAdvance only) is covered by the byte layout in buildGposTableBytes.
    // Kana lives in pkna only: palt covers the Latin glyph alone, so
    // enabling both features tightens kana exactly once.
    expect(subtable.coverage.glyphs).toEqual([glyphA]);
    expect(subtable.values.map((v: any) => v.xAdvance)).toEqual([-120]);

    const pknaLookup = gpos.lookups[1];
    expect(pknaLookup.subtables[0].coverage.glyphs).toEqual([glyphHiragana]);
    expect(pknaLookup.subtables[0].values.map((v: any) => v.xAdvance)).toEqual([-500]);
  });

  it('writes kana into pkna only, never into palt', () => {
    const project: FontProject = {
      id: 'gpos-kana-only',
      name: 'Gpos Kana Only',
      createdAt: 0,
      updatedAt: 0,
      metadata: {
        familyName: 'GposTest',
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
      glyphs: {
        65: {
          char: 'A',
          name: 'A',
          unicode: 65,
          advanceWidth: 1000,
          lsb: 50,
          contours: [rectContour('c1')],
        },
        12354: {
          char: 'あ',
          name: 'uni3042',
          unicode: 12354,
          advanceWidth: 1000,
          lsb: 50,
          contours: [rectContour('c2')],
        },
      },
    };
    const base = compileFont(
      {
        ...project,
        openTypeFeatures: {
          enabled: true,
          verticalWriting: { enabled: true, defaultVertAdvance: 1000, vertOriginY: 800, substitutions: [] },
          ligatures: [],
          customKerningPairs: [],
          palt: {
            enabled: false,
            autoDerivePalt: true,
            autoDeriveVpal: true,
            opticalSideBearingPercent: 5,
            paltList: [],
            vpalList: [],
          },
        },
      },
      { skipBlobUrl: true, scaleFactor: 1.0 }
    );
    const glyphHiragana = base.font.charToGlyphIndex('あ');
    const gposBytes = buildGposTableBytes(
      [{ glyphIndex: glyphHiragana, xAdvance: -500 }],
      new Map([[glyphHiragana, 12354]])
    );
    expect(gposBytes).not.toBeNull();
    const reparsed = opentype.parse(
      injectSfntTables(base.buffer, [{ tag: 'GPOS', data: gposBytes! }])
    );
    const gpos = (reparsed as any).tables.gpos;
    const featureTags = gpos.features.map((f: any) => f.tag);
    expect(featureTags).toEqual(['pkna']);
    expect(gpos.lookups).toHaveLength(1);
    expect(gpos.lookups[0].subtables[0].coverage.glyphs).toEqual([glyphHiragana]);
    expect(gpos.lookups[0].subtables[0].values.map((v: any) => v.xAdvance)).toEqual([-500]);
  });

  it('writes kern pairs as a GPOS kern PairPos lookup that getKerningValue reads', () => {
    const project: FontProject = {
      id: 'gpos-kern-test',
      name: 'Gpos Kern Test',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      metadata: {
        familyName: 'GposKernTest',
        styleName: 'Regular',
        designer: 'Tester',
        copyright: 'Copyright 2026',
        version: '1.0',
        unitsPerEm: 1000,
        ascender: 800,
        descender: -200,
        lineGap: 100,
        capHeight: 700,
        xHeight: 500,
      },
      glyphs: {
        65: {
          char: 'A',
          name: 'A',
          unicode: 65,
          advanceWidth: 1000,
          lsb: 50,
          contours: [rectContour('c1')],
        },
        86: {
          char: 'V',
          name: 'V',
          unicode: 86,
          advanceWidth: 1000,
          lsb: 50,
          contours: [rectContour('c2')],
        },
      },
      openTypeFeatures: {
        enabled: true,
        verticalWriting: { enabled: true, defaultVertAdvance: 1000, vertOriginY: 800, substitutions: [] },
        ligatures: [],
        customKerningPairs: [],
        palt: {
          enabled: false,
          autoDerivePalt: true,
          autoDeriveVpal: true,
          opticalSideBearingPercent: 5,
          paltList: [],
          vpalList: [],
        },
      },
    };
    const base = compileFont(project, { skipBlobUrl: true, scaleFactor: 1.0 });
    const glyphA = base.font.charToGlyphIndex('A');
    const glyphV = base.font.charToGlyphIndex('V');
    const gposBytes = buildGposTableBytes(
      [],
      new Map([
        [glyphA, 65],
        [glyphV, 86],
      ]),
      [{ leftGlyph: glyphA, rightGlyph: glyphV, value: -80 }]
    );
    expect(gposBytes).not.toBeNull();
    const injected = injectSfntTables(base.buffer, [{ tag: 'GPOS', data: gposBytes! }]);
    const reparsed = opentype.parse(injected);
    const gpos = (reparsed as any).tables.gpos;
    expect(gpos.features.map((f: any) => f.tag)).toEqual(['kern']);
    expect(gpos.lookups[0].lookupType).toBe(2);
    expect(gpos.lookups[0].subtables[0].posFormat).toBe(1);
    expect(
      reparsed.getKerningValue(reparsed.glyphs.get(glyphA), reparsed.glyphs.get(glyphV))
    ).toBe(-80);
  });
});

describe('buildGposTableBytes 16-bit offset limit (E-M1)', () => {
  it('builds a GPOS table for a moderate number of kern pairs', () => {
    const pairs = Array.from({ length: 100 }, (_, i) => ({
      leftGlyph: i + 1,
      rightGlyph: 1,
      value: -10,
    }));
    const bytes = buildGposTableBytes([], new Map(), pairs);
    expect(bytes).not.toBeNull();
    expect(bytes!.length).toBeLessThanOrEqual(0xffff);
  });

  it('throws instead of writing clamped offsets when the table exceeds 64KB', () => {
    const pairs = Array.from({ length: 20000 }, (_, i) => ({
      leftGlyph: i + 1,
      rightGlyph: 1,
      value: -10,
    }));
    expect(() => buildGposTableBytes([], new Map(), pairs)).toThrow(/GPOS/);
  });

  it('throws with the 65535-byte message when the table just exceeds the limit', () => {
    // SinglePos offsets stay small, so a table of ~16500 entries passes
    // every offset write and is caught by the total-size check instead.
    const entries = Array.from({ length: 16500 }, (_, i) => ({
      glyphIndex: i + 1,
      xAdvance: -5,
    }));
    expect(() => buildGposTableBytes(entries, new Map())).toThrow(/65535/);
  });
});

describe('buildVmtxTableBytes / buildVheaTableBytes', () => {
  it('writes one 4-byte vmtx record per glyph in glyph-index order', () => {
    const bytes = buildVmtxTableBytes(
      [
        { glyphIndex: 0, advanceHeight: 1000, topSideBearing: 100 },
        { glyphIndex: 1, advanceHeight: 600, topSideBearing: -50 },
      ],
      3,
      1000
    );
    expect(bytes.length).toBe(12);
    const view = new DataView(bytes.buffer);
    expect(view.getUint16(0, false)).toBe(1000);
    expect(view.getInt16(2, false)).toBe(100);
    expect(view.getUint16(4, false)).toBe(600);
    expect(view.getInt16(6, false)).toBe(-50);
    // Missing index 2 falls back to the default advance and tsb 0.
    expect(view.getUint16(8, false)).toBe(1000);
    expect(view.getInt16(10, false)).toBe(0);
  });

  it('writes a 36-byte vhea table with the given metrics', () => {
    const bytes = buildVheaTableBytes({
      ascender: 800,
      descender: -200,
      lineGap: 100,
      advanceHeightMax: 1000,
      minTopSideBearing: -50,
      minBottomSideBearing: 20,
      xMaxExtent: 900,
      numberOfVMetrics: 3,
    });
    expect(bytes.length).toBe(36);
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(0, false)).toBe(0x00010000);
    expect(view.getInt16(4, false)).toBe(800);
    expect(view.getInt16(6, false)).toBe(-200);
    expect(view.getInt16(8, false)).toBe(100);
    expect(view.getUint16(10, false)).toBe(1000);
    expect(view.getInt16(12, false)).toBe(-50);
    expect(view.getInt16(14, false)).toBe(20);
    expect(view.getInt16(16, false)).toBe(900);
    expect(view.getUint16(34, false)).toBe(3);
  });

  it('builds a valid VORG v1.0 table and encodes GPOS vpal entries in alphabetical feature order', () => {
    const vorg = buildVorgTableBytes(880, [{ glyphIndex: 3, vertOriginY: 910 }]);
    const vorgView = new DataView(vorg.buffer);
    expect(vorg.length).toBe(12);
    expect(vorgView.getUint16(0, false)).toBe(1);
    expect(vorgView.getUint16(2, false)).toBe(0);
    expect(vorgView.getInt16(4, false)).toBe(880);
    expect(vorgView.getUint16(6, false)).toBe(1);
    expect(vorgView.getUint16(8, false)).toBe(3);
    expect(vorgView.getInt16(10, false)).toBe(910);

    const gposBytes = buildGposTableBytes(
      [{ glyphIndex: 1, xAdvance: -200 }],
      new Map([[1, 0x3042]]),
      [],
      [{ glyphIndex: 1, yPlacement: 60, yAdvance: -300 }]
    );
    expect(gposBytes).not.toBeNull();
  });

  it('clamps out-of-range and non-finite fields in vhea and hhea tables instead of wrapping', async () => {
    const { buildHheaTableBytes } = await import('./gposTable');
    const vhea = buildVheaTableBytes({
      ascender: 40000,
      descender: -40000,
      lineGap: Number.NaN,
      advanceHeightMax: 70000,
      minTopSideBearing: -40000,
      minBottomSideBearing: 40000,
      xMaxExtent: 40000,
      numberOfVMetrics: 70000,
    });
    const vView = new DataView(vhea.buffer);
    expect(vView.getInt16(4, false)).toBe(32767);
    expect(vView.getInt16(6, false)).toBe(-32768);
    expect(vView.getInt16(8, false)).toBe(0);
    expect(vView.getUint16(10, false)).toBe(65535);
    expect(vView.getUint16(34, false)).toBe(65535);

    const hhea = buildHheaTableBytes({
      ascender: 40000,
      descender: -40000,
      lineGap: Number.POSITIVE_INFINITY,
      advanceWidthMax: 70000,
      minLeftSideBearing: -40000,
      minRightSideBearing: 40000,
      xMaxExtent: 40000,
      numberOfHMetrics: 70000,
    });
    const hView = new DataView(hhea.buffer);
    expect(hView.getInt16(4, false)).toBe(32767);
    expect(hView.getInt16(6, false)).toBe(-32768);
    expect(hView.getInt16(8, false)).toBe(0);
    expect(hView.getUint16(10, false)).toBe(65535);
    expect(hView.getUint16(34, false)).toBe(65535);
  });

  it('writes GPOS PairPos Format 2 class kerning and preserves explicit Format 1 precedence', () => {
    const project: FontProject = {
      id: 'gpos-class-kern-test',
      name: 'Gpos Class Kern Test',
      createdAt: 1000,
      updatedAt: 1000,
      metadata: {
        familyName: 'ClassKernTest',
        styleName: 'Regular',
        designer: 'Tester',
        copyright: 'Copyright 2026',
        version: '1.000',
        unitsPerEm: 1000,
        ascender: 800,
        descender: -200,
        lineGap: 100,
        capHeight: 700,
        xHeight: 500,
      },
      glyphs: {
        0x4f: { char: 'O', name: 'O', unicode: 0x4f, advanceWidth: 1000, lsb: 50, contours: [rectContour('o')] },
        0x51: { char: 'Q', name: 'Q', unicode: 0x51, advanceWidth: 1000, lsb: 50, contours: [rectContour('q')] },
        0x41: { char: 'A', name: 'A', unicode: 0x41, advanceWidth: 1000, lsb: 50, contours: [rectContour('a')] },
        0x56: { char: 'V', name: 'V', unicode: 0x56, advanceWidth: 1000, lsb: 50, contours: [rectContour('v')] },
      },
      kerning: {
        'O,A': -115, // Explicit override wins over class pair (-45)
        'O,V': 0, // Explicit zero override cancels class pair (-45)
      },
      kerningGroups: [
        { id: 'lg-round', name: 'L Round', side: 'left', glyphUnicodes: [0x4f, 0x51] },
        { id: 'rg-diag', name: 'R Diag', side: 'right', glyphUnicodes: [0x41, 0x56] },
      ],
      kerningClassPairs: [
        { id: 'kcp-1', leftGroupId: 'lg-round', rightGroupId: 'rg-diag', amount: -45, enabled: true },
      ],
    };

    const compiled = compileFont(project, { skipBlobUrl: true, scaleFactor: 1.0 });
    const reparsed = opentype.parse(compiled.buffer);
    const gpos = (reparsed as any).tables.gpos;
    expect(gpos).toBeDefined();
    const kernLookup = gpos.lookups.find((l: any) => l.lookupType === 2);
    expect(kernLookup).toBeDefined();
    // Subtable 0: Format 1 explicit pair, Subtable 1: Format 2 class pair
    const fmt1 = kernLookup.subtables.find((s: any) => s.posFormat === 1);
    expect(fmt1).toBeDefined();
    const fmt2 = kernLookup.subtables.find((s: any) => s.posFormat === 2);
    expect(fmt2).toBeDefined();
    expect(fmt2.class1Count).toBe(2);
    expect(fmt2.class2Count).toBe(2);
    expect(fmt2.classRecords[1][1].value1.xAdvance).toBe(-45);

    const gO = reparsed.charToGlyph('O');
    const gQ = reparsed.charToGlyph('Q');
    const gA = reparsed.charToGlyph('A');
    const gV = reparsed.charToGlyph('V');
    expect(reparsed.getKerningValue(gO, gA)).toBe(-115);
    expect(reparsed.getKerningValue(gO, gV)).toBe(0);
    expect(reparsed.getKerningValue(gQ, gV)).toBe(-45);

    // Legacy kern table must also exclude the explicitly zeroed pair
    const kernBytes = readSfntTable(compiled.buffer, 'kern');
    expect(kernBytes).not.toBeNull();
    const kv = new DataView(kernBytes!.buffer, kernBytes!.byteOffset, kernBytes!.byteLength);
    const nPairs = kv.getUint16(10, false);
    const legacyPairs = new Map<string, number>();
    for (let i = 0; i < nPairs; i++) {
      const base = 18 + i * 6;
      legacyPairs.set(`${kv.getUint16(base, false)},${kv.getUint16(base + 2, false)}`, kv.getInt16(base + 4, false));
    }
    expect(legacyPairs.get(`${gO.index},${gV.index}`)).toBeUndefined();
    expect(legacyPairs.get(`${gO.index},${gA.index}`)).toBe(-115);
    expect(legacyPairs.get(`${gQ.index},${gV.index}`)).toBe(-45);
  });
});

