import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { compileFont, formatFontCompileError } from './compilerCore';
import type { FontProject, PathContour } from '../../types';
import { extractSfntTableBytes } from './cmapTable';
import { createMockProject, readSfntTable } from './compilerCoreTestHelpers';
import { auditPreExportOutlines } from './validationOutlineAudit';
import { buildFontSubsetProject } from './ioSubset';

describe('compileFont palt / vpal scaling with export scale (E-H1)', () => {
  const rect = (id: string): PathContour => ({
    id,
    closed: true,
    nodes: [
      { id: `${id}n1`, x: 100, y: 100, type: 'corner' },
      { id: `${id}n2`, x: 500, y: 100, type: 'corner' },
      { id: `${id}n3`, x: 500, y: 600, type: 'corner' },
      { id: `${id}n4`, x: 100, y: 600, type: 'corner' },
    ],
  });

  function paltProject(paltList: any[] = []): FontProject {
    return createMockProject({
      glyphs: {
        12354: {
          char: 'あ',
          name: 'uni3042',
          unicode: 12354,
          advanceWidth: 1000,
          lsb: 50,
          contours: [rect('c1')],
        },
      },
      openTypeFeatures: {
        enabled: true,
        verticalWriting: { enabled: true, defaultVertAdvance: 1000, vertOriginY: 800, substitutions: [] },
        ligatures: [],
        customKerningPairs: [],
        palt: {
          enabled: true,
          autoDerivePalt: true,
          autoDeriveVpal: true,
          opticalSideBearingPercent: 5,
          paltList,
          vpalList: [],
        },
      } as any,
    });
  }

  function gposXAdvances(buffer: ArrayBuffer): number[] {
    const reparsed: any = opentype.parse(buffer);
    const paltLookup = reparsed.tables.gpos.lookups.find((l: any) => l.lookupType === 1);
    return paltLookup.subtables[0].values.map((v: any) => v.xAdvance);
  }

  it('scales a derived palt advance to the 1.35x outline instead of the 1.0x value', () => {
    // Outline 400 wide, 5% padding: 1.0x gives proportionalAdvance 500
    // (xAdvance -500). At 1.35x the outline's per-glyph safeScale is
    // min(1.35, (450-20)/350) = 1.2286, so proportionalAdvance is 614
    // (xAdvance -386) instead of the full-scale 675.
    const compiled = compileFont(paltProject(), { skipBlobUrl: true, scaleFactor: 1.35 });
    expect(gposXAdvances(compiled.buffer)).toEqual([-386]);
  });

  it('scales a saved palt list to the export scale, and leaves 1.0x unchanged', () => {
    const saved = [
      {
        unicode: 12354,
        char: 'あ',
        originalAdvance: 1000,
        proportionalAdvance: 500,
        xPlacement: -50,
        deltaAdvance: -500,
        opticalMarginLeft: 100,
        opticalMarginRight: 400,
        enabled: true,
      },
    ];
    const scaled = compileFont(paltProject(saved), { skipBlobUrl: true, scaleFactor: 1.35 });
    expect(gposXAdvances(scaled.buffer)).toEqual([-386]);
    const unscaled = compileFont(paltProject(saved), { skipBlobUrl: true, scaleFactor: 1.0 });
    expect(gposXAdvances(unscaled.buffer)).toEqual([-500]);
  });

  it('scales a derived vpal advance to the export scale', () => {
    // Outline 500 high, 5% padding: 1.0x gives vertical advance 600;
    // at 1.35x the per-glyph safeScale is 1.2286, so it is 737. The
    // vmtx advance stays at the default vertical advance (1000); the
    // tightening is carried by the GPOS vpal SinglePos: yAdvance =
    // 737 - 1000 = -263 (at 1.0x it is -400). The yPlacement uses the
    // scaled padding too: the scaled outline top is font y 780, so
    // the top side bearing is 20 and yPlacement is 20 - round(50*1.35)
    // = -48 (at 1.0x it is 100 - 50 = 50).
    // Glyph order: .notdef, あ, space, fullwidth space.
    const scaled = compileFont(paltProject(), { skipBlobUrl: true, scaleFactor: 1.35 });
    const vmtx = readSfntTable(scaled.buffer, 'vmtx');
    expect(vmtx).not.toBeNull();
    expect(vmtx!.length).toBe(16);
    const vmtxView = new DataView(vmtx!.buffer);
    expect(vmtxView.getUint16(4, false)).toBe(1000);
    const reparsed: any = opentype.parse(scaled.buffer);
    const vpalFeature = reparsed.tables.gpos.features.find((f: any) => f.tag === 'vpal');
    expect(vpalFeature).toBeDefined();
    const vpalLookup =
      reparsed.tables.gpos.lookups[vpalFeature.feature.lookupListIndexes[0]];
    expect(vpalLookup.subtables[0].values[0].yAdvance).toBe(-263);
    expect(vpalLookup.subtables[0].values[0].yPlacement).toBe(-48);
    const unscaled = compileFont(paltProject(), { skipBlobUrl: true, scaleFactor: 1.0 });
    const reparsedUnscaled: any = opentype.parse(unscaled.buffer);
    const vpalFeatureUnscaled = reparsedUnscaled.tables.gpos.features.find(
      (f: any) => f.tag === 'vpal'
    );
    const vpalLookupUnscaled =
      reparsedUnscaled.tables.gpos.lookups[vpalFeatureUnscaled.feature.lookupListIndexes[0]];
    expect(vpalLookupUnscaled.subtables[0].values[0].yAdvance).toBe(-400);
    expect(vpalLookupUnscaled.subtables[0].values[0].yPlacement).toBe(50);
  });
});

describe('compileFont OS/2 win metrics from actual outlines (E-H2)', () => {
  const rect = (id: string, y1: number, y2: number): PathContour => ({
    id,
    closed: true,
    nodes: [
      { id: `${id}n1`, x: 100, y: y1, type: 'corner' },
      { id: `${id}n2`, x: 500, y: y1, type: 'corner' },
      { id: `${id}n3`, x: 500, y: y2, type: 'corner' },
      { id: `${id}n4`, x: 100, y: y2, type: 'corner' },
    ],
  });

  function glyphProject(y1: number, y2: number, metadataOverrides: any = {}): FontProject {
    return createMockProject({
      metadata: { ...createMockProject().metadata, ...metadataOverrides },
      glyphs: {
        65: {
          char: 'A',
          name: 'A',
          unicode: 65,
          advanceWidth: 1000,
          lsb: 50,
          contours: [rect('c1', y1, y2)],
        },
      },
    });
  }

  it('raises usWinAscent to cover an outline above the ascender', () => {
    // Screen y -100 is font y 900 (baseline 800), above ascender 800.
    const compiled = compileFont(glyphProject(-100, 600), { skipBlobUrl: true, scaleFactor: 1.0 });
    expect(compiled.font.tables.os2.usWinAscent).toBe(900);
    expect(compiled.font.tables.os2.usWinDescent).toBe(200);
  });

  it('raises usWinDescent to cover an outline below the descender', () => {
    // Screen y 1050 is font y -250, below descender -200.
    const compiled = compileFont(glyphProject(100, 1050), { skipBlobUrl: true, scaleFactor: 1.0 });
    expect(compiled.font.tables.os2.usWinAscent).toBe(800);
    expect(compiled.font.tables.os2.usWinDescent).toBe(250);
  });

  it('keeps an explicitly set winAscent / winDescent instead of the outline fallback', () => {
    const compiled = compileFont(glyphProject(-100, 1050, { winAscent: 1200, winDescent: 300 }), {
      skipBlobUrl: true,
      scaleFactor: 1.0,
    });
    expect(compiled.font.tables.os2.usWinAscent).toBe(1200);
    expect(compiled.font.tables.os2.usWinDescent).toBe(300);
  });

  it('scales the cap height, x height and win fallbacks with UPM', () => {
    const project = createMockProject({
      metadata: {
        familyName: 'TestFont',
        styleName: 'Regular',
        designer: 'Tester',
        copyright: 'Copyright 2026',
        version: '1.0',
        unitsPerEm: 2000,
      } as any,
      glyphs: {},
    });
    const compiled = compileFont(project, { skipBlobUrl: true });
    expect(compiled.font.tables.os2.sCapHeight).toBe(1400);
    expect(compiled.font.tables.os2.sxHeight).toBe(1000);
    expect(compiled.font.tables.os2.usWinAscent).toBe(1600);
    expect(compiled.font.tables.os2.usWinDescent).toBe(400);
  });
});

describe('compileFont pixel glyph uses sanitized metrics (E-M2)', () => {
  it('sizes a pixel glyph from the sanitized descender, not the raw metadata value', () => {
    // Raw descender 0 is not < 0, so the compiler falls back to
    // safeAscender - UPM = -200 (the same condition the screen uses);
    // the effective em is 800 - (-200) = 1000, the cell is 420 and
    // the glyph is 840 units wide. (An ascender of 0 cannot be used
    // here: opentype.js rejects a falsy ascender when constructing
    // the Font.)
    const project = createMockProject({
      metadata: {
        ...createMockProject().metadata,
        ascender: 800,
        descender: 0,
      },
      glyphs: {
        65: {
          char: 'A',
          name: 'A',
          unicode: 65,
          advanceWidth: 1000,
          lsb: 50,
          contours: [],
          pixelData: { width: 2, height: 2, data: [1, 1, 1, 1] },
        },
      },
    });
    const compiled = compileFont(project, { skipBlobUrl: true, scaleFactor: 1.0 });
    const glyph = compiled.font.glyphs.get(compiled.font.charToGlyphIndex('A'));
    const bbox = glyph.getBoundingBox();
    expect(bbox.x2 - bbox.x1).toBe(840);
    expect(bbox.y2 - bbox.y1).toBe(840);
  });
});

describe('compileFont PostScript glyph name sanitizing (E-M3)', () => {
  it('replaces non-ASCII glyph name characters and deduplicates collisions', () => {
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
    const project = createMockProject({
      glyphs: {
        65: { char: 'A', name: 'My Glyph (1)', unicode: 65, advanceWidth: 1000, lsb: 50, contours: [rect] },
        66: { char: 'B', name: 'My Glyph [1]', unicode: 66, advanceWidth: 1000, lsb: 50, contours: [rect] },
        67: { char: 'C', name: 'あいう', unicode: 67, advanceWidth: 1000, lsb: 50, contours: [rect] },
      },
    });
    const compiled = compileFont(project, { skipBlobUrl: true, scaleFactor: 1.0 });
    const names: string[] = [];
    for (let i = 0; i < compiled.font.glyphs.length; i++) {
      names.push(compiled.font.glyphs.get(i).name ?? '');
    }
    for (const name of names) {
      expect(name).toMatch(/^[A-Za-z0-9._]+$/);
    }
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain('My_Glyph__1_');
    expect(names).toContain('My_Glyph__1__2');
    expect(names).toContain('___');
  });
});

describe('compileFont invalid vertical metrics fall back like the screen (M2)', () => {
  it('writes UPM-proportional fallbacks for ascender/descender/capHeight/xHeight/lineGap', () => {
    const project = createMockProject({
      metadata: {
        ...createMockProject().metadata,
        ascender: 0,
        descender: 0,
        capHeight: -100,
        xHeight: 0,
        lineGap: -50,
      },
      glyphs: {},
    });
    const compiled = compileFont(project, { skipBlobUrl: true, scaleFactor: 1.0 });
    expect(compiled.font.ascender).toBe(800);
    expect(compiled.font.descender).toBe(-200);
    expect(compiled.font.tables.os2.sCapHeight).toBe(700);
    expect(compiled.font.tables.os2.sxHeight).toBe(500);
    expect(compiled.font.tables.hhea.lineGap).toBe(0);
    expect(compiled.font.tables.hhea.ascender).toBe(800);
    expect(compiled.font.tables.hhea.descender).toBe(-200);
  });

  it('keeps a valid ascender/descender/capHeight/xHeight/lineGap as-is', () => {
    const project = createMockProject({
      metadata: {
        ...createMockProject().metadata,
        ascender: 880,
        descender: -120,
        capHeight: 740,
        xHeight: 520,
        lineGap: 120,
      },
      glyphs: {},
    });
    const compiled = compileFont(project, { skipBlobUrl: true, scaleFactor: 1.0 });
    expect(compiled.font.ascender).toBe(880);
    expect(compiled.font.descender).toBe(-120);
    expect(compiled.font.tables.os2.sCapHeight).toBe(740);
    expect(compiled.font.tables.os2.sxHeight).toBe(520);
    expect(compiled.font.tables.hhea.lineGap).toBe(120);
  });
});

describe('compileFont palt/pkna split for kana (H3)', () => {
  const rect = (id: string): PathContour => ({
    id,
    closed: true,
    nodes: [
      { id: `${id}n1`, x: 100, y: 100, type: 'corner' },
      { id: `${id}n2`, x: 500, y: 100, type: 'corner' },
      { id: `${id}n3`, x: 500, y: 600, type: 'corner' },
      { id: `${id}n4`, x: 100, y: 600, type: 'corner' },
    ],
  });

  it('puts Latin glyphs in palt and kana glyphs in pkna only', () => {
    const project = createMockProject({
      glyphs: {
        65: { char: 'A', name: 'A', unicode: 65, advanceWidth: 1000, lsb: 50, contours: [rect('c1')] },
        12354: { char: 'あ', name: 'uni3042', unicode: 12354, advanceWidth: 1000, lsb: 50, contours: [rect('c2')] },
      },
      openTypeFeatures: {
        enabled: true,
        verticalWriting: { enabled: true, defaultVertAdvance: 1000, vertOriginY: 800, substitutions: [] },
        ligatures: [],
        customKerningPairs: [],
        palt: {
          enabled: true,
          autoDerivePalt: true,
          autoDeriveVpal: true,
          opticalSideBearingPercent: 5,
          paltList: [],
          vpalList: [],
        },
      } as any,
    });
    const compiled = compileFont(project, { skipBlobUrl: true, scaleFactor: 1.0 });
    const reparsed = opentype.parse(compiled.buffer);
    const gpos = (reparsed as any).tables.gpos;
    const glyphA = compiled.font.charToGlyphIndex('A');
    const glyphHiragana = compiled.font.charToGlyphIndex('あ');
    const paltFeature = gpos.features.find((f: any) => f.tag === 'palt');
    const pknaFeature = gpos.features.find((f: any) => f.tag === 'pkna');
    expect(paltFeature).toBeDefined();
    expect(pknaFeature).toBeDefined();
    const paltLookup = gpos.lookups[paltFeature.feature.lookupListIndexes[0]];
    const pknaLookup = gpos.lookups[pknaFeature.feature.lookupListIndexes[0]];
    expect(paltLookup.subtables[0].coverage.glyphs).toEqual([glyphA]);
    expect(paltLookup.subtables[0].values.map((v: any) => v.xAdvance)).toEqual([-500]);
    expect(pknaLookup.subtables[0].coverage.glyphs).toEqual([glyphHiragana]);
    expect(pknaLookup.subtables[0].values.map((v: any) => v.xAdvance)).toEqual([-500]);
  });
});

describe('compileFont bounding box uses true curve extremes (L2)', () => {
  it('does not let a bezier control point outside the curve inflate winAscent', () => {
    // Cubic from (100,100) to (500,100) with control points at y -500:
    // the curve itself only reaches y -350 (font y 1150), while the
    // control points would claim font y 1300.
    const curveContour: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'n1', x: 100, y: 100, type: 'corner', handleOut: { x: 100, y: -500 } },
        { id: 'n2', x: 500, y: 100, type: 'corner', handleIn: { x: 500, y: -500 } },
      ],
    };
    const project = createMockProject({
      glyphs: {
        65: { char: 'A', name: 'A', unicode: 65, advanceWidth: 1000, lsb: 50, contours: [curveContour] },
      },
    });
    const compiled = compileFont(project, { skipBlobUrl: true, scaleFactor: 1.0 });
    expect(compiled.font.tables.os2.usWinAscent).toBe(1150);
  });

  it('does not let a bezier control point outside the curve inflate the left side bearing', () => {
    // Cubic from (300,100) to (300,600) with control points at x -200:
    // the curve itself only reaches x -75, while the control points
    // would claim x -200.
    const curveContour: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'n1', x: 300, y: 100, type: 'corner', handleOut: { x: -200, y: 100 } },
        { id: 'n2', x: 300, y: 600, type: 'corner', handleIn: { x: -200, y: 600 } },
      ],
    };
    const project = createMockProject({
      glyphs: {
        65: { char: 'A', name: 'A', unicode: 65, advanceWidth: 1000, lsb: 50, contours: [curveContour] },
      },
    });
    const compiled = compileFont(project, { skipBlobUrl: true, scaleFactor: 1.0, balanceSideBearings: false });
    const hhea = readSfntTable(compiled.buffer, 'hhea');
    expect(hhea).not.toBeNull();
    const hheaView = new DataView(hhea!.buffer);
    expect(hheaView.getInt16(12, false)).toBe(-75);
  });
});

describe('compileFont uniqueID reflects metric, palt and GSUB changes (L5)', () => {
  function uniqueIdOf(project: FontProject): string {
    const compiled = compileFont(project, { skipBlobUrl: true, scaleFactor: 1.0 });
    return (opentype.parse(compiled.buffer) as any).names.windows.uniqueID.en;
  }

  function baseProject(): FontProject {
    return createMockProject({
      glyphs: {
        65: {
          char: 'A',
          name: 'A',
          unicode: 65,
          advanceWidth: 1000,
          lsb: 50,
          contours: [
            {
              id: 'c1',
              closed: true,
              nodes: [
                { id: 'n1', x: 100, y: 100, type: 'corner' },
                { id: 'n2', x: 500, y: 100, type: 'corner' },
                { id: 'n3', x: 500, y: 600, type: 'corner' },
                { id: 'n4', x: 100, y: 600, type: 'corner' },
              ],
            },
          ],
        },
      },
    });
  }

  it('changes when descender, capHeight, lineGap or weight changes', () => {
    const baseId = uniqueIdOf(baseProject());
    const descender = createMockProject({
      ...baseProject(),
      metadata: { ...baseProject().metadata, descender: -300 },
    });
    expect(uniqueIdOf(descender)).not.toBe(baseId);
    const capHeight = createMockProject({
      ...baseProject(),
      metadata: { ...baseProject().metadata, capHeight: 800 },
    });
    expect(uniqueIdOf(capHeight)).not.toBe(baseId);
    const lineGap = createMockProject({
      ...baseProject(),
      metadata: { ...baseProject().metadata, lineGap: 200 },
    });
    expect(uniqueIdOf(lineGap)).not.toBe(baseId);
    const weight = createMockProject({
      ...baseProject(),
      metadata: { ...baseProject().metadata, usWeightClass: 700 },
    });
    expect(uniqueIdOf(weight)).not.toBe(baseId);
  });

  it('changes when the palt list or a ligature rule changes', () => {
    const withPalt = (proportionalAdvance: number): FontProject =>
      ({
        ...baseProject(),
        openTypeFeatures: {
          enabled: true,
          verticalWriting: { enabled: true, defaultVertAdvance: 1000, vertOriginY: 800, substitutions: [] },
          ligatures: [],
          customKerningPairs: [],
          palt: {
            enabled: true,
            autoDerivePalt: false,
            autoDeriveVpal: false,
            opticalSideBearingPercent: 5,
            paltList: [
              {
                unicode: 65,
                char: 'A',
                originalAdvance: 1000,
                proportionalAdvance,
                xPlacement: -50,
                deltaAdvance: proportionalAdvance - 1000,
                opticalMarginLeft: 100,
                opticalMarginRight: 400,
                enabled: true,
              },
            ],
            vpalList: [],
          },
        },
      }) as unknown as FontProject;
    expect(uniqueIdOf(withPalt(600))).not.toBe(uniqueIdOf(withPalt(500)));

    const withLigature = (enabled: boolean): FontProject =>
      ({
        ...baseProject(),
        openTypeFeatures: {
          enabled: true,
          verticalWriting: { enabled: true, defaultVertAdvance: 1000, vertOriginY: 800, substitutions: [] },
          ligatures: [
            {
              id: 'liga_ffi',
              type: 'liga',
              name: 'ffi 合字',
              inputChars: ['f', 'f', 'i'],
              substituteUnicode: 0xfb03,
              enabled,
            },
          ],
          customKerningPairs: [],
          palt: { enabled: false, autoDerivePalt: false, autoDeriveVpal: false, opticalSideBearingPercent: 5, paltList: [], vpalList: [] },
        },
      }) as unknown as FontProject;
    expect(uniqueIdOf(withLigature(true))).not.toBe(uniqueIdOf(withLigature(false)));
  });
});

describe('default vertical origin follows 0.8 x UPM (L3)', () => {
  it('builds the default config with vertOriginY 800 for UPM 1000', async () => {
    const { buildDefaultOpenTypeFeaturesConfig } = await import(
      '../../components/openTypeFeatures/openTypePresets'
    );
    expect(buildDefaultOpenTypeFeaturesConfig(1000).verticalWriting.vertOriginY).toBe(800);
    expect(buildDefaultOpenTypeFeaturesConfig(2000).verticalWriting.vertOriginY).toBe(1600);
    expect(buildDefaultOpenTypeFeaturesConfig(1000, 880).verticalWriting.vertOriginY).toBe(880);
    expect(buildDefaultOpenTypeFeaturesConfig(1000, undefined).verticalWriting.vertOriginY).toBe(800);
  });
});

describe('formatFontCompileError', () => {
  it('translates opentype/JS serialization errors into user-friendly Japanese guidance', () => {
    expect(formatFontCompileError(new Error('NaN coordinate in path'))).toContain('品質チェック');
    expect(formatFontCompileError(new RangeError('Offset is outside the bounds of the DataView'))).toContain('OpenType (CFF)');
    expect(formatFontCompileError(new Error('Invalid unitsPerEm value'))).toContain('フォント情報設定');
    expect(formatFontCompileError(new Error('フォントの検証に失敗しました: sample'))).toBe('フォントの検証に失敗しました: sample');
  });
});

describe('font export regression guards', () => {
  const sampleRect = (): PathContour => ({
    id: 'reg-rect',
    closed: true,
    nodes: [
      { id: 'r1', x: 100, y: 100, type: 'corner' },
      { id: 'r2', x: 600, y: 100, type: 'corner' },
      { id: 'r3', x: 600, y: 700, type: 'corner' },
      { id: 'r4', x: 100, y: 700, type: 'corner' },
    ],
  });

  it('deduplicates unencoded .vert glyph names when a collision exists', () => {
    const project = createMockProject({
      glyphs: {
        [0x3063]: {
          unicode: 0x3063,
          char: 'っ',
          name: 'uni3063',
          advanceWidth: 1000,
          lsb: 0,
          contours: [sampleRect()],
        },
        [0x3064]: {
          unicode: 0x3064,
          char: 'つ',
          name: 'uni3063.vert',
          advanceWidth: 1000,
          lsb: 0,
          contours: [sampleRect()],
        },
      },
      openTypeFeatures: {
        enabled: true,
        verticalWriting: {
          enabled: true,
          defaultVertAdvance: 1000,
          vertOriginY: 800,
          substitutions: [
            { id: 'sub1', sourceUnicode: 0x3063, vertUnicode: 0x3063, enabled: true },
            { id: 'sub2', sourceUnicode: 0x3063, vertUnicode: 0x3063, xOffset: 50, enabled: true },
          ],
        },
        ligatures: [],
        customKerningPairs: [],
        palt: {
          enabled: false,
          autoDerivePalt: false,
          autoDeriveVpal: false,
          opticalSideBearingPercent: 5,
          paltList: [],
          vpalList: [],
        },
      },
    });

    const compiled = compileFont(project, { skipBlobUrl: true });
    const reparsed: any = opentype.parse(compiled.buffer);
    const names = Array.from({ length: reparsed.glyphs.length }, (_, idx) => reparsed.glyphs.get(idx).name);
    expect(names).toContain('uni3063.vert');
    expect(names).toContain('uni3063.vert_2');
    expect(names).toContain('uni3063.vert_3');
    expect(new Set(names).size).toBe(names.length);
  });

  it('sanitizes non-finite Bezier handles even when mergeOverlaps is enabled', () => {
    const project = createMockProject({
      glyphs: {
        [0x41]: {
          unicode: 0x41,
          char: 'A',
          name: 'A',
          advanceWidth: 700,
          lsb: 0,
          contours: [
            {
              id: 'nan-handle',
              closed: true,
              nodes: [
                { id: 'n1', x: 100, y: 100, type: 'smooth', handleIn: { x: Number.NaN, y: 100 }, handleOut: null },
                { id: 'n2', x: 500, y: 100, type: 'smooth', handleIn: null, handleOut: { x: 500, y: Number.POSITIVE_INFINITY } },
                { id: 'n3', x: 300, y: 700, type: 'corner' },
              ],
            },
          ],
        },
      },
    });

    const compiled = compileFont(project, { skipBlobUrl: true, mergeOverlaps: true });
    const reparsed: any = opentype.parse(compiled.buffer);
    expect(reparsed.hasChar('A')).toBe(true);
    const commands = reparsed.charToGlyph('A').path.commands;
    expect(commands.length).toBeGreaterThan(0);
    for (const cmd of commands) {
      for (const val of [cmd.x, cmd.y, cmd.x1, cmd.y1, cmd.x2, cmd.y2]) {
        if (val !== undefined) expect(Number.isFinite(val)).toBe(true);
      }
    }
  });

  it('keeps head.macStyle BOLD bit aligned with OS/2.fsSelection for SemiBold and Bold', () => {
    const semiProj = createMockProject({
      metadata: {
        ...createMockProject().metadata,
        styleName: 'SemiBold',
        usWeightClass: 600,
      },
    });
    const semiParsed: any = opentype.parse(compileFont(semiProj, { skipBlobUrl: true }).buffer);
    expect(semiParsed.tables.os2.usWeightClass).toBe(600);
    expect(semiParsed.tables.os2.fsSelection & 0x0020).toBe(0);
    expect(semiParsed.tables.head.macStyle & 0x0001).toBe(0);

    const boldProj = createMockProject({
      metadata: {
        ...createMockProject().metadata,
        styleName: 'Bold',
        usWeightClass: 700,
      },
    });
    const boldParsed: any = opentype.parse(compileFont(boldProj, { skipBlobUrl: true }).buffer);
    expect(boldParsed.tables.os2.usWeightClass).toBe(700);
    expect(boldParsed.tables.os2.fsSelection & 0x0020).toBe(0x0020);
    expect(boldParsed.tables.head.macStyle & 0x0001).toBe(0x0001);
  });

  it('preserves ASCII spaces in English display family names and caps PostScript names at 63 chars', () => {
    const longFamily = 'My Extremely Long Hand Drawn Display Font Family Name With Spaces 1234567890';
    const proj = createMockProject({
      metadata: {
        ...createMockProject().metadata,
        familyName: longFamily,
        styleName: 'Bold Italic',
      },
    });
    const parsed: any = opentype.parse(compileFont(proj, { skipBlobUrl: true }).buffer);
    expect(parsed.names.windows.fontFamily.en).toBe(longFamily);
    expect(parsed.names.windows.fontSubfamily.en).toBe('Bold Italic');
    expect(parsed.names.windows.postScriptName.en.length).toBeLessThanOrEqual(63);
    expect(parsed.names.windows.postScriptName.en).toMatch(/^[A-Za-z0-9]+-[A-Za-z0-9]+$/);
  });

  it('ignores non-finite or zero-rounded kerning values when compiling directly', () => {
    const proj = createMockProject({
      glyphs: {
        [0x41]: { unicode: 0x41, char: 'A', name: 'A', advanceWidth: 700, lsb: 0, contours: [sampleRect()] },
        [0x56]: { unicode: 0x56, char: 'V', name: 'V', advanceWidth: 700, lsb: 0, contours: [sampleRect()] },
      },
      kerning: {
        'A,V': Number.NaN,
        'V,A': 0.2,
      },
    });
    const compiled = compileFont(proj, { skipBlobUrl: true });
    const parsed: any = opentype.parse(compiled.buffer);
    expect(parsed.getKerningValue(parsed.charToGlyph('A'), parsed.charToGlyph('V'))).toBe(0);
    expect(parsed.getKerningValue(parsed.charToGlyph('V'), parsed.charToGlyph('A'))).toBe(0);
  });

  it('writes per-glyph vertAdvanceHeight, vertTopSideBearing, and vertOriginY into vmtx and VORG', () => {
    const proj = createMockProject({
      glyphs: {
        0x3042: {
          unicode: 0x3042,
          char: 'あ',
          name: 'uni3042',
          advanceWidth: 1000,
          lsb: 100,
          vertAdvanceHeight: 840,
          vertTopSideBearing: 55,
          vertOriginY: 910,
          contours: [sampleRect()],
        },
      },
      openTypeFeatures: {
        enabled: true,
        verticalWriting: {
          enabled: true,
          defaultVertAdvance: 1000,
          vertOriginY: 880,
          substitutions: [],
        },
      } as any,
    });

    const compiled = compileFont(proj, { skipBlobUrl: true, scaleFactor: 1.0 });
    const reparsed: any = opentype.parse(compiled.buffer);
    const glyphIdx = reparsed.charToGlyphIndex('あ');
    expect(glyphIdx).toBeGreaterThan(0);

    const vmtx = extractSfntTableBytes(compiled.buffer, 'vmtx');
    expect(vmtx).not.toBeNull();
    const vmtxView = new DataView(vmtx!.buffer, vmtx!.byteOffset, vmtx!.byteLength);
    expect(vmtxView.getUint16(glyphIdx * 4, false)).toBe(840);
    expect(vmtxView.getInt16(glyphIdx * 4 + 2, false)).toBe(55);

    const vorg = extractSfntTableBytes(compiled.buffer, 'VORG');
    expect(vorg).not.toBeNull();
    const vorgView = new DataView(vorg!.buffer, vorg!.byteOffset, vorg!.byteLength);
    expect(vorgView.getInt16(4, false)).toBe(880); // defaultVertOriginY
    expect(vorgView.getUint16(6, false)).toBe(1); // 1 per-glyph override
    expect(vorgView.getUint16(8, false)).toBe(glyphIdx);
    expect(vorgView.getInt16(10, false)).toBe(910);
  });

  it('writes italic hhea caretSlope and head.macStyle italic bit when italicAngle is set', () => {
    const proj = createMockProject({
      metadata: {
        ...createMockProject().metadata,
        styleName: 'Italic',
        italicAngle: -12,
      },
      glyphs: {
        0x41: { unicode: 0x41, char: 'A', name: 'A', advanceWidth: 700, lsb: 0, contours: [sampleRect()] },
      },
    });
    const compiled = compileFont(proj, { skipBlobUrl: true, scaleFactor: 1.0 });
    const reparsed: any = opentype.parse(compiled.buffer);

    expect(reparsed.tables.hhea.caretSlopeRise).toBe(1000);
    expect(reparsed.tables.hhea.caretSlopeRun).toBeGreaterThan(0);
    expect(reparsed.tables.post.italicAngle).toBeCloseTo(-12, 1);
    expect(reparsed.tables.head.macStyle & 0x0002).toBe(0x0002);
  });

  it('sets head.macStyle italic bit and OS/2.fsSelection italic bit when styleName is Italic with italicAngle 0', () => {
    const proj = createMockProject({
      metadata: {
        ...createMockProject().metadata,
        styleName: 'Italic',
        italicAngle: 0,
      },
      glyphs: {
        0x41: { unicode: 0x41, char: 'A', name: 'A', advanceWidth: 700, lsb: 0, contours: [sampleRect()] },
      },
    });
    const compiled = compileFont(proj, { skipBlobUrl: true, scaleFactor: 1.0 });
    const reparsed: any = opentype.parse(compiled.buffer);

    expect(reparsed.tables.head.macStyle & 0x0002).toBe(0x0002);
    expect(reparsed.tables.os2.fsSelection & 0x0001).toBe(0x0001);
  });

  it('audits ivsVariants and internalGlyphs outlines in auditPreExportOutlines', () => {
    const overflowRect: PathContour = {
      id: 'ovf',
      closed: true,
      nodes: [
        { id: 'n1', x: Number.NaN, y: 0, type: 'corner' },
        { id: 'n2', x: 500, y: 0, type: 'corner' },
        { id: 'n3', x: 500, y: 500, type: 'corner' },
      ],
    };
    const proj = createMockProject({
      glyphs: {
        0x3042: { unicode: 0x3042, char: 'あ', name: 'uni3042', advanceWidth: 1000, lsb: 0, contours: [sampleRect()] },
      },
      ivsVariants: {
        '3042_E0100': {
          id: '3042_E0100',
          baseUnicode: 0x3042,
          selectorCode: 0xe0100,
          glyph: {
            unicode: 0x3042,
            char: 'あ',
            name: 'uni3042_E0100',
            advanceWidth: 1000,
            lsb: 0,
            contours: [overflowRect],
          },
        },
      },
      internalGlyphs: {
        alt_1: {
          unicode: 0,
          char: '',
          name: 'alt_1',
          advanceWidth: 1000,
          lsb: 0,
          contours: [overflowRect],
        },
      },
    });
    const audit = auditPreExportOutlines(proj, 'ttf', 1.0);
    expect(audit.totalGlyphs).toBe(3);
    expect(audit.blockingErrors.some((msg) => msg.includes('2 件'))).toBe(true);
  });

  it('drops enabled ligatures in subset when substituteUnicode glyph is missing from project.glyphs', () => {
    const proj = createMockProject({
      glyphs: {
        0x0066: { unicode: 0x0066, char: 'f', name: 'f', advanceWidth: 400, lsb: 0, contours: [sampleRect()] },
        0x0069: { unicode: 0x0069, char: 'i', name: 'i', advanceWidth: 400, lsb: 0, contours: [sampleRect()] },
      },
      openTypeFeatures: {
        enabled: true,
        verticalWriting: { enabled: false, defaultVertAdvance: 1000, vertOriginY: 880, substitutions: [] },
        ligatures: [
          {
            id: 'lig-fi',
            inputChars: ['f', 'i'],
            substituteUnicode: 0xfb01, // not in project.glyphs
            enabled: true,
          },
        ],
        customKerningPairs: [],
      } as any,
    });
    const subset = buildFontSubsetProject(proj, 'custom_text', 'fi');
    expect(subset.openTypeFeatures?.ligatures).toEqual([]);
  });
});
