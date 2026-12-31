/**
 * 日本語の清音・濁音・半濁音の対応マップ
 */
export interface DakutenPairInfo {
  seionChar: string;
  seionCode: number;
  dakuChar?: string;
  dakuCode?: number;
  handakuChar?: string;
  handakuCode?: number;
}

export const DAKUTEN_MAPPINGS: Record<string, { daku?: string; handaku?: string; seion?: string; type: 'seion' | 'daku' | 'handaku' }> = {
  // ひらがな
  'か': { daku: 'が', type: 'seion' },
  'き': { daku: 'ぎ', type: 'seion' },
  'く': { daku: 'ぐ', type: 'seion' },
  'け': { daku: 'げ', type: 'seion' },
  'こ': { daku: 'ご', type: 'seion' },
  'さ': { daku: 'ざ', type: 'seion' },
  'し': { daku: 'じ', type: 'seion' },
  'す': { daku: 'ず', type: 'seion' },
  'せ': { daku: 'ぜ', type: 'seion' },
  'そ': { daku: 'ぞ', type: 'seion' },
  'た': { daku: 'だ', type: 'seion' },
  'ち': { daku: 'ぢ', type: 'seion' },
  'つ': { daku: 'づ', type: 'seion' },
  'て': { daku: 'で', type: 'seion' },
  'と': { daku: 'ど', type: 'seion' },
  'は': { daku: 'ば', handaku: 'ぱ', type: 'seion' },
  'ひ': { daku: 'び', handaku: 'ぴ', type: 'seion' },
  'ふ': { daku: 'ぶ', handaku: 'ぷ', type: 'seion' },
  'へ': { daku: 'べ', handaku: 'ぺ', type: 'seion' },
  'ほ': { daku: 'ぼ', handaku: 'ぽ', type: 'seion' },
  'う': { daku: 'ゔ', type: 'seion' },

  // ひらがな濁音
  'が': { seion: 'か', type: 'daku' },
  'ぎ': { seion: 'き', type: 'daku' },
  'ぐ': { seion: 'く', type: 'daku' },
  'げ': { seion: 'け', type: 'daku' },
  'ご': { seion: 'こ', type: 'daku' },
  'ざ': { seion: 'さ', type: 'daku' },
  'じ': { seion: 'し', type: 'daku' },
  'ず': { seion: 'す', type: 'daku' },
  'ぜ': { seion: 'せ', type: 'daku' },
  'ぞ': { seion: 'そ', type: 'daku' },
  'だ': { seion: 'た', type: 'daku' },
  'ぢ': { seion: 'ち', type: 'daku' },
  'づ': { seion: 'つ', type: 'daku' },
  'で': { seion: 'て', type: 'daku' },
  'ど': { seion: 'と', type: 'daku' },
  'ば': { seion: 'は', type: 'daku' },
  'び': { seion: 'ひ', type: 'daku' },
  'ぶ': { seion: 'ふ', type: 'daku' },
  'べ': { seion: 'へ', type: 'daku' },
  'ぼ': { seion: 'ほ', type: 'daku' },
  'ゔ': { seion: 'う', type: 'daku' },

  // ひらがな半濁音
  'ぱ': { seion: 'は', type: 'handaku' },
  'ぴ': { seion: 'ひ', type: 'handaku' },
  'ぷ': { seion: 'ふ', type: 'handaku' },
  'ぺ': { seion: 'へ', type: 'handaku' },
  'ぽ': { seion: 'ほ', type: 'handaku' },

  // カタカナ
  'カ': { daku: 'ガ', type: 'seion' },
  'キ': { daku: 'ギ', type: 'seion' },
  'ク': { daku: 'グ', type: 'seion' },
  'ケ': { daku: 'ゲ', type: 'seion' },
  'コ': { daku: 'ゴ', type: 'seion' },
  'サ': { daku: 'ザ', type: 'seion' },
  'シ': { daku: 'ジ', type: 'seion' },
  'ス': { daku: 'ズ', type: 'seion' },
  'セ': { daku: 'ゼ', type: 'seion' },
  'ソ': { daku: 'ゾ', type: 'seion' },
  'タ': { daku: 'ダ', type: 'seion' },
  'チ': { daku: 'ヂ', type: 'seion' },
  'ツ': { daku: 'ヅ', type: 'seion' },
  'テ': { daku: 'デ', type: 'seion' },
  'ト': { daku: 'ド', type: 'seion' },
  'ハ': { daku: 'バ', handaku: 'パ', type: 'seion' },
  'ヒ': { daku: 'ビ', handaku: 'ピ', type: 'seion' },
  'フ': { daku: 'ブ', handaku: 'プ', type: 'seion' },
  'ヘ': { daku: 'ベ', handaku: 'ペ', type: 'seion' },
  'ホ': { daku: 'ボ', handaku: 'ポ', type: 'seion' },
  'ウ': { daku: 'ヴ', type: 'seion' },
  'ワ': { daku: 'ヷ', type: 'seion' },
  'ヰ': { daku: 'ヸ', type: 'seion' },
  'ヱ': { daku: 'ヹ', type: 'seion' },
  'ヲ': { daku: 'ヺ', type: 'seion' },

  // カタカナ濁音
  'ガ': { seion: 'カ', type: 'daku' },
  'ギ': { seion: 'キ', type: 'daku' },
  'グ': { seion: 'ク', type: 'daku' },
  'ゲ': { seion: 'ケ', type: 'daku' },
  'ゴ': { seion: 'コ', type: 'daku' },
  'ザ': { seion: 'サ', type: 'daku' },
  'ジ': { seion: 'シ', type: 'daku' },
  'ズ': { seion: 'ス', type: 'daku' },
  'ゼ': { seion: 'セ', type: 'daku' },
  'ゾ': { seion: 'ソ', type: 'daku' },
  'ダ': { seion: 'タ', type: 'daku' },
  'ヂ': { seion: 'チ', type: 'daku' },
  'ヅ': { seion: 'ツ', type: 'daku' },
  'デ': { seion: 'テ', type: 'daku' },
  'ド': { seion: 'ト', type: 'daku' },
  'バ': { seion: 'ハ', type: 'daku' },
  'ビ': { seion: 'ヒ', type: 'daku' },
  'ブ': { seion: 'フ', type: 'daku' },
  'ベ': { seion: 'ヘ', type: 'daku' },
  'ボ': { seion: 'ホ', type: 'daku' },
  'ヴ': { seion: 'ウ', type: 'daku' },
  'ヷ': { seion: 'ワ', type: 'daku' },
  'ヸ': { seion: 'ヰ', type: 'daku' },
  'ヹ': { seion: 'ヱ', type: 'daku' },
  'ヺ': { seion: 'ヲ', type: 'daku' },

  // カタカナ半濁音
  'パ': { seion: 'ハ', type: 'handaku' },
  'ピ': { seion: 'ヒ', type: 'handaku' },
  'プ': { seion: 'フ', type: 'handaku' },
  'ペ': { seion: 'ヘ', type: 'handaku' },
  'ポ': { seion: 'ホ', type: 'handaku' },
};

export type DakutenStyle = 'none' | 'standard' | 'brush' | 'round' | 'square';
export type HandakutenStyle = 'none' | 'standard' | 'brush' | 'solid';
