import React, { useMemo, useState, useEffect } from 'react';
import { GitCompare, RotateCcw, CheckSquare, Square, AlertCircle, Layers, Maximize2 } from 'lucide-react';
import { FontProject, ThemeClasses } from '../../types';
import {
  ProjectBackupSnapshot,
  formatDateTime,
} from '../../utils/storageManager';
import { diffFontProjects, GlyphDiffEntry } from '../../utils/snapshotDiff';
import { DiffKindBadge, GlyphMiniPreview, GlyphOverlayPreview } from './SnapshotDiffPreviews';
import { SnapshotDiffZoomModal } from './SnapshotDiffZoomModal';
import { executeSelectiveRestoreFromBase, loadSnapshotProject } from './snapshotDiffRestore';

interface SnapshotDiffPanelProps {
  currentProject: FontProject;
  snapshots: ProjectBackupSnapshot[];
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onProjectReplaced?: () => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  onRefresh: () => void;
  themeClasses: ThemeClasses;
  onShowToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

const CURRENT_ID = '__current__';
const DIFF_PAGE_LIMIT = 80;

export const SnapshotDiffPanel: React.FC<SnapshotDiffPanelProps> = ({
  currentProject,
  snapshots,
  setProject,
  commitBatchHistory,
  onRefresh,
  themeClasses,
  onShowToast,
}) => {
  const [baseId, setBaseId] = useState<string>(() => snapshots[0]?.id ?? CURRENT_ID);
  const [targetId, setTargetId] = useState<string>(CURRENT_ID);
  const [selectedUnicodes, setSelectedUnicodes] = useState<Set<number>>(new Set());
  const [kindFilter, setKindFilter] = useState<'all' | 'added' | 'removed' | 'modified'>('all');
  const [compareMode, setCompareMode] = useState<'sideBySide' | 'overlay'>('overlay');
  const [overlayOpacity, setOverlayOpacity] = useState<number>(55);
  const [zoomEntry, setZoomEntry] = useState<GlyphDiffEntry | null>(null);
  const [displayLimit, setDisplayLimit] = useState<number>(DIFF_PAGE_LIMIT);

  useEffect(() => {
    if (baseId !== CURRENT_ID && !snapshots.some((s) => s.id === baseId)) {
      setBaseId(snapshots[0]?.id ?? CURRENT_ID);
    }
    if (targetId !== CURRENT_ID && !snapshots.some((s) => s.id === targetId)) {
      setTargetId(CURRENT_ID);
    }
  }, [snapshots, baseId, targetId]);

  const baseSnapshotResolved = useMemo(() => {
    if (baseId === CURRENT_ID) return null;
    return loadSnapshotProject(baseId, snapshots);
  }, [baseId, snapshots]);

  const targetSnapshotResolved = useMemo(() => {
    if (targetId === CURRENT_ID) return null;
    return loadSnapshotProject(targetId, snapshots);
  }, [targetId, snapshots]);

  const baseResolved: { project: FontProject | null; error?: string } =
    baseId === CURRENT_ID ? { project: currentProject } : baseSnapshotResolved ?? { project: null };
  const targetResolved: { project: FontProject | null; error?: string } =
    targetId === CURRENT_ID ? { project: currentProject } : targetSnapshotResolved ?? { project: null };

  const diff = useMemo(() => {
    if (!baseResolved.project || !targetResolved.project) return null;
    return diffFontProjects(baseResolved.project, targetResolved.project);
  }, [baseResolved.project, targetResolved.project]);

  useEffect(() => {
    setSelectedUnicodes(new Set());
  }, [baseId, targetId]);

  useEffect(() => {
    setDisplayLimit(DIFF_PAGE_LIMIT);
  }, [baseId, targetId, kindFilter]);

  const filteredEntries = useMemo(() => {
    if (!diff) return [];
    if (kindFilter === 'all') return diff.entries;
    return diff.entries.filter((e) => e.kind === kindFilter);
  }, [diff, kindFilter]);

  const visibleEntries = useMemo(
    () => filteredEntries.slice(0, displayLimit),
    [filteredEntries, displayLimit]
  );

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
    executeSelectiveRestoreFromBase({
      baseProject: baseResolved.project,
      currentProject,
      selectedUnicodes,
      setProject,
      commitBatchHistory,
      setSelectedUnicodes,
      onRefresh,
      onShowToast,
    });
  };

  const optionLabel = (snap: ProjectBackupSnapshot) =>
    `${snap.label} (${formatDateTime(snap.timestamp)} / ${snap.glyphCount}字)`;

  const baseUpm = baseResolved.project?.metadata?.unitsPerEm || 1000;
  const targetUpm = targetResolved.project?.metadata?.unitsPerEm || 1000;
  const baseAscender = baseResolved.project?.metadata?.ascender;
  const targetAscender = targetResolved.project?.metadata?.ascender;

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

      <p className={`text-[10.5px] leading-snug shrink-0 ${themeClasses.textMuted}`}>
        文字ごとの輪郭・送り幅・アンカーを比較し、選択した文字のみ部分復元できます（IVS異体字やカーニング等はスナップショット全体の復元をご利用ください）。
      </p>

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

          <div className="flex items-center gap-1.5 text-[10.5px]">
            <div className={`flex items-center p-0.5 rounded-md border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
              <button
                type="button"
                onClick={() => setCompareMode('overlay')}
                className={`px-2 py-0.5 rounded font-bold flex items-center gap-1 cursor-pointer ${
                  compareMode === 'overlay' ? themeClasses.accentBtn : themeClasses.textMuted
                }`}
                title="Before(橙破線)とAfter(青塗り)を重ねて差分を確認"
              >
                <Layers className="w-3 h-3" />
                <span>重ね合わせ</span>
              </button>
              <button
                type="button"
                onClick={() => setCompareMode('sideBySide')}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                  compareMode === 'sideBySide' ? themeClasses.accentBtn : themeClasses.textMuted
                }`}
              >
                並列
              </button>
            </div>
            {compareMode === 'overlay' && (
              <label className={`flex items-center gap-1 ${themeClasses.textMuted}`}>
                <span className="text-[10px]">Before濃さ</span>
                <input
                  type="range"
                  min={15}
                  max={95}
                  step={5}
                  value={overlayOpacity}
                  onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                  className="w-16 accent-orange-600"
                />
              </label>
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
            <>
              {visibleEntries.map((entry) => {
                const checked = selectedUnicodes.has(entry.unicode);
                return (
                  <div
                    key={entry.unicode}
                    className={`flex items-center gap-2 px-3 py-2 transition-colors ${
                      checked
                        ? themeClasses.accentBadge
                        : 'hover:bg-stone-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <label className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleUnicode(entry.unicode)}
                        className="w-4 h-4 accent-emerald-600 shrink-0"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        {compareMode === 'overlay' ? (
                          <GlyphOverlayPreview
                            baseGlyph={entry.baseGlyph}
                            targetGlyph={entry.targetGlyph}
                            baseUpm={baseUpm}
                            targetUpm={targetUpm}
                            baseAscender={baseAscender}
                            targetAscender={targetAscender}
                            baseOpacity={overlayOpacity / 100}
                          />
                        ) : (
                          <>
                            <GlyphMiniPreview glyph={entry.baseGlyph} upm={baseUpm} className={themeClasses.textPrimary} />
                            <span className={`text-[10px] ${themeClasses.textMuted}`}>→</span>
                            <GlyphMiniPreview glyph={entry.targetGlyph} upm={targetUpm} className={themeClasses.textPrimary} />
                          </>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-sm font-bold ${themeClasses.textPrimary}`}>
                            {entry.char}
                          </span>
                          <span className={`text-[10.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                            U+{entry.unicode.toString(16).toUpperCase().padStart(4, '0')}
                          </span>
                          <DiffKindBadge entry={entry} />
                          <span className={`text-[10.5px] ${themeClasses.textMuted}`}>
                            {entry.changedFields.join('・')}
                          </span>
                        </div>
                        <div className={`text-[10.5px] font-mono tabular-nums mt-0.5 ${themeClasses.textMuted}`}>
                          頂点: {entry.baseNodeCount} → {entry.targetNodeCount} · 送り幅: {entry.baseAdvanceWidth} → {entry.targetAdvanceWidth}
                        </div>
                      </div>
                    </label>
                    <button
                      type="button"
                      onClick={() => setZoomEntry(entry)}
                      className={`p-1.5 rounded-lg border shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                      title="拡大重ね合わせ比較を開く"
                      aria-label={`${entry.char}の拡大比較`}
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
              {filteredEntries.length > visibleEntries.length && (
                <div className="p-2.5 flex justify-center bg-stone-50/60 dark:bg-white/[0.02]">
                  <button
                    type="button"
                    onClick={() => setDisplayLimit((prev) => prev + DIFF_PAGE_LIMIT)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    さらに表示（残り {filteredEntries.length - visibleEntries.length} 字）
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <SnapshotDiffZoomModal
        zoomEntry={zoomEntry}
        onClose={() => setZoomEntry(null)}
        baseUpm={baseUpm}
        targetUpm={targetUpm}
        baseAscender={baseAscender}
        targetAscender={targetAscender}
        overlayOpacity={overlayOpacity}
        onChangeOverlayOpacity={setOverlayOpacity}
        themeClasses={themeClasses}
      />
    </div>
  );
};
