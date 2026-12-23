import { describe, it, expect } from 'vitest';
import { snapSinglePoint, snapContourMovement, getSnapThreshold, createSnapTargetCache } from './snapOperations';
import { createRectContour } from '../path/shapes';
import { GridSettings } from '../../types';

const baseGridSettings: GridSettings = {
  showGrid: true,
  gridSize: 128,
  snapToGrid: true,
  snapToGuides: false,
  showMetrics: false,
  japaneseGuide: 'none',
  showBodyFrame: false,
  showKanaFrame: false,
};

/** Guide snapping on, grid off unless overridden; metrics on, center off. */
const snapSettings = (over: Partial<GridSettings> = {}): GridSettings => ({
  showGrid: true,
  gridSize: 50,
  snapToGrid: false,
  snapToGuides: true,
  showMetrics: true,
  japaneseGuide: 'none',
  showBodyFrame: false,
  showKanaFrame: false,
  showVerticalCenter: false,
  ...over,
});

const metricsBase = { lsb: 100, advanceWidth: 900, descender: 1000 };

const diagonalGuide = (id = 'd1') => ({
  id,
  type: 'diagonal' as const,
  position: 0,
  p1: { x: 0, y: 6 },
  p2: { x: 1000, y: 1006 },
  angle: 45,
});

describe('center-aligned grid snapping', () => {
  it('snaps points relative to canvas center (upm / 2) for non-divisor grid sizes', () => {
    const metrics = { lsb: 100, advanceWidth: 900, descender: 1000 };

    // Center itself (500, 500) must always be a grid intersection
    const centerSnap = snapSinglePoint({ x: 503, y: 497 }, [], metrics, [], 8, baseGridSettings);
    expect(centerSnap.point).toEqual({ x: 500, y: 500 });

    // Adjacent grid lines around center for gridSize=128 are 500 - 128 = 372 and 500 + 128 = 628
    const aroundSnap = snapSinglePoint({ x: 375, y: 625 }, [], metrics, [], 8, baseGridSettings);
    expect(aroundSnap.point).toEqual({ x: 372, y: 628 });
  });

  it('keeps standard multiples aligned for divisor grid sizes (e.g. 50 on 1000 UPM)', () => {
    const metrics = { lsb: 100, advanceWidth: 900, descender: 1000 };
    const settings50: GridSettings = { ...baseGridSettings, gridSize: 50 };

    const res = snapSinglePoint({ x: 148, y: 803 }, [], metrics, [], 8, settings50);
    expect(res.point).toEqual({ x: 150, y: 800 });
  });

  it('snaps contour movement to center-aligned grid lines', () => {
    const metrics = { lsb: 100, advanceWidth: 900, descender: 1000 };
    const initialBBox = { minX: 400, minY: 400, maxX: 500, maxY: 500, centerX: 450, centerY: 450 };

    // Moving by (+53, -47) moves center from (450, 450) to (503, 403), and maxX/maxY to (553, 453)
    //Wait: maxX=500 + dx=125 => 625 (near 628), minY=400 - 25 => 375 (near 372)
    const res = snapContourMovement(initialBBox, 125, -25, [], metrics, [], 10, undefined, baseGridSettings);
    expect(res.dx).toBe(128); // maxX 500 + 128 = 628
    expect(res.dy).toBe(-28); // minY 400 - 28 = 372
  });
});

describe('M3: snap targets follow what is drawn', () => {
  it('does not snap to the undrawn 9%/91% jizura frame', () => {
    const res = snapSinglePoint({ x: 500, y: 92 }, [], metricsBase, [], 8, snapSettings());
    expect(res.point).toEqual({ x: 500, y: 92 });
  });

  it('does not snap to metrics when showMetrics is OFF', () => {
    const res = snapSinglePoint(
      { x: 500, y: 798 },
      [],
      metricsBase,
      [],
      8,
      snapSettings({ showMetrics: false })
    );
    expect(res.point).toEqual({ x: 500, y: 798 });
  });

  it('snaps to the baseline when showMetrics is ON', () => {
    const res = snapSinglePoint({ x: 500, y: 798 }, [], metricsBase, [], 8, snapSettings());
    expect(res.point).toEqual({ x: 500, y: 800 });
    expect(res.activeGuides.some((g) => g.targetType === 'baseline')).toBe(true);
  });

  it('snaps vertical center (X) only when metrics or a vertical center guide is visible', () => {
    const on = snapSinglePoint(
      { x: 503, y: 200 },
      [],
      metricsBase,
      [],
      8,
      snapSettings({ showMetrics: true, showVerticalCenter: true })
    );
    expect(on.point).toEqual({ x: 500, y: 200 });

    const metricsOff = snapSinglePoint(
      { x: 503, y: 200 },
      [],
      metricsBase,
      [],
      8,
      snapSettings({ showMetrics: false, showVerticalCenter: true, japaneseGuide: 'none', verticalGuide: 'none' })
    );
    expect(metricsOff.point).toEqual({ x: 503, y: 200 });

    const centerOff = snapSinglePoint(
      { x: 503, y: 200 },
      [],
      metricsBase,
      [],
      8,
      snapSettings({ showMetrics: true, showVerticalCenter: false, japaneseGuide: 'none', verticalGuide: 'none' })
    );
    expect(centerOff.point).toEqual({ x: 503, y: 200 });
  });

  it('snaps horizontal center (Y) only when a Japanese guide with a horizontal center line is active', () => {
    const crossOn = snapSinglePoint(
      { x: 200, y: 503 },
      [],
      metricsBase,
      [],
      8,
      snapSettings({ showMetrics: false, showVerticalCenter: false, japaneseGuide: 'cross' })
    );
    expect(crossOn.point).toEqual({ x: 200, y: 500 });

    const verticalOnly = snapSinglePoint(
      { x: 200, y: 503 },
      [],
      metricsBase,
      [],
      8,
      snapSettings({ showMetrics: true, showVerticalCenter: true, verticalGuide: 'center', japaneseGuide: 'none' })
    );
    expect(verticalOnly.point).toEqual({ x: 200, y: 503 });
  });

  it('respects custom kanjiFrameRatio and kanaFrameRatio from metrics', () => {
    const metricsCustom = {
      ...metricsBase,
      upm: 1000,
      kanjiFrameRatio: 0.9,
      kanaFrameRatio: 0.7,
    };
    const kanji = snapSinglePoint(
      { x: 52, y: 948 },
      [],
      metricsCustom,
      [],
      8,
      snapSettings({ showMetrics: false, showBodyFrame: true, showKanaFrame: false })
    );
    expect(kanji.point).toEqual({ x: 50, y: 950 });

    const kana = snapSinglePoint(
      { x: 152, y: 848 },
      [],
      metricsCustom,
      [],
      8,
      snapSettings({ showMetrics: false, showBodyFrame: false, showKanaFrame: true })
    );
    expect(kana.point).toEqual({ x: 150, y: 850 });
  });

  it('treats omitted showMetrics, showBodyFrame, and showKanaFrame as ON', () => {
    const settings = {
      showGrid: false,
      gridSize: 50,
      snapToGrid: false,
      snapToGuides: true,
      japaneseGuide: 'none',
    } as GridSettings;
    const baseline = snapSinglePoint({ x: 200, y: 798 }, [], metricsBase, [], 8, settings);
    expect(baseline.point).toEqual({ x: 200, y: 800 });

    const body = snapSinglePoint({ x: 77, y: 923 }, [], metricsBase, [], 8, settings);
    expect(body.point).toEqual({ x: 75, y: 925 });

    const kana = snapSinglePoint({ x: 112, y: 888 }, [], metricsBase, [], 8, settings);
    expect(kana.point).toEqual({ x: 110, y: 890 });
  });

  it('anchors center-aligned grid snap to upm/2 instead of descender', () => {
    const metricsWithDifferentDescender = {
      lsb: 100,
      advanceWidth: 900,
      upm: 1000,
      descender: 900,
    };
    const res = snapSinglePoint(
      { x: 503, y: 503 },
      [],
      metricsWithDifferentDescender,
      [],
      8,
      { ...baseGridSettings, gridSize: 128, showGrid: true }
    );
    expect(res.point).toEqual({ x: 500, y: 500 });
  });
});

describe('M2: grid snap follows grid visibility', () => {
  it('does not snap to grid lines when showGrid is OFF', () => {
    const res = snapSinglePoint(
      { x: 503, y: 497 },
      [],
      metricsBase,
      [],
      8,
      { ...baseGridSettings, gridSize: 50, showGrid: false }
    );
    expect(res.point).toEqual({ x: 503, y: 497 });
  });

  it('snaps to grid lines when showGrid is ON', () => {
    const res = snapSinglePoint(
      { x: 503, y: 497 },
      [],
      metricsBase,
      [],
      8,
      { ...baseGridSettings, gridSize: 50, showGrid: true }
    );
    expect(res.point).toEqual({ x: 500, y: 500 });
  });
});

describe('L6: absent gridSettings means snap OFF', () => {
  it('snapSinglePoint without gridSettings does not snap', () => {
    const res = snapSinglePoint({ x: 503, y: 497 }, [], metricsBase, [], 8, undefined);
    expect(res.point).toEqual({ x: 503, y: 497 });
    expect(res.activeGuides).toEqual([]);
  });

  it('snapContourMovement without gridSettings returns the raw delta', () => {
    const bbox = { minX: 400, minY: 400, maxX: 500, maxY: 500, centerX: 450, centerY: 450 };
    const res = snapContourMovement(bbox, 53, -47, [], metricsBase, [], 10, undefined, undefined);
    expect(res.dx).toBe(53);
    expect(res.dy).toBe(-47);
    expect(res.activeGuides).toEqual([]);
  });
});

describe('M10: one priority / grid-vs-guide rule in both snap functions', () => {
  it('single point: baseline beats a custom guide at the same distance', () => {
    const guides = [{ id: 'g1', type: 'h' as const, position: 800 }];
    const res = snapSinglePoint({ x: 500, y: 805 }, [], metricsBase, guides, 8, snapSettings());
    expect(res.point).toEqual({ x: 500, y: 800 });
    expect(res.activeGuides.find((g) => g.type === 'h')?.targetType).toBe('baseline');
  });

  it('single point: on a grid/guide tie the guide wins', () => {
    const guides = [{ id: 'g1', type: 'h' as const, position: 500 }];
    const res = snapSinglePoint(
      { x: 500, y: 502 },
      [],
      metricsBase,
      guides,
      8,
      snapSettings({ snapToGrid: true, gridSize: 4, showMetrics: false })
    );
    expect(res.point.y).toBe(500);
    expect(res.activeGuides.find((g) => g.type === 'h')?.targetType).toBe('custom');
  });

  it('movement: baseline beats a custom guide at the same distance', () => {
    const bbox = { minX: 400, minY: 400, maxX: 500, maxY: 500, centerX: 450, centerY: 450 };
    const guides = [{ id: 'g1', type: 'h' as const, position: 800 }];
    const res = snapContourMovement(bbox, 0, 302, [], metricsBase, guides, 10, undefined, snapSettings());
    expect(res.dy).toBe(300);
    expect(res.activeGuides.find((g) => g.type === 'h')?.targetType).toBe('baseline');
  });

  it('movement: on a grid/guide tie the guide wins, on a grid lead the grid wins', () => {
    const bbox = { minX: 400, minY: 400, maxX: 500, maxY: 500, centerX: 450, centerY: 450 };
    const settings = snapSettings({ snapToGrid: true, gridSize: 50, showMetrics: false });
    const tie = snapContourMovement(
      bbox, 0, 52, [], metricsBase,
      [{ id: 'g1', type: 'h' as const, position: 500 }],
      10, undefined, settings
    );
    expect(tie.dy).toBe(50);
    expect(tie.activeGuides.find((g) => g.type === 'h')?.targetType).toBe('custom');
    const gridLead = snapContourMovement(
      bbox, 0, 52, [], metricsBase,
      [{ id: 'g1', type: 'h' as const, position: 505 }],
      10, undefined, settings
    );
    expect(gridLead.dy).toBe(50);
    expect(gridLead.activeGuides.find((g) => g.type === 'h')?.targetType).toBe('grid');
  });
});

describe('H2/L7: diagonal guides only win when strictly closer', () => {
  it('single point: a farther diagonal does not discard a single-axis snap', () => {
    const guides = [
      { id: 'g1', type: 'h' as const, position: 500 },
      diagonalGuide(),
    ];
    const res = snapSinglePoint(
      { x: 500, y: 502 },
      [],
      metricsBase,
      guides,
      12,
      snapSettings({ showMetrics: false, snapToGrid: false })
    );
    expect(res.point).toEqual({ x: 500, y: 500 });
    expect(res.activeGuides.some((g) => g.type === 'diagonal')).toBe(false);
    expect(res.activeGuides.find((g) => g.type === 'h')?.targetType).toBe('custom');
  });

  it('single point: a closer diagonal wins and removes the H/V guides', () => {
    const guides = [
      { id: 'g1', type: 'h' as const, position: 508 },
      diagonalGuide(),
    ];
    const res = snapSinglePoint(
      { x: 500, y: 502 },
      [],
      metricsBase,
      guides,
      12,
      snapSettings({ showMetrics: false, snapToGrid: false })
    );
    expect(res.point).toEqual({ x: 498, y: 504 });
    expect(res.activeGuides).toHaveLength(1);
    expect(res.activeGuides[0].type).toBe('diagonal');
  });

  it('single point: a diagonal does not beat a grid win it is farther from (L7)', () => {
    const guides = [
      { id: 'g1', type: 'h' as const, position: 507 },
      diagonalGuide(),
    ];
    const res = snapSinglePoint(
      { x: 500, y: 502 },
      [],
      metricsBase,
      guides,
      12,
      snapSettings({ showMetrics: false, snapToGrid: true, gridSize: 50 })
    );
    expect(res.point.y).toBe(500);
    expect(res.activeGuides.some((g) => g.type === 'diagonal')).toBe(false);
    expect(res.activeGuides.find((g) => g.type === 'h')?.targetType).toBe('grid');
  });
});

describe('M9: contour movement snaps to diagonal guides', () => {
  const bbox = { minX: 400, minY: 400, maxX: 500, maxY: 500, centerX: 450, centerY: 450 };

  it('moves the contour onto the diagonal when unopposed', () => {
    const res = snapContourMovement(
      bbox, 50, 52, [], metricsBase, [diagonalGuide()], 10, undefined,
      snapSettings({ showMetrics: false, snapToGrid: false })
    );
    expect(res.dx).toBe(48);
    expect(res.dy).toBe(54);
    expect(res.activeGuides).toHaveLength(1);
    expect(res.activeGuides[0].type).toBe('diagonal');
  });

  it('keeps the closer horizontal snap over a farther diagonal', () => {
    const guides = [
      { id: 'g1', type: 'h' as const, position: 500 },
      diagonalGuide(),
    ];
    const res = snapContourMovement(
      bbox, 50, 52, [], metricsBase, guides, 10, undefined,
      snapSettings({ showMetrics: false, snapToGrid: false })
    );
    expect(res.dx).toBe(50);
    expect(res.dy).toBe(50);
    expect(res.activeGuides.some((g) => g.type === 'diagonal')).toBe(false);
  });
});

describe('L13: snap threshold follows zoom without a floor of 7', () => {
  it('returns Math.round(12 / zoom) with a floor of 1', () => {
    expect(getSnapThreshold(1)).toBe(12);
    expect(getSnapThreshold(2)).toBe(6);
    expect(getSnapThreshold(3)).toBe(4);
    expect(getSnapThreshold(4)).toBe(3);
    expect(getSnapThreshold(12)).toBe(1);
    expect(getSnapThreshold(100)).toBe(1);
    expect(getSnapThreshold(0.5)).toBe(24);
  });

  it('uses the given snapThresholdPx as the on-screen radius', () => {
    expect(getSnapThreshold(1, 20)).toBe(20);
    expect(getSnapThreshold(2, 20)).toBe(10);
    expect(getSnapThreshold(2, 4)).toBe(2);
    expect(getSnapThreshold(100, 24)).toBe(1);
  });

  it('falls back to 12 for a non-positive or non-finite threshold', () => {
    expect(getSnapThreshold(1, 0)).toBe(12);
    expect(getSnapThreshold(1, -5)).toBe(12);
    expect(getSnapThreshold(1, Number.NaN)).toBe(12);
  });
});

describe('L14: snap markers use the snapped coordinates', () => {
  it('single point: the H guide marker X is the snapped X', () => {
    const guides = [
      { id: 'g1', type: 'h' as const, position: 500 },
      { id: 'g2', type: 'v' as const, position: 500 },
    ];
    const res = snapSinglePoint(
      { x: 503, y: 502 },
      [],
      metricsBase,
      guides,
      8,
      snapSettings({ showMetrics: false })
    );
    expect(res.point).toEqual({ x: 500, y: 500 });
    expect(res.activeGuides.find((g) => g.type === 'h')?.snapPoint).toEqual({ x: 500, y: 500 });
    expect(res.activeGuides.find((g) => g.type === 'v')?.snapPoint).toEqual({ x: 500, y: 500 });
  });

  it('movement: the grid Y guide marker X is the snapped center X', () => {
    const bbox = { minX: 400, minY: 400, maxX: 500, maxY: 500, centerX: 450, centerY: 450 };
    const res = snapContourMovement(bbox, 125, -25, [], metricsBase, [], 10, undefined, baseGridSettings);
    expect(res.dx).toBe(128);
    expect(res.dy).toBe(-28);
    // Snapped center is (450 + 128, 450 - 28) = (578, 422).
    expect(res.activeGuides.find((g) => g.type === 'h')?.snapPoint).toEqual({ x: 578, y: 372 });
    expect(res.activeGuides.find((g) => g.type === 'v')?.snapPoint).toEqual({ x: 628, y: 422 });
  });
});

describe('L15: movement snap uses all contour nodes', () => {
  it('snaps on the 11th node, not just the first 10', () => {
    const bbox = { minX: 0, minY: 0, maxX: 100, maxY: 100, centerX: 50, centerY: 50 };
    const nodes = [
      ...Array.from({ length: 10 }, () => ({ x: 0, y: 0 })),
      { x: 0, y: 105 },
    ];
    const res = snapContourMovement(
      bbox, 0, 690, [], metricsBase, [], 8, nodes, snapSettings()
    );
    expect(res.dy).toBe(695);
  });
});

describe('B-new-3: session snap target cache', () => {
  it('reuses the built target lists while inputs are unchanged', () => {
    const cache = createSnapTargetCache();
    const other = [createRectContour(100, 300, 200, 400)];
    const settings = snapSettings();
    const guides: never[] = [];
    const first = cache.getBaseTargets(other, metricsBase, guides, settings);
    // Same contour objects (fresh array) and same references: cache hit.
    const second = cache.getBaseTargets([...other], metricsBase, guides, settings);
    expect(second.hTargets).toBe(first.hTargets);
    expect(second.vTargets).toBe(first.vTargets);
    expect(second.hNodeInsertIndex).toBe(first.hNodeInsertIndex);
    // A replaced other contour invalidates the cache.
    const replaced = [createRectContour(100, 300, 200, 400)];
    const third = cache.getBaseTargets(replaced, metricsBase, guides, settings);
    expect(third.hTargets).not.toBe(first.hTargets);
    // A different settings object invalidates the cache.
    const fourth = cache.getBaseTargets(other, metricsBase, guides, snapSettings());
    expect(fourth.hTargets).not.toBe(first.hTargets);
  });

  it('snapContourMovement with the cache matches the uncached result', () => {
    const cache = createSnapTargetCache();
    const other = [
      createRectContour(100, 300, 200, 400),
      createRectContour(500, 100, 700, 200),
    ];
    const settings = snapSettings();
    const bbox = { minX: 400, minY: 400, maxX: 500, maxY: 500, centerX: 450, centerY: 450 };
    for (const [dx, dy] of [[-150, -95], [50, 120], [0, -200], [130, 30]] as const) {
      const cached = snapContourMovement(bbox, dx, dy, [...other], metricsBase, [], 10, undefined, settings, cache);
      const plain = snapContourMovement(bbox, dx, dy, [...other], metricsBase, [], 10, undefined, settings);
      expect(cached).toEqual(plain);
    }
  });

  it('snapSinglePoint with the cache matches the uncached result, including node targets', () => {
    const cache = createSnapTargetCache();
    const other = [createRectContour(100, 300, 200, 400)];
    const settings = snapSettings();
    const nodes = [
      { id: 'n1', x: 150, y: 300 },
      { id: 'n2', x: 150, y: 500 },
      { id: 'n3', x: 150, y: 700 },
    ];
    for (const pos of [
      { x: 152, y: 303 },
      { x: 148, y: 497 },
      { x: 151, y: 702 },
      { x: 350, y: 350 },
      { x: 500, y: 798 },
    ]) {
      const cached = snapSinglePoint(pos, [...other], metricsBase, [], 8, settings, nodes, 'n2', cache);
      const plain = snapSinglePoint(pos, [...other], metricsBase, [], 8, settings, nodes, 'n2');
      expect(cached).toEqual(plain);
    }
  });

  it('snapSinglePoint with the cache follows a replaced other contour', () => {
    const cache = createSnapTargetCache();
    const settings = snapSettings();
    const first = snapSinglePoint(
      { x: 152, y: 303 },
      [createRectContour(100, 300, 200, 400)],
      metricsBase, [], 8, settings, [], undefined, cache
    );
    expect(first.point).toEqual({ x: 150, y: 300 });
    // The other contour moves away: the same point must no longer snap
    // to its horizontal edge (the vertical center line still applies),
    // even though the cache was warm.
    const moved = snapSinglePoint(
      { x: 152, y: 303 },
      [createRectContour(100, 500, 200, 600)],
      metricsBase, [], 8, settings, [], undefined, cache
    );
    expect(moved.point).toEqual({ x: 150, y: 303 });
  });

  it('snapSinglePoint with cache matches uncached behavior on dense contours with close rounded coordinates', () => {
    const cache = createSnapTargetCache();
    const other = [createRectContour(100, 300, 200, 400)];
    const settings = snapSettings();
    const nodes = [
      { id: 'n1', x: 150.1, y: 300.1 },
      { id: 'n2', x: 150.4, y: 300.4 },
      ...Array.from({ length: 180 }, (_, idx) => ({
        id: `extra-${idx}`,
        x: 500 + (idx % 20) * 15,
        y: 200 + Math.floor(idx / 20) * 40,
      })),
    ];
    for (const pos of [
      { x: 151, y: 302 },
      { x: 516, y: 242 },
      { x: 350, y: 799 },
    ]) {
      const cached = snapSinglePoint(pos, [...other], metricsBase, [], 4, settings, nodes, 'extra-0', cache);
      const plain = snapSinglePoint(pos, [...other], metricsBase, [], 4, settings, nodes, 'extra-0');
      expect(cached).toEqual(plain);
    }
  });

  it('snapContourMovement snaps reliably even when moving dense >120-node contours', () => {
    const bbox = { minX: 0, minY: 0, maxX: 100, maxY: 100, centerX: 50, centerY: 50 };
    const denseNodes = Array.from({ length: 240 }, (_, idx) => ({
      x: (idx % 20) * 5,
      y: Math.floor(idx / 20) * 8,
    }));
    // Moving down by 698 puts maxY (100 + 698 = 798) within 2 units of baseline Y=800 -> snaps to dy=700
    const res = snapContourMovement(bbox, 0, 698, [], metricsBase, [], 8, denseNodes, snapSettings());
    expect(res.dy).toBe(700);
  });
});
