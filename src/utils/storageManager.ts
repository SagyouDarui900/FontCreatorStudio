import { FontProject } from '../types';
import { validateStoredFontProjectWithReport } from './font/validation';
import { deleteCustomParts, LOCAL_STORAGE_KEY as CUSTOM_PARTS_LOCAL_KEY, CUSTOM_PARTS_INITIALIZED_KEY } from './customPartsStorage';
import { isQuotaExceededError } from './indexedDBStorage';
import { parseJsonSafe } from './jsonSafety';
import { downloadBlob } from './download';
import { STORAGE_KEYS } from './storageKeys';
export * from './indexedDBStorage';

export const LOCAL_STORAGE_PROJECT_KEY = 'font_editor_project_data_v2';
export const LAST_BACKUP_TIMESTAMP_KEY = 'font_editor_last_backup_timestamp';
export const LAST_AUTOSAVE_TIMESTAMP_KEY = 'font_editor_last_autosave_timestamp';
export const SNAPSHOTS_INDEX_KEY = 'font_editor_snapshots_index_v1';
export const SNAPSHOT_DATA_PREFIX = 'font_editor_snapshot_data_';

// Estimated default localStorage limit across modern browsers (~5MB in UTF-16 bytes / UTF-8 chars)
export const ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES = 5 * 1024 * 1024; // 5 MB

export interface ProjectBackupSnapshot {
  id: string;
  name: string;
  familyName: string;
  timestamp: number;
  formattedDate: string;
  glyphCount: number;
  sizeBytes: number;
  type: 'manual' | 'auto';
  label?: string;
}

export interface StorageItemDetail {
  key: string;
  label: string;
  sizeBytes: number;
  category: 'project' | 'snapshots' | 'parts' | 'presets' | 'settings' | 'other';
  removable?: boolean;
}

export interface StorageUsageBreakdown {
  totalUsedBytes: number;
  estimatedLimitBytes: number;
  usedPercentage: number;
  projectBytes: number;
  snapshotsBytes: number;
  customPartsBytes: number;
  presetsBytes: number;
  settingsBytes: number;
  otherBytes: number;
  items: StorageItemDetail[];
  status: 'safe' | 'warning' | 'critical'; // < 65% safe, 65-85% warning, > 85% critical
}

export interface BackupStatusInfo {
  lastBackupTimestamp: number | null;
  lastAutoSaveTimestamp: number | null;
  lastSnapshotTimestamp: number | null;
  snapshotsCount: number;
  totalSnapshotsBytes: number;
  isBackupRecommended: boolean; // if no backup in > 3 days or storage > 70%
}

/**
 * Format bytes into human readable string (KB, MB)
 */
export function formatBytes(bytes: number, decimals: number = 2): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(Math.abs(bytes)) / Math.log(k));
  const safeI = Math.min(i, sizes.length - 1);
  return `${parseFloat((bytes / Math.pow(k, safeI)).toFixed(dm))} ${sizes[safeI]}`;
}

/**
 * Format timestamp into standard Japanese readable date/time
 */
export function formatDateTime(timestamp: number | null | undefined): string {
  if (!timestamp || isNaN(timestamp)) return '未記録';
  const d = new Date(timestamp);
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  const y = d.getFullYear();
  const m = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const h = pad(d.getHours());
  const min = pad(d.getMinutes());
  const s = pad(d.getSeconds());
  return `${y}/${m}/${day} ${h}:${min}:${s}`;
}

/**
 * Format timestamp into relative elapsed time
 */
export function formatRelativeTime(timestamp: number | null | undefined): string {
  if (!timestamp || isNaN(timestamp)) return '未実行';
  const now = Date.now();
  const diffMs = now - timestamp;
  if (diffMs < 0) return 'たった今';
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return `${diffSec}秒前`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}分前`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}時間前`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}日前`;
  return formatDateTime(timestamp).split(' ')[0];
}

/**
 * Calculate size in bytes of a string in localStorage
 */
function getStringSizeBytes(str: string): number {
  return new Blob([str]).size;
}

/**
 * Calculate full storage breakdown of localStorage
 */
export function getStorageUsageBreakdown(): StorageUsageBreakdown {
  let totalUsedBytes = 0;
  let projectBytes = 0;
  let snapshotsBytes = 0;
  let customPartsBytes = 0;
  let presetsBytes = 0;
  let settingsBytes = 0;
  let otherBytes = 0;
  const items: StorageItemDetail[] = [];

  const presetKeySet = new Set<string>([
    STORAGE_KEYS.USER_PEN_PRESETS.primary,
    STORAGE_KEYS.STICKY_BRUSH_CONFIGS.primary,
    STORAGE_KEYS.ACTIVE_PEN_PRESET.primary,
    STORAGE_KEYS.ACTIVE_PEN_PRESET_ID.primary,
    STORAGE_KEYS.BRUSH_STYLE.primary,
    STORAGE_KEYS.PEN_MODE.primary,
    STORAGE_KEYS.PEN_STROKE_WIDTH.primary,
    ...(STORAGE_KEYS.PEN_STROKE_WIDTH.legacy ?? []),
    STORAGE_KEYS.PEN_CAP_STYLE.primary,
    ...(STORAGE_KEYS.PEN_CAP_STYLE.legacy ?? []),
    STORAGE_KEYS.AUTO_SMOOTH_BRUSH.primary,
    STORAGE_KEYS.AUTO_UNION_BRUSH.primary,
    ...(STORAGE_KEYS.AUTO_UNION_BRUSH.legacy ?? []),
    STORAGE_KEYS.AUTO_RESOLVE_BRUSH_OVERLAP.primary,
    ...(STORAGE_KEYS.AUTO_RESOLVE_BRUSH_OVERLAP.legacy ?? []),
  ]);

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      const value = localStorage.getItem(key) || '';
      const sizeBytes = getStringSizeBytes(key) + getStringSizeBytes(value);
      totalUsedBytes += sizeBytes;

      let category: StorageItemDetail['category'] = 'other';
      let label = key;
      let removable = false;

      const isKnownAppSettingKey =
        key.startsWith('fcs_') ||
        key.startsWith('mojisaku_') ||
        key.startsWith('fontforge_') ||
        key.startsWith('font_editor_') ||
        key.startsWith('glyph_');

      if (key === LOCAL_STORAGE_PROJECT_KEY) {
        category = 'project';
        label = '現在の作業中フォントデータ';
        projectBytes += sizeBytes;
      } else if (key.startsWith(SNAPSHOT_DATA_PREFIX) || key === SNAPSHOTS_INDEX_KEY) {
        category = 'snapshots';
        label = key === SNAPSHOTS_INDEX_KEY ? 'スナップショット目録' : `スナップショット (${key.replace(SNAPSHOT_DATA_PREFIX, '')})`;
        snapshotsBytes += sizeBytes;
        removable = true;
      } else if (key === CUSTOM_PARTS_LOCAL_KEY || key === CUSTOM_PARTS_INITIALIZED_KEY) {
        category = 'parts';
        label =
          key === CUSTOM_PARTS_INITIALIZED_KEY
            ? 'カスタムパーツ初期化フラグ'
            : '部首・カスタムパーツライブラリ';
        customPartsBytes += sizeBytes;
        removable = key !== CUSTOM_PARTS_INITIALIZED_KEY;
      } else if (presetKeySet.has(key)) {
        category = 'presets';
        label = 'カスタムペン・ブラシ設定';
        presetsBytes += sizeBytes;
        removable = true;
      } else if (isKnownAppSettingKey) {
        category = 'settings';
        label = 'エディタ設定・UI環境設定';
        settingsBytes += sizeBytes;
        removable = true;
      } else {
        category = 'other';
        label = `その他キャッシュ (${key})`;
        otherBytes += sizeBytes;
        removable = false;
      }

      items.push({
        key,
        label,
        sizeBytes,
        category,
        removable,
      });
    }
  } catch (err) {
    console.warn('Error computing storage breakdown:', err);
  }

  // Sort items by size descending
  items.sort((a, b) => b.sizeBytes - a.sizeBytes);

  const usedPercentage = Math.min(100, Math.max(0, (totalUsedBytes / ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES) * 100));

  let status: StorageUsageBreakdown['status'] = 'safe';
  if (usedPercentage >= 85) {
    status = 'critical';
  } else if (usedPercentage >= 65) {
    status = 'warning';
  }

  return {
    totalUsedBytes,
    estimatedLimitBytes: ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES,
    usedPercentage,
    projectBytes,
    snapshotsBytes,
    customPartsBytes,
    presetsBytes,
    settingsBytes,
    otherBytes,
    items,
    status,
  };
}

/**
 * Get last successful backup export timestamp
 */
export function getLastBackupTimestamp(): number | null {
  try {
    const raw = localStorage.getItem(LAST_BACKUP_TIMESTAMP_KEY);
    if (raw) {
      const num = parseInt(raw, 10);
      if (!isNaN(num) && num > 0) return num;
    }
  } catch (error) {
    console.warn('Failed to read last backup timestamp:', error);
  }
  return null;
}

/**
 * Set last successful backup export timestamp
 */
export function setLastBackupTimestamp(timestamp: number = Date.now()): void {
  try {
    localStorage.setItem(LAST_BACKUP_TIMESTAMP_KEY, String(timestamp));
    window.dispatchEvent(new Event('storage'));
  } catch (error) {
    console.warn('Failed to persist last backup timestamp:', error);
  }
}

/**
 * Get last autosave timestamp
 */
export function getLastAutoSaveTimestamp(): number | null {
  try {
    const raw = localStorage.getItem(LAST_AUTOSAVE_TIMESTAMP_KEY);
    if (raw) {
      const num = parseInt(raw, 10);
      if (!isNaN(num) && num > 0) return num;
    }
  } catch (error) {
    console.warn('Failed to read last autosave timestamp:', error);
  }
  return null;
}

/**
 * Set last autosave timestamp
 */
export function setLastAutoSaveTimestamp(timestamp: number = Date.now()): void {
  try {
    localStorage.setItem(LAST_AUTOSAVE_TIMESTAMP_KEY, String(timestamp));
  } catch (error) {
    console.warn('Failed to persist last autosave timestamp:', error);
  }
}

/**
 * Get overall backup status and health recommendation
 */
export function getBackupStatusInfo(): BackupStatusInfo {
  const lastBackupTimestamp = getLastBackupTimestamp();
  const lastAutoSaveTimestamp = getLastAutoSaveTimestamp();
  const snapshots = listSnapshots();

  const lastSnapshotTimestamp = snapshots.length > 0 ? Math.max(...snapshots.map((s) => s.timestamp)) : null;
  const totalSnapshotsBytes = snapshots.reduce((acc, s) => acc + s.sizeBytes, 0);

  const breakdown = getStorageUsageBreakdown();

  const isOldBackup = !lastBackupTimestamp || Date.now() - lastBackupTimestamp > 3 * 24 * 60 * 60 * 1000;
  const isBackupRecommended = isOldBackup || breakdown.status !== 'safe';

  return {
    lastBackupTimestamp,
    lastAutoSaveTimestamp,
    lastSnapshotTimestamp,
    snapshotsCount: snapshots.length,
    totalSnapshotsBytes,
    isBackupRecommended,
  };
}

/**
 * List all saved local snapshots
 */
export function listSnapshots(): ProjectBackupSnapshot[] {
  try {
    const rawIndex = localStorage.getItem(SNAPSHOTS_INDEX_KEY);
    if (!rawIndex) return [];
    const index = parseJsonSafe(rawIndex) as ProjectBackupSnapshot[];
    if (!Array.isArray(index)) return [];

    // Filter to ensure only snapshots with existing data are listed
    return index
      .filter((s) => {
        const dataKey = `${SNAPSHOT_DATA_PREFIX}${s.id}`;
        return !!localStorage.getItem(dataKey);
      })
      .sort((a, b) => b.timestamp - a.timestamp);
  } catch (err) {
    console.warn('Failed to load snapshots index:', err);
    return [];
  }
}

/**
 * Save index of snapshots.
 * Returns false when the write fails (1-10) so callers can report the
 * failure instead of treating the snapshot as created.
 */
function saveSnapshotsIndex(snapshots: ProjectBackupSnapshot[]): boolean {
  try {
    localStorage.setItem(SNAPSHOTS_INDEX_KEY, JSON.stringify(snapshots));
    return true;
  } catch (err) {
    console.warn('Failed to save snapshots index:', err);
    return false;
  }
}

/**
 * Counts of invalid data removed while validating a stored project.
 * The validation step (validation.ts) reports these in its `removed`
 * field; this type mirrors that shape.
 */
export interface RemovedDataCounts {
  glyphs: number;
  nodes: number;
  contours: number;
  replacedAdvanceWidth: number;
  replacedLsb: number;
  removedPixelData: number;
  replacedMetadata: number;
  droppedKerning: number;
}

function readRemovedCounts(value: unknown): RemovedDataCounts | null {
  if (!value || typeof value !== 'object') return null;
  const removed = (value as Record<string, unknown>).removed;
  if (!removed || typeof removed !== 'object') return null;
  const record = removed as Record<string, unknown>;
  const num = (key: string): number => {
    const v = record[key];
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  };
  const counts: RemovedDataCounts = {
    glyphs: num('glyphs'),
    nodes: num('nodes'),
    contours: num('contours'),
    replacedAdvanceWidth: num('replacedAdvanceWidth'),
    replacedLsb: num('replacedLsb'),
    removedPixelData: num('removedPixelData'),
    replacedMetadata: num('replacedMetadata'),
    droppedKerning: num('droppedKerning'),
  };
  const total =
    counts.glyphs + counts.nodes + counts.contours + counts.replacedAdvanceWidth + counts.replacedLsb + counts.removedPixelData + counts.replacedMetadata + counts.droppedKerning;
  return total > 0 ? counts : null;
}

/**
 * Normalize a validation result into a project plus the removed-data
 * counts, tolerating both return shapes: a bare FontProject (from
 * validateStoredFontProject) and a { project, removed } report (from
 * validateStoredFontProjectWithReport). Returns project null when the
 * input is null or has no project. The validation warnings and the
 * labels of dropped glyphs are passed through as well: callers must
 * show them, otherwise replacements and drops stay silent.
 */
export function normalizeValidatedProject(validated: unknown): {
  project: FontProject | null;
  removed: RemovedDataCounts | null;
  warnings: string[];
  removedGlyphLabels: string[];
} {
  const empty = { project: null as FontProject | null, removed: null as RemovedDataCounts | null, warnings: [] as string[], removedGlyphLabels: [] as string[] };
  if (!validated || typeof validated !== 'object') {
    return empty;
  }
  const record = validated as Record<string, unknown>;
  const readWarnings = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  const readLabels = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  const nested = record.project;
  if (nested && typeof nested === 'object') {
    return {
      project: nested as FontProject,
      removed: readRemovedCounts(validated),
      warnings: readWarnings(record.warnings),
      removedGlyphLabels: readLabels(record.removedGlyphLabels),
    };
  }
  return {
    project: validated as FontProject,
    removed: readRemovedCounts(validated),
    warnings: readWarnings(record.warnings),
    removedGlyphLabels: readLabels(record.removedGlyphLabels),
  };
}

/**
 * Build a user-facing notice for removed invalid data, or null when
 * nothing was removed or replaced. Dropped glyphs are listed by
 * character so the user can tell what was lost; validation warnings
 * (metadata replacements, dropped kerning) are appended, capped so the
 * toast stays readable.
 */
export function formatRemovedDataNotice(
  removed: RemovedDataCounts | null,
  warnings: string[] = [],
  removedGlyphLabels: string[] = []
): string | null {
  const parts: string[] = [];
  if (removed) {
    if (removed.glyphs > 0) parts.push(`グリフ${removed.glyphs}件`);
    if (removed.contours > 0) parts.push(`輪郭${removed.contours}件`);
    if (removed.nodes > 0) parts.push(`ノード${removed.nodes}件`);
    if (removed.replacedAdvanceWidth > 0) parts.push(`送り幅の置換${removed.replacedAdvanceWidth}件`);
    if (removed.replacedLsb > 0) parts.push(`左サイドベアリングの置換${removed.replacedLsb}件`);
    if (removed.removedPixelData > 0) parts.push(`ピクセルデータ${removed.removedPixelData}件`);
    if (removed.replacedMetadata > 0) parts.push(`メタデータの置換${removed.replacedMetadata}件`);
    if (removed.droppedKerning > 0) parts.push(`カーニングの除外${removed.droppedKerning}件`);
  }
  if (removedGlyphLabels.length > 0) {
    const shown = removedGlyphLabels.slice(0, 8);
    const rest = removedGlyphLabels.length - shown.length;
    parts.push(`除外された文字「${shown.join('、')}」${rest > 0 ? `ほか${rest}文字` : ''}`);
  }
  if (parts.length === 0 && warnings.length === 0) return null;
  let notice =
    parts.length > 0 ? `復元時に無効なデータを除外しました（${parts.join('、')}）。` : '';
  if (warnings.length > 0) {
    const shownWarnings = warnings.slice(0, 3);
    const rest = warnings.length - shownWarnings.length;
    notice += `${notice ? ' ' : ''}${shownWarnings.join(' ')}${rest > 0 ? ` ほか${rest}件の注意があります。` : ''}`;
  }
  return notice;
}

function cleanupOrphanedSnapshotDataKeys(validIds: Set<string>): number {
  let removed = 0;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const storedKey = localStorage.key(i);
      if (!storedKey || !storedKey.startsWith(SNAPSHOT_DATA_PREFIX)) continue;
      const snapId = storedKey.slice(SNAPSHOT_DATA_PREFIX.length);
      if (!validIds.has(snapId)) {
        keysToRemove.push(storedKey);
      }
    }
    for (const storedKey of keysToRemove) {
      localStorage.removeItem(storedKey);
      removed++;
    }
  } catch {
    // Ignore storage enumeration failures during cleanup
  }
  return removed;
}

/**
 * Create a new local backup snapshot from project
 */
export function createLocalSnapshot(
  project: FontProject,
  type: 'manual' | 'auto' = 'manual',
  label?: string
): { success: boolean; error?: string; isQuotaExceeded?: boolean; snapshot?: ProjectBackupSnapshot } {
  try {
    const now = Date.now();
    const id = `snap_${now}_${Math.random().toString(36).substring(2, 7)}`;
    const familyName = project.metadata.familyName || project.name || '手書きフォント';
    const glyphCount = Object.keys(project.glyphs || {}).length;
    const jsonStr = JSON.stringify(project);
    const sizeBytes = getStringSizeBytes(jsonStr);

    const snapshot: ProjectBackupSnapshot = {
      id,
      name: project.name || familyName,
      familyName,
      timestamp: now,
      formattedDate: formatDateTime(now),
      glyphCount,
      sizeBytes,
      type,
      label: label || (type === 'manual' ? '手動スナップショット' : '自動定期スナップショット'),
    };

    const dataKey = `${SNAPSHOT_DATA_PREFIX}${id}`;
    const currentList = listSnapshots();

    const tryPersist = (
      existingList: ProjectBackupSnapshot[]
    ): { ok: true } | { ok: false; err: unknown } => {
      try {
        localStorage.setItem(dataKey, jsonStr);
        const updatedList = [snapshot, ...existingList.filter((s) => s.id !== id)];
        localStorage.setItem(SNAPSHOTS_INDEX_KEY, JSON.stringify(updatedList));
        return { ok: true };
      } catch (err) {
        try {
          localStorage.removeItem(dataKey);
        } catch (_) {}
        return { ok: false, err };
      }
    };

    let attempt = tryPersist(currentList);

    if (!attempt.ok && isQuotaExceededError(attempt.err)) {
      const validIds = new Set(currentList.map((s) => s.id));
      const orphansRemoved = cleanupOrphanedSnapshotDataKeys(validIds);
      if (orphansRemoved > 0) {
        attempt = tryPersist(currentList);
      }

      if (!attempt.ok && isQuotaExceededError(attempt.err)) {
        const autoOldestFirst = currentList
          .filter((s) => s.type === 'auto')
          .sort((a, b) => a.timestamp - b.timestamp);

        let workingList = [...currentList];
        const evicted: { snap: ProjectBackupSnapshot; key: string; raw: string | null }[] = [];

        for (const oldSnap of autoOldestFirst) {
          const oldKey = `${SNAPSHOT_DATA_PREFIX}${oldSnap.id}`;
          let raw: string | null = null;
          try {
            raw = localStorage.getItem(oldKey);
            localStorage.removeItem(oldKey);
          } catch {
            continue;
          }
          workingList = workingList.filter((s) => s.id !== oldSnap.id);
          saveSnapshotsIndex(workingList);
          evicted.push({ snap: oldSnap, key: oldKey, raw });

          attempt = tryPersist(workingList);
          if (attempt.ok || !isQuotaExceededError(attempt.err)) {
            break;
          }
        }

        // If evicting auto snapshots still did not make enough room, restore
        // them best-effort so existing auto backups are not lost needlessly.
        if (!attempt.ok && evicted.length > 0) {
          const restoredList = [...workingList];
          for (const item of [...evicted].reverse()) {
            if (item.raw !== null) {
              try {
                localStorage.setItem(item.key, item.raw);
                restoredList.push(item.snap);
              } catch {
                break;
              }
            }
          }
          if (restoredList.length !== workingList.length) {
            restoredList.sort((a, b) => b.timestamp - a.timestamp);
            saveSnapshotsIndex(restoredList);
          }
        }
      }
    }

    if (!attempt.ok) {
      const isQuota = isQuotaExceededError(attempt.err);
      if (isQuota) {
        console.warn('Local snapshot skipped due to browser storage quota:', attempt.err);
      } else {
        console.warn('Failed to create snapshot:', attempt.err);
      }
      return {
        success: false,
        isQuotaExceeded: isQuota,
        error: isQuota
          ? 'ブラウザの容量上限に達したため保存できませんでした。古いバックアップを削除するか、JSONファイルを直接ダウンロードしてください。'
          : 'スナップショットの作成に失敗しました。',
      };
    }

    window.dispatchEvent(new Event('storage'));
    return { success: true, snapshot };
  } catch (err: unknown) {
    const isQuota = isQuotaExceededError(err);
    if (isQuota) {
      console.warn('Local snapshot skipped due to browser storage quota:', err);
    } else {
      console.warn('Failed to create snapshot:', err);
    }
    return {
      success: false,
      isQuotaExceeded: isQuota,
      error: isQuota
        ? 'ブラウザの容量上限に達したため保存できませんでした。古いバックアップを削除するか、JSONファイルを直接ダウンロードしてください。'
        : 'スナップショットの作成に失敗しました。',
    };
  }
}

/**
 * Keep the raw (pre-sanitization) project as a local snapshot so data
 * dropped during validation is not lost when auto-save overwrites the
 * stored project with the sanitized one. Only call when validation
 * actually removed or replaced something. Returns false when the raw
 * data cannot be snapshotted; the restore itself still proceeds.
 */
export function preservePreRestoreSnapshot(rawProject: unknown): boolean {
  try {
    if (!rawProject || typeof rawProject !== 'object' || Array.isArray(rawProject)) return false;
    const res = createLocalSnapshot(
      rawProject as FontProject,
      'auto',
      '読み込み前のデータ（検証で除外された項目を含む）'
    );
    return res.success;
  } catch (err) {
    console.warn('Failed to preserve pre-restore snapshot:', err);
    return false;
  }
}

/**
 * Load project data from snapshot, also reporting invalid data removed
 * during validation (1-3).
 */
export function loadProjectFromSnapshotWithReport(snapshotId: string): {
  project: FontProject | null;
  removed: RemovedDataCounts | null;
  warnings: string[];
  removedGlyphLabels: string[];
} {
  try {
    const dataKey = `${SNAPSHOT_DATA_PREFIX}${snapshotId}`;
    const raw = localStorage.getItem(dataKey);
    if (!raw) return { project: null, removed: null, warnings: [], removedGlyphLabels: [] };
    const parsed = parseJsonSafe(raw);
    const normalized = normalizeValidatedProject(validateStoredFontProjectWithReport(parsed));
    if (!normalized.project) {
      console.warn('Snapshot project data failed validation and was rejected:', snapshotId);
      return { project: null, removed: null, warnings: [], removedGlyphLabels: [] };
    }
    return normalized;
  } catch (err) {
    console.error('Failed to parse snapshot project data:', err);
  }
  return { project: null, removed: null, warnings: [], removedGlyphLabels: [] };
}

/**
 * Load project data from snapshot
 */
export function loadProjectFromSnapshot(snapshotId: string): FontProject | null {
  return loadProjectFromSnapshotWithReport(snapshotId).project;
}

/**
 * Delete one storage-breakdown item, keeping the snapshot index and its
 * data keys consistent (1-12):
 * - deleting the snapshots index also deletes every snapshot data key;
 * - deleting a snapshot data key also removes that snapshot from the index.
 */
export function deleteStorageBreakdownItem(key: string): {
  success: boolean;
  freedBytes: number;
  removedKeys: string[];
} {
  try {
    const removedKeys: string[] = [];
    let freedBytes = 0;
    const removeKey = (targetKey: string): void => {
      const value = localStorage.getItem(targetKey);
      if (value === null) return;
      freedBytes += getStringSizeBytes(targetKey) + getStringSizeBytes(value);
      localStorage.removeItem(targetKey);
      removedKeys.push(targetKey);
    };

    if (key === SNAPSHOTS_INDEX_KEY) {
      // Collect data keys first: removing keys while iterating localStorage
      // would skip entries.
      const dataKeys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const storedKey = localStorage.key(i);
        if (storedKey && storedKey.startsWith(SNAPSHOT_DATA_PREFIX)) {
          dataKeys.push(storedKey);
        }
      }
      dataKeys.forEach(removeKey);
      removeKey(key);
    } else if (key.startsWith(SNAPSHOT_DATA_PREFIX)) {
      removeKey(key);
      const snapshotId = key.slice(SNAPSHOT_DATA_PREFIX.length);
      try {
        const rawIndex = localStorage.getItem(SNAPSHOTS_INDEX_KEY);
        if (rawIndex) {
          const parsed: unknown = parseJsonSafe(rawIndex);
          if (Array.isArray(parsed)) {
            const updated = parsed.filter((s: unknown) => {
              return !s || typeof s !== 'object' || (s as { id?: unknown }).id !== snapshotId;
            });
            if (updated.length !== parsed.length) {
              localStorage.setItem(SNAPSHOTS_INDEX_KEY, JSON.stringify(updated));
            }
          }
        }
      } catch (err) {
        console.warn('Failed to remove snapshot from index:', err);
      }
    } else {
      removeKey(key);
      if (key === CUSTOM_PARTS_LOCAL_KEY) {
        // The LocalStorage key holds only the fallback copy: the parts
        // themselves live in IndexedDB. Clear that store as well, or
        // the deleted parts would come back on the next load.
        void deleteCustomParts();
      }
    }

    window.dispatchEvent(new Event('storage'));
    return { success: true, freedBytes, removedKeys };
  } catch (err) {
    console.error('Failed to delete storage item:', err);
    return { success: false, freedBytes: 0, removedKeys: [] };
  }
}

/**
 * Delete a specific snapshot
 */
export function deleteSnapshot(snapshotId: string): { success: boolean; freedBytes: number } {
  try {
    const dataKey = `${SNAPSHOT_DATA_PREFIX}${snapshotId}`;
    const raw = localStorage.getItem(dataKey);
    const freedBytes = raw ? getStringSizeBytes(dataKey) + getStringSizeBytes(raw) : 0;
    localStorage.removeItem(dataKey);

    const currentList = listSnapshots();
    const updatedList = currentList.filter((s) => s.id !== snapshotId);
    saveSnapshotsIndex(updatedList);

    window.dispatchEvent(new Event('storage'));
    return { success: true, freedBytes };
  } catch (err) {
    console.error('Failed to delete snapshot:', err);
    return { success: false, freedBytes: 0 };
  }
}

/**
 * Clear all snapshots at once
 */
export function clearAllSnapshots(): { success: boolean; freedBytes: number; deletedCount: number } {
  try {
    const snapshots = listSnapshots();
    let freedBytes = 0;
    let deletedCount = 0;

    const removedKeys = new Set<string>();
    for (const snap of snapshots) {
      const dataKey = `${SNAPSHOT_DATA_PREFIX}${snap.id}`;
      const raw = localStorage.getItem(dataKey);
      if (raw !== null) {
        freedBytes += getStringSizeBytes(dataKey) + getStringSizeBytes(raw);
        localStorage.removeItem(dataKey);
        removedKeys.add(dataKey);
        deletedCount++;
      }
    }

    // Also clean up any orphaned snapshot data blobs missing from the index
    const orphanKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(SNAPSHOT_DATA_PREFIX) && !removedKeys.has(key)) {
        orphanKeys.push(key);
      }
    }
    for (const orphanKey of orphanKeys) {
      const raw = localStorage.getItem(orphanKey);
      if (raw !== null) {
        freedBytes += getStringSizeBytes(orphanKey) + getStringSizeBytes(raw);
        localStorage.removeItem(orphanKey);
        deletedCount++;
      }
    }

    const indexRaw = localStorage.getItem(SNAPSHOTS_INDEX_KEY);
    if (indexRaw) {
      freedBytes += getStringSizeBytes(SNAPSHOTS_INDEX_KEY) + getStringSizeBytes(indexRaw);
      localStorage.removeItem(SNAPSHOTS_INDEX_KEY);
    }

    window.dispatchEvent(new Event('storage'));
    return { success: true, freedBytes, deletedCount };
  } catch (err) {
    console.error('Failed to clear all snapshots:', err);
    return { success: false, freedBytes: 0, deletedCount: 0 };
  }
}

/**
 * キャッシュ整理の対象。いずれも localStorage に保存されたユーザー設定で、
 * 整理すると次回起動時に既定値に戻る。一時的なキャッシュではないため、
 * 実行前に確認ダイアログでこの一覧を示す。
 */
export const NON_ESSENTIAL_CACHE_TARGETS: { fragment: string; label: string }[] = [
  { fragment: 'guide_assist', label: 'ガイド補助設定' },
  { fragment: 'subtoolbar', label: 'サブツールバー設定' },
  { fragment: 'palm_rejection', label: 'パームリジェクション設定' },
  { fragment: 'overlay', label: '参照表示設定' },
  { fragment: 'sidebar_width', label: 'サイドバー幅設定' },
];

/** 現在 localStorage に保存されているキャッシュ整理の対象を返す。 */
export function listNonEssentialCacheTargets(): { key: string; label: string }[] {
  const found: { key: string; label: string }[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      const target = NON_ESSENTIAL_CACHE_TARGETS.find((t) => key.includes(t.fragment));
      if (target) found.push({ key, label: target.label });
    }
  } catch {
    // ignore storage read errors; the dialog falls back to the fixed list
  }
  return found;
}

/**
 * Clear non-essential editor caches to instantly free up space
 */
export function clearNonEssentialCache(): { success: boolean; freedBytes: number; clearedKeys: string[] } {
  let freedBytes = 0;
  const clearedKeys: string[] = [];

  const nonEssentialKeyFragments = NON_ESSENTIAL_CACHE_TARGETS.map((t) => t.fragment);

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;

      if (nonEssentialKeyFragments.some((frag) => key.includes(frag))) {
        keysToRemove.push(key);
      }
    }

    for (const key of keysToRemove) {
      const val = localStorage.getItem(key) || '';
      freedBytes += getStringSizeBytes(key) + getStringSizeBytes(val);
      localStorage.removeItem(key);
      clearedKeys.push(key);
    }

    window.dispatchEvent(new Event('storage'));
    return { success: true, freedBytes, clearedKeys };
  } catch (err) {
    console.error('Failed to clear cache:', err);
    return { success: false, freedBytes: 0, clearedKeys: [] };
  }
}

/**
 * Generate standard save data / backup filename according to format:
 * 年日付(バージョンとか)-プロジェクト名
 * e.g. 20260920(v1.0)-MyFont.fontproj.json
 */
function sanitizeFilenameSegment(value: string, replacement: string): string {
  return Array.from(value, (ch) =>
    ch.charCodeAt(0) <= 0x1f || '/\\?%*:|"<>'.includes(ch) ? replacement : ch
  )
    .join('')
    .replace(/[. ]+$/, '');
}

export function generateSaveFileName(
  projectName?: string,
  version?: string,
  extraSuffix?: string,
  extension: string = 'fontproj.json',
  dateInput: Date | number = new Date()
): string {
  const d = typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const dateStr = `${year}${month}${day}`;

  // Version normalization: ensure it is clean and formatted like "(v1.0)" or given version
  let rawVer = (version || '1.0').trim();
  // Remove outer parentheses if already present
  if (rawVer.startsWith('(') && rawVer.endsWith(')')) {
    rawVer = rawVer.slice(1, -1).trim();
  }
  let cleanVer = sanitizeFilenameSegment(rawVer, '');
  if (!cleanVer) {
    cleanVer = '1.0';
  }
  if (!cleanVer.startsWith('v') && !cleanVer.startsWith('V') && /^[0-9]/.test(cleanVer)) {
    cleanVer = `v${cleanVer}`;
  }

  // Safe project name
  const rawProjectName = (projectName || '手書きフォント').trim();
  const safeProject = sanitizeFilenameSegment(rawProjectName, '_') || '手書きフォント';

  // Suffix handling
  const cleanSuffix = extraSuffix ? sanitizeFilenameSegment(extraSuffix.trim(), '_') : '';
  const safeSuffix = cleanSuffix ? `_${cleanSuffix}` : '';

  return `${dateStr}(${cleanVer})-${safeProject}${safeSuffix}.${extension}`;
}

/**
 * Trigger download of project as a .fontproj.json file and record backup timestamp
 * Formatted as: 年日付(バージョンとか)-プロジェクト名.fontproj.json
 */
export function exportProjectJsonFile(
  project: FontProject,
  customFilename?: string,
  extraSuffix?: string
): { success: boolean; filename: string; sizeBytes: number } {
  try {
    const jsonStr = JSON.stringify(project);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const sizeBytes = blob.size;

    const projectName = customFilename || project.metadata?.familyName || project.name || '手書きフォント';
    const version = project.metadata?.version || (project as any).version || '1.0';
    const finalFilename = generateSaveFileName(projectName, version, extraSuffix, 'fontproj.json');

    downloadBlob(blob, finalFilename);

    // Update backup timestamp
    const now = Date.now();
    setLastBackupTimestamp(now);

    return { success: true, filename: finalFilename, sizeBytes };
  } catch (err) {
    console.error('Failed to export project JSON file:', err);
    return { success: false, filename: '', sizeBytes: 0 };
  }
}

/**
 * Download a snapshot directly as a JSON file
 * Formatted as: 年日付(バージョンとか)-プロジェクト名_snapshot.fontproj.json
 */
export function downloadSnapshotJsonFile(snapshot: ProjectBackupSnapshot): boolean {
  try {
    const project = loadProjectFromSnapshot(snapshot.id);
    if (!project) {
      console.warn('スナップショットデータの取得に失敗しました。');
      return false;
    }
    const projectName = snapshot.familyName || project.metadata?.familyName || project.name || '手書きフォント';
    const version = project.metadata?.version || '1.0';
    const finalFilename = generateSaveFileName(
      projectName,
      version,
      'snapshot',
      'fontproj.json',
      snapshot.timestamp || Date.now()
    );

    const jsonStr = JSON.stringify(project, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    downloadBlob(blob, finalFilename);

    setLastBackupTimestamp(Date.now());
    return true;
  } catch (err) {
    console.error('Failed to download snapshot:', err);
    return false;
  }
}

/**
 * Export a single glyph as an individual JSON backup file
 * Formatted as: 年日付(バージョンとか)-プロジェクト名_文字_U+XXXX.glyph.json
 */
export function exportGlyphJsonFile(
  glyph: any,
  unicode: number,
  char: string,
  projectName: string = '手書きフォント',
  version: string = '1.0'
): { success: boolean; filename: string; sizeBytes: number } {
  try {
    const data = {
      format: 'single-glyph-backup',
      version: 2,
      exportedAt: new Date().toISOString(),
      projectName,
      unicode,
      char,
      glyph: glyph || {
        unicode,
        char,
        advanceWidth: 1000,
        contours: [],
        strokes: [],
        anchors: [],
      },
    };

    const jsonStr = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const sizeBytes = blob.size;

    const hexCode = unicode.toString(16).toUpperCase().padStart(4, '0');
    const safeChar = sanitizeFilenameSegment(char || 'glyph', '_') || 'glyph';
    const finalFilename = generateSaveFileName(
      projectName,
      version,
      `${safeChar}_U+${hexCode}`,
      'glyph.json'
    );

    downloadBlob(blob, finalFilename);

    return { success: true, filename: finalFilename, sizeBytes };
  } catch (err) {
    console.error('Failed to export single glyph JSON:', err);
    return { success: false, filename: '', sizeBytes: 0 };
  }
}

/**
 * Returns true if the project contains any drawn glyphs, IVS variants, or kerning pairs
 * worth protecting before overwrite/reset.
 */
export function hasNonEmptyProjectData(project: FontProject | null | undefined): boolean {
  if (!project) return false;
  if (Object.keys(project.glyphs || {}).length > 0) return true;
  if (Object.keys(project.ivsVariants || {}).length > 0) return true;
  if (Object.keys(project.internalGlyphs || {}).length > 0) return true;
  if (Object.keys(project.kerning || {}).length > 0) return true;
  if ((project.kerningGroups?.length ?? 0) > 0) return true;
  if ((project.kerningClassPairs?.length ?? 0) > 0) return true;
  if ((project.masters?.length ?? 0) > 0) return true;
  const ot = project.openTypeFeatures;
  if (ot) {
    if ((ot.verticalWriting?.substitutions?.length ?? 0) > 0) return true;
    if ((ot.ligatures?.length ?? 0) > 0) return true;
    if ((ot.contextualAlternates?.length ?? 0) > 0) return true;
    if ((ot.stylisticSets?.length ?? 0) > 0) return true;
    if ((ot.customKerningPairs?.length ?? 0) > 0) return true;
    if ((ot.palt?.paltList?.length ?? 0) > 0) return true;
    if ((ot.palt?.vpalList?.length ?? 0) > 0) return true;
    if (typeof ot.customFeaSource === 'string' && ot.customFeaSource.trim().length > 0) return true;
  }
  return false;
}

/**
 * Query browser StorageManager quota/usage estimate (for IndexedDB + Cache Storage overview).
 */
export async function estimateBrowserStorageQuota(): Promise<{
  usageBytes: number;
  quotaBytes: number;
} | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
      return null;
    }
    const est = await navigator.storage.estimate();
    if (typeof est.usage === 'number' && typeof est.quota === 'number' && est.quota > 0) {
      return {
        usageBytes: est.usage,
        quotaBytes: est.quota,
      };
    }
    return null;
  } catch {
    return null;
  }
}
