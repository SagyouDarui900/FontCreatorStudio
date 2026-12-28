#!/usr/bin/env node
/**
 * Generate src/data/kanjiIdsData.ts:
 * Ideographic Description Sequence (IDS) decomposition for every JIS Level 1-4 kanji.
 * Source: CJKVI / CHISE IDS database (ids.txt).
 * Prefers Japanese [J] variant decompositions when multiple regional sequences exist.
 *
 * Usage:
 *   node scripts/generate-kanji-ids.mjs <path-to-ids.txt>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const idsPath = process.argv[2];

if (!idsPath) {
  console.error('Usage: node scripts/generate-kanji-ids.mjs <path-to-ids.txt>');
  process.exit(2);
}

function extractChars(relativePath) {
  const text = readFileSync(path.join(repoRoot, relativePath), 'utf8');
  return [...text.matchAll(/'([^']+)'|"([^"]+)"/g)]
    .map((m) => m[1] || m[2])
    .filter((s) => s && [...s].length === 1 && (s.codePointAt(0) || 0) >= 0x3400);
}

const targetKanji = [
  ...new Set([
    ...extractChars('src/data/jisLevel1.ts'),
    ...extractChars('src/data/jisLevel2.ts'),
    ...extractChars('src/data/jisLevel3.ts'),
    ...extractChars('src/data/jisLevel4.ts'),
    ...extractChars('src/data/jinmeiyoKanji.ts'),
    '勒',
  ]),
];
const targetSet = new Set(targetKanji);

function selectBestIds(sequences) {
  if (!sequences || sequences.length === 0) return '';
  // Prefer Japanese [J] entry, then untagged entry, then first available
  const cleanTag = (s) => s.replace(/\[[^\]]+\]$/g, '').trim();
  const jp = sequences.find((s) => /\[[^\]]*J[^\]]*\]/.test(s));
  if (jp) return cleanTag(jp);
  const untagged = sequences.find((s) => !/\[[^\]]+\]/.test(s));
  if (untagged) return cleanTag(untagged);
  return cleanTag(sequences[0]);
}

const idsByChar = new Map();
for (const line of readFileSync(idsPath, 'utf8').split('\n')) {
  if (!line || line.startsWith('#')) continue;
  const cols = line.split('\t');
  if (cols.length < 3) continue;
  const ch = cols[1];
  if (!targetSet.has(ch)) continue;
  const seqs = cols.slice(2).map((s) => s.trim()).filter(Boolean);
  const best = selectBestIds(seqs);
  if (best) idsByChar.set(ch, best);
}

const rows = [];
let matched = 0;
for (const ch of targetKanji) {
  const seq = idsByChar.get(ch);
  if (seq) {
    matched++;
    rows.push(`  ${JSON.stringify(ch)}: ${JSON.stringify(seq)},`);
  }
}

if (matched !== targetKanji.length) {
  console.warn(`Warning: IDS matched ${matched} / ${targetKanji.length} kanji`);
}

// Spot checks
for (const [ch, expectedStart] of [
  ['休', '⿰亻木'],
  ['海', '⿰氵毎'],
  ['明', '⿰日月'],
  ['辻', '⿺辶十'],
]) {
  const actual = idsByChar.get(ch);
  if (!actual || !actual.startsWith(expectedStart.slice(0, 2))) {
    console.error(`IDS spot check failed for ${ch}: got ${actual}`);
    process.exit(1);
  }
}

const output = JSON.stringify(JSON.parse(`{${rows.join('').replace(/,\s*$/, '')}}`));

writeFileSync(path.join(repoRoot, 'src/data/kanjiIdsData.json'), output);
console.log(`Wrote src/data/kanjiIdsData.json (${matched} / ${targetKanji.length} kanji)`);
