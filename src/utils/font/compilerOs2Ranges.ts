/**
 * OpenType OS/2 ulUnicodeRange & ulCodePageRange computation (OpenType spec 1.9.1).
 * Extracted from compilerCore.ts for clarity and isolated unit testing.
 */
export const UNICODE_RANGE_BITS: ReadonlyArray<{
  bit: number;
  ranges: ReadonlyArray<readonly [number, number]>;
}> = [
  { bit: 0, ranges: [[0x0000, 0x007f]] }, // Basic Latin
  { bit: 1, ranges: [[0x0080, 0x00ff]] }, // Latin-1 Supplement
  { bit: 2, ranges: [[0x0100, 0x017f]] }, // Latin Extended-A
  { bit: 3, ranges: [[0x0180, 0x024f]] }, // Latin Extended-B
  { bit: 4, ranges: [[0x0250, 0x02af], [0x1d00, 0x1d7f], [0x1d80, 0x1dbf]] }, // IPA Extensions
  { bit: 5, ranges: [[0x02b0, 0x02ff], [0xa700, 0xa71f]] }, // Spacing Modifier Letters
  { bit: 6, ranges: [[0x0300, 0x036f], [0x1dc0, 0x1dff]] }, // Combining Diacritical Marks
  { bit: 7, ranges: [[0x0370, 0x03ff]] }, // Greek and Coptic
  { bit: 8, ranges: [[0x2c80, 0x2cff]] }, // Coptic
  { bit: 9, ranges: [[0x0400, 0x04ff], [0x0500, 0x052f], [0x2de0, 0x2dff], [0xa640, 0xa69f]] }, // Cyrillic
  { bit: 10, ranges: [[0x0530, 0x058f]] }, // Armenian
  { bit: 11, ranges: [[0x0590, 0x05ff]] }, // Hebrew
  { bit: 12, ranges: [[0xa500, 0xa63f]] }, // Vai
  { bit: 13, ranges: [[0x0600, 0x06ff], [0x0750, 0x077f]] }, // Arabic
  { bit: 14, ranges: [[0x07c0, 0x07ff]] }, // NKo
  { bit: 15, ranges: [[0x0900, 0x097f]] }, // Devanagari
  { bit: 16, ranges: [[0x0980, 0x09ff]] }, // Bangla
  { bit: 17, ranges: [[0x0a00, 0x0a7f]] }, // Gurmukhi
  { bit: 18, ranges: [[0x0a80, 0x0aff]] }, // Gujarati
  { bit: 19, ranges: [[0x0b00, 0x0b7f]] }, // Odia
  { bit: 20, ranges: [[0x0b80, 0x0bff]] }, // Tamil
  { bit: 21, ranges: [[0x0c00, 0x0c7f]] }, // Telugu
  { bit: 22, ranges: [[0x0c80, 0x0cff]] }, // Kannada
  { bit: 23, ranges: [[0x0d00, 0x0d7f]] }, // Malayalam
  { bit: 24, ranges: [[0x0e00, 0x0e7f]] }, // Thai
  { bit: 25, ranges: [[0x0e80, 0x0eff]] }, // Lao
  { bit: 26, ranges: [[0x10a0, 0x10ff], [0x2d00, 0x2d2f]] }, // Georgian
  { bit: 27, ranges: [[0x1b00, 0x1b7f]] }, // Balinese
  { bit: 28, ranges: [[0x1100, 0x11ff]] }, // Hangul Jamo
  { bit: 29, ranges: [[0x1e00, 0x1eff], [0x2c60, 0x2c7f], [0xa720, 0xa7ff]] }, // Latin Extended Additional
  { bit: 30, ranges: [[0x1f00, 0x1fff]] }, // Greek Extended
  { bit: 31, ranges: [[0x2000, 0x206f], [0x2e00, 0x2e7f]] }, // General Punctuation
  { bit: 32, ranges: [[0x2070, 0x209f]] }, // Superscripts and Subscripts
  { bit: 33, ranges: [[0x20a0, 0x20cf]] }, // Currency Symbols
  { bit: 34, ranges: [[0x20d0, 0x20ff]] }, // Combining Diacritical Marks for Symbols
  { bit: 35, ranges: [[0x2100, 0x214f]] }, // Letterlike Symbols
  { bit: 36, ranges: [[0x2150, 0x218f]] }, // Number Forms
  { bit: 37, ranges: [[0x2190, 0x21ff], [0x27f0, 0x27ff], [0x2900, 0x297f], [0x2b00, 0x2bff]] }, // Arrows
  { bit: 38, ranges: [[0x2200, 0x22ff], [0x2a00, 0x2aff], [0x27c0, 0x27ef], [0x2980, 0x29ff]] }, // Mathematical Operators
  { bit: 39, ranges: [[0x2300, 0x23ff]] }, // Miscellaneous Technical
  { bit: 40, ranges: [[0x2400, 0x243f]] }, // Control Pictures
  { bit: 41, ranges: [[0x2440, 0x245f]] }, // Optical Character Recognition
  { bit: 42, ranges: [[0x2460, 0x24ff]] }, // Enclosed Alphanumerics
  { bit: 43, ranges: [[0x2500, 0x257f]] }, // Box Drawing
  { bit: 44, ranges: [[0x2580, 0x259f]] }, // Block Elements
  { bit: 45, ranges: [[0x25a0, 0x25ff]] }, // Geometric Shapes
  { bit: 46, ranges: [[0x2600, 0x26ff]] }, // Miscellaneous Symbols
  { bit: 47, ranges: [[0x2700, 0x27bf]] }, // Dingbats
  { bit: 48, ranges: [[0x3000, 0x303f]] }, // CJK Symbols and Punctuation
  { bit: 49, ranges: [[0x3040, 0x309f]] }, // Hiragana
  { bit: 50, ranges: [[0x30a0, 0x30ff], [0x31f0, 0x31ff]] }, // Katakana
  { bit: 51, ranges: [[0x3100, 0x312f], [0x31a0, 0x31bf]] }, // Bopomofo
  { bit: 52, ranges: [[0x3130, 0x318f]] }, // Hangul Compatibility Jamo
  { bit: 53, ranges: [[0xa840, 0xa87f]] }, // Phags-pa
  { bit: 54, ranges: [[0x3200, 0x32ff]] }, // Enclosed CJK Letters and Months
  { bit: 55, ranges: [[0x3300, 0x33ff]] }, // CJK Compatibility
  { bit: 56, ranges: [[0xac00, 0xd7af]] }, // Hangul Syllables
  { bit: 57, ranges: [[0x10000, 0x10ffff]] }, // Non-Plane 0
  { bit: 58, ranges: [[0x10900, 0x1091f]] }, // Phoenician
  { bit: 59, ranges: [[0x4e00, 0x9fff], [0x2e80, 0x2eff], [0x2f00, 0x2fdf], [0x2ff0, 0x2fff], [0x3400, 0x4dbf], [0x20000, 0x2a6df], [0x3190, 0x319f]] }, // CJK Unified Ideographs
  { bit: 60, ranges: [[0xe000, 0xf8ff]] }, // Private Use Area (plane 0)
  { bit: 61, ranges: [[0x31c0, 0x31ef], [0xf900, 0xfaff], [0x2f800, 0x2fa1f]] }, // CJK Strokes / Compatibility Ideographs
  { bit: 62, ranges: [[0xfb00, 0xfb4f]] }, // Alphabetic Presentation Forms
  { bit: 63, ranges: [[0xfb50, 0xfdff]] }, // Arabic Presentation Forms-A
  { bit: 64, ranges: [[0xfe20, 0xfe2f]] }, // Combining Half Marks
  { bit: 65, ranges: [[0xfe10, 0xfe1f], [0xfe30, 0xfe4f]] }, // Vertical Forms / CJK Compatibility Forms
  { bit: 66, ranges: [[0xfe50, 0xfe6f]] }, // Small Form Variants
  { bit: 67, ranges: [[0xfe70, 0xfeff]] }, // Arabic Presentation Forms-B
  { bit: 68, ranges: [[0xff00, 0xffef]] }, // Halfwidth and Fullwidth Forms
  { bit: 69, ranges: [[0xfff0, 0xffff]] }, // Specials
  { bit: 70, ranges: [[0x0f00, 0x0fff]] }, // Tibetan
  { bit: 71, ranges: [[0x0700, 0x074f]] }, // Syriac
  { bit: 72, ranges: [[0x0780, 0x07bf]] }, // Thaana
  { bit: 73, ranges: [[0x0d80, 0x0dff]] }, // Sinhala
  { bit: 74, ranges: [[0x1000, 0x109f]] }, // Myanmar
  { bit: 75, ranges: [[0x1200, 0x137f], [0x1380, 0x139f], [0x2d80, 0x2ddf]] }, // Ethiopic
  { bit: 76, ranges: [[0x13a0, 0x13ff]] }, // Cherokee
  { bit: 77, ranges: [[0x1400, 0x167f]] }, // Unified Canadian Aboriginal Syllabics
  { bit: 78, ranges: [[0x1680, 0x169f]] }, // Ogham
  { bit: 79, ranges: [[0x16a0, 0x16ff]] }, // Runic
  { bit: 80, ranges: [[0x1780, 0x17ff], [0x19e0, 0x19ff]] }, // Khmer
  { bit: 81, ranges: [[0x1800, 0x18af]] }, // Mongolian
  { bit: 82, ranges: [[0x2800, 0x28ff]] }, // Braille Patterns
  { bit: 83, ranges: [[0xa000, 0xa48f], [0xa490, 0xa4cf]] }, // Yi Syllables / Yi Radicals
  { bit: 84, ranges: [[0x1700, 0x171f], [0x1720, 0x173f], [0x1740, 0x175f], [0x1760, 0x177f]] }, // Tagalog / Hanunoo / Buhid / Tagbanwa
  { bit: 85, ranges: [[0x10300, 0x1032f]] }, // Old Italic
  { bit: 86, ranges: [[0x10330, 0x1034f]] }, // Gothic
  { bit: 87, ranges: [[0x10400, 0x1044f]] }, // Deseret
  { bit: 88, ranges: [[0x1d000, 0x1d0ff], [0x1d100, 0x1d1ff], [0x1d200, 0x1d24f]] }, // Musical Symbols
  { bit: 89, ranges: [[0x1d400, 0x1d7ff]] }, // Mathematical Alphanumeric Symbols
  { bit: 90, ranges: [[0xf0000, 0xffffd], [0x100000, 0x10fffd]] }, // Private Use (planes 15-16)
  { bit: 91, ranges: [[0xfe00, 0xfe0f], [0xe0100, 0xe01ef]] }, // Variation Selectors
  { bit: 92, ranges: [[0xe0000, 0xe007f]] }, // Tags
  { bit: 93, ranges: [[0x1900, 0x194f]] }, // Limbu
  { bit: 94, ranges: [[0x1950, 0x197f]] }, // Tai Le
  { bit: 95, ranges: [[0x1980, 0x19df]] }, // New Tai Lue
  { bit: 96, ranges: [[0x1a00, 0x1a1f]] }, // Buginese
  { bit: 97, ranges: [[0x2c00, 0x2c5f]] }, // Glagolitic
  { bit: 98, ranges: [[0x2d30, 0x2d7f]] }, // Tifinagh
  { bit: 99, ranges: [[0x4dc0, 0x4dff]] }, // Yijing Hexagram Symbols
  { bit: 100, ranges: [[0xa800, 0xa82f]] }, // Syloti Nagri
  { bit: 101, ranges: [[0x10000, 0x1007f], [0x10080, 0x100ff], [0x10100, 0x1013f]] }, // Linear B
  { bit: 102, ranges: [[0x10140, 0x1018f]] }, // Ancient Greek Numbers
  { bit: 103, ranges: [[0x10380, 0x1039f]] }, // Ugaritic
  { bit: 104, ranges: [[0x103a0, 0x103df]] }, // Old Persian
  { bit: 105, ranges: [[0x10450, 0x1047f]] }, // Shavian
  { bit: 106, ranges: [[0x10480, 0x104af]] }, // Osmanya
  { bit: 107, ranges: [[0x10800, 0x1083f]] }, // Cypriot Syllabary
  { bit: 108, ranges: [[0x10a00, 0x10a5f]] }, // Kharoshthi
  { bit: 109, ranges: [[0x1d300, 0x1d35f]] }, // Tai Xuan Jing Symbols
  { bit: 110, ranges: [[0x12000, 0x123ff], [0x12400, 0x1247f]] }, // Cuneiform
  { bit: 111, ranges: [[0x1d360, 0x1d37f]] }, // Counting Rod Numerals
  { bit: 112, ranges: [[0x1b80, 0x1bbf]] }, // Sundanese
  { bit: 113, ranges: [[0x1c00, 0x1c4f]] }, // Lepcha
  { bit: 114, ranges: [[0x1c50, 0x1c7f]] }, // Ol Chiki
  { bit: 115, ranges: [[0xa880, 0xa8df]] }, // Saurashtra
  { bit: 116, ranges: [[0xa900, 0xa92f]] }, // Kayah Li
  { bit: 117, ranges: [[0xa930, 0xa95f]] }, // Rejang
  { bit: 118, ranges: [[0xaa00, 0xaa5f]] }, // Cham
  { bit: 119, ranges: [[0x10190, 0x101cf]] }, // Ancient Symbols
  { bit: 120, ranges: [[0x101d0, 0x101ff]] }, // Phaistos Disc
  { bit: 121, ranges: [[0x102a0, 0x102df], [0x10280, 0x1029f], [0x10920, 0x1093f]] }, // Carian / Lycian / Lydian
  { bit: 122, ranges: [[0x1f030, 0x1f09f], [0x1f000, 0x1f02f]] }, // Domino / Mahjong Tiles
];

export interface Os2RangesResult {
  ulUnicodeRange1: number;
  ulUnicodeRange2: number;
  ulUnicodeRange3: number;
  ulUnicodeRange4: number;
  ulCodePageRange1: number;
  ulCodePageRange2: number;
}

/**
 * Compute OS/2 ulUnicodeRange1..4 and ulCodePageRange1..2 from compiled glyph
 * code points and IVS cmap mappings (OpenType spec 1.9.1).
 */
export function computeOs2Ranges(
  glyphUnicodes: Iterable<number>,
  ivsMappings: ReadonlyArray<{ selectorCode: number; baseUnicode: number }> = []
): Os2RangesResult {
  const unicodeRangeBits = new Set<number>();
  const markCodePoint = (u: number) => {
    if (u <= 0) return;
    for (const { bit, ranges } of UNICODE_RANGE_BITS) {
      if (unicodeRangeBits.has(bit)) continue;
      for (const [start, end] of ranges) {
        if (u >= start && u <= end) {
          unicodeRangeBits.add(bit);
          break;
        }
      }
    }
  };

  for (const u of glyphUnicodes) {
    markCodePoint(u);
  }
  for (const mapping of ivsMappings) {
    markCodePoint(mapping.selectorCode);
    markCodePoint(mapping.baseUnicode);
  }

  let uRange1 = 0;
  let uRange2 = 0;
  let uRange3 = 0;
  let uRange4 = 0;
  for (const bit of unicodeRangeBits) {
    if (bit < 32) uRange1 |= 1 << bit;
    else if (bit < 64) uRange2 |= 1 << (bit - 32);
    else if (bit < 96) uRange3 |= 1 << (bit - 64);
    else uRange4 |= 1 << (bit - 96);
  }

  // Normalize signed bitwise OR results to unsigned 32-bit ULONG values
  uRange1 >>>= 0;
  uRange2 >>>= 0;
  uRange3 >>>= 0;
  uRange4 >>>= 0;

  const hasUnicodeBit = (...bits: number[]): boolean => bits.some((b) => unicodeRangeBits.has(b));
  let ulCodePageRange1 = 0;
  if (hasUnicodeBit(0)) ulCodePageRange1 |= 1 << 0; // 1252 Latin 1
  if (hasUnicodeBit(2, 3)) ulCodePageRange1 |= 1 << 1; // 1250 Latin 2
  if (hasUnicodeBit(9)) ulCodePageRange1 |= 1 << 2; // 1251 Cyrillic
  if (hasUnicodeBit(7)) ulCodePageRange1 |= 1 << 3; // 1253 Greek
  if (hasUnicodeBit(11)) ulCodePageRange1 |= 1 << 5; // 1255 Hebrew
  if (hasUnicodeBit(13)) ulCodePageRange1 |= 1 << 6; // 1256 Arabic
  if (hasUnicodeBit(24)) ulCodePageRange1 |= 1 << 16; // 874 Thai
  // Bit 48 (CJK Symbols and Punctuation) is deliberately excluded because synthetic U+3000 sets it.
  if (hasUnicodeBit(49, 50, 59, 61, 65, 68)) ulCodePageRange1 |= 1 << 17; // 932 JIS/Japan
  if (hasUnicodeBit(59, 61)) ulCodePageRange1 |= 1 << 18; // 936 Chinese Simplified
  if (hasUnicodeBit(28, 52, 56)) ulCodePageRange1 |= 1 << 19; // 949 Korean Wansung
  if (hasUnicodeBit(59, 61)) ulCodePageRange1 |= 1 << 20; // 950 Chinese Traditional

  return {
    ulUnicodeRange1: uRange1,
    ulUnicodeRange2: uRange2,
    ulUnicodeRange3: uRange3,
    ulUnicodeRange4: uRange4,
    ulCodePageRange1,
    ulCodePageRange2: 0,
  };
}
