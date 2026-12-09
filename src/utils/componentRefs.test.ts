import { describe, it, expect } from 'vitest';
import { FontProject, GlyphData, PathContour } from '../types';
import {
  applyComponentRefTransform,
  buildGlyphComponentRef,
  computeComponentRefTransform,
  detachModifiedComponentRefs,
  findDependentGlyphSummary,
  propagateComponentRefUpdates,
} from './componentRefs';
import { batchSynthesizeDakuten } from './dakutenHelper';
import { validateStoredFontProjectWithReport } from './font/validation';

function makeBoxContour(id: string, x: number, y: number, w: number, h: number): PathContour {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}-n1`, x, y, type: 'corner', handleIn: null, handleOut: null },
      { id: `${id}-n2`, x: x + w, y, type: 'corner', handleIn: null, handleOut: null },
      { id: `${id}-n3`, x: x + w, y: y + h, type: 'corner', handleIn: null, handleOut: null },
      { id: `${id}-n4`, x, y: y + h, type: 'corner', handleIn: null, handleOut: null },
    ],
  };
}

function makeGlyph(unicode: number, char: string, overrides: Partial<GlyphData> = {}): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    advanceWidth: 1000,
    lsb: 50,
    contours: [],
    ...overrides,
  };
}

function makeProject(glyphs: Record<number, GlyphData>): FontProject {
  return {
    id: 'comp-test-proj',
    name: 'CompRefFont',
    metadata: {
      familyName: 'CompRefFont',
      styleName: 'Regular',
      designer: 'Tester',
      copyright: 'Copyright',
      license: 'OFL',
      licenseUrl: '',
      version: '1.0',
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      lineGap: 0,
      capHeight: 700,
      xHeight: 500,
    },
    glyphs,
    createdAt: 1000,
    updatedAt: 1000,
  };
}

describe('componentRefs engine', () => {
  it('computes affine transform and accurately reconstructs placed contours', () => {
    const src = [makeBoxContour('src-1', 100, 100, 200, 400)];
    const placed = [makeBoxContour('dst-1', 50, 200, 100, 200)]; // scale=(0.5, 0.5), offset=(0, 150)

    const { offset, scale } = computeComponentRefTransform(src, placed);
    expect(scale.x).toBeCloseTo(0.5, 4);
    expect(scale.y).toBeCloseTo(0.5, 4);
    expect(offset.x).toBeCloseTo(0, 2);
    expect(offset.y).toBeCloseTo(150, 2);

    const rebuilt = applyComponentRefTransform(src, { offset, scale });
    expect(rebuilt[0].nodes[0].x).toBeCloseTo(50, 2);
    expect(rebuilt[0].nodes[0].y).toBeCloseTo(200, 2);
    expect(rebuilt[0].nodes[2].x).toBeCloseTo(150, 2);
    expect(rebuilt[0].nodes[2].y).toBeCloseTo(400, 2);
  });

  it('propagates parent updates to both project glyphs and IVS variants while protecting locked glyphs', () => {
    const partId = 'part_kihen';
    const srcContours = [makeBoxContour('ki-src', 100, 100, 200, 600)];
    const refAPlaced = [makeBoxContour('g1-rad', 80, 100, 100, 600)];
    const refBPlaced = [makeBoxContour('g2-rad', 80, 100, 100, 600)];
    const ivsPlaced = [makeBoxContour('ivs-rad', 120, 120, 100, 600)];

    const refA = buildGlyphComponentRef('customPart', partId, srcContours, refAPlaced);
    const refB = buildGlyphComponentRef('customPart', partId, srcContours, refBPlaced);
    const refIvs = buildGlyphComponentRef('customPart', partId, srcContours, ivsPlaced);

    const unlockedKanji = makeGlyph(0x677e, '松', {
      contours: [...refAPlaced, makeBoxContour('g1-body', 400, 100, 400, 600)],
      componentRefs: [refA],
    });
    const lockedKanji = makeGlyph(0x6749, '杉', {
      locked: true,
      contours: [...refBPlaced, makeBoxContour('g2-body', 400, 100, 400, 600)],
      componentRefs: [refB],
    });
    const proj = makeProject({
      [0x677e]: unlockedKanji,
      [0x6749]: lockedKanji,
    });
    proj.ivsVariants = {
      'U+677E_E0100': {
        id: 'U+677E_E0100',
        baseUnicode: 0x677e,
        selectorCode: 0xe0100,
        glyph: makeGlyph(0x677e, '松', {
          name: 'uni677E.uE0100',
          contours: [...ivsPlaced, makeBoxContour('ivs-body', 420, 120, 380, 580)],
          componentRefs: [refIvs],
        }),
      },
    };

    const summary = findDependentGlyphSummary(proj, 'customPart', partId);
    expect(summary.total).toBe(3);
    expect(summary.unlocked).toBe(2);
    expect(summary.locked).toBe(1);

    // Edit parent width from 200 to 240
    const updatedSrc = [makeBoxContour('ki-src', 100, 100, 240, 600)];
    const result = propagateComponentRefUpdates(proj, 'customPart', partId, updatedSrc);

    expect(result.changedUnicodes).toEqual([0x677e]);
    expect(result.changedIvsKeys).toEqual(['U+677E_E0100']);
    expect(result.lockedSkippedCount).toBe(1);
    expect(result.lockedSkippedLabels).toEqual(['杉']);

    // Unlocked glyph got updated width (0.5 * 240 = 120) and kept its right side ('公') intact
    const nextUnlocked = result.updatedProject.glyphs[0x677e];
    expect(nextUnlocked.contours).toHaveLength(2);
    expect(nextUnlocked.contours[0].nodes[1].x - nextUnlocked.contours[0].nodes[0].x).toBeCloseTo(120, 2);
    expect(nextUnlocked.contours[1].id).toBe('g1-body');
    expect(nextUnlocked.componentRefs?.[0].contourIds).toEqual([nextUnlocked.contours[0].id]);

    // Locked glyph remained completely untouched
    const nextLocked = result.updatedProject.glyphs[0x6749];
    expect(nextLocked.contours[0].nodes[1].x - nextLocked.contours[0].nodes[0].x).toBe(100);

    // IVS variant updated cleanly
    const nextIvs = result.updatedProject.ivsVariants!['U+677E_E0100'].glyph;
    expect(nextIvs.contours[0].nodes[1].x - nextIvs.contours[0].nodes[0].x).toBeCloseTo(120, 2);
  });

  it('detaches only modified or deleted linked refs during direct contour edits', () => {
    const c1 = makeBoxContour('c1', 100, 100, 100, 100);
    const c2 = makeBoxContour('c2', 300, 100, 100, 100);
    const ref1 = buildGlyphComponentRef('customPart', 'part-1', [c1], [c1]);
    const ref2 = buildGlyphComponentRef('customPart', 'part-2', [c2], [c2]);

    // Edit c1 node manually, leave c2 intact
    const editedC1: PathContour = {
      ...c1,
      nodes: c1.nodes.map((n, idx) => (idx === 0 ? { ...n, x: n.x + 15 } : n)),
    };
    const resEdited = detachModifiedComponentRefs([c1, c2], [editedC1, c2], [ref1, ref2]);
    expect(resEdited.detachedCount).toBe(1);
    expect(resEdited.componentRefs).toHaveLength(1);
    expect(resEdited.componentRefs?.[0].sourceId).toBe('part-2');

    // Erase/delete c2 completely
    const resDeleted = detachModifiedComponentRefs([c1, c2], [c1], [ref1, ref2]);
    expect(resDeleted.detachedCount).toBe(1);
    expect(resDeleted.componentRefs?.[0].sourceId).toBe('part-1');
  });

  it('links synthesized dakuten glyphs to standalone U+309B when linkComponentRef is enabled', () => {
    const ka = makeGlyph(0x304b, 'か', {
      contours: [makeBoxContour('ka-1', 150, 200, 450, 550)],
    });
    const daku = makeGlyph(0x309b, '゛', {
      contours: [makeBoxContour('daku-src', 550, 620, 120, 140)],
    });

    const { updatedGlyphs, generatedCount, linkedCount } = batchSynthesizeDakuten(
      { [0x304b]: ka, [0x309b]: daku },
      { scope: 'hiragana', linkComponentRef: true, unitsPerEm: 1000 }
    );

    expect(generatedCount).toBe(1);
    expect(linkedCount).toBe(1);
    const ga = updatedGlyphs[0x304c];
    expect(ga.componentRefs).toHaveLength(1);
    expect(ga.componentRefs?.[0].sourceType).toBe('glyph');
    expect(ga.componentRefs?.[0].sourceId).toBe(String(0x309b));
    expect(ga.componentRefs?.[0].contourIds.length).toBeGreaterThan(0);

    // Editing standalone ゛ and propagating updates が cleanly
    const proj = makeProject({ [0x304b]: ka, [0x309b]: daku, [0x304c]: ga });
    const widerDaku = [makeBoxContour('daku-src', 550, 620, 180, 140)];
    const propRes = propagateComponentRefUpdates(proj, 'glyph', String(0x309b), widerDaku);
    expect(propRes.changedUnicodes).toEqual([0x304c]);
    const updatedGa = propRes.updatedProject.glyphs[0x304c];
    const linkedContour = updatedGa.contours.find(
      (c) => c.id === updatedGa.componentRefs?.[0].contourIds[0]
    );
    expect(linkedContour).toBeDefined();
    expect(linkedContour!.nodes[1].x - linkedContour!.nodes[0].x).toBeCloseTo(180, 1);
  });

  it('preserves valid componentRefs and strips malformed entries during project validation', () => {
    const c = makeBoxContour('c1', 100, 100, 100, 100);
    const validRef = buildGlyphComponentRef('customPart', 'part-1', [c], [c]);
    const proj = makeProject({
      [0x304c]: makeGlyph(0x304c, 'が', {
        contours: [c],
        componentRefs: [
          validRef,
          { id: 'bad-1', sourceType: 'unknown' as any, sourceId: 'x', contourIds: ['c1'], offset: { x: 0, y: 0 }, scale: { x: 1, y: 1 } },
          { id: 'bad-2', sourceType: 'glyph', sourceId: '', contourIds: ['c1'], offset: { x: 0, y: 0 }, scale: { x: 1, y: 1 } },
          { id: 'bad-3', sourceType: 'glyph', sourceId: '12443', contourIds: ['c1'], offset: { x: Number.NaN, y: 0 }, scale: { x: 1, y: 1 } },
        ],
      }),
    });

    const report = validateStoredFontProjectWithReport(proj);
    expect(report).not.toBeNull();
    expect(report!.project.glyphs[0x304c].componentRefs).toHaveLength(1);
    expect(report!.project.glyphs[0x304c].componentRefs?.[0].id).toBe(validRef.id);
  });
});
