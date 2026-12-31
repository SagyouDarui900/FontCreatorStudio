import { PathContour } from '../../types';
import { adjustContoursWeight, getContoursBoundingBox } from '../path';
import { extractSfntTableBytes } from './cmapTable';
import { TrueTypePoint } from './ttfWriter';

export function buildUpdatedNameTable(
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

export function getGlyphPointCountFromTtfBuffer(buffer: ArrayBuffer, gid: number, _numGlyphs: number): number | null {
  const locaBytes = extractSfntTableBytes(buffer, 'loca');
  const glyfBytes = extractSfntTableBytes(buffer, 'glyf');
  const headBytes = extractSfntTableBytes(buffer, 'head');
  if (!locaBytes || !glyfBytes || !headBytes || headBytes.length < 52) return null;

  const headView = new DataView(headBytes.buffer, headBytes.byteOffset, headBytes.byteLength);
  const indexToLocFormat = headView.getUint16(50, false);

  const locaView = new DataView(locaBytes.buffer, locaBytes.byteOffset, locaBytes.byteLength);
  let startOffset: number;
  let endOffset: number;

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

export function flattenTrueTypePoints(contours: TrueTypePoint[][]): TrueTypePoint[] {
  const flat: TrueTypePoint[] = [];
  for (const c of contours) {
    for (const pt of c) flat.push(pt);
  }
  return flat;
}

/**
 * Transform TrueType quadratic contours horizontally (width scale around origin X)
 * and/or apply italic shear around baseline Y=0 in font space.
 * Affine transformations preserve exact point count and curve continuity.
 */
export function transformTrueTypePointsAffine(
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
