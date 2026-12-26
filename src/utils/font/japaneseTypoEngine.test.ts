import { describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { createDefaultProject } from './projectDefaults';
import { extractSfntTableBytes } from './cmapTable';
import { compileFont } from './compilerCore';
import { buildBaseTableBytes, parseBaseTableBytes } from './baseTable';
import { buildJapaneseCcmpCandidates, buildJapaneseLayoutGposAdjustments } from './japaneseLayoutRules';
import { FontProject, PathContour } from '../../types';

function makeBoxContour(id: string, x1: number, y1: number, x2: number, y2: number): PathContour {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}-1`, x: x1, y: y1, type: 'corner', handleIn: null, handleOut: null },
      { id: `${id}-2`, x: x2, y: y1, type: 'corner', handleIn: null, handleOut: null },
      { id: `${id}-3`, x: x2, y: y2, type: 'corner', handleIn: null, handleOut: null },
      { id: `${id}-4`, x: x1, y: y2, type: 'corner', handleIn: null, handleOut: null },
    ],
  };
}

function makeJapaneseProject(): FontProject {
  const proj = createDefaultProject();
  proj.metadata.familyName = 'WaFont';
  proj.metadata.styleName = 'Regular';
  proj.metadata.unitsPerEm = 1000;
  proj.metadata.ascender = 880;
  proj.metadata.descender = -120;

  const chars: Array<[number, string, number]> = [
    [0x0041, 'A', 680],
    [0x304b, 'か', 1000],
    [0x3099, '\u3099', 0],
    [0x304c, 'が', 1000],
    [0x3001, '、', 1000],
    [0x3002, '。', 1000],
    [0x300c, '「', 1000],
    [0x300d, '」', 1000],
    [0x6c38, '永', 1000],
    [0xff08, '（', 1000],
  ];

  for (const [cp, ch, adv] of chars) {
    proj.glyphs[cp] = {
      unicode: cp,
      char: ch,
      name: cp === 0x0041 ? 'A' : `uni${cp.toString(16).toUpperCase().padStart(4, '0')}`,
      advanceWidth: adv,
      lsb: cp === 0x300d ? 520 : 80,
      contours: [makeBoxContour(`c-${cp}`, cp === 0x300d ? 550 : 120, 120, cp === 0x300d ? 920 : 850, 780)],
      modified: true,
    };
  }
  return proj;
}

describe('Japanese OpenType Engine (BASE, halt/vhal, chws/vchw, ccmp, jp04/ruby)', () => {
  it('builds and parses OpenType BASE v1.0 table with alphabetical baseline/script tags', () => {
    const bytes = buildBaseTableBytes({
      unitsPerEm: 1000,
      ascender: 880,
      descender: -120,
      includeVerticalAxis: true,
    });
    const parsed = parseBaseTableBytes(bytes);
    expect(parsed).not.toBeNull();
    expect(parsed!.version).toBe(0x00010000);

    expect(parsed!.horizTags).toEqual(['icfb', 'icft', 'ideo', 'romn']);
    expect(parsed!.horizScripts.map((s) => s.tag)).toEqual(['DFLT', 'hani', 'kana', 'latn']);
    expect(parsed!.horizScripts[0].defaultTag).toBe('ideo');
    expect(parsed!.horizScripts[1].defaultTag).toBe('ideo');
    expect(parsed!.horizScripts[3].defaultTag).toBe('romn');
    expect(parsed!.horizScripts[0].coords).toEqual({
      icfb: -60,
      icft: 820,
      ideo: -120,
      romn: 0,
    });
    expect(parsed!.vertScripts[1].coords).toEqual({
      icfb: 60,
      icft: 940,
      ideo: 0,
      romn: 120,
    });
  });

  it('scales BASE coordinates accurately for 2048 UPM', () => {
    const bytes = buildBaseTableBytes({
      unitsPerEm: 2048,
      ascender: 1802,
      descender: -246,
      includeVerticalAxis: true,
    });
    const parsed = parseBaseTableBytes(bytes);
    expect(parsed).not.toBeNull();
    expect(parsed!.horizScripts[0].coords).toEqual({
      icfb: -123,
      icft: 1679,
      ideo: -246,
      romn: 0,
    });
    expect(parsed!.vertScripts[1].coords).toEqual({
      icfb: 123,
      icft: 1925,
      ideo: 0,
      romn: 246,
    });
  });

  it('builds NFD dakuten/handakuten ccmp decomposition candidates automatically', () => {
    const map = new Map<number, number>([
      [0x304b, 10], // か
      [0x3099, 11], // U+3099 combining dakuten
      [0x304c, 12], // が
      [0x306f, 13], // は
      [0x309a, 14], // U+309A combining handakuten
      [0x3071, 15], // ぱ
    ]);
    const candidates = buildJapaneseCcmpCandidates(map);
    expect(candidates).toHaveLength(2);
    expect(candidates[0]).toMatchObject({ inputChars: ['か', '\u3099'], substituteUnicode: 0x304c });
    expect(candidates[1]).toMatchObject({ inputChars: ['は', '\u309a'], substituteUnicode: 0x3071 });
  });

  it('builds halt/vhal and Mojikumi-aware chws/vchw GPOS adjustments', () => {
    const map = new Map<number, number>([
      [0x3001, 20], // 、
      [0x300c, 21], // 「
      [0x300d, 22], // 」
    ]);
    const adj = buildJapaneseLayoutGposAdjustments({
      upm: 1000,
      glyphIndexByUnicode: map,
      getAdvanceWidth: () => 1000,
      vertSubGidBySourceUnicode: new Map([
        [0x3001, 120],
        [0x300c, 121],
        [0x300d, 122],
      ]),
    });
    expect(adj.haltEntries.some((e) => e.glyphIndex === 20 && e.xAdvance === -500)).toBe(true);
    expect(adj.haltEntries.some((e) => e.glyphIndex === 21 && e.xPlacement === -500 && e.xAdvance === -500)).toBe(true);
    expect(adj.vhalEntries.some((e) => e.glyphIndex === 121 && e.yPlacement === 500 && e.yAdvance === -500)).toBe(true);
    expect(adj.chwsPairs.some((p) => p.leftGlyph === 22 && p.rightGlyph === 21 && p.value < 0)).toBe(true);
    expect(adj.vchwPairs.some((p) => p.leftGlyph === 122 && p.rightGlyph === 121 && p.value < 0)).toBe(true);
  });

  it('does not emit chws/vchw kerning for already halfwidth/proportional punctuation', () => {
    const map = new Map<number, number>([
      [0x300c, 21], // 「
      [0x300d, 22], // 」
    ]);
    const adj = buildJapaneseLayoutGposAdjustments({
      upm: 1000,
      glyphIndexByUnicode: map,
      getAdvanceWidth: () => 500,
      vertSubGidBySourceUnicode: new Map([
        [0x300c, 121],
        [0x300d, 122],
      ]),
      vertAdvanceHeightByGid: new Map([
        [121, 500],
        [122, 500],
      ]),
    });
    expect(adj.haltEntries).toHaveLength(0);
    expect(adj.vhalEntries).toHaveLength(0);
    expect(adj.chwsPairs).toHaveLength(0);
    expect(adj.vchwPairs).toHaveLength(0);
  });

  it('compiles BASE, GSUB (ccmp, jp04, ruby), and GPOS (halt, chws) into OTF binary', () => {
    const proj = makeJapaneseProject();
    proj.openTypeFeatures = {
      enabled: true,
      ligatures: [],
      contextualAlternates: [],
      stylisticSets: [
        {
          id: 'ss-jp04',
          tag: 'jp04',
          name: 'JIS2004字形',
          sourceUnicode: 0x6c38,
          substituteUnicode: 0x304b,
          enabled: true,
        },
        {
          id: 'ss-ruby',
          tag: 'ruby',
          name: 'ルビ用かな',
          sourceUnicode: 0x304b,
          substituteUnicode: 0x304c,
          enabled: true,
        },
      ],
      verticalWriting: { enabled: true, defaultVertAdvance: 1000, vertOriginY: 880, substitutions: [] },
      customKerningPairs: [],
      japaneseTypo: {
        embedBaseTable: true,
        autoHaltChws: true,
        autoNfdCcmp: true,
      },
    };

    const res = compileFont(proj, { format: 'otf', skipBlobUrl: true, normalizeWinding: false });
    const baseBytes = extractSfntTableBytes(res.buffer, 'BASE');
    expect(baseBytes).not.toBeNull();
    const parsedBase = parseBaseTableBytes(baseBytes!);
    expect(parsedBase).not.toBeNull();
    expect(parsedBase!.horizTags).toContain('ideo');

    const parsedOt = opentype.parse(res.buffer);
    const gsubFeatures = parsedOt.tables.gsub?.features.map((f: { tag: string }) => f.tag) || [];
    expect(gsubFeatures).toContain('ccmp');
    expect(gsubFeatures).toContain('jp04');
    expect(gsubFeatures).toContain('ruby');

    const gposFeatures = parsedOt.tables.gpos?.features.map((f: { tag: string }) => f.tag) || [];
    expect(gposFeatures).toContain('halt');
    expect(gposFeatures).toContain('chws');
  });

  it('does not emit BASE for pure ASCII Latin-only projects', () => {
    const proj = createDefaultProject();
    proj.metadata.familyName = 'AsciiOnly';
    proj.glyphs = {
      [0x0041]: {
        unicode: 0x0041,
        char: 'A',
        name: 'A',
        advanceWidth: 600,
        lsb: 50,
        contours: [makeBoxContour('latin-a', 100, 100, 500, 700)],
        modified: true,
      },
    };
    const res = compileFont(proj, { format: 'otf', skipBlobUrl: true });
    expect(extractSfntTableBytes(res.buffer, 'BASE')).toBeNull();
  });
});
