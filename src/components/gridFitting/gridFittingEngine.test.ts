import { describe, it, expect } from 'vitest';
import {
  applyGridFittingToGlyph,
  contoursToSvgPath,
  detectGlyphStems,
} from './gridFittingEngine';
import { GlyphData } from '../../types';
import { GridFittingConfig } from './types';

const DEFAULT_CONFIG: GridFittingConfig = {
  snapStrength: 1.0,
  minStemWidthPx: 1.0,
  snapVertical: true,
  snapHorizontal: true,
  snapMetrics: true,
  adjustHandles: true,
};

describe('gridFittingEngine', () => {
  it('handles empty glyph contours safely without throwing', () => {
    const emptyGlyph: GlyphData = {
      unicode: 0x3042,
      char: 'あ',
      name: 'uni3042',
      advanceWidth: 1000,
      lsb: 50,
      contours: [],
    };

    expect(detectGlyphStems([], 16, 1000)).toEqual([]);
    expect(contoursToSvgPath([])).toBe('');
    const result = applyGridFittingToGlyph(emptyGlyph, 16, 1000, DEFAULT_CONFIG);
    expect(result).toBe(emptyGlyph);
  });

  it('snaps closed vertical stem rectangle coordinates to pixel grid cleanly', () => {
    const rectGlyph: GlyphData = {
      unicode: 73,
      char: 'I',
      name: 'I',
      advanceWidth: 1000,
      lsb: 100,
      contours: [
        {
          id: 'stem1',
          closed: true,
          nodes: [
            { id: 'n1', x: 202, y: 204, type: 'corner' },
            { id: 'n2', x: 302, y: 204, type: 'corner' },
            { id: 'n3', x: 302, y: 798, type: 'corner' },
            { id: 'n4', x: 202, y: 798, type: 'corner' },
          ],
        },
      ],
    };

    const stems = detectGlyphStems(rectGlyph.contours, 16, 1000);
    expect(stems.some((s) => s.type === 'v')).toBe(true);

    const fitted = applyGridFittingToGlyph(rectGlyph, 16, 1000, DEFAULT_CONFIG);
    expect(fitted.modified).toBe(true);
    expect(fitted.contours[0].nodes).toHaveLength(4);
    expect(contoursToSvgPath(fitted.contours)).toContain('Z');
  });

  it('snaps to custom project ascender/baseline/capHeight/xHeight metrics when provided', () => {
    const glyph: GlyphData = {
      unicode: 65,
      char: 'A',
      name: 'A',
      advanceWidth: 1000,
      lsb: 100,
      contours: [
        {
          id: 'stem1',
          closed: true,
          nodes: [
            // baselineY = 880, capHeightY = 880 - 740 = 140, xHeightY = 880 - 520 = 360
            { id: 'n1', x: 200, y: 145, type: 'corner' },
            { id: 'n2', x: 300, y: 365, type: 'corner' },
            { id: 'n3', x: 300, y: 875, type: 'corner' },
            { id: 'n4', x: 200, y: 875, type: 'corner' },
          ],
        },
      ],
    };

    const fitted = applyGridFittingToGlyph(
      glyph,
      16,
      1000,
      { ...DEFAULT_CONFIG, snapHorizontal: false, snapVertical: false, minStemWidthPx: 0 },
      { unitsPerEm: 1000, ascender: 880, descender: -120, capHeight: 740, xHeight: 520 }
    );

    expect(fitted.contours[0].nodes[0].y).toBe(140);
    expect(fitted.contours[0].nodes[1].y).toBe(360);
    expect(fitted.contours[0].nodes[2].y).toBe(880);
  });

  it('preserves exact relative Bezier handle offset when snapStrength < 1.0', () => {
    // At ppem=10, upm=1000 => pixelSizeInUnits = 100.
    // Node at x=120 snaps toward 100 with strength=0.5 => x=110 (dx = -10).
    // Handle relative offset (+30, -20) must shift by exact dx (-10), not dx * strength (-5).
    const curveGlyph: GlyphData = {
      unicode: 0x3042,
      char: 'あ',
      name: 'uni3042',
      advanceWidth: 1000,
      lsb: 100,
      contours: [
        {
          id: 'curve1',
          closed: false,
          nodes: [
            {
              id: 'n1',
              x: 120,
              y: 220,
              type: 'smooth',
              handleIn: { x: 90, y: 240 },
              handleOut: { x: 150, y: 200 },
            },
            {
              id: 'n2',
              x: 400,
              y: 500,
              type: 'corner',
            },
          ],
        },
      ],
    };

    const fitted = applyGridFittingToGlyph(curveGlyph, 10, 1000, {
      ...DEFAULT_CONFIG,
      snapStrength: 0.5,
      snapMetrics: false,
      minStemWidthPx: 0,
      adjustHandles: true,
    });

    const node1 = fitted.contours[0].nodes[0];
    expect(node1.x).toBe(110);
    expect(node1.y).toBe(210);
    expect(node1.handleIn).toEqual({ x: 80, y: 230 });
    expect(node1.handleOut).toEqual({ x: 140, y: 190 });
  });

  it('expands narrow stem walls without shifting unrelated nearby stroke nodes', () => {
    // ppem=10, upm=1000 -> pixelSizeInUnits=100. minStemWidthPx=1.0 -> minStrokeUnits=100.
    // Left stroke: x=200..240 (width 40 < 100), should expand walls by +-30 -> x=170 and x=270.
    // Nearby diagonal contour vertex at x=265 (25 units from highWall=240) must NOT be treated as part of highWall=240.
    const glyph: GlyphData = {
      unicode: 0x5ddd,
      char: '川',
      name: 'uni5DDD',
      advanceWidth: 1000,
      lsb: 100,
      contours: [
        {
          id: 'thin-stem',
          closed: true,
          nodes: [
            { id: 'l1', x: 200, y: 100, type: 'corner' },
            { id: 'l2', x: 240, y: 100, type: 'corner' },
            { id: 'l3', x: 240, y: 800, type: 'corner' },
            { id: 'l4', x: 200, y: 800, type: 'corner' },
          ],
        },
        {
          id: 'nearby-unrelated',
          closed: true,
          nodes: [
            { id: 'r1', x: 265, y: 100, type: 'corner' },
            { id: 'r2', x: 400, y: 150, type: 'corner' },
            { id: 'r3', x: 500, y: 800, type: 'corner' },
          ],
        },
      ],
    };

    const fitted = applyGridFittingToGlyph(glyph, 10, 1000, {
      ...DEFAULT_CONFIG,
      snapVertical: false,
      snapHorizontal: false,
      snapMetrics: false,
      minStemWidthPx: 1.0,
      snapStrength: 1.0,
    });

    // Left thin stem expanded symmetrically
    expect(fitted.contours[0].nodes[0].x).toBe(170);
    expect(fitted.contours[0].nodes[1].x).toBe(270);
    // Unrelated nearby vertex at 265 stayed untouched
    expect(fitted.contours[1].nodes[0].x).toBe(265);
  });

  it('does not misdetect hollow interior counter gap of "口" as a filled stem', () => {
    // Outer square: 200..800, inner counter hole: 350..650 (width=300, strokes are 150 each)
    //Wait: stroke width = 150 (in stem range 15..250). Inner hole between 350..650 is unfilled, and
    // if inner hole were narrow (e.g. 120u: outer 200..620, inner 350..470), old wall-pairing would
    // falsely treat 350..470 as a vertical stem!
    const hollowBox: GlyphData = {
      unicode: 0x53e3,
      char: '口',
      name: 'uni53E3',
      advanceWidth: 1000,
      lsb: 200,
      contours: [
        {
          id: 'outer',
          closed: true,
          nodes: [
            { id: 'o1', x: 200, y: 200, type: 'corner' },
            { id: 'o2', x: 620, y: 200, type: 'corner' },
            { id: 'o3', x: 620, y: 620, type: 'corner' },
            { id: 'o4', x: 200, y: 620, type: 'corner' },
          ],
        },
        {
          id: 'inner-hole',
          closed: true,
          nodes: [
            { id: 'i1', x: 350, y: 350, type: 'corner' },
            { id: 'i2', x: 470, y: 350, type: 'corner' },
            { id: 'i3', x: 470, y: 470, type: 'corner' },
            { id: 'i4', x: 350, y: 470, type: 'corner' },
          ],
        },
      ],
    };

    const stems = detectGlyphStems(hollowBox.contours, 16, 1000);
    // Left vertical stroke (200..350 -> pos=275, width=150) & right vertical stroke (470..620 -> pos=545, width=150)
    // Inner gap (350..470 -> pos=410, width=120) must NOT appear as a vertical stem!
    const vStems = stems.filter((s) => s.type === 'v');
    expect(vStems.some((s) => Math.abs(s.pos - 410) < 10)).toBe(false);
    expect(vStems.some((s) => Math.abs(s.pos - 275) < 10)).toBe(true);
    expect(vStems.some((s) => Math.abs(s.pos - 545) < 10)).toBe(true);
  });

  it('scales stem detection range for 2048 UPM and updates lsb after fitting', () => {
    // At 2048 UPM, maxStemU = 2048 * 0.25 = 512 (which would be ignored by old 240u fixed limit)
    const wideStem2048: GlyphData = {
      unicode: 73,
      char: 'I',
      name: 'I',
      advanceWidth: 2048,
      lsb: 100,
      contours: [
        {
          id: 'stem-2048',
          closed: true,
          nodes: [
            { id: 'n1', x: 310, y: 300, type: 'corner' },
            { id: 'n2', x: 670, y: 300, type: 'corner' }, // width = 360u (> 240u, <= 512u)
            { id: 'n3', x: 670, y: 1600, type: 'corner' },
            { id: 'n4', x: 310, y: 1600, type: 'corner' },
          ],
        },
      ],
    };

    const stems = detectGlyphStems(wideStem2048.contours, 16, 2048);
    expect(stems.some((s) => s.type === 'v' && Math.abs(s.width - 360) <= 2)).toBe(true);

    const fitted = applyGridFittingToGlyph(wideStem2048, 16, 2048, DEFAULT_CONFIG);
    const minX = Math.min(...fitted.contours[0].nodes.map((n) => n.x));
    expect(fitted.lsb).toBe(Math.round(minX));
  });

  it('prevents adjacent thin stems from colliding or overlapping during stem expansion', () => {
    // Two thin vertical stems at x=200..230 and x=260..290 (gap=30) at ppem=10 (px=100, minStem=100).
    const glyph: GlyphData = {
      unicode: 0x5ddd,
      char: '川',
      name: 'uni5DDD',
      advanceWidth: 1000,
      lsb: 200,
      contours: [
        {
          id: 'left-stem',
          closed: true,
          nodes: [
            { id: 'a1', x: 200, y: 100, type: 'corner' },
            { id: 'a2', x: 230, y: 100, type: 'corner' },
            { id: 'a3', x: 230, y: 800, type: 'corner' },
            { id: 'a4', x: 200, y: 800, type: 'corner' },
          ],
        },
        {
          id: 'right-stem',
          closed: true,
          nodes: [
            { id: 'b1', x: 260, y: 100, type: 'corner' },
            { id: 'b2', x: 290, y: 100, type: 'corner' },
            { id: 'b3', x: 290, y: 800, type: 'corner' },
            { id: 'b4', x: 260, y: 800, type: 'corner' },
          ],
        },
      ],
    };

    const fitted = applyGridFittingToGlyph(glyph, 10, 1000, {
      ...DEFAULT_CONFIG,
      snapVertical: false,
      snapHorizontal: false,
      snapMetrics: false,
      minStemWidthPx: 1.0,
      snapStrength: 1.0,
    });

    const leftMaxX = Math.max(...fitted.contours[0].nodes.map((n) => n.x));
    const rightMinX = Math.min(...fitted.contours[1].nodes.map((n) => n.x));
    expect(leftMaxX).toBeLessThan(rightMinX);
  });

  it('snaps advanceWidth to the ppem pixel grid when snapMetrics and snapVertical are active', () => {
    const glyph: GlyphData = {
      unicode: 0x3042,
      char: 'あ',
      name: 'uni3042',
      advanceWidth: 970,
      lsb: 100,
      contours: [
        {
          id: 'c1',
          closed: true,
          nodes: [
            { id: 'n1', x: 100, y: 100, type: 'corner' },
            { id: 'n2', x: 500, y: 100, type: 'corner' },
            { id: 'n3', x: 500, y: 700, type: 'corner' },
            { id: 'n4', x: 100, y: 700, type: 'corner' },
          ],
        },
      ],
    };

    const fitted = applyGridFittingToGlyph(glyph, 10, 1000, DEFAULT_CONFIG);
    // ppem=10, upm=1000 -> pixel step 100 -> 970 rounds to 1000
    expect(fitted.advanceWidth).toBe(1000);
  });

  it('respects snapTolerance so mid-grid nodes stay untouched while near-grid nodes snap', () => {
    // At ppem=10, upm=1000 -> pixelSizeInUnits=100, halfGrid=50.
    // With snapTolerance=0.4, maxSnapDist = 20.
    // Node n1 at x=112 (distance 12 <= 20) snaps to 100.
    // Node n2 at x=142 (distance 42 > 20) stays at 142.
    const glyph: GlyphData = {
      unicode: 0x3042,
      char: 'あ',
      name: 'uni3042',
      advanceWidth: 1000,
      lsb: 100,
      contours: [
        {
          id: 'tol-test',
          closed: false,
          nodes: [
            { id: 'n1', x: 112, y: 108, type: 'corner' },
            { id: 'n2', x: 142, y: 142, type: 'corner' },
          ],
        },
      ],
    };

    const fitted = applyGridFittingToGlyph(glyph, 10, 1000, {
      ...DEFAULT_CONFIG,
      snapTolerance: 0.4,
      snapMetrics: false,
      minStemWidthPx: 0,
    });

    expect(fitted.contours[0].nodes[0].x).toBe(100);
    expect(fitted.contours[0].nodes[0].y).toBe(100);
    expect(fitted.contours[0].nodes[1].x).toBe(142);
    expect(fitted.contours[0].nodes[1].y).toBe(142);
  });
});
