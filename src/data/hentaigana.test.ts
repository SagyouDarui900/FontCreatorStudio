// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { HENTAIGANA_LIST } from './hentaigana';
import { compileFont } from '../utils/font/compilerCore';
import { extractSfntTableBytes } from '../utils/font/cmapTable';
import { loadFontFromFile } from '../utils/font/io';
import { createDefaultProject } from '../utils/font/projectDefaults';
import type { FontProject } from '../types';

function getCmapFormats(buffer: ArrayBuffer): number[] {
  const cmapBytes = extractSfntTableBytes(buffer, 'cmap');
  if (!cmapBytes) return [];
  const view = new DataView(cmapBytes.buffer, cmapBytes.byteOffset, cmapBytes.byteLength);
  const numTables = view.getUint16(2, false);
  const formats: number[] = [];
  for (let i = 0; i < numTables; i++) {
    const subOffset = view.getUint32(4 + i * 8 + 4, false);
    if (subOffset + 2 <= cmapBytes.byteLength) {
      formats.push(view.getUint16(subOffset, false));
    }
  }
  return formats;
}

describe('HENTAIGANA_LIST', () => {
  it('covers U+1B001..U+1B122 with 290 unique BMP-out entries', () => {
    expect(HENTAIGANA_LIST).toHaveLength(290);
    const codes = HENTAIGANA_LIST.map((e) => e.code);
    expect(new Set(codes).size).toBe(290);
    expect(codes[0]).toBe(0x1b001);
    expect(codes[codes.length - 1]).toBe(0x1b122);

    for (const entry of HENTAIGANA_LIST) {
      expect(entry.code).toBeGreaterThan(0xffff);
      expect(entry.char.length).toBe(2); // UTF-16 surrogate pair
      expect(Array.from(entry.char)).toHaveLength(1);
      expect(entry.char.codePointAt(0)).toBe(entry.code);
      expect(entry.reading.length).toBeGreaterThan(0);
      expect(entry.name.length).toBeGreaterThan(0);
      if (entry.code <= 0x1b11f) {
        expect(entry.jibo.length).toBeGreaterThan(0);
      }
    }
  });

  it('includes expected reading and jibo metadata', () => {
    const a1 = HENTAIGANA_LIST.find((e) => e.code === 0x1b002);
    expect(a1).toBeDefined();
    expect(a1?.reading).toBe('あ');
    expect(a1?.jibo).toBe('安');
    const a2 = HENTAIGANA_LIST.find((e) => e.code === 0x1b003);
    expect(a2?.jibo).toBe('愛');
  });

  it('round-trips a BMP-out hentaigana glyph through cmap format 12 on TTF export/import', async () => {
    const entry = HENTAIGANA_LIST.find((e) => e.code === 0x1b002)!;
    const base = createDefaultProject();
    const project: FontProject = {
      ...base,
      id: 'hentaigana-roundtrip',
      name: 'HentaiganaTest',
      metadata: {
        ...base.metadata,
        familyName: 'HentaiganaTest',
        styleName: 'Regular',
      },
      glyphs: {
        [entry.code]: {
          unicode: entry.code,
          char: entry.char,
          name: 'u1B002',
          advanceWidth: 1000,
          lsb: 100,
          contours: [
            {
              id: 'c1',
              closed: true,
              nodes: [
                { id: 'n1', x: 100, y: 150, type: 'corner' },
                { id: 'n2', x: 600, y: 150, type: 'corner' },
                { id: 'n3', x: 600, y: 650, type: 'corner' },
                { id: 'n4', x: 100, y: 650, type: 'corner' },
              ],
            },
          ],
        },
      },
    };

    const compiled = compileFont(project, {
      format: 'ttf',
      skipBlobUrl: true,
      balanceSideBearings: false,
      normalizeWinding: false,
    });
    const buffer = compiled.buffer;
    expect(getCmapFormats(buffer)).toContain(12);

    const file = {
      name: 'HentaiganaTest.ttf',
      size: buffer.byteLength,
      arrayBuffer: async () => buffer.slice(0),
    } as unknown as File;
    const reimported = await loadFontFromFile(file);
    expect(reimported.glyphs[entry.code]).toBeDefined();
    expect(reimported.glyphs[entry.code].char).toBe(entry.char);
    expect(reimported.glyphs[entry.code].contours.length).toBeGreaterThan(0);
  });
});
