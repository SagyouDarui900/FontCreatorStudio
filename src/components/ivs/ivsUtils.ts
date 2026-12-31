import { GlyphData } from '../../types';
import { cloneContours } from '../../utils/customParts';

export const IVS_COLLECTION_OPTIONS = ['Adobe-Japan1', 'Moji_Joho', 'SVS', 'Custom'] as const;

export type IvsPresetCategoryFilter =
  | 'all'
  | 'featured'
  | 'JIS90/2004例示'
  | '人名・地名'
  | '常用・旧字';

export function hasGlyphArtwork(glyph?: GlyphData): boolean {
  if (!glyph) return false;
  if (glyph.contours && glyph.contours.length > 0) return true;
  if (glyph.pixelData?.data && glyph.pixelData.data.some((d) => d !== 0)) return true;
  return false;
}

export function cloneGlyphData(glyph: GlyphData, fallbackName: string, upm: number): GlyphData {
  return {
    unicode: glyph.unicode,
    char: glyph.char,
    name: fallbackName,
    advanceWidth: glyph.advanceWidth ?? upm,
    lsb: glyph.lsb ?? Math.round(50 * (upm / 1000)),
    contours: cloneContours(glyph.contours || []),
    ...(glyph.vertAdvanceHeight !== undefined
      ? { vertAdvanceHeight: glyph.vertAdvanceHeight }
      : {}),
    ...(glyph.vertOriginY !== undefined ? { vertOriginY: glyph.vertOriginY } : {}),
    ...(glyph.vectorContoursBackup
      ? {
          vectorContoursBackup: cloneContours(glyph.vectorContoursBackup),
        }
      : {}),
    ...(glyph.pixelData
      ? {
          pixelData: {
            ...glyph.pixelData,
            data: [...glyph.pixelData.data],
          },
        }
      : {}),
    ...(glyph.anchors?.length
      ? { anchors: glyph.anchors.map((a) => ({ ...a })) }
      : {}),
    modified: true,
  };
}

export function parseBaseCharOrCode(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const hexMatch = /^(?:U\+|0x)?([0-9a-fA-F]{4,6})$/i.exec(trimmed);
  if (hexMatch && ([...trimmed].length > 1 || trimmed.startsWith('U+') || trimmed.startsWith('0x'))) {
    const parsed = parseInt(hexMatch[1], 16);
    if (Number.isInteger(parsed) && parsed > 0 && parsed <= 0x10ffff) {
      return parsed;
    }
    return null;
  }
  const code = trimmed.codePointAt(0);
  return code && code > 0 && code <= 0x10ffff ? code : null;
}
