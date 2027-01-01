import { MutableRefObject, useEffect, useRef, useState } from 'react';
import type { FontProject } from '../../../types';
import {
  isFileSystemAccessSupported,
  LocalFileSyncHandle,
  pickLocalProjectSaveFile,
  writeProjectToLocalFile,
} from '../../../utils/localFileSync';
import type { NotifyFn } from './fileIOHelpers';

interface UseLocalFileSyncParams {
  projectUpdatedAt: number | undefined;
  latestProjectRef: MutableRefObject<FontProject>;
  isMountedRef: MutableRefObject<boolean>;
  linkGenerationRef: MutableRefObject<number>;
  notify: NotifyFn;
  notifyRef: MutableRefObject<NotifyFn>;
  fallbackSaveJson: () => boolean;
}

export function useLocalFileSync({
  projectUpdatedAt,
  latestProjectRef,
  isMountedRef,
  linkGenerationRef,
  notify,
  notifyRef,
  fallbackSaveJson,
}: UseLocalFileSyncParams) {
  const localFileHandleRef = useRef<LocalFileSyncHandle | null>(null);
  const pendingLinkedHandleRef = useRef<LocalFileSyncHandle | null>(null);
  const lastSyncedUpdatedAtRef = useRef<number | null>(null);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const activeManualSaveCountRef = useRef<number>(0);

  const [linkedLocalFileName, setLinkedLocalFileName] = useState<string | null>(null);
  const [localFileAutoSync, setLocalFileAutoSync] = useState<boolean>(false);
  const [lastLocalSyncedAt, setLastLocalSyncedAt] = useState<number | null>(null);
  const [isLocalSyncing, setIsLocalSyncing] = useState<boolean>(false);
  const localSyncSupported = isFileSystemAccessSupported();

  const enqueueLocalWrite = <T,>(task: () => Promise<T>): Promise<T> => {
    const run = writeQueueRef.current.then(task, task);
    writeQueueRef.current = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };

  const resetLocalLink = () => {
    localFileHandleRef.current = null;
    pendingLinkedHandleRef.current = null;
    lastSyncedUpdatedAtRef.current = null;
    setLinkedLocalFileName(null);
    setLocalFileAutoSync(false);
    setLastLocalSyncedAt(null);
  };

  const activatePendingLinkedHandle = (updatedAt?: number) => {
    // Always reset auto-sync when switching projects/handles so the user must re-confirm auto-overwrite
    setLocalFileAutoSync(false);
    if (pendingLinkedHandleRef.current) {
      localFileHandleRef.current = pendingLinkedHandleRef.current;
      setLinkedLocalFileName(pendingLinkedHandleRef.current.name);
      lastSyncedUpdatedAtRef.current = updatedAt ?? Date.now();
      setLastLocalSyncedAt(Date.now());
      pendingLinkedHandleRef.current = null;
    } else {
      localFileHandleRef.current = null;
      lastSyncedUpdatedAtRef.current = null;
      setLinkedLocalFileName(null);
      setLastLocalSyncedAt(null);
    }
  };

  const handleSaveToLocalFile = async (saveAs: boolean = false): Promise<boolean> => {
    if (!isFileSystemAccessSupported()) {
      return fallbackSaveJson();
    }
    const startGen = linkGenerationRef.current;
    activeManualSaveCountRef.current += 1;
    setIsLocalSyncing(true);
    try {
      let handle = saveAs ? null : localFileHandleRef.current;
      let pickedName: string | null = null;
      if (!handle) {
        const picked = await pickLocalProjectSaveFile(latestProjectRef.current);
        if ('cancelled' in picked && picked.cancelled) {
          return false;
        }
        if (!isMountedRef.current || linkGenerationRef.current !== startGen) {
          return false;
        }
        handle = picked.handle;
        pickedName = picked.name;
      }

      const targetHandle = handle;
      return await enqueueLocalWrite(async () => {
        if (!isMountedRef.current || linkGenerationRef.current !== startGen) {
          return false;
        }
        const latest = latestProjectRef.current;
        const writeRes = await writeProjectToLocalFile(targetHandle, latest);
        if (!isMountedRef.current || linkGenerationRef.current !== startGen) {
          return false;
        }
        if (writeRes.ok) {
          if (pickedName) {
            localFileHandleRef.current = targetHandle;
            setLinkedLocalFileName(pickedName);
          }
          lastSyncedUpdatedAtRef.current = latest.updatedAt ?? Date.now();
          setLastLocalSyncedAt(Date.now());
          notify(`ローカルファイル『${writeRes.filename}』に直接保存しました`, 'success');
          return true;
        }
        notify(writeRes.error || 'ローカルファイルへの保存に失敗しました', 'error');
        return false;
      });
    } catch (err) {
      if (isMountedRef.current && linkGenerationRef.current === startGen) {
        console.error('Failed to save to local file:', err);
        notify('ローカルファイルへの保存に失敗しました', 'error');
      }
      return false;
    } finally {
      activeManualSaveCountRef.current = Math.max(0, activeManualSaveCountRef.current - 1);
      if (isMountedRef.current && activeManualSaveCountRef.current === 0) {
        setIsLocalSyncing(false);
      }
    }
  };

  const handleUnlinkLocalFile = () => {
    linkGenerationRef.current += 1;
    localFileHandleRef.current = null;
    pendingLinkedHandleRef.current = null;
    lastSyncedUpdatedAtRef.current = null;
    setLinkedLocalFileName(null);
    setLocalFileAutoSync(false);
    setLastLocalSyncedAt(null);
    notify('ローカルファイルとの直接保存連携を解除しました', 'info');
  };

  useEffect(() => {
    if (!localFileAutoSync || !localFileHandleRef.current || !localSyncSupported) return;
    const currentUpdatedAt = projectUpdatedAt ?? 0;
    if (lastSyncedUpdatedAtRef.current === currentUpdatedAt) return;

    const timer = window.setTimeout(() => {
      const handle = localFileHandleRef.current;
      if (!handle) return;
      const scheduledGen = linkGenerationRef.current;
      void enqueueLocalWrite(async () => {
        if (!isMountedRef.current || linkGenerationRef.current !== scheduledGen) return;
        const activeHandle = localFileHandleRef.current;
        if (!activeHandle || activeHandle !== handle) return;
        const latest = latestProjectRef.current;
        const latestUpdatedAt = latest.updatedAt ?? 0;
        if (lastSyncedUpdatedAtRef.current === latestUpdatedAt) return;
        activeManualSaveCountRef.current += 1;
        setIsLocalSyncing(true);
        try {
          const res = await writeProjectToLocalFile(activeHandle, latest);
          if (!isMountedRef.current || linkGenerationRef.current !== scheduledGen) return;
          if (res.ok) {
            lastSyncedUpdatedAtRef.current = latest.updatedAt ?? Date.now();
            setLastLocalSyncedAt(Date.now());
          } else {
            setLocalFileAutoSync(false);
            notifyRef.current(
              `${res.error || 'ローカルファイルの自動同期保存に失敗しました'}。自動同期を一時停止しました。`,
              'warning'
            );
          }
        } catch {
          if (isMountedRef.current && linkGenerationRef.current === scheduledGen) {
            setLocalFileAutoSync(false);
            notifyRef.current('ローカルファイルの自動同期保存に失敗したため、自動同期を一時停止しました', 'warning');
          }
        } finally {
          activeManualSaveCountRef.current = Math.max(0, activeManualSaveCountRef.current - 1);
          if (isMountedRef.current && activeManualSaveCountRef.current === 0) {
            setIsLocalSyncing(false);
          }
        }
      });
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [
    localFileAutoSync,
    linkedLocalFileName,
    localSyncSupported,
    projectUpdatedAt,
    isMountedRef,
    latestProjectRef,
    linkGenerationRef,
    notifyRef,
  ]);

  return {
    pendingLinkedHandleRef,
    resetLocalLink,
    activatePendingLinkedHandle,
    handleSaveToLocalFile,
    handleUnlinkLocalFile,
    linkedLocalFileName,
    localFileAutoSync,
    setLocalFileAutoSync,
    lastLocalSyncedAt,
    isLocalSyncing,
    localSyncSupported,
  };
}
