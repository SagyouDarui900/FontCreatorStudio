import * as opentype from 'opentype.js';
import { cubicToQuadratics } from '../bezierConversion';
import { extractSfntTableBytes } from './cmapTable';
import {
  buildCvtTableBytes,
  buildGaspTableBytes,
  buildPrepTableBytes,
  DEFAULT_GASP_TABLE,
  generateSimpleGlyphHintInstructions,
} from './hinting';
import { injectSfntTables } from './kernTable';
import {
  buildLocaTableBytes,
  buildMaxpV1TableBytes,
  buildPostV2TableBytes,
  EncodedGlyphRecord,
  encodeSimpleGlyphRecord,
  TRUETYPE_SFNT_VERSION,
  TrueTypeBuildOptions,
  TrueTypeBuildResult,
  TrueTypeHintingOptions,
  TrueTypePoint,
} from './ttfTables';

export type {
  TrueTypePoint,
  TrueTypeHintingOptions,
  TrueTypeBuildOptions,
  TrueTypeBuildResult,
};

export { convertMatchedOpenTypePathsToTrueTypeContours } from './ttfMatchedPaths';

/**
 * Convert an opentype.Path (Font Y-up coordinates, containing M/L/Q/C/Z commands)
 * into closed TrueType quadratic contours of integer points.
 */
export function convertOpenTypePathToTrueTypeContours(
  path: opentype.Path | undefined,
  tolerance: number = 0.5
): TrueTypePoint[][] {
  const commands = path?.commands;
  if (!commands || commands.length === 0) return [];

  const rawContours: TrueTypePoint[][] = [];
  let current: TrueTypePoint[] = [];
  let startPt = { x: 0, y: 0 };
  let currPt = { x: 0, y: 0 };

  const pushContour = (pts: TrueTypePoint[]) => {
    if (pts.length === 0) return;

    // Round all coordinates first so implied-midpoint checks operate on exact TrueType integers.
    const rounded: TrueTypePoint[] = [];
    for (const pt of pts) {
      const rx = Math.round(pt.x);
      const ry = Math.round(pt.y);
      if (!Number.isFinite(rx) || !Number.isFinite(ry)) continue;
      const prev = rounded[rounded.length - 1];
      // Drop duplicate consecutive on-curve anchors
      if (prev && prev.onCurve && pt.onCurve && prev.x === rx && prev.y === ry) {
        continue;
      }
      rounded.push({ x: rx, y: ry, onCurve: pt.onCurve });
    }

    // Closed TrueType contours wrap implicitly from the last point back to index 0,
    // so remove a trailing on-curve point that duplicates index 0.
    if (rounded.length >= 2) {
      const first = rounded[0];
      const last = rounded[rounded.length - 1];
      if (first.onCurve && last.onCurve && first.x === last.x && first.y === last.y) {
        rounded.pop();
      }
    }

    // Omit implied on-curve midpoints ONLY when the midpoint of the two adjacent
    // off-curve points equals the on-curve point with zero rounding drift.
    let optimized = rounded;
    if (optimized.length >= 4) {
      const compacted: TrueTypePoint[] = [];
      const n = optimized.length;
      for (let i = 0; i < n; i++) {
        const pt = optimized[i];
        if (pt.onCurve && n - (i - compacted.length) >= 3) {
          const prev = compacted.length > 0 ? compacted[compacted.length - 1] : optimized[n - 1];
          const next = optimized[(i + 1) % n];
          if (
            prev &&
            next &&
            !prev.onCurve &&
            !next.onCurve &&
            prev.x + next.x === pt.x * 2 &&
            prev.y + next.y === pt.y * 2
          ) {
            continue;
          }
        }
        compacted.push(pt);
      }
      optimized = compacted;
    }

    // Drop degenerate contours (fewer than 2 points, or a 2-point straight line with no area).
    if (optimized.length < 2) return;
    if (optimized.length === 2 && optimized[0].onCurve && optimized[1].onCurve) return;
    const allEqual = optimized.every((p) => p.x === optimized[0].x && p.y === optimized[0].y);
    if (allEqual) return;

    rawContours.push(optimized);
  };

  for (const cmd of commands) {
    if (cmd.type === 'M') {
      if (current.length > 0) {
        pushContour(current);
      }
      startPt = { x: cmd.x, y: cmd.y };
      currPt = { x: cmd.x, y: cmd.y };
      current = [{ x: cmd.x, y: cmd.y, onCurve: true }];
    } else if (cmd.type === 'L') {
      if (current.length === 0) {
        startPt = { x: cmd.x, y: cmd.y };
        current.push({ x: cmd.x, y: cmd.y, onCurve: true });
      } else {
        current.push({ x: cmd.x, y: cmd.y, onCurve: true });
      }
      currPt = { x: cmd.x, y: cmd.y };
    } else if (cmd.type === 'Q') {
      if (current.length === 0) {
        startPt = { x: currPt.x, y: currPt.y };
        current.push({ x: currPt.x, y: currPt.y, onCurve: true });
      }
      current.push({ x: cmd.x1, y: cmd.y1, onCurve: false });
      current.push({ x: cmd.x, y: cmd.y, onCurve: true });
      currPt = { x: cmd.x, y: cmd.y };
    } else if (cmd.type === 'C') {
      if (current.length === 0) {
        startPt = { x: currPt.x, y: currPt.y };
        current.push({ x: currPt.x, y: currPt.y, onCurve: true });
      }
      const quads = cubicToQuadratics(
        currPt,
        { x: cmd.x1, y: cmd.y1 },
        { x: cmd.x2, y: cmd.y2 },
        { x: cmd.x, y: cmd.y },
        tolerance,
        6
      );
      for (const qSeg of quads) {
        current.push({ x: qSeg.q.x, y: qSeg.q.y, onCurve: false });
        current.push({ x: qSeg.p2.x, y: qSeg.p2.y, onCurve: true });
      }
      currPt = { x: cmd.x, y: cmd.y };
    } else if (cmd.type === 'Z') {
      if (current.length > 0) {
        pushContour(current);
        current = [];
      }
      currPt = { ...startPt };
    }
  }

  if (current.length > 0) {
    pushContour(current);
  }

  return rawContours;
}

/**
 * Convert an already-compiled CFF OpenType ArrayBuffer (carrying valid `cmap`,
 * `head`, `hhea`, `hmtx`, `OS/2`, `name`, `GSUB`, `GPOS`, `kern`, `vhea`, `vmtx`)
 * into a TrueType SFNT (.ttf) binary by converting every glyph outline to
 * quadratic `glyf` records, building `loca` / `maxp` v1.0 / `post` v2.0,
 * updating `head`, removing `CFF ` / `VORG`, and switching sfntVersion to
 * `0x00010000`.
 */
export function convertOtfBufferToTtf(
  otfBuffer: ArrayBuffer,
  glyphsList: opentype.Glyph[],
  options?: TrueTypeBuildOptions
): TrueTypeBuildResult {
  const warnings: string[] = [];
  const numGlyphs = glyphsList.length;
  if (numGlyphs > 0xffff) {
    throw new Error('TrueType (.ttf) の最大グリフ数 (65,535) を超えています。');
  }

  const existingHead = extractSfntTableBytes(otfBuffer, 'head');
  if (!existingHead || existingHead.length < 54) {
    throw new Error('TrueType (.ttf) 生成に必要な head テーブルが見つかりません。');
  }
  const existingPost = extractSfntTableBytes(otfBuffer, 'post');

  const tolerance = options?.quadraticTolerance ?? 0.5;
  const hintOpts = options?.hinting;
  const ttHintEnabled = Boolean(hintOpts?.enabled);
  const emitGlyphInstr = ttHintEnabled && (hintOpts?.includeGlyphInstructions ?? true);

  const records: EncodedGlyphRecord[] = [];
  const offsets: number[] = [];
  const glyphNames: string[] = [];

  let totalGlyfBytes = 0;
  let maxPoints = 0;
  let maxContours = 0;
  let maxSizeOfInstructions = 0;
  let globalXMin = Infinity;
  let globalYMin = Infinity;
  let globalXMax = -Infinity;
  let globalYMax = -Infinity;

  for (let i = 0; i < numGlyphs; i++) {
    const glyph = glyphsList[i];
    const glyphLabel = glyph.name || `gid_${i}`;
    glyphNames.push(glyphLabel);
    const ttContours = convertOpenTypePathToTrueTypeContours(glyph.path, tolerance);
    const instr = emitGlyphInstr ? generateSimpleGlyphHintInstructions(ttContours) : undefined;
    const rec = encodeSimpleGlyphRecord(ttContours, glyphLabel, instr);
    offsets.push(totalGlyfBytes);
    records.push(rec);
    totalGlyfBytes += rec.bytes.length;
    if (rec.numPoints > maxPoints) maxPoints = rec.numPoints;
    if (rec.numContours > maxContours) maxContours = rec.numContours;
    if (rec.instructionLength > maxSizeOfInstructions) maxSizeOfInstructions = rec.instructionLength;
    if (rec.hasBounds) {
      if (rec.xMin < globalXMin) globalXMin = rec.xMin;
      if (rec.yMin < globalYMin) globalYMin = rec.yMin;
      if (rec.xMax > globalXMax) globalXMax = rec.xMax;
      if (rec.yMax > globalYMax) globalYMax = rec.yMax;
    }
  }
  offsets.push(totalGlyfBytes);

  // Concatenate `glyf` table bytes (non-empty `glyf` requires at least 1 byte for empty fonts;
  // allocate at least 4 bytes of zero padding if all glyphs are completely empty).
  const glyfBytes = new Uint8Array(Math.max(4, totalGlyfBytes));
  let glyfCursor = 0;
  for (const rec of records) {
    if (rec.bytes.length > 0) {
      glyfBytes.set(rec.bytes, glyfCursor);
      glyfCursor += rec.bytes.length;
    }
  }

  const useShortLoca = totalGlyfBytes / 2 <= 0xffff;
  const locaBytes = buildLocaTableBytes(offsets, useShortLoca);
  const maxpBytes = buildMaxpV1TableBytes(numGlyphs, maxPoints, maxContours, {
    enabled: ttHintEnabled,
    maxSizeOfInstructions,
  });
  const postBytes = buildPostV2TableBytes(existingPost, glyphNames);

  const headCopy = new Uint8Array(existingHead.length);
  headCopy.set(existingHead);
  const headView = new DataView(headCopy.buffer);
  const resolvedXMin = Number.isFinite(globalXMin) ? globalXMin : 0;
  const resolvedYMin = Number.isFinite(globalYMin) ? globalYMin : 0;
  const resolvedXMax = Number.isFinite(globalXMax) ? globalXMax : 0;
  const resolvedYMax = Number.isFinite(globalYMax) ? globalYMax : 0;
  headView.setInt16(36, resolvedXMin, false);
  headView.setInt16(38, resolvedYMin, false);
  headView.setInt16(40, resolvedXMax, false);
  headView.setInt16(42, resolvedYMax, false);
  if (ttHintEnabled) {
    // Bit 2 (0x0004): instructions may depend on point size
    const existingFlags = headView.getUint16(16, false);
    headView.setUint16(16, existingFlags | 0x0004, false);
  }
  headView.setInt16(50, useShortLoca ? 0 : 1, false); // indexToLocFormat

  const replacements: { tag: string; data: Uint8Array }[] = [
    { tag: 'glyf', data: glyfBytes },
    { tag: 'head', data: headCopy },
    { tag: 'loca', data: locaBytes },
    { tag: 'maxp', data: maxpBytes },
    { tag: 'post', data: postBytes },
  ];

  if (ttHintEnabled) {
    const gaspData = buildGaspTableBytes(
      hintOpts?.gaspTable && hintOpts.gaspTable.length > 0 ? hintOpts.gaspTable : DEFAULT_GASP_TABLE
    );
    const cvtData = buildCvtTableBytes(
      hintOpts?.cvtEntries && hintOpts.cvtEntries.length > 0 ? hintOpts.cvtEntries : [0]
    );
    const prepData = buildPrepTableBytes(hintOpts?.dropoutMode ?? 4);
    replacements.push({ tag: 'gasp', data: gaspData });
    replacements.push({ tag: 'cvt ', data: cvtData });
    replacements.push({ tag: 'prep', data: prepData });
  }

  const buffer = injectSfntTables(otfBuffer, replacements, {
    sfntVersion: TRUETYPE_SFNT_VERSION,
    removeTags: ['CFF ', 'VORG'],
  });

  return {
    buffer,
    warnings,
    locaFormat: useShortLoca ? 'short' : 'long',
    maxPoints,
    maxContours,
  };
}

/**
 * Rebuild a TrueType SFNT buffer's `glyf`, `loca`, `maxp`, and `head` bounds from an explicit
 * per-glyph contour list (used by variable font compilation so base `glyf` points match
 * shared-parameter `gvar` deltas 1-to-1).
 */
export function rebuildTrueTypeGlyfTablesFromContours(
  ttfBuffer: ArrayBuffer,
  contoursByGid: TrueTypePoint[][][],
  glyphNames?: string[]
): ArrayBuffer {
  const existingHead = extractSfntTableBytes(ttfBuffer, 'head');
  if (!existingHead || existingHead.length < 54) {
    throw new Error('TrueType 再構築に必要な head テーブルが見つかりません。');
  }
  const numGlyphs = contoursByGid.length;
  const records: EncodedGlyphRecord[] = [];
  const offsets: number[] = [];
  let totalGlyfBytes = 0;
  let maxPoints = 0;
  let maxContours = 0;
  let globalXMin = Infinity;
  let globalYMin = Infinity;
  let globalXMax = -Infinity;
  let globalYMax = -Infinity;

  for (let i = 0; i < numGlyphs; i++) {
    const label = glyphNames?.[i] || `gid_${i}`;
    const rec = encodeSimpleGlyphRecord(contoursByGid[i] || [], label);
    offsets.push(totalGlyfBytes);
    records.push(rec);
    totalGlyfBytes += rec.bytes.length;
    if (rec.numPoints > maxPoints) maxPoints = rec.numPoints;
    if (rec.numContours > maxContours) maxContours = rec.numContours;
    if (rec.hasBounds) {
      if (rec.xMin < globalXMin) globalXMin = rec.xMin;
      if (rec.yMin < globalYMin) globalYMin = rec.yMin;
      if (rec.xMax > globalXMax) globalXMax = rec.xMax;
      if (rec.yMax > globalYMax) globalYMax = rec.yMax;
    }
  }
  offsets.push(totalGlyfBytes);

  const glyfBytes = new Uint8Array(Math.max(4, totalGlyfBytes));
  let glyfCursor = 0;
  for (const rec of records) {
    if (rec.bytes.length > 0) {
      glyfBytes.set(rec.bytes, glyfCursor);
      glyfCursor += rec.bytes.length;
    }
  }

  const useShortLoca = totalGlyfBytes / 2 <= 0xffff;
  const locaBytes = buildLocaTableBytes(offsets, useShortLoca);
  const maxpBytes = buildMaxpV1TableBytes(numGlyphs, maxPoints, maxContours);

  const headCopy = new Uint8Array(existingHead.length);
  headCopy.set(existingHead);
  const headView = new DataView(headCopy.buffer);
  headView.setInt16(36, Number.isFinite(globalXMin) ? globalXMin : 0, false);
  headView.setInt16(38, Number.isFinite(globalYMin) ? globalYMin : 0, false);
  headView.setInt16(40, Number.isFinite(globalXMax) ? globalXMax : 0, false);
  headView.setInt16(42, Number.isFinite(globalYMax) ? globalYMax : 0, false);
  headView.setInt16(50, useShortLoca ? 0 : 1, false);

  return injectSfntTables(
    ttfBuffer,
    [
      { tag: 'glyf', data: glyfBytes },
      { tag: 'loca', data: locaBytes },
      { tag: 'maxp', data: maxpBytes },
      { tag: 'head', data: headCopy },
    ],
    { sfntVersion: TRUETYPE_SFNT_VERSION }
  );
}
