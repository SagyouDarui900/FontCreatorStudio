import {
  JIS_AJ1_DUAL_VARIANTS,
  KYUJITAI_TO_SHINJITAI,
  SHINJITAI_TO_KYUJITAI,
} from './kanjiVariantsData';

export { JIS_AJ1_DUAL_VARIANTS, KYUJITAI_TO_SHINJITAI, SHINJITAI_TO_KYUJITAI };

export interface KanjiVariantRelations {
  char: string;
  /** 新字体 -> 旧字体 (e.g. '剣' -> ['劍', '劒']) */
  kyujitai: readonly string[];
  /** 旧字体 -> 新字体 (e.g. '劍' -> ['剣']) */
  shinjitai: readonly string[];
  /** Canonical NFC unified ideograph if `char` is a CJK Compatibility Ideograph (e.g. '臭' -> '臭') */
  unifiedChar?: string;
  /** Adobe-Japan1 dual-CID sequences contrasting standard/JIS2004 with JIS90/traditional glyph shapes */
  jisAj1Variants: ReadonlyArray<{ selectorCode: number; cidLabel: string }>;
}

export function getKanjiVariantRelations(char: string): KanjiVariantRelations {
  if (!char) {
    return { char, kyujitai: [], shinjitai: [], jisAj1Variants: [] };
  }
  const normalized = char.normalize('NFC');
  const unifiedChar = normalized !== char ? normalized : undefined;
  const dual = JIS_AJ1_DUAL_VARIANTS[char] ?? [];

  return {
    char,
    kyujitai: SHINJITAI_TO_KYUJITAI[char] ?? [],
    shinjitai: KYUJITAI_TO_SHINJITAI[char] ?? [],
    ...(unifiedChar ? { unifiedChar } : {}),
    jisAj1Variants: dual.map(([selectorCode, cidLabel]) => ({ selectorCode, cidLabel })),
  };
}

/**
 * Returns all related Japanese variant characters (old/new forms + compatibility canonical form).
 */
export function getRelatedVariantChars(char: string): string[] {
  const rel = getKanjiVariantRelations(char);
  const out = new Set<string>([...rel.kyujitai, ...rel.shinjitai]);
  if (rel.unifiedChar) out.add(rel.unifiedChar);
  out.delete(char);
  return [...out];
}
