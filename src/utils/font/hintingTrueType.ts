import { HintGaspEntry } from '../../types/mojikumi';

// ============================================================================
// Binary TrueType Hinting Builders (`gasp`, `cvt `, `prep`, `glyf` instructions)
// ============================================================================

/**
 * Build OpenType `gasp` (Grid-fitting and Scan-conversion Procedure) table (version 1).
 */
export function buildGaspTableBytes(entries: HintGaspEntry[]): Uint8Array {
  const map = new Map<number, number>();
  for (const item of entries) {
    const ppem = Math.max(0, Math.min(0xffff, Math.round(item.ppem)));
    const flags = Math.max(0, Math.min(0x000f, Math.round(item.flags)));
    map.set(ppem, flags);
  }
  if (!map.has(0xffff)) {
    map.set(0xffff, 0x000f);
  }
  const sorted = Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  const out = new Uint8Array(4 + sorted.length * 4);
  const view = new DataView(out.buffer);
  view.setUint16(0, 1, false); // version 1
  view.setUint16(2, sorted.length, false); // numRanges
  let off = 4;
  for (const [ppem, flags] of sorted) {
    view.setUint16(off, ppem, false);
    view.setUint16(off + 2, flags, false);
    off += 4;
  }
  return out;
}

/**
 * Build TrueType `cvt ` (Control Value Table) as big-endian FWORD (int16) array.
 */
export function buildCvtTableBytes(values: number[]): Uint8Array {
  const safeVals = values.length > 0 ? values : [0];
  const out = new Uint8Array(safeVals.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < safeVals.length; i++) {
    const clamped = Math.max(-32768, Math.min(32767, Math.round(safeVals[i])));
    view.setInt16(i * 2, clamped, false);
  }
  return out;
}

/**
 * Build TrueType `prep` (CVT Program) instructions configuring rasterizer dropout
 * control (`SCANCTRL` + `SCANTYPE`) across rendering modes.
 */
export function buildPrepTableBytes(dropoutMode: number = 4): Uint8Array {
  const clampedMode = [0, 1, 2, 4, 5].includes(dropoutMode) ? dropoutMode : 4;
  return new Uint8Array([
    0xb8, // PUSHW[1]
    0x01,
    0xff, // Enable dropout control for all ppem <= 255 & rotated/stretched glyphs
    0x85, // SCANCTRL
    0xb0, // PUSHB[1]
    clampedMode & 0xff,
    0x8d, // SCANTYPE
  ]);
}

function encodeTtPushInt(out: number[], value: number) {
  const v = Math.round(value);
  if (v >= 0 && v <= 255) {
    out.push(0xb0, v); // PUSHB[1]
  } else {
    const clamped = Math.max(-32768, Math.min(32767, v));
    out.push(0xb8, (clamped >> 8) & 0xff, clamped & 0xff); // PUSHW[1]
  }
}

/**
 * Generate compact TrueType grid-snapping instructions (`SVTCA[0/1]`, `MDAP[rnd]`)
 * for extremal on-curve points of a simple `glyf` contour set.
 */
export function generateSimpleGlyphHintInstructions(
  contours: { x: number; y: number; onCurve: boolean }[][]
): Uint8Array {
  let flatIdx = 0;
  let minYIdx = -1;
  let maxYIdx = -1;
  let minXIdx = -1;
  let maxXIdx = -1;
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;

  for (const contour of contours) {
    for (const pt of contour) {
      if (pt.onCurve) {
        if (pt.y < minY) {
          minY = pt.y;
          minYIdx = flatIdx;
        }
        if (pt.y > maxY) {
          maxY = pt.y;
          maxYIdx = flatIdx;
        }
        if (pt.x < minX) {
          minX = pt.x;
          minXIdx = flatIdx;
        }
        if (pt.x > maxX) {
          maxX = pt.x;
          maxXIdx = flatIdx;
        }
      }
      flatIdx++;
    }
  }

  if (flatIdx === 0 || minYIdx < 0) {
    return new Uint8Array(0);
  }

  const ops: number[] = [];
  // Y-axis grid rounding on baseline / top extremes
  ops.push(0x00); // SVTCA[0] (y-axis)
  encodeTtPushInt(ops, minYIdx);
  ops.push(0x2f); // MDAP[1] (round point to grid)
  if (maxYIdx >= 0 && maxYIdx !== minYIdx) {
    encodeTtPushInt(ops, maxYIdx);
    ops.push(0x2f); // MDAP[1]
  }

  // X-axis grid rounding on left / right side extremes
  if (minXIdx >= 0) {
    ops.push(0x01); // SVTCA[1] (x-axis)
    encodeTtPushInt(ops, minXIdx);
    ops.push(0x2f); // MDAP[1]
    if (maxXIdx >= 0 && maxXIdx !== minXIdx) {
      encodeTtPushInt(ops, maxXIdx);
      ops.push(0x2f); // MDAP[1]
    }
  }

  ops.push(0x31); // IUP[0] (interpolate untouched Y points)
  ops.push(0x30); // IUP[1] (interpolate untouched X points)
  return new Uint8Array(ops);
}
