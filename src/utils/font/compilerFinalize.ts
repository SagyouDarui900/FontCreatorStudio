import * as opentype from 'opentype.js';
import type { FontProject } from '../../types';
import { convertOtfBufferToTtf } from './ttfWriter';
import {
  extractOpenTypePathStemBands,
  injectCffHintingIntoOtfBuffer,
  resolveHintSettingsForProject,
} from './hinting';
import { formatFontCompileError, type CompileFontOptions } from './compilerHelpers';

export interface FinalizeCompiledFontBufferOptions {
  project: FontProject;
  buffer: ArrayBuffer;
  glyphsList: opentype.Glyph[];
  upm: number;
  exportScaleFactor: number;
  options?: CompileFontOptions;
  warnings: string[];
  reportProgress?: CompileFontOptions['onProgress'];
}

export interface FinalizeCompiledFontBufferResult {
  buffer: ArrayBuffer;
  blobUrl: string;
  warnings: string[];
}

/**
 * Apply optional CFF/TrueType hinting and format conversion, run an
 * `opentype.parse` self-validation check on the final binary, and optionally
 * allocate a downloadable blob URL.
 */
export function finalizeCompiledFontBuffer({
  project,
  buffer: initialBuffer,
  glyphsList,
  upm,
  exportScaleFactor,
  options,
  warnings,
  reportProgress,
}: FinalizeCompiledFontBufferOptions): FinalizeCompiledFontBufferResult {
  let buffer = initialBuffer;
  const targetFormat: 'otf' | 'ttf' = options?.format === 'ttf' ? 'ttf' : 'otf';
  const hintCfg = project.openTypeFeatures?.hintSettings;
  const needsHintAnalysis = Boolean(hintCfg?.psAutoHint || hintCfg?.ttHint);
  const compiledGlyphStems = needsHintAnalysis
    ? glyphsList.map((g) => extractOpenTypePathStemBands(g.path, upm))
    : undefined;
  const resolvedHinting = resolveHintSettingsForProject(project, undefined, {
    scaleFactor: exportScaleFactor,
    compiledGlyphStems,
  });

  if (targetFormat === 'otf' && resolvedHinting.psAutoHint) {
    reportProgress?.({ percent: 84, stage: 'PostScript (CFF) ヒンティングを埋め込み中...' });
    try {
      const glyphStems =
        compiledGlyphStems ?? glyphsList.map((g) => extractOpenTypePathStemBands(g.path, upm));
      buffer = injectCffHintingIntoOtfBuffer(buffer, {
        blueValues: resolvedHinting.blueValues,
        otherBlues: resolvedHinting.otherBlues,
        blueScale: resolvedHinting.blueScale,
        blueShift: resolvedHinting.blueShift,
        blueFuzz: resolvedHinting.blueFuzz,
        stdHW: resolvedHinting.stdHW,
        stdVW: resolvedHinting.stdVW,
        stemSnapH: resolvedHinting.stemSnapH,
        stemSnapV: resolvedHinting.stemSnapV,
        glyphStems,
      });
    } catch (hintErr: unknown) {
      warnings.push(
        `PS (CFF) ヒンティングの埋め込みをスキップしました: ${hintErr instanceof Error ? hintErr.message : '不明なエラー'}`
      );
    }
  }

  if (targetFormat === 'ttf') {
    reportProgress?.({ percent: 84, stage: 'TrueType (TTF) 輪郭へ変換中...' });
    try {
      const safeQuadraticTolerance =
        typeof options?.ttfTolerance === 'number' && Number.isFinite(options.ttfTolerance)
          ? Math.max(0.05, Math.min(5.0, options.ttfTolerance))
          : undefined;
      const ttfResult = convertOtfBufferToTtf(buffer, glyphsList, {
        ...(safeQuadraticTolerance !== undefined ? { quadraticTolerance: safeQuadraticTolerance } : {}),
        hinting: resolvedHinting.ttHint
          ? {
              enabled: true,
              gaspTable: resolvedHinting.gaspTable,
              cvtEntries: resolvedHinting.cvtStems,
              dropoutMode: resolvedHinting.ttDropoutMode,
              includeGlyphInstructions: resolvedHinting.ttGridSnapInstructions,
            }
          : undefined,
      });
      buffer = ttfResult.buffer;
      if (ttfResult.warnings.length > 0) {
        warnings.push(...ttfResult.warnings);
      }
    } catch (ttfErr: unknown) {
      throw new Error(formatFontCompileError(ttfErr), { cause: ttfErr });
    }
  }

  // Self-Validation: Verify the compiled binary (OTF/CFF or TTF/glyf)
  // can be parsed cleanly by the OpenType parser.
  reportProgress?.({ percent: 94, stage: 'フォントバイナリを検証中...' });
  try {
    opentype.parse(buffer);
  } catch (parseErr: unknown) {
    console.error('OpenType sanity parse failed after compilation:', parseErr);
    const detail = parseErr instanceof Error && parseErr.message ? parseErr.message : '破損したOpenTypeデータです';
    throw new Error(`生成されたフォントバイナリの検証に失敗しました: ${detail}`, { cause: parseErr });
  }

  let blobUrl = '';
  if (!options?.skipBlobUrl) {
    const mimeType = targetFormat === 'ttf' ? 'font/ttf' : 'font/otf';
    const blob = new Blob([buffer], { type: mimeType });
    blobUrl = URL.createObjectURL(blob);
  }

  reportProgress?.({ percent: 100, stage: '完了' });
  return { buffer, blobUrl, warnings };
}
