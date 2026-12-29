import { FontProject, GlyphData } from '../types';
import {
  compileExportArtifactBuffer,
  compileFont,
  compileMultiAxisVariableFont,
  compileTtcDetailed,
  compileVariableFontPrototype,
  sanitizeFontFilenamePart,
} from '../utils/font';
import { getContoursBoundingBox } from '../utils/path/bounds';
import { adjustContoursWeight, normalizeGlyph } from '../utils/path/transform';
import { applyStyleFilters, hasActiveStyleFilter } from '../utils/path/styleFilters';
import { isPixelOnlyGlyph, resolveGlyphContoursForTools } from '../utils/glyphCompletion';
import { cloneContours } from '../utils/customParts';
import { loadPaper } from '../utils/paperLoader';
import {
  batchEqualizeProjectStrokes,
  batchFixQualityIssues,
  batchOptimizeProjectExtrema,
  batchOptimizeProjectNodes,
  checkFontQuality,
} from '../utils/quality';
import { runProjectDiagnostics } from '../utils/projectDiagnostics';
import { scanAutoKerningCandidates } from '../utils/autoKerningScanner';
import {
  BatchNormalizeWorkerResult,
  FontWorkerProgress,
  FontWorkerRequest,
  FontWorkerResultMap,
  WeightFamilyZipWorkerPayload,
  WeightFamilyZipWorkerResult,
} from './fontWorkerTypes';

export type WorkerProgressEmitter = (progress: FontWorkerProgress) => void;

export interface ExecutedWorkerTask<K extends keyof FontWorkerResultMap = keyof FontWorkerResultMap> {
  result: FontWorkerResultMap[K];
  transferables: Transferable[];
}

export async function runWeightFamilyZipTask(
  payload: WeightFamilyZipWorkerPayload,
  onProgress?: WorkerProgressEmitter
): Promise<WeightFamilyZipWorkerResult> {
  const {
    project,
    presets,
    zipExportFormat,
    zipMergeOverlaps,
    zipBalanceSideBearings,
    adjustAdvanceWidth,
    includePixelGlyphs = true,
    emScale,
    upm,
  } = payload;

  await loadPaper();
  const JSZipModule = await import('jszip');
  const JSZipCtor = JSZipModule.default || JSZipModule;
  const zip = new JSZipCtor();
  const safeFamilyName = sanitizeFontFilenamePart(project.metadata.familyName, 'MyCustomFont');
  const collectedWarnings = new Set<string>();
  const total = Math.max(1, presets.length);

  for (let i = 0; i < presets.length; i++) {
    const p = presets[i];
    const basePct = Math.round((i / total) * 90);
    onProgress?.({
      percent: basePct,
      stage: `ウェイト「${p.name}」の輪郭を生成中...`,
      current: i,
      total,
      label: p.name,
    });

    const scaledPresetDelta = p.delta * emScale;
    const weightGlyphs: Record<number, GlyphData> = {};
    for (const [key, rawG] of Object.entries(project.glyphs || {})) {
      const g = rawG as GlyphData;
      if (!g) continue;
      if (!includePixelGlyphs && isPixelOnlyGlyph(g)) {
        weightGlyphs[Number(key)] = { ...g };
        continue;
      }
      const sourceContours = resolveGlyphContoursForTools(
        g,
        project.metadata,
        project.pixelFontSettings
      );
      if (sourceContours.length === 0) {
        weightGlyphs[Number(key)] = { ...g };
        continue;
      }
      const adjusted =
        p.delta === 0
          ? cloneContours(sourceContours)
          : adjustContoursWeight(sourceContours, scaledPresetDelta);
      const bbox = getContoursBoundingBox(adjusted);
      const shouldClearPixel =
        Boolean(g.pixelData) && (p.delta !== 0 || !g.contours || g.contours.length === 0);
      const nextAdv =
        adjustAdvanceWidth && p.delta !== 0
          ? Math.max(1, Math.round((g.advanceWidth || upm) + scaledPresetDelta * 2))
          : g.advanceWidth;
      weightGlyphs[Number(key)] = {
        ...g,
        contours: adjusted,
        ...(shouldClearPixel ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
        ...(p.delta !== 0 && g.componentRefs ? { componentRefs: undefined } : {}),
        advanceWidth: nextAdv,
        lsb:
          Number.isFinite(bbox.minX) && (bbox.width > 0 || bbox.height > 0)
            ? Math.max(0, Math.round(bbox.minX))
            : g.lsb,
      };
    }

    let weightIvsVariants = project.ivsVariants;
    if (project.ivsVariants) {
      weightIvsVariants = {};
      for (const [ivsKey, variant] of Object.entries(project.ivsVariants)) {
        if (!variant?.glyph) continue;
        const g = variant.glyph;
        if (!includePixelGlyphs && isPixelOnlyGlyph(g)) {
          weightIvsVariants[ivsKey] = { ...variant };
          continue;
        }
        const sourceContours = resolveGlyphContoursForTools(
          g,
          project.metadata,
          project.pixelFontSettings
        );
        if (sourceContours.length === 0) {
          weightIvsVariants[ivsKey] = { ...variant };
          continue;
        }
        const adjusted =
          p.delta === 0
            ? cloneContours(sourceContours)
            : adjustContoursWeight(sourceContours, scaledPresetDelta);
        const bbox = getContoursBoundingBox(adjusted);
        const shouldClearPixel =
          Boolean(g.pixelData) && (p.delta !== 0 || !g.contours || g.contours.length === 0);
        const nextAdv =
          adjustAdvanceWidth && p.delta !== 0
            ? Math.max(1, Math.round((g.advanceWidth || upm) + scaledPresetDelta * 2))
            : g.advanceWidth;
        weightIvsVariants[ivsKey] = {
          ...variant,
          glyph: {
            ...g,
            contours: adjusted,
            ...(shouldClearPixel ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
            ...(p.delta !== 0 && g.componentRefs ? { componentRefs: undefined } : {}),
            advanceWidth: nextAdv,
            lsb:
              Number.isFinite(bbox.minX) && (bbox.width > 0 || bbox.height > 0)
                ? Math.max(0, Math.round(bbox.minX))
                : g.lsb,
          },
        };
      }
    }

    const weightProj: FontProject = {
      ...project,
      metadata: {
        ...project.metadata,
        styleName: p.name,
        usWeightClass: p.usWeightClass,
      },
      glyphs: weightGlyphs,
      ...(weightIvsVariants ? { ivsVariants: weightIvsVariants } : {}),
    };

    const compiled = compileFont(weightProj, {
      scaleFactor: 1.0,
      mergeOverlaps: zipMergeOverlaps,
      balanceSideBearings: zipBalanceSideBearings,
      normalizeWinding: true,
      skipBlobUrl: true,
      format: zipExportFormat,
      onProgress: ({ percent, stage }) => {
        const weightSpan = 90 / total;
        onProgress?.({
          percent: Math.round(basePct + (percent / 100) * weightSpan),
          stage: `${p.name}: ${stage}`,
          current: i,
          total,
          label: p.name,
        });
      },
    });

    for (const w of compiled.warnings || []) {
      collectedWarnings.add(w);
    }

    if (compiled.buffer) {
      const safeStyleName = sanitizeFontFilenamePart(p.name, 'Regular');
      zip.file(`${safeFamilyName}-${safeStyleName}.${zipExportFormat}`, compiled.buffer);
    }

    onProgress?.({
      percent: Math.round(((i + 1) / total) * 90),
      stage: `${p.name} 完了`,
      current: i + 1,
      total,
      label: p.name,
    });
  }

  onProgress?.({
    percent: 94,
    stage: 'ZIPアーカイブを生成中...',
    current: total,
    total,
    label: 'ZIP',
  });

  const zipUint8 = await zip.generateAsync({ type: 'uint8array' });
  const zipCopy = new Uint8Array(zipUint8.byteLength);
  zipCopy.set(zipUint8);

  onProgress?.({
    percent: 100,
    stage: '完了',
    current: total,
    total,
    label: 'ZIP',
  });

  return {
    zipBuffer: zipCopy.buffer,
    filename: `${safeFamilyName}-FontFamily-Weights.zip`,
    warnings: Array.from(collectedWarnings),
  };
}

export async function executeFontWorkerTask(
  request: FontWorkerRequest,
  onProgress?: WorkerProgressEmitter
): Promise<ExecutedWorkerTask> {
  await loadPaper();
  switch (request.kind) {
    case 'compileExport': {
      const artifact = await compileExportArtifactBuffer(
        request.payload.project,
        request.payload.format,
        {
          ...request.payload.options,
          skipBlobUrl: true,
          onProgress,
        }
      );
      return {
        result: artifact,
        transferables: [artifact.buffer],
      };
    }

    case 'compilePreview': {
      const compiled = compileFont(request.payload.project, {
        ...request.payload.options,
        skipBlobUrl: true,
        onProgress,
      });
      return {
        result: {
          buffer: compiled.buffer,
          warnings: compiled.warnings,
        },
        transferables: [compiled.buffer],
      };
    }

    case 'compileTtc': {
      const ttcStats = await compileTtcDetailed(request.payload.projects, {
        ...request.payload.options,
        onProgress,
      });
      return {
        result: ttcStats,
        transferables: [ttcStats.buffer],
      };
    }

    case 'compileVariableFontPrototype': {
      onProgress?.({ percent: 15, stage: '単軸バリアブルフォント (wght) を生成中...' });
      const vfRes = compileVariableFontPrototype(
        request.payload.project,
        request.payload.options
      );
      onProgress?.({ percent: 100, stage: '完了' });
      return {
        result: vfRes,
        transferables: [vfRes.buffer],
      };
    }

    case 'compileMultiAxisVariableFont': {
      onProgress?.({ percent: 15, stage: '複数軸バリアブルフォントを生成中...' });
      const multiVfRes = compileMultiAxisVariableFont(
        request.payload.project,
        request.payload.options
      );
      onProgress?.({ percent: 100, stage: '完了' });
      return {
        result: multiVfRes,
        transferables: [multiVfRes.buffer],
      };
    }

    case 'weightFamilyZip': {
      const zipResult = await runWeightFamilyZipTask(request.payload, onProgress);
      return {
        result: zipResult,
        transferables: [zipResult.zipBuffer],
      };
    }

    case 'batchNormalize': {
      const {
        project,
        targetUnicodes,
        targetIvsKeys,
        baseConfig,
        appliedByKey,
        styleFilterConfig,
      } = request.payload;
      const total = Math.max(1, targetUnicodes.length + targetIvsKeys.length);
      const step = Math.max(1, Math.floor(total / 25));
      const filtersActive = hasActiveStyleFilter(styleFilterConfig);
      const upm = project.metadata?.unitsPerEm || 1000;
      let done = 0;

      const normalizedGlyphs: BatchNormalizeWorkerResult['normalizedGlyphs'] = [];
      for (const unicode of targetUnicodes) {
        const g = project.glyphs?.[unicode];
        if (g && !g.locked) {
          const sourceContours = resolveGlyphContoursForTools(
            g,
            project.metadata,
            project.pixelFontSettings
          );
          if (sourceContours.length > 0) {
            const applied = appliedByKey[`u:${unicode}`];
            const normResult = normalizeGlyph(sourceContours, {
              ...baseConfig,
              appliedRotateDeg: applied?.rotateDeg,
              appliedSlantDeg: applied?.slantDeg,
              appliedScaleFactorX: applied?.scaleFactorX,
              appliedScaleFactorY: applied?.scaleFactorY,
              unicode: g.unicode,
            });
            const finalContours = filtersActive
              ? applyStyleFilters(normResult.contours, styleFilterConfig, upm)
              : normResult.contours;
            const finalLsb = filtersActive
              ? (() => {
                  const bbox = getContoursBoundingBox(finalContours);
                  return bbox.width > 0 || bbox.height > 0
                    ? Math.max(0, Math.round(bbox.minX))
                    : normResult.lsb;
                })()
              : normResult.lsb;
            normalizedGlyphs.push({
              unicode,
              contours: finalContours,
              advanceWidth: normResult.advanceWidth,
              lsb: finalLsb,
            });
          }
        }
        done++;
        if (done % step === 0 || done === total) {
          onProgress?.({
            percent: Math.round((done / total) * 100),
            stage: `一括正規化中 (${done}/${total})`,
            current: done,
            total,
          });
        }
      }

      const normalizedIvs: BatchNormalizeWorkerResult['normalizedIvs'] = [];
      for (const ivsKey of targetIvsKeys) {
        const variant = project.ivsVariants?.[ivsKey];
        const g = variant?.glyph;
        if (variant && g && !g.locked) {
          const sourceContours = resolveGlyphContoursForTools(
            g,
            project.metadata,
            project.pixelFontSettings
          );
          if (sourceContours.length > 0) {
            const applied = appliedByKey[`ivs:${ivsKey}`];
            const normResult = normalizeGlyph(sourceContours, {
              ...baseConfig,
              appliedRotateDeg: applied?.rotateDeg,
              appliedSlantDeg: applied?.slantDeg,
              appliedScaleFactorX: applied?.scaleFactorX,
              appliedScaleFactorY: applied?.scaleFactorY,
              unicode: variant.baseUnicode,
            });
            const finalContours = filtersActive
              ? applyStyleFilters(normResult.contours, styleFilterConfig, upm)
              : normResult.contours;
            const finalLsb = filtersActive
              ? (() => {
                  const bbox = getContoursBoundingBox(finalContours);
                  return bbox.width > 0 || bbox.height > 0
                    ? Math.max(0, Math.round(bbox.minX))
                    : normResult.lsb;
                })()
              : normResult.lsb;
            normalizedIvs.push({
              ivsKey,
              contours: finalContours,
              advanceWidth: normResult.advanceWidth,
              lsb: finalLsb,
            });
          }
        }
        done++;
        if (done % step === 0 || done === total) {
          onProgress?.({
            percent: Math.round((done / total) * 100),
            stage: `一括正規化中 (${done}/${total})`,
            current: done,
            total,
          });
        }
      }

      return {
        result: { normalizedGlyphs, normalizedIvs },
        transferables: [],
      };
    }

    case 'qualityCheck': {
      onProgress?.({ percent: 10, stage: '品質チェックを実行中...' });
      const report = checkFontQuality(request.payload.project, request.payload.options);
      onProgress?.({ percent: 100, stage: '完了' });
      return { result: report, transferables: [] };
    }

    case 'projectDiagnostics': {
      onProgress?.({ percent: 10, stage: 'プロジェクト診断を実行中...' });
      const diag = runProjectDiagnostics(request.payload.project, {
        scope: request.payload.scope,
        includeCompletedInItems: request.payload.includeCompletedInItems ?? true,
      });
      onProgress?.({ percent: 100, stage: '完了' });
      return { result: diag, transferables: [] };
    }

    case 'qualityBatchFix': {
      onProgress?.({ percent: 15, stage: '品質問題を自動修正中...' });
      const res = batchFixQualityIssues(
        request.payload.project,
        request.payload.issues,
        request.payload.type
      );
      onProgress?.({ percent: 100, stage: '完了' });
      return { result: res, transferables: [] };
    }

    case 'qualityBatchOptimizeNodes': {
      onProgress?.({ percent: 15, stage: 'ノード最適化を実行中...' });
      const res = batchOptimizeProjectNodes(
        request.payload.project,
        request.payload.targetUnicodes,
        request.payload.options,
        request.payload.targetIvsKeys
      );
      onProgress?.({ percent: 100, stage: '完了' });
      return { result: res, transferables: [] };
    }

    case 'qualityBatchEqualizeStrokes': {
      onProgress?.({ percent: 15, stage: 'ストローク線幅を均一化中...' });
      const res = batchEqualizeProjectStrokes(
        request.payload.project,
        request.payload.targetUnicodes,
        request.payload.options,
        request.payload.targetIvsKeys
      );
      onProgress?.({ percent: 100, stage: '完了' });
      return { result: res, transferables: [] };
    }

    case 'qualityBatchOptimizeExtrema': {
      onProgress?.({ percent: 15, stage: '極点ノードを最適化中...' });
      const res = batchOptimizeProjectExtrema(
        request.payload.project,
        request.payload.targetUnicodes,
        request.payload.options,
        request.payload.targetIvsKeys
      );
      onProgress?.({ percent: 100, stage: '完了' });
      return { result: res, transferables: [] };
    }

    case 'scanAutoKerning': {
      onProgress?.({ percent: 10, stage: '光学的カーニング候補をスキャン中...' });
      const effectiveMap = new Map<string, number>(request.payload.effectiveKerningEntries);
      const candidates = scanAutoKerningCandidates(
        request.payload.glyphs,
        request.payload.unitsPerEm,
        effectiveMap,
        request.payload.registeredPairKeys,
        request.payload.options
      );
      onProgress?.({ percent: 100, stage: '完了' });
      return { result: candidates, transferables: [] };
    }
  }
}
