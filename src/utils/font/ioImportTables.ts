import type * as opentype from 'opentype.js';
import { FontMetadata } from '../../types';

export interface OpentypeLocalizedEntry {
  ja?: string;
  en?: string;
  [lang: string]: string | undefined;
}

export interface OpentypeNameSection {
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

export interface OpentypeNameTable extends OpentypeNameSection {
  windows?: OpentypeNameSection;
  unicode?: OpentypeNameSection;
  macintosh?: OpentypeNameSection;
}

const MAX_COVERAGE_GLYPHS = 65_536;

export interface CoverageTableLike {
  format?: number;
  glyphs?: number[];
  ranges?: Array<{ start: number; end: number; index?: number }>;
}

export interface ClassDefTableLike {
  format?: number;
  startGlyph?: number;
  classes?: number[];
  ranges?: Array<{ start: number; end: number; classId: number }>;
}

export interface OpenTypeFeatureLookupTable {
  features?: Array<{
    tag?: string;
    feature?: { lookupListIndexes?: number[] };
    lookupListIndexes?: number[];
  }>;
  lookups?: Array<{ lookupType?: number; subtables?: Array<Record<string, unknown>> }>;
}

export function expandCoverageTable(cov: CoverageTableLike | undefined | null): number[] {
  if (!cov || typeof cov !== 'object') return [];
  if (cov.format === 1 && Array.isArray(cov.glyphs)) {
    return cov.glyphs
      .slice(0, MAX_COVERAGE_GLYPHS)
      .filter((g) => typeof g === 'number' && Number.isInteger(g) && g >= 0 && g <= 0xffff);
  }
  if (cov.format === 2 && Array.isArray(cov.ranges)) {
    const out: number[] = [];
    for (const r of cov.ranges) {
      if (!r || typeof r.start !== 'number' || typeof r.end !== 'number') continue;
      if (!Number.isFinite(r.start) || !Number.isFinite(r.end)) continue;
      const start = Math.max(0, Math.floor(r.start));
      const end = Math.min(0xffff, Math.floor(r.end));
      if (end < start) continue;
      const baseIndex =
        typeof r.index === 'number' && Number.isInteger(r.index) && r.index >= 0
          ? r.index
          : out.length;
      if (baseIndex >= MAX_COVERAGE_GLYPHS) continue;
      const cappedEnd = Math.min(end, start + (MAX_COVERAGE_GLYPHS - baseIndex) - 1);
      for (let g = start; g <= cappedEnd; g++) {
        out[baseIndex + (g - start)] = g;
      }
    }
    return out;
  }
  return [];
}

export function lookupClassDef(classDef: ClassDefTableLike | undefined | null, glyphId: number): number {
  if (!classDef || typeof classDef !== 'object') return 0;
  if (classDef.format === 1 && typeof classDef.startGlyph === 'number' && Array.isArray(classDef.classes)) {
    const idx = glyphId - classDef.startGlyph;
    if (idx >= 0 && idx < classDef.classes.length) {
      return classDef.classes[idx] ?? 0;
    }
    return 0;
  }
  if (classDef.format === 2 && Array.isArray(classDef.ranges)) {
    for (const r of classDef.ranges) {
      if (r && glyphId >= r.start && glyphId <= r.end) {
        return r.classId ?? 0;
      }
    }
  }
  return 0;
}

export function formatImportedKerningKey(leftUnicode: number, rightUnicode: number): string {
  if (leftUnicode !== 44 && rightUnicode !== 44) {
    try {
      const leftChar = String.fromCodePoint(leftUnicode);
      const rightChar = String.fromCodePoint(rightUnicode);
      if (leftChar && rightChar) {
        return `${leftChar},${rightChar}`;
      }
    } catch {
      // Fallback to U+XXXX format
    }
  }
  const lHex = leftUnicode.toString(16).toUpperCase().padStart(4, '0');
  const rHex = rightUnicode.toString(16).toUpperCase().padStart(4, '0');
  return `U+${lHex},U+${rHex}`;
}

export function unwrapExtensionSubtables(
  lookup: { lookupType?: number; subtables?: Array<Record<string, unknown>> } | undefined,
  expectedExtensionType: number,
  expectedDirectType: number
): Array<Record<string, unknown>> {
  if (!lookup || !Array.isArray(lookup.subtables)) return [];
  if (lookup.lookupType === expectedDirectType) {
    return lookup.subtables;
  }
  if (lookup.lookupType === expectedExtensionType) {
    const unwrapped: Array<Record<string, unknown>> = [];
    for (const st of lookup.subtables) {
      if (!st || typeof st !== 'object') continue;
      const extType = st.extensionLookupType as number | undefined;
      if (extType === expectedDirectType && st.extension && typeof st.extension === 'object') {
        unwrapped.push(st.extension as Record<string, unknown>);
      }
    }
    return unwrapped;
  }
  return [];
}

export function collectFeatureLookupsByTag(
  table: OpenTypeFeatureLookupTable | undefined,
  tags: string[]
): Array<{ tag: string; lookup: { lookupType?: number; subtables?: Array<Record<string, unknown>> } }> {
  if (!table || !Array.isArray(table.features) || !Array.isArray(table.lookups)) return [];
  const tagSet = new Set(tags);
  const results: Array<{ tag: string; lookup: { lookupType?: number; subtables?: Array<Record<string, unknown>> } }> = [];
  const seen = new Set<string>();
  for (const feat of table.features) {
    if (!feat || typeof feat.tag !== 'string' || !tagSet.has(feat.tag)) continue;
    const indexes = feat.feature?.lookupListIndexes ?? feat.lookupListIndexes ?? [];
    for (const idx of indexes) {
      const key = `${feat.tag}:${idx}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const lookup = table.lookups[idx];
      if (lookup) results.push({ tag: feat.tag, lookup });
    }
  }
  return results;
}

export function extractImportedFontMetadata(
  font: opentype.Font,
  tablesObj: Record<string, unknown>,
  fileName: string,
  scale: number,
  importBaselineY: number,
  resolvedDescender: number
): Partial<FontMetadata> {
  const os2 = tablesObj.os2 as Record<string, unknown> | undefined;
  const post = tablesObj.post as Record<string, unknown> | undefined;
  const hhea = tablesObj.hhea as Record<string, unknown> | undefined;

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

  return {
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
      fileName.replace(/\.[^/.]+$/, ''),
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
}

export {
  extractImportedGsubFeatures,
  extractImportedKerningPairs,
  collectImportedIvsPairsByGlyphIndex,
} from './ioImportGsubKern';
