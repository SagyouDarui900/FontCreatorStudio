import React, { MutableRefObject, useRef, useState } from 'react';
import type {
  FontMetadata,
  FontProject,
  GlyphData,
  IvsGlyphVariant,
  OpenTypeFeaturesConfig,
} from '../../../types';
import {
  createLocalSnapshot,
  hasNonEmptyProjectData,
  saveAutosaveBackupToIndexedDB,
} from '../../../utils/storageManager';
import type { FontImportReport } from '../../../utils/font/io';
import {
  scaleGlyphForUpm,
  scaleInternalGlyphsForUpm,
  scaleIvsVariantForUpm,
  scaleKerningForUpm,
  scaleOpenTypeFeaturesForUpm,
} from '../../../utils/font/upmScaling';
import { parseKerningPairKey } from '../../../utils/font/validationShared';
import {
  formatFontImportDroppedNotice,
  mergeOpenTypeFeatures,
  type NotifyFn,
  type PendingFontImportData,
  type PendingTtcData,
} from './fileIOHelpers';

function buildKerningCoord(pairKey: string): string | null {
  const { left, right } = parseKerningPairKey(pairKey);
  return left !== null && right !== null ? `${left}_${right}` : null;
}

interface UseFontImportIOParams {
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  latestProjectRef: MutableRefObject<FontProject>;
  isMountedRef: MutableRefObject<boolean>;
  fontLoadGenerationRef: MutableRefObject<number>;
  commitHistory?: (targetUnicode?: number) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  commitProjectHistory?: () => void;
  onUpmScaled?: (oldUpm: number, newUpm: number) => void;
  notify: NotifyFn;
}

export function useFontImportIO({
  setProject,
  latestProjectRef,
  isMountedRef,
  fontLoadGenerationRef,
  commitHistory,
  commitAtomicBatch,
  commitProjectHistory,
  onUpmScaled,
  notify,
}: UseFontImportIOParams) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingFontImportData, setPendingFontImportData] =
    useState<PendingFontImportData | null>(null);
  const [pendingTtcData, setPendingTtcData] = useState<PendingTtcData | null>(null);

  const commitFontImport = (
    metadata: Partial<FontMetadata>,
    glyphs: Record<number, GlyphData>,
    mode: 'overwrite' | 'addOnly',
    fileName: string,
    report?: FontImportReport,
    ivsVariants?: Record<string, IvsGlyphVariant>,
    importedExtras?: {
      internalGlyphs?: Record<string, GlyphData>;
      kerning?: Record<string, number>;
      openTypeFeatures?: OpenTypeFeaturesConfig;
    }
  ) => {
    const droppedNotice = formatFontImportDroppedNotice(report);
    const ivsCount = ivsVariants ? Object.keys(ivsVariants).length : 0;
    const importedKerning = importedExtras?.kerning;
    const importedInternalGlyphs = importedExtras?.internalGlyphs;
    const importedOpenType = importedExtras?.openTypeFeatures;
    const kerningCount = importedKerning ? Object.keys(importedKerning).length : 0;
    const vertCount = importedOpenType?.verticalWriting?.substitutions?.length ?? 0;
    const ligCount = importedOpenType?.ligatures?.length ?? 0;

    const currentProject = latestProjectRef.current;
    let importBackupQuotaSkipped = false;
    if (hasNonEmptyProjectData(currentProject)) {
      const snapRes = createLocalSnapshot(
        currentProject,
        'auto',
        `フォント読込前の自動バックアップ (${currentProject.name || currentProject.metadata.familyName || '名称未設定'})`
      );
      if (!snapRes.success) {
        void saveAutosaveBackupToIndexedDB(currentProject, 'フォント読込前');
        if (snapRes.isQuotaExceeded) {
          importBackupQuotaSkipped = true;
        }
      }
    }

    const importedInternalCount = importedInternalGlyphs
      ? Object.keys(importedInternalGlyphs).length
      : 0;
    const hasExtraImport =
      kerningCount > 0 || vertCount > 0 || ligCount > 0 || importedInternalCount > 0;

    const hasExistingData = hasNonEmptyProjectData(currentProject);
    const prevUpm =
      typeof currentProject.metadata?.unitsPerEm === 'number' && currentProject.metadata.unitsPerEm > 0
        ? currentProject.metadata.unitsPerEm
        : 1000;
    const incomingUpm =
      typeof metadata.unitsPerEm === 'number' && metadata.unitsPerEm > 0 ? metadata.unitsPerEm : 1000;
    const shouldScaleIncoming = hasExistingData && prevUpm !== incomingUpm;
    const upmScale = shouldScaleIncoming ? prevUpm / incomingUpm : 1;

    const scaledGlyphs: Record<number, GlyphData> = shouldScaleIncoming
      ? Object.fromEntries(
          Object.entries(glyphs).map(([k, g]) => [k, scaleGlyphForUpm(g, upmScale, incomingUpm)])
        )
      : glyphs;
    const scaledIvsVariants: Record<string, IvsGlyphVariant> | undefined =
      shouldScaleIncoming && ivsVariants
        ? Object.fromEntries(
            Object.entries(ivsVariants).map(([k, v]) => [k, scaleIvsVariantForUpm(v, upmScale, incomingUpm)])
          )
        : ivsVariants;
    const scaledInternalGlyphs: Record<string, GlyphData> | undefined = shouldScaleIncoming
      ? scaleInternalGlyphsForUpm(importedInternalGlyphs, upmScale, incomingUpm)
      : importedInternalGlyphs;
    const scaledKerning: Record<string, number> | undefined = shouldScaleIncoming
      ? scaleKerningForUpm(importedKerning, upmScale)
      : importedKerning;
    const scaledOpenType: OpenTypeFeaturesConfig | undefined = shouldScaleIncoming
      ? scaleOpenTypeFeaturesForUpm(importedOpenType, upmScale)
      : importedOpenType;

    if (mode === 'overwrite') {
      const targetUnicodes = Object.keys(scaledGlyphs)
        .map(Number)
        .filter((u) => !currentProject.glyphs[u]?.locked);
      const skippedLockedCount = Object.keys(scaledGlyphs).length - targetUnicodes.length;
      const allIvsKeys = scaledIvsVariants ? Object.keys(scaledIvsVariants) : [];
      const targetIvsKeys = allIvsKeys.filter((k) => !currentProject.ivsVariants?.[k]?.glyph?.locked);
      const skippedLockedIvsCount = allIvsKeys.length - targetIvsKeys.length;
      if (commitAtomicBatch) {
        commitAtomicBatch(targetUnicodes, targetIvsKeys, {
          includeProject: true,
          label: `フォント読込 (${metadata.familyName || fileName})`,
        });
      } else {
        commitProjectHistory?.();
        for (const u of targetUnicodes) {
          commitHistory?.(u);
        }
      }

      if (!shouldScaleIncoming && prevUpm !== incomingUpm) {
        onUpmScaled?.(prevUpm, incomingUpm);
      }

      setProject((prev) => {
        const nextGlyphs: Record<number, GlyphData> = { ...prev.glyphs };
        for (const [k, incomingGlyph] of Object.entries(scaledGlyphs)) {
          const u = Number(k);
          if (nextGlyphs[u]?.locked) continue;
          nextGlyphs[u] = incomingGlyph;
        }
        const nextIvs: Record<string, IvsGlyphVariant> | undefined =
          ivsCount > 0 && scaledIvsVariants
            ? (() => {
                const updatedIvs: Record<string, IvsGlyphVariant> = { ...(prev.ivsVariants || {}) };
                for (const [k, variant] of Object.entries(scaledIvsVariants)) {
                  if (updatedIvs[k]?.glyph?.locked) continue;
                  updatedIvs[k] = variant;
                }
                return updatedIvs;
              })()
            : undefined;
        const nextKerning: Record<string, number> | undefined =
          kerningCount > 0 && scaledKerning
            ? (() => {
                const updatedKerning: Record<string, number> = { ...(prev.kerning || {}) };
                const incomingCoords = new Set<string>();
                for (const pairKey of Object.keys(scaledKerning)) {
                  const coord = buildKerningCoord(pairKey);
                  if (coord) incomingCoords.add(coord);
                }
                if (incomingCoords.size > 0) {
                  for (const existingKey of Object.keys(updatedKerning)) {
                    const coord = buildKerningCoord(existingKey);
                    if (coord && incomingCoords.has(coord)) {
                      delete updatedKerning[existingKey];
                    }
                  }
                }
                for (const [pairKey, val] of Object.entries(scaledKerning)) {
                  updatedKerning[pairKey] = val;
                }
                return updatedKerning;
              })()
            : undefined;
        const nextMetadata: FontMetadata = shouldScaleIncoming
          ? {
              ...prev.metadata,
              familyName: metadata.familyName ?? prev.metadata.familyName,
              styleName: metadata.styleName ?? prev.metadata.styleName,
              designer: metadata.designer ?? prev.metadata.designer,
              designerUrl: metadata.designerUrl ?? prev.metadata.designerUrl,
              copyright: metadata.copyright ?? prev.metadata.copyright,
              license: metadata.license ?? prev.metadata.license,
              licenseUrl: metadata.licenseUrl ?? prev.metadata.licenseUrl,
              version: metadata.version ?? prev.metadata.version,
              manufacturer: metadata.manufacturer ?? prev.metadata.manufacturer,
              description: metadata.description ?? prev.metadata.description,
              usWeightClass: metadata.usWeightClass ?? prev.metadata.usWeightClass,
              usWidthClass: metadata.usWidthClass ?? prev.metadata.usWidthClass,
              vendorId: metadata.vendorId ?? prev.metadata.vendorId,
              italicAngle: metadata.italicAngle ?? prev.metadata.italicAngle,
              isFixedPitch: metadata.isFixedPitch ?? prev.metadata.isFixedPitch,
            }
          : {
              ...prev.metadata,
              ...metadata,
            };
        return {
          ...prev,
          metadata: nextMetadata,
          glyphs: nextGlyphs,
          ...(nextIvs ? { ivsVariants: nextIvs } : {}),
          ...(scaledInternalGlyphs && importedInternalCount > 0
            ? {
                internalGlyphs: {
                  ...(prev.internalGlyphs || {}),
                  ...scaledInternalGlyphs,
                },
              }
            : {}),
          ...(nextKerning ? { kerning: nextKerning } : {}),
          ...(scaledOpenType
            ? { openTypeFeatures: mergeOpenTypeFeatures(prev.openTypeFeatures, scaledOpenType, true) }
            : {}),
          updatedAt: Date.now(),
        };
      });
      const extrasSummary: string[] = [];
      if (targetIvsKeys.length > 0) extrasSummary.push(`IVS異体字 ${targetIvsKeys.length}件`);
      if (kerningCount > 0) extrasSummary.push(`カーニング ${kerningCount}件`);
      if (vertCount + ligCount > 0) extrasSummary.push(`OpenType置換 ${vertCount + ligCount}件`);
      if (skippedLockedCount > 0) extrasSummary.push(`ロック保護により ${skippedLockedCount}文字をスキップ`);
      if (skippedLockedIvsCount > 0) {
        extrasSummary.push(`ロック保護によりIVS異体字 ${skippedLockedIvsCount}件をスキップ`);
      }
      notify(
        `フォント「${metadata.familyName || fileName}」から ${targetUnicodes.length} 文字${extrasSummary.length > 0 ? `（${extrasSummary.join('・')}）` : ''}をインポートしました`,
        'success'
      );
      if (droppedNotice) notify(droppedNotice, 'warning');
      if (importBackupQuotaSkipped) {
        notify(
          'ブラウザ容量上限のため読込前のローカルスナップショットは省略されました（元に戻すやJSON保存は引き続き利用できます）',
          'info'
        );
      }
      return;
    }

    const addedUnicodes: number[] = [];
    const addedIvsKeys: string[] = [];
    for (const [k] of Object.entries(scaledGlyphs)) {
      const u = Number(k);
      if (!currentProject.glyphs[u]) {
        addedUnicodes.push(u);
      }
    }
    if (scaledIvsVariants) {
      for (const [k] of Object.entries(scaledIvsVariants)) {
        if (!currentProject.ivsVariants?.[k]) {
          addedIvsKeys.push(k);
        }
      }
    }
    const addedCount = addedUnicodes.length;
    const addedIvsCount = addedIvsKeys.length;

    // New glyphs, IVS, kerning, and OpenType additions get a single atomic pre-import snapshot so Ctrl+Z removes them together.
    if (commitAtomicBatch) {
      if (addedUnicodes.length > 0 || addedIvsKeys.length > 0 || hasExtraImport) {
        commitAtomicBatch(addedUnicodes, addedIvsKeys, {
          includeProject: hasExtraImport,
          label: `フォント未作成文字追加 (${metadata.familyName || fileName})`,
        });
      }
    } else {
      if (hasExtraImport) {
        commitProjectHistory?.();
      }
      for (const u of addedUnicodes) {
        commitHistory?.(u);
      }
    }

    setProject((prev) => {
      const nextGlyphs: Record<number, GlyphData> = { ...prev.glyphs };
      for (const [k, glyph] of Object.entries(scaledGlyphs)) {
        const u = Number(k);
        if (!nextGlyphs[u]) {
          nextGlyphs[u] = glyph;
        }
      }
      const nextIvs: Record<string, IvsGlyphVariant> = { ...(prev.ivsVariants || {}) };
      if (scaledIvsVariants) {
        for (const [k, variant] of Object.entries(scaledIvsVariants)) {
          if (!nextIvs[k]) {
            nextIvs[k] = variant;
          }
        }
      }
      const nextInternal: Record<string, GlyphData> = { ...(prev.internalGlyphs || {}) };
      if (scaledInternalGlyphs) {
        for (const [id, ig] of Object.entries(scaledInternalGlyphs)) {
          if (!nextInternal[id]) nextInternal[id] = ig;
        }
      }
      const nextKerning: Record<string, number> = { ...(prev.kerning || {}) };
      if (scaledKerning) {
        const existingKerningCoords = new Set<string>();
        for (const existingKey of Object.keys(nextKerning)) {
          const coord = buildKerningCoord(existingKey);
          if (coord) existingKerningCoords.add(coord);
        }
        for (const [pairKey, val] of Object.entries(scaledKerning)) {
          const coord = buildKerningCoord(pairKey);
          if (nextKerning[pairKey] === undefined && (!coord || !existingKerningCoords.has(coord))) {
            nextKerning[pairKey] = val;
            if (coord) existingKerningCoords.add(coord);
          }
        }
      }
      return {
        ...prev,
        glyphs: nextGlyphs,
        ...(Object.keys(nextIvs).length > 0 ? { ivsVariants: nextIvs } : {}),
        ...(Object.keys(nextInternal).length > 0 ? { internalGlyphs: nextInternal } : {}),
        ...(Object.keys(nextKerning).length > 0 ? { kerning: nextKerning } : {}),
        ...(scaledOpenType
          ? { openTypeFeatures: mergeOpenTypeFeatures(prev.openTypeFeatures, scaledOpenType, false) }
          : {}),
        updatedAt: Date.now(),
      };
    });
    notify(
      `フォント「${metadata.familyName || fileName}」から未作成の ${addedCount} 文字${addedIvsCount > 0 ? `（+IVS異体字 ${addedIvsCount}件）` : ''}を追加しました`,
      'success'
    );
    if (droppedNotice) notify(droppedNotice, 'warning');
    if (importBackupQuotaSkipped) {
      notify(
        'ブラウザ容量上限のため読込前のローカルスナップショットは省略されました（元に戻すやJSON保存は引き続き利用できます）',
        'info'
      );
    }
  };

  const applyPendingFontImport = (mode: 'overwrite' | 'addOnly') => {
    if (!pendingFontImportData) return;
    commitFontImport(
      pendingFontImportData.metadata,
      pendingFontImportData.glyphs,
      mode,
      pendingFontImportData.summary.fileName,
      pendingFontImportData.report,
      pendingFontImportData.ivsVariants,
      {
        internalGlyphs: pendingFontImportData.internalGlyphs,
        kerning: pendingFontImportData.kerning,
        openTypeFeatures: pendingFontImportData.openTypeFeatures,
      }
    );
    setPendingFontImportData(null);
  };

  const cancelPendingFontImport = () => {
    setPendingFontImportData(null);
  };

  const processLoadedFontFile = async (file: File, ttcFaceIndex: number | undefined, loadGen: number) => {
    const { loadFontFromFile } = await import('../../../utils/font/io');
    if (!isMountedRef.current || fontLoadGenerationRef.current !== loadGen) return;
    const {
      metadata,
      glyphs,
      ivsVariants,
      internalGlyphs,
      kerning,
      openTypeFeatures,
      report,
    } = await loadFontFromFile(file, ttcFaceIndex !== undefined ? { ttcFaceIndex } : undefined);
    if (!isMountedRef.current || fontLoadGenerationRef.current !== loadGen) return;

    const importedKeys = Object.keys(glyphs);
    const ivsCount = ivsVariants ? Object.keys(ivsVariants).length : 0;
    const kerningCount = kerning ? Object.keys(kerning).length : 0;
    const verticalSubCount = report.verticalSubstitutionsImported ?? 0;
    const ligatureCount = report.ligaturesImported ?? 0;
    const internalGlyphCount = report.internalGlyphsImported ?? 0;

    const currentProject = latestProjectRef.current;
    if (!hasNonEmptyProjectData(currentProject)) {
      commitFontImport(metadata, glyphs, 'overwrite', file.name, report, ivsVariants, {
        internalGlyphs,
        kerning,
        openTypeFeatures,
      });
    } else {
      let overwriteCount = 0;
      let newOnlyCount = 0;
      for (const k of importedKeys) {
        if (currentProject.glyphs[Number(k)]) {
          overwriteCount++;
        } else {
          newOnlyCount++;
        }
      }
      let addableIvsCount = 0;
      if (ivsVariants) {
        for (const k of Object.keys(ivsVariants)) {
          if (!currentProject.ivsVariants?.[k]) {
            addableIvsCount++;
          }
        }
      }
      setPendingFontImportData({
        summary: {
          fileName: file.name,
          familyName: metadata.familyName || file.name.replace(/\.[^/.]+$/, ''),
          totalImportedCount: importedKeys.length,
          overwriteCount,
          newOnlyCount,
          ivsCount,
          addableIvsCount,
          kerningCount,
          verticalSubCount,
          ligatureCount,
          internalGlyphCount,
          droppedNoUnicodeCount: report.noUnicodeGlyphs,
          droppedDuplicateUnicodeCount: report.duplicateUnicodes,
          droppedKerningCount: report.kerningPairsSkipped,
          kerningNotImported: report.kerningTablesPresent && report.kerningPairsImported === 0,
        },
        metadata,
        glyphs,
        ivsVariants,
        internalGlyphs,
        kerning,
        openTypeFeatures,
        report,
      });
    }
  };

  const selectTtcFace = async (faceIndex: number) => {
    const pending = pendingTtcData;
    setPendingTtcData(null);
    if (!pending) return;
    const loadGen = ++fontLoadGenerationRef.current;
    try {
      await processLoadedFontFile(pending.file, faceIndex, loadGen);
    } catch (err) {
      if (!isMountedRef.current || fontLoadGenerationRef.current !== loadGen) return;
      console.error(err);
      const msg =
        err instanceof Error &&
        (err.message.includes('サイズ') || err.message.includes('TTC'))
          ? err.message
          : 'TTCコレクションからの書体読み込みに失敗しました。';
      notify(msg, 'error');
    }
  };

  const cancelTtcSelection = () => {
    setPendingTtcData(null);
  };

  const handleImportTtf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const loadGen = ++fontLoadGenerationRef.current;
    try {
      const hasTtcExtension = /\.ttc$/i.test(file.name);
      let isTtc = hasTtcExtension;
      let rawBuf: ArrayBuffer | null = null;

      if (typeof file.arrayBuffer === 'function') {
        const { isTtcBuffer } = await import('../../../utils/font/ttcWriter');
        if (!isMountedRef.current || fontLoadGenerationRef.current !== loadGen) return;
        const headerSlice =
          !hasTtcExtension && typeof file.slice === 'function' ? file.slice(0, 12) : null;
        if (headerSlice && typeof headerSlice.arrayBuffer === 'function') {
          const headerBuf = await headerSlice.arrayBuffer();
          if (!isMountedRef.current || fontLoadGenerationRef.current !== loadGen) return;
          isTtc = isTtcBuffer(headerBuf);
        } else {
          rawBuf = await file.arrayBuffer();
          if (!isMountedRef.current || fontLoadGenerationRef.current !== loadGen) return;
          isTtc = hasTtcExtension || isTtcBuffer(rawBuf);
        }
      }

      if (isTtc) {
        if (!rawBuf && typeof file.arrayBuffer === 'function') {
          rawBuf = await file.arrayBuffer();
          if (!isMountedRef.current || fontLoadGenerationRef.current !== loadGen) return;
        }
        if (!rawBuf) {
          throw new Error('TTCファイルを読み込めませんでした。');
        }
        const { inspectTtcBuffer } = await import('../../../utils/font/ttcWriter');
        if (!isMountedRef.current || fontLoadGenerationRef.current !== loadGen) return;
        const info = inspectTtcBuffer(rawBuf);
        if (info.faceCount > 1) {
          setPendingTtcData({
            file,
            selection: { fileName: file.name, info },
          });
          return;
        }
        await processLoadedFontFile(file, 0, loadGen);
        return;
      }
      await processLoadedFontFile(file, undefined, loadGen);
    } catch (err) {
      if (!isMountedRef.current || fontLoadGenerationRef.current !== loadGen) return;
      console.error(err);
      const msg =
        err instanceof Error &&
        (err.message.includes('サイズ') || err.message.includes('WOFF2') || err.message.includes('TTC'))
          ? err.message
          : 'フォントファイルの読み込みに失敗しました。TTF / OTF / WOFF / WOFF2 / TTC形式であることを確認してください。';
      notify(msg, 'error');
    } finally {
      e.target.value = '';
    }
  };

  return {
    fileInputRef,
    pendingFontImport: pendingFontImportData?.summary ?? null,
    applyPendingFontImport,
    cancelPendingFontImport,
    pendingTtcSelection: pendingTtcData?.selection ?? null,
    selectTtcFace,
    cancelTtcSelection,
    handleImportTtf,
  };
}
