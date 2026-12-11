import { describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import { compileFont } from './compilerCore';
import { injectCaltLookupIntoGsub } from './gsubTable';
import type { FontProject, PathContour } from '../../types';

function rectContour(id: string): PathContour {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}1`, x: 100, y: 100, type: 'corner' },
      { id: `${id}2`, x: 500, y: 100, type: 'corner' },
      { id: `${id}3`, x: 500, y: 700, type: 'corner' },
      { id: `${id}4`, x: 100, y: 700, type: 'corner' },
    ],
  };
}

function makeProject(): FontProject {
  return {
    id: 'gsub-calt-test',
    name: 'GsubCaltTest',
    createdAt: 1000,
    updatedAt: 1000,
    metadata: {
      familyName: 'GsubCaltTest',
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
      0x3042: { char: 'あ', name: 'uni3042', unicode: 0x3042, advanceWidth: 1000, lsb: 50, contours: [rectContour('a')] },
      0x3044: { char: 'い', name: 'uni3044', unicode: 0x3044, advanceWidth: 1000, lsb: 50, contours: [rectContour('i')] },
      0xe100: { char: '', name: 'uni3042.alt1', unicode: 0xe100, advanceWidth: 1000, lsb: 50, contours: [rectContour('a1')] },
      0xe101: { char: '', name: 'uni3042.alt2', unicode: 0xe101, advanceWidth: 1000, lsb: 50, contours: [rectContour('a2')] },
      0xe102: { char: '', name: 'uni3044.ss01', unicode: 0xe102, advanceWidth: 1000, lsb: 50, contours: [rectContour('iss')] },
    },
  };
}

describe('gsubTable & OpenType calt/ss01/vkna compilation', () => {
  it('injects calt Lookup Type 6 Format 3 even when no prior GSUB exists', () => {
    const bytes = injectCaltLookupIntoGsub(null, [
      {
        kind: 'consecutive_repeat',
        targetGlyphIndex: 1,
        alternateGlyphIndex: 2,
        secondAlternateGlyphIndex: 3,
      },
    ]);
    expect(bytes).not.toBeNull();
    expect(bytes!.length).toBeGreaterThan(20);
  });

  it('compiles calt Lookup Type 6, ss01, vkna, and liga together cleanly in GSUB', () => {
    const base = makeProject();
    const compiled = compileFont(
      {
        ...base,
        openTypeFeatures: {
          enabled: true,
          verticalWriting: {
            enabled: true,
            defaultVertAdvance: 1000,
            vertOriginY: 800,
            substitutions: [
              { id: 'v1', sourceUnicode: 0x3042, vertUnicode: 0xe100, enabled: true },
            ],
          },
          ligatures: [
            {
              id: 'l1',
              type: 'liga',
              name: 'あ+い',
              inputChars: ['あ', 'い'],
              substituteUnicode: 0xe102,
              enabled: true,
            },
          ],
          customKerningPairs: [],
          contextualAlternates: [
            {
              id: 'c1',
              name: '連続あ揺らぎ',
              targetChar: 'あ',
              trigger: 'consecutive_repeat',
              alternateUnicode: 0xe100,
              secondAlternateUnicode: 0xe101,
              enabled: true,
            },
          ],
          stylisticSets: [
            {
              id: 's1',
              tag: 'ss01',
              name: 'い異体',
              sourceUnicode: 0x3044,
              substituteUnicode: 0xe102,
              enabled: true,
            },
            {
              id: 's2',
              tag: 'vkna',
              name: '縦書きかなあ',
              sourceUnicode: 0x3042,
              substituteUnicode: 0xe101,
              enabled: true,
            },
          ],
        },
      },
      { skipBlobUrl: true, scaleFactor: 1.0 }
    );

    const reparsed = opentype.parse(compiled.buffer);
    const gsub = (reparsed as any).tables.gsub;
    expect(gsub).toBeDefined();
    const tags = gsub.features.map((f: any) => f.tag);
    expect(tags).toContain('calt');
    expect(tags).toContain('liga');
    expect(tags).toContain('ss01');
    expect(tags).toContain('vert');
    expect(tags).toContain('vkna');

    // Alphabetical feature order inside GSUB FeatureList
    const sortedTags = [...tags].sort();
    expect(tags).toEqual(sortedTags);

    // Lookup Type 6 Format 3 exists for calt
    const caltFeature = gsub.features.find((f: any) => f.tag === 'calt');
    const caltLookupIdx = caltFeature.feature.lookupListIndexes[0];
    const caltLookup = gsub.lookups[caltLookupIdx];
    expect(caltLookup.lookupType).toBe(6);
    expect(caltLookup.subtables).toHaveLength(2);
    expect(caltLookup.subtables[0].substFormat).toBe(3);
  });
});
