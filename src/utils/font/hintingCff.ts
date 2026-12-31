import { extractSfntTableBytes } from './cmapTable';
import { injectSfntTables } from './kernTable';
import type { GlyphStemHintProfile } from './hintingAnalysis';

export interface CffHintInjectionOptions {
  blueValues?: number[];
  otherBlues?: number[];
  blueScale?: number;
  blueShift?: number;
  blueFuzz?: number;
  stdHW?: number;
  stdVW?: number;
  stemSnapH?: number[];
  stemSnapV?: number[];
  glyphStems?: (GlyphStemHintProfile | null)[];
}

// ============================================================================
// Binary CFF (PostScript) Private DICT & CharString Hint Injection
// ============================================================================

function encodeCffInt(val: number): number[] {
  const n = Math.round(val);
  if (n >= -107 && n <= 107) {
    return [n + 139];
  }
  if (n >= 108 && n <= 1131) {
    const v = n - 108;
    return [247 + (v >> 8), v & 0xff];
  }
  if (n >= -1131 && n <= -108) {
    const v = -n - 108;
    return [251 + (v >> 8), v & 0xff];
  }
  if (n >= -32768 && n <= 32767) {
    return [28, (n >> 8) & 0xff, n & 0xff];
  }
  return [29, (n >> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function encodeCffDictInt4(val: number): number[] {
  const n = Math.round(val);
  return [29, (n >> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function encodeCffReal(val: number): number[] {
  let str = Number.isFinite(val) ? val.toString() : '0';
  if (str.includes('e')) {
    str = val.toFixed(8).replace(/0+$/, '').replace(/\.$/, '');
  }
  const nibbles: number[] = [];
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch >= '0' && ch <= '9') nibbles.push(ch.charCodeAt(0) - 48);
    else if (ch === '.') nibbles.push(0x0a);
    else if (ch === '-') nibbles.push(0x0e);
  }
  nibbles.push(0x0f);
  if (nibbles.length % 2 !== 0) nibbles.push(0x0f);
  const out = [30];
  for (let i = 0; i < nibbles.length; i += 2) {
    out.push((nibbles[i] << 4) | nibbles[i + 1]);
  }
  return out;
}

function encodeCffDeltaArray(values: number[]): number[] {
  if (values.length === 0) return [];
  const out: number[] = [];
  let prev = 0;
  for (const raw of values) {
    const v = Math.round(raw);
    out.push(...encodeCffInt(v - prev));
    prev = v;
  }
  return out;
}

function encodeCffOp(op: number): number[] {
  if (op >= 1200) {
    return [12, op - 1200];
  }
  return [op];
}

interface ParsedCffIndex {
  items: Uint8Array[];
  endOffset: number;
}

function parseCffIndex(bytes: Uint8Array, start: number): ParsedCffIndex {
  const count = (bytes[start] << 8) | bytes[start + 1];
  if (count === 0) {
    return { items: [], endOffset: start + 2 };
  }
  const offSize = bytes[start + 2];
  const offsetArrayStart = start + 3;
  const readOffset = (idx: number): number => {
    let v = 0;
    const p = offsetArrayStart + idx * offSize;
    for (let k = 0; k < offSize; k++) {
      v = (v << 8) | bytes[p + k];
    }
    return v;
  };
  const offsets: number[] = [];
  for (let i = 0; i <= count; i++) {
    offsets.push(readOffset(i));
  }
  const dataStart = offsetArrayStart + (count + 1) * offSize - 1;
  const items: Uint8Array[] = [];
  for (let i = 0; i < count; i++) {
    const s = dataStart + offsets[i];
    const e = dataStart + offsets[i + 1];
    items.push(bytes.subarray(s, e));
  }
  return {
    items,
    endOffset: dataStart + offsets[count],
  };
}

function buildCffIndex(items: Uint8Array[]): Uint8Array {
  if (items.length === 0) {
    return new Uint8Array([0, 0]);
  }
  let totalDataSize = 0;
  for (const item of items) totalDataSize += item.length;
  const maxOffset = 1 + totalDataSize;
  const offSize =
    maxOffset <= 0xff ? 1 : maxOffset <= 0xffff ? 2 : maxOffset <= 0xffffff ? 3 : 4;

  const headerSize = 3 + (items.length + 1) * offSize;
  const out = new Uint8Array(headerSize + totalDataSize);
  out[0] = (items.length >> 8) & 0xff;
  out[1] = items.length & 0xff;
  out[2] = offSize;

  const writeOffset = (idx: number, val: number) => {
    const base = 3 + idx * offSize;
    for (let k = offSize - 1; k >= 0; k--) {
      out[base + (offSize - 1 - k)] = (val >>> (k * 8)) & 0xff;
    }
  };

  let curOffset = 1;
  let dataCursor = headerSize;
  for (let i = 0; i < items.length; i++) {
    writeOffset(i, curOffset);
    out.set(items[i], dataCursor);
    curOffset += items[i].length;
    dataCursor += items[i].length;
  }
  writeOffset(items.length, curOffset);
  return out;
}

interface RawDictEntry {
  op: number;
  operandBytes: Uint8Array;
  numbers: number[];
}

function parseRawCffDict(bytes: Uint8Array): RawDictEntry[] {
  const entries: RawDictEntry[] = [];
  let i = 0;
  let operandStart = 0;
  let numbers: number[] = [];
  while (i < bytes.length) {
    const b0 = bytes[i];
    if (b0 <= 21) {
      const opBytesLen = b0 === 12 ? 2 : 1;
      const op = b0 === 12 ? 1200 + bytes[i + 1] : b0;
      entries.push({
        op,
        operandBytes: bytes.slice(operandStart, i),
        numbers,
      });
      i += opBytesLen;
      operandStart = i;
      numbers = [];
    } else if (b0 === 28) {
      const raw = (bytes[i + 1] << 8) | bytes[i + 2];
      numbers.push(raw >= 0x8000 ? raw - 0x10000 : raw);
      i += 3;
    } else if (b0 === 29) {
      const raw =
        (bytes[i + 1] << 24) | (bytes[i + 2] << 16) | (bytes[i + 3] << 8) | bytes[i + 4];
      numbers.push(raw | 0);
      i += 5;
    } else if (b0 === 30) {
      i += 1;
      while (i < bytes.length) {
        const b = bytes[i++];
        if ((b >> 4) === 0x0f || (b & 0x0f) === 0x0f) break;
      }
    } else if (b0 >= 32 && b0 <= 246) {
      numbers.push(b0 - 139);
      i += 1;
    } else if (b0 >= 247 && b0 <= 250) {
      numbers.push((b0 - 247) * 256 + bytes[i + 1] + 108);
      i += 2;
    } else if (b0 >= 251 && b0 <= 254) {
      numbers.push(-(b0 - 251) * 256 - bytes[i + 1] - 108);
      i += 2;
    } else {
      i += 1;
    }
  }
  return entries;
}

/**
 * Safely prepend CFF Type 2 `hstem` / `vstem` stem hints into a raw CharString.
 * Preserves the glyph's advance width delta when `opentype.js` encoded `width`
 * as the first operand before `rmoveto`/`hmoveto`/`vmoveto`/`endchar`.
 */
function injectStemsIntoType2CharString(
  charString: Uint8Array,
  profile: GlyphStemHintProfile
): Uint8Array {
  if (!profile || (profile.hStems.length === 0 && profile.vStems.length === 0)) {
    return charString;
  }
  if (charString.length === 0) return charString;

  // Read leading operands until the first operator byte
  let i = 0;
  const operandSpans: { start: number; end: number }[] = [];
  let firstOp = -1;

  while (i < charString.length) {
    const b0 = charString[i];
    if (b0 <= 27 || b0 === 29 || b0 === 30 || b0 === 31) {
      firstOp = b0;
      break;
    }
    const start = i;
    if (b0 === 28) {
      i += 3;
    } else if (b0 >= 32 && b0 <= 246) {
      i += 1;
    } else if (b0 >= 247 && b0 <= 254) {
      i += 2;
    } else if (b0 === 255) {
      i += 5;
    } else {
      break;
    }
    if (i <= charString.length) {
      operandSpans.push({ start, end: i });
    }
  }

  // Skip if charstring already contains stem or mask hints
  if (
    firstOp === 1 ||
    firstOp === 3 ||
    firstOp === 18 ||
    firstOp === 19 ||
    firstOp === 20 ||
    firstOp === 23
  ) {
    return charString;
  }

  // Determine whether the first operand is the advanceWidth delta
  let hasExplicitWidth = false;
  if (firstOp === 21 && operandSpans.length >= 3 && (operandSpans.length & 1) === 1) {
    // rmoveto: [width, dx, dy]
    hasExplicitWidth = true;
  } else if ((firstOp === 4 || firstOp === 22) && operandSpans.length >= 2 && (operandSpans.length & 1) === 0) {
    // vmoveto / hmoveto: [width, d]
    hasExplicitWidth = true;
  } else if (firstOp === 14 && operandSpans.length === 1) {
    // endchar: [width]
    hasExplicitWidth = true;
  }

  const stemBytes: number[] = [];
  if (hasExplicitWidth && operandSpans.length > 0) {
    const wSpan = operandSpans[0];
    for (let k = wSpan.start; k < wSpan.end; k++) {
      stemBytes.push(charString[k]);
    }
  }

  const hStems = profile.hStems.slice(0, 12);
  const vStems = profile.vStems.slice(0, 12);

  if (hStems.length > 0) {
    let cursor = 0;
    for (const s of hStems) {
      stemBytes.push(...encodeCffInt(s.origin - cursor));
      stemBytes.push(...encodeCffInt(s.width));
      cursor = s.origin + s.width;
    }
    stemBytes.push(1); // hstem
  }

  if (vStems.length > 0) {
    let cursor = 0;
    for (const s of vStems) {
      stemBytes.push(...encodeCffInt(s.origin - cursor));
      stemBytes.push(...encodeCffInt(s.width));
      cursor = s.origin + s.width;
    }
    stemBytes.push(3); // vstem
  }

  const bodyStart = hasExplicitWidth ? operandSpans[0].end : 0;
  const body = charString.subarray(bodyStart);
  const out = new Uint8Array(stemBytes.length + body.length);
  out.set(stemBytes, 0);
  out.set(body, stemBytes.length);
  return out;
}

/**
 * Rebuild the `CFF ` table inside a compiled OTF buffer to include
 * Private DICT stem/alignment hinting (`BlueValues`, `OtherBlues`, `BlueScale`,
 * `BlueShift`, `BlueFuzz`, `StdHW`, `StdVW`, `StemSnapH`, `StemSnapV`) and
 * optional per-glyph Type 2 `hstem`/`vstem` instructions.
 */
export function injectCffHintingIntoOtfBuffer(
  otfBuffer: ArrayBuffer,
  options: CffHintInjectionOptions
): ArrayBuffer {
  const cff = extractSfntTableBytes(otfBuffer, 'CFF ');
  if (!cff || cff.length < 16) return otfBuffer;

  const major = cff[0];
  if (major !== 1) return otfBuffer; // CFF v1 only

  const hdrSize = cff[2];
  const headerBytes = cff.subarray(0, hdrSize);
  const nameIndex = parseCffIndex(cff, hdrSize);
  const topDictIndex = parseCffIndex(cff, nameIndex.endOffset);
  const stringIndex = parseCffIndex(cff, topDictIndex.endOffset);
  const gsubrIndex = parseCffIndex(cff, stringIndex.endOffset);

  if (topDictIndex.items.length !== 1) return otfBuffer;
  const rawTopEntries = parseRawCffDict(topDictIndex.items[0]);

  // Skip CID-keyed CFF fonts if present (not produced by compilerCore)
  if (rawTopEntries.some((e) => e.op === 1230)) {
    return otfBuffer;
  }

  const getOffsetEntry = (op: number): number[] | null =>
    rawTopEntries.find((e) => e.op === op)?.numbers ?? null;

  const charsetOffset = getOffsetEntry(15)?.[0] ?? 0;
  const encodingOffset = getOffsetEntry(16)?.[0] ?? 0;
  const charStringsOffset = getOffsetEntry(17)?.[0] ?? 0;
  const privatePair = getOffsetEntry(18) ?? [0, 0];
  const oldPrivateSize = privatePair[0] ?? 0;
  const oldPrivateOffset = privatePair[1] ?? 0;

  if (charStringsOffset <= 0) return otfBuffer;

  const charStringsIndex = parseCffIndex(cff, charStringsOffset);
  const numGlyphs = charStringsIndex.items.length;

  // Charset runs from charsetOffset to next major block (encoding or charStrings)
  let charsetBytes: Uint8Array = new Uint8Array(0);
  if (charsetOffset > 2) {
    const charsetEnd =
      encodingOffset > charsetOffset && encodingOffset < charStringsOffset
        ? encodingOffset
        : charStringsOffset;
    charsetBytes = cff.subarray(charsetOffset, charsetEnd);
  }

  let encodingBytes: Uint8Array = new Uint8Array(0);
  if (encodingOffset > 1 && encodingOffset < charStringsOffset) {
    encodingBytes = cff.subarray(encodingOffset, charStringsOffset);
  }

  // Parse existing Private DICT + optional local Subrs
  let existingDefaultWidthX = 0;
  let existingNominalWidthX = 0;
  let localSubrBytes: Uint8Array = new Uint8Array(0);
  if (oldPrivateSize > 0 && oldPrivateOffset > 0 && oldPrivateOffset + oldPrivateSize <= cff.length) {
    const oldPrivateEntries = parseRawCffDict(
      cff.subarray(oldPrivateOffset, oldPrivateOffset + oldPrivateSize)
    );
    const dw = oldPrivateEntries.find((e) => e.op === 20)?.numbers[0];
    const nw = oldPrivateEntries.find((e) => e.op === 21)?.numbers[0];
    if (typeof dw === 'number') existingDefaultWidthX = dw;
    if (typeof nw === 'number') existingNominalWidthX = nw;
    const subrsRel = oldPrivateEntries.find((e) => e.op === 19)?.numbers[0];
    if (typeof subrsRel === 'number' && subrsRel > 0) {
      const subrIndex = parseCffIndex(cff, oldPrivateOffset + subrsRel);
      localSubrBytes = cff.subarray(oldPrivateOffset + subrsRel, subrIndex.endOffset);
    }
  }

  // Inject per-glyph Type 2 stem hints when provided
  const patchedCharStrings = charStringsIndex.items.map((cs, gid) => {
    const profile = options.glyphStems?.[gid];
    if (!profile) return cs;
    return injectStemsIntoType2CharString(cs, profile);
  });
  const newCharStringsIndexBytes = buildCffIndex(patchedCharStrings);

  // Build enhanced Private DICT
  const privateBytesList: number[] = [];
  if (options.blueValues && options.blueValues.length >= 2) {
    const pairs = options.blueValues.slice(0, 14);
    if (pairs.length % 2 !== 0) pairs.pop();
    if (pairs.length >= 2) {
      privateBytesList.push(...encodeCffDeltaArray(pairs), ...encodeCffOp(6));
    }
  }
  if (options.otherBlues && options.otherBlues.length >= 2) {
    const pairs = options.otherBlues.slice(0, 10);
    if (pairs.length % 2 !== 0) pairs.pop();
    if (pairs.length >= 2) {
      privateBytesList.push(...encodeCffDeltaArray(pairs), ...encodeCffOp(7));
    }
  }
  if (typeof options.blueScale === 'number' && Number.isFinite(options.blueScale)) {
    privateBytesList.push(...encodeCffReal(options.blueScale), ...encodeCffOp(1209));
  }
  if (typeof options.blueShift === 'number' && Number.isFinite(options.blueShift)) {
    privateBytesList.push(...encodeCffInt(options.blueShift), ...encodeCffOp(1210));
  }
  if (typeof options.blueFuzz === 'number' && Number.isFinite(options.blueFuzz)) {
    privateBytesList.push(...encodeCffInt(options.blueFuzz), ...encodeCffOp(1211));
  }
  if (typeof options.stdHW === 'number' && options.stdHW > 0) {
    privateBytesList.push(...encodeCffInt(options.stdHW), ...encodeCffOp(10));
  }
  if (typeof options.stdVW === 'number' && options.stdVW > 0) {
    privateBytesList.push(...encodeCffInt(options.stdVW), ...encodeCffOp(11));
  }
  if (options.stemSnapH && options.stemSnapH.length > 0) {
    privateBytesList.push(...encodeCffDeltaArray(options.stemSnapH.slice(0, 12)), ...encodeCffOp(1212));
  }
  if (options.stemSnapV && options.stemSnapV.length > 0) {
    privateBytesList.push(...encodeCffDeltaArray(options.stemSnapV.slice(0, 12)), ...encodeCffOp(1213));
  }
  if (existingDefaultWidthX !== 0) {
    privateBytesList.push(...encodeCffInt(existingDefaultWidthX), ...encodeCffOp(20));
  }
  if (existingNominalWidthX !== 0) {
    privateBytesList.push(...encodeCffInt(existingNominalWidthX), ...encodeCffOp(21));
  }
  if (localSubrBytes.length > 0) {
    // Subrs offset is relative to start of Private DICT; use fixed 5-byte int so length is invariant
    const subrOffsetPos = privateBytesList.length;
    privateBytesList.push(...encodeCffDictInt4(0), ...encodeCffOp(19));
    const privLen = privateBytesList.length;
    const subrPtrBytes = encodeCffDictInt4(privLen);
    for (let k = 0; k < 5; k++) {
      privateBytesList[subrOffsetPos + k] = subrPtrBytes[k];
    }
  }
  const newPrivateBytes = new Uint8Array(privateBytesList);

  const nameIdxBytes = cff.subarray(hdrSize, nameIndex.endOffset);
  const stringIdxBytes = cff.subarray(topDictIndex.endOffset, stringIndex.endOffset);
  const gsubrIdxBytes = cff.subarray(stringIndex.endOffset, gsubrIndex.endOffset);

  // Use fixed 5-byte int29 encoding for updated offsets in Top DICT so Top DICT size stays constant
  const buildTopDictBytes = (
    nextCharsetOffset: number,
    nextEncodingOffset: number,
    nextCharStringsOffset: number,
    nextPrivateSize: number,
    nextPrivateOffset: number
  ): Uint8Array => {
    const parts: number[] = [];
    for (const entry of rawTopEntries) {
      if (entry.op === 15 || entry.op === 16 || entry.op === 17 || entry.op === 18) continue;
      for (const b of entry.operandBytes) parts.push(b);
      parts.push(...encodeCffOp(entry.op));
    }
    parts.push(...encodeCffDictInt4(nextCharsetOffset), ...encodeCffOp(15));
    if (encodingOffset > 1 && encodingBytes.length > 0) {
      parts.push(...encodeCffDictInt4(nextEncodingOffset), ...encodeCffOp(16));
    } else if (encodingOffset === 0 || encodingOffset === 1) {
      parts.push(...encodeCffInt(encodingOffset), ...encodeCffOp(16));
    }
    parts.push(...encodeCffDictInt4(nextCharStringsOffset), ...encodeCffOp(17));
    parts.push(
      ...encodeCffDictInt4(nextPrivateSize),
      ...encodeCffDictInt4(nextPrivateOffset),
      ...encodeCffOp(18)
    );
    return new Uint8Array(parts);
  };

  // Two passes guarantees exact Top DICT INDEX offset size convergence
  let topDictBytes = buildTopDictBytes(0, 0, 0, newPrivateBytes.length, 0);
  let topDictIdxBytes = buildCffIndex([topDictBytes]);
  for (let pass = 0; pass < 2; pass++) {
    const startAfterTop =
      headerBytes.length +
      nameIdxBytes.length +
      topDictIdxBytes.length +
      stringIdxBytes.length +
      gsubrIdxBytes.length;

    const nextCharsetOff = charsetOffset > 2 ? startAfterTop : charsetOffset;
    const afterCharset = startAfterTop + charsetBytes.length;
    const nextEncodingOff = encodingBytes.length > 0 ? afterCharset : encodingOffset;
    const nextCharStringsOff = afterCharset + encodingBytes.length;
    const nextPrivateOff = nextCharStringsOff + newCharStringsIndexBytes.length;

    topDictBytes = buildTopDictBytes(
      nextCharsetOff,
      nextEncodingOff,
      nextCharStringsOff,
      newPrivateBytes.length,
      nextPrivateOff
    );
    topDictIdxBytes = buildCffIndex([topDictBytes]);
  }

  const totalSize =
    headerBytes.length +
    nameIdxBytes.length +
    topDictIdxBytes.length +
    stringIdxBytes.length +
    gsubrIdxBytes.length +
    charsetBytes.length +
    encodingBytes.length +
    newCharStringsIndexBytes.length +
    newPrivateBytes.length +
    localSubrBytes.length;

  const newCff = new Uint8Array(totalSize);
  let pos = 0;
  for (const chunk of [
    headerBytes,
    nameIdxBytes,
    topDictIdxBytes,
    stringIdxBytes,
    gsubrIdxBytes,
    charsetBytes,
    encodingBytes,
    newCharStringsIndexBytes,
    newPrivateBytes,
    localSubrBytes,
  ]) {
    if (chunk.length > 0) {
      newCff.set(chunk, pos);
      pos += chunk.length;
    }
  }

  if (numGlyphs <= 0) return otfBuffer;
  return injectSfntTables(otfBuffer, [{ tag: 'CFF ', data: newCff }]);
}
