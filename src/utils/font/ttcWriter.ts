import * as opentype from 'opentype.js';
import { FontProject } from '../../types';
import { compileFont } from './compilerCore';
import { injectSfntTables } from './kernTable';

const TTC_MAGIC = 0x74746366; // 'ttcf'
const SFNT_HEADER_SIZE = 12;
const TABLE_RECORD_SIZE = 16;

export interface TtcFaceSummary {
  index: number;
  familyName: string;
  styleName: string;
  postScriptName: string;
  glyphCount: number;
  isCff: boolean;
}

export interface TtcCollectionInfo {
  versionMajor: number;
  versionMinor: number;
  faceCount: number;
  faces: TtcFaceSummary[];
}

export interface TtcBuildStats {
  buffer: ArrayBuffer;
  faceCount: number;
  totalRawBytes: number;
  deduplicatedTables: number;
  savedBytes: number;
}

function calcTableChecksum(bytes: Uint8Array): number {
  const paddedLen = (bytes.length + 3) & ~3;
  let sum = 0;
  for (let i = 0; i < paddedLen; i += 4) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    const b3 = bytes[i + 3] ?? 0;
    sum = (sum + (((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0)) >>> 0;
  }
  return sum >>> 0;
}

function fnv1aHashBytes(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

interface ParsedSfntFace {
  sfntVersion: number;
  searchRange: number;
  entrySelector: number;
  rangeShift: number;
  tables: Array<{ tag: string; checkSum: number; data: Uint8Array }>;
}

function parseSfntFaceAtOffset(bytes: Uint8Array, faceOffset: number): ParsedSfntFace {
  if (!Number.isSafeInteger(faceOffset) || faceOffset < 0 || faceOffset + SFNT_HEADER_SIZE > bytes.length) {
    throw new Error('TTC/SFNT ヘッダが不正または破損しています');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sfntVersion = view.getUint32(faceOffset, false);
  const numTables = view.getUint16(faceOffset + 4, false);
  const searchRange = view.getUint16(faceOffset + 6, false);
  const entrySelector = view.getUint16(faceOffset + 8, false);
  const rangeShift = view.getUint16(faceOffset + 10, false);

  if (faceOffset + SFNT_HEADER_SIZE + numTables * TABLE_RECORD_SIZE > bytes.length) {
    throw new Error('TTC/SFNT テーブルディレクトリがバッファ範囲を超えています');
  }

  const tables: ParsedSfntFace['tables'] = [];
  for (let i = 0; i < numTables; i++) {
    const recOff = faceOffset + SFNT_HEADER_SIZE + i * TABLE_RECORD_SIZE;
    const tag = String.fromCharCode(
      bytes[recOff],
      bytes[recOff + 1],
      bytes[recOff + 2],
      bytes[recOff + 3]
    );
    const checkSum = view.getUint32(recOff + 4, false);
    const offset = view.getUint32(recOff + 8, false);
    const length = view.getUint32(recOff + 12, false);
    if (offset + length > bytes.length) {
      throw new Error(`TTCテーブル "${tag}" のオフセットが不正です`);
    }
    const copy = new Uint8Array(length);
    copy.set(bytes.subarray(offset, offset + length));
    tables.push({ tag, checkSum, data: copy });
  }

  return { sfntVersion, searchRange, entrySelector, rangeShift, tables };
}

/**
 * Check whether an ArrayBuffer starts with the TrueType Collection ('ttcf') signature.
 */
export function isTtcBuffer(buffer: ArrayBuffer): boolean {
  if (!buffer || buffer.byteLength < 12) return false;
  const view = new DataView(buffer);
  return view.getUint32(0, false) === TTC_MAGIC;
}

/**
 * Build a TrueType Collection (.ttc) binary from multiple standalone SFNT (.ttf/.otf)
 * buffers with SFNT table deduplication across faces (identical `cmap`, `GPOS`, `GSUB`,
 * `glyf`, etc. tables are stored once and referenced cleanly by every face).
 */
export function buildTtcFromSfntBuffers(sfntBuffers: ArrayBuffer[]): TtcBuildStats {
  if (!sfntBuffers || sfntBuffers.length === 0) {
    throw new Error('TTCコレクションに含めるフォントデータがありません');
  }

  const parsedFaces = sfntBuffers.map((buf) => parseSfntFaceAtOffset(new Uint8Array(buf), 0));
  const totalRawBytes = sfntBuffers.reduce((acc, b) => acc + b.byteLength, 0);

  const numFonts = parsedFaces.length;
  const ttcHeaderSize = 12 + numFonts * 4;

  // Compute offset of each face's SFNT header + table directory
  const faceHeaderOffsets: number[] = [];
  let cursor = ttcHeaderSize;
  for (const face of parsedFaces) {
    faceHeaderOffsets.push(cursor);
    cursor += SFNT_HEADER_SIZE + face.tables.length * TABLE_RECORD_SIZE;
  }

  // Deduplicate identical tables by (tag + length + hash) with byte equality verification
  const sharedBuckets = new Map<
    string,
    Array<{ data: Uint8Array; checkSum: number; offset: number }>
  >();
  const storedChunks: Array<{ offset: number; data: Uint8Array }> = [];
  const faceTableRefs: Array<
    Array<{ tag: string; checkSum: number; offset: number; length: number }>
  > = [];

  let deduplicatedTables = 0;
  let savedBytes = 0;

  for (const face of parsedFaces) {
    const refs: Array<{ tag: string; checkSum: number; offset: number; length: number }> = [];
    for (const tbl of face.tables) {
      const bucketKey = `${tbl.tag}:${tbl.data.length}:${fnv1aHashBytes(tbl.data)}`;
      const bucket = sharedBuckets.get(bucketKey) || [];
      const existing = bucket.find((cand) => bytesEqual(cand.data, tbl.data));

      if (existing) {
        deduplicatedTables++;
        savedBytes += (tbl.data.length + 3) & ~3;
        refs.push({
          tag: tbl.tag,
          checkSum: existing.checkSum,
          offset: existing.offset,
          length: tbl.data.length,
        });
      } else {
        const alignedOffset = cursor;
        const paddedLen = (tbl.data.length + 3) & ~3;
        const checkSum = calcTableChecksum(tbl.data);
        const entry = { data: tbl.data, checkSum, offset: alignedOffset };
        bucket.push(entry);
        sharedBuckets.set(bucketKey, bucket);
        storedChunks.push({ offset: alignedOffset, data: tbl.data });
        cursor += paddedLen;
        refs.push({
          tag: tbl.tag,
          checkSum,
          offset: alignedOffset,
          length: tbl.data.length,
        });
      }
    }
    faceTableRefs.push(refs);
  }

  const outBuf = new ArrayBuffer(cursor);
  const outBytes = new Uint8Array(outBuf);
  const view = new DataView(outBuf);

  // 'ttcf' Header (v1.0)
  view.setUint32(0, TTC_MAGIC, false);
  view.setUint16(4, 1, false); // majorVersion
  view.setUint16(6, 0, false); // minorVersion
  view.setUint32(8, numFonts, false);
  for (let i = 0; i < numFonts; i++) {
    view.setUint32(12 + i * 4, faceHeaderOffsets[i] >>> 0, false);
  }

  // Write each face's SFNT header + TableDirectory
  for (let fIdx = 0; fIdx < numFonts; fIdx++) {
    const face = parsedFaces[fIdx];
    const refs = faceTableRefs[fIdx];
    const base = faceHeaderOffsets[fIdx];

    view.setUint32(base, face.sfntVersion >>> 0, false);
    view.setUint16(base + 4, refs.length, false);
    view.setUint16(base + 6, face.searchRange, false);
    view.setUint16(base + 8, face.entrySelector, false);
    view.setUint16(base + 10, face.rangeShift, false);

    refs.forEach((ref, idx) => {
      const recOff = base + SFNT_HEADER_SIZE + idx * TABLE_RECORD_SIZE;
      for (let c = 0; c < 4; c++) {
        outBytes[recOff + c] = ref.tag.charCodeAt(c) & 0xff;
      }
      view.setUint32(recOff + 4, ref.checkSum >>> 0, false);
      view.setUint32(recOff + 8, ref.offset >>> 0, false);
      view.setUint32(recOff + 12, ref.length >>> 0, false);
    });
  }

  // Write shared table data payloads
  for (const chunk of storedChunks) {
    outBytes.set(chunk.data, chunk.offset);
  }

  return {
    buffer: outBuf,
    faceCount: numFonts,
    totalRawBytes,
    deduplicatedTables,
    savedBytes,
  };
}

/**
 * Compile multiple FontProject definitions into a TrueType Collection (.ttc) buffer
 * with table deduplication, returning detailed container stats.
 */
export async function compileTtcDetailed(
  projects: FontProject[],
  options?: {
    format?: 'ttf' | 'otf';
    scaleFactor?: number;
    mergeOverlaps?: boolean;
    balanceSideBearings?: boolean;
    ttfTolerance?: number;
    includeLegacyKern?: boolean;
    onProgress?: (progress: {
      percent: number;
      stage: string;
      current?: number;
      total?: number;
      label?: string;
    }) => void;
  }
): Promise<TtcBuildStats> {
  if (!projects || projects.length === 0) {
    throw new Error('TTCコレクションに含めるフォントプロジェクトがありません');
  }

  const targetFormat = options?.format === 'otf' ? 'otf' : 'ttf';
  const total = Math.max(1, projects.length);
  const compiledBuffers: ArrayBuffer[] = [];
  for (let i = 0; i < projects.length; i++) {
    const proj = projects[i];
    const faceLabel = proj.metadata?.styleName || `書体 ${i + 1}`;
    const basePct = Math.round((i / total) * 90);
    options?.onProgress?.({
      percent: basePct,
      stage: `TTC書体「${faceLabel}」をコンパイル中...`,
      current: i,
      total,
      label: faceLabel,
    });
    const res = compileFont(proj, {
      format: targetFormat,
      scaleFactor: options?.scaleFactor,
      mergeOverlaps: options?.mergeOverlaps ?? false,
      balanceSideBearings: options?.balanceSideBearings ?? false,
      ...(options?.ttfTolerance !== undefined ? { ttfTolerance: options.ttfTolerance } : {}),
      ...(options?.includeLegacyKern !== undefined ? { includeLegacyKern: options.includeLegacyKern } : {}),
      normalizeWinding: true,
      skipBlobUrl: true,
      onProgress: ({ percent, stage }) => {
        const span = 90 / total;
        options?.onProgress?.({
          percent: Math.round(basePct + (percent / 100) * span),
          stage: `${faceLabel}: ${stage}`,
          current: i,
          total,
          label: faceLabel,
        });
      },
    });
    compiledBuffers.push(res.buffer);
  }

  options?.onProgress?.({
    percent: 94,
    stage: 'TTCテーブル重複排除・結合中...',
    current: total,
    total,
    label: 'TTC',
  });
  const stats = buildTtcFromSfntBuffers(compiledBuffers);
  options?.onProgress?.({
    percent: 100,
    stage: '完了',
    current: total,
    total,
    label: 'TTC',
  });
  return stats;
}

/**
 * Extract a standalone SFNT (.ttf / .otf) ArrayBuffer for face `faceIndex` from a `.ttc` container.
 */
export function extractSfntFromTtc(buffer: ArrayBuffer, faceIndex: number): ArrayBuffer {
  if (!isTtcBuffer(buffer)) {
    throw new Error('有効な TTC (' + "'ttcf'" + ') ファイルではありません');
  }
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const numFonts = view.getUint32(8, false);
  if (numFonts === 0 || numFonts > 1024 || 12 + numFonts * 4 > buffer.byteLength) {
    throw new Error('TTCヘッダのオフセットテーブルがファイルサイズを超えています（破損または不完全なTTCファイルです）');
  }
  if (!Number.isInteger(faceIndex) || faceIndex < 0 || faceIndex >= numFonts) {
    throw new Error(`TTC内の書体インデックス (${faceIndex}) が範囲外です（全 ${numFonts} 書体）`);
  }

  const faceOffset = view.getUint32(12 + faceIndex * 4, false);
  const parsed = parseSfntFaceAtOffset(bytes, faceOffset);

  // Assemble a tight standalone SFNT container using injectSfntTables primitive
  const baseHeaderOnly = new ArrayBuffer(SFNT_HEADER_SIZE);
  new DataView(baseHeaderOnly).setUint32(0, parsed.sfntVersion, false);

  return injectSfntTables(
    baseHeaderOnly,
    parsed.tables.map((t) => ({ tag: t.tag, data: t.data })),
    { sfntVersion: parsed.sfntVersion }
  );
}

/**
 * Inspect all font faces inside a `.ttc` collection buffer and extract their
 * family/style/PostScript names and glyph counts.
 */
export function inspectTtcBuffer(buffer: ArrayBuffer): TtcCollectionInfo {
  if (!isTtcBuffer(buffer)) {
    throw new Error('有効な TTC コレクションファイルではありません');
  }
  const view = new DataView(buffer);
  const versionMajor = view.getUint16(4, false);
  const versionMinor = view.getUint16(6, false);
  const faceCount = view.getUint32(8, false);
  if (faceCount === 0 || faceCount > 256 || 12 + faceCount * 4 > buffer.byteLength) {
    throw new Error(`TTC内の書体数 (${faceCount}) またはヘッダが不正です`);
  }

  const faces: TtcFaceSummary[] = [];
  for (let i = 0; i < faceCount; i++) {
    const sfntBuf = extractSfntFromTtc(buffer, i);
    const font = opentype.parse(sfntBuf);
    const names = (font.names || {}) as unknown as Record<string, Record<string, string> | undefined>;
    const win = (names.windows || {}) as unknown as Record<string, Record<string, string> | undefined>;
    const familyName =
      win.preferredFamily?.ja ||
      win.preferredFamily?.en ||
      win.fontFamily?.ja ||
      win.fontFamily?.en ||
      names.preferredFamily?.en ||
      names.fontFamily?.en ||
      `Face ${i + 1}`;
    const styleName =
      win.preferredSubfamily?.en ||
      win.fontSubfamily?.en ||
      names.preferredSubfamily?.en ||
      names.fontSubfamily?.en ||
      'Regular';
    const postScriptName =
      names.postScriptName?.en || `${familyName}-${styleName}`.replace(/\s+/g, '');

    faces.push({
      index: i,
      familyName,
      styleName,
      postScriptName,
      glyphCount: font.glyphs.length,
      isCff: Boolean((font.tables as Record<string, unknown>)?.cff),
    });
  }

  return {
    versionMajor,
    versionMinor,
    faceCount,
    faces,
  };
}
