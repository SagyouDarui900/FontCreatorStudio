export interface VariableAxisSpec {
  tag: 'wght' | 'wdth' | 'opsz' | 'slnt' | 'ital';
  minValue: number;
  defaultValue: number;
  maxValue: number;
  axisNameID?: number;
  flags?: number;
}

export interface VariableInstanceSpec {
  subfamilyNameID: number;
  coordinates: number[];
  flags?: number;
}

export interface GvarGlyphDelta {
  glyphIndex: number;
  dx: number[];
  dy: number[];
}

export function toFixed1616(val: number): number {
  return Math.round(val * 65536);
}

export function toF2Dot14(val: number): number {
  const clamped = Math.max(-2, Math.min(1.99993896484375, val));
  return Math.round(clamped * 16384);
}

export function writeTag(view: DataView, offset: number, tag: string): void {
  const padded = (tag + '    ').slice(0, 4);
  for (let i = 0; i < 4; i++) {
    view.setUint8(offset + i, padded.charCodeAt(i) & 0x7f);
  }
}

/**
 * Build OpenType `fvar` (Font Variations) table v1.0.
 */
export function buildFvarTableBytes(
  axes: VariableAxisSpec[],
  instances: VariableInstanceSpec[]
): Uint8Array {
  const axisCount = axes.length;
  const axisSize = 20;
  const instanceSize = 4 + axisCount * 4;
  const headerSize = 16;
  const totalSize = headerSize + axisCount * axisSize + instances.length * instanceSize;

  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  view.setUint16(0, 1, false); // majorVersion
  view.setUint16(2, 0, false); // minorVersion
  view.setUint16(4, headerSize, false); // axesArrayOffset
  view.setUint16(6, 2, false); // reserved = 2
  view.setUint16(8, axisCount, false);
  view.setUint16(10, axisSize, false);
  view.setUint16(12, instances.length, false);
  view.setUint16(14, instanceSize, false);

  let offset = headerSize;
  for (const axis of axes) {
    writeTag(view, offset, axis.tag);
    view.setInt32(offset + 4, toFixed1616(axis.minValue), false);
    view.setInt32(offset + 8, toFixed1616(axis.defaultValue), false);
    view.setInt32(offset + 12, toFixed1616(axis.maxValue), false);
    view.setUint16(offset + 16, axis.flags ?? 0, false);
    view.setUint16(offset + 18, axis.axisNameID ?? 256, false);
    offset += axisSize;
  }

  for (const inst of instances) {
    view.setUint16(offset, inst.subfamilyNameID, false);
    view.setUint16(offset + 2, inst.flags ?? 0, false);
    for (let i = 0; i < axisCount; i++) {
      view.setInt32(offset + 4 + i * 4, toFixed1616(inst.coordinates[i] ?? 0), false);
    }
    offset += instanceSize;
  }

  return out;
}

/**
 * Build OpenType `STAT` (Style Attributes) table v1.2 for weight design axis & instances.
 */
export function buildStatTableBytes(
  axis: VariableAxisSpec,
  values: Array<{ value: number; nameID: number; elidable?: boolean }>
): Uint8Array {
  const headerSize = 20;
  const axisRecordSize = 8;
  const designAxesOffset = headerSize;
  const offsetToAxisValueOffsets = designAxesOffset + axisRecordSize;
  const axisValueOffsetsBytes = values.length * 2;
  const axisValueFormat1Size = 12;
  const totalSize = offsetToAxisValueOffsets + axisValueOffsetsBytes + values.length * axisValueFormat1Size;

  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  view.setUint16(0, 1, false); // majorVersion
  view.setUint16(2, 2, false); // minorVersion = 2 (OpenType 1.8.4+)
  view.setUint16(4, axisRecordSize, false);
  view.setUint16(6, 1, false); // designAxisCount = 1
  view.setUint32(8, designAxesOffset, false);
  view.setUint16(12, values.length, false); // axisValueCount
  view.setUint32(14, values.length > 0 ? offsetToAxisValueOffsets : 0, false);
  view.setUint16(18, 2, false); // elidedFallbackNameID = Regular (2)

  writeTag(view, designAxesOffset, axis.tag);
  view.setUint16(designAxesOffset + 4, axis.axisNameID ?? 256, false);
  view.setUint16(designAxesOffset + 6, 0, false); // axisOrdering = 0

  let tableCursor = axisValueOffsetsBytes;
  for (let i = 0; i < values.length; i++) {
    view.setUint16(offsetToAxisValueOffsets + i * 2, tableCursor, false);
    const absOff = offsetToAxisValueOffsets + tableCursor;
    view.setUint16(absOff, 1, false); // format 1
    view.setUint16(absOff + 2, 0, false); // axisIndex 0
    view.setUint16(absOff + 4, values[i].elidable ? 0x0002 : 0x0000, false);
    view.setUint16(absOff + 6, values[i].nameID, false);
    view.setInt32(absOff + 8, toFixed1616(values[i].value), false);
    tableCursor += axisValueFormat1Size;
  }

  return out;
}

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
 * Build OpenType `STAT` table v1.2 for arbitrary number of design axes and value records.
 */
export function buildMultiAxisStatTableBytes(
  axes: VariableAxisSpec[],
  values: Array<{ axisIndex: number; value: number; nameID: number; elidable?: boolean }>
): Uint8Array {
  const headerSize = 20;
  const axisRecordSize = 8;
  const designAxesOffset = headerSize;
  const axisValueOffsetsArrayStart = designAxesOffset + axes.length * axisRecordSize;
  const axisValueOffsetsBytes = values.length * 2;
  const axisValueFormat1Size = 12;
  const totalSize =
    axisValueOffsetsArrayStart + axisValueOffsetsBytes + values.length * axisValueFormat1Size;

  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  view.setUint16(0, 1, false); // majorVersion
  view.setUint16(2, 2, false); // minorVersion = 2
  view.setUint16(4, axisRecordSize, false);
  view.setUint16(6, axes.length, false);
  view.setUint32(8, designAxesOffset, false);
  view.setUint16(12, values.length, false);
  view.setUint32(14, values.length > 0 ? axisValueOffsetsArrayStart : 0, false);
  view.setUint16(18, 2, false); // elidedFallbackNameID = Regular

  for (let i = 0; i < axes.length; i++) {
    const recOff = designAxesOffset + i * axisRecordSize;
    writeTag(view, recOff, axes[i].tag);
    view.setUint16(recOff + 4, axes[i].axisNameID ?? 256 + i, false);
    view.setUint16(recOff + 6, i, false); // axisOrdering
  }

  let tableCursor = axisValueOffsetsBytes;
  for (let i = 0; i < values.length; i++) {
    view.setUint16(axisValueOffsetsArrayStart + i * 2, tableCursor, false);
    const absOff = axisValueOffsetsArrayStart + tableCursor;
    view.setUint16(absOff, 1, false); // format 1
    view.setUint16(absOff + 2, values[i].axisIndex, false);
    view.setUint16(absOff + 4, values[i].elidable ? 0x0002 : 0x0000, false);
    view.setUint16(absOff + 6, values[i].nameID, false);
    view.setInt32(absOff + 8, toFixed1616(values[i].value), false);
    tableCursor += axisValueFormat1Size;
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
