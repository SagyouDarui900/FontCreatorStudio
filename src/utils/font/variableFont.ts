import * as opentype from 'opentype.js';
import { FontProject, GlyphData, PathContour } from '../../types';
import { adjustContoursWeight, getContoursBoundingBox } from '../path';
import { resolveGlyphContoursForTools } from '../glyphCompletion';
import { compileFont } from './compilerCore';
import { extractSfntTableBytes } from './cmapTable';
import { injectSfntTables } from './kernTable';
import {
  convertMatchedOpenTypePathsToTrueTypeContours,
  convertOpenTypePathToTrueTypeContours,
  rebuildTrueTypeGlyfTablesFromContours,
  TrueTypePoint,
} from './ttfWriter';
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
    for (let idx = records.length - 1; idx >= 0; idx--) {
      const r = records[idx];
      if (
        r.nameID === add.nameID &&
        ((r.platformID === 3 && r.encodingID === 1) || (r.platformID === 1 && r.encodingID === 0))
      ) {
        records.splice(idx, 1);
      }
    }
    records.push({ platformID: 3, encodingID: 1, languageID: 0x0409, nameID: add.nameID, bytes: utf16be });
    
    let isAscii = true;
    for (let i = 0; i < add.text.length; i++) {
      if (add.text.charCodeAt(i) > 0x7f) {
        isAscii = false;
        break;
      }
    }
    if (isAscii) {
      const macAscii = new Uint8Array(add.text.length);
      for (let i = 0; i < add.text.length; i++) {
        macAscii[i] = add.text.charCodeAt(i);
      }
      records.push({ platformID: 1, encodingID: 0, languageID: 0, nameID: add.nameID, bytes: macAscii });
    }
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
 * Density-aware stroke-weight offset for variable font Bold/Heavy master synthesis.
 * Preserves exact contour/node topology while gently tapering extreme positive bolding
 * on high-stroke-count / dense kanji so interior counters stay legible instead of closing up.
 */
export function adjustVariableContoursWeightDensitySafe(
  contours: PathContour[],
  deltaUnits: number
): PathContour[] {
  if (!contours || contours.length === 0 || deltaUnits <= 0 || contours.length < 8) {
    return adjustContoursWeight(contours, deltaUnits);
  }

  const bbox = getContoursBoundingBox(contours);
  const minGlyphDim = Math.min(bbox.width, bbox.height);
  if (!Number.isFinite(minGlyphDim) || minGlyphDim <= 0) {
    return adjustContoursWeight(contours, deltaUnits);
  }

  // Taper positive bolding gradually from 100% at 8 contours down to 65% at >= 22 contours
  const complexityFactor = Math.min(1, Math.max(0, (contours.length - 8) / 14));
  let densityScale = 1 - 0.35 * complexityFactor;

  // Inspect smallest enclosed/inner contour dimensions so fine counters retain breathing room
  let smallestContourSpan = Infinity;
  for (const contour of contours) {
    if (!contour.closed || contour.nodes.length < 3) continue;
    const cBox = getContoursBoundingBox([contour]);
    const span = Math.min(cBox.width, cBox.height);
    if (span > 2 && span < smallestContourSpan) {
      smallestContourSpan = span;
    }
  }
  if (Number.isFinite(smallestContourSpan) && smallestContourSpan < deltaUnits * 3.2) {
    const gapGuardScale = Math.max(0.55, smallestContourSpan / (deltaUnits * 3.2));
    densityScale = Math.min(densityScale, gapGuardScale);
  }

  const safeDelta = Math.round(deltaUnits * Math.max(0.55, densityScale) * 100) / 100;
  return adjustContoursWeight(contours, safeDelta);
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

  // Heavy master glyphs generated via density-aware uniform stroke offset
  const boldGlyphs: Record<number, GlyphData> = {};
  for (const [k, g] of Object.entries(project.glyphs || {})) {
    if (!g) continue;
    const contours = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
    if (contours.length === 0) {
      boldGlyphs[Number(k)] = { ...g };
      continue;
    }
    const adjusted = adjustVariableContoursWeightDensitySafe(contours, boldDelta);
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
  const matchedBaseContoursByGid: TrueTypePoint[][][] = [];
  const glyphNames: string[] = [];
  let needsGlyfRebuild = false;
  let variableGlyphCount = 0;
  let skippedGlyphCount = 0;
  const warnings: string[] = [...baseCompiled.warnings];

  for (let gid = 0; gid < baseNumGlyphs; gid++) {
    const gBase = baseCompiled.font.glyphs.get(gid);
    glyphNames.push(gBase?.name || `gid_${gid}`);
    const defaultBaseContours = convertOpenTypePathToTrueTypeContours(gBase?.path, 0.5);
    matchedBaseContoursByGid.push(defaultBaseContours);

    if (gid === 0 || !gBase || defaultBaseContours.length === 0) continue;

    const gBold =
      (gBase.name ? boldGlyphByName.get(gBase.name) : undefined) ??
      (gid < boldCompiled.font.glyphs.length ? boldCompiled.font.glyphs.get(gid) : undefined);
    if (!gBold) continue;

    // Use shared-parameter De Casteljau sampling so cubic->quadratic subdivision matches 1-to-1
    const matched = convertMatchedOpenTypePathsToTrueTypeContours([gBase.path, gBold.path], 0.5);
    let baseContours: TrueTypePoint[][];
    let boldContours: TrueTypePoint[][];
    if (matched && matched.length === 2 && matched[0].length > 0) {
      baseContours = matched[0];
      boldContours = matched[1];
      const defLen = flattenTrueTypePoints(defaultBaseContours).length;
      const newLen = flattenTrueTypePoints(baseContours).length;
      if (newLen !== defLen) {
        matchedBaseContoursByGid[gid] = baseContours;
        needsGlyfRebuild = true;
      }
    } else {
      baseContours = defaultBaseContours;
      boldContours = convertOpenTypePathToTrueTypeContours(gBold.path, 0.5);
    }

    const basePts = flattenTrueTypePoints(baseContours);
    const boldPts = flattenTrueTypePoints(boldContours);

    const contoursMatch =
      baseContours.length === boldContours.length &&
      baseContours.every((c, idx) => c.length === boldContours[idx]?.length);

    if (!contoursMatch || basePts.length !== boldPts.length || basePts.length === 0) {
      skippedGlyphCount++;
      continue;
    }

    if (!needsGlyfRebuild) {
      const encodedPtCount = getGlyphPointCountFromTtfBuffer(baseCompiled.buffer, gid, baseNumGlyphs);
      if (encodedPtCount !== null && basePts.length !== encodedPtCount) {
        matchedBaseContoursByGid[gid] = baseContours;
        needsGlyfRebuild = true;
      }
    }

    // Include 4 TrueType phantom points (LSB, RSB, TSB, BSB); phantom point 1 carries advanceWidth delta
    const dx: number[] = [];
    const dy: number[] = [];
    for (let p = 0; p < basePts.length; p++) {
      dx.push(Math.round(boldPts[p].x - basePts[p].x));
      dy.push(Math.round(boldPts[p].y - basePts[p].y));
    }
    const baseAdv = gBase.advanceWidth ?? 0;
    const advDelta = Math.round((gBold.advanceWidth ?? baseAdv) - baseAdv);
    for (let ph = 0; ph < 4; ph++) {
      dx.push(ph === 1 ? advDelta : 0);
      dy.push(0);
    }

    gvarDeltas.push({ glyphIndex: gid, dx, dy });
    variableGlyphCount++;
  }

  const baseBufferForVf = needsGlyfRebuild
    ? rebuildTrueTypeGlyfTablesFromContours(baseCompiled.buffer, matchedBaseContoursByGid, glyphNames)
    : baseCompiled.buffer;

  if (skippedGlyphCount > 0) {
    warnings.push(
      `輪郭構造が異なる ${skippedGlyphCount} 文字はバリアブル補間対象からスキップされました。`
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
  if (!extractSfntTableBytes(baseBufferForVf, 'head')) {
    throw new Error('バリアブルフォント生成に必要な head テーブルが見つかりません');
  }

  const existingNameBytes = extractSfntTableBytes(baseBufferForVf, 'name');
  const updatedNameBytes = buildUpdatedNameTable(existingNameBytes, [
    { nameID: 256, text: 'Weight' },
    { nameID: 257, text: 'Regular' },
    { nameID: 258, text: 'Bold' },
  ]);

  const vfBuffer = injectSfntTables(baseBufferForVf, [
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

// ============================================================================
// Multi-Axis Variable Font (wght, wdth, slnt, opsz) with gvar, HVAR, fvar, STAT
// ============================================================================

export type VariableAxisTag = 'wght' | 'wdth' | 'slnt' | 'opsz';

export interface MultiAxisConfigItem {
  tag: VariableAxisTag;
  enabled: boolean;
  minValue: number;
  defaultValue: number;
  maxValue: number;
  /** Weight thickness delta at max (for wght) or stroke adjustment (for opsz). */
  weightDelta?: number;
}

export interface MultiAxisVariableOptions {
  axes: MultiAxisConfigItem[];
  masterProjects?: Partial<Record<'wghtMax' | 'wdthMin' | 'wdthMax' | 'slntExtreme' | 'opszExtreme', FontProject>>;
}

export interface MultiAxisCompatibilityReport {
  totalGlyphs: number;
  compatibleGlyphs: number;
  skippedGlyphs: number;
  issues: string[];
}

export interface MultiAxisVariableFontResult {
  buffer: ArrayBuffer;
  axes: VariableAxisSpec[];
  tupleCount: number;
  variableGlyphCount: number;
  skippedGlyphCount: number;
  warnings: string[];
}

const AXIS_DEFAULT_NAMES: Record<
  VariableAxisTag,
  { name: string; defaultLabel: string; minLabel: string; maxLabel: string }
> = {
  wght: { name: 'Weight', defaultLabel: 'Regular', minLabel: 'Light', maxLabel: 'Bold' },
  wdth: { name: 'Width', defaultLabel: 'Normal', minLabel: 'Condensed', maxLabel: 'Expanded' },
  slnt: { name: 'Slant', defaultLabel: 'Upright', minLabel: 'Italic', maxLabel: 'Oblique' },
  opsz: { name: 'Optical Size', defaultLabel: 'Default', minLabel: 'Caption', maxLabel: 'Display' },
};

/**
 * Transform TrueType quadratic contours horizontally (width scale around origin X)
 * and/or apply italic shear around baseline Y=0 in font space.
 * Affine transformations preserve exact point count and curve continuity.
 */
function transformTrueTypePointsAffine(
  contours: TrueTypePoint[][],
  scaleX: number,
  slantDeg: number,
  centerX: number = 0
): TrueTypePoint[][] {
  const clampedSlant = Math.max(-60, Math.min(60, Number.isFinite(slantDeg) ? slantDeg : 0));
  const shear = Math.tan((-clampedSlant * Math.PI) / 180);
  return contours.map((c) =>
    c.map((pt) => ({
      x: Math.round(centerX + (pt.x - centerX) * scaleX + pt.y * shear),
      y: pt.y,
      onCurve: pt.onCurve,
    }))
  );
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

/**
 * Inspect glyph outline compatibility between base project and optional external/cloned master projects.
 */
export function analyzeMultiAxisCompatibility(
  project: FontProject,
  masterProjects?: Partial<Record<string, FontProject>>
): MultiAxisCompatibilityReport {
  const glyphs = Object.values(project.glyphs || {}).filter(
    (g) => g && resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings).length > 0
  );
  const issues: string[] = [];
  let compatibleGlyphs = 0;
  let skippedGlyphs = 0;

  const masterEntries = Object.entries(masterProjects || {}).filter(([, p]) => Boolean(p)) as Array<
    [string, FontProject]
  >;

  for (const g of glyphs) {
    const baseContours = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
    let glyphOk = true;
    for (const [masterKey, masterProj] of masterEntries) {
      const mg = masterProj.glyphs?.[g.unicode];
      if (!mg) continue;
      const mContours = resolveGlyphContoursForTools(
        mg,
        masterProj.metadata,
        masterProj.pixelFontSettings
      );
      if (mContours.length !== baseContours.length) {
        glyphOk = false;
        if (issues.length < 10) {
          issues.push(`「${g.char}」(${masterKey}): 輪郭本数が不一致 (${baseContours.length} vs ${mContours.length})`);
        }
        break;
      }
      for (let i = 0; i < baseContours.length; i++) {
        if ((baseContours[i].nodes?.length ?? 0) !== (mContours[i].nodes?.length ?? 0)) {
          glyphOk = false;
          if (issues.length < 10) {
            issues.push(
              `「${g.char}」(${masterKey}): 輪郭${i + 1}のノード数が不一致 (${baseContours[i].nodes.length} vs ${mContours[i].nodes.length})`
            );
          }
          break;
        }
      }
      if (!glyphOk) break;
    }
    if (glyphOk) compatibleGlyphs++;
    else skippedGlyphs++;
  }

  return {
    totalGlyphs: glyphs.length,
    compatibleGlyphs,
    skippedGlyphs,
    issues,
  };
}

/**
 * Compile a multi-axis OpenType Variable Font (.ttf) supporting any combination of
 * `wght` (Weight), `wdth` (Width), `slnt` (Slant), and `opsz` (Optical Size),
 * generating `fvar`, `STAT`, `gvar`, `HVAR`, and updated `name` tables.
 */
export function compileMultiAxisVariableFont(
  project: FontProject,
  options: MultiAxisVariableOptions
): MultiAxisVariableFontResult {
  const activeConfigs = options.axes.filter(
    (a) => a.enabled && Number.isFinite(a.minValue) && Number.isFinite(a.maxValue) && a.minValue < a.maxValue
  );
  if (activeConfigs.length === 0) {
    throw new Error('有効なバリエーション軸が少なくとも1つ必要です。');
  }

  const upm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : DEFAULT_UPM;
  const emScale = upm / 1000;

  const baseCompiled = compileFont(project, {
    format: 'ttf',
    scaleFactor: 1.0,
    mergeOverlaps: false,
    balanceSideBearings: false,
    normalizeWinding: true,
    skipBlobUrl: true,
  });

  if (!extractSfntTableBytes(baseCompiled.buffer, 'head')) {
    throw new Error('バリアブルフォント生成に必要な head テーブルが見つかりません');
  }

  const baseNumGlyphs = baseCompiled.font.glyphs.length;
  const warnings: string[] = [...baseCompiled.warnings];
  const baseTtContoursCache = new Map<number, TrueTypePoint[][]>();
  const encodedPtCountCache = new Map<number, number | null>();

  for (let gid = 0; gid < baseNumGlyphs; gid++) {
    const gBase = baseCompiled.font.glyphs.get(gid);
    baseTtContoursCache.set(gid, convertOpenTypePathToTrueTypeContours(gBase?.path, 0.5));
    encodedPtCountCache.set(gid, getGlyphPointCountFromTtfBuffer(baseCompiled.buffer, gid, baseNumGlyphs));
  }

  const compileWeightMaster = (deltaUnits: number, label: string, weightVal: number) => {
    const glyphs: Record<number, GlyphData> = {};
    for (const [k, g] of Object.entries(project.glyphs || {})) {
      if (!g) continue;
      const contours = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
      if (contours.length === 0) {
        glyphs[Number(k)] = { ...g };
        continue;
      }
      glyphs[Number(k)] = {
        ...g,
        contours: adjustVariableContoursWeightDensitySafe(contours, deltaUnits),
        pixelData: undefined,
        vectorContoursBackup: undefined,
      };
    }
    const proj: FontProject = {
      ...project,
      metadata: { ...project.metadata, styleName: label, usWeightClass: Math.round(weightVal) },
      glyphs,
    };
    return compileFont(proj, {
      format: 'ttf',
      scaleFactor: 1.0,
      mergeOverlaps: false,
      balanceSideBearings: false,
      normalizeWinding: true,
      skipBlobUrl: true,
    });
  };

  // Helper to resolve external master compiled font when supplied
  const externalCompiledMap = new Map<string, ReturnType<typeof compileFont>>();
  if (options.masterProjects) {
    for (const [key, mProj] of Object.entries(options.masterProjects)) {
      if (!mProj) continue;
      externalCompiledMap.set(
        key,
        compileFont(mProj, {
          format: 'ttf',
          scaleFactor: 1.0,
          mergeOverlaps: false,
          balanceSideBearings: false,
          normalizeWinding: true,
          skipBlobUrl: true,
        })
      );
    }
  }

  let nextNameID = 256;
  const nameAdditions: Array<{ nameID: number; text: string }> = [];
  const fvarAxes: VariableAxisSpec[] = [];
  const statValues: Array<{ axisIndex: number; value: number; nameID: number; elidable?: boolean }> = [];

  interface AxisExtremeTupleSpec {
    axisIndex: number;
    peakCoord: number; // -1.0 or +1.0
    region: { startCoord: number; peakCoord: number; endCoord: number };
    /** Compiled master font when this tuple derives deltas from another font outline rather than affine shear/scale. */
    compiledMaster?: ReturnType<typeof compileFont>;
    getGlyphDelta: (
      gid: number,
      baseContours: TrueTypePoint[][],
      baseAdv: number,
      matchedTargets?: Map<ReturnType<typeof compileFont>, TrueTypePoint[][]>
    ) => {
      dx: number[];
      dy: number[];
      advDelta: number;
      compatible: boolean;
    };
  }

  const tupleSpecs: AxisExtremeTupleSpec[] = [];
  const targetGlyphMapCache = new Map<
    ReturnType<typeof compileFont>,
    Map<string, opentype.Glyph>
  >();
  const getTargetGlyphByNameMap = (compiled: ReturnType<typeof compileFont>) => {
    let map = targetGlyphMapCache.get(compiled);
    if (!map) {
      map = new Map<string, opentype.Glyph>();
      for (let i = 0; i < compiled.font.glyphs.length; i++) {
        const g = compiled.font.glyphs.get(i);
        if (g?.name) map.set(g.name, g);
      }
      targetGlyphMapCache.set(compiled, map);
    }
    return map;
  };

  const matchedBaseOverrides = new Map<number, TrueTypePoint[][]>();
  const glyphNamesMulti: string[] = [];
  for (let gid = 0; gid < baseNumGlyphs; gid++) {
    glyphNamesMulti.push(baseCompiled.font.glyphs.get(gid)?.name || `gid_${gid}`);
  }

  const getTargetGlyphForBase = (targetCompiled: ReturnType<typeof compileFont>, gid: number) => {
    const gBase = baseCompiled.font.glyphs.get(gid);
    return (
      (gBase?.name ? getTargetGlyphByNameMap(targetCompiled).get(gBase.name) : undefined) ??
      (gid < targetCompiled.font.glyphs.length ? targetCompiled.font.glyphs.get(gid) : undefined)
    );
  };

  const extractCompatibleDeltasFromCompiled = (
    targetCompiled: ReturnType<typeof compileFont>,
    gid: number,
    baseContours: TrueTypePoint[][],
    baseAdv: number,
    matchedTargets?: Map<ReturnType<typeof compileFont>, TrueTypePoint[][]>
  ) => {
    const gBase = baseCompiled.font.glyphs.get(gid);
    const gTarget = getTargetGlyphForBase(targetCompiled, gid);

    if (!gBase || !gTarget) return { dx: [], dy: [], advDelta: 0, compatible: false };

    const targetContours =
      matchedTargets?.get(targetCompiled) ?? convertOpenTypePathToTrueTypeContours(gTarget.path, 0.5);

    const basePts = flattenTrueTypePoints(baseContours);
    const targetPts = flattenTrueTypePoints(targetContours);
    const contoursMatch =
      baseContours.length === targetContours.length &&
      baseContours.every((c, idx) => c.length === targetContours[idx]?.length);
    if (!contoursMatch || basePts.length !== targetPts.length || basePts.length === 0) {
      return { dx: [], dy: [], advDelta: 0, compatible: false };
    }
    const dx: number[] = [];
    const dy: number[] = [];
    for (let p = 0; p < basePts.length; p++) {
      dx.push(Math.round(targetPts[p].x - basePts[p].x));
      dy.push(Math.round(targetPts[p].y - basePts[p].y));
    }
    const advDelta = Math.round((gTarget.advanceWidth ?? baseAdv) - baseAdv);
    for (let ph = 0; ph < 4; ph++) {
      // Phantom point 1 is right side bearing / advanceWidth endpoint in gvar
      dx.push(ph === 1 ? advDelta : 0);
      dy.push(0);
    }
    return { dx, dy, advDelta, compatible: true };
  };

  for (let axisIdx = 0; axisIdx < activeConfigs.length; axisIdx++) {
    const cfg = activeConfigs[axisIdx];
    const axisNameID = nextNameID++;
    const metaNames = AXIS_DEFAULT_NAMES[cfg.tag];
    nameAdditions.push({ nameID: axisNameID, text: metaNames.name });

    fvarAxes.push({
      tag: cfg.tag,
      minValue: cfg.minValue,
      defaultValue: cfg.defaultValue,
      maxValue: cfg.maxValue,
      axisNameID,
    });

    const defValNameID = nextNameID++;
    nameAdditions.push({ nameID: defValNameID, text: metaNames.defaultLabel });
    statValues.push({ axisIndex: axisIdx, value: cfg.defaultValue, nameID: defValNameID, elidable: true });

    if (cfg.tag === 'wght') {
      if (cfg.maxValue > cfg.defaultValue) {
        const boldNameID = nextNameID++;
        nameAdditions.push({ nameID: boldNameID, text: 'Bold' });
        statValues.push({ axisIndex: axisIdx, value: cfg.maxValue, nameID: boldNameID });

        const boldDeltaUnits = (cfg.weightDelta ?? 65) * emScale;
        const compiledMax = externalCompiledMap.get('wghtMax') ?? compileWeightMaster(boldDeltaUnits, 'Bold', cfg.maxValue);
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: 1.0,
          region: { startCoord: 0, peakCoord: 1.0, endCoord: 1.0 },
          compiledMaster: compiledMax,
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) =>
            extractCompatibleDeltasFromCompiled(compiledMax, gid, baseContours, baseAdv, matchedTargets),
        });
      }
      if (cfg.minValue < cfg.defaultValue) {
        const lightNameID = nextNameID++;
        nameAdditions.push({ nameID: lightNameID, text: 'Light' });
        statValues.push({ axisIndex: axisIdx, value: cfg.minValue, nameID: lightNameID });

        const ratio = (cfg.defaultValue - cfg.minValue) / Math.max(100, cfg.maxValue - cfg.defaultValue || 300);
        const lightDeltaUnits = -((cfg.weightDelta ?? 65) * 0.45 * Math.min(1.5, Math.max(0.4, ratio))) * emScale;
        const compiledMin = compileWeightMaster(lightDeltaUnits, 'Light', cfg.minValue);
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: -1.0,
          region: { startCoord: -1.0, peakCoord: -1.0, endCoord: 0 },
          compiledMaster: compiledMin,
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) =>
            extractCompatibleDeltasFromCompiled(compiledMin, gid, baseContours, baseAdv, matchedTargets),
        });
      }
    } else if (cfg.tag === 'wdth') {
      if (cfg.minValue < cfg.defaultValue) {
        const condNameID = nextNameID++;
        nameAdditions.push({ nameID: condNameID, text: 'Condensed' });
        statValues.push({ axisIndex: axisIdx, value: cfg.minValue, nameID: condNameID });

        const extCond = externalCompiledMap.get('wdthMin');
        const scaleX = cfg.minValue / Math.max(1, cfg.defaultValue);
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: -1.0,
          region: { startCoord: -1.0, peakCoord: -1.0, endCoord: 0 },
          ...(extCond ? { compiledMaster: extCond } : {}),
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) => {
            if (extCond) {
              return extractCompatibleDeltasFromCompiled(extCond, gid, baseContours, baseAdv, matchedTargets);
            }
            const basePts = flattenTrueTypePoints(baseContours);
            const transformedPts = flattenTrueTypePoints(transformTrueTypePointsAffine(baseContours, scaleX, 0, 0));
            const advDelta = Math.round(baseAdv * (scaleX - 1));
            const dx = transformedPts.map((pt, i) => Math.round(pt.x - basePts[i].x)).concat([0, advDelta, 0, 0]);
            const dy = transformedPts.map((pt, i) => Math.round(pt.y - basePts[i].y)).concat([0, 0, 0, 0]);
            return { dx, dy, advDelta, compatible: basePts.length > 0 };
          },
        });
      }
      if (cfg.maxValue > cfg.defaultValue) {
        const expNameID = nextNameID++;
        nameAdditions.push({ nameID: expNameID, text: 'Expanded' });
        statValues.push({ axisIndex: axisIdx, value: cfg.maxValue, nameID: expNameID });

        const extExp = externalCompiledMap.get('wdthMax');
        const scaleX = cfg.maxValue / Math.max(1, cfg.defaultValue);
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: 1.0,
          region: { startCoord: 0, peakCoord: 1.0, endCoord: 1.0 },
          ...(extExp ? { compiledMaster: extExp } : {}),
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) => {
            if (extExp) {
              return extractCompatibleDeltasFromCompiled(extExp, gid, baseContours, baseAdv, matchedTargets);
            }
            const basePts = flattenTrueTypePoints(baseContours);
            const transformedPts = flattenTrueTypePoints(transformTrueTypePointsAffine(baseContours, scaleX, 0, 0));
            const advDelta = Math.round(baseAdv * (scaleX - 1));
            const dx = transformedPts.map((pt, i) => Math.round(pt.x - basePts[i].x)).concat([0, advDelta, 0, 0]);
            const dy = transformedPts.map((pt, i) => Math.round(pt.y - basePts[i].y)).concat([0, 0, 0, 0]);
            return { dx, dy, advDelta, compatible: basePts.length > 0 };
          },
        });
      }
    } else if (cfg.tag === 'slnt') {
      const extSlnt = externalCompiledMap.get('slntExtreme');
      const hasMin = cfg.minValue < cfg.defaultValue;
      const hasMax = cfg.maxValue > cfg.defaultValue;
      const extremeIsMin = Math.abs(cfg.minValue - cfg.defaultValue) >= Math.abs(cfg.maxValue - cfg.defaultValue);

      if (hasMin) {
        const slntMinNameID = nextNameID++;
        nameAdditions.push({ nameID: slntMinNameID, text: metaNames.minLabel });
        statValues.push({ axisIndex: axisIdx, value: cfg.minValue, nameID: slntMinNameID });
        const angleDelta = cfg.minValue - cfg.defaultValue;
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: -1.0,
          region: { startCoord: -1.0, peakCoord: -1.0, endCoord: 0 },
          ...(extSlnt && extremeIsMin ? { compiledMaster: extSlnt } : {}),
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) => {
            if (extSlnt && extremeIsMin) {
              return extractCompatibleDeltasFromCompiled(extSlnt, gid, baseContours, baseAdv, matchedTargets);
            }
            const basePts = flattenTrueTypePoints(baseContours);
            const transformedPts = flattenTrueTypePoints(
              transformTrueTypePointsAffine(baseContours, 1.0, angleDelta, 0)
            );
            const dx = transformedPts.map((pt, i) => Math.round(pt.x - basePts[i].x)).concat([0, 0, 0, 0]);
            const dy = transformedPts.map((pt, i) => Math.round(pt.y - basePts[i].y)).concat([0, 0, 0, 0]);
            return { dx, dy, advDelta: 0, compatible: basePts.length > 0 };
          },
        });
      }
      if (hasMax) {
        const slntMaxNameID = nextNameID++;
        nameAdditions.push({ nameID: slntMaxNameID, text: metaNames.maxLabel });
        statValues.push({ axisIndex: axisIdx, value: cfg.maxValue, nameID: slntMaxNameID });
        const angleDelta = cfg.maxValue - cfg.defaultValue;
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: 1.0,
          region: { startCoord: 0, peakCoord: 1.0, endCoord: 1.0 },
          ...(extSlnt && !extremeIsMin ? { compiledMaster: extSlnt } : {}),
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) => {
            if (extSlnt && !extremeIsMin) {
              return extractCompatibleDeltasFromCompiled(extSlnt, gid, baseContours, baseAdv, matchedTargets);
            }
            const basePts = flattenTrueTypePoints(baseContours);
            const transformedPts = flattenTrueTypePoints(
              transformTrueTypePointsAffine(baseContours, 1.0, angleDelta, 0)
            );
            const dx = transformedPts.map((pt, i) => Math.round(pt.x - basePts[i].x)).concat([0, 0, 0, 0]);
            const dy = transformedPts.map((pt, i) => Math.round(pt.y - basePts[i].y)).concat([0, 0, 0, 0]);
            return { dx, dy, advDelta: 0, compatible: basePts.length > 0 };
          },
        });
      }
    } else if (cfg.tag === 'opsz') {
      if (cfg.maxValue > cfg.defaultValue) {
        const dispNameID = nextNameID++;
        nameAdditions.push({ nameID: dispNameID, text: 'Display' });
        statValues.push({ axisIndex: axisIdx, value: cfg.maxValue, nameID: dispNameID });
        const extOpsz = externalCompiledMap.get('opszExtreme');
        const compiledOpsz = extOpsz ?? compileWeightMaster(-12 * emScale, 'Display', project.metadata.usWeightClass || 400);
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: 1.0,
          region: { startCoord: 0, peakCoord: 1.0, endCoord: 1.0 },
          compiledMaster: compiledOpsz,
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) =>
            extractCompatibleDeltasFromCompiled(compiledOpsz, gid, baseContours, baseAdv, matchedTargets),
        });
      }
      if (cfg.minValue < cfg.defaultValue) {
        const capNameID = nextNameID++;
        nameAdditions.push({ nameID: capNameID, text: 'Caption' });
        statValues.push({ axisIndex: axisIdx, value: cfg.minValue, nameID: capNameID });
        const compiledCap = compileWeightMaster(10 * emScale, 'Caption', project.metadata.usWeightClass || 400);
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: -1.0,
          region: { startCoord: -1.0, peakCoord: -1.0, endCoord: 0 },
          compiledMaster: compiledCap,
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) =>
            extractCompatibleDeltasFromCompiled(compiledCap, gid, baseContours, baseAdv, matchedTargets),
        });
      }
    }
  }

  const axisCount = fvarAxes.length;
  const sharedTuples: number[][] = tupleSpecs.map((ts) => {
    const t = new Array<number>(axisCount).fill(0);
    t[ts.axisIndex] = ts.peakCoord;
    return t;
  });

  const hvarRegions: Array<Array<{ startCoord: number; peakCoord: number; endCoord: number }>> = tupleSpecs.map(
    (ts) => {
      const reg = Array.from({ length: axisCount }, () => ({ startCoord: 0, peakCoord: 0, endCoord: 0 }));
      reg[ts.axisIndex] = ts.region;
      return reg;
    }
  );

  const glyphTupleDeltas = new Map<number, Array<{ tupleIndex: number; dx: number[]; dy: number[] }>>();
  const hvarAdvanceDeltas: number[][] = Array.from({ length: baseNumGlyphs }, () =>
    new Array<number>(tupleSpecs.length).fill(0)
  );

  let variableGlyphCount = 0;
  let skippedGlyphCount = 0;

  for (let gid = 1; gid < baseNumGlyphs; gid++) {
    const gBase = baseCompiled.font.glyphs.get(gid);
    const defaultBaseContours = baseTtContoursCache.get(gid) || [];
    if (!gBase || defaultBaseContours.length === 0) continue;
    const baseAdv = gBase.advanceWidth ?? upm;
    const encodedCount = encodedPtCountCache.get(gid);

    // Collect all compiled masters whose path topology matches gBase.path so every axis
    // shares the exact same De Casteljau cubic-to-quadratic subdivision in a single pass.
    const uniqueMasters: Array<ReturnType<typeof compileFont>> = [];
    const seenMasters = new Set<ReturnType<typeof compileFont>>();
    for (const ts of tupleSpecs) {
      if (!ts.compiledMaster || seenMasters.has(ts.compiledMaster)) continue;
      seenMasters.add(ts.compiledMaster);
      const gt = getTargetGlyphForBase(ts.compiledMaster, gid);
      if (!gt?.path?.commands?.length) continue;
      const baseCmds = gBase.path?.commands || [];
      if (
        gt.path.commands.length === baseCmds.length &&
        gt.path.commands.every((cmd, idx) => cmd.type === baseCmds[idx]?.type)
      ) {
        uniqueMasters.push(ts.compiledMaster);
      }
    }

    let effectiveBaseContours = defaultBaseContours;
    const matchedTargets = new Map<ReturnType<typeof compileFont>, TrueTypePoint[][]>();
    if (uniqueMasters.length > 0) {
      const matched = convertMatchedOpenTypePathsToTrueTypeContours(
        [gBase.path, ...uniqueMasters.map((cm) => getTargetGlyphForBase(cm, gid)?.path)],
        0.5
      );
      if (matched && matched.length === uniqueMasters.length + 1 && matched[0].length > 0) {
        effectiveBaseContours = matched[0];
        for (let m = 0; m < uniqueMasters.length; m++) {
          matchedTargets.set(uniqueMasters[m], matched[m + 1]);
        }
        const matchedFlatCount = flattenTrueTypePoints(effectiveBaseContours).length;
        if (
          matchedFlatCount !== flattenTrueTypePoints(defaultBaseContours).length ||
          (encodedCount !== null && encodedCount !== undefined && matchedFlatCount !== encodedCount)
        ) {
          matchedBaseOverrides.set(gid, effectiveBaseContours);
          baseTtContoursCache.set(gid, effectiveBaseContours);
        }
      }
    }

    // If base glyf wasn't rebuilt for this glyph and encoded count disagrees, skip safely
    const finalBaseCount = flattenTrueTypePoints(effectiveBaseContours).length;
    if (
      !matchedBaseOverrides.has(gid) &&
      encodedCount !== null &&
      encodedCount !== undefined &&
      encodedCount !== finalBaseCount
    ) {
      skippedGlyphCount++;
      continue;
    }

    const entriesForGlyph: Array<{ tupleIndex: number; dx: number[]; dy: number[] }> = [];
    let anyIncompatible = false;

    for (let tIdx = 0; tIdx < tupleSpecs.length; tIdx++) {
      const res = tupleSpecs[tIdx].getGlyphDelta(gid, effectiveBaseContours, baseAdv, matchedTargets);
      if (!res.compatible) {
        anyIncompatible = true;
        continue;
      }
      entriesForGlyph.push({ tupleIndex: tIdx, dx: res.dx, dy: res.dy });
      hvarAdvanceDeltas[gid][tIdx] = res.advDelta;
    }

    if (entriesForGlyph.length > 0) {
      glyphTupleDeltas.set(gid, entriesForGlyph);
      variableGlyphCount++;
    } else if (anyIncompatible) {
      skippedGlyphCount++;
    }
  }

  if (skippedGlyphCount > 0) {
    warnings.push(
      `頂点構造が一致しない ${skippedGlyphCount} 文字は一部軸のバリアブル補間から除外されました。`
    );
  }

  // Named instances: Regular + 1 extreme per active axis
  const defaultCoords = fvarAxes.map((a) => a.defaultValue);
  const regInstNameID = nextNameID++;
  nameAdditions.push({ nameID: regInstNameID, text: 'Regular' });
  const instances: VariableInstanceSpec[] = [
    { subfamilyNameID: regInstNameID, coordinates: defaultCoords },
  ];
  for (let aIdx = 0; aIdx < fvarAxes.length; aIdx++) {
    const ax = fvarAxes[aIdx];
    const extremeVal = Math.abs(ax.maxValue - ax.defaultValue) >= Math.abs(ax.minValue - ax.defaultValue)
      ? ax.maxValue
      : ax.minValue;
    if (extremeVal !== ax.defaultValue) {
      const coords = [...defaultCoords];
      coords[aIdx] = extremeVal;
      const instNameID = nextNameID++;
      nameAdditions.push({ nameID: instNameID, text: `${AXIS_DEFAULT_NAMES[ax.tag as VariableAxisTag].name} ${extremeVal}` });
      instances.push({ subfamilyNameID: instNameID, coordinates: coords });
    }
  }

  const fvarBytes = buildFvarTableBytes(fvarAxes, instances);
  const statBytes = buildMultiAxisStatTableBytes(fvarAxes, statValues);
  const gvarBytes = buildMultiAxisGvarTableBytes(baseNumGlyphs, axisCount, sharedTuples, glyphTupleDeltas);
  const hvarBytes = buildHvarTableBytes(baseNumGlyphs, axisCount, hvarRegions, hvarAdvanceDeltas);

  const baseBufferForVf =
    matchedBaseOverrides.size > 0
      ? rebuildTrueTypeGlyfTablesFromContours(
          baseCompiled.buffer,
          Array.from({ length: baseNumGlyphs }, (_, gid) => matchedBaseOverrides.get(gid) ?? baseTtContoursCache.get(gid) ?? []),
          glyphNamesMulti
        )
      : baseCompiled.buffer;

  // Build VVAR table when vertical metrics (vhea / vmtx) are present in the base font
  const hasVerticalTables =
    Boolean(extractSfntTableBytes(baseBufferForVf, 'vhea')) &&
    Boolean(extractSfntTableBytes(baseBufferForVf, 'vmtx'));
  const vvarAdvanceDeltas: number[][] = Array.from({ length: baseNumGlyphs }, () =>
    new Array<number>(tupleSpecs.length).fill(0)
  );

  const existingNameBytes = extractSfntTableBytes(baseBufferForVf, 'name');
  const updatedNameBytes = buildUpdatedNameTable(existingNameBytes, nameAdditions);

  const tablesToInject: Array<{ tag: string; data: Uint8Array }> = [
    { tag: 'name', data: updatedNameBytes },
    { tag: 'STAT', data: statBytes },
    { tag: 'fvar', data: fvarBytes },
    { tag: 'gvar', data: gvarBytes },
    { tag: 'HVAR', data: hvarBytes },
  ];
  if (hasVerticalTables && tupleSpecs.length > 0) {
    const vvarBytes = buildVvarTableBytes(baseNumGlyphs, axisCount, hvarRegions, vvarAdvanceDeltas);
    tablesToInject.push({ tag: 'VVAR', data: vvarBytes });
  }

  const vfBuffer = injectSfntTables(baseBufferForVf, tablesToInject);

  // Verify output binary can be parsed cleanly
  opentype.parse(vfBuffer);

  return {
    buffer: vfBuffer,
    axes: fvarAxes,
    tupleCount: sharedTuples.length,
    variableGlyphCount,
    skippedGlyphCount,
    warnings,
  };
}

