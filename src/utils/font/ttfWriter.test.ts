// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as opentype from 'opentype.js';
import { compileFont } from './compilerCore';
import {
  convertOtfBufferToTtf,
  convertOpenTypePathToTrueTypeContours,
} from './ttfWriter';
import { extractSfntTableBytes } from './cmapTable';
import { auditPreExportOutlines } from './validation';
import { buildExportFontFilename, downloadFont } from './io';
import { FontProject, PathContour } from '../../types';

function makeContour(
  id: string,
  points: Array<{ x: number; y: number; hxIn?: number; hyIn?: number; hxOut?: number; hyOut?: number }>,
  closed = true
): PathContour {
  return {
    id,
    closed,
    nodes: points.map((p, idx) => ({
      id: `${id}-n${idx}`,
      x: p.x,
      y: p.y,
      type: p.hxIn !== undefined || p.hxOut !== undefined ? 'smooth' : 'corner',
      handleIn: p.hxIn !== undefined && p.hyIn !== undefined ? { x: p.hxIn, y: p.hyIn } : null,
      handleOut: p.hxOut !== undefined && p.hyOut !== undefined ? { x: p.hxOut, y: p.hyOut } : null,
    })),
  };
}

function makeRect(id: string, x1: number, y1: number, x2: number, y2: number): PathContour {
  return makeContour(id, [
    { x: x1, y: y1 },
    { x: x2, y: y1 },
    { x: x2, y: y2 },
    { x: x1, y: y2 },
  ]);
}

function makeCurvedCircle(id: string, cx: number, cy: number, r: number): PathContour {
  const k = Math.round(r * 0.55228);
  return makeContour(id, [
    { x: cx, y: cy - r, hxIn: cx - k, hyIn: cy - r, hxOut: cx + k, hyOut: cy - r },
    { x: cx + r, y: cy, hxIn: cx + r, hyIn: cy - k, hxOut: cx + r, hyOut: cy + k },
    { x: cx, y: cy + r, hxIn: cx + k, hyIn: cy + r, hxOut: cx - k, hyOut: cy + r },
    { x: cx - r, y: cy, hxIn: cx - r, hyIn: cy + k, hxOut: cx - r, hyOut: cy - k },
  ]);
}

function createProject(overrides: Partial<FontProject> = {}): FontProject {
  return {
    id: 'ttf-test-proj',
    name: 'TTFTestFont',
    createdAt: 1000,
    updatedAt: 1000,
    metadata: {
      familyName: 'TTFTestFont',
      styleName: 'Regular',
      designer: 'Tester',
      copyright: 'Copyright 2026',
      license: 'OFL',
      licenseUrl: '',
      version: '1.0',
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      lineGap: 100,
      capHeight: 700,
      xHeight: 500,
    },
    glyphs: {
      0x0020: {
        unicode: 0x0020,
        char: ' ',
        name: 'space',
        advanceWidth: 500,
        lsb: 0,
        contours: [],
      },
      0x0041: {
        unicode: 0x0041,
        char: 'A',
        name: 'A',
        advanceWidth: 700,
        lsb: 50,
        contours: [makeRect('outer-A', 100, 100, 600, 750), makeRect('hole-A', 250, 250, 450, 500)],
      },
      0x3042: {
        unicode: 0x3042,
        char: 'あ',
        name: 'uni3042',
        advanceWidth: 1000,
        lsb: 80,
        contours: [makeCurvedCircle('curve-a', 500, 500, 320)],
      },
      0x300c: {
        unicode: 0x300c,
        char: '「',
        name: 'uni300C',
        advanceWidth: 1000,
        lsb: 80,
        contours: [makeRect('lbracket', 200, 150, 700, 750)],
      },
      0xfe41: {
        unicode: 0xfe41,
        char: '﹁',
        name: 'uniFE41',
        advanceWidth: 1000,
        lsb: 80,
        contours: [makeRect('vbracket', 150, 200, 750, 700)],
      },
      0x845b: {
        unicode: 0x845b,
        char: '葛',
        name: 'uni845B',
        advanceWidth: 1000,
        lsb: 50,
        contours: [makeRect('katsu-base', 120, 120, 880, 880)],
      },
    },
    ivsVariants: {
      '845B_E0100': {
        id: '845B_E0100',
        baseUnicode: 0x845b,
        selectorCode: 0xe0100,
        glyph: {
          unicode: 0x845b,
          char: '葛',
          name: 'uni845B.uE0100',
          advanceWidth: 1000,
          lsb: 60,
          contours: [makeRect('katsu-ivs', 140, 140, 860, 860)],
        },
      },
    },
    kerning: {
      'A,あ': -40,
    },
    openTypeFeatures: {
      enabled: true,
      verticalWriting: {
        enabled: true,
        defaultVertAdvance: 1000,
        vertOriginY: 880,
        substitutions: [
          {
            id: 'v-lbracket',
            sourceUnicode: 0x300c,
            vertUnicode: 0xfe41,
            enabled: true,
          },
        ],
      },
      ligatures: [],
      customKerningPairs: [],
      palt: {
        enabled: true,
        autoDerivePalt: true,
        autoDeriveVpal: false,
        opticalSideBearingPercent: 5,
        paltList: [],
        vpalList: [],
      },
    },
    ...overrides,
  };
}

describe('TrueType (.ttf) Binary Export & Pre-Export Validation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('compiles OTF with OTTO+CFF and TTF with 0x00010000+glyf/loca/maxp-v1/post-v2 without CFF/VORG', () => {
    const project = createProject();
    const otfCompiled = compileFont(project, { format: 'otf', skipBlobUrl: true, scaleFactor: 1.0 });
    const ttfCompiled = compileFont(project, { format: 'ttf', skipBlobUrl: true, scaleFactor: 1.0 });

    const otfView = new DataView(otfCompiled.buffer);
    expect(otfView.getUint32(0, false)).toBe(0x4f54544f); // 'OTTO'
    expect(extractSfntTableBytes(otfCompiled.buffer, 'CFF ')).not.toBeNull();

    const ttfView = new DataView(ttfCompiled.buffer);
    expect(ttfView.getUint32(0, false)).toBe(0x00010000); // TrueType SFNT

    expect(extractSfntTableBytes(ttfCompiled.buffer, 'glyf')).not.toBeNull();
    expect(extractSfntTableBytes(ttfCompiled.buffer, 'loca')).not.toBeNull();
    expect(extractSfntTableBytes(ttfCompiled.buffer, 'head')).not.toBeNull();
    expect(extractSfntTableBytes(ttfCompiled.buffer, 'CFF ')).toBeNull();
    expect(extractSfntTableBytes(ttfCompiled.buffer, 'VORG')).toBeNull();

    const maxpBytes = extractSfntTableBytes(ttfCompiled.buffer, 'maxp')!;
    expect(maxpBytes.length).toBe(32);
    expect(new DataView(maxpBytes.buffer, maxpBytes.byteOffset, maxpBytes.byteLength).getUint32(0, false)).toBe(
      0x00010000
    );

    const postBytes = extractSfntTableBytes(ttfCompiled.buffer, 'post')!;
    expect(new DataView(postBytes.buffer, postBytes.byteOffset, postBytes.byteLength).getUint32(0, false)).toBe(
      0x00020000
    );

    // Common OpenType / layout / vertical / IVS tables preserved
    expect(extractSfntTableBytes(ttfCompiled.buffer, 'GSUB')).not.toBeNull();
    expect(extractSfntTableBytes(ttfCompiled.buffer, 'GPOS')).not.toBeNull();
    expect(extractSfntTableBytes(ttfCompiled.buffer, 'kern')).not.toBeNull();
    expect(extractSfntTableBytes(ttfCompiled.buffer, 'vhea')).not.toBeNull();
    expect(extractSfntTableBytes(ttfCompiled.buffer, 'vmtx')).not.toBeNull();

    // Verify cmap Format 14 (IVS) subtable is present in TTF cmap table
    const cmapBytes = extractSfntTableBytes(ttfCompiled.buffer, 'cmap')!;
    const cmapView = new DataView(cmapBytes.buffer, cmapBytes.byteOffset, cmapBytes.byteLength);
    const numTables = cmapView.getUint16(2, false);
    const formats: number[] = [];
    for (let i = 0; i < numTables; i++) {
      const subOffset = cmapView.getUint32(4 + i * 8 + 4, false);
      formats.push(cmapView.getUint16(subOffset, false));
    }
    expect(formats).toContain(14);

    // Round-trip parse with opentype.js
    const parsedTtf = opentype.parse(ttfCompiled.buffer);
    expect(parsedTtf.outlinesFormat).toBe('truetype');
    expect(parsedTtf.charToGlyphIndex('A')).toBeGreaterThan(0);
    expect(parsedTtf.charToGlyphIndex('あ')).toBeGreaterThan(0);
    expect(parsedTtf.charToGlyphIndex('葛')).toBeGreaterThan(0);
    expect(parsedTtf.charToGlyphIndex(' ')).toBeGreaterThan(0);

    const glyphCurved = parsedTtf.charToGlyph('あ');
    expect(glyphCurved.path.commands.some((c) => c.type === 'Q')).toBe(true);
    expect(glyphCurved.path.commands.some((c) => c.type === 'C')).toBe(false);
    expect(parsedTtf.getKerningValue(parsedTtf.charToGlyph('A'), parsedTtf.charToGlyph('あ'))).toBe(-40);
  });

  it('converts cubic Bezier paths into TrueType integer contours with implied midpoints compacted', () => {
    const path = new opentype.Path();
    path.moveTo(100, 100);
    path.curveTo(100, 300, 300, 500, 500, 500);
    path.curveTo(700, 500, 900, 300, 900, 100);
    path.lineTo(100, 100);
    path.close();

    const ttContours = convertOpenTypePathToTrueTypeContours(path, 0.5);
    expect(ttContours.length).toBe(1);
    expect(ttContours[0].length).toBeGreaterThan(4);
    for (const pt of ttContours[0]) {
      expect(Number.isInteger(pt.x)).toBe(true);
      expect(Number.isInteger(pt.y)).toBe(true);
    }
  });

  it('switches loca from short to long format automatically when total glyf bytes exceed 131070', () => {
    // Build a dense 360-point spiky circle contour (~1400 glyf bytes per glyph) across 110 glyphs (> 150 KB glyf)
    const denseNodes: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 360; i++) {
      const a = (i / 360) * Math.PI * 2;
      const r = i % 2 === 0 ? 350 : 280;
      denseNodes.push({
        x: Math.round(500 + Math.cos(a) * r),
        y: Math.round(500 + Math.sin(a) * r),
      });
    }
    const denseContour = makeContour('dense', denseNodes);

    const glyphs: FontProject['glyphs'] = {};
    for (let i = 0; i < 190; i++) {
      const unicode = 0x4e00 + i;
      glyphs[unicode] = {
        unicode,
        char: String.fromCodePoint(unicode),
        name: `uni${unicode.toString(16).toUpperCase()}`,
        advanceWidth: 1000,
        lsb: 50,
        contours: [denseContour],
      };
    }

    const baseProject = createProject({
      glyphs,
      ivsVariants: undefined,
      kerning: undefined,
    });
    const otf = compileFont(baseProject, {
      format: 'otf',
      skipBlobUrl: true,
      scaleFactor: 1.0,
      normalizeWinding: false,
      balanceSideBearings: false,
    });
    const glyphObjs: opentype.Glyph[] = [];
    for (let i = 0; i < otf.font.glyphs.length; i++) {
      glyphObjs.push(otf.font.glyphs.get(i));
    }

    const ttfResult = convertOtfBufferToTtf(otf.buffer, glyphObjs);
    expect(ttfResult.locaFormat).toBe('long');
    const headBytes = extractSfntTableBytes(ttfResult.buffer, 'head')!;
    const headView = new DataView(headBytes.buffer, headBytes.byteOffset, headBytes.byteLength);
    expect(headView.getInt16(50, false)).toBe(1);

    const parsedLong = opentype.parse(ttfResult.buffer);
    const lastChar = String.fromCodePoint(0x4e00 + 189);
    const lastGid = parsedLong.charToGlyphIndex(lastChar);
    expect(lastGid).toBeGreaterThan(0);
    expect(parsedLong.glyphs.get(lastGid).path.commands.length).toBeGreaterThan(100);
  });

  it('throws clear Japanese error on TrueType int16 overflow and classifies blocking errors & warnings in auditPreExportOutlines', () => {
    // 1) int16 overflow check in auditPreExportOutlines
    const overflowProj = createProject({
      glyphs: {
        0x0041: {
          unicode: 0x0041,
          char: 'A',
          name: 'A',
          advanceWidth: 1000,
          lsb: 0,
          contours: [makeRect('huge', 0, 0, 40000, 800)],
        },
      },
      ivsVariants: undefined,
    });
    const ttfAudit = auditPreExportOutlines(overflowProj, 'ttf');
    expect(ttfAudit.stats.int16OverflowGlyphs).toBe(1);
    expect(ttfAudit.blockingErrors.some((e) => e.includes('16ビット座標上限'))).toBe(true);

    // OTF audit allows >32767 without blocking on int16 limit
    const otfAudit = auditPreExportOutlines(overflowProj, 'otf');
    expect(otfAudit.blockingErrors.length).toBe(0);

    // convertOtfBufferToTtf directly throws localized int16 error
    const otfCompiled = compileFont(overflowProj, {
      format: 'otf',
      skipBlobUrl: true,
      scaleFactor: 1.0,
      balanceSideBearings: false,
    });
    const glyphs: opentype.Glyph[] = [];
    for (let i = 0; i < otfCompiled.font.glyphs.length; i++) {
      glyphs.push(otfCompiled.font.glyphs.get(i));
    }
    expect(() => convertOtfBufferToTtf(otfCompiled.buffer, glyphs)).toThrow(/16ビット整数座標範囲/);

    // 2) Warnings classification: open contour, 2-node zero area, self-intersection, >350 nodes, non-finite
    const manyNodes = Array.from({ length: 360 }, (_, idx) => ({
      x: Math.round(500 + Math.cos((idx / 360) * Math.PI * 2) * 300),
      y: Math.round(500 + Math.sin((idx / 360) * Math.PI * 2) * 300),
    }));
    const selfCross = makeContour('cross', [
      { x: 100, y: 100 },
      { x: 600, y: 600 },
      { x: 600, y: 100 },
      { x: 100, y: 600 },
    ]);
    const warnProj = createProject({
      ivsVariants: undefined,
      glyphs: {
        0x0041: {
          unicode: 0x0041,
          char: 'A',
          name: 'A',
          advanceWidth: 1000,
          lsb: 50,
          contours: [makeContour('open', [{ x: 100, y: 100 }, { x: 400, y: 100 }, { x: 400, y: 500 }], false)],
        },
        0x0042: {
          unicode: 0x0042,
          char: 'B',
          name: 'B',
          advanceWidth: 1000,
          lsb: 50,
          contours: [makeContour('two', [{ x: 100, y: 100 }, { x: 400, y: 400 }], true)],
        },
        0x0043: {
          unicode: 0x0043,
          char: 'C',
          name: 'C',
          advanceWidth: 1000,
          lsb: 50,
          contours: [selfCross],
        },
        0x0044: {
          unicode: 0x0044,
          char: 'D',
          name: 'D',
          advanceWidth: 1000,
          lsb: 50,
          contours: [makeContour('many', manyNodes)],
        },
        0x0045: {
          unicode: 0x0045,
          char: 'E',
          name: 'E',
          advanceWidth: 1000,
          lsb: 50,
          contours: [makeContour('nan-c', [{ x: NaN, y: 100 }, { x: 200, y: 200 }, { x: 100, y: 300 }])],
        },
      },
    });
    const warnAudit = auditPreExportOutlines(warnProj, 'ttf');
    expect(warnAudit.stats.openContourGlyphs).toBe(1);
    expect(warnAudit.stats.zeroAreaGlyphs).toBe(1);
    expect(warnAudit.stats.selfIntersectingGlyphs).toBeGreaterThanOrEqual(1);
    expect(warnAudit.stats.excessiveNodeGlyphs).toBe(1);
    expect(warnAudit.blockingErrors.some((e) => e.includes('NaN/Infinity'))).toBe(true);
    expect(warnAudit.warnings.length).toBeGreaterThanOrEqual(4);
  });

  it('builds .ttf export filename and triggers font/ttf Blob download via io.ts', () => {
    const project = createProject({
      ivsVariants: undefined,
      kerning: undefined,
    });
    expect(buildExportFontFilename(project.metadata, 'ttf')).toBe('TTFTestFont-Regular.ttf');
    expect(buildExportFontFilename(project.metadata, 'otf')).toBe('TTFTestFont-Regular.otf');

    const blobs: Blob[] = [];
    const anchors: Array<{ download: string; click: ReturnType<typeof vi.fn> }> = [];
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    const origCreateElement = document.createElement.bind(document);

    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn((b: Blob) => {
        blobs.push(b);
        return 'blob:test-ttf';
      }),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName.toLowerCase() === 'a') {
        const fakeAnchor = {
          href: '',
          download: '',
          click: vi.fn(),
          style: {},
        } as unknown as HTMLAnchorElement;
        anchors.push({ download: '', click: fakeAnchor.click as unknown as ReturnType<typeof vi.fn> });
        Object.defineProperty(fakeAnchor, 'download', {
          get: () => anchors[anchors.length - 1].download,
          set: (val: string) => {
            anchors[anchors.length - 1].download = val;
          },
        });
        return fakeAnchor;
      }
      return origCreateElement(tagName);
    });
    vi.spyOn(document.body, 'appendChild').mockImplementation((node) => node);
    vi.spyOn(document.body, 'removeChild').mockImplementation((node) => node);

    try {
      downloadFont(project, 'ttf', { scaleFactor: 1.0 });
      expect(blobs.length).toBe(1);
      expect(blobs[0].type).toBe('font/ttf');
      expect(anchors[0].download).toBe('TTFTestFont-Regular.ttf');
      expect(anchors[0].click).toHaveBeenCalledTimes(1);
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });
});
