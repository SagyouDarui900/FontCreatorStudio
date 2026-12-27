#!/usr/bin/env node
/**
 * Generate src/data/kanjiDictionaryData.ts:
 * Japanese On/Kun readings (including Nanori fallback when needed) and stroke counts
 * for all 10,050 JIS Level 1-4 kanji (plus any extra Jinmeiyo kanji).
 *
 * Primary source: KANJIDIC2 (kanjidic2.xml)
 * Fallback readings: Unicode Unihan (Unihan_Readings.txt: kJapanese, kJapaneseOn, kJapaneseKun)
 * Fallback strokes: Unicode Unihan (Unihan_IRGSources.txt: kTotalStrokes)
 *
 * Usage:
 *   node scripts/generate-kanji-dictionary.mjs <kanjidic2.xml> <Unihan_Readings.txt> <Unihan_IRGSources.txt>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [kanjidicPath, unihanReadingsPath, unihanIrgPath] = process.argv.slice(2);

if (!kanjidicPath || !unihanReadingsPath || !unihanIrgPath) {
  console.error(
    'Usage: node scripts/generate-kanji-dictionary.mjs <kanjidic2.xml> <Unihan_Readings.txt> <Unihan_IRGSources.txt>'
  );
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

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function isKatakanaLike(str) {
  return /^[\u30A0-\u30FF\u30FC]+$/.test(str.replace(/[.\-\s]/g, ''));
}

// Parse KANJIDIC2
const k2Xml = readFileSync(kanjidicPath, 'utf8');
const k2Map = new Map();
const charBlocks = k2Xml.split('<character>').slice(1);
for (const block of charBlocks) {
  const litMatch = block.match(/<literal>([^<]+)<\/literal>/);
  if (!litMatch) continue;
  const ch = decodeXmlEntities(litMatch[1]);
  if (!targetSet.has(ch)) continue;

  const strokeMatch = block.match(/<stroke_count>(\d+)<\/stroke_count>/);
  const strokes = strokeMatch ? parseInt(strokeMatch[1], 10) : 0;

  const onReadings = [];
  for (const m of block.matchAll(/<reading r_type="ja_on">([^<]+)<\/reading>/g)) {
    const val = decodeXmlEntities(m[1].trim());
    if (val && !onReadings.includes(val)) onReadings.push(val);
  }

  const kunReadings = [];
  for (const m of block.matchAll(/<reading r_type="ja_kun">([^<]+)<\/reading>/g)) {
    const val = decodeXmlEntities(m[1].trim());
    if (val && !kunReadings.includes(val)) kunReadings.push(val);
  }

  const nanori = [];
  for (const m of block.matchAll(/<nanori>([^<]+)<\/nanori>/g)) {
    const val = decodeXmlEntities(m[1].trim());
    if (val && !nanori.includes(val)) nanori.push(val);
  }

  k2Map.set(ch, { onReadings, kunReadings, nanori, strokes });
}

// Parse Unihan_Readings fallback (`kJapanese`)
const unihanJapanese = new Map();
for (const line of readFileSync(unihanReadingsPath, 'utf8').split('\n')) {
  if (!line.startsWith('U+')) continue;
  const [cpStr, field, value] = line.split('\t');
  if (field !== 'kJapanese' || !value) continue;
  const cp = parseInt(cpStr.slice(2), 16);
  const ch = String.fromCodePoint(cp);
  if (!targetSet.has(ch)) continue;
  unihanJapanese.set(ch, value.trim().split(/\s+/).filter(Boolean));
}

// Parse Unihan_IRGSources fallback (`kTotalStrokes`)
const unihanStrokes = new Map();
for (const line of readFileSync(unihanIrgPath, 'utf8').split('\n')) {
  if (!line.startsWith('U+')) continue;
  const [cpStr, field, value] = line.split('\t');
  if (field !== 'kTotalStrokes' || !value) continue;
  const cp = parseInt(cpStr.slice(2), 16);
  const ch = String.fromCodePoint(cp);
  if (!targetSet.has(ch)) continue;
  const firstStroke = parseInt(value.trim().split(/\s+/)[0], 10);
  if (Number.isFinite(firstStroke) && firstStroke > 0) {
    unihanStrokes.set(ch, firstStroke);
  }
}

const rows = [];
let withReadings = 0;
let withStrokes = 0;

for (const ch of targetKanji) {
  const k2 = k2Map.get(ch);
  let onList = k2 ? [...k2.onReadings] : [];
  let kunList = k2 ? [...k2.kunReadings] : [];
  const strokes = (k2 && k2.strokes > 0 ? k2.strokes : unihanStrokes.get(ch)) || 0;

  if (onList.length === 0 && kunList.length === 0) {
    const uList = unihanJapanese.get(ch) || [];
    for (const token of uList) {
      if (isKatakanaLike(token)) {
        if (!onList.includes(token)) onList.push(token);
      } else {
        if (!kunList.includes(token)) kunList.push(token);
      }
    }
    if (onList.length === 0 && kunList.length === 0 && k2?.nanori.length) {
      kunList.push(...k2.nanori);
    }
  }

  if (onList.length > 0 || kunList.length > 0) withReadings++;
  if (strokes > 0) withStrokes++;

  const onStr = onList.join(' ');
  const kunStr = kunList.join(' ');
  rows.push(`  ${JSON.stringify(ch)}: [${JSON.stringify(onStr)}, ${JSON.stringify(kunStr)}, ${strokes}],`);
}

// Spot checks
const checkSpot = (ch, expectStroke) => {
  const k2 = k2Map.get(ch);
  if (!k2 || k2.strokes !== expectStroke) {
    console.error(`Spot check failed for ${ch}: expected ${expectStroke}, got ${k2?.strokes}`);
    process.exit(1);
  }
};
checkSpot('愛', 13);
checkSpot('亜', 7);
checkSpot('鬱', 29);

const output = `/**
 * Kanji Readings & Stroke Count Dictionary (${targetKanji.length.toLocaleString('en-US')} JIS Level 1-4 kanji).
 * Tuple format: [onReadingsKatakana, kunReadingsHiragana, totalStrokes]
 *
 * Generated by scripts/generate-kanji-dictionary.mjs from KANJIDIC2 & Unihan.
 * Do not edit by hand.
 */
export const KANJI_DICTIONARY_PACKED: Record<string, readonly [string, string, number]> = {
${rows.join('\n')}
};
`;

writeFileSync(path.join(repoRoot, 'src/data/kanjiDictionaryData.ts'), output);
console.log(
  `Wrote src/data/kanjiDictionaryData.ts (${targetKanji.length} kanji, ${withReadings} with readings, ${withStrokes} with strokes)`
);
