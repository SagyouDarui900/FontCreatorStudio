import { FontProject } from '../types';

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
export function getStringSizeBytes(str: string): number {
  return new Blob([str]).size;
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
