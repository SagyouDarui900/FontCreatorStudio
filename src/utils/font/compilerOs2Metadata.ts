import type * as opentype from 'opentype.js';
import type { FontProject } from '../../types';
import type { CmapFormat14Mapping } from './cmapTable';
import { computeOs2Ranges } from './compilerOs2Ranges';
import { asMutableOpenTypeFont, inferWeightClassFromStyleName } from './compilerHelpers';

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
  const mutableFont = asMutableOpenTypeFont(font);
  mutableFont.weightClass = isBold ? 700 : 400;
  mutableFont.italicAngle = safeItalicAngle;

  if (!mutableFont.tables) {
    mutableFont.tables = {};
  }
  const os2Table = mutableFont.tables.os2 ?? (mutableFont.tables.os2 = {});

  const rawWidth = project.metadata.usWidthClass;
  const safeWidthClass =
    typeof rawWidth === 'number' && Number.isFinite(rawWidth)
      ? Math.max(1, Math.min(9, Math.round(rawWidth)))
      : 5;

  os2Table.version = 4;
  os2Table.xAvgCharWidth = avgWidth;
  os2Table.usWeightClass = safeWeightClass;
  os2Table.usWidthClass = safeWidthClass;
  os2Table.fsType = 0x0000;
  os2Table.sFamilyClass = 0;
  os2Table.panose = [2, 0, 5, 3, 0, 0, 0, 0, 0, 0];

  const os2Ranges = computeOs2Ranges(
    glyphsList.map((glyph) => (typeof glyph.unicode === 'number' ? glyph.unicode : 0)),
    ivsCmapMappings
  );
  os2Table.ulCodePageRange1 = os2Ranges.ulCodePageRange1;
  os2Table.ulCodePageRange2 = os2Ranges.ulCodePageRange2;
  os2Table.ulUnicodeRange1 = os2Ranges.ulUnicodeRange1;
  os2Table.ulUnicodeRange2 = os2Ranges.ulUnicodeRange2;
  os2Table.ulUnicodeRange3 = os2Ranges.ulUnicodeRange3;
  os2Table.ulUnicodeRange4 = os2Ranges.ulUnicodeRange4;

  const safeVendorId = (project.metadata.vendorId || 'OTED')
    .replace(/[^\x20-\x7e]/g, ' ')
    .padEnd(4, ' ')
    .slice(0, 4);
  os2Table.achVendID = safeVendorId;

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
  os2Table.usWinAscent = Math.max(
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
  os2Table.usWinDescent = Math.max(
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
  os2Table.sTypoAscender =
    typeof project.metadata.typoAscender === 'number' && Number.isFinite(project.metadata.typoAscender)
      ? Math.round(project.metadata.typoAscender)
      : asc;
  os2Table.sTypoDescender =
    typeof project.metadata.typoDescender === 'number' && Number.isFinite(project.metadata.typoDescender)
      ? Math.round(project.metadata.typoDescender)
      : desc;
  os2Table.sTypoLineGap =
    typeof project.metadata.typoLineGap === 'number' && Number.isFinite(project.metadata.typoLineGap)
      ? Math.round(project.metadata.typoLineGap)
      : lineGap;
  os2Table.sCapHeight =
    typeof project.metadata.capHeight === 'number' &&
    Number.isFinite(project.metadata.capHeight) &&
    project.metadata.capHeight > 0
      ? Math.round(project.metadata.capHeight)
      : Math.round(upm * 0.7);
  os2Table.sxHeight =
    typeof project.metadata.xHeight === 'number' &&
    Number.isFinite(project.metadata.xHeight) &&
    project.metadata.xHeight > 0
      ? Math.round(project.metadata.xHeight)
      : Math.round(upm * 0.5);
  os2Table.fsSelection =
    (isBold ? 0x0020 : 0) |
    (isItalic ? 0x0001 : 0) |
    (isRegularSelection ? 0x0040 : 0) |
    0x0080;
  os2Table.usFirstCharIndex = maxUnicode > 0 ? Math.min(0xffff, minUnicode) : 32;
  os2Table.usLastCharIndex = Math.min(0xffff, maxUnicode > 0 ? maxUnicode : 32);

  const hheaTable = mutableFont.tables.hhea ?? (mutableFont.tables.hhea = {});
  hheaTable.ascender = asc;
  hheaTable.descender = desc;
  hheaTable.lineGap = lineGap;

  return { asc, desc, lineGap };
}
