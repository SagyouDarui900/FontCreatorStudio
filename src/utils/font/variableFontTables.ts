import {
  type VariableAxisSpec,
  type VariableInstanceSpec,
  type GvarGlyphDelta,
  toFixed1616,
  toF2Dot14,
  writeTag,
  buildFvarTableBytes,
  buildStatTableBytes,
  buildMultiAxisStatTableBytes,
} from './variableFontAxisTables';

export type { VariableAxisSpec, VariableInstanceSpec, GvarGlyphDelta };
export {
  toFixed1616,
  toF2Dot14,
  writeTag,
  buildFvarTableBytes,
  buildStatTableBytes,
  buildMultiAxisStatTableBytes,
};

/**
 * Encode packed deltas per OpenType `gvar` / `CVT` specification.
 */
export function encodePackedDeltas(deltas: number[]): Uint8Array {
  const rounded = deltas.map((d) => (Number.isFinite(d) ? Math.round(d) : 0));
  const out: number[] = [];
  let i = 0;
  while (i < rounded.length) {
    if (rounded[i] === 0) {
      let run = 1;
      while (i + run < rounded.length && run < 64 && rounded[i + run] === 0) {
        run++;
      }
      out.push(0x80 | (run - 1));
      i += run;
    } else if (rounded[i] >= -128 && rounded[i] <= 127) {
      let run = 1;
      while (
        i + run < rounded.length &&
        run < 64 &&
        rounded[i + run] !== 0 &&
        rounded[i + run] >= -128 &&
        rounded[i + run] <= 127
      ) {
        run++;
      }
      out.push(run - 1);
      for (let k = 0; k < run; k++) {
        out.push(rounded[i + k] & 0xff);
      }
      i += run;
    } else {
      let run = 1;
      while (
        i + run < rounded.length &&
        run < 64 &&
        (rounded[i + run] < -128 || rounded[i + run] > 127)
      ) {
        run++;
      }
      out.push(0x40 | (run - 1));
      for (let k = 0; k < run; k++) {
        const v = Math.max(-32768, Math.min(32767, rounded[i + k]));
        out.push((v >> 8) & 0xff, v & 0xff);
      }
      i += run;
    }
  }
  return new Uint8Array(out);
}

/**
 * Build OpenType `gvar` (Glyph Variations) table v1.0 for a single-axis `[+1.0]` peak tuple.
 */
export function buildGvarTableBytes(
  numGlyphs: number,
  glyphDeltas: GvarGlyphDelta[]
): Uint8Array {
  const deltaMap = new Map<number, GvarGlyphDelta>();
  for (const gd of glyphDeltas) {
    if (gd.dx.length > 0 && gd.dx.length === gd.dy.length) {
      deltaMap.set(gd.glyphIndex, gd);
    }
  }

  const headerSize = 20;
  const offsetsSize = (numGlyphs + 1) * 4; // 32-bit offsets (flags bit 0 = 1)
  const sharedTuplesOffset = headerSize + offsetsSize;
  const sharedTuplesSize = 2; // 1 axis * 1 shared tuple * 2 bytes (F2Dot14)
  const glyphVariationDataArrayOffset = sharedTuplesOffset + sharedTuplesSize;

  const glyphBlobs: Uint8Array[] = [];
  const glyphOffsets: number[] = [];
  let cursor = 0;

  for (let gid = 0; gid < numGlyphs; gid++) {
    glyphOffsets.push(cursor);
    const gd = deltaMap.get(gid);
    const hasNonZero = gd && (gd.dx.some((v) => v !== 0) || gd.dy.some((v) => v !== 0));
    if (!gd || !hasNonZero) {
      glyphBlobs.push(new Uint8Array(0));
      continue;
    }

    // Serialized tuple data: [packed points: 0x00 = all points] + packed dx + packed dy
    const packedX = encodePackedDeltas(gd.dx);
    const packedY = encodePackedDeltas(gd.dy);
    const serializedLen = 1 + packedX.length + packedY.length;
    if (serializedLen > 0xffff) {
      throw new Error(
        `gvar テーブルのグリフ (gid=${gid}) 差分データが上限 (65535 バイト) を超えました`
      );
    }

    // GlyphVariationData header (4 bytes) + 1 TupleVariationHeader (4 bytes, shared tuple idx 0 + PRIVATE_POINT_NUMBERS)
    const rawBlobLen = 4 + 4 + serializedLen;
    const paddedLen = (rawBlobLen + 1) & ~1;
    const blob = new Uint8Array(paddedLen);
    const bv = new DataView(blob.buffer);

    bv.setUint16(0, 1, false); // tupleVariationCount = 1 (no shared points)
    bv.setUint16(2, 8, false); // dataOffset = 8
    bv.setUint16(4, serializedLen, false); // variationDataSize
    bv.setUint16(6, 0x2000, false); // PRIVATE_POINT_NUMBERS (0x2000) | sharedTupleIndex 0
    blob[8] = 0x00; // packed point count 0 => all points
    blob.set(packedX, 9);
    blob.set(packedY, 9 + packedX.length);

    glyphBlobs.push(blob);
    cursor += paddedLen;
  }
  glyphOffsets.push(cursor);

  const out = new Uint8Array(glyphVariationDataArrayOffset + cursor);
  const view = new DataView(out.buffer);
  view.setUint16(0, 1, false); // majorVersion
  view.setUint16(2, 0, false); // minorVersion
  view.setUint16(4, 1, false); // axisCount
  view.setUint16(6, 1, false); // sharedTupleCount
  view.setUint32(8, sharedTuplesOffset, false);
  view.setUint16(12, numGlyphs, false);
  view.setUint16(14, 1, false); // flags = 1 (32-bit offsets)
  view.setUint32(16, glyphVariationDataArrayOffset, false);

  for (let i = 0; i < glyphOffsets.length; i++) {
    view.setUint32(headerSize + i * 4, glyphOffsets[i] >>> 0, false);
  }
  view.setInt16(sharedTuplesOffset, toF2Dot14(1.0), false);

  let writeOff = glyphVariationDataArrayOffset;
  for (const blob of glyphBlobs) {
    if (blob.length > 0) {
      out.set(blob, writeOff);
      writeOff += blob.length;
    }
  }

  return out;
}

/**
 * Build OpenType `gvar` table v1.0 supporting multiple axes and multiple shared tuples.
 */
export function buildMultiAxisGvarTableBytes(
  numGlyphs: number,
  axisCount: number,
  sharedTuples: number[][],
  glyphTupleDeltas: Map<number, Array<{ tupleIndex: number; dx: number[]; dy: number[] }>>
): Uint8Array {
  const headerSize = 20;
  const offsetsSize = (numGlyphs + 1) * 4;
  const sharedTuplesOffset = headerSize + offsetsSize;
  const sharedTupleRecordSize = axisCount * 2;
  const sharedTuplesSize = sharedTuples.length * sharedTupleRecordSize;
  const glyphVariationDataArrayOffset = sharedTuplesOffset + sharedTuplesSize;

  const glyphBlobs: Uint8Array[] = [];
  const glyphOffsets: number[] = [];
  let cursor = 0;

  for (let gid = 0; gid < numGlyphs; gid++) {
    glyphOffsets.push(cursor);
    const entries = (glyphTupleDeltas.get(gid) || []).filter(
      (e) =>
        e.dx.length > 0 &&
        e.dx.length === e.dy.length &&
        (e.dx.some((v) => v !== 0) || e.dy.some((v) => v !== 0))
    );
    if (entries.length === 0) {
      glyphBlobs.push(new Uint8Array(0));
      continue;
    }

    const tupleHeaders: Array<{ tupleIndex: number; data: Uint8Array }> = [];
    for (const entry of entries) {
      const packedX = encodePackedDeltas(entry.dx);
      const packedY = encodePackedDeltas(entry.dy);
      const serialized = new Uint8Array(1 + packedX.length + packedY.length);
      serialized[0] = 0x00; // all points
      serialized.set(packedX, 1);
      serialized.set(packedY, 1 + packedX.length);
      tupleHeaders.push({ tupleIndex: entry.tupleIndex, data: serialized });
    }

    const headersLen = 4 + tupleHeaders.length * 4;
    let serializedTotal = 0;
    for (const th of tupleHeaders) serializedTotal += th.data.length;

    const rawLen = headersLen + serializedTotal;
    const paddedLen = (rawLen + 1) & ~1;
    const blob = new Uint8Array(paddedLen);
    const bv = new DataView(blob.buffer);

    bv.setUint16(0, tupleHeaders.length, false); // tupleVariationCount
    bv.setUint16(2, headersLen, false); // dataOffset

    let hOff = 4;
    let dOff = headersLen;
    for (const th of tupleHeaders) {
      if (th.data.length > 0xffff) {
        throw new Error(
          `gvar テーブルのグリフ (gid=${gid}) 差分データが上限 (65535 バイト) を超えました`
        );
      }
      bv.setUint16(hOff, th.data.length, false);
      bv.setUint16(hOff + 2, 0x2000 | (th.tupleIndex & 0x0fff), false); // PRIVATE_POINT_NUMBERS | sharedTupleIndex
      hOff += 4;
      blob.set(th.data, dOff);
      dOff += th.data.length;
    }

    glyphBlobs.push(blob);
    cursor += paddedLen;
  }
  glyphOffsets.push(cursor);

  const out = new Uint8Array(glyphVariationDataArrayOffset + cursor);
  const view = new DataView(out.buffer);
  view.setUint16(0, 1, false); // majorVersion
  view.setUint16(2, 0, false); // minorVersion
  view.setUint16(4, axisCount, false);
  view.setUint16(6, sharedTuples.length, false);
  view.setUint32(8, sharedTuplesOffset, false);
  view.setUint16(12, numGlyphs, false);
  view.setUint16(14, 1, false); // flags = 1 (32-bit offsets)
  view.setUint32(16, glyphVariationDataArrayOffset, false);

  for (let i = 0; i < glyphOffsets.length; i++) {
    view.setUint32(headerSize + i * 4, glyphOffsets[i] >>> 0, false);
  }

  let stOff = sharedTuplesOffset;
  for (const tuple of sharedTuples) {
    for (let a = 0; a < axisCount; a++) {
      view.setInt16(stOff, toF2Dot14(tuple[a] ?? 0), false);
      stOff += 2;
    }
  }

  let writeOff = glyphVariationDataArrayOffset;
  for (const blob of glyphBlobs) {
    if (blob.length > 0) {
      out.set(blob, writeOff);
      writeOff += blob.length;
    }
  }

  return out;
}

/**
 * Build OpenType `HVAR` (Horizontal Metrics Variations) table v1.0 with an ItemVariationStore
 * mapping each glyph's advanceWidth deltas directly by glyph ID.
 */
export function buildHvarTableBytes(
  numGlyphs: number,
  axisCount: number,
  regions: Array<Array<{ startCoord: number; peakCoord: number; endCoord: number }>>,
  advanceWidthDeltas: number[][]
): Uint8Array {
  const regionCount = regions.length;
  const hvarHeaderSize = 20;

  // ItemVariationStore header: format(2) + regionListOffset(4) + dataCount(2) + dataOffsets[1](4) = 12
  const ivsHeaderSize = 12;
  // VariationRegionList: axisCount(2) + regionCount(2) + regionCount * axisCount * 6
  const regionListSize = 4 + regionCount * axisCount * 6;
  const itemVariationDataOffsetFromIvs = ivsHeaderSize + regionListSize;

  // ItemVariationData: itemCount(2) + wordDeltaCount(2) + regionIndexCount(2) + regionIndexes[R](2*R) + deltaSets(numGlyphs * R * 2)
  const itemVariationDataSize = 6 + regionCount * 2 + numGlyphs * regionCount * 2;
  const totalSize = hvarHeaderSize + itemVariationDataOffsetFromIvs + itemVariationDataSize;

  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  // HVAR Header
  view.setUint16(0, 1, false); // majorVersion
  view.setUint16(2, 0, false); // minorVersion
  view.setUint32(4, hvarHeaderSize, false); // itemVariationStoreOffset
  view.setUint32(8, 0, false); // advanceWidthMappingOffset (0 => direct gid lookup)
  view.setUint32(12, 0, false); // lsbMappingOffset
  view.setUint32(16, 0, false); // rsbMappingOffset

  // ItemVariationStore
  const ivsStart = hvarHeaderSize;
  view.setUint16(ivsStart, 1, false); // format = 1
  view.setUint32(ivsStart + 2, ivsHeaderSize, false); // variationRegionListOffset
  view.setUint16(ivsStart + 6, 1, false); // itemVariationDataCount
  view.setUint32(ivsStart + 8, itemVariationDataOffsetFromIvs, false);

  // VariationRegionList
  const rlStart = ivsStart + ivsHeaderSize;
  view.setUint16(rlStart, axisCount, false);
  view.setUint16(rlStart + 2, regionCount, false);
  let rOff = rlStart + 4;
  for (let r = 0; r < regionCount; r++) {
    for (let a = 0; a < axisCount; a++) {
      const axisReg = regions[r]?.[a] ?? { startCoord: 0, peakCoord: 0, endCoord: 0 };
      view.setInt16(rOff, toF2Dot14(axisReg.startCoord), false);
      view.setInt16(rOff + 2, toF2Dot14(axisReg.peakCoord), false);
      view.setInt16(rOff + 4, toF2Dot14(axisReg.endCoord), false);
      rOff += 6;
    }
  }

  // ItemVariationData subtable 0 (all deltas stored as 16-bit int words)
  const ivdStart = ivsStart + itemVariationDataOffsetFromIvs;
  view.setUint16(ivdStart, numGlyphs, false);
  view.setUint16(ivdStart + 2, regionCount, false); // wordDeltaCount = regionCount (all int16)
  view.setUint16(ivdStart + 4, regionCount, false);
  let dOff = ivdStart + 6;
  for (let r = 0; r < regionCount; r++) {
    view.setUint16(dOff, r, false);
    dOff += 2;
  }
  for (let gid = 0; gid < numGlyphs; gid++) {
    const row = advanceWidthDeltas[gid] || [];
    for (let r = 0; r < regionCount; r++) {
      const clamped = Math.max(-32768, Math.min(32767, Math.round(row[r] ?? 0)));
      view.setInt16(dOff, clamped, false);
      dOff += 2;
    }
  }

  return out;
}

/**
 * Build OpenType `VVAR` (Vertical Metrics Variations) table v1.0 with an ItemVariationStore
 * mapping each glyph's advanceHeight deltas directly by glyph ID.
 */
export function buildVvarTableBytes(
  numGlyphs: number,
  axisCount: number,
  regions: Array<Array<{ startCoord: number; peakCoord: number; endCoord: number }>>,
  advanceHeightDeltas: number[][]
): Uint8Array {
  const regionCount = regions.length;
  // VVAR header (24 bytes): major(2)+minor(2)+ivsOffset(4)+advHMap(4)+tsbMap(4)+bsbMap(4)+vOrgMap(4)
  const vvarHeaderSize = 24;
  const ivsHeaderSize = 12;
  const regionListSize = 4 + regionCount * axisCount * 6;
  const itemVariationDataOffsetFromIvs = ivsHeaderSize + regionListSize;
  const itemVariationDataSize = 6 + regionCount * 2 + numGlyphs * regionCount * 2;
  const totalSize = vvarHeaderSize + itemVariationDataOffsetFromIvs + itemVariationDataSize;

  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  view.setUint16(0, 1, false); // majorVersion
  view.setUint16(2, 0, false); // minorVersion
  view.setUint32(4, vvarHeaderSize, false); // itemVariationStoreOffset
  view.setUint32(8, 0, false); // advanceHeightMappingOffset (0 => direct gid lookup)
  view.setUint32(12, 0, false); // tsbMappingOffset
  view.setUint32(16, 0, false); // bsbMappingOffset
  view.setUint32(20, 0, false); // vOrgMappingOffset

  const ivsStart = vvarHeaderSize;
  view.setUint16(ivsStart, 1, false);
  view.setUint32(ivsStart + 2, ivsHeaderSize, false);
  view.setUint16(ivsStart + 6, 1, false);
  view.setUint32(ivsStart + 8, itemVariationDataOffsetFromIvs, false);

  const rlStart = ivsStart + ivsHeaderSize;
  view.setUint16(rlStart, axisCount, false);
  view.setUint16(rlStart + 2, regionCount, false);
  let rOff = rlStart + 4;
  for (let r = 0; r < regionCount; r++) {
    for (let a = 0; a < axisCount; a++) {
      const axisReg = regions[r]?.[a] ?? { startCoord: 0, peakCoord: 0, endCoord: 0 };
      view.setInt16(rOff, toF2Dot14(axisReg.startCoord), false);
      view.setInt16(rOff + 2, toF2Dot14(axisReg.peakCoord), false);
      view.setInt16(rOff + 4, toF2Dot14(axisReg.endCoord), false);
      rOff += 6;
    }
  }

  const ivdStart = ivsStart + itemVariationDataOffsetFromIvs;
  view.setUint16(ivdStart, numGlyphs, false);
  view.setUint16(ivdStart + 2, regionCount, false);
  view.setUint16(ivdStart + 4, regionCount, false);
  let dOff = ivdStart + 6;
  for (let r = 0; r < regionCount; r++) {
    view.setUint16(dOff, r, false);
    dOff += 2;
  }
  for (let gid = 0; gid < numGlyphs; gid++) {
    const row = advanceHeightDeltas[gid] || [];
    for (let r = 0; r < regionCount; r++) {
      const clamped = Math.max(-32768, Math.min(32767, Math.round(row[r] ?? 0)));
      view.setInt16(dOff, clamped, false);
      dOff += 2;
    }
  }

  return out;
}
