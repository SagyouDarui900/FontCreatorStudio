import { describe, it, expect } from 'vitest';
import {
  transformContoursForPlacement,
  flipSingleContourH,
  flipSingleContourV,
  flipMultipleContoursH,
  flipMultipleContoursV,
  rotateSingleContour,
  slantSingleContour,
  adjustContoursWeight,
  normalizeGlyph,
  resolveValidUpm,
  scaleContoursBetweenUpm,
} from './transform';
import { interpolateContours } from './stroke_modules/straightAndExpand';
import {
  getContoursBoundingBox,
  contoursHaveFiniteCoordinates,
  getContourSignedArea,
} from './bounds';
import { PathContour } from '../../types';

function rectContour(minX: number, minY: number, maxX: number, maxY: number): PathContour {
  return {
    id: 'test-rect',
    closed: true,
    nodes: [
      { id: 'n1', x: minX, y: minY, handleIn: null, handleOut: null, type: 'corner' },
      { id: 'n2', x: maxX, y: minY, handleIn: null, handleOut: null, type: 'corner' },
      { id: 'n3', x: maxX, y: maxY, handleIn: null, handleOut: null, type: 'corner' },
      { id: 'n4', x: minX, y: maxY, handleIn: null, handleOut: null, type: 'corner' },
    ],
  };
}

describe('transformContoursForPlacement', () => {
  const square = [rectContour(100, 100, 900, 900)];

  it('auto with category other defaults to hen (left side), not full size', () => {
    const placed = transformContoursForPlacement(square, 'auto', 'other');
    const bbox = getContoursBoundingBox(placed);
    expect(bbox.minX).toBe(80);
    expect(bbox.width).toBe(380);
    expect(bbox.maxY).toBeLessThanOrEqual(800);
  });

  it('auto with stroke, geometric, kana, basic, all, or no category defaults to hen', () => {
    for (const category of ['stroke', 'geometric', 'kana', 'basic', 'all', undefined]) {
      const placed = transformContoursForPlacement(square, 'auto', category);
      const bbox = getContoursBoundingBox(placed);
      expect(bbox.minX).toBe(80);
      expect(bbox.width).toBe(380);
    }
  });

  it('auto with a placement category uses that placement', () => {
    const placed = transformContoursForPlacement(square, 'auto', 'tsukuri');
    const bbox = getContoursBoundingBox(placed);
    expect(bbox.minX).toBe(450);
    expect(bbox.width).toBe(490);
  });

  it('original returns contours unchanged', () => {
    const placed = transformContoursForPlacement(square, 'original');
    expect(getContoursBoundingBox(placed)).toEqual(getContoursBoundingBox(square));
  });

  it('full is treated as original and returns contours unchanged', () => {
    const placed = transformContoursForPlacement(square, 'full' as never);
    expect(getContoursBoundingBox(placed)).toEqual(getContoursBoundingBox(square));
  });

  it('ashi, nyo, kamae, and tare never extend below the default baseline of 800', () => {
    for (const placement of ['ashi', 'nyo', 'kamae', 'tare'] as const) {
      const placed = transformContoursForPlacement(square, placement);
      const bbox = getContoursBoundingBox(placed);
      expect(bbox.maxY).toBeLessThanOrEqual(800);
    }
  });

  it('ashi respects a custom baseline', () => {
    const placed = transformContoursForPlacement(square, 'ashi', undefined, { baselineY: 700 });
    const bbox = getContoursBoundingBox(placed);
    expect(bbox.maxY).toBeLessThanOrEqual(700);
    expect(bbox.maxY).toBe(700);
  });

  it('ashi may extend further when the baseline is higher', () => {
    const placed = transformContoursForPlacement(square, 'ashi', undefined, { baselineY: 900 });
    const bbox = getContoursBoundingBox(placed);
    expect(bbox.maxY).toBeLessThanOrEqual(900);
    expect(bbox.maxY).toBe(860);
  });

  it('scales the target box for 2048 UPM instead of placing at 1000 coordinates', () => {
    // A 1600x1600 square in 2048 space (200..1800) with the 2048 baseline.
    const square2048 = [rectContour(200, 200, 1800, 1800)];
    const placed = transformContoursForPlacement(square2048, 'hen', undefined, {
      baselineY: 1638,
      unitsPerEm: 2048,
    });
    const bbox = getContoursBoundingBox(placed);
    // hen box scaled by 2048/1000: x 80 -> 163.84, width 380 -> 778.24.
    expect(bbox.minX).toBeCloseTo(163.84, 2);
    expect(bbox.width).toBeCloseTo(778.24, 2);
    expect(bbox.maxY).toBeLessThanOrEqual(1638);
  });

  it('ashi at 2048 UPM ends exactly at the scaled baseline', () => {
    const square2048 = [rectContour(200, 200, 1800, 1800)];
    const placed = transformContoursForPlacement(square2048, 'ashi', undefined, {
      baselineY: 1638,
      unitsPerEm: 2048,
    });
    const bbox = getContoursBoundingBox(placed);
    expect(bbox.maxY).toBeCloseTo(1638, 2);
  });

  it('invalid unitsPerEm falls back to the 1000 UPM boxes', () => {
    for (const unitsPerEm of [0, -1000, NaN, undefined]) {
      const placed = transformContoursForPlacement(square, 'hen', undefined, { unitsPerEm });
      const bbox = getContoursBoundingBox(placed);
      expect(bbox.minX).toBe(80);
      expect(bbox.width).toBe(380);
    }
  });
});

describe('getContoursBoundingBox', () => {
  it('ignores non-finite coordinates instead of returning NaN', () => {
    const contours: PathContour[] = [
      {
        id: 'mixed',
        closed: true,
        nodes: [
          { id: 'a', x: 100, y: 100, handleIn: null, handleOut: null, type: 'corner' },
          { id: 'b', x: NaN, y: 200, handleIn: null, handleOut: null, type: 'corner' },
          { id: 'c', x: 300, y: 400, handleIn: null, handleOut: null, type: 'corner' },
        ],
      },
    ];
    const bbox = getContoursBoundingBox(contours);
    expect(bbox.minX).toBe(100);
    expect(bbox.maxX).toBe(300);
    expect(bbox.maxY).toBe(400);
    expect(Number.isFinite(bbox.width)).toBe(true);
  });
});

describe('contoursHaveFiniteCoordinates', () => {
  it('returns true for finite contours and false when a node or handle is not finite', () => {
    const valid = [rectContour(0, 0, 100, 100)];
    expect(contoursHaveFiniteCoordinates(valid)).toBe(true);

    const badNode: PathContour[] = [
      {
        id: 'bad',
        closed: true,
        nodes: [{ id: 'a', x: Infinity, y: 0, handleIn: null, handleOut: null, type: 'corner' }],
      },
    ];
    expect(contoursHaveFiniteCoordinates(badNode)).toBe(false);

    const badHandle: PathContour[] = [
      {
        id: 'bad',
        closed: true,
        nodes: [
          { id: 'a', x: 0, y: 0, handleIn: { x: NaN, y: 0 }, handleOut: null, type: 'corner' },
        ],
      },
    ];
    expect(contoursHaveFiniteCoordinates(badHandle)).toBe(false);
    expect(contoursHaveFiniteCoordinates([])).toBe(false);
  });
});

describe('flipSingleContourH / flipSingleContourV winding preservation', () => {
  it('preserves signed area sign on horizontal and vertical single-contour flips', () => {
    const contour = rectContour(100, 200, 400, 600);
    const originalArea = getContourSignedArea(contour);
    expect(originalArea).not.toBe(0);

    const flippedH = flipSingleContourH(contour);
    expect(Math.sign(getContourSignedArea(flippedH))).toBe(Math.sign(originalArea));
    expect(getContoursBoundingBox([flippedH])).toEqual(getContoursBoundingBox([contour]));

    const flippedV = flipSingleContourV(contour);
    expect(Math.sign(getContourSignedArea(flippedV))).toBe(Math.sign(originalArea));
    expect(getContoursBoundingBox([flippedV])).toEqual(getContoursBoundingBox([contour]));
  });

  it('preserves signed area sign on multi-contour horizontal and vertical flips', () => {
    const contours = [rectContour(100, 100, 300, 300), rectContour(400, 100, 700, 500)];
    const origSigns = contours.map((c) => Math.sign(getContourSignedArea(c)));

    const flippedH = flipMultipleContoursH(contours);
    expect(flippedH.map((c) => Math.sign(getContourSignedArea(c)))).toEqual(origSigns);

    const flippedV = flipMultipleContoursV(contours);
    expect(flippedV.map((c) => Math.sign(getContourSignedArea(c)))).toEqual(origSigns);
  });

  it('keeps 2-decimal precision on rotateSingleContour and slantSingleContour', () => {
    const contour = rectContour(200, 200, 500, 600);
    const rotated = rotateSingleContour(contour, 7);
    const slanted = slantSingleContour(contour, 0.15);

    const hasFractional = (c: PathContour) =>
      c.nodes.some((n) => !Number.isInteger(n.x) || !Number.isInteger(n.y));
    expect(hasFractional(rotated)).toBe(true);
    expect(hasFractional(slanted)).toBe(true);
  });
});

describe('adjustContoursWeight Bezier handle scaling & inversion guard', () => {
  it('scales relative Bezier handles proportionally to segment chord growth when bolding', () => {
    const circleLike: PathContour = {
      id: 'circle',
      closed: true,
      nodes: [
        { id: 'n0', x: 500, y: 300, handleIn: { x: 390, y: 300 }, handleOut: { x: 610, y: 300 }, type: 'smooth' },
        { id: 'n1', x: 700, y: 500, handleIn: { x: 700, y: 390 }, handleOut: { x: 700, y: 610 }, type: 'smooth' },
        { id: 'n2', x: 500, y: 700, handleIn: { x: 610, y: 700 }, handleOut: { x: 390, y: 700 }, type: 'smooth' },
        { id: 'n3', x: 300, y: 500, handleIn: { x: 300, y: 610 }, handleOut: { x: 300, y: 390 }, type: 'smooth' },
      ],
    };

    const bolded = adjustContoursWeight([circleLike], 60);
    const topNode = bolded[0].nodes[0];
    // Original relative handleOut.x - node.x was 110; because radius grew from 200 to 260 (1.3x),
    // the handle length should expand above 110 rather than staying fixed at 110.
    expect(topNode.handleOut!.x - topNode.x).toBeGreaterThan(125);
    expect(topNode.x - topNode.handleIn!.x).toBeGreaterThan(125);

    const slimmed = adjustContoursWeight([circleLike], -50);
    const slimTop = slimmed[0].nodes[0];
    expect(slimTop.handleOut!.x - slimTop.x).toBeLessThan(95);
  });

  it('prevents winding inversion and shape collapse on extreme negative thinning', () => {
    const smallRect = rectContour(400, 400, 600, 600); // 200x200
    const origSign = Math.sign(getContourSignedArea(smallRect));
    const thinned = adjustContoursWeight([smallRect], -180);

    const newArea = getContourSignedArea(thinned[0]);
    expect(Math.sign(newArea)).toBe(origSign);
    const bbox = getContoursBoundingBox(thinned);
    expect(bbox.width).toBeGreaterThanOrEqual(2);
    expect(bbox.height).toBeGreaterThanOrEqual(2);
  });
});

describe('interpolateContours clone isolation', () => {
  it('returns fresh cloned contours at t=0, t=1, and mismatched contour counts without aliasing inputs', () => {
    const masterA = [rectContour(100, 100, 400, 400)];
    const masterB = [rectContour(200, 200, 700, 700)];
    const masterBExtra = [rectContour(200, 200, 700, 700), rectContour(300, 300, 500, 500)];

    const atZero = interpolateContours(masterA, masterB, 0);
    expect(atZero).not.toBe(masterA);
    expect(atZero[0]).not.toBe(masterA[0]);
    expect(atZero[0].nodes[0]).not.toBe(masterA[0].nodes[0]);
    atZero[0].nodes[0].x = 9999;
    expect(masterA[0].nodes[0].x).toBe(100);

    const atOne = interpolateContours(masterA, masterB, 1);
    expect(atOne[0]).not.toBe(masterB[0]);
    atOne[0].nodes[0].x = 8888;
    expect(masterB[0].nodes[0].x).toBe(200);

    const mismatched = interpolateContours(masterA, masterBExtra, 0.2);
    expect(mismatched[0]).not.toBe(masterA[0]);
    mismatched[0].nodes[0].x = 7777;
    expect(masterA[0].nodes[0].x).toBe(100);
  });
});

describe('normalizeGlyph expanded batch geometric transforms', () => {
  it('applies anisotropic relative scaling (scalePercentage), offsets, and baseline alignment', () => {
    const box = [rectContour(300, 300, 700, 700)]; // 400x400 centered at (500, 500)
    const scaled = normalizeGlyph(box, {
      mode: 'scalePercentage',
      scaleFactorX: 1.25,
      scaleFactorY: 0.75,
      offsetX: 25,
      offsetY: -10,
      alignHorizontal: 'center',
      alignVertical: 'baseline',
      targetCenterX: 500,
      targetBaselineY: 800,
      normalizeWinding: false,
    });

    const bbox = getContoursBoundingBox(scaled.contours);
    expect(bbox.width).toBe(500);
    expect(bbox.height).toBe(300);
    // Centered at 500 + offsetX 25 => centerX = 525
    expect(bbox.centerX).toBe(525);
    // Baseline 800 + offsetY (-10) => maxY = 790
    expect(bbox.maxY).toBe(790);
  });

  it('rotates and slants contours while transforming smooth Bezier handles consistently', () => {
    const curved: PathContour = {
      id: 'curved-c',
      closed: true,
      nodes: [
        { id: 'n0', x: 500, y: 300, handleIn: { x: 400, y: 300 }, handleOut: { x: 600, y: 300 }, type: 'smooth' },
        { id: 'n1', x: 700, y: 500, handleIn: { x: 700, y: 400 }, handleOut: { x: 700, y: 600 }, type: 'smooth' },
        { id: 'n2', x: 500, y: 700, handleIn: { x: 600, y: 700 }, handleOut: { x: 400, y: 700 }, type: 'smooth' },
        { id: 'n3', x: 300, y: 500, handleIn: { x: 300, y: 600 }, handleOut: { x: 300, y: 400 }, type: 'smooth' },
      ],
    };

    const rotated = normalizeGlyph([curved], {
      mode: 'scalePercentage',
      scaleFactorX: 1,
      scaleFactorY: 1,
      rotateDeg: 90,
      alignHorizontal: 'center',
      alignVertical: 'center',
      targetCenterX: 500,
      targetCenterY: 500,
      normalizeWinding: false,
    });
    const rotTop = rotated.contours[0].nodes[0];
    // Original top node (500, 300) rotated +90 deg around (500, 500) moves to (700, 500),
    // and its horizontal handles become vertical (parallel to y-axis)
    expect(rotTop.x).toBe(700);
    expect(rotTop.y).toBe(500);
    expect(rotTop.handleOut!.x).toBe(700);
    expect(rotTop.handleOut!.y).toBeGreaterThan(550);

    const rect = [rectContour(400, 300, 600, 700)];
    const slanted = normalizeGlyph(rect, {
      mode: 'scalePercentage',
      scaleFactorX: 1,
      scaleFactorY: 1,
      slantDeg: 15,
      alignHorizontal: 'keep',
      alignVertical: 'keep',
      normalizeWinding: false,
    });
    const slantedNodes = slanted.contours[0].nodes;
    // With +15 deg positive shear (x + y * tan(15)), top edge (y=300 < cy=500) shifts negative relative to bottom (y=700)
    expect(slantedNodes[0].x).toBeLessThan(slantedNodes[3].x);
    expect(slantedNodes[3].x - slantedNodes[0].x).toBeGreaterThan(80);
  });
});


describe('normalizeGlyph absolute rotation / slant / percentage scaling (finding 11)', () => {
  it('does not accumulate percentage scaling when the applied factor is recorded', () => {
    const box = [rectContour(300, 300, 700, 700)]; // 400x400 centered at (500, 500)
    const once = normalizeGlyph(box, {
      mode: 'scalePercentage',
      scaleFactorX: 1.25,
      scaleFactorY: 0.75,
      offsetX: 25,
      offsetY: -10,
      alignHorizontal: 'center',
      alignVertical: 'baseline',
      targetCenterX: 500,
      targetBaselineY: 800,
      normalizeWinding: false,
    });
    const onceBbox = getContoursBoundingBox(once.contours);
    expect(onceBbox.width).toBe(500);
    expect(onceBbox.height).toBe(300);

    // Same settings again, with the already-applied factors recorded:
    // scaling must not accumulate (no 1.25x twice = 625 wide).
    const twice = normalizeGlyph(once.contours, {
      mode: 'scalePercentage',
      scaleFactorX: 1.25,
      scaleFactorY: 0.75,
      appliedScaleFactorX: 1.25,
      appliedScaleFactorY: 0.75,
      offsetX: 25,
      offsetY: -10,
      alignHorizontal: 'center',
      alignVertical: 'baseline',
      targetCenterX: 500,
      targetBaselineY: 800,
      normalizeWinding: false,
    });
    const twiceBbox = getContoursBoundingBox(twice.contours);
    expect(twiceBbox.width).toBe(500);
    expect(twiceBbox.height).toBe(300);
    expect(twiceBbox.centerX).toBe(525);
    expect(twiceBbox.maxY).toBe(790);
  });

  it('does not accumulate rotation or slant when the applied angles are recorded', () => {
    const curved: PathContour = {
      id: 'curved-c',
      closed: true,
      nodes: [
        { id: 'n0', x: 500, y: 300, handleIn: { x: 400, y: 300 }, handleOut: { x: 600, y: 300 }, type: 'smooth' },
        { id: 'n1', x: 700, y: 500, handleIn: { x: 700, y: 400 }, handleOut: { x: 700, y: 600 }, type: 'smooth' },
        { id: 'n2', x: 500, y: 700, handleIn: { x: 600, y: 700 }, handleOut: { x: 400, y: 700 }, type: 'smooth' },
        { id: 'n3', x: 300, y: 500, handleIn: { x: 300, y: 600 }, handleOut: { x: 300, y: 400 }, type: 'smooth' },
      ],
    };
    const rotatedOnce = normalizeGlyph([curved], {
      mode: 'scalePercentage',
      scaleFactorX: 1,
      scaleFactorY: 1,
      rotateDeg: 90,
      alignHorizontal: 'center',
      alignVertical: 'center',
      targetCenterX: 500,
      targetCenterY: 500,
      normalizeWinding: false,
    });
    const rotatedTwice = normalizeGlyph(rotatedOnce.contours, {
      mode: 'scalePercentage',
      scaleFactorX: 1,
      scaleFactorY: 1,
      rotateDeg: 90,
      appliedRotateDeg: 90,
      alignHorizontal: 'center',
      alignVertical: 'center',
      targetCenterX: 500,
      targetCenterY: 500,
      normalizeWinding: false,
    });
    expect(rotatedTwice.contours[0].nodes[0]).toEqual(rotatedOnce.contours[0].nodes[0]);

    const rect = [rectContour(400, 300, 600, 700)];
    const slantedOnce = normalizeGlyph(rect, {
      mode: 'scalePercentage',
      scaleFactorX: 1,
      scaleFactorY: 1,
      slantDeg: 15,
      alignHorizontal: 'keep',
      alignVertical: 'keep',
      normalizeWinding: false,
    });
    const slantedTwice = normalizeGlyph(slantedOnce.contours, {
      mode: 'scalePercentage',
      scaleFactorX: 1,
      scaleFactorY: 1,
      slantDeg: 15,
      appliedSlantDeg: 15,
      alignHorizontal: 'keep',
      alignVertical: 'keep',
      normalizeWinding: false,
    });
    expect(slantedTwice.contours[0].nodes).toEqual(slantedOnce.contours[0].nodes);
  });

  it('clamps a negative lsb to 0', () => {
    const overflowing = [rectContour(-100, 100, 100, 300)];
    const res = normalizeGlyph(overflowing, {
      mode: 'centerOnly',
      alignHorizontal: 'keep',
      alignVertical: 'keep',
      normalizeWinding: false,
    });
    expect(res.lsb).toBe(0);
  });

  it('preserves punctuation vertical position when alignVertical is baseline and protected', () => {
    // Centered dot '・' (U+30FB) sitting around y=460..540
    const dot = [rectContour(460, 460, 540, 540)];
    const res = normalizeGlyph(dot, {
      mode: 'fitBox',
      targetWidth: 820,
      targetHeight: 820,
      alignHorizontal: 'center',
      alignVertical: 'baseline',
      targetCenterX: 500,
      targetCenterY: 500,
      targetBaselineY: 880,
      protectSmallKanaOrNarrow: true,
      unicode: 0x30fb,
      normalizeWinding: false,
    });
    const bbox = getContoursBoundingBox(res.contours);
    expect(bbox.centerY).toBe(500);
    expect(bbox.height).toBe(80);
  });

  it('allows tall narrow non-protected glyphs to scale slightly up to 1.05 under proportionalProtect', () => {
    // Tall narrow glyph: 200x700 (width < 820*0.45 and w/h < 0.62, height >= 820*0.5)
    const tallNarrow = [rectContour(400, 150, 600, 850)];
    const res = normalizeGlyph(tallNarrow, {
      mode: 'fitBox',
      targetWidth: 820,
      targetHeight: 820,
      alignHorizontal: 'center',
      alignVertical: 'center',
      targetCenterX: 500,
      targetCenterY: 500,
      protectSmallKanaOrNarrow: true,
      proportionalProtect: true,
      unicode: 0x5ddd, // 川 (not in explicit Unicode protection set)
      normalizeWinding: false,
    });
    const bbox = getContoursBoundingBox(res.contours);
    expect(bbox.height).toBeGreaterThan(700);
    expect(bbox.height).toBeLessThanOrEqual(Math.ceil(700 * 1.05));
  });
});

describe('resolveValidUpm & scaleContoursBetweenUpm', () => {
  it('resolves valid UPM and falls back to 1000 for invalid inputs', () => {
    expect(resolveValidUpm(2048)).toBe(2048);
    expect(resolveValidUpm(1000)).toBe(1000);
    expect(resolveValidUpm(0)).toBe(1000);
    expect(resolveValidUpm(-500)).toBe(1000);
    expect(resolveValidUpm(NaN)).toBe(1000);
    expect(resolveValidUpm(undefined)).toBe(1000);
  });

  it('scales nodes and bezier handles proportionally between UPM spaces without mutating input', () => {
    const curved: PathContour[] = [
      {
        id: 'c1',
        closed: true,
        nodes: [
          {
            id: 'n1',
            x: 250,
            y: 250,
            handleIn: { x: 200, y: 250 },
            handleOut: { x: 300, y: 250 },
            type: 'smooth',
          },
          {
            id: 'n2',
            x: 750,
            y: 750,
            handleIn: null,
            handleOut: null,
            type: 'corner',
          },
        ],
      },
    ];

    const scaledUp = scaleContoursBetweenUpm(curved, 1000, 2048);
    expect(scaledUp).not.toBe(curved);
    expect(scaledUp[0].nodes[0].x).toBe(512);
    expect(scaledUp[0].nodes[0].y).toBe(512);
    expect(scaledUp[0].nodes[0].handleIn).toEqual({ x: 409.6, y: 512 });
    expect(scaledUp[0].nodes[0].handleOut).toEqual({ x: 614.4, y: 512 });
    expect(scaledUp[0].nodes[1].x).toBe(1536);
    expect(curved[0].nodes[0].x).toBe(250);

    const roundTrip = scaleContoursBetweenUpm(scaledUp, 2048, 1000);
    expect(roundTrip[0].nodes[0].x).toBe(250);
    expect(roundTrip[0].nodes[0].handleOut).toEqual({ x: 300, y: 250 });
  });

  it('clones contours when fromUpm === toUpm', () => {
    const square = [rectContour(100, 100, 400, 400)];
    const same = scaleContoursBetweenUpm(square, 1000, 1000);
    expect(same).not.toBe(square);
    expect(same[0]).not.toBe(square[0]);
    expect(same[0].nodes[0].x).toBe(100);
  });
});

