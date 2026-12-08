import * as opentype from 'opentype.js';
import {
  FontMetadata,
  FontProject,
  GlyphData,
  IvsGlyphVariant,
  formatIvsVariantKey,
} from '../../types';
import { compileFont, CompileFontOptions } from './compilerCore';
import { validateFontProject, stripInvalidPixelData } from './validation';
import { openTypePathToContours } from './paths';
import { SCREEN_BASELINE_Y, resolveBaselineY } from './constants';
import { isIOSDevice } from '../platform';

export const MAX_IMPORT_FONT_BYTES = 30 * 1024 * 1024; // 30 MB

interface OpentypeLocalizedEntry {
  ja?: string;
  en?: string;
  [lang: string]: string | undefined;
}

interface OpentypeNameSection {
  preferredFamily?: OpentypeLocalizedEntry;
  preferredSubfamily?: OpentypeLocalizedEntry;
  fontFamily?: OpentypeLocalizedEntry;
  fontSubfamily?: OpentypeLocalizedEntry;
  designer?: OpentypeLocalizedEntry;
  designerURL?: OpentypeLocalizedEntry;
  copyright?: OpentypeLocalizedEntry;
  license?: OpentypeLocalizedEntry;
  licenseURL?: OpentypeLocalizedEntry;
  version?: OpentypeLocalizedEntry;
  manufacturer?: OpentypeLocalizedEntry;
  description?: OpentypeLocalizedEntry;
}

interface OpentypeNameTable extends OpentypeNameSection {
  windows?: OpentypeNameSection;
  unicode?: OpentypeNameSection;
  macintosh?: OpentypeNameSection;
}

/**
 * Sanitize a filename component so path traversal (../, /, \) or illegal characters
 * cannot leak into downloaded file names or ZIP archive entries.
 */
export function sanitizeFontFilenamePart(value: string | undefined, fallback: string): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return fallback;
  const safe = trimmed
    .replace(/\.\.+/g, '_')
    .replace(/[^a-zA-Z0-9_\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff-]/g, '_')
    .replace(/^_+|_+$/g, '');
  return safe || fallback;
}

/**
 * Build the consistent export filename used by downloads, shares, and @font-face CSS snippets.
 */
export function buildExportFontFilename(
  metadata: Partial<FontMetadata> | undefined,
  format: 'otf' | 'ttf' = 'otf',
  pattern?: string
): string {
  const safeFamily = sanitizeFontFilenamePart(metadata?.familyName, 'CustomFont');
  const safeStyle = sanitizeFontFilenamePart(metadata?.styleName, 'Regular');
  const safeVersion = sanitizeFontFilenamePart(metadata?.version, '1.000');
  const trimmedPattern = pattern?.trim();
  if (!trimmedPattern || trimmedPattern === '{family}-{style}') {
    return `${safeFamily}-${safeStyle}.${format}`;
  }
  const replaced = trimmedPattern
    .replace(/\{family\}/g, safeFamily)
    .replace(/\{style\}/g, safeStyle)
    .replace(/\{version\}/g, safeVersion);
  const safeStem = sanitizeFontFilenamePart(replaced, `${safeFamily}-${safeStyle}`);
  return `${safeStem}.${format}`;
}

/**
 * Throw when the project fails validation, so callers never receive a
 * font built from invalid outlines. compileFont throws the same error,
 * but the explicit check keeps the failure visible at the export entry point.
 */
function assertValidFontProject(project: FontProject): void {
  // Strip broken pixelData first so one broken glyph does not block the
  // export of the remaining glyphs.
  const validation = validateFontProject(stripInvalidPixelData(project).project);
  if (!validation.valid) {
    throw new Error(`フォントの検証に失敗しました: ${validation.errors.join(' / ')}`);
  }
}

/**
 * Share or download the generated font file (.otf or .ttf).
 * Supports iPadOS/iOS native Share Sheet (ファイルに保存 / AirDrop) and direct download fallback.
 */
export async function shareOrDownloadFont(
  project: FontProject,
  format: 'otf' | 'ttf' = 'otf',
  options?: CompileFontOptions & { filenamePattern?: string }
): Promise<{ method: 'share' | 'download' | 'cancelled'; filename: string; warnings: string[] }> {
  assertValidFontProject(project);
  const { buffer, warnings } = compileFont(project, { ...options, format, skipBlobUrl: true });
  const filename = buildExportFontFilename(project.metadata, format, options?.filenamePattern);
  const mimeType = format === 'ttf' ? 'font/ttf' : 'font/otf';
  const blob = new Blob([buffer], { type: mimeType });

  // Check for iPad / iPhone / Safari touch device (isIOSDevice covers
  // iPadOS 13+ Safari with a Macintosh user agent; see src/utils/platform.ts)
  const isAppleDevice = isIOSDevice();

  if (isAppleDevice && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: mimeType });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${project.metadata.familyName || 'フォント'} (${format.toUpperCase()})`,
          text: `フォントファイル: ${filename}`,
        });
        return { method: 'share', filename, warnings };
      }
    } catch (shareErr: unknown) {
      if (shareErr instanceof Error && shareErr.name === 'AbortError') {
        return { method: 'cancelled', filename, warnings };
      }
      console.warn('Web Share failed, falling back to download:', shareErr);
    }
  }

  // Standard safe download link with delayed revocation for Safari
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    try {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (_) {}
  }, 60000);

  return { method: 'download', filename, warnings };
}

/**
 * Download the generated font file (.otf CFF or .ttf TrueType).
 * Returns the non-fatal compile warnings (e.g. kern pairs dropped
 * from the kern table, empty IVS variants excluded) so the caller can
 * show them instead of silently discarding them.
 */
export function downloadFont(
  project: FontProject,
  format: 'otf' | 'ttf' = 'otf',
  options?: CompileFontOptions & { filenamePattern?: string }
): { warnings: string[] } {
  try {
    assertValidFontProject(project);
    const { buffer, warnings } = compileFont(project, { ...options, format, skipBlobUrl: true });
    const mimeType = format === 'ttf' ? 'font/ttf' : 'font/otf';
    const blob = new Blob([buffer], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildExportFontFilename(project.metadata, format, options?.filenamePattern);
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } catch (_) {}
    }, 60000);
    return { warnings };
  } catch (err) {
    console.error('Failed to export font:', err);
    throw err;
  }
}

/**
 * What loadFontFromFile could not carry over into the project, so the
 * caller can tell the user instead of silently dropping it.
 */
export interface FontImportReport {
  /** Glyphs without any Unicode value (.notdef, ligatures, alternates). */
  noUnicodeGlyphs: number;
  noUnicodeGlyphNames: string[];
  /** Glyphs whose Unicode was already taken by an earlier glyph (first one wins). */
  duplicateUnicodes: number;
  duplicateUnicodeLabels: string[];
  /** kern-table pairs found in the file (none of them are imported). */
  kerningPairsSkipped: number;
  /** A kern or GPOS table exists, so kerning data was present but not imported. */
  kerningTablesPresent: boolean;
}

function countKernTablePairs(font: opentype.Font): number {
  try {
    const tables = (font.tables as Record<string, unknown> | undefined)?.kern as
      | { tables?: Array<{ pairs?: Record<string, unknown> }> }
      | undefined;
    if (!tables || !Array.isArray(tables.tables)) return 0;
    let count = 0;
    for (const table of tables.tables) {
      const pairs = table?.pairs;
      if (pairs && typeof pairs === 'object') count += Object.keys(pairs).length;
    }
    return count;
  } catch {
    return 0;
  }
}

/**
 * Parse an uploaded font file (TTF/OTF) into project glyphs
 */
export async function loadFontFromFile(
  file: File
): Promise<{
  metadata: Partial<FontMetadata>;
  glyphs: Record<number, GlyphData>;
  ivsVariants?: Record<string, IvsGlyphVariant>;
  report: FontImportReport;
}> {
  if (typeof file.size === 'number' && file.size > MAX_IMPORT_FONT_BYTES) {
    throw new Error(
      `ファイルサイズが大きすぎます（${Math.round(file.size / (1024 * 1024))}MB / 上限 ${Math.round(MAX_IMPORT_FONT_BYTES / (1024 * 1024))}MB）。`
    );
  }
  const arrayBuffer = await file.arrayBuffer();
  if (arrayBuffer.byteLength > MAX_IMPORT_FONT_BYTES) {
    throw new Error(
      `ファイルサイズが大きすぎます（上限 ${Math.round(MAX_IMPORT_FONT_BYTES / (1024 * 1024))}MB）。`
    );
  }
  const headerBytes = new Uint8Array(arrayBuffer.slice(0, 4));
  const isWoff2Magic =
    headerBytes.length >= 4 &&
    headerBytes[0] === 0x77 && // 'w'
    headerBytes[1] === 0x4f && // 'O'
    headerBytes[2] === 0x46 && // 'F'
    headerBytes[3] === 0x32;   // '2'
  if (isWoff2Magic || /\.woff2$/i.test(file.name)) {
    throw new Error(
      'WOFF2形式には直接対応していないため、TTF / OTF / WOFF形式に変換してから読み込んでください。'
    );
  }
  const font = opentype.parse(arrayBuffer);

  const upm = font.unitsPerEm || 1000;
  const scale = 1000 / upm;
  const os2 = font.tables?.os2 as Record<string, unknown> | undefined;
  const post = font.tables?.post as Record<string, unknown> | undefined;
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
  const scaledCapHeight =
    typeof os2?.sCapHeight === 'number' && Number.isFinite(os2.sCapHeight) && os2.sCapHeight > 0
      ? Math.round(os2.sCapHeight * scale)
      : undefined;
  const scaledXHeight =
    typeof os2?.sxHeight === 'number' && Number.isFinite(os2.sxHeight) && os2.sxHeight > 0
      ? Math.round(os2.sxHeight * scale)
      : undefined;
  const parsedWeightClass =
    typeof os2?.usWeightClass === 'number' && Number.isFinite(os2.usWeightClass) && os2.usWeightClass > 0
      ? Math.max(1, Math.min(1000, Math.round(os2.usWeightClass)))
      : undefined;
  const parsedWidthClass =
    typeof os2?.usWidthClass === 'number' && Number.isFinite(os2.usWidthClass) && os2.usWidthClass > 0
      ? Math.max(1, Math.min(9, Math.round(os2.usWidthClass)))
      : undefined;
  const parsedVendorId =
    typeof os2?.achVendID === 'string' && os2.achVendID.trim().length > 0
      ? os2.achVendID.trim().slice(0, 4)
      : undefined;
  const parsedItalicAngle =
    typeof post?.italicAngle === 'number' && Number.isFinite(post.italicAngle)
      ? post.italicAngle
      : undefined;
  const parsedIsFixedPitch =
    post?.isFixedPitch !== undefined ? Boolean(post.isFixedPitch) : undefined;
  const hhea = font.tables?.hhea as Record<string, unknown> | undefined;
  const scaledLineGap =
    typeof hhea?.lineGap === 'number' && Number.isFinite(hhea.lineGap)
      ? Math.round(hhea.lineGap * scale)
      : typeof os2?.sTypoLineGap === 'number' && Number.isFinite(os2.sTypoLineGap)
        ? Math.round(os2.sTypoLineGap * scale)
        : undefined;
  const scaledTypoAscender =
    typeof os2?.sTypoAscender === 'number' && Number.isFinite(os2.sTypoAscender)
      ? Math.round(os2.sTypoAscender * scale)
      : undefined;
  const scaledTypoDescender =
    typeof os2?.sTypoDescender === 'number' && Number.isFinite(os2.sTypoDescender)
      ? Math.round(os2.sTypoDescender * scale)
      : undefined;
  const scaledTypoLineGap =
    typeof os2?.sTypoLineGap === 'number' && Number.isFinite(os2.sTypoLineGap)
      ? Math.round(os2.sTypoLineGap * scale)
      : undefined;
  const scaledWinAscent =
    typeof os2?.usWinAscent === 'number' && Number.isFinite(os2.usWinAscent) && os2.usWinAscent >= 0
      ? Math.round(os2.usWinAscent * scale)
      : undefined;
  const scaledWinDescent =
    typeof os2?.usWinDescent === 'number' && Number.isFinite(os2.usWinDescent) && os2.usWinDescent >= 0
      ? Math.round(os2.usWinDescent * scale)
      : undefined;
  const names = (font.names || {}) as unknown as OpentypeNameTable;
  const parsedManufacturer =
    names.manufacturer?.en ||
    names.manufacturer?.ja ||
    undefined;
  const parsedDescription =
    names.description?.en ||
    names.description?.ja ||
    undefined;

  const metadata: Partial<FontMetadata> = {
    familyName:
      names.windows?.preferredFamily?.ja ||
      names.windows?.preferredFamily?.en ||
      names.windows?.fontFamily?.ja ||
      names.windows?.fontFamily?.en ||
      names.unicode?.preferredFamily?.en ||
      names.unicode?.fontFamily?.en ||
      names.macintosh?.preferredFamily?.en ||
      names.macintosh?.fontFamily?.en ||
      names.preferredFamily?.en ||
      names.fontFamily?.en ||
      names.fontFamily?.ja ||
      file.name.replace(/\.[^/.]+$/, ''),
    styleName:
      names.windows?.preferredSubfamily?.en ||
      names.windows?.fontSubfamily?.en ||
      names.unicode?.preferredSubfamily?.en ||
      names.unicode?.fontSubfamily?.en ||
      names.macintosh?.preferredSubfamily?.en ||
      names.macintosh?.fontSubfamily?.en ||
      names.preferredSubfamily?.en ||
      names.fontSubfamily?.en ||
      'Regular',
    designer:
      names.windows?.designer?.en ||
      names.unicode?.designer?.en ||
      names.designer?.en ||
      names.designer?.ja ||
      '',
    designerUrl:
      names.windows?.designerURL?.en ||
      names.unicode?.designerURL?.en ||
      names.designerURL?.en ||
      names.designerURL?.ja ||
      '',
    copyright:
      names.windows?.copyright?.en ||
      names.unicode?.copyright?.en ||
      names.copyright?.en ||
      names.copyright?.ja ||
      '',
    license:
      names.windows?.license?.en ||
      names.unicode?.license?.en ||
      names.license?.en ||
      names.license?.ja ||
      '',
    licenseUrl:
      names.windows?.licenseURL?.en ||
      names.unicode?.licenseURL?.en ||
      names.licenseURL?.en ||
      names.licenseURL?.ja ||
      '',
    version:
      names.windows?.version?.en ||
      names.unicode?.version?.en ||
      names.version?.en ||
      '1.000',
    unitsPerEm: 1000,
    ascender: importBaselineY,
    descender: resolvedDescender,
    ...(scaledCapHeight !== undefined ? { capHeight: scaledCapHeight } : {}),
    ...(scaledXHeight !== undefined ? { xHeight: scaledXHeight } : {}),
    ...(scaledLineGap !== undefined ? { lineGap: scaledLineGap } : {}),
    ...(scaledTypoAscender !== undefined ? { typoAscender: scaledTypoAscender } : {}),
    ...(scaledTypoDescender !== undefined ? { typoDescender: scaledTypoDescender } : {}),
    ...(scaledTypoLineGap !== undefined ? { typoLineGap: scaledTypoLineGap } : {}),
    ...(scaledWinAscent !== undefined ? { winAscent: scaledWinAscent } : {}),
    ...(scaledWinDescent !== undefined ? { winDescent: scaledWinDescent } : {}),
    ...(parsedManufacturer !== undefined ? { manufacturer: parsedManufacturer } : {}),
    ...(parsedDescription !== undefined ? { description: parsedDescription } : {}),
    ...(parsedWeightClass !== undefined ? { usWeightClass: parsedWeightClass } : {}),
    ...(parsedWidthClass !== undefined ? { usWidthClass: parsedWidthClass } : {}),
    ...(parsedVendorId !== undefined ? { vendorId: parsedVendorId } : {}),
    ...(parsedItalicAngle !== undefined ? { italicAngle: parsedItalicAngle } : {}),
    ...(parsedIsFixedPitch !== undefined ? { isFixedPitch: parsedIsFixedPitch } : {}),
  };

  const glyphs: Record<number, GlyphData> = {};
  const report: FontImportReport = {
    noUnicodeGlyphs: 0,
    noUnicodeGlyphNames: [],
    duplicateUnicodes: 0,
    duplicateUnicodeLabels: [],
    kerningPairsSkipped: countKernTablePairs(font),
    kerningTablesPresent: Boolean(
      (font.tables as Record<string, unknown> | undefined)?.kern ||
        (font.tables as Record<string, unknown> | undefined)?.GPOS
    ),
  };

  // Collect cmap format 14 Unicode Variation Sequences (NonDefaultUVS mappings)
  const ivsPairsByGlyphIndex = new Map<number, { baseUnicode: number; selectorCode: number }[]>();
  const rawCmap = (font.tables as Record<string, unknown> | undefined)?.cmap as
    | {
        varSelectorList?: Record<
          string,
          {
            varSelector?: number;
            nonDefaultUVS?: {
              uvsMappings?: Record<string, { unicodeValue?: number; glyphID?: number }>;
            };
          }
        >;
      }
    | undefined;
  if (rawCmap?.varSelectorList && typeof rawCmap.varSelectorList === 'object') {
    for (const [selKey, rec] of Object.entries(rawCmap.varSelectorList)) {
      const selectorCode =
        typeof rec?.varSelector === 'number' && Number.isInteger(rec.varSelector)
          ? rec.varSelector
          : Number(selKey);
      if (!Number.isInteger(selectorCode) || selectorCode <= 0 || selectorCode > 0x10ffff) continue;
      const mappings = rec?.nonDefaultUVS?.uvsMappings;
      if (!mappings || typeof mappings !== 'object') continue;
      for (const mapping of Object.values(mappings)) {
        const baseUnicode = mapping?.unicodeValue;
        const glyphID = mapping?.glyphID;
        if (
          typeof baseUnicode === 'number' &&
          Number.isInteger(baseUnicode) &&
          baseUnicode > 0 &&
          baseUnicode <= 0x10ffff &&
          typeof glyphID === 'number' &&
          Number.isInteger(glyphID) &&
          glyphID > 0
        ) {
          const list = ivsPairsByGlyphIndex.get(glyphID) || [];
          list.push({ baseUnicode, selectorCode });
          ivsPairsByGlyphIndex.set(glyphID, list);
        }
      }
    }
  }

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
    if (unicodes.length === 0 && ivsTargets.length === 0) {
      // .notdef, ligature and alternate glyphs have no Unicode: they
      // cannot be addressed by character, so they are skipped — but the
      // skip is counted and reported instead of happening silently.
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
      let charStr = '';
      try {
        charStr = String.fromCodePoint(u);
      } catch {
        charStr = '';
      }

      glyphs[u] = {
        unicode: u,
        char: charStr,
        name: g.name || (charStr ? `uni${u.toString(16).toUpperCase().padStart(4, '0')}` : `glyph${u}`),
        advanceWidth: normalizedAdvance > 0 ? normalizedAdvance : 1000,
        lsb: normalizedLsb,
        contours: JSON.parse(JSON.stringify(contours)),
        modified: true,
      };
    }

    for (const { baseUnicode, selectorCode } of ivsTargets) {
      const ivsKey = formatIvsVariantKey(baseUnicode, selectorCode);
      if (ivsVariants[ivsKey]) continue;
      let baseChar = '';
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
          advanceWidth: normalizedAdvance > 0 ? normalizedAdvance : 1000,
          lsb: normalizedLsb,
          contours: JSON.parse(JSON.stringify(contours)),
          modified: true,
        },
        updatedAt: Date.now(),
      };
    }
  }

  return {
    metadata,
    glyphs,
    ...(Object.keys(ivsVariants).length > 0 ? { ivsVariants } : {}),
    report,
  };
}
