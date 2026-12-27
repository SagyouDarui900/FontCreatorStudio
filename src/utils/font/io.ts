import * as opentype from 'opentype.js';
import {
  FontMetadata,
  FontProject,
  GlyphData,
  IvsGlyphVariant,
  OpenTypeFeatureLigature,
  OpenTypeFeaturesConfig,
  VerticalWritingGlyphSub,
  formatIvsVariantKey,
} from '../../types';
import { createDefaultOpenTypeFeatures } from './projectDefaults';
import { compileFont, CompileFontOptions, inferWeightClassFromStyleName } from './compilerCore';
import {
  validateFontProject,
  stripInvalidPixelData,
  parseKerningPairKey,
} from './validation';
import { openTypePathToContours } from './paths';
import { SCREEN_BASELINE_Y, resolveBaselineY } from './constants';
import { isIOSDevice } from '../platform';
import { downloadBlob } from '../download';
import { extractSfntFromTtc, isTtcBuffer } from './ttcWriter';
import { JOUYOU_KANJI_2136 } from '../../data/jisKanjiSets';
import { JIS_LEVEL_1_KANJI } from '../../data/jisLevel1';
import { JIS_LEVEL_2_KANJI } from '../../data/jisLevel2';
import { cloneContours } from '../customParts';

export const MAX_IMPORT_FONT_BYTES = 30 * 1024 * 1024; // 30 MB
export const MAX_DECOMPRESSED_WOFF2_BYTES = 100 * 1024 * 1024; // 100 MB

export type ExportOutputFormat = 'otf' | 'ttf' | 'woff2' | 'web_kit_zip';
export type FontSubsetMode = 'all' | 'kana_alnum' | 'joyo' | 'jis1' | 'jis2' | 'custom_text';

interface OpentypeLocalizedEntry {
  ja?: string;
  en?: string;
  [lang: string]: string | undefined;
}

interface OpentypeNameSection {
  preferredFamily?: OpentypeLocalizedEntry;
  preferredSubfamily?: OpentypeLocalizedEntry;
  fontFamily?: OpentypeLocalizedEntry;
  fontSubfamily?: OpentypeLocalizedEntry;
  designer?: OpentypeLocalizedEntry;
  designerURL?: OpentypeLocalizedEntry;
  copyright?: OpentypeLocalizedEntry;
  license?: OpentypeLocalizedEntry;
  licenseURL?: OpentypeLocalizedEntry;
  version?: OpentypeLocalizedEntry;
  manufacturer?: OpentypeLocalizedEntry;
  description?: OpentypeLocalizedEntry;
}

interface OpentypeNameTable extends OpentypeNameSection {
  windows?: OpentypeNameSection;
  unicode?: OpentypeNameSection;
  macintosh?: OpentypeNameSection;
}

/**
 * Sanitize a filename component so path traversal (../, /, \) or illegal characters
 * cannot leak into downloaded file names or ZIP archive entries.
 */
export function sanitizeFontFilenamePart(value: string | undefined, fallback: string): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return fallback;
  const safe = trimmed
    .replace(/\.\.+/g, '_')
    .replace(/[^a-zA-Z0-9_\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff-]/g, '_')
    .replace(/^_+|_+$/g, '');
  return safe || fallback;
}

/**
 * Build the consistent export filename used by downloads, shares, and @font-face CSS snippets.
 */
export function buildExportFontFilename(
  metadata: Partial<FontMetadata> | undefined,
  format: ExportOutputFormat = 'otf',
  pattern?: string
): string {
  const safeFamily = sanitizeFontFilenamePart(metadata?.familyName, 'CustomFont');
  const safeStyle = sanitizeFontFilenamePart(metadata?.styleName, 'Regular');
  const safeVersion = sanitizeFontFilenamePart(metadata?.version, '1.000');
  const trimmedPattern = pattern?.trim();
  let safeStem: string;
  if (!trimmedPattern || trimmedPattern === '{family}-{style}') {
    safeStem = `${safeFamily}-${safeStyle}`;
  } else {
    const replaced = trimmedPattern
      .replace(/\{family\}/g, safeFamily)
      .replace(/\{style\}/g, safeStyle)
      .replace(/\{version\}/g, safeVersion);
    safeStem = sanitizeFontFilenamePart(replaced, `${safeFamily}-${safeStyle}`);
  }
  if (format === 'web_kit_zip') {
    return `${safeStem}-webfont.zip`;
  }
  return `${safeStem}.${format}`;
}

let woff2ModulePromise: Promise<typeof import('woff2-encoder')> | null = null;
let jszipModulePromise: Promise<any> | null = null;

function loadWoff2Encoder(): Promise<typeof import('woff2-encoder')> {
  if (!woff2ModulePromise) {
    woff2ModulePromise = import('woff2-encoder').catch((err) => {
      woff2ModulePromise = null;
      throw err;
    });
  }
  return woff2ModulePromise;
}

function loadJszip(): Promise<any> {
  if (!jszipModulePromise) {
    jszipModulePromise = import('jszip').catch((err) => {
      jszipModulePromise = null;
      throw err;
    });
  }
  return jszipModulePromise;
}

/**
 * Pre-load and initialize the dynamic WOFF2 WASM / JSZip modules before user
 * click so iOS Safari `navigator.share` stays within transient activation.
 */
export function prewarmWebFontExport(format: ExportOutputFormat): void {
  if (format === 'woff2' || format === 'web_kit_zip') {
    void loadWoff2Encoder().catch(() => {});
  }
  if (format === 'web_kit_zip') {
    void loadJszip().catch(() => {});
  }
}

/**
 * Compress an OpenType/TrueType SFNT buffer into WOFF2 using dynamically
 * loaded `woff2-encoder` WASM so initial startup bundles remain lightweight.
 */
export async function compileToWoff2(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  if (!buffer || buffer.byteLength === 0) {
    throw new Error('WOFF2変換元のフォントデータが空です');
  }
  const { compress } = await loadWoff2Encoder();
  const compressed = await compress(new Uint8Array(buffer));
  if (!compressed || compressed.byteLength < 4) {
    throw new Error('WOFF2形式への圧縮に失敗しました');
  }
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  return copy.buffer;
}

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
          hasInternalGlyph(lig.substituteInternalGlyphId) || needed.has(lig.substituteUnicode);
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
                  hasInternalGlyph(sub.vertInternalGlyphId) || needed.has(sub.vertUnicode);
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
                  needed.has(rule.alternateUnicode);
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
                needed.has(ss.substituteUnicode);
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

export function resolveCssWeightAndStyle(metadata: Partial<FontMetadata> | undefined): {
  fontFamily: string;
  escapedFontFamily: string;
  cssFontWeight: string;
  cssFontStyle: string;
} {
  const rawFamily = metadata?.familyName || 'MyFont';
  const fontFamily = rawFamily.replace(/[<>;&{}\r\n'"\\]/g, '').trim() || 'MyFont';
  const escapedFontFamily = fontFamily.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const rawWeight = metadata?.usWeightClass;
  const resolvedWeight =
    typeof rawWeight === 'number' && Number.isFinite(rawWeight)
      ? Math.max(1, Math.min(1000, Math.round(rawWeight)))
      : inferWeightClassFromStyleName(metadata?.styleName);
  const styleLower = (metadata?.styleName || '').toLowerCase();
  const isItalicStyle =
    styleLower.includes('italic') ||
    styleLower.includes('oblique') ||
    (typeof metadata?.italicAngle === 'number' &&
      Number.isFinite(metadata.italicAngle) &&
      Math.abs(metadata.italicAngle) > 0.01);
  const cssFontWeight =
    resolvedWeight === 400 ? 'normal' : resolvedWeight === 700 ? 'bold' : String(resolvedWeight);
  const cssFontStyle = isItalicStyle ? 'italic' : 'normal';
  return { fontFamily, escapedFontFamily, cssFontWeight, cssFontStyle };
}

/**
 * Generate an `@font-face` CSS snippet for the selected format or Web font kit ZIP.
 */
export function buildWebFontFaceCss(
  project: FontProject,
  options?: {
    format?: ExportOutputFormat;
    fallbackFormat?: 'otf' | 'ttf';
    filenamePattern?: string;
    urlPrefix?: string;
  }
): string {
  const format = options?.format ?? 'otf';
  const fallbackFormat = options?.fallbackFormat ?? 'ttf';
  const prefix = options?.urlPrefix ?? (format === 'web_kit_zip' ? './fonts/' : '');
  const { escapedFontFamily, cssFontWeight, cssFontStyle } = resolveCssWeightAndStyle(project.metadata);

  if (format === 'web_kit_zip') {
    const woff2Name = buildExportFontFilename(project.metadata, 'woff2', options?.filenamePattern);
    const fallbackName = buildExportFontFilename(
      project.metadata,
      fallbackFormat,
      options?.filenamePattern
    );
    const fallbackCssFormat = fallbackFormat === 'ttf' ? 'truetype' : 'opentype';
    return `@font-face {
  font-family: '${escapedFontFamily}';
  src: url('${prefix}${encodeURIComponent(woff2Name)}') format('woff2'),
       url('${prefix}${encodeURIComponent(fallbackName)}') format('${fallbackCssFormat}');
  font-weight: ${cssFontWeight};
  font-style: ${cssFontStyle};
  font-display: swap;
}`;
  }

  const singleName = buildExportFontFilename(project.metadata, format, options?.filenamePattern);
  const cssFormat =
    format === 'woff2' ? 'woff2' : format === 'ttf' ? 'truetype' : 'opentype';
  return `@font-face {
  font-family: '${escapedFontFamily}';
  src: url('${prefix}${encodeURIComponent(singleName)}') format('${cssFormat}');
  font-weight: ${cssFontWeight};
  font-style: ${cssFontStyle};
  font-display: swap;
}`;
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generate a self-contained HTML specimen page (`demo.html`) included inside the
 * Web font ZIP kit so users can verify `@font-face` locally.
 */
export function buildWebFontDemoHtml(project: FontProject, cssFilename = 'font.css'): string {
  const { fontFamily, escapedFontFamily, cssFontWeight, cssFontStyle } = resolveCssWeightAndStyle(project.metadata);
  const sampleChars = Object.values(project.glyphs || {})
    .filter((g) => {
      if (!g || !g.char || !Number.isFinite(g.unicode)) return false;
      if (g.unicode < 0x20 || g.unicode === 0x7f) return false;
      const hasContours = (g.contours?.length ?? 0) > 0;
      const hasPixel =
        Array.isArray(g.pixelData?.data) && g.pixelData.data.some((d) => d !== 0);
      return hasContours || hasPixel;
    })
    .map((g) => g.char)
    .slice(0, 64)
    .join('');
  const defaultSample =
    sampleChars.length > 0
      ? sampleChars
      : 'あいうえお いろはにほへと 漢字 ABC abc 0123';

  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlText(fontFamily)} - Web Font Demo</title>
  <link rel="stylesheet" href="./${escapeHtmlText(cssFilename)}" />
  <style>
    :root { color-scheme: light dark; }
    body {
      margin: 0;
      padding: 2rem 1.25rem;
      font-family: system-ui, -apple-system, sans-serif;
      background: #0f172a;
      color: #f8fafc;
      line-height: 1.6;
    }
    .wrap { max-width: 820px; margin: 0 auto; }
    .meta { font-size: 0.875rem; color: #94a3b8; margin-bottom: 1.5rem; }
    .sample-box {
      font-family: '${escapedFontFamily}', sans-serif;
      font-weight: ${cssFontWeight};
      font-style: ${cssFontStyle};
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 12px;
      padding: 1.25rem;
      margin-bottom: 1rem;
      word-break: break-word;
    }
    textarea {
      width: 100%;
      box-sizing: border-box;
      font-family: '${escapedFontFamily}', sans-serif;
      font-weight: ${cssFontWeight};
      font-style: ${cssFontStyle};
      font-size: 28px;
      background: #1e293b;
      color: #f8fafc;
      border: 1px solid #475569;
      border-radius: 12px;
      padding: 1rem;
      min-height: 120px;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>${escapeHtmlText(fontFamily)} (${escapeHtmlText(project.metadata.styleName || 'Regular')})</h1>
    <p class="meta">収録文字数: ${Object.keys(project.glyphs || {}).length} / Generated Web Font Kit</p>
    <div class="sample-box" style="font-size: 40px;">${escapeHtmlText(defaultSample)}</div>
    <div class="sample-box" style="font-size: 24px;">${escapeHtmlText(defaultSample)}</div>
    <div class="sample-box" style="font-size: 16px;">${escapeHtmlText(defaultSample)}</div>
    <label for="try-text" style="display:block;font-size:0.85rem;margin-bottom:0.5rem;">試し打ちテスト:</label>
    <textarea id="try-text">${escapeHtmlText(defaultSample)}</textarea>
  </div>
</body>
</html>
`;
}

export interface WebFontKitZipResult {
  zipBlob: Blob;
  zipBuffer: ArrayBuffer;
  filename: string;
  warnings: string[];
  entries: string[];
  woff2Bytes: number;
  fallbackBytes: number;
}

/**
 * Package WOFF2 + TTF/OTF fallback + `@font-face` CSS (`font.css`) + `demo.html`
 * into a single downloadable ZIP bundle.
 */
export async function buildWebFontKitZip(
  project: FontProject,
  options?: CompileFontOptions & {
    fallbackFormat?: 'otf' | 'ttf';
    filenamePattern?: string;
    subsetMode?: FontSubsetMode;
    customText?: string;
  }
): Promise<WebFontKitZipResult> {
  const effectiveProject = buildFontSubsetProject(
    project,
    options?.subsetMode ?? 'all',
    options?.customText ?? ''
  );
  assertValidFontProject(effectiveProject);

  const onProgress = options?.onProgress;
  const fallbackFormat: 'otf' | 'ttf' = options?.fallbackFormat === 'otf' ? 'otf' : 'ttf';
  const ttfCompiled = compileFont(effectiveProject, {
    ...options,
    format: 'ttf',
    skipBlobUrl: true,
    onProgress: onProgress
      ? ({ percent, stage }) =>
          onProgress({
            percent: Math.round(percent * (fallbackFormat === 'otf' ? 0.45 : 0.65)),
            stage: `TTF生成: ${stage}`,
          })
      : undefined,
  });
  onProgress?.({
    percent: fallbackFormat === 'otf' ? 50 : 70,
    stage: 'WOFF2形式へ圧縮中...',
  });
  const woff2Buffer = await compileToWoff2(ttfCompiled.buffer);

  let fallbackBuffer = ttfCompiled.buffer;
  const warningSet = new Set<string>(ttfCompiled.warnings);
  if (fallbackFormat === 'otf') {
    const otfCompiled = compileFont(effectiveProject, {
      ...options,
      format: 'otf',
      skipBlobUrl: true,
      onProgress: onProgress
        ? ({ percent, stage }) =>
            onProgress({
              percent: 55 + Math.round(percent * 0.3),
              stage: `OTFフォールバック生成: ${stage}`,
            })
        : undefined,
    });
    fallbackBuffer = otfCompiled.buffer;
    for (const w of otfCompiled.warnings) warningSet.add(w);
  }

  onProgress?.({ percent: 88, stage: 'WebフォントZIPを生成中...' });
  const woff2Filename = buildExportFontFilename(
    effectiveProject.metadata,
    'woff2',
    options?.filenamePattern
  );
  const fallbackFilename = buildExportFontFilename(
    effectiveProject.metadata,
    fallbackFormat,
    options?.filenamePattern
  );
  const cssContent = buildWebFontFaceCss(effectiveProject, {
    format: 'web_kit_zip',
    fallbackFormat,
    filenamePattern: options?.filenamePattern,
    urlPrefix: './fonts/',
  });
  const demoHtml = buildWebFontDemoHtml(effectiveProject, 'font.css');

  const JSZipModule = await loadJszip();
  const JSZipCtor = JSZipModule.default || JSZipModule;
  const zip = new JSZipCtor();
  const fontsDir = zip.folder('fonts');
  if (!fontsDir) {
    throw new Error('ZIP内フォントフォルダの生成に失敗しました');
  }
  fontsDir.file(woff2Filename, woff2Buffer);
  fontsDir.file(fallbackFilename, fallbackBuffer);
  zip.file('font.css', cssContent);
  zip.file('demo.html', demoHtml);

  const zipUint8 = await zip.generateAsync({ type: 'uint8array' });
  const zipCopy = new Uint8Array(zipUint8.byteLength);
  zipCopy.set(zipUint8);
  const zipBlob = new Blob([zipCopy.buffer], { type: 'application/zip' });
  const filename = buildExportFontFilename(
    effectiveProject.metadata,
    'web_kit_zip',
    options?.filenamePattern
  );
  onProgress?.({ percent: 100, stage: '完了' });

  return {
    zipBlob,
    zipBuffer: zipCopy.buffer,
    filename,
    warnings: Array.from(warningSet),
    entries: [`fonts/${woff2Filename}`, `fonts/${fallbackFilename}`, 'font.css', 'demo.html'],
    woff2Bytes: woff2Buffer.byteLength,
    fallbackBytes: fallbackBuffer.byteLength,
  };
}

/**
 * Throw when the project fails validation, so callers never receive a
 * font built from invalid outlines. compileFont throws the same error,
 * but the explicit check keeps the failure visible at the export entry point.
 */
function assertValidFontProject(project: FontProject): void {
  // Strip broken pixelData first so one broken glyph does not block the
  // export of the remaining glyphs.
  const validation = validateFontProject(stripInvalidPixelData(project).project);
  if (!validation.valid) {
    throw new Error(`フォントの検証に失敗しました: ${validation.errors.join(' / ')}`);
  }
}

export interface CompiledExportArtifact {
  blob: Blob;
  filename: string;
  mimeType: string;
  titleLabel: string;
  warnings: string[];
}

export interface CompiledExportArtifactBuffer {
  buffer: ArrayBuffer;
  filename: string;
  mimeType: string;
  titleLabel: string;
  warnings: string[];
}

export async function compileExportArtifactBuffer(
  project: FontProject,
  format: ExportOutputFormat,
  options?: CompileFontOptions & {
    filenamePattern?: string;
    subsetMode?: FontSubsetMode;
    customText?: string;
    fallbackFormat?: 'otf' | 'ttf';
  }
): Promise<CompiledExportArtifactBuffer> {
  const onProgress = options?.onProgress;
  onProgress?.({ percent: 2, stage: 'フォントデータを検証中...' });
  const effectiveProject = buildFontSubsetProject(
    project,
    options?.subsetMode ?? 'all',
    options?.customText ?? ''
  );
  assertValidFontProject(effectiveProject);

  if (format === 'web_kit_zip') {
    const kit = await buildWebFontKitZip(effectiveProject, {
      ...options,
      subsetMode: 'all',
    });
    return {
      buffer: kit.zipBuffer,
      filename: kit.filename,
      mimeType: 'application/zip',
      titleLabel: 'Webフォント一式 (ZIP)',
      warnings: kit.warnings,
    };
  }

  if (format === 'woff2') {
    const ttfResult = compileFont(effectiveProject, {
      ...options,
      format: 'ttf',
      skipBlobUrl: true,
      onProgress: onProgress
        ? ({ percent, stage }) =>
            onProgress({ percent: Math.round(percent * 0.8), stage })
        : undefined,
    });
    onProgress?.({ percent: 84, stage: 'WOFF2形式へ圧縮中...' });
    const woff2Buffer = await compileToWoff2(ttfResult.buffer);
    const filename = buildExportFontFilename(
      effectiveProject.metadata,
      'woff2',
      options?.filenamePattern
    );
    onProgress?.({ percent: 100, stage: '完了' });
    return {
      buffer: woff2Buffer,
      filename,
      mimeType: 'font/woff2',
      titleLabel: 'WOFF2',
      warnings: ttfResult.warnings,
    };
  }

  const sfntFormat: 'otf' | 'ttf' = format === 'ttf' ? 'ttf' : 'otf';
  const { buffer, warnings } = compileFont(effectiveProject, {
    ...options,
    format: sfntFormat,
    skipBlobUrl: true,
  });
  const filename = buildExportFontFilename(
    effectiveProject.metadata,
    sfntFormat,
    options?.filenamePattern
  );
  const mimeType = sfntFormat === 'ttf' ? 'font/ttf' : 'font/otf';
  return {
    buffer,
    filename,
    mimeType,
    titleLabel: sfntFormat.toUpperCase(),
    warnings,
  };
}

async function compileExportArtifact(
  project: FontProject,
  format: ExportOutputFormat,
  options?: CompileFontOptions & {
    filenamePattern?: string;
    subsetMode?: FontSubsetMode;
    customText?: string;
    fallbackFormat?: 'otf' | 'ttf';
  }
): Promise<CompiledExportArtifact> {
  const raw = await compileExportArtifactBuffer(project, format, options);
  return {
    blob: new Blob([raw.buffer], { type: raw.mimeType }),
    filename: raw.filename,
    mimeType: raw.mimeType,
    titleLabel: raw.titleLabel,
    warnings: raw.warnings,
  };
}

/**
 * Deliver an already-compiled font Blob via iOS Share Sheet (when requested on
 * Apple touch devices) or direct browser download fallback.
 */
export async function deliverCompiledFontBlob(
  blob: Blob,
  filename: string,
  mimeType: string,
  titleLabel: string,
  familyName: string | undefined,
  action: 'share' | 'download' = 'download'
): Promise<{ method: 'share' | 'download' | 'cancelled'; filename: string }> {
  const isAppleDevice = isIOSDevice();

  if (action === 'share' && isAppleDevice && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: mimeType });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${familyName || 'フォント'} (${titleLabel})`,
          text: `フォントファイル: ${filename}`,
        });
        return { method: 'share', filename };
      }
    } catch (shareErr: unknown) {
      if (shareErr instanceof Error && shareErr.name === 'AbortError') {
        return { method: 'cancelled', filename };
      }
      console.warn('Web Share failed, falling back to download:', shareErr);
    }
  }

  downloadBlob(blob, filename);
  return { method: 'download', filename };
}

/**
 * Share or download the generated font artifact (.otf, .ttf, .woff2, or Web kit .zip).
 * Supports iPadOS/iOS native Share Sheet (ファイルに保存 / AirDrop) and direct download fallback.
 */
export async function shareOrDownloadFont(
  project: FontProject,
  format: ExportOutputFormat = 'otf',
  options?: CompileFontOptions & {
    filenamePattern?: string;
    subsetMode?: FontSubsetMode;
    customText?: string;
    fallbackFormat?: 'otf' | 'ttf';
  }
): Promise<{ method: 'share' | 'download' | 'cancelled'; filename: string; warnings: string[] }> {
  const artifact = await compileExportArtifact(project, format, options);
  const delivery = await deliverCompiledFontBlob(
    artifact.blob,
    artifact.filename,
    artifact.mimeType,
    artifact.titleLabel,
    project.metadata.familyName,
    'share'
  );
  return { ...delivery, warnings: artifact.warnings };
}

/**
 * Async download entry point supporting .otf, .ttf, .woff2, Web kit .zip, and subsetting.
 */
export async function downloadFontArtifact(
  project: FontProject,
  format: ExportOutputFormat = 'otf',
  options?: CompileFontOptions & {
    filenamePattern?: string;
    subsetMode?: FontSubsetMode;
    customText?: string;
    fallbackFormat?: 'otf' | 'ttf';
  }
): Promise<{ filename: string; warnings: string[] }> {
  const artifact = await compileExportArtifact(project, format, options);
  downloadBlob(artifact.blob, artifact.filename);
  return { filename: artifact.filename, warnings: artifact.warnings };
}

/**
 * Download the generated font file (.otf CFF or .ttf TrueType).
 * Returns the non-fatal compile warnings (e.g. kern pairs dropped
 * from the kern table, empty IVS variants excluded) so the caller can
 * show them instead of silently discarding them.
 */
export function downloadFont(
  project: FontProject,
  format: 'otf' | 'ttf' = 'otf',
  options?: CompileFontOptions & { filenamePattern?: string }
): { warnings: string[] } {
  try {
    assertValidFontProject(project);
    const { buffer, warnings } = compileFont(project, { ...options, format, skipBlobUrl: true });
    const mimeType = format === 'ttf' ? 'font/ttf' : 'font/otf';
    const blob = new Blob([buffer], { type: mimeType });
    const filename = buildExportFontFilename(project.metadata, format, options?.filenamePattern);
    downloadBlob(blob, filename);
    return { warnings };
  } catch (err) {
    console.error('Failed to export font:', err);
    throw err;
  }
}

/**
 * What loadFontFromFile carried over or could not carry over into the project,
 * so the caller can import OpenType data and report anything dropped.
 */
export interface FontImportReport {
  /** Unreferenced glyphs without any Unicode value (.notdef, unreferenced alternates). */
  noUnicodeGlyphs: number;
  noUnicodeGlyphNames: string[];
  /** Glyphs whose Unicode was already taken by an earlier glyph (first one wins). */
  duplicateUnicodes: number;
  duplicateUnicodeLabels: string[];
  /** Kerning pairs from kern/GPOS that could not be mapped or exceeded the import limit. */
  kerningPairsSkipped: number;
  /** Number of kerning pairs successfully imported into project.kerning. */
  kerningPairsImported: number;
  /** A kern or GPOS table exists in the font. */
  kerningTablesPresent: boolean;
  /** Number of GSUB vertical substitution rules imported. */
  verticalSubstitutionsImported: number;
  /** Number of GSUB ligature rules imported. */
  ligaturesImported: number;
  /** Number of unencoded glyphs referenced by GSUB that were preserved as internalGlyphs. */
  internalGlyphsImported: number;
}

const MAX_IMPORTED_KERNING_PAIRS = 25_000;

interface CoverageTableLike {
  format?: number;
  glyphs?: number[];
  ranges?: Array<{ start: number; end: number; index?: number }>;
}

interface ClassDefTableLike {
  format?: number;
  startGlyph?: number;
  classes?: number[];
  ranges?: Array<{ start: number; end: number; classId: number }>;
}

const MAX_COVERAGE_GLYPHS = 65_536;

function expandCoverageTable(cov: CoverageTableLike | undefined | null): number[] {
  if (!cov || typeof cov !== 'object') return [];
  if (cov.format === 1 && Array.isArray(cov.glyphs)) {
    return cov.glyphs
      .slice(0, MAX_COVERAGE_GLYPHS)
      .filter((g) => typeof g === 'number' && Number.isInteger(g) && g >= 0 && g <= 0xffff);
  }
  if (cov.format === 2 && Array.isArray(cov.ranges)) {
    const out: number[] = [];
    for (const r of cov.ranges) {
      if (!r || typeof r.start !== 'number' || typeof r.end !== 'number') continue;
      if (!Number.isFinite(r.start) || !Number.isFinite(r.end)) continue;
      const start = Math.max(0, Math.floor(r.start));
      const end = Math.min(0xffff, Math.floor(r.end));
      if (end < start) continue;
      const baseIndex =
        typeof r.index === 'number' && Number.isInteger(r.index) && r.index >= 0
          ? r.index
          : out.length;
      if (baseIndex >= MAX_COVERAGE_GLYPHS) continue;
      const cappedEnd = Math.min(end, start + (MAX_COVERAGE_GLYPHS - baseIndex) - 1);
      for (let g = start; g <= cappedEnd; g++) {
        out[baseIndex + (g - start)] = g;
      }
    }
    return out;
  }
  return [];
}

function lookupClassDef(classDef: ClassDefTableLike | undefined | null, glyphId: number): number {
  if (!classDef || typeof classDef !== 'object') return 0;
  if (classDef.format === 1 && typeof classDef.startGlyph === 'number' && Array.isArray(classDef.classes)) {
    const idx = glyphId - classDef.startGlyph;
    if (idx >= 0 && idx < classDef.classes.length) {
      return classDef.classes[idx] ?? 0;
    }
    return 0;
  }
  if (classDef.format === 2 && Array.isArray(classDef.ranges)) {
    for (const r of classDef.ranges) {
      if (r && glyphId >= r.start && glyphId <= r.end) {
        return r.classId ?? 0;
      }
    }
  }
  return 0;
}

function formatImportedKerningKey(leftUnicode: number, rightUnicode: number): string {
  if (leftUnicode !== 44 && rightUnicode !== 44) {
    try {
      const leftChar = String.fromCodePoint(leftUnicode);
      const rightChar = String.fromCodePoint(rightUnicode);
      if (leftChar && rightChar) {
        return `${leftChar},${rightChar}`;
      }
    } catch {
      // Fallback to U+XXXX format
    }
  }
  const lHex = leftUnicode.toString(16).toUpperCase().padStart(4, '0');
  const rHex = rightUnicode.toString(16).toUpperCase().padStart(4, '0');
  return `U+${lHex},U+${rHex}`;
}

function unwrapExtensionSubtables(
  lookup: { lookupType?: number; subtables?: Array<Record<string, unknown>> } | undefined,
  expectedExtensionType: number,
  expectedDirectType: number
): Array<Record<string, unknown>> {
  if (!lookup || !Array.isArray(lookup.subtables)) return [];
  if (lookup.lookupType === expectedDirectType) {
    return lookup.subtables;
  }
  if (lookup.lookupType === expectedExtensionType) {
    const unwrapped: Array<Record<string, unknown>> = [];
    for (const st of lookup.subtables) {
      if (!st || typeof st !== 'object') continue;
      const extType = st.extensionLookupType as number | undefined;
      if (extType === expectedDirectType && st.extension && typeof st.extension === 'object') {
        unwrapped.push(st.extension as Record<string, unknown>);
      }
    }
    return unwrapped;
  }
  return [];
}

function collectFeatureLookupsByTag(
  table: {
    features?: Array<{ tag?: string; feature?: { lookupListIndexes?: number[] }; lookupListIndexes?: number[] }>;
    lookups?: Array<{ lookupType?: number; subtables?: Array<Record<string, unknown>> }>;
  } | undefined,
  tags: string[]
): Array<{ tag: string; lookup: { lookupType?: number; subtables?: Array<Record<string, unknown>> } }> {
  if (!table || !Array.isArray(table.features) || !Array.isArray(table.lookups)) return [];
  const tagSet = new Set(tags);
  const results: Array<{ tag: string; lookup: { lookupType?: number; subtables?: Array<Record<string, unknown>> } }> = [];
  const seen = new Set<string>();
  for (const feat of table.features) {
    if (!feat || typeof feat.tag !== 'string' || !tagSet.has(feat.tag)) continue;
    const indexes = feat.feature?.lookupListIndexes ?? feat.lookupListIndexes ?? [];
    for (const idx of indexes) {
      const key = `${feat.tag}:${idx}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const lookup = table.lookups[idx];
      if (lookup) results.push({ tag: feat.tag, lookup });
    }
  }
  return results;
}

/**
 * Parse an uploaded font file (TTF/OTF/WOFF/WOFF2/TTC) into project glyphs,
 * kerning pairs, IVS variants, and OpenType GSUB rules + internal glyphs.
 */
export async function loadFontFromFile(
  file: File,
  options?: { ttcFaceIndex?: number }
): Promise<{
  metadata: Partial<FontMetadata>;
  glyphs: Record<number, GlyphData>;
  ivsVariants?: Record<string, IvsGlyphVariant>;
  internalGlyphs?: Record<string, GlyphData>;
  kerning?: Record<string, number>;
  openTypeFeatures?: OpenTypeFeaturesConfig;
  report: FontImportReport;
}> {
  if (typeof file.size === 'number' && file.size > MAX_IMPORT_FONT_BYTES) {
    throw new Error(
      `ファイルサイズが大きすぎます（${Math.round(file.size / (1024 * 1024))}MB / 上限 ${Math.round(MAX_IMPORT_FONT_BYTES / (1024 * 1024))}MB）。`
    );
  }
  const rawArrayBuffer = await file.arrayBuffer();
  if (rawArrayBuffer.byteLength > MAX_IMPORT_FONT_BYTES) {
    throw new Error(
      `ファイルサイズが大きすぎます（上限 ${Math.round(MAX_IMPORT_FONT_BYTES / (1024 * 1024))}MB）。`
    );
  }

  let parseBuffer = rawArrayBuffer;
  const headerBytes = new Uint8Array(rawArrayBuffer.slice(0, 4));
  const isWoff2Magic =
    headerBytes.length >= 4 &&
    headerBytes[0] === 0x77 && // 'w'
    headerBytes[1] === 0x4f && // 'O'
    headerBytes[2] === 0x46 && // 'F'
    headerBytes[3] === 0x32;   // '2'

  if (isWoff2Magic || /\.woff2$/i.test(file.name)) {
    const limitErrPrefix = 'WOFF2展開後のサイズが上限';
    if (isWoff2Magic && rawArrayBuffer.byteLength >= 20) {
      const declaredSfntSize = new DataView(rawArrayBuffer).getUint32(16, false);
      if (declaredSfntSize > MAX_DECOMPRESSED_WOFF2_BYTES) {
        throw new Error(
          `${limitErrPrefix}（${Math.round(MAX_DECOMPRESSED_WOFF2_BYTES / (1024 * 1024))}MB）を超えています。`
        );
      }
    }
    try {
      const { default: decompressWoff2 } = await import('woff2-encoder/decompress');
      const decompressed = await decompressWoff2(new Uint8Array(rawArrayBuffer));
      if (!decompressed || decompressed.byteLength === 0) {
        throw new Error('empty output');
      }
      if (decompressed.byteLength > MAX_DECOMPRESSED_WOFF2_BYTES) {
        throw new Error(
          `${limitErrPrefix}（${Math.round(MAX_DECOMPRESSED_WOFF2_BYTES / (1024 * 1024))}MB）を超えています。`
        );
      }
      const copied = new Uint8Array(decompressed.byteLength);
      copied.set(decompressed);
      parseBuffer = copied.buffer;
    } catch (err) {
      if (err instanceof Error && err.message.startsWith(limitErrPrefix)) {
        throw err;
      }
      throw new Error(
        'WOFF2ファイルの展開に失敗しました。破損しているか非対応の形式です。'
      );
    }
  }

  if (isTtcBuffer(parseBuffer) || /\.ttc$/i.test(file.name)) {
    if (!isTtcBuffer(parseBuffer)) {
      throw new Error('有効な TTC コレクションファイルではありません。');
    }
    parseBuffer = extractSfntFromTtc(parseBuffer, options?.ttcFaceIndex ?? 0);
  }

  const font = opentype.parse(parseBuffer);

  const upm = font.unitsPerEm || 1000;
  const scale = 1000 / upm;
  const tablesObj = (font.tables || {}) as Record<string, unknown>;
  const os2 = tablesObj.os2 as Record<string, unknown> | undefined;
  const post = tablesObj.post as Record<string, unknown> | undefined;
  const rawAscender =
    typeof font.ascender === 'number' && Number.isFinite(font.ascender) && font.ascender > 0
      ? font.ascender
      : typeof os2?.sTypoAscender === 'number' && Number.isFinite(os2.sTypoAscender) && os2.sTypoAscender > 0
        ? os2.sTypoAscender
        : (SCREEN_BASELINE_Y / 1000) * upm;
  const rawDescender =
    typeof font.descender === 'number' && Number.isFinite(font.descender) && font.descender < 0
      ? font.descender
      : typeof os2?.sTypoDescender === 'number' && Number.isFinite(os2.sTypoDescender) && os2.sTypoDescender < 0
        ? os2.sTypoDescender
        : ((SCREEN_BASELINE_Y - 1000) / 1000) * upm;

  const scaledAscender = Math.round(rawAscender * scale);
  const importBaselineY = resolveBaselineY(scaledAscender, 1000);
  const scaledDescender = Math.round(rawDescender * scale);
  const resolvedDescender = scaledDescender < 0 ? scaledDescender : importBaselineY - 1000;
  const scaledCapHeight =
    typeof os2?.sCapHeight === 'number' && Number.isFinite(os2.sCapHeight) && os2.sCapHeight > 0
      ? Math.round(os2.sCapHeight * scale)
      : undefined;
  const scaledXHeight =
    typeof os2?.sxHeight === 'number' && Number.isFinite(os2.sxHeight) && os2.sxHeight > 0
      ? Math.round(os2.sxHeight * scale)
      : undefined;
  const parsedWeightClass =
    typeof os2?.usWeightClass === 'number' && Number.isFinite(os2.usWeightClass) && os2.usWeightClass > 0
      ? Math.max(1, Math.min(1000, Math.round(os2.usWeightClass)))
      : undefined;
  const parsedWidthClass =
    typeof os2?.usWidthClass === 'number' && Number.isFinite(os2.usWidthClass) && os2.usWidthClass > 0
      ? Math.max(1, Math.min(9, Math.round(os2.usWidthClass)))
      : undefined;
  const parsedVendorId =
    typeof os2?.achVendID === 'string' && os2.achVendID.trim().length > 0
      ? os2.achVendID.trim().slice(0, 4)
      : undefined;
  const parsedItalicAngle =
    typeof post?.italicAngle === 'number' && Number.isFinite(post.italicAngle)
      ? post.italicAngle
      : undefined;
  const parsedIsFixedPitch =
    post?.isFixedPitch !== undefined ? Boolean(post.isFixedPitch) : undefined;
  const hhea = tablesObj.hhea as Record<string, unknown> | undefined;
  const scaledLineGap =
    typeof hhea?.lineGap === 'number' && Number.isFinite(hhea.lineGap)
      ? Math.round(hhea.lineGap * scale)
      : typeof os2?.sTypoLineGap === 'number' && Number.isFinite(os2.sTypoLineGap)
        ? Math.round(os2.sTypoLineGap * scale)
        : undefined;
  const scaledTypoAscender =
    typeof os2?.sTypoAscender === 'number' && Number.isFinite(os2.sTypoAscender)
      ? Math.round(os2.sTypoAscender * scale)
      : undefined;
  const scaledTypoDescender =
    typeof os2?.sTypoDescender === 'number' && Number.isFinite(os2.sTypoDescender)
      ? Math.round(os2.sTypoDescender * scale)
      : undefined;
  const scaledTypoLineGap =
    typeof os2?.sTypoLineGap === 'number' && Number.isFinite(os2.sTypoLineGap)
      ? Math.round(os2.sTypoLineGap * scale)
      : undefined;
  const scaledWinAscent =
    typeof os2?.usWinAscent === 'number' && Number.isFinite(os2.usWinAscent) && os2.usWinAscent >= 0
      ? Math.round(os2.usWinAscent * scale)
      : undefined;
  const scaledWinDescent =
    typeof os2?.usWinDescent === 'number' && Number.isFinite(os2.usWinDescent) && os2.usWinDescent >= 0
      ? Math.round(os2.usWinDescent * scale)
      : undefined;
  const names = (font.names || {}) as unknown as OpentypeNameTable;
  const parsedManufacturer =
    names.manufacturer?.en ||
    names.manufacturer?.ja ||
    undefined;
  const parsedDescription =
    names.description?.en ||
    names.description?.ja ||
    undefined;

  const metadata: Partial<FontMetadata> = {
    familyName:
      names.windows?.preferredFamily?.ja ||
      names.windows?.preferredFamily?.en ||
      names.windows?.fontFamily?.ja ||
      names.windows?.fontFamily?.en ||
      names.unicode?.preferredFamily?.en ||
      names.unicode?.fontFamily?.en ||
      names.macintosh?.preferredFamily?.en ||
      names.macintosh?.fontFamily?.en ||
      names.preferredFamily?.en ||
      names.fontFamily?.en ||
      names.fontFamily?.ja ||
      file.name.replace(/\.[^/.]+$/, ''),
    styleName:
      names.windows?.preferredSubfamily?.en ||
      names.windows?.fontSubfamily?.en ||
      names.unicode?.preferredSubfamily?.en ||
      names.unicode?.fontSubfamily?.en ||
      names.macintosh?.preferredSubfamily?.en ||
      names.macintosh?.fontSubfamily?.en ||
      names.preferredSubfamily?.en ||
      names.fontSubfamily?.en ||
      'Regular',
    designer:
      names.windows?.designer?.en ||
      names.unicode?.designer?.en ||
      names.designer?.en ||
      names.designer?.ja ||
      '',
    designerUrl:
      names.windows?.designerURL?.en ||
      names.unicode?.designerURL?.en ||
      names.designerURL?.en ||
      names.designerURL?.ja ||
      '',
    copyright:
      names.windows?.copyright?.en ||
      names.unicode?.copyright?.en ||
      names.copyright?.en ||
      names.copyright?.ja ||
      '',
    license:
      names.windows?.license?.en ||
      names.unicode?.license?.en ||
      names.license?.en ||
      names.license?.ja ||
      '',
    licenseUrl:
      names.windows?.licenseURL?.en ||
      names.unicode?.licenseURL?.en ||
      names.licenseURL?.en ||
      names.licenseURL?.ja ||
      '',
    version:
      names.windows?.version?.en ||
      names.unicode?.version?.en ||
      names.version?.en ||
      '1.000',
    unitsPerEm: 1000,
    ascender: importBaselineY,
    descender: resolvedDescender,
    ...(scaledCapHeight !== undefined ? { capHeight: scaledCapHeight } : {}),
    ...(scaledXHeight !== undefined ? { xHeight: scaledXHeight } : {}),
    ...(scaledLineGap !== undefined ? { lineGap: scaledLineGap } : {}),
    ...(scaledTypoAscender !== undefined ? { typoAscender: scaledTypoAscender } : {}),
    ...(scaledTypoDescender !== undefined ? { typoDescender: scaledTypoDescender } : {}),
    ...(scaledTypoLineGap !== undefined ? { typoLineGap: scaledTypoLineGap } : {}),
    ...(scaledWinAscent !== undefined ? { winAscent: scaledWinAscent } : {}),
    ...(scaledWinDescent !== undefined ? { winDescent: scaledWinDescent } : {}),
    ...(parsedManufacturer !== undefined ? { manufacturer: parsedManufacturer } : {}),
    ...(parsedDescription !== undefined ? { description: parsedDescription } : {}),
    ...(parsedWeightClass !== undefined ? { usWeightClass: parsedWeightClass } : {}),
    ...(parsedWidthClass !== undefined ? { usWidthClass: parsedWidthClass } : {}),
    ...(parsedVendorId !== undefined ? { vendorId: parsedVendorId } : {}),
    ...(parsedItalicAngle !== undefined ? { italicAngle: parsedItalicAngle } : {}),
    ...(parsedIsFixedPitch !== undefined ? { isFixedPitch: parsedIsFixedPitch } : {}),
  };

  // Pre-scan glyph index <-> primary Unicode mapping so kerning and GSUB lookups
  // can resolve glyph indices accurately.
  const primaryUnicodeByGlyphIndex = new Map<number, number>();
  const firstGlyphIndexByUnicode = new Map<number, number>();
  for (let i = 0; i < font.glyphs.length; i++) {
    const g = font.glyphs.get(i);
    if (!g) continue;
    const gUnicodes: number[] = [];
    if (typeof g.unicode === 'number' && g.unicode > 0 && g.unicode <= 0x10ffff) {
      gUnicodes.push(g.unicode);
    }
    if (Array.isArray(g.unicodes)) {
      for (const u of g.unicodes) {
        if (typeof u === 'number' && u > 0 && u <= 0x10ffff && !gUnicodes.includes(u)) {
          gUnicodes.push(u);
        }
      }
    }
    if (gUnicodes.length > 0) {
      primaryUnicodeByGlyphIndex.set(i, gUnicodes[0]);
      for (const u of gUnicodes) {
        if (!firstGlyphIndexByUnicode.has(u)) {
          firstGlyphIndexByUnicode.set(u, i);
        }
      }
    }
  }

  // Extract GSUB vertical substitutions ('vert', 'vrt2') and ligatures ('liga', 'dlig', 'rlig')
  const gsubTable = (tablesObj.gsub ?? tablesObj.GSUB) as
    | {
        features?: Array<{ tag?: string; feature?: { lookupListIndexes?: number[] }; lookupListIndexes?: number[] }>;
        lookups?: Array<{ lookupType?: number; subtables?: Array<Record<string, unknown>> }>;
      }
    | undefined;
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

  if (gsubTable) {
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
  }

  // Extract pair kerning from kern table + opentype font.kerningPairs + GPOS PairPos (Type 2)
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
  const gposTable = (tablesObj.gpos ?? tablesObj.GPOS) as
    | {
        features?: Array<{ tag?: string; feature?: { lookupListIndexes?: number[] }; lookupListIndexes?: number[] }>;
        lookups?: Array<{ lookupType?: number; subtables?: Array<Record<string, unknown>> }>;
      }
    | undefined;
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
                  kerningLimitReached = true;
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
                  kerningLimitReached = true;
                  break gposScan;
                }
              }
            }
          }
        }
      }
    }
  }

  const glyphs: Record<number, GlyphData> = {};
  const internalGlyphs: Record<string, GlyphData> = {};
  const report: FontImportReport = {
    noUnicodeGlyphs: 0,
    noUnicodeGlyphNames: [],
    duplicateUnicodes: 0,
    duplicateUnicodeLabels: [],
    kerningPairsSkipped,
    kerningPairsImported,
    kerningTablesPresent: Boolean(tablesObj.kern || tablesObj.gpos || tablesObj.GPOS),
    verticalSubstitutionsImported: importedVertSubs.length,
    ligaturesImported: importedLigatures.length,
    internalGlyphsImported: 0,
  };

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

  const ivsVariants: Record<string, IvsGlyphVariant> = {};

  for (let i = 0; i < font.glyphs.length; i++) {
    const g = font.glyphs.get(i);
    if (!g) continue;

    const unicodes: number[] = [];
    if (typeof g.unicode === 'number' && g.unicode > 0) {
      unicodes.push(g.unicode);
    }
    if (Array.isArray(g.unicodes)) {
      for (const u of g.unicodes) {
        if (typeof u === 'number' && u > 0 && !unicodes.includes(u)) {
          unicodes.push(u);
        }
      }
    }
    const ivsTargets = ivsPairsByGlyphIndex.get(i) || [];
    const referencedInternalId = referencedInternalIdByGlyphIndex.get(i);
    if (unicodes.length === 0 && ivsTargets.length === 0 && !referencedInternalId) {
      // Unreferenced .notdef or unreferenced alternate glyphs have no Unicode
      // and no active GSUB reference: count and report instead of silent drop.
      report.noUnicodeGlyphs++;
      if (report.noUnicodeGlyphNames.length < 5 && g.name) {
        report.noUnicodeGlyphNames.push(g.name);
      }
      continue;
    }

    // Retrieve normalized 1000 UPM path from opentype.js at the font's resolved baseline
    const path = g.getPath(0, importBaselineY, 1000);
    const contours = openTypePathToContours(path, importBaselineY, true);
    const normalizedAdvance = Math.round((g.advanceWidth ?? upm) * scale);
    const normalizedLsb =
      typeof g.leftSideBearing === 'number' && Number.isFinite(g.leftSideBearing)
        ? Math.round(g.leftSideBearing * scale)
        : 50;

    for (const u of unicodes) {
      if (u <= 0 || u > 0x10ffff) continue;
      if (glyphs[u] !== undefined) {
        // Two glyphs sharing one Unicode: keep the first one instead of
        // silently letting the later glyph overwrite the earlier one.
        report.duplicateUnicodes++;
        if (report.duplicateUnicodeLabels.length < 5) {
          report.duplicateUnicodeLabels.push(`U+${u.toString(16).toUpperCase()}`);
        }
        continue;
      }
      let charStr = '';
      try {
        charStr = String.fromCodePoint(u);
      } catch {
        charStr = '';
      }

      glyphs[u] = {
        unicode: u,
        char: charStr,
        name: g.name || (charStr ? `uni${u.toString(16).toUpperCase().padStart(4, '0')}` : `glyph${u}`),
        advanceWidth: Number.isFinite(normalizedAdvance) && normalizedAdvance >= 0 ? normalizedAdvance : 1000,
        lsb: normalizedLsb,
        contours: cloneContours(contours),
        modified: true,
      };
    }

    if (referencedInternalId) {
      internalGlyphs[referencedInternalId] = {
        unicode: 0,
        char: '',
        name: g.name || referencedInternalId,
        advanceWidth: Number.isFinite(normalizedAdvance) && normalizedAdvance >= 0 ? normalizedAdvance : 1000,
        lsb: normalizedLsb,
        contours: cloneContours(contours),
        modified: true,
      };
      report.internalGlyphsImported++;
    }

    for (const { baseUnicode, selectorCode } of ivsTargets) {
      const ivsKey = formatIvsVariantKey(baseUnicode, selectorCode);
      if (ivsVariants[ivsKey]) continue;
      let baseChar = '';
      try {
        baseChar = String.fromCodePoint(baseUnicode);
      } catch {
        baseChar = '';
      }
      const baseHex = baseUnicode.toString(16).toUpperCase().padStart(4, '0');
      const selHex = selectorCode.toString(16).toUpperCase().padStart(4, '0');
      ivsVariants[ivsKey] = {
        id: ivsKey,
        baseUnicode,
        selectorCode,
        glyph: {
          unicode: baseUnicode,
          char: baseChar,
          name: g.name || `uni${baseHex}.u${selHex}`,
          advanceWidth: Number.isFinite(normalizedAdvance) && normalizedAdvance >= 0 ? normalizedAdvance : 1000,
          lsb: normalizedLsb,
          contours: cloneContours(contours),
          modified: true,
        },
        updatedAt: Date.now(),
      };
    }
  }

  let openTypeFeatures: OpenTypeFeaturesConfig | undefined;
  if (importedVertSubs.length > 0 || importedLigatures.length > 0) {
    const defaults = createDefaultOpenTypeFeatures();
    openTypeFeatures = {
      ...defaults,
      enabled: true,
      verticalWriting: {
        ...defaults.verticalWriting,
        enabled: importedVertSubs.length > 0 ? true : defaults.verticalWriting.enabled,
        substitutions:
          importedVertSubs.length > 0 ? importedVertSubs : defaults.verticalWriting.substitutions,
      },
      ligatures:
        importedLigatures.length > 0 ? importedLigatures : defaults.ligatures,
    };
  }

  return {
    metadata,
    glyphs,
    ...(Object.keys(ivsVariants).length > 0 ? { ivsVariants } : {}),
    ...(Object.keys(internalGlyphs).length > 0 ? { internalGlyphs } : {}),
    ...(kerningPairsImported > 0 ? { kerning: importedKerning } : {}),
    ...(openTypeFeatures ? { openTypeFeatures } : {}),
    report,
  };
}
