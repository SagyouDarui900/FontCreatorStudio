import React, { useMemo, useState, useEffect } from 'react';
import { GitCompare, RotateCcw, CheckSquare, Square, AlertCircle } from 'lucide-react';
import { FontProject, GlyphData, ThemeClasses } from '../../types';
import {
  ProjectBackupSnapshot,
  formatDateTime,
  loadProjectFromSnapshotWithReport,
  preservePreRestoreSnapshot,
  saveAutosaveBackupToIndexedDB,
} from '../../utils/storageManager';
import { contoursToSvgPath } from '../../utils/path';
import { diffFontProjects, GlyphDiffEntry } from '../../utils/snapshotDiff';
import { scaleGlyphForUpm } from '../../utils/font/upmScaling';

interface SnapshotDiffPanelProps {
  currentProject: FontProject;
  snapshots: ProjectBackupSnapshot[];
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onProjectReplaced?: () => void;
  onRefresh: () => void;
  themeClasses: ThemeClasses;
  onShowToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

const CURRENT_ID = '__current__';

const GlyphMiniPreview: React.FC<{ glyph?: GlyphData; upm: number; className?: string }> = ({
  glyph,
  upm,
  className = '',
}) => {
  const pathD = useMemo(() => {
    if (!glyph?.contours?.length) return '';
    return contoursToSvgPath(glyph.contours);
  }, [glyph?.contours]);

  if (!pathD) {
    return (
      <div
        className={`w-12 h-12 rounded border border-dashed border-stone-300 dark:border-stone-700 flex items-center justify-center text-[9px] text-stone-400 shrink-0 ${className}`}
      >
        空
      </div>
    );
  }

  return (
    <svg
      viewBox={`0 0 ${upm} ${upm}`}
      className={`w-12 h-12 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 shrink-0 ${className}`}
      aria-hidden="true"
    >
      <path d={pathD} fill="currentColor" fillRule="nonzero" />
    </svg>
  );
};

export const SnapshotDiffPanel: React.FC<SnapshotDiffPanelProps> = ({
  currentProject,
  snapshots,
  setProject,
  onProjectReplaced,
  onRefresh,
  themeClasses,
  onShowToast,
}) => {
  const [baseId, setBaseId] = useState<string>(() => snapshots[0]?.id ?? CURRENT_ID);
  const [targetId, setTargetId] = useState<string>(CURRENT_ID);
  const [selectedUnicodes, setSelectedUnicodes] = useState<Set<number>>(new Set());
  const [kindFilter, setKindFilter] = useState<'all' | 'added' | 'removed' | 'modified'>('all');

  useEffect(() => {
    if (baseId !== CURRENT_ID && !snapshots.some((s) => s.id === baseId)) {
      setBaseId(snapshots[0]?.id ?? CURRENT_ID);
    }
    if (targetId !== CURRENT_ID && !snapshots.some((s) => s.id === targetId)) {
      setTargetId(CURRENT_ID);
    }
  }, [snapshots, baseId, targetId]);

  const resolveProject = (id: string): { project: FontProject | null; error?: string } => {
    if (id === CURRENT_ID) return { project: currentProject };
    const snap = snapshots.find((s) => s.id === id);
    if (!snap) return { project: null, error: '選択したスナップショットが見つかりません' };
    const loaded = loadProjectFromSnapshotWithReport(snap.id);
    if (!loaded.project) return { project: null, error: 'スナップショットの読み込みに失敗しました' };
    return { project: loaded.project };
  };

  const baseResolved = useMemo(() => resolveProject(baseId), [baseId, snapshots, currentProject]);
  const targetResolved = useMemo(() => resolveProject(targetId), [targetId, snapshots, currentProject]);

  const diff = useMemo(() => {
    if (!baseResolved.project || !targetResolved.project) return null;
    return diffFontProjects(baseResolved.project, targetResolved.project);
  }, [baseResolved.project, targetResolved.project]);

  useEffect(() => {
    setSelectedUnicodes(new Set());
  }, [baseId, targetId]);

  const filteredEntries = useMemo(() => {
    if (!diff) return [];
    if (kindFilter === 'all') return diff.entries;
    return diff.entries.filter((e) => e.kind === kindFilter);
  }, [diff, kindFilter]);

  const toggleUnicode = (u: number) => {
    setSelectedUnicodes((prev) => {
      const next = new Set(prev);
      if (next.has(u)) next.delete(u);
      else next.add(u);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    if (filteredEntries.length === 0) return;
    const allSelected = filteredEntries.every((e) => selectedUnicodes.has(e.unicode));
    if (allSelected) {
      setSelectedUnicodes((prev) => {
        const next = new Set(prev);
        for (const e of filteredEntries) next.delete(e.unicode);
        return next;
      });
    } else {
      setSelectedUnicodes((prev) => {
        const next = new Set(prev);
        for (const e of filteredEntries) next.add(e.unicode);
        return next;
      });
    }
  };

  const handleSelectiveRestoreFromBase = () => {
    if (!baseResolved.project || selectedUnicodes.size === 0) return;
    const baseProj = baseResolved.project;

    const preserved = preservePreRestoreSnapshot(currentProject);
    if (!preserved) {
      void saveAutosaveBackupToIndexedDB(currentProject, '選択復元前');
      onShowToast(
        'ローカル容量上限のため復元前スナップショットを保存できませんでした（IndexedDBへの退避を試みました）',
        'warning'
      );
    }

    const srcUpm =
      typeof baseProj.metadata?.unitsPerEm === 'number' && baseProj.metadata.unitsPerEm > 0
        ? baseProj.metadata.unitsPerEm
        : 1000;
    const dstUpm =
      typeof currentProject.metadata?.unitsPerEm === 'number' && currentProject.metadata.unitsPerEm > 0
        ? currentProject.metadata.unitsPerEm
        : 1000;
    const needsScale = srcUpm !== dstUpm;
    const ratio = needsScale ? dstUpm / srcUpm : 1;

    const toRestore: Record<number, GlyphData> = {};
    const toDelete: number[] = [];
    for (const unicode of selectedUnicodes) {
      const srcGlyph = baseProj.glyphs?.[unicode];
      if (srcGlyph) {
        const cloned = structuredClone(srcGlyph);
        toRestore[unicode] = needsScale ? scaleGlyphForUpm(cloned, ratio, srcUpm) : cloned;
      } else if (currentProject.glyphs && unicode in currentProject.glyphs) {
        toDelete.push(unicode);
      }
    }

    const restoredCount = Object.keys(toRestore).length;
    const deletedCount = toDelete.length;

    setProject((prev) => {
      const nextGlyphs = { ...(prev.glyphs || {}) };
      for (const [k, glyph] of Object.entries(toRestore)) {
        nextGlyphs[Number(k)] = glyph;
      }
      for (const unicode of toDelete) {
        delete nextGlyphs[unicode];
      }
      return {
        ...prev,
        glyphs: nextGlyphs,
        updatedAt: Date.now(),
      };
    });

    setSelectedUnicodes(new Set());
    onProjectReplaced?.();
    onRefresh();
    const parts: string[] = [];
    if (restoredCount > 0) parts.push(`${restoredCount}字を復元`);
    if (deletedCount > 0) parts.push(`${deletedCount}字を削除`);
    onShowToast(`選択した文字のみ反映しました（${parts.join('・')}）`, 'success');
  };

  const optionLabel = (snap: ProjectBackupSnapshot) =>
    `${snap.label} (${formatDateTime(snap.timestamp)} / ${snap.glyphCount}字)`;

  const baseUpm = baseResolved.project?.metadata?.unitsPerEm || 1000;
  const targetUpm = targetResolved.project?.metadata?.unitsPerEm || 1000;

  const kindBadge = (entry: GlyphDiffEntry) => {
    if (entry.kind === 'added') {
      return (
        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
          追加
        </span>
      );
    }
    if (entry.kind === 'removed') {
      return (
        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30">
          削除
        </span>
      );
    }
    return (
      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
        変更
      </span>
    );
  };

  if (snapshots.length === 0) {
    return (
      <div className="p-8 text-center space-y-2">
        <GitCompare className={`w-8 h-8 mx-auto opacity-40 ${themeClasses.textMuted}`} />
        <p className={`text-sm font-bold ${themeClasses.textPrimary}`}>
          比較できるスナップショットがありません
        </p>
        <p className={`text-xs ${themeClasses.textMuted}`}>
          「スナップショット」タブで保存ポイントを作成すると、現在の作業内容との差分比較や文字単位の部分復元ができます。
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 p-4 overflow-hidden">
      {/* Selector row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0">
        <label className="space-y-1 text-xs">
          <span className={`font-bold ${themeClasses.textMuted}`}>比較元（復元元 / Before）</span>
          <select
            value={baseId}
            onChange={(e) => setBaseId(e.target.value)}
            className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
          >
            <option value={CURRENT_ID}>現在の作業データ</option>
            {snapshots.map((s) => (
              <option key={s.id} value={s.id}>
                {optionLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs">
          <span className={`font-bold ${themeClasses.textMuted}`}>比較先（After）</span>
          <select
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
          >
            <option value={CURRENT_ID}>現在の作業データ</option>
            {snapshots.map((s) => (
              <option key={s.id} value={s.id}>
                {optionLabel(s)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {(baseResolved.error || targetResolved.error) && (
        <div className="px-3 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2 shrink-0">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{baseResolved.error || targetResolved.error}</span>
        </div>
      )}

      {/* Summary & bulk action bar */}
      {diff && (
        <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 flex-wrap text-[11px] tabular-nums">
            {(
              [
                ['all', `すべて (${diff.entries.length})`],
                ['modified', `変更 (${diff.modifiedCount})`],
                ['added', `追加 (${diff.addedCount})`],
                ['removed', `削除 (${diff.removedCount})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setKindFilter(id)}
                className={`px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer ${
                  kindFilter === id
                    ? themeClasses.accentBtn
                    : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`
                }`}
              >
                {label}
              </button>
            ))}
            {diff.metadataChangedFields.length > 0 && (
              <span className={`ml-1 text-[10.5px] ${themeClasses.textMuted}`}>
                メタデータ差分: {diff.metadataChangedFields.join('・')}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {filteredEntries.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectAllFiltered}
                className={`px-2 py-1 rounded-md border text-[11px] font-bold flex items-center gap-1 cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
              >
                {filteredEntries.every((e) => selectedUnicodes.has(e.unicode)) ? (
                  <CheckSquare className="w-3.5 h-3.5" />
                ) : (
                  <Square className="w-3.5 h-3.5" />
                )}
                <span>表示中を全選択</span>
              </button>
            )}
            <button
              type="button"
              disabled={selectedUnicodes.size === 0 || baseId === CURRENT_ID}
              onClick={handleSelectiveRestoreFromBase}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${themeClasses.accentBtn}`}
              title={
                baseId === CURRENT_ID
                  ? '復元するには比較元にスナップショットを選択してください'
                  : '選択した文字だけを現在の作業データへ復元します（復元前に自動バックアップ作成）'
              }
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">
                選択した文字のみ復元 ({selectedUnicodes.size}字)
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Diff list */}
      {diff && (
        <div className="flex-1 min-h-0 overflow-y-auto border rounded-xl divide-y divide-stone-200 dark:divide-stone-700/80 border-stone-200 dark:border-stone-700">
          {filteredEntries.length === 0 ? (
            <div className={`p-8 text-center text-xs ${themeClasses.textMuted}`}>
              {baseId === targetId
                ? '同じデータ同士を選択しています。異なるスナップショットを比較元に選んでください。'
                : '該当するグリフ差分はありません。'}
            </div>
          ) : (
            filteredEntries.map((entry) => {
              const checked = selectedUnicodes.has(entry.unicode);
              return (
                <label
                  key={entry.unicode}
                  className={`flex items-center gap-3 px-3 py-2 cursor-pointer transition-colors ${
                    checked
                      ? themeClasses.accentBadge
                      : 'hover:bg-stone-50 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleUnicode(entry.unicode)}
                    className="w-4 h-4 accent-emerald-600 shrink-0"
                  />
                  <div className="flex items-center gap-1.5 shrink-0">
                    <GlyphMiniPreview glyph={entry.baseGlyph} upm={baseUpm} className={themeClasses.textPrimary} />
                    <span className={`text-[10px] ${themeClasses.textMuted}`}>→</span>
                    <GlyphMiniPreview glyph={entry.targetGlyph} upm={targetUpm} className={themeClasses.textPrimary} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-sm font-bold ${themeClasses.textPrimary}`}>
                        {entry.char}
                      </span>
                      <span className={`text-[10.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                        U+{entry.unicode.toString(16).toUpperCase().padStart(4, '0')}
                      </span>
                      {kindBadge(entry)}
                      <span className={`text-[10.5px] ${themeClasses.textMuted}`}>
                        {entry.changedFields.join('・')}
                      </span>
                    </div>
                    <div className={`text-[10.5px] font-mono tabular-nums mt-0.5 ${themeClasses.textMuted}`}>
                      頂点: {entry.baseNodeCount} → {entry.targetNodeCount} · 送り幅: {entry.baseAdvanceWidth} → {entry.targetAdvanceWidth}
                    </div>
                  </div>
                </label>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
