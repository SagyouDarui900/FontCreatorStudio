// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import {
  clearNonEssentialCache,
  listNonEssentialCacheTargets,
  NON_ESSENTIAL_CACHE_TARGETS,
} from './storageManager';

describe('clearNonEssentialCache targets (M21)', () => {
  beforeEach(() => {
    localStorage.clear();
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
