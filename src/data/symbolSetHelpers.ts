export interface SymbolEntry {
  char: string;
  code: number;
  name: string;
}

/**
 * Helper to create a SymbolEntry from a character and Japanese description.
 * Uses codePointAt(0) so Unicode code points always match the character.
 */
export const s = (char: string, name: string): SymbolEntry => ({
  char,
  code: char.codePointAt(0) || 0,
  name,
});

/**
 * Helper to build a sequential range of named symbols.
 */
export const rangeEntries = (
  startCode: number,
  endCode: number,
  labelFn: (code: number, index: number) => string
): SymbolEntry[] => {
  const result: SymbolEntry[] = [];
  for (let code = startCode; code <= endCode; code++) {
    result.push({
      char: String.fromCodePoint(code),
      code,
      name: labelFn(code, code - startCode),
    });
  }
  return result;
};

/**
 * Removes duplicates while preserving first-seen order.
 */
export function dedupeSymbols(entries: SymbolEntry[], excludedCodes?: Set<number>): SymbolEntry[] {
  const seen = new Set<number>(excludedCodes);
  const out: SymbolEntry[] = [];
  for (const entry of entries) {
    if (!entry.code || seen.has(entry.code)) continue;
    seen.add(entry.code);
    out.push(entry);
  }
  return out;
}

// 既存「記号1 (JAPANESE_SYMBOLS)」および「半角記号 (ASCII_SYMBOLS)」に含まれるコードを除外して重複を防止
export const EXISTING_SYMBOL_CODES = new Set<number>(
  [
    // ASCII_SYMBOLS
    ' ', '!', '"', '#', '$', '%', '&', "'", '(', ')', '*', '+', ',', '-', '.', '/',
    ':', ';', '<', '=', '>', '?', '@', '[', '\\', ']', '^', '_', '`', '{', '|', '}', '~',
    // JAPANESE_SYMBOLS (記号1)
    '　', '、', '。', '・', '「', '」', '『', '』', '（', '）', '【', '】', '〔', '〕', '〈', '〉', '《', '》',
    '〜', '…', '―', '–', '─', '│', '：', '；', '？', '！', '￥', '＄', '￠', '￡', '％', '＃', '＆',
    '＊', '＠', '§', '¶', '†', '‡', '℃', '℉', '〒', '々', '〇', '仝', '〆', 'ー',
    '★', '☆', '◆', '◇', '▲', '△', '▼', '▽', '●', '○', '■', '□', '♪', '♫', '♥', '♦', '♠', '♣',
    '→', '←', '↑', '↓', '⇒', '⇔', '＋', '−', '±', '×', '÷', '＝', '≠', '＜', '＞', '≦', '≧', '∞',
  ].map((ch) => ch.codePointAt(0) || 0)
);
