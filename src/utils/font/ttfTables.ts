import { HintGaspEntry } from '../../types/mojikumi';

export interface TrueTypePoint {
  x: number;
  y: number;
  onCurve: boolean;
}

export interface TrueTypeHintingOptions {
  enabled: boolean;
  gaspTable?: HintGaspEntry[];
  cvtEntries?: number[];
  dropoutMode?: number;
  includeGlyphInstructions?: boolean;
}

export interface TrueTypeBuildOptions {
  /** Tolerance (in font units) when approximating cubic curves as quadratic curves. Default: 0.5 */
  quadraticTolerance?: number;
  hinting?: TrueTypeHintingOptions;
}

export interface TrueTypeBuildResult {
  buffer: ArrayBuffer;
  warnings: string[];
  locaFormat: 'short' | 'long';
  maxPoints: number;
  maxContours: number;
}

export const TRUETYPE_SFNT_VERSION = 0x00010000;
const INT16_MIN = -32768;
const INT16_MAX = 32767;

// Standard Macintosh glyph names (indices 0..257) per OpenType `post` table v2.0 spec.
const STANDARD_MAC_GLYPH_NAMES: readonly string[] = [
  '.notdef', '.null', 'nonmarkingreturn', 'space', 'exclam', 'quotedbl', 'numbersign', 'dollar',
  'percent', 'ampersand', 'quotesingle', 'parenleft', 'parenright', 'asterisk', 'plus', 'comma',
  'hyphen', 'period', 'slash', 'zero', 'one', 'two', 'three', 'four',
  'five', 'six', 'seven', 'eight', 'nine', 'colon', 'semicolon', 'less',
  'equal', 'greater', 'question', 'at', 'A', 'B', 'C', 'D',
  'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L',
  'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T',
  'U', 'V', 'W', 'X', 'Y', 'Z', 'bracketleft', 'backslash',
  'bracketright', 'asciicircum', 'underscore', 'grave', 'a', 'b', 'c', 'd',
  'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l',
  'm', 'n', 'o', 'p', 'q', 'r', 's', 't',
  'u', 'v', 'w', 'x', 'y', 'z', 'braceleft', 'bar',
  'braceright', 'asciitilde', 'Adieresis', 'Aring', 'Ccedilla', 'Eacute', 'Ntilde', 'Odieresis',
  'Udieresis', 'aacute', 'agrave', 'acircumflex', 'adieresis', 'atilde', 'aring', 'ccedilla',
  'eacute', 'egrave', 'ecircumflex', 'edieresis', 'iacute', 'igrave', 'icircumflex', 'idieresis',
  'ntilde', 'oacute', 'ograve', 'ocircumflex', 'odieresis', 'otilde', 'uacute', 'ugrave',
  'ucircumflex', 'udieresis', 'dagger', 'degree', 'cent', 'sterling', 'section', 'bullet',
  'paragraph', 'germandbls', 'registered', 'copyright', 'trademark', 'acute', 'dieresis', 'notequal',
  'AE', 'Oslash', 'infinity', 'plusminus', 'lessequal', 'greaterequal', 'yen', 'mu',
  'partialdiff', 'summation', 'product', 'pi', 'integral', 'ordfeminine', 'ordmasculine', 'Omega',
  'ae', 'oslash', 'questiondown', 'exclamdown', 'logicalnot', 'radical', 'florin', 'approxequal',
  'Delta', 'guillemotleft', 'guillemotright', 'ellipsis', 'nonbreakingspace', 'Agrave', 'Atilde', 'Otilde',
  'OE', 'oe', 'endash', 'emdash', 'quotedblleft', 'quotedblright', 'quoteleft', 'quoteright',
  'divide', 'lozenge', 'ydieresis', 'Ydieresis', 'fraction', 'currency', 'guilsinglleft', 'guilsinglright',
  'fi', 'fl', 'daggerdbl', 'periodcentered', 'quotesinglbase', 'quotedblbase', 'perthousand', 'Acircumflex',
  'Ecircumflex', 'Aacute', 'Edieresis', 'Egrave', 'Iacute', 'Icircumflex', 'Idieresis', 'Igrave',
  'Oacute', 'Ocircumflex', 'apple', 'Ograve', 'Uacute', 'Ucircumflex', 'Ugrave', 'dotlessi',
  'circumflex', 'tilde', 'macron', 'breve', 'dotaccent', 'ring', 'cedilla', 'hungarumlaut',
  'ogonek', 'caron', 'Lslash', 'lslash', 'Scaron', 'scaron', 'Zcaron', 'zcaron',
  'brokenbar', 'Eth', 'eth', 'Yacute', 'yacute', 'Thorn', 'thorn', 'minus',
  'multiply', 'onesuperior', 'twosuperior', 'threesuperior', 'onehalf', 'onequarter', 'threequarters', 'franc',
  'Gbreve', 'gbreve', 'Idotaccent', 'Scedilla', 'scedilla', 'Cacute', 'cacute', 'Ccaron',
  'ccaron', 'dcroat',
];

const STANDARD_MAC_INDEX = new Map<string, number>(
  STANDARD_MAC_GLYPH_NAMES.map((name, idx) => [name, idx])
);

function assertInt16(value: number, context: string): number {
  const rounded = Math.round(value);
  if (!Number.isFinite(rounded) || rounded < INT16_MIN || rounded > INT16_MAX) {
    throw new Error(
      `TrueType (.ttf) の16ビット整数座標範囲 (-32768〜32767) を超えています（${context}: ${value}）。UPMまたはアウトラインサイズを調整してください。`
    );
  }
  return rounded;
}

export interface EncodedGlyphRecord {
  bytes: Uint8Array;
  numContours: number;
  numPoints: number;
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
  hasBounds: boolean;
  instructionLength: number;
}

/**
 * Encode a simple TrueType `glyf` record (padded to 4-byte boundary so `loca`
 * short offsets are always exact even multiples). Returns empty bytes for glyphs
 * with no contours (e.g. space).
 */
export function encodeSimpleGlyphRecord(
  contours: TrueTypePoint[][],
  glyphLabel: string,
  instructions?: Uint8Array
): EncodedGlyphRecord {
  if (contours.length === 0) {
    return {
      bytes: new Uint8Array(0),
      numContours: 0,
      numPoints: 0,
      xMin: 0,
      yMin: 0,
      xMax: 0,
      yMax: 0,
      hasBounds: false,
      instructionLength: 0,
    };
  }

  let totalPoints = 0;
  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;
  const endPtsOfContours: number[] = [];
  const flatPoints: TrueTypePoint[] = [];

  for (const contour of contours) {
    for (const pt of contour) {
      const x = assertInt16(pt.x, `${glyphLabel} x`);
      const y = assertInt16(pt.y, `${glyphLabel} y`);
      if (x < xMin) xMin = x;
      if (y < yMin) yMin = y;
      if (x > xMax) xMax = x;
      if (y > yMax) yMax = y;
      flatPoints.push({ x, y, onCurve: pt.onCurve });
      totalPoints++;
    }
    endPtsOfContours.push(totalPoints - 1);
  }

  assertInt16(xMin, `${glyphLabel} xMin`);
  assertInt16(yMin, `${glyphLabel} yMin`);
  assertInt16(xMax, `${glyphLabel} xMax`);
  assertInt16(yMax, `${glyphLabel} yMax`);

  const flags: number[] = [];
  const xBytes: number[] = [];
  const yBytes: number[] = [];

  let prevX = 0;
  let prevY = 0;
  for (const pt of flatPoints) {
    const dx = assertInt16(pt.x - prevX, `${glyphLabel} dx`);
    const dy = assertInt16(pt.y - prevY, `${glyphLabel} dy`);
    prevX = pt.x;
    prevY = pt.y;

    let flag = pt.onCurve ? 0x01 : 0x00;

    if (dx === 0) {
      flag |= 0x10;
    } else if (dx >= -255 && dx <= 255) {
      flag |= 0x02;
      if (dx > 0) flag |= 0x10;
      xBytes.push(Math.abs(dx) & 0xff);
    } else {
      xBytes.push((dx >> 8) & 0xff, dx & 0xff);
    }

    if (dy === 0) {
      flag |= 0x20;
    } else if (dy >= -255 && dy <= 255) {
      flag |= 0x04;
      if (dy > 0) flag |= 0x20;
      yBytes.push(Math.abs(dy) & 0xff);
    } else {
      yBytes.push((dy >> 8) & 0xff, dy & 0xff);
    }

    flags.push(flag);
  }

  const instrBytes = instructions && instructions.length > 0 ? instructions : null;
  const instrLen = instrBytes ? instrBytes.length : 0;

  // Simple glyph header (10) + endPtsOfContours (2 * contours) + instructionLength (2) + instructions
  const headerSize = 10 + endPtsOfContours.length * 2 + 2;
  const rawLength = headerSize + instrLen + flags.length + xBytes.length + yBytes.length;
  const paddedLength = (rawLength + 3) & ~3;
  const out = new Uint8Array(paddedLength);
  const view = new DataView(out.buffer);

  view.setInt16(0, contours.length, false);
  view.setInt16(2, xMin, false);
  view.setInt16(4, yMin, false);
  view.setInt16(6, xMax, false);
  view.setInt16(8, yMax, false);

  let offset = 10;
  for (const endPt of endPtsOfContours) {
    view.setUint16(offset, endPt, false);
    offset += 2;
  }
  view.setUint16(offset, instrLen, false);
  offset += 2;
  if (instrBytes) {
    out.set(instrBytes, offset);
    offset += instrLen;
  }

  out.set(flags, offset);
  offset += flags.length;
  out.set(xBytes, offset);
  offset += xBytes.length;
  out.set(yBytes, offset);

  return {
    bytes: out,
    numContours: contours.length,
    numPoints: totalPoints,
    xMin,
    yMin,
    xMax,
    yMax,
    hasBounds: true,
    instructionLength: instrLen,
  };
}

export function buildMaxpV1TableBytes(
  numGlyphs: number,
  maxPoints: number,
  maxContours: number,
  hintStats?: { enabled: boolean; maxSizeOfInstructions: number }
): Uint8Array {
  const out = new Uint8Array(32);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x00010000, false); // version 1.0
  view.setUint16(4, numGlyphs, false);
  view.setUint16(6, maxPoints, false);
  view.setUint16(8, maxContours, false);
  if (hintStats?.enabled) {
    view.setUint16(14, 2, false); // maxZones (twilight + glyph)
    view.setUint16(16, 16, false); // maxTwilightPoints
    view.setUint16(18, 8, false); // maxStorage
    view.setUint16(24, 64, false); // maxStackElements
    view.setUint16(26, Math.max(8, hintStats.maxSizeOfInstructions), false); // maxSizeOfInstructions
  }
  return out;
}

export function buildPostV2TableBytes(
  existingPostBytes: Uint8Array | null,
  glyphNames: string[]
): Uint8Array {
  const header = new Uint8Array(32);
  if (existingPostBytes && existingPostBytes.length >= 32) {
    header.set(existingPostBytes.subarray(0, 32));
  }
  const headerView = new DataView(header.buffer);
  headerView.setUint32(0, 0x00020000, false); // format 2.0

  const glyphNameIndices: number[] = [];
  const customNameBytesList: Uint8Array[] = [];
  let nextCustomIndex = STANDARD_MAC_GLYPH_NAMES.length;

  for (const rawName of glyphNames) {
    const cleanName = (rawName || '.notdef').slice(0, 63);
    const stdIdx = STANDARD_MAC_INDEX.get(cleanName);
    if (stdIdx !== undefined) {
      glyphNameIndices.push(stdIdx);
    } else {
      glyphNameIndices.push(nextCustomIndex++);
      const len = Math.min(255, cleanName.length);
      const pascal = new Uint8Array(1 + len);
      pascal[0] = len;
      for (let i = 0; i < len; i++) {
        const code = cleanName.charCodeAt(i);
        pascal[1 + i] = code >= 0x20 && code <= 0x7e ? code : 0x5f;
      }
      customNameBytesList.push(pascal);
    }
  }

  let totalCustomBytes = 0;
  for (const b of customNameBytesList) totalCustomBytes += b.length;

  const totalLength = 32 + 2 + glyphNames.length * 2 + totalCustomBytes;
  const out = new Uint8Array(totalLength);
  const view = new DataView(out.buffer);

  out.set(header, 0);
  view.setUint16(32, glyphNames.length, false);
  let offset = 34;
  for (const idx of glyphNameIndices) {
    view.setUint16(offset, idx, false);
    offset += 2;
  }
  for (const pascal of customNameBytesList) {
    out.set(pascal, offset);
    offset += pascal.length;
  }

  return out;
}

export function buildLocaTableBytes(
  offsets: number[],
  useShortFormat: boolean
): Uint8Array {
  const entrySize = useShortFormat ? 2 : 4;
  const out = new Uint8Array(offsets.length * entrySize);
  const view = new DataView(out.buffer);
  for (let i = 0; i < offsets.length; i++) {
    if (useShortFormat) {
      view.setUint16(i * 2, offsets[i] >>> 1, false);
    } else {
      view.setUint32(i * 4, offsets[i] >>> 0, false);
    }
  }
  return out;
}
