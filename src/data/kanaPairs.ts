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

// 逆引き用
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
