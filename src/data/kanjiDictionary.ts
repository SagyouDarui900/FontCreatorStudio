import { toHiragana } from '../utils/kana';

export interface KanjiDictionaryEntry {
  char: string;
  code: number;
  on: string[];
  kun: string[];
  strokes: number;
}

interface IndexedKanjiEntry extends KanjiDictionaryEntry {
  /** Normalized hiragana readings separated by newlines for fast substring search */
  searchableReadings: string;
}

let packedData: Record<string, readonly [string, string, number]> | null = null;
let loadPromise: Promise<void> | null = null;
const entryCache = new Map<string, IndexedKanjiEntry | null>();

const HAS_KANA_REGEX = /[\u3041-\u3096\u30a1-\u30fa]/;
const STROKE_QUERY_REGEX = /^(\d{1,2})(?:画|かく)$/;

/**
 * Lazily loads the 10,050-kanji readings & stroke count dictionary chunk.
 */
export function loadKanjiDictionary(): Promise<void> {
  if (packedData) return Promise.resolve();
  if (!loadPromise) {
    loadPromise = import('./kanjiDictionaryData.json')
      .then((mod) => {
        packedData = mod.default as unknown as Record<string, readonly [string, string, number]>;
      })
      .catch((err) => {
        loadPromise = null;
        throw err;
      });
  }
  return loadPromise;
}

export function isKanjiDictionaryLoaded(): boolean {
  return packedData !== null;
}

function getIndexedEntry(char: string): IndexedKanjiEntry | null {
  if (!packedData || !char) return null;
  const cached = entryCache.get(char);
  if (cached !== undefined) return cached;

  const raw = packedData[char];
  if (!raw) {
    entryCache.set(char, null);
    return null;
  }

  const [onRaw, kunRaw, strokes] = raw;
  const on = onRaw ? onRaw.split(' ').filter(Boolean) : [];
  const kun = kunRaw ? kunRaw.split(' ').filter(Boolean) : [];

  const readingTokens: string[] = [];
  for (const r of on) {
    const h = toHiragana(r.toLowerCase());
    if (h) readingTokens.push(h);
  }
  for (const r of kun) {
    const clean = toHiragana(r.replace(/[.-]/g, '').toLowerCase());
    const stem = toHiragana(r.split('.')[0].replace(/-/g, '').toLowerCase());
    if (clean) readingTokens.push(clean);
    if (stem && stem !== clean) readingTokens.push(stem);
  }

  const indexed: IndexedKanjiEntry = {
    char,
    code: char.codePointAt(0) || 0,
    on,
    kun,
    strokes,
    searchableReadings: readingTokens.join('\n'),
  };
  entryCache.set(char, indexed);
  return indexed;
}

/**
 * Look up On/Kun readings and stroke count for a JIS Level 1-4 / Jinmeiyo kanji.
 * Returns undefined until `loadKanjiDictionary()` has resolved or if not in dataset.
 */
export function getKanjiDictionaryEntry(char: string): KanjiDictionaryEntry | undefined {
  const entry = getIndexedEntry(char);
  if (!entry) return undefined;
  return {
    char: entry.char,
    code: entry.code,
    on: entry.on,
    kun: entry.kun,
    strokes: entry.strokes,
  };
}

/**
 * Parses explicit stroke-count search queries such as `"13画"` or `"13かく"`.
 */
export function parseStrokeCountQuery(normalizedQuery: string): number | null {
  const m = STROKE_QUERY_REGEX.exec(normalizedQuery.trim());
  if (!m) return null;
  const val = Number.parseInt(m[1], 10);
  return Number.isFinite(val) && val > 0 && val <= 64 ? val : null;
}

/**
 * Returns true if the kanji matches a normalized reading (kana) or stroke-count (`13画`) query.
 * Safe no-op (`false`) before `loadKanjiDictionary()` resolves.
 */
export function matchesKanjiDictionaryQuery(
  char: string,
  normalizedQuery: string
): boolean {
  if (!packedData || !normalizedQuery || !char) return false;

  const strokeTarget = parseStrokeCountQuery(normalizedQuery);
  if (strokeTarget !== null) {
    const entry = getIndexedEntry(char);
    return entry !== null && entry.strokes === strokeTarget;
  }

  if (!HAS_KANA_REGEX.test(normalizedQuery)) {
    return false;
  }

  const entry = getIndexedEntry(char);
  if (!entry || !entry.searchableReadings) return false;

  const queryHira = toHiragana(normalizedQuery);
  return entry.searchableReadings.includes(queryHira);
}

/**
 * Formats a compact Japanese tooltip summary of readings and stroke count.
 */
export function formatKanjiReadingSummary(char: string): string {
  const entry = getIndexedEntry(char);
  if (!entry) return '';
  const parts: string[] = [];
  if (entry.strokes > 0) parts.push(`${entry.strokes}画`);
  const readings = [...entry.on.slice(0, 2), ...entry.kun.slice(0, 2)];
  if (readings.length > 0) parts.push(readings.join('・'));
  return parts.join(' / ');
}
