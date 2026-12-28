/**
 * Kangxi radical number (1-214) for every JIS X 0208 level 1 / level 2 kanji
 * and every JIS X 0213 level 3 / level 4 kanji (10,050 kanji).
 * Data lives in kanjiKangxiRadicalsData.json and is loaded on demand.
 */

let cachedRadicalMap: Record<string, number> | null = null;
let loadPromise: Promise<Record<string, number>> | null = null;

/**
 * Lazily loads the 10,050-kanji primary Kangxi radical lookup map.
 */
export function loadKanjiKangxiRadicals(): Promise<Record<string, number>> {
  if (cachedRadicalMap) return Promise.resolve(cachedRadicalMap);
  if (!loadPromise) {
    loadPromise = import('./kanjiKangxiRadicalsData.json')
      .then((mod) => {
        cachedRadicalMap = mod.default as unknown as Record<string, number>;
        return cachedRadicalMap;
      })
      .catch((err) => {
        loadPromise = null;
        throw err;
      });
  }
  return loadPromise;
}

export function isKanjiKangxiRadicalsLoaded(): boolean {
  return cachedRadicalMap !== null;
}

/**
 * Kangxi radical number (1-214) for a JIS level 1-4 kanji, or undefined
 * if the character is missing or `loadKanjiKangxiRadicals()` has not resolved.
 */
export function getKangxiRadicalForKanji(char: string): number | undefined {
  return cachedRadicalMap?.[char];
}
