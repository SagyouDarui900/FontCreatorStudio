import { describe, expect, it } from 'vitest';
import { createDefaultProject } from './projectDefaults';
import { GlyphData, PathContour } from '../../types';
import { compensateAnisotropicStrokeWidth, transformContoursForPlacement } from '../path/transform';
import { getContoursBoundingBox } from '../path/bounds';
import {
  applyComponentRefTransform,
  buildGlyphComponentRef,
  propagateComponentRefUpdates,
  resyncSingleComponentRef,
} from '../componentRefs';
import { adjustVariableContoursWeightDensitySafe } from './variableFont';
import { analyzeSequenceBalance, computeGlyphBalanceMetrics } from '../glyphBalance';
import { buildTypeSpecimenHtml } from './specimenGenerator';
import { runReleaseAudit } from './releaseAudit';

function makeCwRect(id: string, minX: number, minY: number, maxX: number, maxY: number): PathContour {
  // CW in screen Y-down coordinates (positive signed area)
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}-1`, x: minX, y: minY, type: 'corner', handleIn: null, handleOut: null },
      { id: `${id}-2`, x: maxX, y: minY, type: 'corner', handleIn: null, handleOut: null },
      { id: `${id}-3`, x: maxX, y: maxY, type: 'corner', handleIn: null, handleOut: null },
      { id: `${id}-4`, x: minX, y: maxY, type: 'corner', handleIn: null, handleOut: null },
    ],
  };
}

describe('Anisotropic stroke-width preservation for radicals & components', () => {
  it('restores vertical stem thickness when scaling a stem-like radical horizontally', () => {
    const vBar = makeCwRect('vbar', 468, 100, 532, 900); // width = 64
    const hBar = makeCwRect('hbar', 100, 468, 900, 532); // height = 64

    // Scale horizontally to 0.4, keeping height at 1.0 (e.g. 木 -> きへん)
    const sx = 0.4;
    const sy = 1.0;
    const scaledOnly = [vBar, hBar].map((c) => ({
      ...c,
      nodes: c.nodes.map((n) => ({ ...n, x: n.x * sx, y: n.y * sy })),
    }));
    const rawVWidth = getContoursBoundingBox([scaledOnly[0]]).width;
    expect(rawVWidth).toBeCloseTo(25.6, 1);

    const compensated = compensateAnisotropicStrokeWidth(scaledOnly, sx, sy, {
      referenceHalfStroke: 32,
    });
    const compVWidth = getContoursBoundingBox([compensated[0]]).width;
    const compHHeight = getContoursBoundingBox([compensated[1]]).height;
    expect(compVWidth).toBeCloseTo(64, 1);
    expect(compHHeight).toBeCloseTo(64, 1);
  });

  it('re-applies preserveStrokeWidth cleanly across component propagation', () => {
    const proj = createDefaultProject();
    const partContours = [makeCwRect('src-v', 468, 100, 532, 900)];

    const fitted = transformContoursForPlacement(partContours, 'hen', undefined, {
      unitsPerEm: 1000,
      baselineY: 800,
      preserveStrokeWidth: true,
    });
    const initialTransform = {
      offset: { x: 80 - 468 * 0.4, y: 0 },
      scale: { x: 0.4, y: 1.0 },
    };
    const applied = applyComponentRefTransform(partContours, {
      ...initialTransform,
      preserveStrokeWidth: true,
    });
    const ref = buildGlyphComponentRef(
      'customPart',
      'part-ki',
      partContours,
      applied,
      undefined,
      true,
      initialTransform
    );

    proj.glyphs[0x677e] = {
      unicode: 0x677e,
      char: '松',
      name: 'uni677E',
      advanceWidth: 1000,
      lsb: 50,
      contours: applied,
      componentRefs: [ref],
      modified: true,
    };

    expect(getContoursBoundingBox(fitted).width).toBeGreaterThan(30);
    expect(getContoursBoundingBox(applied).width).toBeCloseTo(64, 1);

    const updatedParent = [makeCwRect('src-v', 460, 100, 540, 900)];
    const prop = propagateComponentRefUpdates(proj, 'customPart', 'part-ki', updatedParent);
    expect(prop.changedUnicodes).toEqual([0x677e]);
    const syncedGlyph = prop.updatedProject.glyphs[0x677e]!;
    expect(syncedGlyph.componentRefs?.[0].preserveStrokeWidth).toBe(true);
    // Parent widened by +8px (to 80px), compensated width stays > scaled-only width
    expect(getContoursBoundingBox(syncedGlyph.contours).width).toBeGreaterThan(64);
  });

  it('scales glyph-sourced referenceHalfStroke for 2048-UPM propagation and resync', () => {
    const proj = createDefaultProject();
    proj.metadata.unitsPerEm = 2048;
    // Vertical stem in 2048-UPM space (width = 131 ~ 64 * 2.048)
    const srcContours = [makeCwRect('g-v', 958, 200, 1089, 1800)];
    const initialTransform = {
      offset: { x: 160 - 958 * 0.4, y: 0 },
      scale: { x: 0.4, y: 1.0 },
    };
    const placed2048 = applyComponentRefTransform(
      srcContours,
      { ...initialTransform, preserveStrokeWidth: true },
      { referenceHalfStroke: 32 * (2048 / 1000) }
    );
    const placedUnscaledRef = applyComponentRefTransform(srcContours, {
      ...initialTransform,
      preserveStrokeWidth: true,
    });
    // Scaled half-stroke restores ~131 units instead of stopping around ~92 units
    expect(getContoursBoundingBox(placed2048).width).toBeCloseTo(131, 0);
    expect(getContoursBoundingBox(placed2048).width).toBeGreaterThan(
      getContoursBoundingBox(placedUnscaledRef).width + 20
    );

    const ref = buildGlyphComponentRef(
      'glyph',
      String(0x6728),
      srcContours,
      placed2048,
      undefined,
      true,
      initialTransform
    );
    proj.glyphs[0x6728] = {
      unicode: 0x6728,
      char: '木',
      name: 'uni6728',
      advanceWidth: 2048,
      lsb: 100,
      contours: srcContours,
      modified: true,
    };
    proj.glyphs[0x677e] = {
      unicode: 0x677e,
      char: '松',
      name: 'uni677E',
      advanceWidth: 2048,
      lsb: 100,
      contours: placed2048,
      componentRefs: [ref],
      modified: true,
    };

    const prop = propagateComponentRefUpdates(proj, 'glyph', String(0x6728), srcContours);
    expect(prop.changedUnicodes).toEqual([0x677e]);
    expect(getContoursBoundingBox(prop.updatedProject.glyphs[0x677e]!.contours).width).toBeCloseTo(131, 0);

    const resynced = resyncSingleComponentRef(
      placed2048,
      [ref],
      ref.id,
      srcContours,
      { unitsPerEm: 2048 }
    );
    expect(resynced).not.toBeNull();
    expect(getContoursBoundingBox(resynced!.contours).width).toBeCloseTo(131, 0);
  });
});

describe('Density-safe Bold weighting for complex kanji in variableFont.ts', () => {
  it('tapers positive bold delta on high-contour dense kanji while preserving exact node topology', () => {
    const simpleContours = [makeCwRect('s1', 200, 200, 400, 400)];
    const denseContours: PathContour[] = [];
    for (let i = 0; i < 20; i++) {
      const col = i % 5;
      const row = Math.floor(i / 5);
      const x1 = 100 + col * 160;
      const y1 = 100 + row * 160;
      denseContours.push(makeCwRect(`d-${i}`, x1, y1, x1 + 60, y1 + 60));
    }

    const simpleBold = adjustVariableContoursWeightDensitySafe(simpleContours, 60);
    const denseBold = adjustVariableContoursWeightDensitySafe(denseContours, 60);

    // Simple glyph gets full +60 expansion (+120 total width), dense kanji tapers safely (~65%)
    expect(getContoursBoundingBox(simpleBold).width).toBeCloseTo(200 + 120, 1);
    expect(denseBold).toHaveLength(20);
    const firstDenseSpan = getContoursBoundingBox([denseBold[0]]).width;
    expect(firstDenseSpan).toBeGreaterThan(60);
    expect(firstDenseSpan).toBeLessThan(180);
  });
});

describe('Mixed-script glyph balance metrics, Specimen matrix, and Japanese release audit', () => {
  it('computes jizura, net ink coverage with holes, and script classification', () => {
    const proj = createDefaultProject();
    proj.metadata.unitsPerEm = 1000;
    // Outer square 800x800 (64% jizura) minus inner hole 400x400 (16% hole) => 48% ink density
    proj.glyphs[0x6c38] = {
      unicode: 0x6c38,
      char: '永',
      name: 'uni6C38',
      advanceWidth: 1000,
      lsb: 100,
      contours: [
        makeCwRect('outer', 100, 100, 900, 900),
        makeCwRect('hole', 300, 300, 700, 700),
      ],
    };
    proj.glyphs[0x3042] = {
      unicode: 0x3042,
      char: 'あ',
      name: 'uni3042',
      advanceWidth: 1000,
      lsb: 150,
      contours: [makeCwRect('kana', 150, 150, 850, 850)], // 70% solid block -> heavy & large kana vs kanji
    };

    const kanjiMetrics = computeGlyphBalanceMetrics('永', proj, 1000);
    const kanaMetrics = computeGlyphBalanceMetrics('あ', proj, 1000);
    expect(kanjiMetrics.jizuraRatioPercent).toBeCloseTo(64, 1);
    expect(kanjiMetrics.inkDensityPercent).toBeCloseTo(48, 1);
    expect(kanjiMetrics.centerOfGravityYPercent).toBeCloseTo(50, 1);
    expect(kanaMetrics.jizuraRatioPercent).toBeCloseTo(49, 1);
    expect(kanaMetrics.inkDensityPercent).toBeCloseTo(49, 1);

    const analysis = analyzeSequenceBalance([kanjiMetrics, kanaMetrics]);
    expect(analysis.avgJapaneseInkPercent).toBeCloseTo(48.5, 1);
  });

  it('includes OpenType feature comparison and mixed/upright vertical proofing in Specimen HTML', () => {
    const proj = createDefaultProject();
    proj.metadata.familyName = 'SpecimenJP';
    proj.glyphs[0x3042] = {
      unicode: 0x3042,
      char: 'あ',
      name: 'uni3042',
      advanceWidth: 1000,
      lsb: 100,
      contours: [makeCwRect('a', 150, 150, 850, 850)],
    };
    const html = buildTypeSpecimenHtml(proj, { sampleText: '「東京、あいう。」Aa1' });
    expect(html).toContain('OpenType Feature Comparison');
    expect(html).toContain("'palt' 0, 'chws' 0, 'halt' 0");
    expect(html).toContain("'palt' 1, 'chws' 1, 'kern' 1");
    expect(html).toContain('text-orientation: mixed');
    expect(html).toContain('text-orientation: upright');
  });

  it('reports Japanese coverage summary in runReleaseAudit without breaking readyToRelease', () => {
    const proj = createDefaultProject();
    proj.metadata.familyName = 'AuditJP';
    proj.metadata.styleName = 'Regular';
    proj.metadata.version = '1.000';
    proj.glyphs[0x3042] = {
      unicode: 0x3042,
      char: 'あ',
      name: 'uni3042',
      advanceWidth: 1000,
      lsb: 80,
      contours: [makeCwRect('c', 100, 100, 850, 800)],
      status: 'done',
    } as GlyphData;

    const report = runReleaseAudit(proj);
    expect(report.readyToRelease).toBe(true);
    expect(report.japaneseCoverageSummary?.hiraganaDrawn).toBe(1);
    expect(report.japaneseCoverageSummary?.hiraganaTotal).toBe(86);
    expect(report.items.some((i) => i.id === 'japanese-coverage-summary')).toBe(true);
  });
});
