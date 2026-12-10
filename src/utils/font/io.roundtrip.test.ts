// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { compress as compressWoff2 } from 'woff2-encoder';
import { compileFont } from './compilerCore';
import { loadFontFromFile } from './io';
import { createDefaultOpenTypeFeatures, createDefaultProject } from './projectDefaults';
import { FontProject, GlyphData } from '../../types';

function makeBoxGlyph(unicode: number, char: string, name: string, offsetX = 0): GlyphData {
  return {
    unicode,
    char,
    name,
    advanceWidth: 1000,
    lsb: 100,
    contours: [
      {
        id: `c-${name}`,
        closed: true,
        nodes: [
          { id: `n1-${name}`, x: 100 + offsetX, y: 150, type: 'corner' },
          { id: `n2-${name}`, x: 400 + offsetX, y: 150, type: 'corner' },
          { id: `n3-${name}`, x: 400 + offsetX, y: 650, type: 'corner' },
          { id: `n4-${name}`, x: 100 + offsetX, y: 650, type: 'corner' },
        ],
      },
    ],
  };
}

describe('External font compile -> import roundtrip preservation (Task 1-3)', () => {
  it('roundtrips WOFF2 binary, pair kerning, and unencoded GSUB vert/liga glyphs cleanly', async () => {
    const base = createDefaultProject();
    const otFeatures = createDefaultOpenTypeFeatures();
    const project: FontProject = {
      ...base,
      id: 'roundtrip-proj',
      name: 'RoundtripFont',
      metadata: {
        ...base.metadata,
        familyName: 'RoundtripFont',
        styleName: 'Regular',
      },
      glyphs: {
        [65]: makeBoxGlyph(65, 'A', 'A'),
        [86]: makeBoxGlyph(86, 'V', 'V'),
        [102]: makeBoxGlyph(102, 'f', 'f'),
        [105]: makeBoxGlyph(105, 'i', 'i'),
        [0x300c]: makeBoxGlyph(0x300c, '「', 'uni300C'),
      },
      internalGlyphs: {
        vert_300C: makeBoxGlyph(0, '', 'uni300C.vert', 120),
        liga_fi: makeBoxGlyph(0, '', 'f_i', 60),
      },
      kerning: {
        'A,V': -75,
      },
      openTypeFeatures: {
        ...otFeatures,
        enabled: true,
        verticalWriting: {
          ...otFeatures.verticalWriting,
          enabled: true,
          substitutions: [
            {
              id: 'vert-corner-bracket',
              sourceUnicode: 0x300c,
              vertUnicode: 0x300c,
              vertInternalGlyphId: 'vert_300C',
              enabled: true,
            },
          ],
        },
        ligatures: [
          {
            id: 'lig-fi',
            type: 'liga',
            name: 'fi',
            inputChars: ['f', 'i'],
            substituteUnicode: 0,
            substituteInternalGlyphId: 'liga_fi',
            enabled: true,
          },
        ],
      },
    };

    const compiled = compileFont(project, {
      format: 'otf',
      skipBlobUrl: true,
      balanceSideBearings: false,
      normalizeWinding: false,
    });
    const woff2Bytes = await compressWoff2(new Uint8Array(compiled.buffer));
    const woff2File = {
      name: 'RoundtripFont.woff2',
      size: woff2Bytes.byteLength,
      arrayBuffer: async () =>
        woff2Bytes.buffer.slice(woff2Bytes.byteOffset, woff2Bytes.byteOffset + woff2Bytes.byteLength),
    } as unknown as File;

    const imported = await loadFontFromFile(woff2File);
    expect(imported.metadata.familyName).toBe('RoundtripFont');
    expect(imported.glyphs[65]).toBeDefined();
    expect(imported.kerning?.['A,V']).toBe(-75);
    expect(imported.report.kerningPairsImported).toBeGreaterThanOrEqual(1);
    expect(imported.report.verticalSubstitutionsImported).toBeGreaterThanOrEqual(1);
    expect(imported.report.ligaturesImported).toBeGreaterThanOrEqual(1);
    expect(imported.report.internalGlyphsImported).toBe(2);

    // Recompile the imported project and inspect raw GSUB/GPOS via opentype.parse
    const recompiled = compileFont(
      {
        ...base,
        metadata: { ...base.metadata, ...imported.metadata },
        glyphs: imported.glyphs,
        internalGlyphs: imported.internalGlyphs,
        kerning: imported.kerning,
        openTypeFeatures: imported.openTypeFeatures,
      },
      { format: 'otf', skipBlobUrl: true, balanceSideBearings: false }
    );
    const parsedRecompiled = opentype.parse(recompiled.buffer);
    expect(parsedRecompiled.tables.gsub?.features?.some((f: { tag: string }) => f.tag === 'vert')).toBe(true);
    expect(parsedRecompiled.tables.gsub?.features?.some((f: { tag: string }) => f.tag === 'liga')).toBe(true);
    expect(parsedRecompiled.tables.gpos || parsedRecompiled.tables.kern).toBeTruthy();
  });
});
