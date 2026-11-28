// Regenerate the kanjiList of every entry in
// src/data/kangxi214Radicals.ts from the JIS level 1-4 sets grouped by
// primary Kangxi radical (getKangxiRadicalForKanji), in JIS order
// (level 1, then 2, 3, 4) — the same grouping getRadicalSections()
// uses for the character list tab. Each list therefore holds exactly
// the JIS kanji whose primary radical is that radical: 10,050 kanji
// in total, no duplicates, no kanji outside the JIS sets.
//
// Run from the repository root: npx tsx scripts/generate-kangxi-kanji-lists.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KANGXI_214_RADICALS } from '../src/data/kangxi214Radicals';
import { getKangxiRadicalForKanji } from '../src/data/kanjiKangxiRadicals';
import { JIS_LEVEL_1_KANJI } from '../src/data/jisLevel1';
import { JIS_LEVEL_2_KANJI } from '../src/data/jisLevel2';
import { JIS_LEVEL_3_KANJI } from '../src/data/jisLevel3';
import { JIS_LEVEL_4_KANJI } from '../src/data/jisLevel4';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(ROOT, 'src/data/kangxi214Radicals.ts');

const byRadical = new Map<number, string[]>();
for (const ch of [...JIS_LEVEL_1_KANJI, ...JIS_LEVEL_2_KANJI, ...JIS_LEVEL_3_KANJI, ...JIS_LEVEL_4_KANJI]) {
  const r = getKangxiRadicalForKanji(ch);
  if (r === undefined) throw new Error(`no radical for ${ch}`);
  const arr = byRadical.get(r) ?? [];
  arr.push(ch);
  byRadical.set(r, arr);
}

const newLists = new Map<number, string[]>();
for (const entry of KANGXI_214_RADICALS) {
  const list = byRadical.get(entry.number);
  if (!list || list.length === 0) throw new Error(`empty list for #${entry.number}`);
  newLists.set(entry.number, list);
}

let src = readFileSync(FILE, 'utf8');
// Replace each `kanjiList: [...]` literal, in file order, with the new
// list for the entry it belongs to. Entries are in radical-number order.
const numbers = KANGXI_214_RADICALS.map((e) => e.number);
let i = 0;
src = src.replace(/kanjiList: \[[^\]]*\]/g, () => {
  if (i >= numbers.length) throw new Error('more kanjiList literals than entries');
  const n = numbers[i++];
  const list = newLists.get(n);
  return `kanjiList: [${list!.map((c) => `'${c}'`).join(', ')}]`;
});
if (i !== numbers.length) throw new Error(`replaced ${i} lists, expected ${numbers.length}`);

// Verify: total, uniqueness, JIS membership.
const total = [...newLists.values()].reduce((s, l) => s + l.length, 0);
const all = [...newLists.values()].flat();
const jis = new Set([...JIS_LEVEL_1_KANJI, ...JIS_LEVEL_2_KANJI, ...JIS_LEVEL_3_KANJI, ...JIS_LEVEL_4_KANJI]);
if (total !== 10050) throw new Error(`total ${total}`);
if (new Set(all).size !== 10050) throw new Error('duplicate kanji across lists');
if (all.some((c) => !jis.has(c))) throw new Error('non-JIS kanji in lists');

writeFileSync(FILE, src);
console.log(`rewrote ${i} kanjiList arrays, total ${total} kanji`);
