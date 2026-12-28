/**
 * Complete 214 Kangxi Radicals Catalog (康熙字典部首 全214部首 完全網羅)
 * Data lives in kangxi214RadicalsData.json so it is loaded on demand into
 * a separate async chunk instead of swelling the main bundle.
 */

export interface KangxiRadicalFullEntry {
  number: number;
  char: string;
  displayChar: string;
  altChars?: string[];
  name: string;
  reading: string;
  strokes: number;
  category: 'hen' | 'tsukuri' | 'kanmuri' | 'ashi' | 'tare' | 'nyo' | 'kamae' | 'basic';
  categoryName: string;
  description: string;
  kanjiList: string[];
}

let cachedRadicals: KangxiRadicalFullEntry[] | null = null;
let loadPromise: Promise<KangxiRadicalFullEntry[]> | null = null;

/**
 * Lazily loads the 214 Kangxi radicals dataset chunk and caches it in memory.
 */
export function loadKangxi214Radicals(): Promise<KangxiRadicalFullEntry[]> {
  if (cachedRadicals) return Promise.resolve(cachedRadicals);
  if (!loadPromise) {
    loadPromise = import('./kangxi214RadicalsData.json')
      .then((mod) => {
        cachedRadicals = mod.default as unknown as KangxiRadicalFullEntry[];
        return cachedRadicals;
      })
      .catch((err) => {
        loadPromise = null;
        throw err;
      });
  }
  return loadPromise;
}

export function isKangxi214RadicalsLoaded(): boolean {
  return cachedRadicals !== null;
}

/**
 * Returns the cached 214 Kangxi radicals array, or `[]` before
 * `loadKangxi214Radicals()` resolves.
 */
export function getKangxi214Radicals(): KangxiRadicalFullEntry[] {
  return cachedRadicals ?? [];
}
