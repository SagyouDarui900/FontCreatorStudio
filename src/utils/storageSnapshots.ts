import { FontProject } from '../types';
import { validateStoredFontProjectWithReport } from './font/validation';
import { isQuotaExceededError } from './indexedDBStorage';
import { parseJsonSafe } from './jsonSafety';
import {
  formatDateTime,
  getStringSizeBytes,
  normalizeValidatedProject,
  ProjectBackupSnapshot,
  RemovedDataCounts,
  SNAPSHOT_DATA_PREFIX,
  SNAPSHOTS_INDEX_KEY,
} from './storageCore';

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
