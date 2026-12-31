import {
  deleteCustomParts,
  LOCAL_STORAGE_KEY as CUSTOM_PARTS_LOCAL_KEY,
  CUSTOM_PARTS_INITIALIZED_KEY,
} from './customPartsStorage';
import { parseJsonSafe } from './jsonSafety';
import { STORAGE_KEYS } from './storageKeys';
import {
  BackupStatusInfo,
  ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES,
  getLastAutoSaveTimestamp,
  getLastBackupTimestamp,
  getStringSizeBytes,
  LOCAL_STORAGE_PROJECT_KEY,
  SNAPSHOT_DATA_PREFIX,
  SNAPSHOTS_INDEX_KEY,
  StorageItemDetail,
  StorageUsageBreakdown,
} from './storageCore';
import { listSnapshots } from './storageSnapshots';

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
