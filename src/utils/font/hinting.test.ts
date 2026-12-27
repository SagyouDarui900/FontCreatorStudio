import { describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { FontProject, GlyphData } from '../../types';
import { compileFont } from './compilerCore';
import { extractSfntTableBytes } from './cmapTable';
import {
  analyzeProjectHinting,
  buildCvtTableBytes,
  buildGaspTableBytes,
  buildPrepTableBytes,
  extractContoursStemBands,
  generateSimpleGlyphHintInstructions,
} from './hinting';

function makeBoxGlyph(unicode: number, char: string): GlyphData {
  // Double-rectangle letter 'O'-like ring with clear 80-unit vertical & horizontal stems
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    advanceWidth: 1000,
    lsb: 120,
    contours: [
      {
        id: `outer-${unicode}`,
        closed: true,
        nodes: [
          { id: 'o1', x: 120, y: 120, type: 'corner' },
          { id: 'o2', x: 880, y: 120, type: 'corner' },
          { id: 'o3', x: 880, y: 880, type: 'corner' },
          { id: 'o4', x: 120, y: 880, type: 'corner' },
        ],
      },
      {
        id: `inner-${unicode}`,
        closed: true,
        nodes: [
          { id: 'i1', x: 200, y: 200, type: 'corner' },
          { id: 'i2', x: 200, y: 800, type: 'corner' },
          { id: 'i3', x: 800, y: 800, type: 'corner' },
          { id: 'i4', x: 800, y: 200, type: 'corner' },
        ],
      },
    ],
  };
}

function makeProject(psAutoHint: boolean, ttHint: boolean): FontProject {
  return {
    id: 'hint-test',
    name: 'HintTest',
    metadata: {
      familyName: 'HintTest',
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
      0x0048: makeBoxGlyph(0x0048, 'H'),
      0x3042: makeBoxGlyph(0x3042, 'あ'),
    },
    openTypeFeatures: {
      enabled: true,
      verticalWriting: { enabled: false, defaultVertAdvance: 1000, vertOriginY: 880, substitutions: [] },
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
      hintSettings: {
        psAutoHint,
        ttHint,
      },
    },
    createdAt: 1000,
    updatedAt: 1000,
  };
}

describe('PS (CFF) & TrueType hinting compilation', () => {
  it('extracts horizontal and vertical stems from ring glyph contours', () => {
    const glyph = makeBoxGlyph(0x004f, 'O');
    const stems = extractContoursStemBands(glyph.contours, 1000);
    expect(stems.vStems.some((s) => s.width === 80)).toBe(true);
    expect(stems.hStems.some((s) => s.width === 80)).toBe(true);

    const profile = analyzeProjectHinting(makeProject(true, true));
    expect(profile.blueValues.length).toBeGreaterThanOrEqual(2);
    expect(profile.stdHW).toBeGreaterThan(0);
    expect(profile.stdVW).toBeGreaterThan(0);
  });

  it('builds valid gasp, cvt, prep tables and simple glyph hint instructions', () => {
    const gasp = buildGaspTableBytes([
      { ppem: 8, flags: 0x0002 },
      { ppem: 0xffff, flags: 0x000f },
    ]);
    const dv = new DataView(gasp.buffer);
    expect(dv.getUint16(0, false)).toBe(1);
    expect(dv.getUint16(2, false)).toBe(2);

    const cvt = buildCvtTableBytes([70, 82]);
    const cvtView = new DataView(cvt.buffer);
    expect(cvtView.getInt16(0, false)).toBe(70);
    expect(cvtView.getInt16(2, false)).toBe(82);

    const prep = buildPrepTableBytes(4);
    expect(prep.length).toBe(7);

    const instr = generateSimpleGlyphHintInstructions([
      [
        { x: 100, y: 0, onCurve: true },
        { x: 500, y: 0, onCurve: true },
        { x: 500, y: 700, onCurve: true },
        { x: 100, y: 700, onCurve: true },
      ],
    ]);
    expect(instr.length).toBeGreaterThan(4);
  });

  it('compiles OTF with PS CFF Private DICT hinting & Type 2 stems parseable by opentype.js', () => {
    const res = compileFont(makeProject(true, false), {
      format: 'otf',
      skipBlobUrl: true,
    });
    const unhintedRes = compileFont(makeProject(false, false), {
      format: 'otf',
      skipBlobUrl: true,
    });
    const cffBytes = extractSfntTableBytes(res.buffer, 'CFF ');
    const unhintedCffBytes = extractSfntTableBytes(unhintedRes.buffer, 'CFF ');
    expect(cffBytes).not.toBeNull();
    expect(unhintedCffBytes).not.toBeNull();
    expect(cffBytes!.length).toBeGreaterThan(unhintedCffBytes!.length);

    const parsed = opentype.parse(res.buffer);
    const topDict = (parsed.tables as Record<string, any>).cff?.topDict;
    expect(topDict?._privateDict).toBeDefined();
    expect(topDict?.private?.[0]).toBeGreaterThan(15);

    // Check glyph rendering still works cleanly with Type 2 hstem/vstem bytes injected
    const glyphH = parsed.charToGlyph('H');
    expect(glyphH).toBeDefined();
    expect(glyphH.getPath(0, 800, 1000).commands.length).toBeGreaterThan(4);
  });

  it('compiles TTF with gasp, cvt , prep, and glyph instructions parseable by opentype.js', () => {
    const res = compileFont(makeProject(false, true), {
      format: 'ttf',
      skipBlobUrl: true,
    });
    expect(extractSfntTableBytes(res.buffer, 'gasp')).not.toBeNull();
    expect(extractSfntTableBytes(res.buffer, 'cvt ')).not.toBeNull();
    expect(extractSfntTableBytes(res.buffer, 'prep')).not.toBeNull();

    const parsed = opentype.parse(res.buffer);
    const maxp = (parsed.tables as Record<string, any>).maxp;
    expect(maxp.version).toBe(1);
    expect(maxp.maxZones).toBe(2);
    expect(maxp.maxSizeOfInstructions).toBeGreaterThan(0);
  });

  it('transforms Bezier handles to font Y-up coordinates inside analyzeProjectHinting', () => {
    const project = makeProject(true, true);
    const mkCircle = (id: string, r: number, cx = 500, cy = 500) => {
      const k = Math.round(r * 0.5523);
      return {
        id,
        closed: true,
        nodes: [
          { id: `${id}-n0`, x: cx, y: cy - r, type: 'smooth' as const, handleIn: { x: cx - k, y: cy - r }, handleOut: { x: cx + k, y: cy - r } },
          { id: `${id}-n1`, x: cx + r, y: cy, type: 'smooth' as const, handleIn: { x: cx + r, y: cy - k }, handleOut: { x: cx + r, y: cy + k } },
          { id: `${id}-n2`, x: cx, y: cy + r, type: 'smooth' as const, handleIn: { x: cx + k, y: cy + r }, handleOut: { x: cx - k, y: cy + r } },
          { id: `${id}-n3`, x: cx - r, y: cy, type: 'smooth' as const, handleIn: { x: cx - r, y: cy + k }, handleOut: { x: cx - r, y: cy - k } },
        ],
      };
    };
    project.glyphs = {
      0x004f: {
        unicode: 0x004f,
        char: 'O',
        name: 'O',
        advanceWidth: 1000,
        lsb: 140,
        contours: [mkCircle('outer', 360), mkCircle('inner', 280)],
      },
    };
    // Compare fallback path (canvas Y-down -> font Y-up) against explicitly transformed Y-up stems
    const baselineY = 800;
    const toFontContours = project.glyphs[0x004f].contours.map((c) => ({
      ...c,
      nodes: c.nodes.map((n) => ({
        ...n,
        y: baselineY - n.y,
        handleIn: n.handleIn ? { x: n.handleIn.x, y: baselineY - n.handleIn.y } : null,
        handleOut: n.handleOut ? { x: n.handleOut.x, y: baselineY - n.handleOut.y } : null,
      })),
    }));
    const expected = analyzeProjectHinting(project, {
      compiledGlyphStems: [extractContoursStemBands(toFontContours, 1000)],
    });
    const actual = analyzeProjectHinting(project);
    expect(actual.glyphStemCount).toBe(expected.glyphStemCount);
    expect(actual.stdHW).toBe(expected.stdHW);
    expect(actual.stdVW).toBe(expected.stdVW);
    expect(actual.stemSnapH).toEqual(expected.stemSnapH);
    expect(actual.stemSnapV).toEqual(expected.stemSnapV);
  });
});
