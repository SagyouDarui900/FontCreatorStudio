import { describe, expect, it } from 'vitest';
import { PathContour } from '../../../types';
import {
  analyzeGlyphStrokeWidths,
  equalizeContoursStrokeWidth,
} from './strokeAnalysis';

function rectContour(
  id: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  ccw = false
): PathContour {
  const pts = ccw
    ? [
        [x1, y1],
        [x1, y2],
        [x2, y2],
        [x2, y1],
      ]
    : [
        [x1, y1],
        [x2, y1],
        [x2, y2],
        [x1, y2],
      ];
  return {
    id,
    closed: true,
    nodes: pts.map(([x, y], i) => ({
      id: `${id}-${i}`,
      x,
      y,
      type: 'corner',
      handleIn: null,
      handleOut: null,
    })),
  };
}

describe('strokeAnalysis UPM scaling and topology fixes', () => {
  it('scales thresholds by UPM so normal 2048 UPM strokes are not flagged excessively thick', () => {
    // Bar of thickness 120u in 2048 UPM (~59u at 1000 UPM)
    const bar2048 = [rectContour('bar', 200, 900, 1800, 1020)];
    const analysis = analyzeGlyphStrokeWidths(bar2048, 2048);
    expect(analysis.medianWidth).toBe(120);
    expect(analysis.isExcessivelyThick).toBe(false);
    expect(analysis.isExcessivelyThin).toBe(false);
  });

  it('ignores gaps between separate sibling outer contours when measuring stroke width', () => {
    // Two horizontal bars of thickness 60 separated by a tiny 14u gap
    const twoBars = [
      rectContour('top', 200, 300, 800, 360),
      rectContour('bot', 200, 374, 800, 434),
    ];
    const analysis = analyzeGlyphStrokeWidths(twoBars, 1000);
    expect(analysis.minWidth).toBeGreaterThanOrEqual(55);
    expect(analysis.isExcessivelyThin).toBe(false);
  });

  it('leaves open contours untouched during equalization', () => {
    const openStroke: PathContour = {
      id: 'open-1',
      closed: false,
      nodes: [
        { id: 'n0', x: 100, y: 100, type: 'corner', handleIn: null, handleOut: null },
        { id: 'n1', x: 300, y: 100, type: 'corner', handleIn: null, handleOut: null },
        { id: 'n2', x: 300, y: 112, type: 'corner', handleIn: null, handleOut: null },
        { id: 'n3', x: 100, y: 112, type: 'corner', handleIn: null, handleOut: null },
      ],
    };
    const res = equalizeContoursStrokeWidth([openStroke], { upm: 1000, mode: 'boost_thin' });
    expect(res.contours[0]).toEqual(openStroke);
    expect(res.adjusted).toBe(false);
  });

  it('expands thin outer contour outward regardless of CW vs CCW winding', () => {
    // Thin horizontal bar (10u tall) with midpoints so corners don't dampen shift
    const makeBar = (ccw: boolean): PathContour => {
      const top = [
        [200, 500],
        [500, 500],
        [800, 500],
      ];
      const bot = [
        [800, 510],
        [500, 510],
        [200, 510],
      ];
      const pts = ccw ? [...top, ...bot].reverse() : [...top, ...bot];
      return {
        id: ccw ? 'ccw' : 'cw',
        closed: true,
        nodes: pts.map(([x, y], i) => ({
          id: `n-${i}`,
          x,
          y,
          type: 'corner',
          handleIn: null,
          handleOut: null,
        })),
      };
    };

    const cwRes = equalizeContoursStrokeWidth([makeBar(false)], {
      upm: 1000,
      mode: 'boost_thin',
      targetWidth: 60,
      strength: 1.0,
    });
    const ccwRes = equalizeContoursStrokeWidth([makeBar(true)], {
      upm: 1000,
      mode: 'boost_thin',
      targetWidth: 60,
      strength: 1.0,
    });

    const spanY = (c: PathContour) => {
      const ys = c.nodes.map((n) => n.y);
      return Math.max(...ys) - Math.min(...ys);
    };

    expect(spanY(cwRes.contours[0])).toBeGreaterThan(10);
    expect(spanY(ccwRes.contours[0])).toBeGreaterThan(10);
    expect(spanY(cwRes.contours[0])).toBe(spanY(ccwRes.contours[0]));
  });
});
