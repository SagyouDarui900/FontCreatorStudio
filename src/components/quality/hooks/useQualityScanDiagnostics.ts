import React, { useCallback, useEffect, useRef } from 'react';
import { FontProject } from '../../../types';
import { checkFontQuality } from '../../../utils/quality';
import { runProjectDiagnostics, DiagnosticScope } from '../../../utils/projectDiagnostics';
import { QualityState } from './useQualityState';
import {
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../../workers/fontWorkerClient';

export interface UseQualityScanDiagnosticsOptions {
  isOpen: boolean;
  mountedRef: React.MutableRefObject<boolean>;
  isOpenRef: React.MutableRefObject<boolean>;
  projectRef: React.MutableRefObject<FontProject>;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  state: QualityState;
}

export function useQualityScanDiagnostics({
  isOpen,
  mountedRef,
  isOpenRef,
  projectRef,
  notify,
  state,
}: UseQualityScanDiagnosticsOptions) {
  const {
    setIsScanning,
    setScanProgress,
    setReport,
    setIsDiagScanning,
    setDiagReport,
    diagScope,
  } = state;

  const scanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scanGenerationRef = useRef(0);
  const scanAbortRef = useRef<AbortController | null>(null);
  const diagTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const diagGenerationRef = useRef(0);
  const diagAbortRef = useRef<AbortController | null>(null);

  const cancelPendingScan = useCallback(() => {
    scanGenerationRef.current++;
    if (scanTimerRef.current) {
      clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    scanAbortRef.current?.abort();
    scanAbortRef.current = null;
    setIsScanning(false);
    setScanProgress(null);
  }, [setIsScanning, setScanProgress]);

  useEffect(() => {
    return () => {
      if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
        scanTimerRef.current = null;
      }
      if (diagTimerRef.current) {
        clearTimeout(diagTimerRef.current);
        diagTimerRef.current = null;
      }
      scanAbortRef.current?.abort();
      scanAbortRef.current = null;
      diagAbortRef.current?.abort();
      diagAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      scanGenerationRef.current++;
      diagGenerationRef.current++;
      if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
        scanTimerRef.current = null;
      }
      if (diagTimerRef.current) {
        clearTimeout(diagTimerRef.current);
        diagTimerRef.current = null;
      }
      scanAbortRef.current?.abort();
      scanAbortRef.current = null;
      diagAbortRef.current?.abort();
      diagAbortRef.current = null;
      setIsScanning(false);
      setScanProgress(null);
      setIsDiagScanning(false);
    }
  }, [isOpen, setIsScanning, setScanProgress, setIsDiagScanning]);

  // Run or refresh quality scan
  const runScan = useCallback(
    (targetProject?: FontProject) => {
      if (!isOpenRef.current) return;
      if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
        scanTimerRef.current = null;
      }
      scanAbortRef.current?.abort();
      scanAbortRef.current = null;
      const generation = ++scanGenerationRef.current;
      setIsScanning(true);
      setScanProgress(isWebWorkerSupported() ? { percent: 0, stage: '品質チェックを準備中...' } : null);
      const proj = targetProject || projectRef.current;
      scanTimerRef.current = setTimeout(() => {
        scanTimerRef.current = null;
        if (!mountedRef.current || !isOpenRef.current) return;
        if (generation !== scanGenerationRef.current) return;

        if (isWebWorkerSupported()) {
          const controller = new AbortController();
          scanAbortRef.current = controller;
          void runFontWorkerTask(
            'qualityCheck',
            { project: proj },
            {
              signal: controller.signal,
              onProgress: (p) => {
                if (mountedRef.current && isOpenRef.current && generation === scanGenerationRef.current) {
                  setScanProgress(p);
                }
              },
            }
          )
            .then((rep) => {
              if (!mountedRef.current || !isOpenRef.current || generation !== scanGenerationRef.current) {
                return;
              }
              setReport(rep);
            })
            .catch((err) => {
              if (err instanceof WorkerCancelledError) return;
              console.error('Quality scan worker error:', err);
              if (mountedRef.current && isOpenRef.current && generation === scanGenerationRef.current) {
                try {
                  setReport(checkFontQuality(proj));
                } catch {
                  notify('品質チェックの実行中にエラーが発生しました', 'error');
                }
              }
            })
            .finally(() => {
              if (scanAbortRef.current === controller) {
                scanAbortRef.current = null;
              }
              if (mountedRef.current && generation === scanGenerationRef.current) {
                setIsScanning(false);
                setScanProgress(null);
              }
            });
          return;
        }

        const rep = checkFontQuality(proj);
        setReport(rep);
        setIsScanning(false);
      }, 50);
    },
    [isOpenRef, mountedRef, notify, projectRef, setIsScanning, setScanProgress, setReport]
  );

  // Run project diagnostics
  const runDiagnostics = useCallback(
    (scope?: DiagnosticScope, targetProject?: FontProject) => {
      if (!isOpenRef.current) return;
      if (diagTimerRef.current) {
        clearTimeout(diagTimerRef.current);
        diagTimerRef.current = null;
      }
      diagAbortRef.current?.abort();
      diagAbortRef.current = null;
      const generation = ++diagGenerationRef.current;
      setIsDiagScanning(true);
      const targetScope = scope || diagScope;
      const proj = targetProject || projectRef.current;
      diagTimerRef.current = setTimeout(() => {
        diagTimerRef.current = null;
        if (!mountedRef.current || !isOpenRef.current) return;
        if (generation !== diagGenerationRef.current) return;

        if (isWebWorkerSupported()) {
          const controller = new AbortController();
          diagAbortRef.current = controller;
          void runFontWorkerTask(
            'projectDiagnostics',
            {
              project: proj,
              scope: targetScope,
              includeCompletedInItems: true,
            },
            { signal: controller.signal }
          )
            .then((rep) => {
              if (!mountedRef.current || !isOpenRef.current || generation !== diagGenerationRef.current) {
                return;
              }
              setDiagReport(rep);
            })
            .catch((err) => {
              if (err instanceof WorkerCancelledError) return;
              console.error('Project diagnostics worker error:', err);
              if (mountedRef.current && isOpenRef.current && generation === diagGenerationRef.current) {
                try {
                  setDiagReport(
                    runProjectDiagnostics(proj, {
                      scope: targetScope,
                      includeCompletedInItems: true,
                    })
                  );
                } catch {
                  notify('診断の実行中にエラーが発生しました', 'error');
                }
              }
            })
            .finally(() => {
              if (diagAbortRef.current === controller) {
                diagAbortRef.current = null;
              }
              if (mountedRef.current && generation === diagGenerationRef.current) {
                setIsDiagScanning(false);
              }
            });
          return;
        }

        const rep = runProjectDiagnostics(proj, {
          scope: targetScope,
          includeCompletedInItems: true,
        });
        setDiagReport(rep);
        setIsDiagScanning(false);
      }, 40);
    },
    [diagScope, isOpenRef, mountedRef, notify, projectRef, setIsDiagScanning, setDiagReport]
  );

  return {
    runScan,
    cancelPendingScan,
    runDiagnostics,
  };
}
