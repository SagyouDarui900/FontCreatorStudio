import { useCallback, useEffect, useState } from 'react';
import { parseJsonSafe } from '../../utils/jsonSafety';
import { STORAGE_KEYS, getStorageItem, setStorageItem } from '../../utils/storageKeys';
import type { ExportOutputFormat, FontSubsetMode } from '../../utils/font/io';

interface StoredExportSettings {
  format?: ExportOutputFormat;
  subsetMode?: FontSubsetMode;
  subsetCustomText?: string;
  sizePreset?: 'raw' | 'standard_jp' | 'custom';
  customScale?: number;
  previewText?: string;
  previewFontSize?: number;
  mergeOverlaps?: boolean;
  balanceSideBearings?: boolean;
  webKitFallbackFormat?: 'otf' | 'ttf';
  ttfTolerance?: number;
  includeLegacyKern?: boolean;
}

const isValidSubsetMode = (v: unknown): v is FontSubsetMode =>
  v === 'all' ||
  v === 'kana_alnum' ||
  v === 'joyo' ||
  v === 'jis1' ||
  v === 'jis2' ||
  v === 'custom_text';

export function useExportModalSettings(isEffectivePixelProject: boolean) {
  // Export modal settings kept here AND persisted to localStorage (M7)
  // so they survive closing/reopening the modal and browser restarts.
  const [initialExportSettings] = useState<StoredExportSettings>(() => {
    try {
      const raw = getStorageItem(STORAGE_KEYS.EXPORT_SETTINGS);
      if (!raw) return {};
      const parsed = parseJsonSafe(raw) as Record<string, unknown> | null;
      if (!parsed || typeof parsed !== 'object') return {};
      return parsed;
    } catch {
      return {};
    }
  });

  const [exportFormat, setExportFormat] = useState<ExportOutputFormat>(() =>
    initialExportSettings.format === 'ttf' ||
    initialExportSettings.format === 'woff2' ||
    initialExportSettings.format === 'web_kit_zip'
      ? initialExportSettings.format
      : 'otf'
  );
  const [exportSubsetMode, setExportSubsetMode] = useState<FontSubsetMode>(() =>
    isValidSubsetMode(initialExportSettings.subsetMode)
      ? initialExportSettings.subsetMode
      : 'all'
  );
  const [exportSubsetCustomText, setExportSubsetCustomText] = useState<string>(() =>
    typeof initialExportSettings.subsetCustomText === 'string'
      ? initialExportSettings.subsetCustomText
      : ''
  );
  const [exportSizePreset, setExportSizePreset] = useState<'raw' | 'standard_jp' | 'custom'>(() =>
    initialExportSettings.sizePreset === 'standard_jp' || initialExportSettings.sizePreset === 'custom'
      ? initialExportSettings.sizePreset
      : 'raw'
  );
  const [exportCustomScale, setExportCustomScale] = useState<number>(() =>
    typeof initialExportSettings.customScale === 'number' &&
    Number.isFinite(initialExportSettings.customScale)
      ? Math.max(0.5, Math.min(3.0, initialExportSettings.customScale))
      : 1.0
  );
  const [exportPreviewText, setExportPreviewText] = useState<string>(() =>
    typeof initialExportSettings.previewText === 'string'
      ? initialExportSettings.previewText
      : 'あいう 色は匂へど 漢字 123 ABC'
  );
  const [exportPreviewFontSize, setExportPreviewFontSize] = useState<number>(() =>
    typeof initialExportSettings.previewFontSize === 'number' &&
    Number.isFinite(initialExportSettings.previewFontSize)
      ? Math.max(10, Math.min(96, initialExportSettings.previewFontSize))
      : 28
  );
  const [exportMergeOverlaps, setExportMergeOverlaps] = useState<boolean>(() =>
    typeof initialExportSettings.mergeOverlaps === 'boolean'
      ? initialExportSettings.mergeOverlaps
      : !isEffectivePixelProject
  );
  const [exportBalanceSideBearings, setExportBalanceSideBearings] = useState<boolean>(() =>
    typeof initialExportSettings.balanceSideBearings === 'boolean'
      ? initialExportSettings.balanceSideBearings
      : !isEffectivePixelProject
  );
  const [exportWebKitFallbackFormat, setExportWebKitFallbackFormat] = useState<'otf' | 'ttf'>(() =>
    initialExportSettings.webKitFallbackFormat === 'otf' ? 'otf' : 'ttf'
  );
  const [exportTtfTolerance, setExportTtfTolerance] = useState<number>(() =>
    typeof initialExportSettings.ttfTolerance === 'number' &&
    Number.isFinite(initialExportSettings.ttfTolerance)
      ? Math.max(0.1, Math.min(2.5, initialExportSettings.ttfTolerance))
      : 0.5
  );
  const [exportIncludeLegacyKern, setExportIncludeLegacyKern] = useState<boolean>(() =>
    typeof initialExportSettings.includeLegacyKern === 'boolean'
      ? initialExportSettings.includeLegacyKern
      : true
  );

  useEffect(() => {
    try {
      setStorageItem(
        STORAGE_KEYS.EXPORT_SETTINGS,
        JSON.stringify({
          format: exportFormat,
          subsetMode: exportSubsetMode,
          subsetCustomText: exportSubsetCustomText,
          sizePreset: exportSizePreset,
          customScale: exportCustomScale,
          previewText: exportPreviewText,
          previewFontSize: exportPreviewFontSize,
          mergeOverlaps: exportMergeOverlaps,
          balanceSideBearings: exportBalanceSideBearings,
          webKitFallbackFormat: exportWebKitFallbackFormat,
          ttfTolerance: exportTtfTolerance,
          includeLegacyKern: exportIncludeLegacyKern,
        })
      );
    } catch {
      // ignore quota errors
    }
  }, [
    exportFormat,
    exportSubsetMode,
    exportSubsetCustomText,
    exportSizePreset,
    exportCustomScale,
    exportPreviewText,
    exportPreviewFontSize,
    exportMergeOverlaps,
    exportBalanceSideBearings,
    exportWebKitFallbackFormat,
    exportTtfTolerance,
    exportIncludeLegacyKern,
  ]);

  useEffect(() => {
    const syncExportSettings = (ev?: Event) => {
      const isResetAll =
        ev instanceof CustomEvent && Boolean((ev.detail as { resetAll?: boolean } | undefined)?.resetAll);
      const detail = (ev as CustomEvent<{ keys?: string[] }> | undefined)?.detail;
      if (!isResetAll && detail?.keys && !detail.keys.includes(STORAGE_KEYS.EXPORT_SETTINGS.primary)) {
        return;
      }
      try {
        const raw = getStorageItem(STORAGE_KEYS.EXPORT_SETTINGS);
        if (!raw) {
          if (isResetAll) {
            const isPixel = isEffectivePixelProject;
            setExportFormat('otf');
            setExportSubsetMode('all');
            setExportSubsetCustomText('');
            setExportSizePreset('raw');
            setExportCustomScale(1.0);
            setExportPreviewText('あいう 色は匂へど 漢字 123 ABC');
            setExportPreviewFontSize(28);
            setExportMergeOverlaps(!isPixel);
            setExportBalanceSideBearings(!isPixel);
            setExportWebKitFallbackFormat('ttf');
            setExportTtfTolerance(0.5);
            setExportIncludeLegacyKern(true);
          }
          return;
        }
        const parsed = parseJsonSafe(raw) as Record<string, unknown> | null;
        if (!parsed || typeof parsed !== 'object') return;
        if (
          parsed.format === 'ttf' ||
          parsed.format === 'otf' ||
          parsed.format === 'woff2' ||
          parsed.format === 'web_kit_zip'
        ) {
          setExportFormat(parsed.format);
        }
        if (isValidSubsetMode(parsed.subsetMode)) {
          setExportSubsetMode(parsed.subsetMode);
        }
        if (typeof parsed.subsetCustomText === 'string') {
          setExportSubsetCustomText(parsed.subsetCustomText);
        }
        if (parsed.sizePreset === 'raw' || parsed.sizePreset === 'standard_jp' || parsed.sizePreset === 'custom') {
          setExportSizePreset(parsed.sizePreset);
        }
        if (typeof parsed.customScale === 'number' && Number.isFinite(parsed.customScale)) {
          setExportCustomScale(Math.max(0.5, Math.min(3.0, parsed.customScale)));
        }
        if (typeof parsed.previewText === 'string') setExportPreviewText(parsed.previewText);
        if (typeof parsed.previewFontSize === 'number' && Number.isFinite(parsed.previewFontSize)) {
          setExportPreviewFontSize(Math.max(10, Math.min(96, parsed.previewFontSize)));
        }
        if (typeof parsed.mergeOverlaps === 'boolean') setExportMergeOverlaps(parsed.mergeOverlaps);
        if (typeof parsed.balanceSideBearings === 'boolean') setExportBalanceSideBearings(parsed.balanceSideBearings);
        if (parsed.webKitFallbackFormat === 'otf' || parsed.webKitFallbackFormat === 'ttf') {
          setExportWebKitFallbackFormat(parsed.webKitFallbackFormat);
        }
        if (typeof parsed.ttfTolerance === 'number' && Number.isFinite(parsed.ttfTolerance)) {
          setExportTtfTolerance(Math.max(0.1, Math.min(2.5, parsed.ttfTolerance)));
        }
        if (typeof parsed.includeLegacyKern === 'boolean') {
          setExportIncludeLegacyKern(parsed.includeLegacyKern);
        }
      } catch {
        // ignore invalid json
      }
    };
    window.addEventListener('fcs_local_prefs_changed', syncExportSettings);
    return () => window.removeEventListener('fcs_local_prefs_changed', syncExportSettings);
  }, [isEffectivePixelProject]);

  // The effective export scale (same logic as ExportModal): the
  // OpenType panel displays palt/vpal values scaled by it, so the
  // shown tightening matches the written GPOS values.
  const exportScaleFactor = isEffectivePixelProject
    ? 1.0
    : exportSizePreset === 'standard_jp'
      ? 1.35
      : exportSizePreset === 'raw'
        ? 1.0
        : exportCustomScale;

  const resetForProjectChange = useCallback((isPixel: boolean) => {
    setExportSizePreset('raw');
    setExportCustomScale(1.0);
    setExportMergeOverlaps(!isPixel);
    setExportBalanceSideBearings(!isPixel);
  }, []);

  return {
    exportFormat,
    setExportFormat,
    exportSubsetMode,
    setExportSubsetMode,
    exportSubsetCustomText,
    setExportSubsetCustomText,
    exportSizePreset,
    setExportSizePreset,
    exportCustomScale,
    setExportCustomScale,
    exportPreviewText,
    setExportPreviewText,
    exportPreviewFontSize,
    setExportPreviewFontSize,
    exportMergeOverlaps,
    setExportMergeOverlaps,
    exportBalanceSideBearings,
    setExportBalanceSideBearings,
    exportWebKitFallbackFormat,
    setExportWebKitFallbackFormat,
    exportTtfTolerance,
    setExportTtfTolerance,
    exportIncludeLegacyKern,
    setExportIncludeLegacyKern,
    exportScaleFactor,
    resetForProjectChange,
  };
}

export type ExportModalSettingsState = ReturnType<typeof useExportModalSettings>;
