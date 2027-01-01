import type * as opentype from 'opentype.js';
import {
  OpenTypeFeatureLigature,
  VerticalWritingGlyphSub,
} from '../../types';
import {
  ClassDefTableLike,
  CoverageTableLike,
  OpenTypeFeatureLookupTable,
  collectFeatureLookupsByTag,
  expandCoverageTable,
  formatImportedKerningKey,
  lookupClassDef,
  unwrapExtensionSubtables,
} from './ioImportTables';

const MAX_IMPORTED_KERNING_PAIRS = 25_000;

export function extractImportedGsubFeatures(
  tablesObj: Record<string, unknown>,
  font: opentype.Font,
  primaryUnicodeByGlyphIndex: Map<number, number>
): {
  importedVertSubs: VerticalWritingGlyphSub[];
  importedLigatures: OpenTypeFeatureLigature[];
  referencedInternalIdByGlyphIndex: Map<number, string>;
} {
  const gsubTable = (tablesObj.gsub ?? tablesObj.GSUB) as OpenTypeFeatureLookupTable | undefined;
  const importedVertSubs: VerticalWritingGlyphSub[] = [];
  const importedLigatures: OpenTypeFeatureLigature[] = [];
  const referencedInternalIdByGlyphIndex = new Map<number, string>();

  const ensureInternalIdForGlyphIndex = (glyphIndex: number, prefix: string): string => {
    const existing = referencedInternalIdByGlyphIndex.get(glyphIndex);
    if (existing) return existing;
    const rawName = font.glyphs.get(glyphIndex)?.name;
    const safeName = rawName ? rawName.replace(/[^A-Za-z0-9._-]/g, '_') : `gid_${glyphIndex}`;
    const internalId = `${prefix}_${glyphIndex}_${safeName}`;
    referencedInternalIdByGlyphIndex.set(glyphIndex, internalId);
    return internalId;
  };

  if (!gsubTable) {
    return { importedVertSubs, importedLigatures, referencedInternalIdByGlyphIndex };
  }

  // 1. Vertical substitutions: vert / vrt2 (Lookup Type 1)
  const seenVertSrc = new Set<number>();
  const vertLookups = collectFeatureLookupsByTag(gsubTable, ['vert', 'vrt2']).sort((a, b) =>
    a.tag === b.tag ? 0 : a.tag === 'vert' ? -1 : 1
  );
  for (const { lookup } of vertLookups) {
    const subtables = unwrapExtensionSubtables(lookup, 7, 1);
    for (const st of subtables) {
      const covGlyphs = expandCoverageTable(st.coverage as CoverageTableLike);
      for (let k = 0; k < covGlyphs.length; k++) {
        const srcGid = covGlyphs[k];
        if (typeof srcGid !== 'number') continue;
        let targetGid: number | undefined;
        if (st.substFormat === 1 && typeof st.deltaGlyphId === 'number') {
          targetGid = (srcGid + st.deltaGlyphId) & 0xffff;
        } else if (st.substFormat === 2 && Array.isArray(st.substitute)) {
          targetGid = st.substitute[k] as number | undefined;
        }
        if (typeof targetGid !== 'number' || targetGid <= 0 || targetGid >= font.glyphs.length || targetGid === srcGid) {
          continue;
        }
        const srcUnicode = primaryUnicodeByGlyphIndex.get(srcGid);
        if (!srcUnicode || seenVertSrc.has(srcUnicode)) continue;
        seenVertSrc.add(srcUnicode);

        const targetUnicode = primaryUnicodeByGlyphIndex.get(targetGid);
        const hex = srcUnicode.toString(16).toUpperCase().padStart(4, '0');
        if (targetUnicode) {
          importedVertSubs.push({
            id: `import-vert-${hex}`,
            sourceUnicode: srcUnicode,
            vertUnicode: targetUnicode,
            enabled: true,
          });
        } else {
          const internalId = ensureInternalIdForGlyphIndex(targetGid, 'vert');
          importedVertSubs.push({
            id: `import-vert-${hex}`,
            sourceUnicode: srcUnicode,
            vertUnicode: srcUnicode,
            vertInternalGlyphId: internalId,
            enabled: true,
          });
        }
      }
    }
  }

  // 2. Ligatures: liga / dlig / rlig (Lookup Type 4)
  const seenLigatureKeys = new Set<string>();
  const ligLookups = collectFeatureLookupsByTag(gsubTable, ['liga', 'dlig', 'rlig']);
  for (const { tag, lookup } of ligLookups) {
    const ligType = tag as 'liga' | 'dlig' | 'rlig';
    const subtables = unwrapExtensionSubtables(lookup, 7, 4);
    for (const st of subtables) {
      const covGlyphs = expandCoverageTable(st.coverage as CoverageTableLike);
      const ligSets = (st.ligatureSets ?? st.ligSets) as
        | Array<Array<{ ligGlyph?: number; components?: number[] }>>
        | undefined;
      if (!Array.isArray(ligSets)) continue;
      for (let k = 0; k < covGlyphs.length; k++) {
        const firstGid = covGlyphs[k];
        const set = ligSets[k];
        if (typeof firstGid !== 'number' || !Array.isArray(set)) continue;
        for (const entry of set) {
          if (!entry || typeof entry.ligGlyph !== 'number' || !Array.isArray(entry.components)) continue;
          if (entry.ligGlyph <= 0 || entry.ligGlyph >= font.glyphs.length) continue;
          const inputGids = [firstGid, ...entry.components];
          if (inputGids.length < 2) continue;

          const inputChars: string[] = [];
          let validInputs = true;
          for (const gid of inputGids) {
            const u = primaryUnicodeByGlyphIndex.get(gid);
            if (!u) {
              validInputs = false;
              break;
            }
            try {
              inputChars.push(String.fromCodePoint(u));
            } catch {
              validInputs = false;
              break;
            }
          }
          if (!validInputs) continue;

          const dedupeKey = `${ligType}:${inputChars.join('\u0000')}`;
          if (seenLigatureKeys.has(dedupeKey)) continue;
          seenLigatureKeys.add(dedupeKey);

          const targetUnicode = primaryUnicodeByGlyphIndex.get(entry.ligGlyph);
          const ligName = inputChars.join('');
          if (targetUnicode) {
            importedLigatures.push({
              id: `import-${ligType}-${importedLigatures.length}`,
              type: ligType,
              name: ligName,
              inputChars,
              substituteUnicode: targetUnicode,
              enabled: true,
            });
          } else {
            const internalId = ensureInternalIdForGlyphIndex(entry.ligGlyph, ligType);
            importedLigatures.push({
              id: `import-${ligType}-${importedLigatures.length}`,
              type: ligType,
              name: ligName,
              inputChars,
              substituteUnicode: 0,
              substituteInternalGlyphId: internalId,
              enabled: true,
            });
          }
        }
      }
    }
  }

  return { importedVertSubs, importedLigatures, referencedInternalIdByGlyphIndex };
}

export function extractImportedKerningPairs(
  tablesObj: Record<string, unknown>,
  font: opentype.Font,
  primaryUnicodeByGlyphIndex: Map<number, number>,
  scale: number
): {
  importedKerning: Record<string, number>;
  kerningPairsImported: number;
  kerningPairsSkipped: number;
} {
  const importedKerning: Record<string, number> = {};
  let kerningPairsImported = 0;
  let kerningPairsSkipped = 0;

  const tryRecordKerningPair = (
    leftGid: number,
    rightGid: number,
    rawAmount: number
  ): 'recorded' | 'ignored' | 'limit' => {
    if (typeof rawAmount !== 'number' || !Number.isFinite(rawAmount) || rawAmount === 0) {
      return 'ignored';
    }
    const leftU = primaryUnicodeByGlyphIndex.get(leftGid);
    const rightU = primaryUnicodeByGlyphIndex.get(rightGid);
    if (!leftU || !rightU) {
      kerningPairsSkipped++;
      return 'ignored';
    }
    const scaledAmount = Math.round(rawAmount * scale);
    if (scaledAmount === 0) return 'ignored';
    const pairKey = formatImportedKerningKey(leftU, rightU);
    const alreadyExists = Object.prototype.hasOwnProperty.call(importedKerning, pairKey);
    if (!alreadyExists && kerningPairsImported >= MAX_IMPORTED_KERNING_PAIRS) {
      kerningPairsSkipped++;
      return 'limit';
    }
    importedKerning[pairKey] = scaledAmount;
    if (!alreadyExists) {
      kerningPairsImported++;
    }
    return 'recorded';
  };

  // Collect raw kern-table pairs without double counting font.kerningPairs and tables.kern.tables
  const rawKernPairs = new Map<string, number>();
  const fontKerningPairs = (font as unknown as { kerningPairs?: Record<string, number> }).kerningPairs;
  if (fontKerningPairs && typeof fontKerningPairs === 'object') {
    for (const [k, v] of Object.entries(fontKerningPairs)) {
      if (typeof v === 'number' && Number.isFinite(v) && v !== 0) {
        rawKernPairs.set(k, v);
      }
    }
  }
  const kernTableObj = tablesObj.kern as
    | { tables?: Array<{ pairs?: Record<string, number> }> }
    | undefined;
  if (kernTableObj && Array.isArray(kernTableObj.tables)) {
    for (const table of kernTableObj.tables) {
      if (!table?.pairs || typeof table.pairs !== 'object') continue;
      for (const [k, v] of Object.entries(table.pairs)) {
        if (typeof v === 'number' && Number.isFinite(v) && v !== 0) {
          rawKernPairs.set(k, v);
        }
      }
    }
  }
  let kerningLimitReached = false;
  for (const [rawKey, rawVal] of rawKernPairs.entries()) {
    const parts = rawKey.split(',');
    if (parts.length !== 2) {
      kerningPairsSkipped++;
      continue;
    }
    const leftGid = Number(parts[0]);
    const rightGid = Number(parts[1]);
    if (!Number.isInteger(leftGid) || !Number.isInteger(rightGid)) {
      kerningPairsSkipped++;
      continue;
    }
    if (tryRecordKerningPair(leftGid, rightGid, rawVal) === 'limit') {
      kerningLimitReached = true;
      break;
    }
  }

  // Extract GPOS PairPos (Lookup Type 2 format 1 & format 2)
  const gposTable = (tablesObj.gpos ?? tablesObj.GPOS) as OpenTypeFeatureLookupTable | undefined;
  if (!kerningLimitReached && gposTable && Array.isArray(gposTable.lookups)) {
    const kernLookups = collectFeatureLookupsByTag(gposTable, ['kern']);
    const pairLookupsToScan =
      kernLookups.length > 0
        ? kernLookups.map((item) => item.lookup)
        : gposTable.lookups;

    gposScan: for (const lookup of pairLookupsToScan) {
      const subtables = unwrapExtensionSubtables(lookup, 9, 2);
      for (const st of subtables) {
        const posFormat = st.posFormat as number | undefined;
        const covGlyphs = expandCoverageTable(st.coverage as CoverageTableLike);
        if (posFormat === 1 && Array.isArray(st.pairSets)) {
          const pairSets = st.pairSets as Array<
            Array<{
              secondGlyph?: number;
              value1?: { xAdvance?: number };
              value2?: { xAdvance?: number };
            }>
          >;
          for (let i = 0; i < covGlyphs.length; i++) {
            const leftGid = covGlyphs[i];
            const set = pairSets[i];
            if (typeof leftGid !== 'number' || !Array.isArray(set)) continue;
            for (const pair of set) {
              if (!pair || typeof pair.secondGlyph !== 'number') continue;
              const val = (pair.value1?.xAdvance ?? 0) + (pair.value2?.xAdvance ?? 0);
              if (val !== 0) {
                if (tryRecordKerningPair(leftGid, pair.secondGlyph, val) === 'limit') {
                  break gposScan;
                }
              }
            }
          }
        } else if (posFormat === 2 && Array.isArray(st.classRecords)) {
          const classDef1 = st.classDef1 as ClassDefTableLike | undefined;
          const classDef2 = st.classDef2 as ClassDefTableLike | undefined;
          const classRecords = st.classRecords as Array<
            Array<{ value1?: { xAdvance?: number }; value2?: { xAdvance?: number } }>
          >;
          const rightGidsByClass2 = new Map<number, number[]>();
          for (const rightGid of primaryUnicodeByGlyphIndex.keys()) {
            const c2 = lookupClassDef(classDef2, rightGid);
            let list = rightGidsByClass2.get(c2);
            if (!list) {
              list = [];
              rightGidsByClass2.set(c2, list);
            }
            list.push(rightGid);
          }

          for (const leftGid of covGlyphs) {
            if (typeof leftGid !== 'number' || !primaryUnicodeByGlyphIndex.has(leftGid)) continue;
            const c1 = lookupClassDef(classDef1, leftGid);
            const row = classRecords[c1];
            if (!Array.isArray(row)) continue;
            for (const [c2, rightGids] of rightGidsByClass2.entries()) {
              const rec = row[c2];
              if (!rec) continue;
              const val = (rec.value1?.xAdvance ?? 0) + (rec.value2?.xAdvance ?? 0);
              if (val === 0) continue;
              for (const rightGid of rightGids) {
                if (tryRecordKerningPair(leftGid, rightGid, val) === 'limit') {
                  break gposScan;
                }
              }
            }
          }
        }
      }
    }
  }

  return { importedKerning, kerningPairsImported, kerningPairsSkipped };
}

export function collectImportedIvsPairsByGlyphIndex(
  tablesObj: Record<string, unknown>
): Map<number, { baseUnicode: number; selectorCode: number }[]> {
  // Collect cmap format 14 Unicode Variation Sequences (NonDefaultUVS mappings)
  const ivsPairsByGlyphIndex = new Map<number, { baseUnicode: number; selectorCode: number }[]>();
  const rawCmap = tablesObj.cmap as
    | {
        varSelectorList?: Record<
          string,
          {
            varSelector?: number;
            nonDefaultUVS?: {
              uvsMappings?: Record<string, { unicodeValue?: number; glyphID?: number }>;
            };
          }
        >;
      }
    | undefined;
  if (rawCmap?.varSelectorList && typeof rawCmap.varSelectorList === 'object') {
    for (const [selKey, rec] of Object.entries(rawCmap.varSelectorList)) {
      const selectorCode =
        typeof rec?.varSelector === 'number' && Number.isInteger(rec.varSelector)
          ? rec.varSelector
          : Number(selKey);
      if (!Number.isInteger(selectorCode) || selectorCode <= 0 || selectorCode > 0x10ffff) continue;
      const mappings = rec?.nonDefaultUVS?.uvsMappings;
      if (!mappings || typeof mappings !== 'object') continue;
      for (const mapping of Object.values(mappings)) {
        const baseUnicode = mapping?.unicodeValue;
        const glyphID = mapping?.glyphID;
        if (
          typeof baseUnicode === 'number' &&
          Number.isInteger(baseUnicode) &&
          baseUnicode > 0 &&
          baseUnicode <= 0x10ffff &&
          typeof glyphID === 'number' &&
          Number.isInteger(glyphID) &&
          glyphID > 0
        ) {
          const list = ivsPairsByGlyphIndex.get(glyphID) || [];
          list.push({ baseUnicode, selectorCode });
          ivsPairsByGlyphIndex.set(glyphID, list);
        }
      }
    }
  }
  return ivsPairsByGlyphIndex;
}
