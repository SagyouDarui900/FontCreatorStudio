import { describe, it, expect } from 'vitest';
import {
  trimTerminalJitter,
  isAccidentalStrayTap,
  classifyBrushTap,
  isPalmSizedContact,
  PALM_CONTACT_SIZE_PX,
} from './brushTapDetection';
import {
  calibrateStylusPressure,
  computeMouseSpeedPressure,
  blendStrokePressure,
  getBrushEventTimeStamp,
  isRawNonStylusPressure,
} from './brushPressure';
import {
  calculateEffectiveSmoothing,
  effectiveSmoothingForPreset,
  getBrushContourPoints,
  getDecimatedPointsForLivePreview,
  MAX_LIVE_PREVIEW_POINTS,
} from './brushOutlinePreview';
import { StrokePoint } from '../../types';

describe('brushTapDetection', () => {
  it('trims terminal jitter points within 1.5px distance', () => {
    const pts: StrokePoint[] = [
      { x: 10, y: 10 },
      { x: 20, y: 20 },
      { x: 30, y: 30 },
      { x: 30.5, y: 30.5 }, // dx=0.5, dy=0.5 -> distSq=0.5 < 2.25
      { x: 30.7, y: 30.7 }, // dx=0.2, dy=0.2 -> distSq=0.08 < 2.25
    ];
    trimTerminalJitter(pts);
    expect(pts.length).toBe(3);
    expect(pts[pts.length - 1]).toEqual({ x: 30, y: 30 });
  });

  it('preserves valid terminal points with distance >= 1.5px', () => {
    const pts: StrokePoint[] = [
      { x: 10, y: 10 },
      { x: 20, y: 20 },
      { x: 30, y: 30 },
    ];
    trimTerminalJitter(pts);
    expect(pts.length).toBe(3);
  });

  it('detects accidental stray tap when a palm-sized touch is brief and minimal distance', () => {
    const pts: StrokePoint[] = [
      { x: 100, y: 100 },
      { x: 101, y: 101 },
    ];
    const isAccidental = isAccidentalStrayTap(pts, { x: 100, y: 100 }, 150, 'touch', 80);
    expect(isAccidental).toBe(true);
  });

  it('does not treat a fingertip touch tap as accidental (it stamps a dot)', () => {
    const pts: StrokePoint[] = [
      { x: 100, y: 100 },
      { x: 101, y: 101 },
    ];
    expect(isAccidentalStrayTap(pts, { x: 100, y: 100 }, 150, 'touch')).toBe(false);
    expect(isAccidentalStrayTap(pts, { x: 100, y: 100 }, 150, 'touch', 30)).toBe(false);
  });

  it('preserves deliberate stylus tap even if brief when pressure is firm (> 0.38)', () => {
    const pts: StrokePoint[] = [
      { x: 100, y: 100, pressure: 0.65 },
    ];
    const isAccidental = isAccidentalStrayTap(pts, { x: 100, y: 100 }, 120, 'pen');
    expect(isAccidental).toBe(false);
  });

  it('preserves intentional marks when distance or duration exceeds threshold', () => {
    const pts: StrokePoint[] = [
      { x: 100, y: 100 },
      { x: 120, y: 120 },
    ];
    const isAccidentalByDistance = isAccidentalStrayTap(pts, { x: 100, y: 100 }, 100, 'mouse');
    expect(isAccidentalByDistance).toBe(false);

    const isAccidentalByTime = isAccidentalStrayTap([{ x: 100, y: 100 }], { x: 100, y: 100 }, 350, 'touch');
    expect(isAccidentalByTime).toBe(false);
  });
});

describe('classifyBrushTap (finger tap dots)', () => {
  const tapPts: StrokePoint[] = [
    { x: 100, y: 100 },
    { x: 101, y: 101 },
  ];
  const start = { x: 100, y: 100 };

  it('classifies a brief, near-stationary fingertip tap as a dot', () => {
    // No contact size reported (e.g. Safari reports 1) -> fingertip dot.
    expect(classifyBrushTap(tapPts, start, 150, 'touch')).toBe('tapDot');
    expect(classifyBrushTap(tapPts, start, 150, 'touch', undefined)).toBe('tapDot');
    expect(classifyBrushTap(tapPts, start, 150, 'touch', 0)).toBe('tapDot');
    expect(classifyBrushTap(tapPts, start, 150, 'touch', 1)).toBe('tapDot');
    // A small contact ellipse is a fingertip.
    expect(classifyBrushTap(tapPts, start, 150, 'touch', 30)).toBe('tapDot');
    // Exactly at the palm threshold is still a fingertip.
    expect(classifyBrushTap(tapPts, start, 150, 'touch', PALM_CONTACT_SIZE_PX)).toBe('tapDot');
  });

  it('classifies a palm-sized touch tap as accidental', () => {
    expect(classifyBrushTap(tapPts, start, 150, 'touch', PALM_CONTACT_SIZE_PX + 1)).toBe(
      'accidental'
    );
    expect(classifyBrushTap(tapPts, start, 150, 'touch', 80)).toBe('accidental');
    expect(classifyBrushTap(tapPts, start, 150, 'touch', 200)).toBe('accidental');
  });

  it('classifies a moved or long touch stroke as a stroke, not a tap', () => {
    const moved: StrokePoint[] = [
      { x: 100, y: 100 },
      { x: 120, y: 120 },
    ];
    expect(classifyBrushTap(moved, start, 100, 'touch')).toBe('stroke');
    expect(classifyBrushTap(tapPts, start, 350, 'touch')).toBe('stroke');
  });

  it('keeps mouse and firm stylus taps as strokes', () => {
    expect(classifyBrushTap(tapPts, start, 150, 'mouse')).toBe('stroke');
    const firmPen: StrokePoint[] = [{ x: 100, y: 100, pressure: 0.65 }];
    expect(classifyBrushTap(firmPen, start, 120, 'pen')).toBe('stroke');
  });

  it('classifies a light stylus tap as accidental (unchanged)', () => {
    const lightPen: StrokePoint[] = [{ x: 100, y: 100, pressure: 0.2 }];
    expect(classifyBrushTap(lightPen, start, 120, 'pen')).toBe('accidental');
  });

  it('classifies an empty stroke as accidental', () => {
    expect(classifyBrushTap([], start, 100, 'touch')).toBe('accidental');
  });
});

describe('isPalmSizedContact', () => {
  it('treats only clearly large contacts as palm', () => {
    expect(isPalmSizedContact(undefined)).toBe(false);
    expect(isPalmSizedContact(0)).toBe(false);
    expect(isPalmSizedContact(1)).toBe(false);
    expect(isPalmSizedContact(30)).toBe(false);
    expect(isPalmSizedContact(PALM_CONTACT_SIZE_PX)).toBe(false);
    expect(isPalmSizedContact(PALM_CONTACT_SIZE_PX + 1)).toBe(true);
    expect(isPalmSizedContact(120)).toBe(true);
  });
});
describe('brushPressure', () => {
  it('calibrates stylus hardware pressure monotonically across dynamic range', () => {
    expect(calibrateStylusPressure(0)).toBe(0.04);
    expect(calibrateStylusPressure(-0.2)).toBe(0.04);
    expect(calibrateStylusPressure(Number.NaN)).toBe(0.04);
    expect(calibrateStylusPressure(0.03)).toBe(0.04);
    // Denominator 0.97 keeps strong pressure distinguishable up to 1.0.
    expect(calibrateStylusPressure(0.68)).toBeCloseTo(0.67, 2);
    expect(calibrateStylusPressure(0.95)).toBeCloseTo(0.948, 2);
    expect(calibrateStylusPressure(1.0)).toBe(1.0);
    const samples = [0, 0.01, 0.03, 0.08, 0.15, 0.3, 0.68, 0.95, 1.0].map(calibrateStylusPressure);
    for (let i = 1; i < samples.length; i++) {
      expect(samples[i]).toBeGreaterThanOrEqual(samples[i - 1]);
    }
  });

  it('computes dynamic mouse pressure based on motion velocity', () => {
    const { smoothSpeed, rawPressure } = computeMouseSpeedPressure(16, 2, 0.5);
    expect(smoothSpeed).toBeGreaterThan(0);
    expect(rawPressure).toBeGreaterThanOrEqual(0.35);
    expect(rawPressure).toBeLessThanOrEqual(0.80);
  });

  it('keeps speed unchanged on zero/negative dt and avoids coalesced 8ms clamping distortion', () => {
    const zeroDt = computeMouseSpeedPressure(0, 20, 0.5);
    expect(zeroDt.smoothSpeed).toBe(0.5);

    // 8 coalesced 2ms steps at 1 px/ms vs 1 step of 16ms at 1 px/ms should converge closely
    let coalescedSpeed = 0.5;
    for (let i = 0; i < 8; i++) {
      coalescedSpeed = computeMouseSpeedPressure(2, 2, coalescedSpeed).smoothSpeed;
    }
    const singleFrame = computeMouseSpeedPressure(16, 16, 0.5);
    expect(Math.abs(coalescedSpeed - singleFrame.smoothSpeed)).toBeLessThan(0.02);
  });

  it('resolves consistent monotonic timestamps from pointer events', () => {
    expect(getBrushEventTimeStamp(1234.5)).toBe(1234.5);
    expect(getBrushEventTimeStamp(0)).toBeGreaterThan(0);
    expect(getBrushEventTimeStamp(undefined)).toBeGreaterThan(0);
  });

  it('blends stroke pressure according to pointer type', () => {
    // Off sensitivity always yields 0.5
    expect(blendStrokePressure('pen', 'off', 0.9, 0.4)).toBe(0.5);

    // Pen has high responsiveness (88% new)
    const penBlended = blendStrokePressure('pen', 'high', 1.0, 0.0);
    expect(penBlended).toBeCloseTo(0.88, 2);

    // Mouse has high dampening (25% new)
    const mouseBlended = blendStrokePressure('mouse', 'high', 1.0, 0.0);
    expect(mouseBlended).toBeCloseTo(0.25, 2);
  });
});

describe('brushOutlinePreview', () => {
  it('calculates effective smoothing based on preset and sliders', () => {
    expect(calculateEffectiveSmoothing(false, 'standard', 30)).toBe(30);
    expect(calculateEffectiveSmoothing(true, 'strong', 50)).toBe(82);
    expect(calculateEffectiveSmoothing(true, 'standard', 50)).toBe(62);
    expect(calculateEffectiveSmoothing(true, 'mild', 30)).toBe(40);
    expect(calculateEffectiveSmoothing(true, 'mild', 75)).toBe(75);
  });

  it('M12: effectiveSmoothingForPreset matches the canvas drawing path for a preset', () => {
    // Default brush preset: smoothingIntensity 55, standard, auto ON.
    // The raw value is 55; the canvas draws with 62.
    expect(
      effectiveSmoothingForPreset({
        autoSmoothBrush: true,
        smoothStrength: 'standard',
        smoothingIntensity: 55,
      })
    ).toBe(62);
    expect(
      effectiveSmoothingForPreset({
        autoSmoothBrush: false,
        smoothStrength: 'standard',
        smoothingIntensity: 55,
      })
    ).toBe(55);
    expect(
      effectiveSmoothingForPreset({
        autoSmoothBrush: true,
        smoothStrength: 'strong',
        smoothingIntensity: 50,
      })
    ).toBe(82);
  });

  it('decimates points for rapid live preview', () => {
    const small: StrokePoint[] = [{ x: 1, y: 1 }, { x: 2, y: 2 }];
    expect(getDecimatedPointsForLivePreview(small)).toBe(small);

    const large: StrokePoint[] = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 3 },
      { x: 4, y: 4 },
      { x: 5, y: 5 },
    ];
    const decimated = getDecimatedPointsForLivePreview(large);
    expect(decimated.length).toBe(4); // index 0, 2, 4, 5
    expect(decimated[decimated.length - 1]).toEqual({ x: 5, y: 5 });
  });

  it('caps long strokes at about MAX_LIVE_PREVIEW_POINTS and keeps the last point', () => {
    const long: StrokePoint[] = Array.from({ length: 1000 }, (_, i) => ({ x: i, y: i }));
    const decimated = getDecimatedPointsForLivePreview(long);
    expect(decimated.length).toBeLessThanOrEqual(MAX_LIVE_PREVIEW_POINTS + 1);
    expect(decimated[0]).toEqual({ x: 0, y: 0 });
    expect(decimated[decimated.length - 1]).toEqual({ x: 999, y: 999 });
  });

  it('keeps the previous sampling for strokes up to 320 points', () => {
    const pts: StrokePoint[] = Array.from({ length: 320 }, (_, i) => ({ x: i, y: i }));
    const decimated = getDecimatedPointsForLivePreview(pts);
    expect(decimated.length).toBe(161); // every other point plus the last
    expect(decimated[0]).toEqual({ x: 0, y: 0 });
    expect(decimated[decimated.length - 1]).toEqual({ x: 319, y: 319 });
  });

  it('getBrushContourPoints preserves sharp corners and pressure inflections above MAX_LIVE_PREVIEW_POINTS', () => {
    // 325-point L-corner with a sharp 90-degree bend at index 163 and a pressure peak at index 80
    const pts: StrokePoint[] = [];
    for (let i = 0; i <= 162; i++) {
      pts.push({ x: 100 + i * 2, y: 200, pressure: i === 80 ? 0.95 : 0.4 });
    }
    const cornerPt: StrokePoint = { x: 424, y: 200, pressure: 0.4 };
    pts.push(cornerPt);
    for (let i = 1; i <= 162; i++) {
      pts.push({ x: 424, y: 200 + i * 2, pressure: 0.4 });
    }
    const sampled = getBrushContourPoints(pts);
    expect(sampled.length).toBe(MAX_LIVE_PREVIEW_POINTS);
    expect(sampled[0]).toEqual(pts[0]);
    expect(sampled[sampled.length - 1]).toEqual(pts[pts.length - 1]);
    // Both the sharp 90-degree bend and the sharp pressure spike are retained
    expect(sampled.some((p) => p.x === 424 && p.y === 200)).toBe(true);
    expect(sampled.some((p) => p.pressure === 0.95)).toBe(true);
  });

  it('isRawNonStylusPressure rejects constant default/saturated 0.5 and 1.0 on mouse', () => {
    expect(isRawNonStylusPressure('mouse', 0.5)).toBe(false);
    expect(isRawNonStylusPressure('mouse', 1.0)).toBe(false);
    expect(isRawNonStylusPressure('mouse', 0)).toBe(false);
    expect(isRawNonStylusPressure('touch', 0.7)).toBe(false);
    expect(isRawNonStylusPressure('mouse', 0.72)).toBe(true);
  });
});
