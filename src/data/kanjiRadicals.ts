import { KanjiRadical } from '../types';
import { HEN_RADICALS } from './radicals/henRadicals';
import {
  TSUKURI_RADICALS,
  KANMURI_RADICALS,
  ASHI_RADICALS,
  KAMAE_RADICALS,
  NYO_TARE_RADICALS,
} from './radicals/otherRadicals';

export const KANJI_RADICALS: KanjiRadical[] = [
  ...HEN_RADICALS,
  ...TSUKURI_RADICALS,
  ...KANMURI_RADICALS,
  ...ASHI_RADICALS,
  ...KAMAE_RADICALS,
  ...NYO_TARE_RADICALS,
];
