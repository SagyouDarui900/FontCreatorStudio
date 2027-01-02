import { useState, useMemo, useEffect, useRef } from 'react';
import type { FontProject } from '../../types';
import {
  scanAutoKerningCandidates,
  type KerningScanCandidate,
} from '../../utils/autoKerningScanner';
import {
  type FontWorkerProgress,
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../workers/fontWorkerClient';

export type KerningScanFilter = 'all' | 'tight' | 'wide' | 'unregistered';

export interface UseKerningScanOptions {
  isOpen: boolean;
  isScanTabActive: boolean;
  project: FontProject;
  upm: number;
  emScale: number;
  effectiveKerningByCodePair: Map<string, number>;
  kerningPairs: Record<string, number>;
  notifyRef: React.MutableRefObject<
    (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void
  >;
}

/**
 * Manages optical auto-kerning candidate scanning (Web Worker with sync fallback),
 * scan parameter/filter state, cancellation, and default selection state.
 */
export function useKerningScan({
  isOpen,
  isScanTabActive,
  project,
  upm,
  emScale,
  effectiveKerningByCodePair,
  kerningPairs,
  notifyRef,
}: UseKerningScanOptions) {
  const [scanTargetGapPct, setScanTargetGapPct] = useState<number>(6);
  const [scanThresholdUnits, setScanThresholdUnits] = useState<number>(() =>
    Math.max(10, Math.round(20 * emScale))
  );
  const prevEmScaleRef = useRef(emScale);
  useEffect(() => {
    const prev = prevEmScaleRef.current;
    if (prev !== emScale && Number.isFinite(emScale) && emScale > 0 && prev > 0) {
      const ratio = emScale / prev;
      prevEmScaleRef.current = emScale;
      setScanThresholdUnits((curr) => Math.max(10, Math.round(curr * ratio)));
    } else {
      prevEmScaleRef.current = emScale;
    }
  }, [emScale]);
  const [scanFilter, setScanFilter] = useState<KerningScanFilter>('all');
  const [scanSelectedKeys, setScanSelectedKeys] = useState<Set<string>>(() => new Set());
  const [scanRefreshNonce, setScanRefreshNonce] = useState<number>(0);

  const [workerScanCandidates, setWorkerScanCandidates] = useState<KerningScanCandidate[]>([]);
  const [isAutoScanning, setIsAutoScanning] = useState<boolean>(false);
  const [autoScanProgress, setAutoScanProgress] = useState<FontWorkerProgress | null>(null);
  const autoScanAbortRef = useRef<AbortController | null>(null);

  const syncScanCandidates = useMemo<KerningScanCandidate[]>(() => {
    if (!isOpen || !isScanTabActive || isWebWorkerSupported()) return [];
    void scanRefreshNonce;
    return scanAutoKerningCandidates(
      project.glyphs || {},
      upm,
      effectiveKerningByCodePair,
      kerningPairs,
      {
        targetMinGapRatio: Math.max(0.01, Math.min(0.2, scanTargetGapPct / 100)),
        minSuggestedAbsUnits: scanThresholdUnits,
        includeAlreadyRegistered: true,
        ascender: project.metadata?.ascender,
        descender: project.metadata?.descender,
        pixelFontSettings: project.pixelFontSettings,
      }
    );
  }, [
    isOpen,
    isScanTabActive,
    scanRefreshNonce,
    project.glyphs,
    project.metadata?.ascender,
    project.metadata?.descender,
    project.pixelFontSettings,
    upm,
    effectiveKerningByCodePair,
    kerningPairs,
    scanTargetGapPct,
    scanThresholdUnits,
  ]);

  useEffect(() => {
    if (!isWebWorkerSupported()) return;
    if (!isOpen || !isScanTabActive) {
      autoScanAbortRef.current?.abort();
      autoScanAbortRef.current = null;
      setIsAutoScanning(false);
      setAutoScanProgress(null);
      return;
    }

    autoScanAbortRef.current?.abort();
    const controller = new AbortController();
    autoScanAbortRef.current = controller;
    setIsAutoScanning(true);
    setAutoScanProgress({ percent: 0, stage: '光学的カーニング候補をスキャン中...' });

    void runFontWorkerTask(
      'scanAutoKerning',
      {
        glyphs: project.glyphs || {},
        unitsPerEm: upm,
        effectiveKerningEntries: Array.from(effectiveKerningByCodePair.entries()),
        registeredPairKeys: kerningPairs,
        options: {
          targetMinGapRatio: Math.max(0.01, Math.min(0.2, scanTargetGapPct / 100)),
          minSuggestedAbsUnits: scanThresholdUnits,
          includeAlreadyRegistered: true,
          ascender: project.metadata?.ascender,
          descender: project.metadata?.descender,
          pixelFontSettings: project.pixelFontSettings,
        },
      },
      {
        signal: controller.signal,
        onProgress: (p) => setAutoScanProgress(p),
      }
    )
      .then((candidates) => {
        if (controller.signal.aborted) return;
        setWorkerScanCandidates(candidates);
      })
      .catch((err) => {
        if (err instanceof WorkerCancelledError) return;
        console.error('Auto kerning scan worker error:', err);
        if (!controller.signal.aborted) {
          try {
            const fallback = scanAutoKerningCandidates(
              project.glyphs || {},
              upm,
              effectiveKerningByCodePair,
              kerningPairs,
              {
                targetMinGapRatio: Math.max(0.01, Math.min(0.2, scanTargetGapPct / 100)),
                minSuggestedAbsUnits: scanThresholdUnits,
                includeAlreadyRegistered: true,
                ascender: project.metadata?.ascender,
                descender: project.metadata?.descender,
                pixelFontSettings: project.pixelFontSettings,
              }
            );
            setWorkerScanCandidates(fallback);
          } catch {
            setWorkerScanCandidates([]);
            notifyRef.current('光学的カーニング候補のスキャンに失敗しました', 'error');
          }
        }
      })
      .finally(() => {
        if (autoScanAbortRef.current === controller) {
          autoScanAbortRef.current = null;
          setIsAutoScanning(false);
          setAutoScanProgress(null);
        }
      });

    return () => {
      controller.abort();
      if (autoScanAbortRef.current === controller) {
        autoScanAbortRef.current = null;
      }
    };
  }, [
    isOpen,
    isScanTabActive,
    scanRefreshNonce,
    project.glyphs,
    project.metadata?.ascender,
    project.metadata?.descender,
    project.pixelFontSettings,
    upm,
    effectiveKerningByCodePair,
    kerningPairs,
    scanTargetGapPct,
    scanThresholdUnits,
    notifyRef,
  ]);

  const scanCandidates = isWebWorkerSupported() ? workerScanCandidates : syncScanCandidates;

  const filteredScanCandidates = useMemo(() => {
    return scanCandidates.filter((cand) => {
      if (scanFilter === 'tight') return cand.issue === 'collision' || cand.issue === 'too_tight';
      if (scanFilter === 'wide') return cand.issue === 'too_wide';
      if (scanFilter === 'unregistered') return !cand.isRegistered;
      return true;
    });
  }, [scanCandidates, scanFilter]);

  useEffect(() => {
    if (!isScanTabActive) return;
    setScanSelectedKeys(
      new Set(
        scanCandidates
          .filter((c) => !c.isRegistered || c.issue === 'collision')
          .map((c) => c.pairKey)
      )
    );
  }, [isScanTabActive, scanCandidates]);

  const abortScan = () => autoScanAbortRef.current?.abort();
  const refreshScan = () => setScanRefreshNonce((n) => n + 1);

  return {
    scanTargetGapPct,
    setScanTargetGapPct,
    scanThresholdUnits,
    setScanThresholdUnits,
    scanFilter,
    setScanFilter,
    scanSelectedKeys,
    setScanSelectedKeys,
    scanCandidates,
    filteredScanCandidates,
    isAutoScanning,
    autoScanProgress,
    abortScan,
    refreshScan,
  };
}
