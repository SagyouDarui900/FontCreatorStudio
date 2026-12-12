import * as opentype from 'opentype.js';
import { FontProject, GlyphData } from '../../types';
import { adjustContoursWeight } from '../path';
import { resolveGlyphContoursForTools } from '../glyphCompletion';
import { compileFont } from './compilerCore';
import { extractSfntTableBytes } from './cmapTable';
import { injectSfntTables } from './kernTable';
import { convertOpenTypePathToTrueTypeContours, TrueTypePoint } from './ttfWriter';
import { DEFAULT_UPM } from './constants';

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

export interface VariableFontPrototypeResult {
  buffer: ArrayBuffer;
  axisTag: 'wght';
  minWeight: number;
  defaultWeight: number;
  maxWeight: number;
  variableGlyphCount: number;
  skippedGlyphCount: number;
  warnings: string[];
}

function toFixed1616(val: number): number {
  return Math.round(val * 65536);
}

function toF2Dot14(val: number): number {
  const clamped = Math.max(-2, Math.min(1.99993896484375, val));
  return Math.round(clamped * 16384);
}

function writeTag(view: DataView, offset: number, tag: string): void {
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
function encodePackedDeltas(deltas: number[]): Uint8Array {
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

export interface GvarGlyphDelta {
  glyphIndex: number;
  dx: number[];
  dy: number[];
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

function buildUpdatedNameTable(
  existingBytes: Uint8Array | null,
  additions: Array<{ nameID: number; text: string }>
): Uint8Array {
  const records: Array<{ platformID: number; encodingID: number; languageID: number; nameID: number; bytes: Uint8Array }> = [];
  
  if (existingBytes && existingBytes.length >= 6) {
    const view = new DataView(existingBytes.buffer, existingBytes.byteOffset, existingBytes.byteLength);
    const count = view.getUint16(2, false);
    const stringOffset = view.getUint16(4, false);
    
    let recOffset = 6;
    for (let i = 0; i < count; i++) {
      if (recOffset + 12 > existingBytes.length) break;
      const platformID = view.getUint16(recOffset, false);
      const encodingID = view.getUint16(recOffset + 2, false);
      const languageID = view.getUint16(recOffset + 4, false);
      const nameID = view.getUint16(recOffset + 6, false);
      const length = view.getUint16(recOffset + 8, false);
      const offset = view.getUint16(recOffset + 10, false);
      
      const absStart = stringOffset + offset;
      if (absStart + length <= existingBytes.length) {
        const textBytes = existingBytes.subarray(absStart, absStart + length);
        records.push({ platformID, encodingID, languageID, nameID, bytes: new Uint8Array(textBytes) });
      }
      recOffset += 12;
    }
  }
  
  for (const add of additions) {
    const utf16be = new Uint8Array(add.text.length * 2);
    for (let i = 0; i < add.text.length; i++) {
      const code = add.text.charCodeAt(i);
      utf16be[i * 2] = (code >> 8) & 0xff;
      utf16be[i * 2 + 1] = code & 0xff;
    }
    const existingIdx = records.findIndex(r => r.nameID === add.nameID && r.platformID === 3 && r.encodingID === 1);
    if (existingIdx >= 0) records.splice(existingIdx, 1);
    records.push({ platformID: 3, encodingID: 1, languageID: 0x0409, nameID: add.nameID, bytes: utf16be });
    
    const macAscii = new Uint8Array(add.text.length);
    for (let i = 0; i < add.text.length; i++) {
      macAscii[i] = add.text.charCodeAt(i) & 0xff;
    }
    const existingMacIdx = records.findIndex(r => r.nameID === add.nameID && r.platformID === 1 && r.encodingID === 0);
    if (existingMacIdx >= 0) records.splice(existingMacIdx, 1);
    records.push({ platformID: 1, encodingID: 0, languageID: 0, nameID: add.nameID, bytes: macAscii });
  }
  
  records.sort((a, b) => {
    if (a.platformID !== b.platformID) return a.platformID - b.platformID;
    if (a.encodingID !== b.encodingID) return a.encodingID - b.encodingID;
    if (a.languageID !== b.languageID) return a.languageID - b.languageID;
    return a.nameID - b.nameID;
  });
  
  const numRecords = records.length;
  const headerSize = 6;
  const recordSize = 12;
  const stringOffset = headerSize + numRecords * recordSize;
  
  let totalStringLength = 0;
  for (const r of records) {
    if (r.bytes.length > 0xffff) {
      throw new Error('name テーブルの文字列レコード長が 64KB を超えています');
    }
    totalStringLength += (r.bytes.length + 1) & ~1;
  }
  if (stringOffset > 0xffff || totalStringLength > 0xffff) {
    throw new Error('name テーブルのオフセットが 16-bit 上限を超えています');
  }

  const out = new Uint8Array(stringOffset + totalStringLength);
  const view = new DataView(out.buffer);
  
  view.setUint16(0, 0, false); // format = 0
  view.setUint16(2, numRecords, false);
  view.setUint16(4, stringOffset, false);
  
  let curRecOffset = 6;
  let curStrOffset = 0;
  
  for (const r of records) {
    view.setUint16(curRecOffset, r.platformID, false);
    view.setUint16(curRecOffset + 2, r.encodingID, false);
    view.setUint16(curRecOffset + 4, r.languageID, false);
    view.setUint16(curRecOffset + 6, r.nameID, false);
    view.setUint16(curRecOffset + 8, r.bytes.length, false);
    view.setUint16(curRecOffset + 10, curStrOffset, false);
    
    out.set(r.bytes, stringOffset + curStrOffset);
    curStrOffset += (r.bytes.length + 1) & ~1;
    curRecOffset += 12;
  }
  
  return out;
}

function getGlyphPointCountFromTtfBuffer(buffer: ArrayBuffer, gid: number, numGlyphs: number): number | null {
  const locaBytes = extractSfntTableBytes(buffer, 'loca');
  const glyfBytes = extractSfntTableBytes(buffer, 'glyf');
  const headBytes = extractSfntTableBytes(buffer, 'head');
  if (!locaBytes || !glyfBytes || !headBytes || headBytes.length < 52) return null;
  
  const headView = new DataView(headBytes.buffer, headBytes.byteOffset, headBytes.byteLength);
  const indexToLocFormat = headView.getUint16(50, false);
  
  const locaView = new DataView(locaBytes.buffer, locaBytes.byteOffset, locaBytes.byteLength);
  let startOffset = 0;
  let endOffset = 0;
  
  if (indexToLocFormat === 0) {
    if ((gid + 1) * 2 > locaBytes.length) return null;
    startOffset = locaView.getUint16(gid * 2, false) * 2;
    endOffset = locaView.getUint16((gid + 1) * 2, false) * 2;
  } else {
    if ((gid + 1) * 4 > locaBytes.length) return null;
    startOffset = locaView.getUint32(gid * 4, false);
    endOffset = locaView.getUint32((gid + 1) * 4, false);
  }
  
  if (startOffset === endOffset || startOffset >= glyfBytes.length) return 0;
  
  const glyfView = new DataView(glyfBytes.buffer, glyfBytes.byteOffset + startOffset, endOffset - startOffset);
  if (glyfView.byteLength < 10) return null;
  const numberOfContours = glyfView.getInt16(0, false);
  if (numberOfContours === 0) return 0;
  if (numberOfContours < 0) return null;
  
  const endPtsOffset = 10;
  if (endPtsOffset + numberOfContours * 2 > glyfView.byteLength) return null;
  let maxEndPoint = 0;
  for (let c = 0; c < numberOfContours; c++) {
    const endPt = glyfView.getUint16(endPtsOffset + c * 2, false);
    if (endPt > maxEndPoint) maxEndPoint = endPt;
  }
  return maxEndPoint + 1;
}

function flattenTrueTypePoints(contours: TrueTypePoint[][]): TrueTypePoint[] {
  const flat: TrueTypePoint[] = [];
  for (const c of contours) {
    for (const pt of c) flat.push(pt);
  }
  return flat;
}

/**
 * Compile a prototype single-axis (`wght`: Regular 400 -> Bold 700) Variable Font (.ttf)
 * by pairing the project's base TrueType outlines with weight-offset outlines on
 * every glyph whose TrueType point topology matches across both masters.
 */
export function compileVariableFontPrototype(
  project: FontProject,
  options?: { boldWeightDelta?: number; maxWeight?: number; defaultWeight?: number; minWeight?: number }
): VariableFontPrototypeResult {
  const upm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : DEFAULT_UPM;
  const emScale = upm / 1000;
  const boldDelta = (options?.boldWeightDelta ?? 65) * emScale;
  const minWeight = options?.minWeight ?? 400;
  const defaultWeight = options?.defaultWeight ?? 400;
  const maxWeight = options?.maxWeight ?? 700;

  // Base master TTF (without overlap unioning so contour topology remains deterministic)
  const baseCompiled = compileFont(project, {
    format: 'ttf',
    scaleFactor: 1.0,
    mergeOverlaps: false,
    balanceSideBearings: false,
    normalizeWinding: true,
    skipBlobUrl: true,
  });

  // Heavy master glyphs generated via uniform stroke offset
  const boldGlyphs: Record<number, GlyphData> = {};
  for (const [k, g] of Object.entries(project.glyphs || {})) {
    if (!g) continue;
    const contours = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
    if (contours.length === 0) {
      boldGlyphs[Number(k)] = { ...g };
      continue;
    }
    const adjusted = adjustContoursWeight(contours, boldDelta);
    boldGlyphs[Number(k)] = {
      ...g,
      contours: adjusted,
      pixelData: undefined,
      vectorContoursBackup: undefined,
    };
  }
  const boldProject: FontProject = {
    ...project,
    metadata: {
      ...project.metadata,
      styleName: 'Bold',
      usWeightClass: maxWeight,
    },
    glyphs: boldGlyphs,
  };
  const boldCompiled = compileFont(boldProject, {
    format: 'ttf',
    scaleFactor: 1.0,
    mergeOverlaps: false,
    balanceSideBearings: false,
    normalizeWinding: true,
    skipBlobUrl: true,
  });

  const baseNumGlyphs = baseCompiled.font.glyphs.length;
  const boldGlyphByName = new Map<string, opentype.Glyph>();
  for (let i = 0; i < boldCompiled.font.glyphs.length; i++) {
    const g = boldCompiled.font.glyphs.get(i);
    if (g?.name) boldGlyphByName.set(g.name, g);
  }

  const gvarDeltas: GvarGlyphDelta[] = [];
  let variableGlyphCount = 0;
  let skippedGlyphCount = 0;
  const warnings: string[] = [...baseCompiled.warnings];

  for (let gid = 1; gid < baseNumGlyphs; gid++) {
    const gBase = baseCompiled.font.glyphs.get(gid);
    const gBold =
      (gBase.name ? boldGlyphByName.get(gBase.name) : undefined) ??
      (gid < boldCompiled.font.glyphs.length ? boldCompiled.font.glyphs.get(gid) : undefined);
    if (!gBase || !gBold) continue;

    const baseContours = convertOpenTypePathToTrueTypeContours(gBase.path, 0.5);
    if (baseContours.length === 0) continue;
    const boldContours = convertOpenTypePathToTrueTypeContours(gBold.path, 0.5);

    const basePts = flattenTrueTypePoints(baseContours);
    const boldPts = flattenTrueTypePoints(boldContours);

    const encodedPtCount = getGlyphPointCountFromTtfBuffer(baseCompiled.buffer, gid, baseNumGlyphs);
    const vertexCountMatchesGlyf = encodedPtCount === null || basePts.length === encodedPtCount;

    const contoursMatch =
      baseContours.length === boldContours.length &&
      baseContours.every((c, idx) => c.length === boldContours[idx]?.length);

    if (!contoursMatch || basePts.length !== boldPts.length || basePts.length === 0 || !vertexCountMatchesGlyf) {
      skippedGlyphCount++;
      continue;
    }

    // Include 4 TrueType phantom points (LSB, RSB, TSB, BSB) with 0 delta
    const dx: number[] = [];
    const dy: number[] = [];
    for (let p = 0; p < basePts.length; p++) {
      dx.push(Math.round(boldPts[p].x - basePts[p].x));
      dy.push(Math.round(boldPts[p].y - basePts[p].y));
    }
    for (let ph = 0; ph < 4; ph++) {
      dx.push(0);
      dy.push(0);
    }

    gvarDeltas.push({ glyphIndex: gid, dx, dy });
    variableGlyphCount++;
  }

  if (skippedGlyphCount > 0) {
    warnings.push(
      `2次曲線化後の頂点数が異なる ${skippedGlyphCount} 文字はバリアブル補間対象からスキップされました。`
    );
  }

  const wghtAxis: VariableAxisSpec = {
    tag: 'wght',
    minValue: minWeight,
    defaultValue: defaultWeight,
    maxValue: maxWeight,
    axisNameID: 256,
  };
  const fvarBytes = buildFvarTableBytes(
    [wghtAxis],
    [
      { subfamilyNameID: 257, coordinates: [defaultWeight] },
      { subfamilyNameID: 258, coordinates: [maxWeight] },
    ]
  );
  const statBytes = buildStatTableBytes(wghtAxis, [
    { value: defaultWeight, nameID: 257, elidable: true },
    { value: maxWeight, nameID: 258, elidable: false },
  ]);
  const gvarBytes = buildGvarTableBytes(baseNumGlyphs, gvarDeltas);

  // Verify existing head exists before injecting VF tables
  if (!extractSfntTableBytes(baseCompiled.buffer, 'head')) {
    throw new Error('バリアブルフォント生成に必要な head テーブルが見つかりません');
  }

  const existingNameBytes = extractSfntTableBytes(baseCompiled.buffer, 'name');
  const updatedNameBytes = buildUpdatedNameTable(existingNameBytes, [
    { nameID: 256, text: 'Weight' },
    { nameID: 257, text: 'Regular' },
    { nameID: 258, text: 'Bold' },
  ]);

  const vfBuffer = injectSfntTables(baseCompiled.buffer, [
    { tag: 'name', data: updatedNameBytes },
    { tag: 'STAT', data: statBytes },
    { tag: 'fvar', data: fvarBytes },
    { tag: 'gvar', data: gvarBytes },
  ]);

  return {
    buffer: vfBuffer,
    axisTag: 'wght',
    minWeight,
    defaultWeight,
    maxWeight,
    variableGlyphCount,
    skippedGlyphCount,
    warnings,
  };
}
