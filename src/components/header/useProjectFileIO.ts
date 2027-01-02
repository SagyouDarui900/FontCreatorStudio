import React, { useEffect, useRef, useState } from 'react';
import { FontProject } from '../../types';
import { exportProjectJsonFile } from '../../utils/storageManager';
import { formatFontImportDroppedNotice } from './projectFileIO/fileIOHelpers';
import { useLocalFileSync } from './projectFileIO/useLocalFileSync';
import { useProjectJsonIO } from './projectFileIO/useProjectJsonIO';
import { useFontImportIO } from './projectFileIO/useFontImportIO';

export { formatFontImportDroppedNotice };

interface UseProjectFileIOProps {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onProjectReplaced?: () => void;
  commitHistory?: (targetUnicode?: number) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  commitProjectHistory?: () => void;
  onUpmScaled?: (oldUpm: number, newUpm: number) => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  onOpenExportModal?: () => void;
}

export function useProjectFileIO({
  project,
  setProject,
  onProjectReplaced,
  commitHistory,
  commitAtomicBatch,
  commitProjectHistory,
  onUpmScaled,
  onShowToast,
  onOpenExportModal,
}: UseProjectFileIOProps) {
  const [isConfirmingNew, setIsConfirmingNewState] = useState(false);
  const [newProjectName, setNewProjectName] = useState<string>('新規手書きフォント');

  const latestProjectRef = useRef<FontProject>(project);
  latestProjectRef.current = project;
  const isMountedRef = useRef<boolean>(true);
  const linkGenerationRef = useRef<number>(0);
  const ufoLoadGenerationRef = useRef<number>(0);
  const fontLoadGenerationRef = useRef<number>(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      linkGenerationRef.current += 1;
      ufoLoadGenerationRef.current += 1;
      fontLoadGenerationRef.current += 1;
    };
  }, []);

  const notify = (text: string, type: 'success' | 'info' | 'warning' | 'error' = 'info') => {
    if (onShowToast) {
      onShowToast(text, type);
    }
  };
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  const setIsConfirmingNew = (open: boolean) => {
    if (open) {
      setNewProjectName('新規手書きフォント');
    }
    setIsConfirmingNewState(open);
  };

  /**
   * Download the current project as a JSON backup file. Returns whether
   * the backup succeeded, so callers that reset the project afterwards
   * can abort instead of wiping the project when the download failed.
   */
  const handleSaveProjectJson = (): boolean => {
    try {
      const res = exportProjectJsonFile(latestProjectRef.current);
      if (res.success) {
        notify(`プロジェクトセーブデータ『${res.filename}』を保存しました`, 'success');
        return true;
      }
      notify('プロジェクトの保存に失敗しました', 'error');
      return false;
    } catch (err) {
      console.error('Failed to export project JSON:', err);
      notify('プロジェクトの保存に失敗しました', 'error');
      return false;
    }
  };

  const localSync = useLocalFileSync({
    projectUpdatedAt: project.updatedAt,
    latestProjectRef,
    isMountedRef,
    linkGenerationRef,
    notify,
    notifyRef,
    fallbackSaveJson: handleSaveProjectJson,
  });

  const projectJsonIO = useProjectJsonIO({
    setProject,
    onProjectReplaced,
    latestProjectRef,
    isMountedRef,
    linkGenerationRef,
    ufoLoadGenerationRef,
    fontLoadGenerationRef,
    pendingLinkedHandleRef: localSync.pendingLinkedHandleRef,
    resetLocalLink: localSync.resetLocalLink,
    activatePendingLinkedHandle: localSync.activatePendingLinkedHandle,
    setIsConfirmingNewState,
    handleSaveProjectJson,
    notify,
  });

  const fontImportIO = useFontImportIO({
    setProject,
    latestProjectRef,
    isMountedRef,
    fontLoadGenerationRef,
    commitHistory,
    commitAtomicBatch,
    commitProjectHistory,
    onUpmScaled,
    notify,
  });

  const handleExportTtf = () => {
    onOpenExportModal?.();
  };

  return {
    fileInputRef: fontImportIO.fileInputRef,
    projectInputRef: projectJsonIO.projectInputRef,
    isConfirmingNew,
    setIsConfirmingNew,
    newProjectName,
    setNewProjectName,
    pendingFontImport: fontImportIO.pendingFontImport,
    applyPendingFontImport: fontImportIO.applyPendingFontImport,
    cancelPendingFontImport: fontImportIO.cancelPendingFontImport,
    pendingTtcSelection: fontImportIO.pendingTtcSelection,
    selectTtcFace: fontImportIO.selectTtcFace,
    cancelTtcSelection: fontImportIO.cancelTtcSelection,
    pendingProjectLoad: projectJsonIO.pendingProjectLoad,
    applyPendingProjectLoad: projectJsonIO.applyPendingProjectLoad,
    cancelPendingProjectLoad: projectJsonIO.cancelPendingProjectLoad,
    handleNewProjectWithCustomName: projectJsonIO.handleNewProjectWithCustomName,
    handleBackupAndResetProject: projectJsonIO.handleBackupAndResetProject,
    handleSaveProjectJson,
    handleLoadProjectJson: projectJsonIO.handleLoadProjectJson,
    handleOpenLinkedLocalFile: projectJsonIO.handleOpenLinkedLocalFile,
    handleSaveToLocalFile: localSync.handleSaveToLocalFile,
    handleUnlinkLocalFile: localSync.handleUnlinkLocalFile,
    linkedLocalFileName: localSync.linkedLocalFileName,
    localFileAutoSync: localSync.localFileAutoSync,
    setLocalFileAutoSync: localSync.setLocalFileAutoSync,
    lastLocalSyncedAt: localSync.lastLocalSyncedAt,
    isLocalSyncing: localSync.isLocalSyncing,
    localSyncSupported: localSync.localSyncSupported,
    handleImportTtf: fontImportIO.handleImportTtf,
    handleExportTtf,
    notify,
  };
}
