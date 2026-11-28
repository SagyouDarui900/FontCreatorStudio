/**
 * Katakana (U+30A1–U+30F6) to hiragana, for kana-insensitive matching.
 * The same normalization is used by every radical search (the character
 * list tab, the Kangxi tab, and the radical database search), so a
 * hiragana query such as 'すい' matches a katakana reading such as 'スイ'.
 */
export function toHiragana(text: string): string {
  return text.replace(/[ァ-ヶ]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}
