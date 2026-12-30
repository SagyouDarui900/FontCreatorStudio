import * as opentype from 'opentype.js';
import {
  FontMetadata,
  GlyphData,
  IvsGlyphVariant,
  OpenTypeFeaturesConfig,
  formatIvsVariantKey,
} from '../../types';
import { createDefaultOpenTypeFeatures } from './projectDefaults';
import { openTypePathToContours } from './paths';
import { SCREEN_BASELINE_Y, resolveBaselineY } from './constants';
import { extractSfntFromTtc, isTtcBuffer } from './ttcWriter';
import { cloneContours } from '../customParts';
import {
  collectImportedIvsPairsByGlyphIndex,
  extractImportedFontMetadata,
  extractImportedGsubFeatures,
  extractImportedKerningPairs,
} from './ioImportTables';

export const MAX_IMPORT_FONT_BYTES = 30 * 1024 * 1024; // 30 MB
export const MAX_DECOMPRESSED_WOFF2_BYTES = 100 * 1024 * 1024; // 100 MB

/**
 * What loadFontFromFile carried over or could not carry over into the project,
 * so the caller can import OpenType data and report anything dropped.
 */
export interface FontImportReport {
  /** Unreferenced glyphs without any Unicode value (.notdef, unreferenced alternates). */
  noUnicodeGlyphs: number;
  noUnicodeGlyphNames: string[];
  /** Glyphs whose Unicode was already taken by an earlier glyph (first one wins). */
  duplicateUnicodes: number;
  duplicateUnicodeLabels: string[];
  /** Kerning pairs from kern/GPOS that could not be mapped or exceeded the import limit. */
  kerningPairsSkipped: number;
  /** Number of kerning pairs successfully imported into project.kerning. */
  kerningPairsImported: number;
  /** A kern or GPOS table exists in the font. */
  kerningTablesPresent: boolean;
  /** Number of GSUB vertical substitution rules imported. */
  verticalSubstitutionsImported: number;
  /** Number of GSUB ligature rules imported. */
  ligaturesImported: number;
  /** Number of unencoded glyphs referenced by GSUB that were preserved as internalGlyphs. */
  internalGlyphsImported: number;
}

/**
 * Parse an uploaded font file (TTF/OTF/WOFF/WOFF2/TTC) into project glyphs,
 * kerning pairs, IVS variants, and OpenType GSUB rules + internal glyphs.
 */
export async function loadFontFromFile(
  file: File,
  options?: { ttcFaceIndex?: number }
): Promise<{
  metadata: Partial<FontMetadata>;
  glyphs: Record<number, GlyphData>;
  ivsVariants?: Record<string, IvsGlyphVariant>;
  internalGlyphs?: Record<string, GlyphData>;
  kerning?: Record<string, number>;
  openTypeFeatures?: OpenTypeFeaturesConfig;
  report: FontImportReport;
}> {
  if (typeof file.size === 'number' && file.size > MAX_IMPORT_FONT_BYTES) {
    throw new Error(
      `ファイルサイズが大きすぎます（${Math.round(file.size / (1024 * 1024))}MB / 上限 ${Math.round(MAX_IMPORT_FONT_BYTES / (1024 * 1024))}MB）。`
    );
  }
  const rawArrayBuffer = await file.arrayBuffer();
  if (rawArrayBuffer.byteLength > MAX_IMPORT_FONT_BYTES) {
    throw new Error(
      `ファイルサイズが大きすぎます（上限 ${Math.round(MAX_IMPORT_FONT_BYTES / (1024 * 1024))}MB）。`
    );
  }

  let parseBuffer = rawArrayBuffer;
  const headerBytes = new Uint8Array(rawArrayBuffer.slice(0, 4));
  const isWoff2Magic =
    headerBytes.length >= 4 &&
    headerBytes[0] === 0x77 && // 'w'
    headerBytes[1] === 0x4f && // 'O'
    headerBytes[2] === 0x46 && // 'F'
    headerBytes[3] === 0x32;   // '2'

  if (isWoff2Magic || /\.woff2$/i.test(file.name)) {
    const limitErrPrefix = 'WOFF2展開後のサイズが上限';
    if (isWoff2Magic && rawArrayBuffer.byteLength >= 20) {
      const declaredSfntSize = new DataView(rawArrayBuffer).getUint32(16, false);
      if (declaredSfntSize > MAX_DECOMPRESSED_WOFF2_BYTES) {
        throw new Error(
          `${limitErrPrefix}（${Math.round(MAX_DECOMPRESSED_WOFF2_BYTES / (1024 * 1024))}MB）を超えています。`
        );
      }
    }
    try {
      const { default: decompressWoff2 } = await import('woff2-encoder/decompress');
      const decompressed = await decompressWoff2(new Uint8Array(rawArrayBuffer));
      if (!decompressed || decompressed.byteLength === 0) {
        throw new Error('empty output');
      }
      if (decompressed.byteLength > MAX_DECOMPRESSED_WOFF2_BYTES) {
        throw new Error(
          `${limitErrPrefix}（${Math.round(MAX_DECOMPRESSED_WOFF2_BYTES / (1024 * 1024))}MB）を超えています。`
        );
      }
      const copied = new Uint8Array(decompressed.byteLength);
      copied.set(decompressed);
      parseBuffer = copied.buffer;
    } catch (err) {
      if (err instanceof Error && err.message.startsWith(limitErrPrefix)) {
        throw err;
      }
      throw new Error(
        'WOFF2ファイルの展開に失敗しました。破損しているか非対応の形式です。',
        { cause: err }
      );
    }
  }

  if (isTtcBuffer(parseBuffer) || /\.ttc$/i.test(file.name)) {
    if (!isTtcBuffer(parseBuffer)) {
      throw new Error('有効な TTC コレクションファイルではありません。');
    }
    parseBuffer = extractSfntFromTtc(parseBuffer, options?.ttcFaceIndex ?? 0);
  }

  const font = opentype.parse(parseBuffer);

  const upm = font.unitsPerEm || 1000;
  const scale = 1000 / upm;
  const tablesObj = (font.tables || {}) as Record<string, unknown>;
  const os2 = tablesObj.os2 as Record<string, unknown> | undefined;
  const rawAscender =
    typeof font.ascender === 'number' && Number.isFinite(font.ascender) && font.ascender > 0
      ? font.ascender
      : typeof os2?.sTypoAscender === 'number' && Number.isFinite(os2.sTypoAscender) && os2.sTypoAscender > 0
        ? os2.sTypoAscender
        : (SCREEN_BASELINE_Y / 1000) * upm;
  const rawDescender =
    typeof font.descender === 'number' && Number.isFinite(font.descender) && font.descender < 0
      ? font.descender
      : typeof os2?.sTypoDescender === 'number' && Number.isFinite(os2.sTypoDescender) && os2.sTypoDescender < 0
        ? os2.sTypoDescender
        : ((SCREEN_BASELINE_Y - 1000) / 1000) * upm;

  const scaledAscender = Math.round(rawAscender * scale);
  const importBaselineY = resolveBaselineY(scaledAscender, 1000);
  const scaledDescender = Math.round(rawDescender * scale);
  const resolvedDescender = scaledDescender < 0 ? scaledDescender : importBaselineY - 1000;

  const metadata = extractImportedFontMetadata(
    font,
    tablesObj,
    file.name,
    scale,
    importBaselineY,
    resolvedDescender
  );

  // Pre-scan glyph index <-> primary Unicode mapping so kerning and GSUB lookups
  // can resolve glyph indices accurately.
  const primaryUnicodeByGlyphIndex = new Map<number, number>();
  const firstGlyphIndexByUnicode = new Map<number, number>();
  for (let i = 0; i < font.glyphs.length; i++) {
    const g = font.glyphs.get(i);
    if (!g) continue;
    const gUnicodes: number[] = [];
    if (typeof g.unicode === 'number' && g.unicode > 0 && g.unicode <= 0x10ffff) {
      gUnicodes.push(g.unicode);
    }
    if (Array.isArray(g.unicodes)) {
      for (const u of g.unicodes) {
        if (typeof u === 'number' && u > 0 && u <= 0x10ffff && !gUnicodes.includes(u)) {
          gUnicodes.push(u);
        }
      }
    }
    if (gUnicodes.length > 0) {
      primaryUnicodeByGlyphIndex.set(i, gUnicodes[0]);
      for (const u of gUnicodes) {
        if (!firstGlyphIndexByUnicode.has(u)) {
          firstGlyphIndexByUnicode.set(u, i);
        }
      }
    }
  }

  // Extract GSUB vertical substitutions ('vert', 'vrt2') and ligatures ('liga', 'dlig', 'rlig')
  const { importedVertSubs, importedLigatures, referencedInternalIdByGlyphIndex } =
    extractImportedGsubFeatures(tablesObj, font, primaryUnicodeByGlyphIndex);

  // Extract pair kerning from kern table + opentype font.kerningPairs + GPOS PairPos (Type 2)
  const { importedKerning, kerningPairsImported, kerningPairsSkipped } =
    extractImportedKerningPairs(tablesObj, font, primaryUnicodeByGlyphIndex, scale);

  const glyphs: Record<number, GlyphData> = {};
  const internalGlyphs: Record<string, GlyphData> = {};
  const report: FontImportReport = {
    noUnicodeGlyphs: 0,
    noUnicodeGlyphNames: [],
    duplicateUnicodes: 0,
    duplicateUnicodeLabels: [],
    kerningPairsSkipped,
    kerningPairsImported,
    kerningTablesPresent: Boolean(tablesObj.kern || tablesObj.gpos || tablesObj.GPOS),
    verticalSubstitutionsImported: importedVertSubs.length,
    ligaturesImported: importedLigatures.length,
    internalGlyphsImported: 0,
  };

  const ivsPairsByGlyphIndex = collectImportedIvsPairsByGlyphIndex(tablesObj);
  const ivsVariants: Record<string, IvsGlyphVariant> = {};

  for (let i = 0; i < font.glyphs.length; i++) {
    const g = font.glyphs.get(i);
    if (!g) continue;

    const unicodes: number[] = [];
    if (typeof g.unicode === 'number' && g.unicode > 0) {
      unicodes.push(g.unicode);
    }
    if (Array.isArray(g.unicodes)) {
      for (const u of g.unicodes) {
        if (typeof u === 'number' && u > 0 && !unicodes.includes(u)) {
          unicodes.push(u);
        }
      }
    }
    const ivsTargets = ivsPairsByGlyphIndex.get(i) || [];
    const referencedInternalId = referencedInternalIdByGlyphIndex.get(i);
    if (unicodes.length === 0 && ivsTargets.length === 0 && !referencedInternalId) {
      // Unreferenced .notdef or unreferenced alternate glyphs have no Unicode
      // and no active GSUB reference: count and report instead of silent drop.
      report.noUnicodeGlyphs++;
      if (report.noUnicodeGlyphNames.length < 5 && g.name) {
        report.noUnicodeGlyphNames.push(g.name);
      }
      continue;
    }

    // Retrieve normalized 1000 UPM path from opentype.js at the font's resolved baseline
    const path = g.getPath(0, importBaselineY, 1000);
    const contours = openTypePathToContours(path, importBaselineY, true);
    const normalizedAdvance = Math.round((g.advanceWidth ?? upm) * scale);
    const normalizedLsb =
      typeof g.leftSideBearing === 'number' && Number.isFinite(g.leftSideBearing)
        ? Math.round(g.leftSideBearing * scale)
        : 50;

    for (const u of unicodes) {
      if (u <= 0 || u > 0x10ffff) continue;
      if (glyphs[u] !== undefined) {
        // Two glyphs sharing one Unicode: keep the first one instead of
        // silently letting the later glyph overwrite the earlier one.
        report.duplicateUnicodes++;
        if (report.duplicateUnicodeLabels.length < 5) {
          report.duplicateUnicodeLabels.push(`U+${u.toString(16).toUpperCase()}`);
        }
        continue;
      }
      let charStr: string;
      try {
        charStr = String.fromCodePoint(u);
      } catch {
        charStr = '';
      }

      glyphs[u] = {
        unicode: u,
        char: charStr,
        name: g.name || (charStr ? `uni${u.toString(16).toUpperCase().padStart(4, '0')}` : `glyph${u}`),
        advanceWidth: Number.isFinite(normalizedAdvance) && normalizedAdvance >= 0 ? normalizedAdvance : 1000,
        lsb: normalizedLsb,
        contours: cloneContours(contours),
        modified: true,
      };
    }

    if (referencedInternalId) {
      internalGlyphs[referencedInternalId] = {
        unicode: 0,
        char: '',
        name: g.name || referencedInternalId,
        advanceWidth: Number.isFinite(normalizedAdvance) && normalizedAdvance >= 0 ? normalizedAdvance : 1000,
        lsb: normalizedLsb,
        contours: cloneContours(contours),
        modified: true,
      };
      report.internalGlyphsImported++;
    }

    for (const { baseUnicode, selectorCode } of ivsTargets) {
      const ivsKey = formatIvsVariantKey(baseUnicode, selectorCode);
      if (ivsVariants[ivsKey]) continue;
      let baseChar: string;
      try {
        baseChar = String.fromCodePoint(baseUnicode);
      } catch {
        baseChar = '';
      }
      const baseHex = baseUnicode.toString(16).toUpperCase().padStart(4, '0');
      const selHex = selectorCode.toString(16).toUpperCase().padStart(4, '0');
      ivsVariants[ivsKey] = {
        id: ivsKey,
        baseUnicode,
        selectorCode,
        glyph: {
          unicode: baseUnicode,
          char: baseChar,
          name: g.name || `uni${baseHex}.u${selHex}`,
          advanceWidth: Number.isFinite(normalizedAdvance) && normalizedAdvance >= 0 ? normalizedAdvance : 1000,
          lsb: normalizedLsb,
          contours: cloneContours(contours),
          modified: true,
        },
        updatedAt: Date.now(),
      };
    }
  }

  let openTypeFeatures: OpenTypeFeaturesConfig | undefined;
  if (importedVertSubs.length > 0 || importedLigatures.length > 0) {
    const defaults = createDefaultOpenTypeFeatures();
    openTypeFeatures = {
      ...defaults,
      enabled: true,
      verticalWriting: {
        ...defaults.verticalWriting,
        enabled: importedVertSubs.length > 0 ? true : defaults.verticalWriting.enabled,
        substitutions:
          importedVertSubs.length > 0 ? importedVertSubs : defaults.verticalWriting.substitutions,
      },
      ligatures:
        importedLigatures.length > 0 ? importedLigatures : defaults.ligatures,
    };
  }

  return {
    metadata,
    glyphs,
    ...(Object.keys(ivsVariants).length > 0 ? { ivsVariants } : {}),
    ...(Object.keys(internalGlyphs).length > 0 ? { internalGlyphs } : {}),
    ...(kerningPairsImported > 0 ? { kerning: importedKerning } : {}),
    ...(openTypeFeatures ? { openTypeFeatures } : {}),
    report,
  };
}
