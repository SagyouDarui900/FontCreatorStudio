import { describe, it, expect } from 'vitest';
import { FontProject, GlyphData, PathContour } from '../../types';
import { simplifyContourClusterInGlyph } from './densityAnalyzer';
import { batchOptimizeProjectNodes } from './nodeOptimizer';
import { batchOptimizeProjectExtrema } from './extremaOptimizer';
import { batchResolveProjectIntersections } from './intersectionResolver';
import { optimizeContoursExtrema } from '../path/stroke_modules/extrema';
import { optimizeContourCollinearAndSmooth } from '../path/stroke_modules/nodeOptimization';
import { autoAlignContoursForInterpolation } from '../font/interpolationAlign';

function makeGlyph(unicode: number, char: string, contours: PathContour[]): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase()}`,
    advanceWidth: 1000,
    lsb: 100,
    contours,
  };
}

function makeProject(glyphs: GlyphData[]): FontProject {
  const map: Record<number, GlyphData> = {};
  for (const g of glyphs) map[g.unicode] = g;
  return {
    id: 'quality-test',
    name: 'QualityTest',
    metadata: {
      familyName: 'QualityTest',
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
    glyphs: map,
    kerning: {},
    createdAt: 1,
    updatedAt: 1,
  } as unknown as FontProject;
}

function rectContour(id: string, x1: number, y1: number, x2: number, y2: number): PathContour {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}-n1`, x: x1, y: y1, type: 'corner' },
      { id: `${id}-n2`, x: x2, y: y1, type: 'corner' },
      { id: `${id}-n3`, x: x2, y: y2, type: 'corner' },
      { id: `${id}-n4`, x: x1, y: y2, type: 'corner' },
    ],
  };
}

/** 上辺だけが細かく分割された矩形。中心ノードは x=200 のノード。 */
function denseTopEdgeContour(): PathContour {
  const nodes = [];
  for (let x = 100; x <= 500; x += 25) {
    nodes.push({ id: `top-${x}`, x, y: 100, type: 'corner' as const });
  }
  nodes.push({ id: 'br', x: 500, y: 500, type: 'corner' as const });
  nodes.push({ id: 'bl', x: 100, y: 500, type: 'corner' as const });
  return { id: 'dense-rect', closed: true, nodes };
}

describe('simplifyContourClusterInGlyph (Q-L1)', () => {
  it('simplifies only nodes within radius of the center node', () => {
    const contour = denseTopEdgeContour();
    // 中心ノードは x=200 (index 4)。radius 60 の範囲は x=150..250 の5ノード。
    const result = simplifyContourClusterInGlyph([contour], 0, 4, 60, 4.0);

    expect(result.reducedCount).toBeGreaterThan(0);
    expect(result.simplifiedContourIndices).toEqual([0]);
    const out = result.updatedContours[0];
    const points = out.nodes.map((n) => `${n.x},${n.y}`);
    // 範囲外のノードは座標も個数も変わらない。
    for (const x of [100, 125, 275, 300, 325, 350, 375, 400, 425, 450, 475, 500]) {
      expect(points).toContain(`${x},100`);
    }
    expect(points).toContain('500,500');
    expect(points).toContain('100,500');
    // 範囲内の両端は元の位置に固定される。
    expect(points).toContain('150,100');
    expect(points).toContain('250,100');
    // 削減は範囲内だけのはずで、全体の削減数は範囲内の削減数と一致する。
    expect(result.beforeNodeCount - result.afterNodeCount).toBe(result.reducedCount);
  });

  it('does nothing for an out-of-range node index', () => {
    const contour = denseTopEdgeContour();
    const result = simplifyContourClusterInGlyph([contour], 0, 99, 60, 4.0);
    expect(result.reducedCount).toBe(0);
    expect(result.updatedContours[0]).toBe(contour);
    expect(result.updatedContours[0].nodes).toHaveLength(contour.nodes.length);
  });

  it('does nothing when the window has too few nodes to simplify', () => {
    const contour = rectContour('r', 100, 100, 500, 500);
    const result = simplifyContourClusterInGlyph([contour], 0, 0, 10, 4.0);
    expect(result.reducedCount).toBe(0);
  });
});

describe('batch optimizers set GlyphData.modified only when changed (Q-L2)', () => {
  it('batchOptimizeProjectNodes sets modified only on changed glyphs', () => {
    const project = makeProject([
      makeGlyph(0x3042, 'あ', [denseTopEdgeContour()]),
      makeGlyph(0x3044, 'い', [rectContour('tri', 100, 100, 500, 500)]),
    ]);
    const res = batchOptimizeProjectNodes(project);
    expect(res.totalReducedNodes).toBeGreaterThan(0);
    expect(res.updatedProject.glyphs[0x3042].modified).toBe(true);
    expect(res.updatedProject.glyphs[0x3044].modified).toBeFalsy();
  });

  it('batchOptimizeProjectExtrema sets modified only on changed glyphs', () => {
    // 上向きに膨らむベジェ曲線。内側の y 極値にノードが無い。
    const arch: PathContour = {
      id: 'arch',
      closed: true,
      nodes: [
        { id: 'a1', x: 100, y: 500, type: 'corner', handleOut: { x: 100, y: 100 } },
        { id: 'a2', x: 500, y: 500, type: 'corner', handleIn: { x: 500, y: 100 } },
      ],
    };
    const project = makeProject([
      makeGlyph(0x3042, 'あ', [arch]),
      makeGlyph(0x3044, 'い', [rectContour('tri', 100, 100, 500, 500)]),
    ]);
    const res = batchOptimizeProjectExtrema(project, undefined, {
      alignHandlesToAxis: true,
      minDistanceThreshold: 5,
      minParameterThreshold: 0.03,
    });
    expect(res.totalNodesAdded).toBeGreaterThan(0);
    expect(res.updatedProject.glyphs[0x3042].modified).toBe(true);
    expect(res.updatedProject.glyphs[0x3044].modified).toBeFalsy();
  });

  it('batchResolveProjectIntersections sets modified only on changed glyphs', () => {
    const overlapping = makeGlyph(0x3042, 'あ', [
      rectContour('r1', 100, 100, 400, 400),
      rectContour('r2', 300, 300, 600, 600),
    ]);
    const separate = makeGlyph(0x3044, 'い', [rectContour('r3', 100, 100, 400, 400)]);
    const project = makeProject([overlapping, separate]);
    const res = batchResolveProjectIntersections(project);
    expect(res.resolvedGlyphsCount).toBe(1);
    expect(res.updatedProject.glyphs[0x3042].modified).toBe(true);
    expect(res.updatedProject.glyphs[0x3044].modified).toBeFalsy();
  });

  it('batchOptimizeProjectNodes treats an explicitly empty target list as no base glyphs', () => {
    // Finding 22: an empty targetUnicodes array used to fall back to
    // processing every glyph, unlike extremaOptimizer / strokeEqualizer.
    const project = makeProject([
      makeGlyph(0x3042, 'あ', [denseTopEdgeContour()]),
      makeGlyph(0x3044, 'い', [denseTopEdgeContour()]),
    ]);
    const res = batchOptimizeProjectNodes(project, []);
    expect(res.processedGlyphsCount).toBe(0);
    expect(res.optimizedGlyphsCount).toBe(0);
    expect(res.totalReducedNodes).toBe(0);
    expect(res.updatedProject.glyphs[0x3042].modified).toBeFalsy();
    expect(res.updatedProject.glyphs[0x3044].modified).toBeFalsy();
  });

  it('batchResolveProjectIntersections resolves IVS variants as well', () => {
    // Finding 23: the batch intersection resolver used to take only
    // targetUnicodes and never processed IVS variants.
    const overlappingBase = makeGlyph(0x3042, 'あ', [
      rectContour('r1', 100, 100, 400, 400),
      rectContour('r2', 300, 300, 600, 600),
    ]);
    const overlappingIvs = makeGlyph(0x3042, 'あ', [
      rectContour('r1', 100, 100, 400, 400),
      rectContour('r2', 300, 300, 600, 600),
    ]);
    const project = {
      ...makeProject([overlappingBase]),
      ivsVariants: {
        '3042_E0100': {
          id: '3042_E0100',
          baseUnicode: 0x3042,
          selectorCode: 0xe0100,
          glyph: overlappingIvs,
        },
      },
    } as unknown as FontProject;
    const res = batchResolveProjectIntersections(project);
    expect(res.resolvedGlyphsCount).toBe(2);
    expect(res.updatedProject.glyphs[0x3042].modified).toBe(true);
    expect(res.updatedProject.ivsVariants?.['3042_E0100'].glyph.modified).toBe(true);
  });

  it('batchResolveProjectIntersections honors an explicit IVS-only target', () => {
    const overlappingBase = makeGlyph(0x3042, 'あ', [
      rectContour('r1', 100, 100, 400, 400),
      rectContour('r2', 300, 300, 600, 600),
    ]);
    const overlappingIvs = makeGlyph(0x3042, 'あ', [
      rectContour('r1', 100, 100, 400, 400),
      rectContour('r2', 300, 300, 600, 600),
    ]);
    const project = {
      ...makeProject([overlappingBase]),
      ivsVariants: {
        '3042_E0100': {
          id: '3042_E0100',
          baseUnicode: 0x3042,
          selectorCode: 0xe0100,
          glyph: overlappingIvs,
        },
      },
    } as unknown as FontProject;
    // Empty base target list + explicit IVS key: only the variant is resolved.
    const res = batchResolveProjectIntersections(project, [], ['3042_E0100']);
    expect(res.resolvedGlyphsCount).toBe(1);
    expect(res.updatedProject.glyphs[0x3042].modified).toBeFalsy();
    expect(res.updatedProject.ivsVariants?.['3042_E0100'].glyph.modified).toBe(true);
  });
});

describe('automation & adjustment audit regressions', () => {
  it('batchResolveProjectIntersections returns original project when unchanged and updates lsb when resolved', () => {
    const clean = makeProject([makeGlyph(0x3044, 'い', [rectContour('r1', 100, 100, 400, 400)])]);
    const cleanRes = batchResolveProjectIntersections(clean);
    expect(cleanRes.resolvedGlyphsCount).toBe(0);
    expect(cleanRes.updatedProject).toBe(clean);

    const overlapping = makeGlyph(0x3042, 'あ', [
      rectContour('r1', 120, 100, 400, 400),
      rectContour('r2', 300, 300, 600, 600),
    ]);
    overlapping.lsb = 999; // stale lsb
    const ovRes = batchResolveProjectIntersections(makeProject([overlapping]));
    expect(ovRes.resolvedGlyphsCount).toBe(1);
    expect(ovRes.updatedProject.glyphs[0x3042].lsb).toBe(120);
  });

  it('batchOptimizeProjectExtrema returns original project when nothing changes', () => {
    const project = makeProject([makeGlyph(0x3042, 'あ', [rectContour('r1', 100, 100, 500, 500)])]);
    const res = batchOptimizeProjectExtrema(project);
    expect(res.optimizedGlyphsCount).toBe(0);
    expect(res.updatedProject).toBe(project);
  });

  it('optimizeContoursExtrema keeps axis alignment on every inserted node of a multi-extrema curve', () => {
    // Diagonal S/loop-like single cubic segment with both X and Y extrema inside (0, 1)
    const contour: PathContour = {
      id: 'multi-ext',
      closed: false,
      nodes: [
        { id: 'p0', x: 100, y: 300, type: 'corner', handleOut: { x: 450, y: 50 } },
        { id: 'p3', x: 250, y: 600, type: 'corner', handleIn: { x: 50, y: 500 } },
      ],
    };
    const res = optimizeContoursExtrema([contour], {
      alignHandlesToAxis: true,
      minDistanceThreshold: 5,
      minParameterThreshold: 0.03,
    });
    expect(res.addedNodesCount).toBeGreaterThanOrEqual(2);
    const insertedNodes = res.contours[0].nodes.slice(1, -1);
    for (const node of insertedNodes) {
      const xAligned =
        node.handleIn?.x === node.x && node.handleOut?.x === node.x;
      const yAligned =
        node.handleIn?.y === node.y && node.handleOut?.y === node.y;
      expect(xAligned || yAligned).toBe(true);
    }
  });

  it('optimizeContourCollinearAndSmooth keeps a collinear node when a neighbor handle pulls the curve away', () => {
    const curved: PathContour = {
      id: 'curved-collinear',
      closed: true,
      nodes: [
        { id: 'n0', x: 100, y: 100, type: 'corner', handleOut: { x: 100, y: 260 } },
        { id: 'n1', x: 300, y: 100, type: 'corner' },
        { id: 'n2', x: 500, y: 100, type: 'corner' },
        { id: 'n3', x: 500, y: 500, type: 'corner' },
        { id: 'n4', x: 100, y: 500, type: 'corner' },
      ],
    };
    const res = optimizeContourCollinearAndSmooth(curved, { level: 'normal' });
    expect(res.nodes.some((n) => n.x === 300 && n.y === 100)).toBe(true);
  });

  it('autoAlignContoursForInterpolation rotates closed start node accurately for scaled/shifted masters', () => {
    const ref: PathContour[] = [
      {
        id: 'ref',
        closed: true,
        nodes: [
          { id: 'r0', x: 100, y: 100, type: 'corner' },
          { id: 'r1', x: 300, y: 100, type: 'corner' },
          { id: 'r2', x: 300, y: 500, type: 'corner' },
          { id: 'r3', x: 100, y: 500, type: 'corner' },
        ],
      },
    ];
    // Shifted far right (+600) and widened, with start node rotated by 2
    const tgt: PathContour[] = [
      {
        id: 'tgt',
        closed: true,
        nodes: [
          { id: 't2', x: 1100, y: 500, type: 'corner' },
          { id: 't3', x: 700, y: 500, type: 'corner' },
          { id: 't0', x: 700, y: 100, type: 'corner' },
          { id: 't1', x: 1100, y: 100, type: 'corner' },
        ],
      },
    ];
    const aligned = autoAlignContoursForInterpolation(ref, tgt);
    expect(aligned.compatible).toBe(true);
    expect(aligned.startRotatedCount).toBe(1);
    expect(aligned.contours[0].nodes[0]).toMatchObject({ x: 700, y: 100 });
    expect(aligned.contours[0].nodes[1]).toMatchObject({ x: 1100, y: 100 });
  });
});
