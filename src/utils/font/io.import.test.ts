// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import * as opentype from 'opentype.js';
import { loadFontFromFile } from './io';

vi.mock('opentype.js', () => ({ parse: vi.fn() }));

const parseMock = vi.mocked(opentype.parse);

function makePathCommands() {
  return [
    { type: 'M', x: 0, y: 0 },
    { type: 'L', x: 100, y: 0 },
    { type: 'L', x: 100, y: 100 },
    { type: 'Z' },
  ];
}

function makeFakeGlyph(overrides: Record<string, unknown>) {
  return {
    unicode: 0,
    unicodes: [],
    name: 'glyph',
    advanceWidth: 1024,
    leftSideBearing: 100,
    getPath: () => ({ commands: makePathCommands() }),
    ...overrides,
  };
}

function makeFakeFont() {
  const glyphs = [
    makeFakeGlyph({ unicode: 65, unicodes: [65], name: 'A' }),
    makeFakeGlyph({ unicode: 65, unicodes: [65], name: 'A.dup' }),
    makeFakeGlyph({ unicode: 0, unicodes: [], name: '.notdef' }),
    makeFakeGlyph({ unicode: 66, unicodes: [66, 67], name: 'B' }),
  ];
  return {
    unitsPerEm: 2048,
    ascender: 1600,
    descender: -400,
    names: {
      fontFamily: { en: 'Fake' },
      fontSubfamily: { en: 'Regular' },
      manufacturer: { en: 'FakeCo' },
      description: { en: 'A fake font' },
      version: { en: 'Version 2.000' },
      designer: { en: 'D' },
      copyright: { en: 'C' },
      license: { en: 'L' },
    },
    tables: {
      os2: {
        sCapHeight: 1400,
        sxHeight: 1000,
        usWeightClass: 700,
        usWidthClass: 5,
        achVendID: 'FAKE',
        sTypoAscender: 1500,
        sTypoDescender: -500,
        sTypoLineGap: 200,
        usWinAscent: 1800,
        usWinDescent: 600,
      },
      post: { italicAngle: 0, isFixedPitch: false },
      hhea: { ascender: 1600, descender: -400, lineGap: 400 },
      kern: { tables: [{ pairs: { '1,2': -50, '3,4': -20 } }] },
    },
    glyphs: {
      length: glyphs.length,
      get: (i: number) => glyphs[i],
    },
  };
}

function makeFakeFile() {
  return {
    name: 'Fake.otf',
    size: 100,
    arrayBuffer: async () => new ArrayBuffer(100),
  } as unknown as File;
}

describe('loadFontFromFile import report (review M19)', () => {
  beforeEach(() => {
    parseMock.mockReset();
    parseMock.mockReturnValue(makeFakeFont() as unknown as opentype.Font);
  });

  it('imports lineGap, typo/win metrics, manufacturer and description scaled to 1000 UPM', async () => {
    const imported = await loadFontFromFile(makeFakeFile());
    // UPM 2048 -> scale 1000/2048 = 0.48828125, values rounded.
    expect(imported.metadata.unitsPerEm).toBe(1000);
    expect(imported.metadata.lineGap).toBe(195);
    expect(imported.metadata.typoAscender).toBe(732);
    expect(imported.metadata.typoDescender).toBe(-244);
    expect(imported.metadata.typoLineGap).toBe(98);
    expect(imported.metadata.winAscent).toBe(879);
    expect(imported.metadata.winDescent).toBe(293);
    expect(imported.metadata.manufacturer).toBe('FakeCo');
    expect(imported.metadata.description).toBe('A fake font');
    expect(imported.metadata.capHeight).toBe(684);
    expect(imported.metadata.xHeight).toBe(488);
    expect(imported.metadata.usWeightClass).toBe(700);
    expect(imported.metadata.vendorId).toBe('FAKE');
    expect(imported.glyphs[65].advanceWidth).toBe(500);
  });

  it('counts Unicode-less glyphs and keeps the first glyph on duplicate Unicodes', async () => {
    const imported = await loadFontFromFile(makeFakeFile());
    expect(imported.report.noUnicodeGlyphs).toBe(1);
    expect(imported.report.noUnicodeGlyphNames).toContain('.notdef');
    expect(imported.report.duplicateUnicodes).toBe(1);
    expect(imported.report.duplicateUnicodeLabels).toContain('U+41');
    expect(imported.glyphs[65].name).toBe('A');
    expect(imported.glyphs[66]).toBeDefined();
    expect(imported.glyphs[67]).toBeDefined();
    expect(imported.report.kerningPairsSkipped).toBe(2);
    expect(imported.report.kerningTablesPresent).toBe(true);
  });

  it('decompresses valid WOFF2 files before calling opentype.parse and rejects corrupt WOFF2 with a clear message', async () => {
    const woff2Corrupt = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0x00, 0x01, 0x00, 0x00]);
    const fileWithCorruptHeader = {
      name: 'Corrupt.woff',
      size: woff2Corrupt.byteLength,
      arrayBuffer: async () => woff2Corrupt.buffer,
    } as unknown as File;

    await expect(loadFontFromFile(fileWithCorruptHeader)).rejects.toThrow(/WOFF2/);
    expect(parseMock).not.toHaveBeenCalled();

    const fileWithExt = {
      name: 'Corrupt.woff2',
      size: 16,
      arrayBuffer: async () => new ArrayBuffer(16),
    } as unknown as File;

    await expect(loadFontFromFile(fileWithExt)).rejects.toThrow(/WOFF2/);
    expect(parseMock).not.toHaveBeenCalled();

    // Valid compressed WOFF2 payload is decompressed and passed to opentype.parse
    const { compress: compressWoff2 } = await import('woff2-encoder');
    const fakeSfnt = new Uint8Array([0x4f, 0x54, 0x54, 0x4f, 0x00, 0x00, 0x00, 0x00]);
    // woff2-encoder throws on non-SFNT input, so mock decompress for synthetic payload check
    const validWoff2 = new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0x01, 0x02, 0x03, 0x04]);
    vi.doMock('woff2-encoder/decompress', () => ({
      default: vi.fn(async () => fakeSfnt),
    }));
    expect(typeof compressWoff2).toBe('function');
    const validWoff2File = {
      name: 'Valid.woff2',
      size: validWoff2.byteLength,
      arrayBuffer: async () => validWoff2.buffer,
    } as unknown as File;
    const imported = await loadFontFromFile(validWoff2File);
    expect(parseMock).toHaveBeenCalledTimes(1);
    expect(imported.glyphs[65]).toBeDefined();
    vi.doUnmock('woff2-encoder/decompress');
  });

  it('extracts pair kerning from kern and GPOS (PairPos format 1 & format 2) scaled to 1000 UPM', async () => {
    const glyphs = [
      makeFakeGlyph({ unicode: 0, unicodes: [], name: '.notdef' }),
      makeFakeGlyph({ unicode: 65, unicodes: [65], name: 'A' }),
      makeFakeGlyph({ unicode: 86, unicodes: [86], name: 'V' }),
      makeFakeGlyph({ unicode: 84, unicodes: [84], name: 'T' }),
      makeFakeGlyph({ unicode: 111, unicodes: [111], name: 'o' }),
    ];
    parseMock.mockReturnValue({
      unitsPerEm: 2000,
      ascender: 1600,
      descender: -400,
      names: { fontFamily: { en: 'KernedFont' }, fontSubfamily: { en: 'Regular' } },
      kerningPairs: { '1,2': -100 }, // A,V -> -50 after 1000/2000 scale
      tables: {
        kern: { tables: [{ pairs: { '1,2': -100, '99,2': -20 } }] }, // 99 is unmapped -> skipped=1
        gpos: {
          features: [{ tag: 'kern', feature: { lookupListIndexes: [0, 1] } }],
          lookups: [
            {
              lookupType: 2,
              subtables: [
                {
                  posFormat: 1,
                  coverage: { format: 1, glyphs: [3] }, // T
                  pairSets: [[{ secondGlyph: 4, value1: { xAdvance: -120 } }]], // T,o -> -60
                },
              ],
            },
            {
              lookupType: 2,
              subtables: [
                {
                  posFormat: 2,
                  coverage: { format: 1, glyphs: [2] }, // V
                  classDef1: { format: 1, startGlyph: 2, classes: [1] },
                  classDef2: { format: 2, ranges: [{ start: 4, end: 4, classId: 2 }] },
                  classRecords: [
                    [{}, {}, {}],
                    [{}, {}, { value1: { xAdvance: -80 } }], // V,o -> -40
                  ],
                },
              ],
            },
          ],
        },
      },
      glyphs: { length: glyphs.length, get: (i: number) => glyphs[i] },
    } as unknown as opentype.Font);

    const imported = await loadFontFromFile(makeFakeFile());
    expect(imported.kerning).toEqual({
      'A,V': -50,
      'T,o': -60,
      'V,o': -40,
    });
    expect(imported.report.kerningPairsImported).toBe(3);
    expect(imported.report.kerningPairsSkipped).toBe(1);
    expect(imported.report.kerningTablesPresent).toBe(true);
  });

  it('preserves non-Unicode GSUB vert and ligature glyphs as internalGlyphs and openTypeFeatures', async () => {
    const glyphs = [
      makeFakeGlyph({ unicode: 0, unicodes: [], name: '.notdef' }), // unreferenced -> still counted in noUnicodeGlyphs
      makeFakeGlyph({ unicode: 0x300c, unicodes: [0x300c], name: 'uni300C' }), // 「
      makeFakeGlyph({ unicode: 102, unicodes: [102], name: 'f' }),
      makeFakeGlyph({ unicode: 105, unicodes: [105], name: 'i' }),
      makeFakeGlyph({ unicode: 0, unicodes: [], name: 'uni300C.vert', advanceWidth: 2000 }), // unencoded vert glyph
      makeFakeGlyph({ unicode: 0, unicodes: [], name: 'f_i', advanceWidth: 1200 }), // unencoded liga glyph
      makeFakeGlyph({ unicode: 0, unicodes: [], name: 'unused.alt' }), // unreferenced -> counted in noUnicodeGlyphs
    ];
    parseMock.mockReturnValue({
      unitsPerEm: 2000,
      ascender: 1600,
      descender: -400,
      names: { fontFamily: { en: 'GsubFont' }, fontSubfamily: { en: 'Regular' } },
      tables: {
        gsub: {
          features: [
            { tag: 'liga', feature: { lookupListIndexes: [1] } },
            { tag: 'vert', feature: { lookupListIndexes: [0] } },
          ],
          lookups: [
            {
              lookupType: 1,
              subtables: [
                {
                  substFormat: 2,
                  coverage: { format: 1, glyphs: [1] },
                  substitute: [4],
                },
              ],
            },
            {
              lookupType: 4,
              subtables: [
                {
                  substFormat: 1,
                  coverage: { format: 1, glyphs: [2] }, // f
                  ligatureSets: [[{ ligGlyph: 5, components: [3] }]], // f + i -> f_i (gid 5)
                },
              ],
            },
          ],
        },
      },
      glyphs: { length: glyphs.length, get: (i: number) => glyphs[i] },
    } as unknown as opentype.Font);

    const imported = await loadFontFromFile(makeFakeFile());
    expect(imported.report.noUnicodeGlyphs).toBe(2); // .notdef + unused.alt
    expect(imported.report.verticalSubstitutionsImported).toBe(1);
    expect(imported.report.ligaturesImported).toBe(1);
    expect(imported.report.internalGlyphsImported).toBe(2);

    const vertSub = imported.openTypeFeatures?.verticalWriting?.substitutions.find(
      (s) => s.sourceUnicode === 0x300c
    );
    expect(vertSub?.vertInternalGlyphId).toBeTruthy();
    expect(imported.internalGlyphs?.[vertSub!.vertInternalGlyphId!]).toBeDefined();
    expect(imported.internalGlyphs?.[vertSub!.vertInternalGlyphId!].name).toBe('uni300C.vert');

    const lig = imported.openTypeFeatures?.ligatures.find((l) => l.inputChars.join('') === 'fi');
    expect(lig?.substituteInternalGlyphId).toBeTruthy();
    expect(imported.internalGlyphs?.[lig!.substituteInternalGlyphId!].advanceWidth).toBe(600);
  });
});
