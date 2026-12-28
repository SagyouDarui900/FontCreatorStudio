import type * as opentype from 'opentype.js';
import type { FontProject } from '../../types';
import type { CmapFormat14Mapping } from './cmapTable';
import { computeOs2Ranges } from './compilerOs2Ranges';
import { inferWeightClassFromStyleName } from './compilerHelpers';

export interface ConfigureOs2AndMetadataInput {
  project: FontProject;
  font: opentype.Font;
  glyphsList: opentype.Glyph[];
  ivsCmapMappings: CmapFormat14Mapping[];
  upm: number;
  safeAscender: number;
  safeDescender: number;
  outlineYMax: number | null;
  outlineYMin: number | null;
  totalAdvanceWidth: number;
  countedAdvanceGlyphs: number;
  minUnicode: number;
  maxUnicode: number;
}

export interface Os2AndMetadataResult {
  rawFamily: string;
  rawStyle: string;
  englishDisplayFamily: string;
  englishDisplayStyle: string;
  postScriptName: string;
  safeWeightClass: number;
  isItalic: boolean;
  isBold: boolean;
  isRegularSelection: boolean;
  safeItalicAngle: number;
  asc: number;
  desc: number;
  lineGap: number;
}

/**
 * Computes sanitized OpenType naming metadata, weight/style flags, and returns
 * resolved line metrics without touching the Font instance.
 */
export function resolveFontNamesAndFlags(
  project: FontProject,
  totalAdvanceWidth: number,
  countedAdvanceGlyphs: number,
  upm: number
) {
  const rawFamily = (project.metadata.familyName || '').trim() || 'CustomFont';
  const rawStyle = (project.metadata.styleName || '').trim() || 'Regular';
  const englishDisplayFamily =
    rawFamily.replace(/[^\x20-\x7e]/g, ' ').replace(/\s+/g, ' ').trim() || 'CustomJapaneseFont';
  const englishDisplayStyle =
    rawStyle.replace(/[^\x20-\x7e]/g, ' ').replace(/\s+/g, ' ').trim() || 'Regular';
  const safeAsciiFamily = rawFamily.replace(/[^a-zA-Z0-9]/g, '') || 'CustomJapaneseFont';
  const safeAsciiStyle = rawStyle.replace(/[^a-zA-Z0-9]/g, '') || 'Regular';
  const psStyle = safeAsciiStyle.slice(0, 20);
  const psFamilyMax = Math.max(1, 63 - psStyle.length - 1);
  const postScriptName = `${safeAsciiFamily.slice(0, psFamilyMax)}-${psStyle}`;

  const rawWeight = project.metadata.usWeightClass;
  const inferredWeightClass = inferWeightClassFromStyleName(rawStyle);
  let safeWeightClass =
    typeof rawWeight === 'number' && Number.isFinite(rawWeight)
      ? Math.max(1, Math.min(1000, Math.round(rawWeight)))
      : inferredWeightClass;

  const styleLower = rawStyle.toLowerCase();
  const isItalic =
    styleLower.includes('italic') ||
    styleLower.includes('oblique') ||
    (typeof project.metadata.italicAngle === 'number' &&
      Number.isFinite(project.metadata.italicAngle) &&
      Math.abs(project.metadata.italicAngle) > 0.01);
  const isBold =
    safeWeightClass >= 700 ||
    (/\bbold\b/i.test(rawStyle) && !/(semi|demi|extra|ultra)/i.test(rawStyle));
  if (isBold && safeWeightClass < 700) {
    safeWeightClass = 700;
  }
  const isRegularSelection = safeWeightClass === 400 && !isBold && !isItalic;

  const avgWidth =
    countedAdvanceGlyphs > 0
      ? Math.round(totalAdvanceWidth / countedAdvanceGlyphs)
      : Math.round(upm * 0.5);

  const safeItalicAngle =
    typeof project.metadata.italicAngle === 'number' && Number.isFinite(project.metadata.italicAngle)
      ? project.metadata.italicAngle
      : 0;

  return {
    rawFamily,
    rawStyle,
    englishDisplayFamily,
    englishDisplayStyle,
    postScriptName,
    safeWeightClass,
    isItalic,
    isBold,
    isRegularSelection,
    avgWidth,
    safeItalicAngle,
  };
}

/**
 * Populates OS/2 v4, Unicode/codepage range bits, typographic/Win line metrics,
 * fsSelection flags, and matching hhea ascent/descent/lineGap values on `font`.
 */
export function applyOs2TableConfig({
  project,
  font,
  glyphsList,
  ivsCmapMappings,
  upm,
  safeAscender,
  safeDescender,
  outlineYMax,
  outlineYMin,
  avgWidth,
  safeWeightClass,
  isBold,
  isItalic,
  isRegularSelection,
  safeItalicAngle,
  minUnicode,
  maxUnicode,
}: Omit<ConfigureOs2AndMetadataInput, 'totalAdvanceWidth' | 'countedAdvanceGlyphs'> & {
  avgWidth: number;
  safeWeightClass: number;
  isBold: boolean;
  isItalic: boolean;
  isRegularSelection: boolean;
  safeItalicAngle: number;
}): { asc: number; desc: number; lineGap: number } {
  (font as any).weightClass = isBold ? 700 : 400;
  (font as any).italicAngle = safeItalicAngle;

  if (!font.tables) {
    (font as any).tables = {};
  }
  if (!font.tables.os2) {
    font.tables.os2 = {} as any;
  }

  const rawWidth = project.metadata.usWidthClass;
  const safeWidthClass =
    typeof rawWidth === 'number' && Number.isFinite(rawWidth)
      ? Math.max(1, Math.min(9, Math.round(rawWidth)))
      : 5;

  font.tables.os2.version = 4;
  font.tables.os2.xAvgCharWidth = avgWidth;
  font.tables.os2.usWeightClass = safeWeightClass;
  font.tables.os2.usWidthClass = safeWidthClass;
  font.tables.os2.fsType = 0x0000;
  font.tables.os2.sFamilyClass = 0;
  font.tables.os2.panose = [2, 0, 5, 3, 0, 0, 0, 0, 0, 0];

  const os2Ranges = computeOs2Ranges(
    glyphsList.map((glyph) => (typeof glyph.unicode === 'number' ? glyph.unicode : 0)),
    ivsCmapMappings
  );
  font.tables.os2.ulCodePageRange1 = os2Ranges.ulCodePageRange1;
  font.tables.os2.ulCodePageRange2 = os2Ranges.ulCodePageRange2;
  font.tables.os2.ulUnicodeRange1 = os2Ranges.ulUnicodeRange1;
  font.tables.os2.ulUnicodeRange2 = os2Ranges.ulUnicodeRange2;
  font.tables.os2.ulUnicodeRange3 = os2Ranges.ulUnicodeRange3;
  font.tables.os2.ulUnicodeRange4 = os2Ranges.ulUnicodeRange4;

  const safeVendorId = (project.metadata.vendorId || 'OTED')
    .replace(/[^\x20-\x7e]/g, ' ')
    .padEnd(4, ' ')
    .slice(0, 4);
  font.tables.os2.achVendID = safeVendorId;

  const asc = safeAscender;
  const desc = safeDescender;
  const lineGap =
    typeof project.metadata.lineGap === 'number' &&
    Number.isFinite(project.metadata.lineGap) &&
    project.metadata.lineGap >= 0
      ? Math.round(project.metadata.lineGap)
      : 0;

  const rawWinAscent = project.metadata.winAscent;
  const rawWinDescent = project.metadata.winDescent;
  font.tables.os2.usWinAscent = Math.max(
    0,
    Math.min(
      0xffff,
      Math.round(
        typeof rawWinAscent === 'number' && Number.isFinite(rawWinAscent)
          ? rawWinAscent
          : Math.max(asc, outlineYMax ?? asc)
      )
    )
  );
  font.tables.os2.usWinDescent = Math.max(
    0,
    Math.min(
      0xffff,
      Math.round(
        typeof rawWinDescent === 'number' && Number.isFinite(rawWinDescent)
          ? rawWinDescent
          : Math.max(Math.abs(desc), outlineYMin !== null && outlineYMin < 0 ? -outlineYMin : 0)
      )
    )
  );
  font.tables.os2.sTypoAscender =
    typeof project.metadata.typoAscender === 'number' && Number.isFinite(project.metadata.typoAscender)
      ? Math.round(project.metadata.typoAscender)
      : asc;
  font.tables.os2.sTypoDescender =
    typeof project.metadata.typoDescender === 'number' && Number.isFinite(project.metadata.typoDescender)
      ? Math.round(project.metadata.typoDescender)
      : desc;
  font.tables.os2.sTypoLineGap =
    typeof project.metadata.typoLineGap === 'number' && Number.isFinite(project.metadata.typoLineGap)
      ? Math.round(project.metadata.typoLineGap)
      : lineGap;
  font.tables.os2.sCapHeight =
    typeof project.metadata.capHeight === 'number' &&
    Number.isFinite(project.metadata.capHeight) &&
    project.metadata.capHeight > 0
      ? Math.round(project.metadata.capHeight)
      : Math.round(upm * 0.7);
  font.tables.os2.sxHeight =
    typeof project.metadata.xHeight === 'number' &&
    Number.isFinite(project.metadata.xHeight) &&
    project.metadata.xHeight > 0
      ? Math.round(project.metadata.xHeight)
      : Math.round(upm * 0.5);
  font.tables.os2.fsSelection =
    (isBold ? 0x0020 : 0) |
    (isItalic ? 0x0001 : 0) |
    (isRegularSelection ? 0x0040 : 0) |
    0x0080;
  font.tables.os2.usFirstCharIndex = maxUnicode > 0 ? Math.min(0xffff, minUnicode) : 32;
  font.tables.os2.usLastCharIndex = Math.min(0xffff, maxUnicode > 0 ? maxUnicode : 32);

  if (!font.tables.hhea) {
    font.tables.hhea = {} as any;
  }
  font.tables.hhea.ascender = asc;
  font.tables.hhea.descender = desc;
  font.tables.hhea.lineGap = lineGap;

  return { asc, desc, lineGap };
}
