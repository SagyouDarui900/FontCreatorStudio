import {
  type SymbolEntry,
  EXISTING_SYMBOL_CODES,
  dedupeSymbols,
} from './symbolSetHelpers';
import { RAW_SYMBOLS_2 } from './symbolSet2Data';
import { RAW_SYMBOLS_3 } from './symbolSet3Data';
import { RAW_SYMBOLS_4 } from './symbolSet4Data';

export type { SymbolEntry };

export const SYMBOLS_2_LIST: SymbolEntry[] = dedupeSymbols(RAW_SYMBOLS_2, EXISTING_SYMBOL_CODES);

const USED_AFTER_2 = new Set<number>([
  ...EXISTING_SYMBOL_CODES,
  ...SYMBOLS_2_LIST.map((e) => e.code),
]);
export const SYMBOLS_3_LIST: SymbolEntry[] = dedupeSymbols(RAW_SYMBOLS_3, USED_AFTER_2);

const USED_AFTER_3 = new Set<number>([
  ...USED_AFTER_2,
  ...SYMBOLS_3_LIST.map((e) => e.code),
]);
export const SYMBOLS_4_LIST: SymbolEntry[] = dedupeSymbols(RAW_SYMBOLS_4, USED_AFTER_3);
