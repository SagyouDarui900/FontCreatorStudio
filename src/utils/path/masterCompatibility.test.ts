import { describe, it, expect } from 'vitest';
import { PathContour } from '../../types';
import { analyzeMasterCompatibility, alignContoursToReference } from './masterCompatibility';

function makeRectContour(
  pts: Array<[number, number]>,
  opts: { closed?: boolean; withHandles?: boolean } = {}
): PathContour {
  const closed = opts.closed ?? true;
  return {
    id: 'rect',
    closed,
    nodes: pts.map(([x, y], idx) => ({
      id: `n-${idx}`,
      x,
      y,
      handleIn: opts.withHandles ? { x: x - 10, y: y - 5 } : null,
      handleOut: opts.withHandles ? { x: x + 10, y: y + 5 } : null,
      type: 'corner',
    })),
  };
}

describe('masterCompatibility', () => {
  it('detects full compatibility when contour count, closed flag, winding, and start point match', () => {
    const a = [makeRectContour([[100, 100], [500, 100], [500, 500], [100, 500]])];
    const b = [makeRectContour([[80, 80], [520, 80], [520, 520], [80, 520]])];
    const report = analyzeMasterCompatibility(a, b);
    expect(report.status).toBe('compatible');
    expect(report.compatible).toBe(true);
    expect(report.alignable).toBe(false);
    expect(report.contourDetails[0].windingMatch).toBe(true);
    expect(report.contourDetails[0].startShiftSuggested).toBe(0);
  });

  it('detects reversed winding and shifted start point, and aligns target contour to match reference', () => {
    const a = [
      makeRectContour(
        [
          [100, 100],
          [500, 100],
          [500, 500],
          [100, 500],
        ],
        { withHandles: true }
      ),
    ];
    // Reversed winding + rotated start index
    const b = [
      makeRectContour(
        [
          [520, 520],
          [520, 80],
          [80, 80],
          [80, 520],
        ],
        { withHandles: true }
      ),
    ];

    const report = analyzeMasterCompatibility(a, b);
    expect(report.status).toBe('alignable');
    expect(report.alignable).toBe(true);
    expect(report.contourDetails[0].windingMatch).toBe(false);

    const { contours: aligned, changedCount } = alignContoursToReference(a, b);
    expect(changedCount).toBe(1);
    const recheck = analyzeMasterCompatibility(a, aligned);
    expect(recheck.status).toBe('compatible');
    expect(recheck.contourDetails[0].windingMatch).toBe(true);
    expect(recheck.contourDetails[0].startShiftSuggested).toBe(0);
    // Closest first node of aligned B should be [80, 80], and handles swapped cleanly
    expect(aligned[0].nodes[0].x).toBe(80);
    expect(aligned[0].nodes[0].y).toBe(80);
    expect(aligned[0].nodes[0].handleOut).toEqual({ x: 70, y: 75 });
    expect(aligned[0].nodes[0].handleIn).toEqual({ x: 90, y: 85 });
  });

  it('flags contour count and node count mismatches accurately', () => {
    const a = [makeRectContour([[0, 0], [100, 0], [100, 100], [0, 100]])];
    const bTwoContours = [
      makeRectContour([[0, 0], [100, 0], [100, 100], [0, 100]]),
      makeRectContour([[20, 20], [80, 20], [80, 80], [20, 80]]),
    ];
    expect(analyzeMasterCompatibility(a, bTwoContours).status).toBe('contour_count_mismatch');

    const bTriangle = [makeRectContour([[0, 0], [100, 0], [50, 100]])];
    const nodeReport = analyzeMasterCompatibility(a, bTriangle);
    expect(nodeReport.status).toBe('node_count_mismatch');
    expect(nodeReport.contourDetails[0].issues).toContain('node_count');
  });

  it('detects reversed open contours and flips them on alignment', () => {
    const a = [makeRectContour([[100, 100], [500, 500]], { closed: false })];
    const b = [makeRectContour([[510, 510], [90, 90]], { closed: false })];
    const report = analyzeMasterCompatibility(a, b);
    expect(report.status).toBe('alignable');
    expect(report.contourDetails[0].windingMatch).toBe(false);

    const { contours: aligned, changedCount } = alignContoursToReference(a, b);
    expect(changedCount).toBe(1);
    expect(aligned[0].nodes[0].x).toBe(90);
    expect(aligned[0].nodes[1].x).toBe(510);
  });
});
