import { FontProject } from '../../types';
import { compileFont, CompileFontOptions } from './compilerCore';
import {
  validateFontProject,
  stripInvalidPixelData,
} from './validation';
import { isIOSDevice } from '../platform';
import { downloadBlob } from '../download';
import {
  type FontSubsetMode,
  collectSubsetGlyphUnicodes,
  buildFontSubsetProject,
} from './ioSubset';
import {
  type ExportOutputFormat,
  sanitizeFontFilenamePart,
  buildExportFontFilename,
  resolveCssWeightAndStyle,
  buildWebFontFaceCss,
  buildWebFontDemoHtml,
} from './ioWebFontAssets';
import {
  MAX_IMPORT_FONT_BYTES,
  MAX_DECOMPRESSED_WOFF2_BYTES,
  type FontImportReport,
  loadFontFromFile,
} from './ioImport';

export {
  type FontSubsetMode,
  collectSubsetGlyphUnicodes,
  buildFontSubsetProject,
  type ExportOutputFormat,
  sanitizeFontFilenamePart,
  buildExportFontFilename,
  resolveCssWeightAndStyle,
  buildWebFontFaceCss,
  buildWebFontDemoHtml,
  MAX_IMPORT_FONT_BYTES,
  MAX_DECOMPRESSED_WOFF2_BYTES,
  type FontImportReport,
  loadFontFromFile,
};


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

  assertValidFontProject(effectiveProject);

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


