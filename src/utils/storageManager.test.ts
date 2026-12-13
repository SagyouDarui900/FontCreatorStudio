// @vitest-environment jsdom
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import {
  clearNonEssentialCache,
  createLocalSnapshot,
  listNonEssentialCacheTargets,
  listSnapshots,
  NON_ESSENTIAL_CACHE_TARGETS,
  SNAPSHOT_DATA_PREFIX,
  SNAPSHOTS_INDEX_KEY,
} from './storageManager';
import { createDefaultProject } from './font/projectDefaults';

describe('clearNonEssentialCache targets (M21)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists the overlay (reference display) setting among its targets', () => {
    const labels = NON_ESSENTIAL_CACHE_TARGETS.map((t) => t.label);
    expect(labels).toContain('参照表示設定');
    expect(labels).toContain('ガイド補助設定');
    expect(labels).toContain('サブツールバー設定');
    expect(labels).toContain('パームリジェクション設定');
    expect(labels).toContain('サイドバー幅設定');
  });

  it('finds stored overlay settings and removes them on clear', () => {
    localStorage.setItem('fcs_glyph_overlay', JSON.stringify({ enabled: true }));
    localStorage.setItem('fcs_guide_assist_open', 'true');
    localStorage.setItem('fcs_unrelated_setting', 'keep-me');

    const found = listNonEssentialCacheTargets();
    expect(found.map((t) => t.key)).toContain('fcs_glyph_overlay');
    expect(found.find((t) => t.key === 'fcs_glyph_overlay')?.label).toBe('参照表示設定');

    const res = clearNonEssentialCache();
    expect(res.success).toBe(true);
    expect(res.clearedKeys).toContain('fcs_glyph_overlay');
    expect(localStorage.getItem('fcs_glyph_overlay')).toBeNull();
    expect(localStorage.getItem('fcs_unrelated_setting')).toBe('keep-me');
  });
});

describe('createLocalSnapshot quota handling', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('evicts oldest auto snapshots to make room when QuotaExceededError occurs and preserves manual snapshots', () => {
    const project = createDefaultProject();
    project.name = 'QuotaRecoveryFont';

    const autoOldRes = createLocalSnapshot(project, 'auto', 'old-auto');
    expect(autoOldRes.success).toBe(true);

    const manualRes = createLocalSnapshot(project, 'manual', 'keep-manual');
    expect(manualRes.success).toBe(true);

    const oldAutoKey = `${SNAPSHOT_DATA_PREFIX}${autoOldRes.snapshot!.id}`;
    const originalSetItem = Storage.prototype.setItem;
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string
    ) {
      if (key.startsWith(SNAPSHOT_DATA_PREFIX) && localStorage.getItem(oldAutoKey) !== null) {
        const err = new DOMException('Quota exceeded', 'QuotaExceededError');
        throw err;
      }
      return originalSetItem.call(this, key, value);
    });

    const newRes = createLocalSnapshot(project, 'auto', 'new-auto');
    expect(newRes.success).toBe(true);
    expect(errorSpy).not.toHaveBeenCalled();

    const listed = listSnapshots();
    expect(listed.some((s) => s.id === autoOldRes.snapshot!.id)).toBe(false);
    expect(listed.some((s) => s.id === manualRes.snapshot!.id)).toBe(true);
    expect(listed.some((s) => s.id === newRes.snapshot!.id)).toBe(true);
  });

  it('restores auto snapshots and returns isQuotaExceeded without calling console.error when quota remains full', () => {
    const project = createDefaultProject();
    project.name = 'QuotaFullFont';

    const existingAuto = createLocalSnapshot(project, 'auto', 'existing-auto');
    expect(existingAuto.success).toBe(true);
    const existingAutoKey = `${SNAPSHOT_DATA_PREFIX}${existingAuto.snapshot!.id}`;

    const originalSetItem = Storage.prototype.setItem;
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string
    ) {
      // Allow restoring the existing auto snapshot key, block creating any brand new snapshot key
      if (key.startsWith(SNAPSHOT_DATA_PREFIX) && key !== existingAutoKey) {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      }
      return originalSetItem.call(this, key, value);
    });

    const failedRes = createLocalSnapshot(project, 'auto', 'blocked-auto');
    expect(failedRes.success).toBe(false);
    expect(failedRes.isQuotaExceeded).toBe(true);
    expect(failedRes.error).toContain('容量上限');
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();

    // Existing auto snapshot was restored when eviction couldn't free enough room
    expect(localStorage.getItem(existingAutoKey)).not.toBeNull();
    const indexRaw = localStorage.getItem(SNAPSHOTS_INDEX_KEY);
    expect(indexRaw).toContain(existingAuto.snapshot!.id);
  });
});

