import { describe, expect, it } from 'vitest';
import {
  scaleCustomGuidelinesForUpm,
  scaleGlyphForUpm,
  scaleGridSizeForUpm,
  scaleKerningClassPairsForUpm,
  scaleKerningForUpm,
  scaleMetadataForUpm,
  scaleOpenTypeFeaturesForUpm,
} from './upmScaling';
import { CustomGuideline, FontMetadata, GlyphData, OpenTypeFeaturesConfig } from '../../types';

function makeGlyph(): GlyphData {
  return {
    unicode: 0x3042,
    char: 'あ',
    name: 'uni3042',
    advanceWidth: 1000,
    lsb: 50,
    contours: [
      {
        id: 'c1',
        closed: true,
        nodes: [
          { id: 'n1', x: 100, y: 200, type: 'corner', handleIn: { x: 90, y: 190 }, handleOut: { x: 110, y: 210 } },
          { id: 'n2', x: 300, y: 400, type: 'corner' },
        ],
      },
    ],
    vectorContoursBackup: [
      {
        id: 'c1',
        closed: true,
        nodes: [{ id: 'n1', x: 10, y: 20, type: 'corner' }],
      },
    ],
    notes: 'memo',
  };
}

describe('UPM scaling (M3)', () => {
  it('scales metadata metrics and leaves undefined fields undefined', () => {
    const meta: FontMetadata = {
      familyName: 'T',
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
      typoAscender: 800,
      typoDescender: -200,
      typoLineGap: 100,
      winAscent: 900,
      winDescent: 200,
    };
    const scaled = scaleMetadataForUpm(meta, 2);
    expect(scaled.ascender).toBe(1600);
    expect(scaled.descender).toBe(-400);
    expect(scaled.capHeight).toBe(1400);
    expect(scaled.xHeight).toBe(1000);
    expect(scaled.lineGap).toBe(200);
    expect(scaled.typoAscender).toBe(1600);
    expect(scaled.typoDescender).toBe(-400);
    expect(scaled.typoLineGap).toBe(200);
    expect(scaled.winAscent).toBe(1800);
    expect(scaled.winDescent).toBe(400);
    expect(scaled.familyName).toBe('T');
    expect(scaled.unitsPerEm).toBe(1000);
    const sparse = scaleMetadataForUpm({ ...meta, typoAscender: undefined, winAscent: undefined }, 2);
    expect(sparse.typoAscender).toBeUndefined();
    expect(sparse.winAscent).toBeUndefined();
  });

  it('scales glyph advance, lsb, contours, handles and vectorContoursBackup', () => {
    const scaled = scaleGlyphForUpm(makeGlyph(), 2, 1000);
    expect(scaled.advanceWidth).toBe(2000);
    expect(scaled.lsb).toBe(100);
    expect(scaled.contours[0].nodes[0].x).toBe(200);
    expect(scaled.contours[0].nodes[0].y).toBe(400);
    expect(scaled.contours[0].nodes[0].handleIn).toEqual({ x: 180, y: 380 });
    expect(scaled.contours[0].nodes[0].handleOut).toEqual({ x: 220, y: 420 });
    expect(scaled.vectorContoursBackup?.[0].nodes[0].x).toBe(20);
    expect(scaled.notes).toBe('memo');
    expect(scaled.vertAdvanceHeight).toBeUndefined();
    expect(scaled.vertTopSideBearing).toBeUndefined();
    expect(scaled.vertOriginY).toBeUndefined();
    expect(scaled.anchors).toBeUndefined();
    expect(scaled.componentRefs).toBeUndefined();
    expect(scaled.draftLayers).toBeUndefined();
  });

  it('scales vertical glyph metrics, anchors, componentRef offsets, draftLayers and kerningClassPairs', () => {
    const richGlyph: GlyphData = {
      ...makeGlyph(),
      vertAdvanceHeight: 1000,
      vertTopSideBearing: 40,
      vertOriginY: 880,
      anchors: [{ id: 'a1', name: 'top', x: 500, y: 720, role: 'base' }],
      componentRefs: [
        {
          id: 'r1',
          sourceType: 'customPart',
          sourceId: 'p1',
          contourIds: ['c1'],
          offset: { x: 120, y: -60 },
          scale: { x: 0.8, y: 1.2 },
        },
      ],
      draftLayers: [
        {
          id: 'dl1',
          name: 'draft',
          visible: true,
          locked: false,
          opacity: 0.5,
          contours: [
            {
              id: 'dc1',
              closed: false,
              nodes: [{ id: 'dn1', x: 50, y: 75, type: 'corner' }],
            },
          ],
        },
      ],
    };

    const scaled = scaleGlyphForUpm(richGlyph, 2.048, 1000);
    expect(scaled.vertAdvanceHeight).toBe(2048);
    expect(scaled.vertTopSideBearing).toBe(82);
    expect(scaled.vertOriginY).toBe(1802);
    expect(scaled.anchors).toEqual([{ id: 'a1', name: 'top', x: 1024, y: 1475, role: 'base' }]);
    expect(scaled.componentRefs?.[0].offset).toEqual({ x: 246, y: -123 });
    expect(scaled.componentRefs?.[0].scale).toEqual({ x: 0.8, y: 1.2 });
    expect(scaled.draftLayers?.[0].contours[0].nodes[0].x).toBe(102);
    expect(scaled.draftLayers?.[0].contours[0].nodes[0].y).toBe(154);

    expect(
      scaleKerningClassPairsForUpm(
        [{ id: 'kp1', leftGroupId: 'l1', rightGroupId: 'r1', amount: -35, enabled: true }],
        2.048
      )
    ).toEqual([{ id: 'kp1', leftGroupId: 'l1', rightGroupId: 'r1', amount: -72, enabled: true }]);
    expect(scaleKerningClassPairsForUpm(undefined, 2)).toBeUndefined();
  });

  it('scales kerning, vertical metrics, custom kerning and palt/vpal lists', () => {
    expect(scaleKerningForUpm({ 'あ,い': -30, 'A,B': 10 }, 2)).toEqual({ 'あ,い': -60, 'A,B': 20 });
    const config: OpenTypeFeaturesConfig = {
      enabled: true,
      verticalWriting: { enabled: true, defaultVertAdvance: 1000, vertOriginY: 880, substitutions: [] },
      ligatures: [],
      customKerningPairs: [{ id: '1', firstUnicode: 65, secondUnicode: 66, amount: -20, enabled: true }],
      palt: {
        enabled: true,
        autoDerivePalt: true,
        autoDeriveVpal: true,
        opticalSideBearingPercent: 5,
        paltList: [
          {
            unicode: 65, char: 'A', originalAdvance: 1000, proportionalAdvance: 700,
            xPlacement: 10, deltaAdvance: -300, opticalMarginLeft: 50, opticalMarginRight: 50, enabled: true,
          },
        ],
        vpalList: [
          {
            unicode: 65, char: 'A', originalAdvance: 1000, proportionalAdvance: 700,
            yPlacement: 20, deltaAdvance: -300, opticalMarginTop: 50, opticalMarginBottom: 50, enabled: true,
          },
        ],
      },
    };
    const scaled = scaleOpenTypeFeaturesForUpm(config, 2)!;
    expect(scaled.verticalWriting.defaultVertAdvance).toBe(2000);
    expect(scaled.verticalWriting.vertOriginY).toBe(1760);
    expect(scaled.customKerningPairs[0].amount).toBe(-40);
    expect(scaled.palt!.paltList[0].proportionalAdvance).toBe(1400);
    expect(scaled.palt!.paltList[0].deltaAdvance).toBe(-600);
    expect(scaled.palt!.paltList[0].xPlacement).toBe(20);
    expect(scaled.palt!.vpalList[0].yPlacement).toBe(40);
    expect(scaled.palt!.vpalList[0].unicode).toBe(65);
  });

  it('scales verticalWriting substitution font-unit offsets while preserving undefined fields and skipping non-finite kerning', () => {
    const config: OpenTypeFeaturesConfig = {
      enabled: true,
      verticalWriting: {
        enabled: true,
        defaultVertAdvance: 1000,
        vertOriginY: 880,
        substitutions: [
          {
            id: 's1',
            sourceUnicode: 0x3002,
            vertUnicode: 0xfe12,
            enabled: true,
            xOffset: 50,
            yOffset: -120,
            vertAdvanceHeight: 900,
          },
          {
            id: 's2',
            sourceUnicode: 0x30fc,
            vertUnicode: 0xfe31,
            enabled: true,
          },
        ],
      },
      ligatures: [],
      customKerningPairs: [],
    };
    const scaled = scaleOpenTypeFeaturesForUpm(config, 2.048)!;
    expect(scaled.verticalWriting.substitutions[0].xOffset).toBe(102);
    expect(scaled.verticalWriting.substitutions[0].yOffset).toBe(-246);
    expect(scaled.verticalWriting.substitutions[0].vertAdvanceHeight).toBe(1843);
    expect(scaled.verticalWriting.substitutions[1].xOffset).toBeUndefined();
    expect(scaled.verticalWriting.substitutions[1].yOffset).toBeUndefined();
    expect(scaled.verticalWriting.substitutions[1].vertAdvanceHeight).toBeUndefined();

    expect(scaleKerningForUpm({ 'A,B': -30, 'C,D': Number.NaN }, 2)).toEqual({ 'A,B': -60 });

    const invalidGlyph = scaleGlyphForUpm(
      { ...makeGlyph(), advanceWidth: Number.NaN, lsb: Number.NaN },
      2,
      1000
    );
    expect(invalidGlyph.advanceWidth).toBe(2000);
    expect(invalidGlyph.lsb).toBe(0);
  });
});

describe('UPM scaling for guidelines and grid size (H1/M5)', () => {
  it('scales guideline positions and diagonal endpoints, keeping the angle', () => {
    const guides: CustomGuideline[] = [
      { id: 'h1', type: 'h', position: 800 },
      { id: 'v1', type: 'v', position: 401 },
      {
        id: 'd1',
        type: 'diagonal',
        position: 0,
        p1: { x: 100, y: 100 },
        p2: { x: 200, y: 300 },
        angle: 63.4,
      },
    ];
    const scaled = scaleCustomGuidelinesForUpm(guides, 2048 / 1000);
    expect(scaled[0].position).toBe(1638);
    expect(scaled[1].position).toBe(821);
    expect(scaled[2].p1).toEqual({ x: 205, y: 205 });
    expect(scaled[2].p2).toEqual({ x: 410, y: 614 });
    expect(scaled[2].angle).toBe(63.4);
    expect(scaled[2].position).toBe(0);
  });

  it('scales gridSize with the UPM ratio and clamps it to 5..250', () => {
    expect(scaleGridSizeForUpm(50, 2048 / 1000)).toBe(102);
    expect(scaleGridSizeForUpm(50, 1000 / 2048)).toBe(24);
    expect(scaleGridSizeForUpm(200, 2)).toBe(250);
    expect(scaleGridSizeForUpm(4, 0.5)).toBe(5);
    expect(scaleGridSizeForUpm(50, 1)).toBe(50);
  });
});
