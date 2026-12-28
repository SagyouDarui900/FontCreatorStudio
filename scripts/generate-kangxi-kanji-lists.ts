// Regenerate the kanjiList of every entry in
// src/data/kangxi214RadicalsData.json from the JIS level 1-4 sets grouped by
// primary Kangxi radical (kanjiKangxiRadicalsData.json), in JIS order
// (level 1, then 2, 3, 4) — the same grouping loadRadicalSections()
// uses for the character list tab. Each list therefore holds exactly
// the JIS kanji whose primary radical is that radical: 10,050 kanji
// in total, no duplicates, no kanji outside the JIS sets.
//
// Run from the repository root: npx tsx scripts/generate-kangxi-kanji-lists.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { KangxiRadicalFullEntry } from '../src/data/kangxi214Radicals';
import { JIS_LEVEL_1_KANJI } from '../src/data/jisLevel1';
import { JIS_LEVEL_2_KANJI } from '../src/data/jisLevel2';
import { JIS_LEVEL_3_KANJI } from '../src/data/jisLevel3';
import { JIS_LEVEL_4_KANJI } from '../src/data/jisLevel4';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RADICALS_JSON = join(ROOT, 'src/data/kangxi214RadicalsData.json');
const KANJI_RADICALS_JSON = join(ROOT, 'src/data/kanjiKangxiRadicalsData.json');

const radicals = JSON.parse(readFileSync(RADICALS_JSON, 'utf8')) as KangxiRadicalFullEntry[];
const kanjiRadicalMap = JSON.parse(readFileSync(KANJI_RADICALS_JSON, 'utf8')) as Record<string, number>;

const byRadical = new Map<number, string[]>();
for (const ch of [...JIS_LEVEL_1_KANJI, ...JIS_LEVEL_2_KANJI, ...JIS_LEVEL_3_KANJI, ...JIS_LEVEL_4_KANJI]) {
  const r = kanjiRadicalMap[ch];
  if (r === undefined) throw new Error(`no radical for ${ch}`);
  const arr = byRadical.get(r) ?? [];
  arr.push(ch);
  byRadical.set(r, arr);
}

const updated = radicals.map((entry) => {
  const list = byRadical.get(entry.number);
  if (!list || list.length === 0) throw new Error(`empty list for #${entry.number}`);
  return { ...entry, kanjiList: list };
});

// Verify: total, uniqueness, JIS membership.
const all = updated.flatMap((e) => e.kanjiList);
const jis = new Set([...JIS_LEVEL_1_KANJI, ...JIS_LEVEL_2_KANJI, ...JIS_LEVEL_3_KANJI, ...JIS_LEVEL_4_KANJI]);
if (all.length !== 10050) throw new Error(`total ${all.length}`);
if (new Set(all).size !== 10050) throw new Error('duplicate kanji across lists');
if (all.some((c) => !jis.has(c))) throw new Error('non-JIS kanji in lists');

writeFileSync(RADICALS_JSON, JSON.stringify(updated));
console.log(`rewrote ${updated.length} kanjiList arrays in kangxi214RadicalsData.json, total ${all.length} kanji`);
