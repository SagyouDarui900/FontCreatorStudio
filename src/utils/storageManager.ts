export * from './indexedDBStorage';

export {
  ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES,
  estimateBrowserStorageQuota,
  formatBytes,
  formatDateTime,
  formatRelativeTime,
  formatRemovedDataNotice,
  getLastAutoSaveTimestamp,
  getLastBackupTimestamp,
  hasNonEmptyProjectData,
  LAST_AUTOSAVE_TIMESTAMP_KEY,
  LAST_BACKUP_TIMESTAMP_KEY,
  LOCAL_STORAGE_PROJECT_KEY,
  normalizeValidatedProject,
  setLastAutoSaveTimestamp,
  setLastBackupTimestamp,
  SNAPSHOT_DATA_PREFIX,
  SNAPSHOTS_INDEX_KEY,
  type BackupStatusInfo,
  type ProjectBackupSnapshot,
  type RemovedDataCounts,
  type StorageItemDetail,
  type StorageUsageBreakdown,
} from './storageCore';

export {
  clearAllSnapshots,
  createLocalSnapshot,
  deleteSnapshot,
  listSnapshots,
  loadProjectFromSnapshot,
  loadProjectFromSnapshotWithReport,
  preservePreRestoreSnapshot,
} from './storageSnapshots';

export {
  clearNonEssentialCache,
  deleteStorageBreakdownItem,
  getBackupStatusInfo,
  getStorageUsageBreakdown,
  listNonEssentialCacheTargets,
  NON_ESSENTIAL_CACHE_TARGETS,
} from './storageUsage';

export {
  downloadSnapshotJsonFile,
  exportGlyphJsonFile,
  exportProjectJsonFile,
  generateSaveFileName,
} from './storageExport';
