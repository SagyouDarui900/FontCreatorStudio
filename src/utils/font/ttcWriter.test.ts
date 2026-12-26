import { describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { FontProject, GlyphData } from '../../types';
import { adjustContoursWeight } from '../path';
import {
  compileTtcDetailed,
  extractSfntFromTtc,
  inspectTtcBuffer,
  isTtcBuffer,
} from './ttcWriter';
import { loadFontFromFile } from './io';

function makeGlyph(unicode: number, char: string): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    advanceWidth: 1000,
    lsb: 120,
    contours: [
      {
        id: `c-${unicode}`,
        closed: true,
        nodes: [
          { id: 'n1', x: 120, y: 120, type: 'corner' },
          { id: 'n2', x: 880, y: 120, type: 'corner' },
          { id: 'n3', x: 880, y: 880, type: 'corner' },
          { id: 'n4', x: 120, y: 880, type: 'corner' },
        ],
      },
    ],
  };
}

function makeProject(styleName: string, weightClass: number, weightDelta: number): FontProject {
  const gA = makeGlyph(0x0041, 'A');
  const gKana = makeGlyph(0x3042, 'あ');
  return {
    id: `ttc-${styleName}`,
    name: `TtcTest ${styleName}`,
    metadata: {
      familyName: 'TtcTest',
      styleName,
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
      usWeightClass: weightClass,
    },
    glyphs: {
      0x0041: weightDelta === 0 ? gA : { ...gA, contours: adjustContoursWeight(gA.contours, weightDelta) },
      0x3042: weightDelta === 0 ? gKana : { ...gKana, contours: adjustContoursWeight(gKana.contours, weightDelta) },
    },
    createdAt: 1000,
    updatedAt: 1000,
  };
}

describe('TTC (TrueType Collection) reader/writer', () => {
  it('builds a deduplicated .ttc container and roundtrips every face through opentype.js and loadFontFromFile', async () => {
    const regular = makeProject('Regular', 400, 0);
    const bold = makeProject('Bold', 700, 40);

    const stats = await compileTtcDetailed([regular, bold], { format: 'ttf' });
    expect(isTtcBuffer(stats.buffer)).toBe(true);
    expect(stats.faceCount).toBe(2);
    expect(stats.deduplicatedTables).toBeGreaterThan(0);
    expect(stats.savedBytes).toBeGreaterThan(0);

    const info = inspectTtcBuffer(stats.buffer);
    expect(info.faceCount).toBe(2);
    expect(info.faces[0].familyName).toBe('TtcTest');
    expect(info.faces[0].styleName).toBe('Regular');
    expect(info.faces[1].styleName).toBe('Bold');

    const sfnt0 = extractSfntFromTtc(stats.buffer, 0);
    const sfnt1 = extractSfntFromTtc(stats.buffer, 1);
    const parsed0 = opentype.parse(sfnt0);
    const parsed1 = opentype.parse(sfnt1);
    expect(parsed0.glyphs.length).toBeGreaterThanOrEqual(3);
    expect(parsed1.glyphs.length).toBeGreaterThanOrEqual(3);

    const ttcFile = new File([stats.buffer], 'TtcTest.ttc', { type: 'font/collection' });
    const importedBold = await loadFontFromFile(ttcFile, { ttcFaceIndex: 1 });
    expect(importedBold.metadata.styleName).toBe('Bold');
    expect(importedBold.glyphs[0x3042]).toBeDefined();
  });

  it('forwards scaleFactor to each face compiled into the .ttc container', async () => {
    const regular = makeProject('Regular', 400, 0);
    const bold = makeProject('Bold', 700, 40);

    const rawStats = await compileTtcDetailed([regular, bold], { format: 'ttf', scaleFactor: 1.0 });
    const scaledStats = await compileTtcDetailed([regular, bold], { format: 'ttf', scaleFactor: 1.35 });

    const rawFace = opentype.parse(extractSfntFromTtc(rawStats.buffer, 0));
    const scaledFace = opentype.parse(extractSfntFromTtc(scaledStats.buffer, 0));

    const rawBox = rawFace.charToGlyph('あ').getBoundingBox();
    const scaledBox = scaledFace.charToGlyph('あ').getBoundingBox();
    expect(scaledBox.x2 - scaledBox.x1).toBeGreaterThan(rawBox.x2 - rawBox.x1);
    expect(scaledBox.y2 - scaledBox.y1).toBeGreaterThan(rawBox.y2 - rawBox.y1);
  });

  it('throws descriptive errors instead of RangeError on truncated TTC offset tables', () => {
    // Valid 'ttcf' header declaring 100 faces in only a 16-byte buffer
    const truncated = new ArrayBuffer(16);
    const view = new DataView(truncated);
    view.setUint32(0, 0x74746366, false); // 'ttcf'
    view.setUint32(4, 0x00010000, false); // v1.0
    view.setUint32(8, 100, false); // numFonts = 100

    expect(() => inspectTtcBuffer(truncated)).toThrow(/書体数 \(100\) またはヘッダが不正です/);
    expect(() => extractSfntFromTtc(truncated, 0)).toThrow(/オフセットテーブルがファイルサイズを超えています/);
  });
});
