import type {
  MojikumiPresetId,
  MojikumiRuleItem,
  MojikumiTable,
  ParagraphIndentPresetId,
} from '../types';

// ============================================================================
// 1. JIS X 4051 & Illustrator 手引き準拠の 7大文字組みプリセット定義
// ============================================================================

const RULE = (min: number, optimal: number, max: number, priority: number): MojikumiRuleItem => ({
  min,
  optimal,
  max,
  priority,
});

/**
 * 1. 行末約物半角 (Illustratorデフォルト / 伝統的JIS組版)
 * 行末約物は半角(0%)固定。行中約物は半角アキ(50%)、欧文前後は四分(25%)アキ。
 */
export const PRESET_GYOMATSU_YAKUMONO_HANKAN: MojikumiTable = {
  endBracket_to_lineEnd: RULE(0, 0, 0, 0),
  touten_to_lineEnd: RULE(0, 0, 0, 0),
  kuten_to_lineEnd: RULE(0, 0, 0, 0),
  middleDot_to_lineEnd: RULE(0, 0, 0, 0),

  paraStart_to_startBracket: RULE(0, 0, 0, 0),
  paraStart_to_nonYakumono: RULE(0, 0, 0, 0),
  lineStart_to_startBracket: RULE(0, 0, 0, 0),

  nonYakumono_to_startBracket: RULE(0, 50, 50, 3),
  endBracket_to_nonYakumono: RULE(0, 50, 50, 3),
  endBracket_to_startBracket: RULE(0, 50, 50, 3),
  touten_to_startBracket: RULE(0, 50, 50, 2),
  touten_to_nonYakumono: RULE(0, 50, 50, 2),
  kuten_to_startBracket: RULE(0, 50, 50, 3),
  kuten_to_nonYakumono: RULE(0, 50, 50, 0), // 優先度0 (最後につめる)
  middleDot_around: RULE(0, 25, 25, 1),

  halfLatin_around_nonYakumono: RULE(12.5, 25, 50, 4),
  halfDigit_around_nonYakumono: RULE(12.5, 25, 50, 4),
};

/**
 * 2. ベタ組み (手引き第38〜39ページ)
 * 「行末約物全角／半角」を元にカスタマイズ。句点後の最小値を12.5%にして区切り感を保持、
 * 優先順位（中点＞括弧＞読点＞句点）を最適化。
 */
export const PRESET_BETA: MojikumiTable = {
  endBracket_to_lineEnd: RULE(0, 50, 50, 1),
  touten_to_lineEnd: RULE(0, 50, 50, 1),
  kuten_to_lineEnd: RULE(0, 50, 50, 1),
  middleDot_to_lineEnd: RULE(25, 25, 25, 1),

  paraStart_to_startBracket: RULE(0, 0, 0, 0),
  paraStart_to_nonYakumono: RULE(0, 0, 0, 0),
  lineStart_to_startBracket: RULE(0, 0, 0, 0),

  nonYakumono_to_startBracket: RULE(0, 50, 50, 2),
  endBracket_to_nonYakumono: RULE(0, 50, 50, 2),
  endBracket_to_startBracket: RULE(0, 50, 50, 2),
  touten_to_startBracket: RULE(0, 50, 50, 3),
  touten_to_nonYakumono: RULE(0, 50, 50, 3),
  kuten_to_startBracket: RULE(12.5, 50, 50, 4),
  kuten_to_nonYakumono: RULE(12.5, 50, 50, 4),
  middleDot_around: RULE(0, 25, 25, 1),

  halfLatin_around_nonYakumono: RULE(12.5, 12.5, 25, 4),
  halfDigit_around_nonYakumono: RULE(0, 0, 12.5, 4),
};

/**
 * 3. ツメ組み (手引き第40ページ)
 * 不必要なアキを排除（最小・最適値0%基本）。区切りとなる句点のみ最適値12.5%を確保。
 */
export const PRESET_TSUME: MojikumiTable = {
  endBracket_to_lineEnd: RULE(0, 0, 0, 1),
  touten_to_lineEnd: RULE(0, 0, 0, 1),
  kuten_to_lineEnd: RULE(0, 0, 0, 1),
  middleDot_to_lineEnd: RULE(0, 0, 0, 1),

  paraStart_to_startBracket: RULE(0, 0, 0, 0),
  paraStart_to_nonYakumono: RULE(0, 0, 0, 0),
  lineStart_to_startBracket: RULE(0, 0, 0, 0),

  nonYakumono_to_startBracket: RULE(0, 0, 50, 3),
  endBracket_to_nonYakumono: RULE(0, 0, 50, 3),
  endBracket_to_startBracket: RULE(0, 0, 50, 3),
  touten_to_startBracket: RULE(0, 0, 50, 2),
  touten_to_nonYakumono: RULE(0, 0, 50, 2),
  kuten_to_startBracket: RULE(0, 12.5, 50, 1),
  kuten_to_nonYakumono: RULE(0, 12.5, 50, 1),
  middleDot_around: RULE(0, 0, 25, 4),

  halfLatin_around_nonYakumono: RULE(0, 0, 12.5, 1),
  halfDigit_around_nonYakumono: RULE(0, 0, 12.5, 1),
};

/**
 * 4. 行末約物全角／半角
 */
export const PRESET_GYOMATSU_ZEN_HAN: MojikumiTable = {
  endBracket_to_lineEnd: RULE(0, 50, 50, 1),
  touten_to_lineEnd: RULE(0, 50, 50, 1),
  kuten_to_lineEnd: RULE(0, 50, 50, 1),
  middleDot_to_lineEnd: RULE(25, 25, 25, 1),

  paraStart_to_startBracket: RULE(0, 0, 0, 0),
  paraStart_to_nonYakumono: RULE(0, 0, 0, 0),
  lineStart_to_startBracket: RULE(0, 0, 0, 0),

  nonYakumono_to_startBracket: RULE(0, 50, 50, 3),
  endBracket_to_nonYakumono: RULE(0, 50, 50, 3),
  endBracket_to_startBracket: RULE(0, 50, 50, 3),
  touten_to_startBracket: RULE(0, 50, 50, 2),
  touten_to_nonYakumono: RULE(0, 50, 50, 2),
  kuten_to_startBracket: RULE(0, 50, 50, 3),
  kuten_to_nonYakumono: RULE(0, 50, 50, 0),
  middleDot_around: RULE(0, 25, 25, 1),

  halfLatin_around_nonYakumono: RULE(0, 0, 12.5, 4),
  halfDigit_around_nonYakumono: RULE(0, 0, 12.5, 4),
};

/**
 * 5. 約物半角
 */
export const PRESET_YAKUMONO_HANKAN: MojikumiTable = {
  ...PRESET_GYOMATSU_YAKUMONO_HANKAN,
  nonYakumono_to_startBracket: RULE(0, 0, 50, 3),
  endBracket_to_nonYakumono: RULE(0, 0, 50, 3),
};

/**
 * 6. 行末約物全角
 */
export const PRESET_GYOMATSU_YAKUMONO_ZENKAKU: MojikumiTable = {
  ...PRESET_GYOMATSU_YAKUMONO_HANKAN,
  endBracket_to_lineEnd: RULE(0, 50, 50, 1),
  touten_to_lineEnd: RULE(0, 50, 50, 1),
  kuten_to_lineEnd: RULE(0, 50, 50, 1),
};

/**
 * 7. 約物全角
 */
export const PRESET_YAKUMONO_ZENKAKU: MojikumiTable = {
  ...PRESET_GYOMATSU_YAKUMONO_ZENKAKU,
  endBracket_to_lineEnd: RULE(50, 50, 50, 0),
  touten_to_lineEnd: RULE(50, 50, 50, 0),
  kuten_to_lineEnd: RULE(50, 50, 50, 0),
};

export const MOJIKUMI_PRESETS: Record<MojikumiPresetId, { name: string; description: string; table: MojikumiTable }> = {
  beta: {
    name: 'ベタ組み',
    description: '本文などの長文に最適。句点の区切り感を保ち、現代の和欧混植に適した最適値設計。',
    table: PRESET_BETA,
  },
  tsume: {
    name: 'ツメ組み',
    description: '見出しやリード文に最適。不要なアキを排除し、引き締まった一体感を生む現代的設定。',
    table: PRESET_TSUME,
  },
  gyomatsu_yakumono_hankan: {
    name: '行末約物半角',
    description: 'JIS X 4051準拠の標準設定。行末約物を半角で扱い、行中約物は半角アキを確保。',
    table: PRESET_GYOMATSU_YAKUMONO_HANKAN,
  },
  gyomatsu_zen_han: {
    name: '行末約物全角／半角',
    description: '英数字が多用される現代文書向け。和欧文間を0%〜12.5%に縮めた実用設定。',
    table: PRESET_GYOMATSU_ZEN_HAN,
  },
  yakumono_hankan: {
    name: '約物半角',
    description: 'すべての約物を半角基準で並べ、字間を詰めて組む伝統的アキ量設定。',
    table: PRESET_YAKUMONO_HANKAN,
  },
  gyomatsu_yakumono_zenkaku: {
    name: '行末約物全角',
    description: '行末の約物にも全角アキを許容するゆったりとした組版設計。',
    table: PRESET_GYOMATSU_YAKUMONO_ZENKAKU,
  },
  yakumono_zenkaku: {
    name: '約物全角',
    description: 'すべての約物を常に全角スペース扱いで並べる伝統的な組版設定。',
    table: PRESET_YAKUMONO_ZENKAKU,
  },
  custom: {
    name: 'カスタムアキ量',
    description: 'ユーザーが最小・最適・最大・優先順位を自由にカスタマイズした設定。',
    // L34: PRESET_BETA と同一オブジェクトを参照しないよう、各ルールまで複製する。
    // シャローコピーではルールオブジェクトが共有され、custom の編集がベタ組みを汚染する。
    table: Object.fromEntries(
      Object.entries(PRESET_BETA).map(([key, rule]) => [key, { ...rule }])
    ) as MojikumiTable,
  },
};

// ============================================================================
// 2. 段落行頭1字下げプリセット（手引き第48〜52ページ準拠）
// ============================================================================

/**
 * L31: 段落字下げプリセットは、呼び出し側のテーブルに個別の設定がある
 * ルールは上書きしない。個別設定かどうかは値で判断する。3 値 (min /
 * optimal / max) がすべて 0 のルールは未設定とみなし、プリセット値を
 * 適用する。非 0 のルールは呼び出し側が個別に設定したものとして残す。
 * 'none' は何も指定しないため、個別設定を 0 にリセットしない。
 * なお、プリセットの既定テーブル (PRESET_BETA など) では行頭 3 ルールは
 * すべて 0 のため、従来どおりプリセット値が適用される。
 */
export function applyParagraphIndentPreset(
  baseTable: MojikumiTable,
  indentPreset: ParagraphIndentPresetId
): MojikumiTable {
  const table = { ...baseTable };

  // 'none' は字下げを指定しない。個別設定を 0 にリセットしないため何もしない。
  if (indentPreset === 'none') return table;

  const applyIfUnset = (key: keyof MojikumiTable, rule: MojikumiRuleItem): void => {
    const current = table[key];
    if (current.min === 0 && current.optimal === 0 && current.max === 0) {
      table[key] = rule;
    }
  };

  switch (indentPreset) {
    case 'visual_half':
      // 見た目半角下がり（折り返し後アキなし）
      // 段落先頭の括弧類: 50%固定, 非約物: 100%固定, 折り返し後の始め括弧: 0% (天付き)
      applyIfUnset('paraStart_to_startBracket', RULE(50, 50, 50, 0));
      applyIfUnset('paraStart_to_nonYakumono', RULE(100, 100, 100, 0));
      applyIfUnset('lineStart_to_startBracket', RULE(0, 0, 0, 0));
      break;

    case 'visual_full':
      // 見た目全角下がり（折り返し後アキなし）
      // 段落先頭の括弧類: 100%固定, 非約物: 100%固定, 折り返し後の始め括弧: 0% (天付き)
      applyIfUnset('paraStart_to_startBracket', RULE(100, 100, 100, 0));
      applyIfUnset('paraStart_to_nonYakumono', RULE(100, 100, 100, 0));
      applyIfUnset('lineStart_to_startBracket', RULE(0, 0, 0, 0));
      break;

    case 'visual_full_half':
      // 見た目全角半下がり（折り返し後半角下がり）
      // 段落先頭の括弧類: 150%固定, 非約物: 100%固定, 折り返し後の始め括弧: 50% (半角下がり)
      applyIfUnset('paraStart_to_startBracket', RULE(150, 150, 150, 0));
      applyIfUnset('paraStart_to_nonYakumono', RULE(100, 100, 100, 0));
      applyIfUnset('lineStart_to_startBracket', RULE(50, 50, 50, 0));
      break;

    default:
      break;
  }

  return table;
}
