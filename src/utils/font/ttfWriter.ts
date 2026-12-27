import * as opentype from 'opentype.js';
import { HintGaspEntry } from '../../types/mojikumi';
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

const TRUETYPE_SFNT_VERSION = 0x00010000;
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

interface EncodedGlyphRecord {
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
function encodeSimpleGlyphRecord(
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

function buildMaxpV1TableBytes(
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

function buildPostV2TableBytes(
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

function buildLocaTableBytes(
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

interface CubicSeg {
  p0: { x: number; y: number };
  c1: { x: number; y: number };
  c2: { x: number; y: number };
  p3: { x: number; y: number };
}

function cubicQuadApproxError(seg: CubicSeg): number {
  const d1 = Math.hypot(seg.c1.x - seg.p0.x, seg.c1.y - seg.p0.y);
  const d2 = Math.hypot(seg.c2.x - seg.p3.x, seg.c2.y - seg.p3.y);
  if (d1 < 0.1 && d2 < 0.1) return 0;
  const ex = seg.p3.x - 3 * seg.c2.x + 3 * seg.c1.x - seg.p0.x;
  const ey = seg.p3.y - 3 * seg.c2.y + 3 * seg.c1.y - seg.p0.y;
  return Math.hypot(ex, ey) / (12 * Math.sqrt(3));
}

function splitCubicAtT(seg: CubicSeg, t: number): [CubicSeg, CubicSeg] {
  const lerp = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  const p01 = lerp(seg.p0, seg.c1);
  const p12 = lerp(seg.c1, seg.c2);
  const p23 = lerp(seg.c2, seg.p3);
  const p012 = lerp(p01, p12);
  const p123 = lerp(p12, p23);
  const p0123 = lerp(p012, p123);
  return [
    { p0: seg.p0, c1: p01, c2: p012, p3: p0123 },
    { p0: p0123, c1: p123, c2: p23, p3: seg.p3 },
  ];
}

function cubicToSingleQuad(seg: CubicSeg): { q: { x: number; y: number }; p2: { x: number; y: number } } {
  const d1 = Math.hypot(seg.c1.x - seg.p0.x, seg.c1.y - seg.p0.y);
  const d2 = Math.hypot(seg.c2.x - seg.p3.x, seg.c2.y - seg.p3.y);
  if (d1 < 0.1 && d2 < 0.1) {
    return { q: { x: (seg.p0.x + seg.p3.x) / 2, y: (seg.p0.y + seg.p3.y) / 2 }, p2: seg.p3 };
  }
  return {
    q: {
      x: (3 * (seg.c1.x + seg.c2.x) - (seg.p0.x + seg.p3.x)) / 4,
      y: (3 * (seg.c1.y + seg.c2.y) - (seg.p0.y + seg.p3.y)) / 4,
    },
    p2: seg.p3,
  };
}

function sampleMatchedCubicTuple(
  segs: CubicSeg[],
  tolerance: number,
  maxDepth: number
): Array<Array<{ q: { x: number; y: number }; p2: { x: number; y: number } }>> {
  let maxErr = 0;
  for (const s of segs) {
    const err = cubicQuadApproxError(s);
    if (err > maxErr) maxErr = err;
  }
  if (maxErr <= tolerance || maxDepth <= 0) {
    return segs.map((s) => [cubicToSingleQuad(s)]);
  }
  const halves = segs.map((s) => splitCubicAtT(s, 0.5));
  const leftRes = sampleMatchedCubicTuple(
    halves.map((h) => h[0]),
    tolerance,
    maxDepth - 1
  );
  const rightRes = sampleMatchedCubicTuple(
    halves.map((h) => h[1]),
    tolerance,
    maxDepth - 1
  );
  return segs.map((_, i) => [...leftRes[i], ...rightRes[i]]);
}

/**
 * Convert multiple compatible opentype.Path objects into TrueType quadratic contours
 * using IDENTICAL De Casteljau subdivision parameters `t` across all masters.
 * Eliminates vertex-count mismatches caused by independent cubic-to-quadratic splitting.
 * Returns null if command topology does not match across the provided paths.
 */
export function convertMatchedOpenTypePathsToTrueTypeContours(
  paths: Array<opentype.Path | undefined>,
  tolerance: number = 0.5,
  maxDepth: number = 6
): TrueTypePoint[][][] | null {
  const mCount = paths.length;
  if (mCount === 0) return [];
  const cmdArrays = paths.map((p) => p?.commands || []);
  const cmdLen = cmdArrays[0].length;
  if (cmdLen === 0) return paths.map(() => []);

  for (let m = 1; m < mCount; m++) {
    if (cmdArrays[m].length !== cmdLen) return null;
  }
  for (let i = 0; i < cmdLen; i++) {
    const t = cmdArrays[0][i].type;
    for (let m = 1; m < mCount; m++) {
      if (cmdArrays[m][i].type !== t) return null;
    }
  }

  const rawContoursByMaster: TrueTypePoint[][][] = Array.from({ length: mCount }, () => []);
  const currentByMaster: TrueTypePoint[][] = Array.from({ length: mCount }, () => []);
  const startByMaster = Array.from({ length: mCount }, () => ({ x: 0, y: 0 }));
  const currByMaster = Array.from({ length: mCount }, () => ({ x: 0, y: 0 }));

  const finalizeContourTuple = () => {
    const hasAny = currentByMaster.some((c) => c.length > 0);
    if (!hasAny) return;
    const len0 = currentByMaster[0].length;
    if (currentByMaster.some((c) => c.length !== len0)) return;

    const roundedByMaster: TrueTypePoint[][] = currentByMaster.map((pts) =>
      pts.map((pt) => ({
        x: Math.round(pt.x),
        y: Math.round(pt.y),
        onCurve: pt.onCurve,
      }))
    );

    // Filter consecutive duplicate on-curve points ONLY if ALL masters agree at that index
    const keepIndices: number[] = [];
    for (let i = 0; i < len0; i++) {
      if (keepIndices.length > 0) {
        const prevIdx = keepIndices[keepIndices.length - 1];
        const allDup = roundedByMaster.every((pts) => {
          const prev = pts[prevIdx];
          const cur = pts[i];
          return prev.onCurve && cur.onCurve && prev.x === cur.x && prev.y === cur.y;
        });
        if (allDup) continue;
      }
      keepIndices.push(i);
    }

    // Remove trailing point duplicating index 0 only if ALL masters match
    if (keepIndices.length >= 2) {
      const firstIdx = keepIndices[0];
      const lastIdx = keepIndices[keepIndices.length - 1];
      const allCloseDup = roundedByMaster.every((pts) => {
        const f = pts[firstIdx];
        const l = pts[lastIdx];
        return f.onCurve && l.onCurve && f.x === l.x && f.y === l.y;
      });
      if (allCloseDup) {
        keepIndices.pop();
      }
    }

    const filteredByMaster = roundedByMaster.map((pts) => keepIndices.map((idx) => pts[idx]));
    const n = keepIndices.length;
    if (n < 2) return;
    if (
      n === 2 &&
      filteredByMaster[0][0].onCurve &&
      filteredByMaster[0][1].onCurve
    ) {
      return;
    }

    // Omit implied on-curve midpoints ONLY when ALL masters have exact midpoint alignment
    const finalByMaster: TrueTypePoint[][] = filteredByMaster.map(() => []);
    if (n >= 4) {
      const removed = new Array<boolean>(n).fill(false);
      let remaining = n;
      for (let i = 0; i < n; i++) {
        if (remaining < 3) break;
        const prevIdx = (i - 1 + n) % n;
        const nextIdx = (i + 1) % n;
        if (removed[prevIdx] || removed[nextIdx]) continue;
        const allImplied = filteredByMaster.every((pts) => {
          const pt = pts[i];
          const prev = pts[prevIdx];
          const next = pts[nextIdx];
          return (
            pt.onCurve &&
            !prev.onCurve &&
            !next.onCurve &&
            prev.x + next.x === pt.x * 2 &&
            prev.y + next.y === pt.y * 2
          );
        });
        if (allImplied) {
          removed[i] = true;
          remaining--;
        }
      }
      for (let i = 0; i < n; i++) {
        if (removed[i]) continue;
        for (let m = 0; m < mCount; m++) {
          finalByMaster[m].push(filteredByMaster[m][i]);
        }
      }
    } else {
      for (let m = 0; m < mCount; m++) {
        finalByMaster[m] = filteredByMaster[m];
      }
    }

    // Skip contour only if EVERY master is degenerate (all points equal)
    const allDegenerate = finalByMaster.every((pts) =>
      pts.every((p) => p.x === pts[0].x && p.y === pts[0].y)
    );
    if (allDegenerate) return;

    for (let m = 0; m < mCount; m++) {
      rawContoursByMaster[m].push(finalByMaster[m]);
    }
  };

  for (let i = 0; i < cmdLen; i++) {
    const type = cmdArrays[0][i].type;
    if (type === 'M') {
      if (currentByMaster[0].length > 0) {
        finalizeContourTuple();
        for (let m = 0; m < mCount; m++) currentByMaster[m] = [];
      }
      for (let m = 0; m < mCount; m++) {
        const cmd = cmdArrays[m][i] as { type: 'M'; x: number; y: number };
        startByMaster[m] = { x: cmd.x, y: cmd.y };
        currByMaster[m] = { x: cmd.x, y: cmd.y };
        currentByMaster[m] = [{ x: cmd.x, y: cmd.y, onCurve: true }];
      }
    } else if (type === 'L') {
      for (let m = 0; m < mCount; m++) {
        const cmd = cmdArrays[m][i] as { type: 'L'; x: number; y: number };
        if (currentByMaster[m].length === 0) {
          startByMaster[m] = { x: cmd.x, y: cmd.y };
        }
        currentByMaster[m].push({ x: cmd.x, y: cmd.y, onCurve: true });
        currByMaster[m] = { x: cmd.x, y: cmd.y };
      }
    } else if (type === 'Q') {
      for (let m = 0; m < mCount; m++) {
        const cmd = cmdArrays[m][i] as { type: 'Q'; x1: number; y1: number; x: number; y: number };
        if (currentByMaster[m].length === 0) {
          startByMaster[m] = { ...currByMaster[m] };
          currentByMaster[m].push({ x: currByMaster[m].x, y: currByMaster[m].y, onCurve: true });
        }
        currentByMaster[m].push({ x: cmd.x1, y: cmd.y1, onCurve: false });
        currentByMaster[m].push({ x: cmd.x, y: cmd.y, onCurve: true });
        currByMaster[m] = { x: cmd.x, y: cmd.y };
      }
    } else if (type === 'C') {
      const segs: CubicSeg[] = [];
      for (let m = 0; m < mCount; m++) {
        const cmd = cmdArrays[m][i] as {
          type: 'C';
          x1: number;
          y1: number;
          x2: number;
          y2: number;
          x: number;
          y: number;
        };
        if (currentByMaster[m].length === 0) {
          startByMaster[m] = { ...currByMaster[m] };
          currentByMaster[m].push({ x: currByMaster[m].x, y: currByMaster[m].y, onCurve: true });
        }
        segs.push({
          p0: { ...currByMaster[m] },
          c1: { x: cmd.x1, y: cmd.y1 },
          c2: { x: cmd.x2, y: cmd.y2 },
          p3: { x: cmd.x, y: cmd.y },
        });
      }
      const matchedQuads = sampleMatchedCubicTuple(segs, tolerance, maxDepth);
      for (let m = 0; m < mCount; m++) {
        for (const qSeg of matchedQuads[m]) {
          currentByMaster[m].push({ x: qSeg.q.x, y: qSeg.q.y, onCurve: false });
          currentByMaster[m].push({ x: qSeg.p2.x, y: qSeg.p2.y, onCurve: true });
        }
        currByMaster[m] = { ...segs[m].p3 };
      }
    } else if (type === 'Z') {
      if (currentByMaster[0].length > 0) {
        finalizeContourTuple();
        for (let m = 0; m < mCount; m++) currentByMaster[m] = [];
      }
      for (let m = 0; m < mCount; m++) {
        currByMaster[m] = { ...startByMaster[m] };
      }
    }
  }

  if (currentByMaster[0].length > 0) {
    finalizeContourTuple();
  }

  return rawContoursByMaster;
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

