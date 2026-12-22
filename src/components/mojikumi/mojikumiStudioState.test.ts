// Tests for the mojikumi view/hook fixes (review 2026-11-24): M14, M19,
// M20, M25 (custom kerning in the preview), M26 (preview palt follows
// the project OpenType setting), M27 (builder), M31.
import { describe, expect, it } from 'vitest';
import { FontProject, GlyphData } from '../../types';
import {
  buildTypesettingAdvanceOptions,
  resolveMojikumiPaltEnabled,
} from './useMojikumiStudioState';
import { buildPreviewProject } from '../testpreview/hooks/useTestPreviewState';

function makeGlyph(unicode: number, char: string, advanceWidth: number): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16)}`,
    advanceWidth,
    lsb: 100,
    contours: [
      {
        id: `c${unicode}`,
        closed: true,
        nodes: [
          { id: 'n1', x: 100, y: 200, type: 'corner' },
          { id: 'n2', x: 600, y: 200, type: 'corner' },
          { id: 'n3', x: 600, y: 800, type: 'corner' },
          { id: 'n4', x: 100, y: 800, type: 'corner' },
        ],
      },
    ],
  };
}

function makeProject(): FontProject {
  return {
    id: 'mojikumi-state-test',
    name: 'MojikumiStateTest',
    metadata: {
      familyName: 'MojikumiStateTest',
      styleName: 'Regular',
      designer: '',
      copyright: '',
      version: '1.000',
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      lineGap: 0,
      capHeight: 700,
      xHeight: 500,
    },
    glyphs: {
      0x3042: makeGlyph(0x3042, 'あ', 1000),
      0x3044: makeGlyph(0x3044, 'い', 500),
      0x0041: makeGlyph(0x0041, 'A', 600),
    },
    kerning: {
      'あ,い': -50,
      'U+3042,U+0041': 100,
      'いA': -25,
      'bogus': 10,
    },
    createdAt: 1,
    updatedAt: 1,
  } as unknown as FontProject;
}

describe('buildTypesettingAdvanceOptions (M25, M27)', () => {
  it('converts advanceWidth and kerning to em units with "left,right" char keys', () => {
    const { advances, kerningEm } = buildTypesettingAdvanceOptions(makeProject());
    expect(advances).toEqual({ 'あ': 1, 'い': 0.5, A: 0.6 });
    expect(kerningEm).toEqual({ 'あ,い': -0.05, 'あ,A': 0.1, 'い,A': -0.025 });
  });

  it('uses unitsPerEm for the conversion', () => {
    const project = makeProject();
    project.metadata.unitsPerEm = 2000;
    const { advances, kerningEm } = buildTypesettingAdvanceOptions(project);
    expect(advances['あ']).toBe(0.5);
    expect(kerningEm['あ,い']).toBe(-0.025);
  });

  it('lets enabled OpenType customKerningPairs override project.kerning (M25)', () => {
    const project = makeProject();
    project.openTypeFeatures = {
      enabled: true,
      customKerningPairs: [
        { id: 'k1', firstUnicode: 0x3042, secondUnicode: 0x3044, amount: -100, enabled: true },
        { id: 'k2', firstUnicode: 0x0041, secondUnicode: 0x0056, amount: 25, enabled: true },
        { id: 'k3', firstUnicode: 0x3044, secondUnicode: 0x0041, amount: 999, enabled: false },
      ],
    } as unknown as FontProject['openTypeFeatures'];
    const { kerningEm } = buildTypesettingAdvanceOptions(project);
    expect(kerningEm).toEqual({
      'あ,い': -0.1,
      'あ,A': 0.1,
      'い,A': -0.025,
      'A,V': 0.025,
    });
  });

  it('ignores custom pairs when the OpenType features are disabled (M25)', () => {
    const project = makeProject();
    project.openTypeFeatures = {
      enabled: false,
      customKerningPairs: [
        { id: 'k1', firstUnicode: 0x3042, secondUnicode: 0x3044, amount: -100, enabled: true },
      ],
    } as unknown as FontProject['openTypeFeatures'];
    const { kerningEm } = buildTypesettingAdvanceOptions(project);
    expect(kerningEm).toEqual({ 'あ,い': -0.05, 'あ,A': 0.1, 'い,A': -0.025 });
  });
});

describe('resolveMojikumiPaltEnabled (M26)', () => {
  it('is enabled by default, like the compiler', () => {
    expect(resolveMojikumiPaltEnabled(makeProject())).toBe(true);
    const project = makeProject();
    project.openTypeFeatures = { enabled: true } as unknown as FontProject['openTypeFeatures'];
    expect(resolveMojikumiPaltEnabled(project)).toBe(true);
  });

  it('is disabled when palt is off or the OpenType features are off', () => {
    const paltOff = makeProject();
    paltOff.openTypeFeatures = {
      enabled: true,
      palt: { enabled: false },
    } as unknown as FontProject['openTypeFeatures'];
    expect(resolveMojikumiPaltEnabled(paltOff)).toBe(false);
    const featuresOff = makeProject();
    featuresOff.openTypeFeatures = {
      enabled: false,
      palt: { enabled: true },
    } as unknown as FontProject['openTypeFeatures'];
    expect(resolveMojikumiPaltEnabled(featuresOff)).toBe(false);
  });
});

describe('buildPreviewProject for mojikumi text (M31)', () => {
  it('keeps only the glyphs in the preview text', () => {
    const project = makeProject();
    const subset = buildPreviewProject(project, 'あいあ');
    expect(Object.keys(subset.glyphs || {}).map(Number).sort()).toEqual([0x3042, 0x3044]);
    expect(subset.kerning).toEqual({ 'あ,い': -50, bogus: 10 });
  });
});

describe('buildTypesettingAdvanceOptions vertical writing & vpal support', () => {
  it('applies vertical advance height and vpal proportional advance when isVertical is true', () => {
    const project = makeProject();
    project.glyphs[0x3002] = makeGlyph(0x3002, '。', 1000);
    project.openTypeFeatures = {
      enabled: true,
      ligatures: [],
      customKerningPairs: [],
      verticalWriting: {
        enabled: true,
        defaultVertAdvance: 1000,
        vertOriginY: 880,
        substitutions: [
          {
            id: 'sub-kuten',
            sourceUnicode: 0x3002,
            vertUnicode: 0xfe12,
            enabled: true,
            vertAdvanceHeight: 650,
          },
        ],
      },
      palt: {
        enabled: true,
        autoDerivePalt: false,
        autoDeriveVpal: false,
        opticalSideBearingPercent: 5,
        paltList: [],
        vpalList: [
          {
            unicode: 0x3042,
            char: 'あ',
            proportionalAdvance: 820,
            originalAdvance: 1000,
            yPlacement: 0,
            deltaAdvance: -180,
            opticalMarginTop: 0,
            opticalMarginBottom: 0,
            enabled: true,
          },
        ],
      },
    };

    const horizontal = buildTypesettingAdvanceOptions(project);
    expect(horizontal.advances?.['。']).toBe(1);
    expect(horizontal.advances?.['あ']).toBe(1);

    const vertical = buildTypesettingAdvanceOptions(project, { isVertical: true });
    expect(vertical.advances?.['。']).toBeCloseTo(0.65, 5);
    expect(vertical.advances?.['あ']).toBeCloseTo(0.82, 5);
  });

  it('applies paltList proportional advance in horizontal mode and respects usePalt=false override', () => {
    const project = makeProject();
    project.openTypeFeatures = {
      enabled: true,
      ligatures: [],
      customKerningPairs: [],
      verticalWriting: {
        enabled: true,
        defaultVertAdvance: 1000,
        vertOriginY: 880,
        substitutions: [],
      },
      palt: {
        enabled: true,
        autoDerivePalt: false,
        autoDeriveVpal: false,
        opticalSideBearingPercent: 5,
        paltList: [
          {
            unicode: 0x3042,
            char: 'あ',
            proportionalAdvance: 760,
            originalAdvance: 1000,
            xPlacement: 0,
            deltaAdvance: -240,
            opticalMarginLeft: 0,
            opticalMarginRight: 0,
            enabled: true,
          },
        ],
        vpalList: [],
      },
    };

    const horizPalt = buildTypesettingAdvanceOptions(project, { isVertical: false });
    expect(horizPalt.advances?.['あ']).toBeCloseTo(0.76, 5);

    const horizSolid = buildTypesettingAdvanceOptions(project, { isVertical: false, usePalt: false });
    expect(horizSolid.advances?.['あ']).toBe(1);
  });
});

