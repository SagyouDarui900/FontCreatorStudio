import * as opentype from 'opentype.js';
import {
  FontMetadata,
  FontProject,
  GlyphData,
  IvsGlyphVariant,
  formatIvsVariantKey,
} from '../../types';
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

export const MAX_IMPORT_FONT_BYTES = 30 * 1024 * 1024; // 30 MB

export type ExportOutputFormat = 'otf' | 'ttf' | 'woff2' | 'web_kit_zip';
export type FontSubsetMode = 'all' | 'kana_alnum' | 'custom_text';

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
      if (needed.has(sub.sourceUnicode) || needed.has(sub.vertUnicode)) {
        needed.add(sub.sourceUnicode);
        needed.add(sub.vertUnicode);
      }
    }
    for (const lig of features.ligatures || []) {
      if (!lig.enabled || lig.inputChars.length < 2) continue;
      const inputsPresent = lig.inputChars.every((ch) => {
        const c = ch.codePointAt(0);
        return c !== undefined && needed.has(c);
      });
      if (inputsPresent) needed.add(lig.substituteUnicode);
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

  let openTypeFeatures = project.openTypeFeatures;
  if (project.openTypeFeatures) {
    const f = project.openTypeFeatures;
    openTypeFeatures = {
      ...f,
      customKerningPairs: (f.customKerningPairs || []).filter(
        (pair) =>
          !pair.enabled || (needed.has(pair.firstUnicode) && needed.has(pair.secondUnicode))
      ),
      ligatures: (f.ligatures || []).filter(
        (lig) =>
          !lig.enabled ||
          (needed.has(lig.substituteUnicode) &&
            lig.inputChars.every((ch) => {
              const c = ch.codePointAt(0);
              return c !== undefined && needed.has(c);
            }))
      ),
      ...(f.verticalWriting
        ? {
            verticalWriting: {
              ...f.verticalWriting,
              substitutions: (f.verticalWriting.substitutions || []).filter(
                (sub) => !sub.enabled || (needed.has(sub.sourceUnicode) && needed.has(sub.vertUnicode))
              ),
            },
          }
        : {}),
    };
  }

  return {
    ...project,
    glyphs,
    ...(ivsVariants !== undefined ? { ivsVariants } : {}),
    ...(kerning !== undefined ? { kerning } : {}),
    ...(openTypeFeatures !== undefined ? { openTypeFeatures } : {}),
  };
}

function resolveCssWeightAndStyle(metadata: Partial<FontMetadata>): {
  fontFamily: string;
  escapedFontFamily: string;
  cssFontWeight: string;
  cssFontStyle: string;
} {
  const fontFamily = metadata.familyName || 'MyFont';
  const escapedFontFamily = fontFamily.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const rawWeight = metadata.usWeightClass;
  const resolvedWeight =
    typeof rawWeight === 'number' && Number.isFinite(rawWeight)
      ? Math.max(1, Math.min(1000, Math.round(rawWeight)))
      : inferWeightClassFromStyleName(metadata.styleName);
  const styleLower = (metadata.styleName || '').toLowerCase();
  const isItalicStyle =
    styleLower.includes('italic') ||
    styleLower.includes('oblique') ||
    (typeof metadata.italicAngle === 'number' &&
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
  src: url('${prefix}${woff2Name}') format('woff2'),
       url('${prefix}${fallbackName}') format('${fallbackCssFormat}');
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
  src: url('${prefix}${singleName}') format('${cssFormat}');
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
  const { fontFamily, escapedFontFamily } = resolveCssWeightAndStyle(project.metadata);
  const sampleChars = Object.values(project.glyphs || {})
    .map((g) => g?.char || '')
    .filter(Boolean)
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

  const fallbackFormat: 'otf' | 'ttf' = options?.fallbackFormat === 'otf' ? 'otf' : 'ttf';
  const ttfCompiled = compileFont(effectiveProject, {
    ...options,
    format: 'ttf',
    skipBlobUrl: true,
  });
  const woff2Buffer = await compileToWoff2(ttfCompiled.buffer);

  let fallbackBuffer = ttfCompiled.buffer;
  const warningSet = new Set<string>(ttfCompiled.warnings);
  if (fallbackFormat === 'otf') {
    const otfCompiled = compileFont(effectiveProject, {
      ...options,
      format: 'otf',
      skipBlobUrl: true,
    });
    fallbackBuffer = otfCompiled.buffer;
    for (const w of otfCompiled.warnings) warningSet.add(w);
  }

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
      blob: kit.zipBlob,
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
    });
    const woff2Buffer = await compileToWoff2(ttfResult.buffer);
    const filename = buildExportFontFilename(
      effectiveProject.metadata,
      'woff2',
      options?.filenamePattern
    );
    return {
      blob: new Blob([woff2Buffer], { type: 'font/woff2' }),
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
    blob: new Blob([buffer], { type: mimeType }),
    filename,
    mimeType,
    titleLabel: sfntFormat.toUpperCase(),
    warnings,
  };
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

  // Check for iPad / iPhone / Safari touch device (isIOSDevice covers
  // iPadOS 13+ Safari with a Macintosh user agent; see src/utils/platform.ts)
  const isAppleDevice = isIOSDevice();

  if (isAppleDevice && typeof navigator.share === 'function') {
    try {
      const file = new File([artifact.blob], artifact.filename, { type: artifact.mimeType });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${project.metadata.familyName || 'フォント'} (${artifact.titleLabel})`,
          text: `フォントファイル: ${artifact.filename}`,
        });
        return { method: 'share', filename: artifact.filename, warnings: artifact.warnings };
      }
    } catch (shareErr: unknown) {
      if (shareErr instanceof Error && shareErr.name === 'AbortError') {
        return { method: 'cancelled', filename: artifact.filename, warnings: artifact.warnings };
      }
      console.warn('Web Share failed, falling back to download:', shareErr);
    }
  }

  downloadBlob(artifact.blob, artifact.filename);
  return { method: 'download', filename: artifact.filename, warnings: artifact.warnings };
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
 * What loadFontFromFile could not carry over into the project, so the
 * caller can tell the user instead of silently dropping it.
 */
export interface FontImportReport {
  /** Glyphs without any Unicode value (.notdef, ligatures, alternates). */
  noUnicodeGlyphs: number;
  noUnicodeGlyphNames: string[];
  /** Glyphs whose Unicode was already taken by an earlier glyph (first one wins). */
  duplicateUnicodes: number;
  duplicateUnicodeLabels: string[];
  /** kern-table pairs found in the file (none of them are imported). */
  kerningPairsSkipped: number;
  /** A kern or GPOS table exists, so kerning data was present but not imported. */
  kerningTablesPresent: boolean;
}

function countKernTablePairs(font: opentype.Font): number {
  try {
    const tables = (font.tables as Record<string, unknown> | undefined)?.kern as
      | { tables?: Array<{ pairs?: Record<string, unknown> }> }
      | undefined;
    if (!tables || !Array.isArray(tables.tables)) return 0;
    let count = 0;
    for (const table of tables.tables) {
      const pairs = table?.pairs;
      if (pairs && typeof pairs === 'object') count += Object.keys(pairs).length;
    }
    return count;
  } catch {
    return 0;
  }
}

/**
 * Parse an uploaded font file (TTF/OTF) into project glyphs
 */
export async function loadFontFromFile(
  file: File
): Promise<{
  metadata: Partial<FontMetadata>;
  glyphs: Record<number, GlyphData>;
  ivsVariants?: Record<string, IvsGlyphVariant>;
  report: FontImportReport;
}> {
  if (typeof file.size === 'number' && file.size > MAX_IMPORT_FONT_BYTES) {
    throw new Error(
      `ファイルサイズが大きすぎます（${Math.round(file.size / (1024 * 1024))}MB / 上限 ${Math.round(MAX_IMPORT_FONT_BYTES / (1024 * 1024))}MB）。`
    );
  }
  const arrayBuffer = await file.arrayBuffer();
  if (arrayBuffer.byteLength > MAX_IMPORT_FONT_BYTES) {
    throw new Error(
      `ファイルサイズが大きすぎます（上限 ${Math.round(MAX_IMPORT_FONT_BYTES / (1024 * 1024))}MB）。`
    );
  }
  const headerBytes = new Uint8Array(arrayBuffer.slice(0, 4));
  const isWoff2Magic =
    headerBytes.length >= 4 &&
    headerBytes[0] === 0x77 && // 'w'
    headerBytes[1] === 0x4f && // 'O'
    headerBytes[2] === 0x46 && // 'F'
    headerBytes[3] === 0x32;   // '2'
  if (isWoff2Magic || /\.woff2$/i.test(file.name)) {
    throw new Error(
      'WOFF2形式には直接対応していないため、TTF / OTF / WOFF形式に変換してから読み込んでください。'
    );
  }
  const font = opentype.parse(arrayBuffer);

  const upm = font.unitsPerEm || 1000;
  const scale = 1000 / upm;
  const os2 = font.tables?.os2 as Record<string, unknown> | undefined;
  const post = font.tables?.post as Record<string, unknown> | undefined;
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
  const hhea = font.tables?.hhea as Record<string, unknown> | undefined;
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

  const glyphs: Record<number, GlyphData> = {};
  const report: FontImportReport = {
    noUnicodeGlyphs: 0,
    noUnicodeGlyphNames: [],
    duplicateUnicodes: 0,
    duplicateUnicodeLabels: [],
    kerningPairsSkipped: countKernTablePairs(font),
    kerningTablesPresent: Boolean(
      (font.tables as Record<string, unknown> | undefined)?.kern ||
        (font.tables as Record<string, unknown> | undefined)?.GPOS
    ),
  };

  // Collect cmap format 14 Unicode Variation Sequences (NonDefaultUVS mappings)
  const ivsPairsByGlyphIndex = new Map<number, { baseUnicode: number; selectorCode: number }[]>();
  const rawCmap = (font.tables as Record<string, unknown> | undefined)?.cmap as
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
    if (unicodes.length === 0 && ivsTargets.length === 0) {
      // .notdef, ligature and alternate glyphs have no Unicode: they
      // cannot be addressed by character, so they are skipped — but the
      // skip is counted and reported instead of happening silently.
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
        advanceWidth: normalizedAdvance > 0 ? normalizedAdvance : 1000,
        lsb: normalizedLsb,
        contours: JSON.parse(JSON.stringify(contours)),
        modified: true,
      };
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
          advanceWidth: normalizedAdvance > 0 ? normalizedAdvance : 1000,
          lsb: normalizedLsb,
          contours: JSON.parse(JSON.stringify(contours)),
          modified: true,
        },
        updatedAt: Date.now(),
      };
    }
  }

  return {
    metadata,
    glyphs,
    ...(Object.keys(ivsVariants).length > 0 ? { ivsVariants } : {}),
    report,
  };
}
