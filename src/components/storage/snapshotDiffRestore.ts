import React from 'react';
import { FontProject, GlyphData } from '../../types';
import {
  ProjectBackupSnapshot,
  hasNonEmptyProjectData,
  loadProjectFromSnapshotWithReport,
  preservePreRestoreSnapshot,
  saveAutosaveBackupToIndexedDB,
} from '../../utils/storageManager';
import { scaleGlyphForUpm } from '../../utils/font/upmScaling';

export function loadSnapshotProject(
  id: string,
  snapshots: ProjectBackupSnapshot[]
): { project: FontProject | null; error?: string } {
  const snap = snapshots.find((s) => s.id === id);
  if (!snap) return { project: null, error: '選択したスナップショットが見つかりません' };
  const loaded = loadProjectFromSnapshotWithReport(snap.id);
  if (!loaded.project) return { project: null, error: 'スナップショットの読み込みに失敗しました' };
  return { project: loaded.project };
}

export function executeSelectiveRestoreFromBase(params: {
  baseProject: FontProject | null;
  currentProject: FontProject;
  selectedUnicodes: Set<number>;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  setSelectedUnicodes: React.Dispatch<React.SetStateAction<Set<number>>>;
  onRefresh: () => void;
  onShowToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}): void {
  const {
    baseProject,
    currentProject,
    selectedUnicodes,
    setProject,
    commitBatchHistory,
    setSelectedUnicodes,
    onRefresh,
    onShowToast,
  } = params;

  if (!baseProject || selectedUnicodes.size === 0) return;

  const srcUpm =
    typeof baseProject.metadata?.unitsPerEm === 'number' && baseProject.metadata.unitsPerEm > 0
      ? baseProject.metadata.unitsPerEm
      : 1000;
  const dstUpm =
    typeof currentProject.metadata?.unitsPerEm === 'number' && currentProject.metadata.unitsPerEm > 0
      ? currentProject.metadata.unitsPerEm
      : 1000;
  const needsScale = srcUpm !== dstUpm;
  const ratio = needsScale ? dstUpm / srcUpm : 1;

  const toRestore: Record<number, GlyphData> = {};
  const toDelete: number[] = [];
  const affectedUnicodes: number[] = [];
  let skippedLockedCount = 0;

  for (const unicode of selectedUnicodes) {
    if (currentProject.glyphs?.[unicode]?.locked) {
      skippedLockedCount++;
      continue;
    }
    const srcGlyph = baseProject.glyphs?.[unicode];
    if (srcGlyph) {
      const cloned = structuredClone(srcGlyph);
      toRestore[unicode] = needsScale ? scaleGlyphForUpm(cloned, ratio, srcUpm) : cloned;
      affectedUnicodes.push(unicode);
    } else if (currentProject.glyphs && unicode in currentProject.glyphs) {
      toDelete.push(unicode);
      affectedUnicodes.push(unicode);
    }
  }

  const restoredCount = Object.keys(toRestore).length;
  const deletedCount = toDelete.length;

  if (restoredCount === 0 && deletedCount === 0) {
    if (skippedLockedCount > 0) {
      onShowToast(`選択した${skippedLockedCount}字はロック保護されているため復元をスキップしました`, 'warning');
    }
    return;
  }

  if (hasNonEmptyProjectData(currentProject)) {
    const preserved = preservePreRestoreSnapshot(currentProject);
    if (!preserved) {
      void saveAutosaveBackupToIndexedDB(currentProject, '選択復元前');
      onShowToast(
        'ローカル容量上限のため復元前スナップショットを保存できませんでした（IndexedDBへの退避を試みました）',
        'warning'
      );
    }
  }

  commitBatchHistory?.(affectedUnicodes);

  setProject((prev) => {
    const nextGlyphs = { ...(prev.glyphs || {}) };
    for (const [k, glyph] of Object.entries(toRestore)) {
      const u = Number(k);
      if (nextGlyphs[u]?.locked) continue;
      nextGlyphs[u] = glyph;
    }
    for (const unicode of toDelete) {
      if (nextGlyphs[unicode]?.locked) continue;
      delete nextGlyphs[unicode];
    }
    return {
      ...prev,
      glyphs: nextGlyphs,
      updatedAt: Date.now(),
    };
  });

  setSelectedUnicodes(new Set());
  onRefresh();
  const parts: string[] = [];
  if (restoredCount > 0) parts.push(`${restoredCount}字を復元`);
  if (deletedCount > 0) parts.push(`${deletedCount}字を削除`);
  if (skippedLockedCount > 0) parts.push(`ロック保護により${skippedLockedCount}字をスキップ`);
  onShowToast(`選択した文字のみ反映しました（${parts.join('・')}）`, 'success');
}
