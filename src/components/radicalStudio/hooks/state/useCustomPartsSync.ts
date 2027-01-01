import { useState, useCallback, useEffect, useRef } from 'react';
import { CustomPart, PathContour } from '../../../../types';
import {
  loadCustomParts,
  saveCustomParts,
  readInitialCustomParts,
  isCustomPartsInitialized,
} from '../../../../utils/customPartsStorage';
import { dispatchComponentSourceUpdated } from '../../../../utils/componentRefs';
import type { ToastAction } from '../../../../components/Toast';
import { CUSTOM_PARTS_STORAGE_KEY } from '../../types';

export type DeletedPartEntry = {
  part: CustomPart;
  index: number;
  timer: ReturnType<typeof setTimeout>;
};

export function useCustomPartsSync(
  notify: (
    text: string,
    type?: 'success' | 'info' | 'warning' | 'error',
    action?: ToastAction
  ) => void
) {
  // Custom parts library loaded from storage (IndexedDB, with migration from LocalStorage)
  const [parts, setParts] = useState<CustomPart[]>(() =>
    readInitialCustomParts(CUSTOM_PARTS_STORAGE_KEY)
  );

  const [selectedPartId, setSelectedPartId] = useState<string>(() => parts[0]?.id || '');
  const selectedPartIdRef = useRef<string>(selectedPartId);
  selectedPartIdRef.current = selectedPartId;

  // 最新の parts を常に参照するための ref（遅延保存と閉じる時の即時保存で使う）
  const partsRef = useRef<CustomPart[]>(parts);
  const lastSavedStudioJsonRef = useRef<string>('');
  // Track the JSON already queued/attempted by the debounce effect so a failed
  // save does not spin in a tight loop, while still letting manual flush retry.
  const lastScheduledJsonRef = useRef<string>('');
  const lastSavedPartsRef = useRef<CustomPart[] | null>(null);
  const lastScheduledPartsRef = useRef<CustomPart[] | null>(null);
  // 初回読み込みが終わるまで保存を行わないためのフラグ。
  // 読み込み前に既定パーツで IndexedDB を上書きしないようにする。
  const initialLoadDoneRef = useRef<boolean>(false);
  const [initialLoadDone, setInitialLoadDone] = useState<boolean>(false);
  const selfDispatchDepthRef = useRef<number>(0);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveInFlightRef = useRef<boolean>(false);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const saveQueueDepthRef = useRef<number>(0);
  const pendingSaveRef = useRef<boolean>(false);
  const deletedPartsMapRef = useRef<Map<string, DeletedPartEntry>>(new Map());

  useEffect(() => {
    partsRef.current = parts;
  }, [parts]);

  // Track contours signatures so edits persisted from RadicalStudioModal
  // notify dependent glyphs linked via GlyphComponentRef.
  // Cache serialized signatures per contours array reference to avoid re-stringifying unchanged parts.
  const lastEmittedContoursSigRef = useRef<Record<string, string>>({});
  const contoursSigCacheRef = useRef<WeakMap<PathContour[], string>>(new WeakMap());

  const getContoursSignature = useCallback((contours: PathContour[] | undefined): string => {
    if (!contours || contours.length === 0) return '[]';
    const cached = contoursSigCacheRef.current.get(contours);
    if (cached !== undefined) return cached;
    const sig = JSON.stringify(contours);
    contoursSigCacheRef.current.set(contours, sig);
    return sig;
  }, []);

  const seedContoursSignatures = useCallback(
    (list: CustomPart[]) => {
      const map: Record<string, string> = {};
      for (const p of list) {
        map[p.id] = getContoursSignature(p.contours);
      }
      lastEmittedContoursSigRef.current = map;
    },
    [getContoursSignature]
  );

  const emitChangedPartUpdates = useCallback(
    (nextParts: CustomPart[]) => {
      const prevMap = lastEmittedContoursSigRef.current;
      const nextMap: Record<string, string> = {};
      for (const part of nextParts) {
        const sig = getContoursSignature(part.contours);
        nextMap[part.id] = sig;
        const prevSig = prevMap[part.id];
        if (prevSig !== undefined && prevSig !== sig && part.contours && part.contours.length > 0) {
          dispatchComponentSourceUpdated({
            sourceType: 'customPart',
            sourceId: part.id,
            contours: part.contours,
            name: part.name,
          });
        }
      }
      lastEmittedContoursSigRef.current = nextMap;
    },
    [getContoursSignature]
  );
  const emitChangedPartUpdatesRef = useRef(emitChangedPartUpdates);
  emitChangedPartUpdatesRef.current = emitChangedPartUpdates;

  // Load custom parts from IndexedDB (with migration from LocalStorage-only data)
  const loadPartsFromStorage = useCallback(async () => {
    try {
      const loaded = await loadCustomParts();
      if (saveTimerRef.current !== null || saveInFlightRef.current || pendingSaveRef.current) {
        // 未保存の編集がある場合は読み込みで上書きしない。
        // 遅延保存が完了すれば保存成功時にイベントが届き、改めて読み込む。
        return;
      }
      if (Array.isArray(loaded) && loaded.length > 0) {
        const loadedJson = JSON.stringify(loaded);
        lastSavedStudioJsonRef.current = loadedJson;
        lastScheduledJsonRef.current = loadedJson;
        lastSavedPartsRef.current = loaded;
        lastScheduledPartsRef.current = loaded;
        seedContoursSignatures(loaded);
        setParts(loaded);
        setSelectedPartId((curr) =>
          loaded.some((p) => p.id === curr) ? curr : loaded[0]?.id || ''
        );
      } else if (isCustomPartsInitialized()) {
        // ユーザーが全件削除した状態。既定パーツを復元しない。
        const emptyParts: CustomPart[] = [];
        lastSavedStudioJsonRef.current = '[]';
        lastScheduledJsonRef.current = '[]';
        lastSavedPartsRef.current = emptyParts;
        lastScheduledPartsRef.current = emptyParts;
        lastEmittedContoursSigRef.current = {};
        setParts(emptyParts);
        setSelectedPartId('');
      } else {
        // 初回起動。現在の表示内容（既定パーツ）を保存済みとみなし、
        // 読み込み直後の不要な書き戻しを行わない。
        const initialJson = JSON.stringify(partsRef.current);
        lastSavedStudioJsonRef.current = initialJson;
        lastScheduledJsonRef.current = initialJson;
        lastSavedPartsRef.current = partsRef.current;
        lastScheduledPartsRef.current = partsRef.current;
        seedContoursSignatures(partsRef.current);
      }
    } catch {
      // ignore
    } finally {
      initialLoadDoneRef.current = true;
      setInitialLoadDone(true);
    }
  }, [seedContoursSignatures]);

  useEffect(() => {
    loadPartsFromStorage();
  }, [loadPartsFromStorage]);

  // Reload when custom parts change elsewhere (drawer, canvas toolbar)
  useEffect(() => {
    const handleSync = (event: Event) => {
      if (event.type === 'font_custom_parts_updated' && selfDispatchDepthRef.current > 0) {
        return;
      }
      loadPartsFromStorage();
    };
    window.addEventListener('font_custom_parts_updated', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('font_custom_parts_updated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [loadPartsFromStorage]);

  const persistParts = useCallback(
    async (nextParts: CustomPart[]) => {
      const nextJson = JSON.stringify(nextParts);
      saveQueueDepthRef.current += 1;
      saveInFlightRef.current = true;
      const run = async () => {
        try {
          selfDispatchDepthRef.current += 1;
          let result;
          try {
            result = await saveCustomParts(nextParts);
          } finally {
            selfDispatchDepthRef.current = Math.max(0, selfDispatchDepthRef.current - 1);
          }
          if (result.ok) {
            lastSavedStudioJsonRef.current = nextJson;
            lastScheduledJsonRef.current = nextJson;
            lastSavedPartsRef.current = nextParts;
            lastScheduledPartsRef.current = nextParts;
            emitChangedPartUpdates(nextParts);
            if (result.fallbackSavedCount > 0) {
              notify('カスタムパーツをブラウザ保存に退避しました', 'warning');
            }
          } else {
            // Keep pendingSaveRef true so closing or manual flush (Ctrl+S) retries.
            pendingSaveRef.current = true;
            notify(
              `カスタムパーツの保存に失敗しました（${result.fallbackDroppedCount}件を保存できませんでした）`,
              'error'
            );
          }
        } finally {
          saveQueueDepthRef.current = Math.max(0, saveQueueDepthRef.current - 1);
          if (saveQueueDepthRef.current === 0) {
            saveInFlightRef.current = false;
          }
        }
      };
      const queued = saveQueueRef.current.then(run, run);
      saveQueueRef.current = queued;
      await queued;
    },
    [notify, emitChangedPartUpdates]
  );

  // Persist parts to IndexedDB with debouncing to avoid disk I/O and synchronous JSON.stringify on rapid edits
  useEffect(() => {
    if (!initialLoadDoneRef.current) return;
    if (parts === lastSavedPartsRef.current || parts === lastScheduledPartsRef.current) return;
    pendingSaveRef.current = true;
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      const current = partsRef.current;
      if (current === lastSavedPartsRef.current || current === lastScheduledPartsRef.current) {
        pendingSaveRef.current = false;
        return;
      }
      const json = JSON.stringify(current);
      if (json === lastSavedStudioJsonRef.current || json === lastScheduledJsonRef.current) {
        lastSavedPartsRef.current = current;
        lastScheduledPartsRef.current = current;
        pendingSaveRef.current = false;
        return;
      }
      lastScheduledJsonRef.current = json;
      lastScheduledPartsRef.current = current;
      pendingSaveRef.current = false;
      void persistParts(current);
    }, 500);
    return () => {
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [parts, persistParts]);

  // Save immediately, cancelling any pending debounced save.
  // Called when the modal closes or on Ctrl+S.
  const flushSaveParts = useCallback(async (force: boolean = false) => {
    if (!initialLoadDoneRef.current) return;
    const current = partsRef.current;
    const currentJson = JSON.stringify(current);
    const hasPending =
      pendingSaveRef.current ||
      saveTimerRef.current !== null ||
      (force && currentJson !== lastSavedStudioJsonRef.current);
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!hasPending) return;
    pendingSaveRef.current = false;
    lastScheduledJsonRef.current = currentJson;
    await persistParts(current);
  }, [persistParts]);

  useEffect(() => {
    const deletedPartsMap = deletedPartsMapRef.current;
    return () => {
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      deletedPartsMap.forEach((entry) => {
        clearTimeout(entry.timer);
      });
      deletedPartsMap.clear();
      // アンマウント時に未送信の変更が残っていれば即座に保存する
      if (initialLoadDoneRef.current && pendingSaveRef.current) {
        pendingSaveRef.current = false;
        const snapshot = partsRef.current;
        const runUnmountSave = async () => {
          try {
            const result = await saveCustomParts(snapshot);
            if (result.ok) {
              emitChangedPartUpdatesRef.current(snapshot);
            }
          } catch {
            // ignore unmount save errors
          }
        };
        saveQueueRef.current = saveQueueRef.current.then(runUnmountSave, runUnmountSave);
      }
    };
  }, []);

  return {
    parts,
    setParts,
    selectedPartId,
    setSelectedPartId,
    partsRef,
    selectedPartIdRef,
    deletedPartsMapRef,
    flushSaveParts,
    initialLoadDone,
  };
}
