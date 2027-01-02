import type { FontProject, GlyphData, IvsGlyphVariant } from '../../types';
import { JOUYOU_KANJI_2136 } from '../../data/jisKanjiSets';
import { JIS_LEVEL_1_KANJI } from '../../data/jisLevel1';
import { JIS_LEVEL_2_KANJI } from '../../data/jisLevel2';
import { parseKerningPairKey } from './validation';

export type FontSubsetMode = 'all' | 'kana_alnum' | 'joyo' | 'jis1' | 'jis2' | 'custom_text';

const SUBSET_VERTICAL_LINK_PAIRS: Array<[number, number]> = [
  [0x30fc, 0xfe31],
  [0x300c, 0xfe41],
  [0x300d, 0xfe42],
  [0x300e, 0xfe43],
  [0x300f, 0xfe44],
  [0x0028, 0xfe35],
  [0x0029, 0xfe36],
  [0xff08, 0xfe35],
  [0xff09, 0xfe36],
  [0x3008, 0xfe3f],
  [0x3009, 0xfe40],
  [0x300a, 0xfe3d],
  [0x300b, 0xfe3e],
  [0x3001, 0xfe11],
  [0x3002, 0xfe12],
  [0x2026, 0xfe19],
  [0x2025, 0xfe30],
  [0x301c, 0xfe4f],
];

function isKanaOrAlnumSubsetCodepoint(code: number): boolean {
  if (code >= 0x0020 && code <= 0x007e) return true; // Space + Printable ASCII
  if (code >= 0x3000 && code <= 0x303f) return true; // CJK symbols & punctuation (、。「」 etc.)
  if (code >= 0x3040 && code <= 0x309f) return true; // Hiragana
  if (code >= 0x30a0 && code <= 0x30ff) return true; // Katakana
  if (code >= 0xff01 && code <= 0xffef) return true; // Fullwidth ASCII & halfwidth forms
  return false;
}

let cachedJoyoSet: Set<number> | null = null;
let cachedJis1Set: Set<number> | null = null;
let cachedJis2Set: Set<number> | null = null;

function buildKanjiCodeSet(chars: string[]): Set<number> {
  const set = new Set<number>();
  for (const ch of chars) {
    const code = ch.codePointAt(0);
    if (code !== undefined) set.add(code);
  }
  return set;
}

function getJoyoSet(): Set<number> {
  if (!cachedJoyoSet) cachedJoyoSet = buildKanjiCodeSet(JOUYOU_KANJI_2136);
  return cachedJoyoSet;
}

function getJis1Set(): Set<number> {
  if (!cachedJis1Set) cachedJis1Set = buildKanjiCodeSet(JIS_LEVEL_1_KANJI);
  return cachedJis1Set;
}

function getJis2Set(): Set<number> {
  if (!cachedJis2Set) {
    const set = buildKanjiCodeSet(JIS_LEVEL_1_KANJI);
    for (const ch of JIS_LEVEL_2_KANJI) {
      const code = ch.codePointAt(0);
      if (code !== undefined) set.add(code);
    }
    cachedJis2Set = set;
  }
  return cachedJis2Set;
}

/**
 * Collect the set of Unicode codepoints retained for a given subset mode.
 */
export function collectSubsetGlyphUnicodes(
  project: FontProject,
  subsetMode: FontSubsetMode,
  customText = ''
): Set<number> {
  const glyphUnicodes = Object.keys(project.glyphs || {})
    .map((k) => Number(k))
    .filter((u) => Number.isInteger(u) && u >= 0);

  if (subsetMode === 'all') {
    return new Set(glyphUnicodes);
  }

  const needed = new Set<number>();
  if (subsetMode === 'kana_alnum') {
    for (const u of glyphUnicodes) {
      if (isKanaOrAlnumSubsetCodepoint(u)) needed.add(u);
    }
  } else if (subsetMode === 'joyo') {
    const kanji = getJoyoSet();
    for (const u of glyphUnicodes) {
      if (isKanaOrAlnumSubsetCodepoint(u) || kanji.has(u)) needed.add(u);
    }
  } else if (subsetMode === 'jis1') {
    const kanji = getJis1Set();
    for (const u of glyphUnicodes) {
      if (isKanaOrAlnumSubsetCodepoint(u) || kanji.has(u)) needed.add(u);
    }
  } else if (subsetMode === 'jis2') {
    const kanji = getJis2Set();
    for (const u of glyphUnicodes) {
      if (isKanaOrAlnumSubsetCodepoint(u) || kanji.has(u)) needed.add(u);
    }
  } else {
    for (const ch of Array.from(customText)) {
      const code = ch.codePointAt(0);
      if (code !== undefined) needed.add(code);
    }
    if (project.glyphs?.[0x0020]) {
      needed.add(0x0020);
    }
  }

  for (const [src, target] of SUBSET_VERTICAL_LINK_PAIRS) {
    if (needed.has(src) || needed.has(target)) {
      if (project.glyphs?.[src]) needed.add(src);
      if (project.glyphs?.[target]) needed.add(target);
    }
  }

  const features = project.openTypeFeatures;
  if (features) {
    for (const sub of features.verticalWriting?.substitutions || []) {
      if (!sub.enabled) continue;
      if (sub.vertInternalGlyphId) {
        continue;
      }
      if (needed.has(sub.sourceUnicode) && sub.vertUnicode > 0 && project.glyphs?.[sub.vertUnicode]) {
        needed.add(sub.vertUnicode);
      } else if (
        sub.vertUnicode > 0 &&
        needed.has(sub.vertUnicode) &&
        project.glyphs?.[sub.sourceUnicode]
      ) {
        needed.add(sub.sourceUnicode);
      }
    }
    for (const lig of features.ligatures || []) {
      if (!lig.enabled || lig.inputChars.length < 2) continue;
      const inputsPresent = lig.inputChars.every((ch) => {
        const c = ch.codePointAt(0);
        return c !== undefined && needed.has(c);
      });
      if (inputsPresent && !lig.substituteInternalGlyphId && lig.substituteUnicode > 0) {
        needed.add(lig.substituteUnicode);
      }
    }
    for (const rule of features.contextualAlternates || []) {
      if (!rule.enabled || !rule.targetChar) continue;
      const targetCode = rule.targetChar.codePointAt(0);
      if (targetCode === undefined || !needed.has(targetCode)) continue;
      if (!rule.alternateInternalGlyphId && rule.alternateUnicode > 0) {
        needed.add(rule.alternateUnicode);
      }
      if (
        !rule.secondAlternateInternalGlyphId &&
        typeof rule.secondAlternateUnicode === 'number' &&
        rule.secondAlternateUnicode > 0
      ) {
        needed.add(rule.secondAlternateUnicode);
      }
    }
    for (const ss of features.stylisticSets || []) {
      if (!ss.enabled || !needed.has(ss.sourceUnicode)) continue;
      if (!ss.substituteInternalGlyphId && ss.substituteUnicode > 0) {
        needed.add(ss.substituteUnicode);
      }
    }
  }

  return needed;
}

/**
 * Build a filtered FontProject for subsetted Web font output (`all`,
 * `kana_alnum`, or `custom_text`) without mutating the source project.
 */
export function buildFontSubsetProject(
  project: FontProject,
  subsetMode: FontSubsetMode = 'all',
  customText = ''
): FontProject {
  if (subsetMode === 'all') return project;

  const needed = collectSubsetGlyphUnicodes(project, subsetMode, customText);
  const glyphs: Record<number, GlyphData> = {};
  for (const u of needed) {
    const g = project.glyphs?.[u];
    if (g) glyphs[u] = g;
  }

  let ivsVariants = project.ivsVariants;
  if (project.ivsVariants) {
    const nextIvs: Record<string, IvsGlyphVariant> = {};
    for (const [k, v] of Object.entries(project.ivsVariants)) {
      if (v && needed.has(v.baseUnicode)) {
        nextIvs[k] = v;
      }
    }
    ivsVariants = nextIvs;
  }

  let kerning = project.kerning;
  if (project.kerning) {
    const nextKern: Record<string, number> = {};
    for (const [key, val] of Object.entries(project.kerning)) {
      const { left, right } = parseKerningPairKey(key);
      if (left !== null && right !== null && needed.has(left) && needed.has(right)) {
        nextKern[key] = val;
      }
    }
    kerning = nextKern;
  }

  let kerningGroups = project.kerningGroups;
  let retainedGroupIds: Set<string> | null = null;
  if (project.kerningGroups) {
    const nextGroups = project.kerningGroups
      .map((grp) => ({
        ...grp,
        glyphUnicodes: (grp.glyphUnicodes || []).filter((u) => needed.has(u)),
      }))
      .filter((grp) => grp.glyphUnicodes.length > 0);
    retainedGroupIds = new Set(nextGroups.map((g) => g.id));
    kerningGroups = nextGroups;
  }

  let kerningClassPairs = project.kerningClassPairs;
  if (project.kerningClassPairs) {
    const groupIds = retainedGroupIds ?? new Set<string>();
    kerningClassPairs = project.kerningClassPairs.filter(
      (pair) =>
        !pair.enabled || (groupIds.has(pair.leftGroupId) && groupIds.has(pair.rightGroupId))
    );
  }

  const hasInternalGlyph = (id?: string): boolean =>
    Boolean(id && project.internalGlyphs?.[id]);

  let openTypeFeatures = project.openTypeFeatures;
  if (project.openTypeFeatures) {
    const f = project.openTypeFeatures;
    openTypeFeatures = {
      ...f,
      customKerningPairs: (f.customKerningPairs || []).filter(
        (pair) =>
          !pair.enabled || (needed.has(pair.firstUnicode) && needed.has(pair.secondUnicode))
      ),
      ligatures: (f.ligatures || []).filter((lig) => {
        if (!lig.enabled) return true;
        const subPresent =
          hasInternalGlyph(lig.substituteInternalGlyphId) ||
          (needed.has(lig.substituteUnicode) && Boolean(project.glyphs?.[lig.substituteUnicode]));
        return (
          subPresent &&
          lig.inputChars.every((ch) => {
            const c = ch.codePointAt(0);
            return c !== undefined && needed.has(c);
          })
        );
      }),
      ...(f.verticalWriting
        ? {
            verticalWriting: {
              ...f.verticalWriting,
              substitutions: (f.verticalWriting.substitutions || []).filter((sub) => {
                if (!sub.enabled) return true;
                const vertPresent =
                  hasInternalGlyph(sub.vertInternalGlyphId) ||
                  (needed.has(sub.vertUnicode) && Boolean(project.glyphs?.[sub.vertUnicode]));
                return needed.has(sub.sourceUnicode) && vertPresent;
              }),
            },
          }
        : {}),
      ...(f.contextualAlternates
        ? {
            contextualAlternates: f.contextualAlternates
              .map((rule) => {
                if (!rule.enabled) return rule;
                if (rule.trigger === 'after_chars' || rule.trigger === 'before_chars') {
                  const keptContext = (rule.contextChars || []).filter((ch) => {
                    const c = ch.codePointAt(0);
                    return c !== undefined && needed.has(c);
                  });
                  return { ...rule, contextChars: keptContext };
                }
                return rule;
              })
              .filter((rule) => {
                if (!rule.enabled) return true;
                const targetCode = rule.targetChar?.codePointAt(0);
                if (targetCode === undefined || !needed.has(targetCode)) return false;
                if (
                  (rule.trigger === 'after_chars' || rule.trigger === 'before_chars') &&
                  (!rule.contextChars || rule.contextChars.length === 0)
                ) {
                  return false;
                }
                const altPresent =
                  hasInternalGlyph(rule.alternateInternalGlyphId) ||
                  (needed.has(rule.alternateUnicode) && Boolean(project.glyphs?.[rule.alternateUnicode]));
                return altPresent;
              }),
          }
        : {}),
      ...(f.stylisticSets
        ? {
            stylisticSets: f.stylisticSets.filter((ss) => {
              if (!ss.enabled) return true;
              const subPresent =
                hasInternalGlyph(ss.substituteInternalGlyphId) ||
                (needed.has(ss.substituteUnicode) && Boolean(project.glyphs?.[ss.substituteUnicode]));
              return needed.has(ss.sourceUnicode) && subPresent;
            }),
          }
        : {}),
    };
  }

  return {
    ...project,
    glyphs,
    ...(ivsVariants !== undefined ? { ivsVariants } : {}),
    ...(kerning !== undefined ? { kerning } : {}),
    ...(kerningGroups !== undefined ? { kerningGroups } : {}),
    ...(kerningClassPairs !== undefined ? { kerningClassPairs } : {}),
    ...(openTypeFeatures !== undefined ? { openTypeFeatures } : {}),
  };
}
