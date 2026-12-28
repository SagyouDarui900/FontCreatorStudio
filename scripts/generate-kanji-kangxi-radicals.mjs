#!/usr/bin/env node
/**
 * Generate src/data/kanjiKangxiRadicals.ts: Kangxi radical number (1-214)
 * for every JIS X 0208 level 1 / level 2 kanji and every JIS X 0213
 * level 3 / level 4 kanji, from the Unicode Unihan database (kRSUnicode
 * field, first value = primary radical). Kanji missing from kRSUnicode
 * fall back to kRSAdobe_Japan1_6 (first C+ value).
 *
 * Usage:
 *   node scripts/generate-kanji-kangxi-radicals.mjs <path-to-Unihan_IRGSources.txt>
 *
 * Get the input from https://www.unicode.org/Public/UNIDATA/Unihan.zip
 * (extract Unihan_IRGSources.txt). Unicode 18.0.0 was used for the
 * committed data file; a newer Unihan release should give the same
 * assignments for these kanji, but re-run the spot checks if it changes.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const irgSourcesPath = process.argv[2];
if (!irgSourcesPath) {
  console.error('Usage: node scripts/generate-kanji-kangxi-radicals.mjs <path-to-Unihan_IRGSources.txt>');
  process.exit(2);
}

function extractKanjiList(relativePath) {
  const text = readFileSync(path.join(repoRoot, relativePath), 'utf8');
  return [...text.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

const jisKanji = [
  ...extractKanjiList('src/data/jisLevel1.ts'),
  ...extractKanjiList('src/data/jisLevel2.ts'),
  ...extractKanjiList('src/data/jisLevel3.ts'),
  ...extractKanjiList('src/data/jisLevel4.ts'),
];
const uniqueJis = [...new Set(jisKanji)];

const irgSources = readFileSync(irgSourcesPath, 'utf8');
const rsUnicode = new Map();
for (const line of irgSources.split('\n')) {
  if (!line.startsWith('U+') || !line.includes('\tkRSUnicode\t')) continue;
  const [codePart, , value] = line.split('\t');
  const cp = parseInt(codePart.slice(2), 16);
  const first = value.trim().split(/\s+/)[0].replace(/'/g, '');
  const radical = parseInt(first.split('.')[0], 10);
  if (Number.isFinite(radical) && radical >= 1 && radical <= 214) {
    rsUnicode.set(cp, radical);
  }
}

// Fallback for kanji without kRSUnicode: kRSAdobe_Japan1_6, first C+ value.
const strokeCountsPath = path.join(path.dirname(irgSourcesPath), 'Unihan_RadicalStrokeCounts.txt');
let rsAdobe = new Map();
try {
  for (const line of readFileSync(strokeCountsPath, 'utf8').split('\n')) {
    if (!line.startsWith('U+') || !line.includes('\tkRSAdobe_Japan1_6\t')) continue;
    const [codePart, , value] = line.split('\t');
    const cp = parseInt(codePart.slice(2), 16);
    const firstC = value.trim().split(/\s+/).find((t) => t.startsWith('C+'));
    if (!firstC) continue;
    const radical = parseInt(firstC.split('+')[2].split('.')[0], 10);
    if (Number.isFinite(radical) && radical >= 1 && radical <= 214) {
      rsAdobe.set(cp, radical);
    }
  }
} catch {
  // No RadicalStrokeCounts file next to the input; kRSUnicode only.
}

const mapping = new Map();
const unmapped = [];
const adobeFallback = [];
for (const ch of uniqueJis) {
  const cp = ch.codePointAt(0);
  const radical = rsUnicode.get(cp);
  if (radical !== undefined) {
    mapping.set(ch, radical);
  } else if (rsAdobe.has(cp)) {
    mapping.set(ch, rsAdobe.get(cp));
    adobeFallback.push(ch);
  } else {
    unmapped.push(ch);
  }
}
if (unmapped.length > 0) {
  console.error(`Unmapped kanji (${unmapped.length}): ${unmapped.join(' ')}`);
  process.exit(1);
}
if (adobeFallback.length > 0) {
  console.log(`Note: ${adobeFallback.length} kanji fell back to kRSAdobe_Japan1_6: ${adobeFallback.join(' ')}`);
}

// Spot checks against the Kangxi dictionary assignments.
const spotChecks = [
  ['休', 9], ['海', 85], ['林', 75], ['明', 72], ['語', 149],
  ['金', 167], ['亜', 7], ['一', 1], ['国', 31], ['花', 140],
  ['山', 46], ['川', 47], ['雨', 173], ['電', 173], ['車', 159],
  ['食', 184], ['馬', 187], ['魚', 195], ['鳥', 196], ['黒', 203],
  ['愛', 61], ['圧', 32], ['安', 40], ['案', 75], ['引', 57],
];
for (const [ch, expected] of spotChecks) {
  if (mapping.get(ch) !== expected) {
    console.error(`Spot check failed: ${ch} expected radical ${expected}, got ${mapping.get(ch)}`);
    process.exit(1);
  }
}

const jsonObj = {};
for (const ch of uniqueJis) {
  jsonObj[ch] = mapping.get(ch);
}

writeFileSync(path.join(repoRoot, 'src/data/kanjiKangxiRadicalsData.json'), JSON.stringify(jsonObj));
console.log(`Wrote src/data/kanjiKangxiRadicalsData.json (${uniqueJis.length} kanji, ${new Set(mapping.values()).size} radicals used)`);
