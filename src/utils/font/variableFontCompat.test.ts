import { describe, it, expect } from 'vitest';
import opentype from 'opentype.js';
import { convertMatchedOpenTypePathsToTrueTypeContours } from './ttfWriter';
import { buildVvarTableBytes } from './variableFont';

describe('variable font compatibility upgrades', () => {
  it('converts matched cubic paths across masters with identical point counts', () => {
    // Master 0: gentle cubic curve
    const p0 = new opentype.Path();
    p0.moveTo(0, 0);
    p0.bezierCurveTo(20, 40, 80, 40, 100, 0);
    p0.close();

    // Master 1: much deeper cubic curve that would normally subdivide more times independently
    const p1 = new opentype.Path();
    p1.moveTo(0, 0);
    p1.bezierCurveTo(10, 260, 90, -180, 100, 0);
    p1.close();

    const matched = convertMatchedOpenTypePathsToTrueTypeContours([p0, p1], 0.5, 6);
    expect(matched).not.toBeNull();
    expect(matched!).toHaveLength(2);
    expect(matched![0]).toHaveLength(1);
    expect(matched![1]).toHaveLength(1);
    expect(matched![0][0].length).toBe(matched![1][0].length);
  });

  it('returns null from matched converter when command topology differs', () => {
    const p0 = new opentype.Path();
    p0.moveTo(0, 0);
    p0.lineTo(100, 0);
    p0.close();

    const p1 = new opentype.Path();
    p1.moveTo(0, 0);
    p1.lineTo(100, 0);
    p1.lineTo(100, 100);
    p1.close();

    expect(convertMatchedOpenTypePathsToTrueTypeContours([p0, p1])).toBeNull();
  });

  it('builds a valid VVAR v1.0 header and ItemVariationStore payload', () => {
    const vvar = buildVvarTableBytes(
      4,
      2,
      [
        [
          { startCoord: 0, peakCoord: 1, endCoord: 1 },
          { startCoord: -1, peakCoord: 0, endCoord: 1 },
        ],
      ],
      [[0], [10], [-20], [5]]
    );

    const view = new DataView(vvar.buffer, vvar.byteOffset, vvar.byteLength);
    expect(view.getUint16(0, false)).toBe(1); // majorVersion
    expect(view.getUint16(2, false)).toBe(0); // minorVersion
    expect(view.getUint32(4, false)).toBe(24); // itemVariationStoreOffset
    expect(view.getUint16(24, false)).toBe(1); // IVS format 1
    expect(view.getUint32(24 + 2, false)).toBe(12); // variationRegionListOffset
    expect(view.getUint16(24 + 6, false)).toBe(1); // itemVariationDataCount
    expect(view.getUint32(24 + 8, false)).toBe(28); // itemVariationDataOffsets[0]
    expect(vvar.byteLength).toBeGreaterThan(24 + 12);
  });
});
