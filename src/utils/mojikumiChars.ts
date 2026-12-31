import type { KinsokuSetId } from '../types';

// ============================================================================
// 3. 禁則文字クラス & ぶら下がり文字定義（手引き第25・27ページ）
// ============================================================================

export const KINSOKU_CHARS = {
  // 句読点
  kuten: '。．.',
  touten: '、，,',
  // 括弧類
  startBrackets: '「『（(〔［[｛{【〈《«‹“‘｟',
  endBrackets: '」』）)〕］]｝}】〉》»›”’｠',
  // 中点類
  middleDots: '・:;：；',
  // 分離禁止文字
  inseparable: '―…‥',
  // 促音・小書き仮名
  smallKana: 'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ',
  // 音引き・長音符
  choon: 'ー~〜',
  // 単位・記号
  units: '％%℃°¢$￥¥€#№',
};

/**
 * 行頭禁則文字リスト
 */
export function getLineStartProhibitedChars(setId: KinsokuSetId): Set<string> {
  const set = new Set<string>();
  if (setId === 'none') return set;

  // 句読点・終わり括弧は全セットで共通
  for (const c of KINSOKU_CHARS.kuten + KINSOKU_CHARS.touten + KINSOKU_CHARS.endBrackets) {
    set.add(c);
  }

  // L33: 「？」「！」は JIS X 4051 の区切り約物であり、行頭禁則文字である。
  // 半角の '?' '!' も同じ区切り約物 (JIS X 4051 の (5) 区切り約物) のため含める。
  for (const c of '？！?!') {
    set.add(c);
  }

  // 中点類・分離禁止記号
  for (const c of KINSOKU_CHARS.middleDots + KINSOKU_CHARS.inseparable) {
    set.add(c);
  }

  if (setId === 'weak_v2') {
    // 弱い禁則 v2: 促音（っッ）も行頭禁則に追加
    set.add('っ');
    set.add('ッ');
  }

  if (setId === 'strong') {
    // 強い禁則: 小書き仮名全体、音引き、単位記号も追加
    for (const c of KINSOKU_CHARS.smallKana + KINSOKU_CHARS.choon + KINSOKU_CHARS.units) {
      set.add(c);
    }
  }

  return set;
}

/**
 * 行末禁則文字リスト
 */
export function getLineEndProhibitedChars(setId: KinsokuSetId): Set<string> {
  const set = new Set<string>();
  if (setId === 'none') return set;

  for (const c of KINSOKU_CHARS.startBrackets) {
    set.add(c);
  }

  if (setId === 'strong') {
    set.add('￥');
    set.add('¥');
    set.add('$');
    set.add('€');
    set.add('#');
  }

  return set;
}

/**
 * ぶら下がり文字（手引き第27ページ）: 句点「。」読点「、」カンマ「，」ピリオド「．」
 */
export const BURASAGARI_CHARS = new Set(['。', '、', '，', '．', '.', ',']);

/**
 * ぶら下がり対象文字 (H4)。句読点に加え、閉じ括弧も対象にする。
 * BURASAGARI_CHARS は ManuscriptView でも使うため変更せず、エンジンの判定は
 * この関数に集約する。
 */
export function isBurasagariChar(ch: string): boolean {
  return BURASAGARI_CHARS.has(ch) || KINSOKU_CHARS.endBrackets.includes(ch);
}

// ============================================================================
// 4. 文字種の判定ヘルパー
// ============================================================================

export type CharKind =
  | 'start_bracket'
  | 'end_bracket'
  | 'touten'
  | 'kuten'
  | 'middle_dot'
  | 'half_latin'
  | 'half_digit'
  | 'full_space'
  | 'half_space'
  | 'non_yakumono';

export function getCharKind(ch: string): CharKind {
  if (KINSOKU_CHARS.startBrackets.includes(ch)) return 'start_bracket';
  if (KINSOKU_CHARS.endBrackets.includes(ch)) return 'end_bracket';
  if (KINSOKU_CHARS.touten.includes(ch)) return 'touten';
  if (KINSOKU_CHARS.kuten.includes(ch)) return 'kuten';
  if (KINSOKU_CHARS.middleDots.includes(ch)) return 'middle_dot';
  if (ch === '　') return 'full_space';
  if (ch === ' ' || ch === '\t') return 'half_space';
  if (/^[a-zA-Z]$/.test(ch)) return 'half_latin';
  if (/^[0-9]$/.test(ch)) return 'half_digit';
  // L29: アクセント付きラテン文字 (U+00C0〜U+00FF の文字、×÷を除く、
  // および U+0100〜U+017F) は半角として扱う。
  if (/^[\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF\u0100-\u017F]$/.test(ch)) return 'half_latin';
  // L29: 半角カタカナ (U+FF61〜U+FF9F) は半角として扱う。種類名は
  // 送り幅と和欧文間のアキ量の扱いを半角に合わせるため half_latin とする。
  if (/^[\uFF61-\uFF9F]$/.test(ch)) return 'half_latin';
  return 'non_yakumono';
}

// ============================================================================
// 5. Q・H単位系とテキストエリアの計算器（手引き第04・42ページ）
// ============================================================================

export interface TypesettingDimensions {
  fontSizeQ: number;       // 文字サイズ (Q: 1Q = 0.25mm)
  fontSizePt: number;      // pt換算
  lineFeedH: number;       // 行送り (H: 1H = 0.25mm)
  lineFeedPt: number;      // pt換算
  lineGapH: number;        // 行間 (H = 行送り - 文字サイズ)
  lineGapMm: number;       // 行間 (mm = lineGapH * 0.25)
  charsPerLine: number;    // 1行字詰め
  lineCount: number;       // 行数
  widthMm: number;         // テキストエリア幅 (mm)
  heightMm: number;        // テキストエリア高さ (mm)
  // L19: formulaWidth / formulaHeight は計算されていたが UI のどこからも
  // 表示されず、他からの参照もなかったため削除した。表示が必要になれば
  // ここに計算式の文字列を戻すこと。
}

export function calculateTypesettingDimensions(
  fontSizeQ: number,
  lineFeedH: number,
  charsPerLine: number,
  lineCount: number,
  isVertical?: boolean
): TypesettingDimensions {
  const mmPerUnit = 0.25;
  const ptPerUnit = 0.25 / 0.352778; // 1pt ≈ 0.3528mm -> 1Q ≈ 0.7087pt

  // L26: 入力検証。非有限値や 0 未満の値は安全な値に置き換え、行数に
  // 起因する負の高さや NaN が返らないようにする。行数は 1 未満に
  // ならない (0 行では高さが 1 行分になる従来の Math.max(1, lineCount - 1)
  // と同じ結果になる)。なお lineGapH は行送りが文字サイズ未満の場合に
  // 負になるが、それは行送り不足の状態そのものであり、ここでは変えない。
  const safeFontSizeQ = Number.isFinite(fontSizeQ) ? Math.max(0, fontSizeQ) : 0;
  const safeLineFeedH = Number.isFinite(lineFeedH) ? Math.max(0, lineFeedH) : 0;
  const safeCharsPerLine = Number.isFinite(charsPerLine) ? Math.max(1, Math.floor(charsPerLine)) : 1;
  const safeLineCount = Number.isFinite(lineCount) ? Math.max(1, Math.floor(lineCount)) : 1;

  const charAdvanceMm = safeFontSizeQ * safeCharsPerLine * mmPerUnit;
  const lineStackMm = (safeLineFeedH * (safeLineCount - 1) + safeFontSizeQ) * mmPerUnit;
  const lineGapH = safeLineFeedH - safeFontSizeQ;

  const widthMm = isVertical ? lineStackMm : charAdvanceMm;
  const heightMm = isVertical ? charAdvanceMm : lineStackMm;

  return {
    fontSizeQ: safeFontSizeQ,
    fontSizePt: Math.round(safeFontSizeQ * ptPerUnit * 10) / 10,
    lineFeedH: safeLineFeedH,
    lineFeedPt: Math.round(safeLineFeedH * ptPerUnit * 10) / 10,
    lineGapH,
    lineGapMm: Math.round(lineGapH * mmPerUnit * 10) / 10,
    charsPerLine: safeCharsPerLine,
    lineCount: safeLineCount,
    widthMm: Math.round(widthMm * 10) / 10,
    heightMm: Math.round(heightMm * 10) / 10,
  };
}
