// ============================================================================
// Binary CFF Encoding / INDEX / DICT Primitives
// ============================================================================

export function encodeCffInt(val: number): number[] {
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

export function encodeCffDictInt4(val: number): number[] {
  const n = Math.round(val);
  return [29, (n >> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

export function encodeCffReal(val: number): number[] {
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

export function encodeCffDeltaArray(values: number[]): number[] {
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

export function encodeCffOp(op: number): number[] {
  if (op >= 1200) {
    return [12, op - 1200];
  }
  return [op];
}

export interface ParsedCffIndex {
  items: Uint8Array[];
  endOffset: number;
}

export function parseCffIndex(bytes: Uint8Array, start: number): ParsedCffIndex {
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

export function buildCffIndex(items: Uint8Array[]): Uint8Array {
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

export interface RawDictEntry {
  op: number;
  operandBytes: Uint8Array;
  numbers: number[];
}

export function parseRawCffDict(bytes: Uint8Array): RawDictEntry[] {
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
