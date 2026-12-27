#!/usr/bin/env node
/**
 * Generate:
 * 1) src/data/kanjiVariantsData.ts — Unihan Japanese Old<->New (旧字体⇔新字体),
 *    Compatibility<->Unified (互換漢字⇔CJK統合漢字), and JIS90<->JIS2004 IVD mapping
 * 2) src/data/ivsExtendedData.ts — Comprehensive multi-variant IVD database
 *    from Unicode IVD_Sequences.txt (Adobe-Japan1 & Moji_Joho) for JIS Level 1-4 kanji.
 *
 * Usage:
 *   node scripts/generate-kanji-variants-and-ivs.mjs <IVD_Sequences.txt> <Unihan_Variants.txt>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [ivdPath, unihanVariantsPath] = process.argv.slice(2);

if (!ivdPath || !unihanVariantsPath) {
  console.error(
    'Usage: node scripts/generate-kanji-variants-and-ivs.mjs <IVD_Sequences.txt> <Unihan_Variants.txt>'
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
const targetCpSet = new Set(targetKanji.map((c) => c.codePointAt(0)));

// 1. Parse Unihan_Variants.txt
const oldToNewPairs = [];
const newToOldPairs = [];
const compatToUnified = new Map();

function parseVariantTargets(raw) {
  // Format e.g. "U+842C U+4E07<kMatthews"
  return raw
    .trim()
    .split(/\s+/)
    .map((tok) => tok.split('<')[0])
    .filter((tok) => /^U\+[0-9A-F]+$/i.test(tok))
    .map((tok) => String.fromCodePoint(parseInt(tok.slice(2), 16)));
}

for (const line of readFileSync(unihanVariantsPath, 'utf8').split('\n')) {
  if (!line.startsWith('U+')) continue;
  const [cpStr, field, value] = line.split('\t');
  if (!cpStr || !field || !value) continue;
  const cp = parseInt(cpStr.slice(2), 16);
  const srcChar = String.fromCodePoint(cp);

  if (field === 'kJapaneseOldVariant' && targetCpSet.has(cp)) {
    const olds = parseVariantTargets(value);
    if (olds.length > 0) newToOldPairs.push([srcChar, olds]);
  } else if (field === 'kJapaneseNewVariant' && targetCpSet.has(cp)) {
    const news = parseVariantTargets(value);
    if (news.length > 0) oldToNewPairs.push([srcChar, news]);
  } else if (field === 'kCompatibilityVariant' && targetCpSet.has(cp)) {
    const unified = parseVariantTargets(value);
    if (unified.length > 0 && unified[0] !== srcChar) {
      compatToUnified.set(srcChar, unified[0]);
    }
  }
}

// 2. Parse IVD_Sequences.txt for Adobe-Japan1 & Moji_Joho
// Keep entries for all JIS kanji that have >=2 selectors in Adobe-Japan1 OR >=2 in Moji_Joho,
// OR are in the core Adobe-Japan1 JIS90/2004 alternate CID block (CID 7633..8358).
const byBase = new Map(); // cp -> { aj: Array<[vs, id]>, mj: Array<[vs, id]> }
for (const line of readFileSync(ivdPath, 'utf8').split('\n')) {
  if (!line || line.startsWith('#')) continue;
  const parts = line.split(';').map((s) => s.trim());
  if (parts.length < 3) continue;
  const [seq, col, id] = parts;
  if (col !== 'Adobe-Japan1' && col !== 'Moji_Joho') continue;
  const [baseHex, vsHex] = seq.split(/\s+/);
  const baseCp = parseInt(baseHex, 16);
  const vsCp = parseInt(vsHex, 16);
  if (!targetCpSet.has(baseCp) || !Number.isFinite(vsCp)) continue;

  let entry = byBase.get(baseCp);
  if (!entry) {
    entry = { aj: [], mj: [] };
    byBase.set(baseCp, entry);
  }
  const bucket = col === 'Adobe-Japan1' ? entry.aj : entry.mj;
  if (!bucket.some(([existingVs]) => existingVs === vsCp)) {
    bucket.push([vsCp, id]);
  }
}

// Build JIS90 <-> JIS2004 CID comparison entries where Adobe-Japan1 explicitly pairs
// standard CID with CID+7633..8358 (JIS90/traditional shape alternate)
const jis90IvsRows = [];
const extendedIvsRows = [];

for (const ch of targetKanji) {
  const cp = ch.codePointAt(0);
  const entry = byBase.get(cp);
  if (!entry) continue;

  const hasAjMulti = entry.aj.length >= 2;
  const hasMjMulti = entry.mj.length >= 2;
  const hasBothAjAndMj = entry.aj.length >= 1 && entry.mj.length >= 1;

  if (hasAjMulti) {
    const cidNums = entry.aj.map(([vs, id]) => ({
      vs,
      id,
      cid: parseInt(id.replace('CID+', ''), 10),
    }));
    const hasJis90CidBlock = cidNums.some((c) => c.cid >= 7633 && c.cid <= 8358);
    if (hasJis90CidBlock) {
      // [char, [[vsCode, cidLabel], ...]]
      jis90IvsRows.push(
        `  ${JSON.stringify(ch)}: [${cidNums.map((c) => `[${c.vs}, ${JSON.stringify(c.id)}]`).join(', ')}],`
      );
    }
  }

  if (hasAjMulti || hasMjMulti || hasBothAjAndMj) {
    // Compact entry: [unicode, [[vsCode, collectionCode(0=AJ1,1=MJ), glyphId], ...]]
    const packedVariants = [];
    for (const [vs, id] of entry.aj) {
      packedVariants.push(`[${vs}, 0, ${JSON.stringify(id)}]`);
    }
    for (const [vs, id] of entry.mj) {
      packedVariants.push(`[${vs}, 1, ${JSON.stringify(id)}]`);
    }
    extendedIvsRows.push(`  [${cp}, [${packedVariants.join(', ')}]],`);
  }
}

const variantsContent = `/**
 * Japanese Variant Kanji Database:
 * 1) Shinjitai <-> Kyujitai mappings (Unihan kJapaneseOldVariant / kJapaneseNewVariant)
 * 2) Compatibility CJK Kanji <-> Unified CJK Kanji (Unihan kCompatibilityVariant)
 * 3) JIS90 / JIS2004 Adobe-Japan1 dual-CID IVS candidates (CID+7633..8358 alternates)
 *
 * Generated by scripts/generate-kanji-variants-and-ivs.mjs from Unicode Unihan & IVD.
 * Do not edit by hand.
 */

export const SHINJITAI_TO_KYUJITAI: Record<string, readonly string[]> = {
${newToOldPairs.map(([ch, list]) => `  ${JSON.stringify(ch)}: ${JSON.stringify(list)},`).join('\n')}
};

export const KYUJITAI_TO_SHINJITAI: Record<string, readonly string[]> = {
${oldToNewPairs.map(([ch, list]) => `  ${JSON.stringify(ch)}: ${JSON.stringify(list)},`).join('\n')}
};

export const COMPATIBILITY_TO_UNIFIED_KANJI: Record<string, string> = {
${[...compatToUnified.entries()].map(([c, u]) => `  ${JSON.stringify(c)}: ${JSON.stringify(u)},`).join('\n')}
};

/**
 * Characters whose Adobe-Japan1 IVD sequences contrast standard CID with JIS90/traditional CID (7633..8358).
 * Tuple: [selectorCode, AdobeJapan1CidLabel]
 */
export const JIS_AJ1_DUAL_VARIANTS: Record<string, ReadonlyArray<readonly [number, string]>> = {
${jis90IvsRows.join('\n')}
};
`;

const ivsExtendedContent = `/**
 * Extended Unicode IVD Sequences for JIS Level 1-4 & Jinmeiyo kanji.
 * Source: Unicode IVD_Sequences.txt (Adobe-Japan1 & Moji_Joho collections).
 *
 * Tuple format:
 *   [baseUnicode, Array<[selectorCode, collectionFlag (0 = 'Adobe-Japan1', 1 = 'Moji_Joho'), registryGlyphId]>]
 *
 * Generated by scripts/generate-kanji-variants-and-ivs.mjs. Do not edit by hand.
 */
export const IVS_EXTENDED_PACKED: ReadonlyArray<
  readonly [number, ReadonlyArray<readonly [number, 0 | 1, string]>]
> = [
${extendedIvsRows.join('\n')}
];
`;

writeFileSync(path.join(repoRoot, 'src/data/kanjiVariantsData.ts'), variantsContent);
writeFileSync(path.join(repoRoot, 'src/data/ivsExtendedData.ts'), ivsExtendedContent);
console.log(
  `Wrote src/data/kanjiVariantsData.ts (new->old: ${newToOldPairs.length}, old->new: ${oldToNewPairs.length}, compat: ${compatToUnified.size}, AJ1 JIS90/2004: ${jis90IvsRows.length})`
);
console.log(`Wrote src/data/ivsExtendedData.ts (${extendedIvsRows.length} base kanji)`);
