// かなペア対応テーブル（通常文字 ⇔ 拗音・促音小文字）
export const KANA_PAIRS: { [char: string]: { smallChar: string; smallUnicode: number; isSmall?: boolean; baseChar?: string; baseUnicode?: number } } = {
  // 平仮名 小文字対応
  'あ': { smallChar: 'ぁ', smallUnicode: 0x3041 },
  'い': { smallChar: 'ぃ', smallUnicode: 0x3043 },
  'う': { smallChar: 'ぅ', smallUnicode: 0x3045 },
  'え': { smallChar: 'ぇ', smallUnicode: 0x3047 },
  'お': { smallChar: 'ぉ', smallUnicode: 0x3049 },
  'つ': { smallChar: 'っ', smallUnicode: 0x3063 },
  'や': { smallChar: 'ゃ', smallUnicode: 0x3083 },
  'ゆ': { smallChar: 'ゅ', smallUnicode: 0x3085 },
  'よ': { smallChar: 'ょ', smallUnicode: 0x3087 },
  'わ': { smallChar: 'ゎ', smallUnicode: 0x308e },
  'か': { smallChar: 'ゕ', smallUnicode: 0x3095 },
  'け': { smallChar: 'ゖ', smallUnicode: 0x3096 },

  // 片仮名 小文字対応
  'ア': { smallChar: 'ァ', smallUnicode: 0x30a1 },
  'イ': { smallChar: 'ィ', smallUnicode: 0x30a3 },
  'ウ': { smallChar: 'ゥ', smallUnicode: 0x30a5 },
  'エ': { smallChar: 'ェ', smallUnicode: 0x30a7 },
  'オ': { smallChar: 'ォ', smallUnicode: 0x30a9 },
  'カ': { smallChar: 'ヵ', smallUnicode: 0x30f5 },
  'ケ': { smallChar: 'ヶ', smallUnicode: 0x30f6 },
  'ツ': { smallChar: 'ッ', smallUnicode: 0x30c3 },
  'ヤ': { smallChar: 'ャ', smallUnicode: 0x30e3 },
  'ユ': { smallChar: 'ュ', smallUnicode: 0x30e5 },
  'ヨ': { smallChar: 'ョ', smallUnicode: 0x30e7 },
  'ワ': { smallChar: 'ヮ', smallUnicode: 0x30ee },
};

// 逆引き用（標準かな小書き）
export const SMALL_KANA_REVERSE: { [smallChar: string]: { baseChar: string; baseUnicode: number } } = {
  'ぁ': { baseChar: 'あ', baseUnicode: 0x3042 },
  'ぃ': { baseChar: 'い', baseUnicode: 0x3044 },
  'ぅ': { baseChar: 'う', baseUnicode: 0x3046 },
  'ぇ': { baseChar: 'え', baseUnicode: 0x3048 },
  'ぉ': { baseChar: 'お', baseUnicode: 0x304a },
  'っ': { baseChar: 'つ', baseUnicode: 0x3064 },
  'ゃ': { baseChar: 'や', baseUnicode: 0x3084 },
  'ゅ': { baseChar: 'ゆ', baseUnicode: 0x3086 },
  'ょ': { baseChar: 'よ', baseUnicode: 0x3088 },
  'ゎ': { baseChar: 'わ', baseUnicode: 0x308f },
  'ゕ': { baseChar: 'か', baseUnicode: 0x304b },
  'ゖ': { baseChar: 'け', baseUnicode: 0x3051 },

  'ァ': { baseChar: 'ア', baseUnicode: 0x30a2 },
  'ィ': { baseChar: 'イ', baseUnicode: 0x30a4 },
  'ゥ': { baseChar: 'ウ', baseUnicode: 0x30a6 },
  'ェ': { baseChar: 'エ', baseUnicode: 0x30a8 },
  'ォ': { baseChar: 'オ', baseUnicode: 0x30aa },
  'ヵ': { baseChar: 'カ', baseUnicode: 0x30ab },
  'ヶ': { baseChar: 'ケ', baseUnicode: 0x30b1 },
  'ッ': { baseChar: 'ツ', baseUnicode: 0x30c4 },
  'ャ': { baseChar: 'ヤ', baseUnicode: 0x30e4 },
  'ュ': { baseChar: 'ユ', baseUnicode: 0x30e6 },
  'ョ': { baseChar: 'ヨ', baseUnicode: 0x30e8 },
  'ヮ': { baseChar: 'ワ', baseUnicode: 0x30ef },
};

/**
 * 拡張小書き仮名ペア（アイヌ語表記用片仮名拡張 U+31F0..U+31FF / 歴史的仮名小書き拡張 U+1B132..U+1B167）
 * 標準一括小書き生成 (KANA_PAIRS) の件数へ影響を与えないよう別テーブルとして定義。
 */
export const EXTENDED_SMALL_KANA_PAIRS: {
  [char: string]: { smallChar: string; smallUnicode: number; category: 'ainu' | 'historic' };
} = {
  // Katakana Phonetic Extensions (U+31F0..U+31FF)
  'ク': { smallChar: 'ㇰ', smallUnicode: 0x31f0, category: 'ainu' },
  'シ': { smallChar: 'ㇱ', smallUnicode: 0x31f1, category: 'ainu' },
  'ス': { smallChar: 'ㇲ', smallUnicode: 0x31f2, category: 'ainu' },
  'ト': { smallChar: 'ㇳ', smallUnicode: 0x31f3, category: 'ainu' },
  'ヌ': { smallChar: 'ㇴ', smallUnicode: 0x31f4, category: 'ainu' },
  'ハ': { smallChar: 'ㇵ', smallUnicode: 0x31f5, category: 'ainu' },
  'ヒ': { smallChar: 'ㇶ', smallUnicode: 0x31f6, category: 'ainu' },
  'フ': { smallChar: 'ㇷ', smallUnicode: 0x31f7, category: 'ainu' },
  'ヘ': { smallChar: 'ㇸ', smallUnicode: 0x31f8, category: 'ainu' },
  'ホ': { smallChar: 'ㇹ', smallUnicode: 0x31f9, category: 'ainu' },
  'ム': { smallChar: 'ㇺ', smallUnicode: 0x31fa, category: 'ainu' },
  'ラ': { smallChar: 'ㇻ', smallUnicode: 0x31fb, category: 'ainu' },
  'リ': { smallChar: 'ㇼ', smallUnicode: 0x31fc, category: 'ainu' },
  'ル': { smallChar: 'ㇽ', smallUnicode: 0x31fd, category: 'ainu' },
  'レ': { smallChar: 'ㇾ', smallUnicode: 0x31fe, category: 'ainu' },
  'ロ': { smallChar: 'ㇿ', smallUnicode: 0x31ff, category: 'ainu' },

  // Small Kana Extension (U+1B132, U+1B150..U+1B167)
  'こ': { smallChar: '𛄲', smallUnicode: 0x1b132, category: 'historic' },
  'ゐ': { smallChar: '𛅐', smallUnicode: 0x1b150, category: 'historic' },
  'ゑ': { smallChar: '𛅑', smallUnicode: 0x1b151, category: 'historic' },
  'を': { smallChar: '𛅒', smallUnicode: 0x1b152, category: 'historic' },
  'コ': { smallChar: '𛅕', smallUnicode: 0x1b155, category: 'historic' },
  'ヰ': { smallChar: '𛅤', smallUnicode: 0x1b164, category: 'historic' },
  'ヱ': { smallChar: '𛅥', smallUnicode: 0x1b165, category: 'historic' },
  'ヲ': { smallChar: '𛅦', smallUnicode: 0x1b166, category: 'historic' },
  'ン': { smallChar: '𛅧', smallUnicode: 0x1b167, category: 'historic' },
};

export const EXTENDED_SMALL_KANA_REVERSE: {
  [smallChar: string]: { baseChar: string; baseUnicode: number };
} = Object.fromEntries(
  Object.entries(EXTENDED_SMALL_KANA_PAIRS).map(([baseChar, entry]) => [
    entry.smallChar,
    { baseChar, baseUnicode: baseChar.codePointAt(0) || 0 },
  ])
);

export const ALL_SMALL_KANA_REVERSE: {
  [smallChar: string]: { baseChar: string; baseUnicode: number };
} = {
  ...SMALL_KANA_REVERSE,
  ...EXTENDED_SMALL_KANA_REVERSE,
};

export function getSmallKanaReverseEntry(
  smallChar: string
): { baseChar: string; baseUnicode: number } | undefined {
  return ALL_SMALL_KANA_REVERSE[smallChar];
}

