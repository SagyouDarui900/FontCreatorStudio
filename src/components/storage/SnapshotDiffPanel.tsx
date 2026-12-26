import React, { useMemo, useState, useEffect, useRef } from 'react';
import { GitCompare, RotateCcw, CheckSquare, Square, AlertCircle, Layers, Maximize2, X } from 'lucide-react';
import { FontProject, GlyphData, ThemeClasses } from '../../types';
import {
  ProjectBackupSnapshot,
  formatDateTime,
  hasNonEmptyProjectData,
  loadProjectFromSnapshotWithReport,
  preservePreRestoreSnapshot,
  saveAutosaveBackupToIndexedDB,
} from '../../utils/storageManager';
import { contoursToSvgPath } from '../../utils/path';
import { diffFontProjects, GlyphDiffEntry } from '../../utils/snapshotDiff';
import { scaleGlyphForUpm } from '../../utils/font/upmScaling';
import { useExternalModalPresence } from '../../contexts/ModalContext';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';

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

function loadSnapshotProject(
  id: string,
  snapshots: ProjectBackupSnapshot[]
): { project: FontProject | null; error?: string } {
  const snap = snapshots.find((s) => s.id === id);
  if (!snap) return { project: null, error: '選択したスナップショットが見つかりません' };
  const loaded = loadProjectFromSnapshotWithReport(snap.id);
  if (!loaded.project) return { project: null, error: 'スナップショットの読み込みに失敗しました' };
  return { project: loaded.project };
}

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

const GlyphOverlayPreview: React.FC<{
  baseGlyph?: GlyphData;
  targetGlyph?: GlyphData;
  baseUpm: number;
  targetUpm: number;
  baseAscender?: number;
  targetAscender?: number;
  baseOpacity?: number;
  sizeClass?: string;
}> = ({
  baseGlyph,
  targetGlyph,
  baseUpm,
  targetUpm,
  baseAscender,
  targetAscender,
  baseOpacity = 0.55,
  sizeClass = 'w-14 h-14',
}) => {
  const maxUpm = Math.max(baseUpm || 1000, targetUpm || 1000);
  const baseScale = baseUpm > 0 ? maxUpm / baseUpm : 1;
  const targetScale = targetUpm > 0 ? maxUpm / targetUpm : 1;
  const resolvedTargetAsc =
    typeof targetAscender === 'number' && Number.isFinite(targetAscender) && targetAscender > 0
      ? targetAscender * targetScale
      : undefined;
  const resolvedBaseAsc =
    typeof baseAscender === 'number' && Number.isFinite(baseAscender) && baseAscender > 0
      ? baseAscender * baseScale
      : undefined;
  const baselineY = resolvedTargetAsc ?? resolvedBaseAsc ?? maxUpm * 0.8;
  const basePath = useMemo(
    () => (baseGlyph?.contours?.length ? contoursToSvgPath(baseGlyph.contours) : ''),
    [baseGlyph?.contours]
  );
  const targetPath = useMemo(
    () => (targetGlyph?.contours?.length ? contoursToSvgPath(targetGlyph.contours) : ''),
    [targetGlyph?.contours]
  );

  return (
    <svg
      viewBox={`0 0 ${maxUpm} ${maxUpm}`}
      className={`${sizeClass} rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 shrink-0`}
      aria-hidden="true"
    >
      <line x1={0} y1={baselineY} x2={maxUpm} y2={baselineY} stroke="#94a3b8" strokeWidth={maxUpm * 0.008} strokeDasharray={`${maxUpm * 0.025} ${maxUpm * 0.02}`} opacity={0.45} />
      {basePath && (
        <g transform={baseScale !== 1 ? `scale(${baseScale})` : undefined}>
          <path
            d={basePath}
            fill="none"
            stroke="#ea580c"
            strokeOpacity={Math.max(0.45, baseOpacity)}
            strokeWidth={Math.max(10, maxUpm * 0.014)}
            strokeDasharray={`${maxUpm * 0.032} ${maxUpm * 0.018}`}
            strokeLinejoin="round"
          />
        </g>
      )}
      {targetPath && (
        <g transform={targetScale !== 1 ? `scale(${targetScale})` : undefined}>
          <path d={targetPath} fill="#0284c7" fillOpacity={0.62} fillRule="nonzero" />
        </g>
      )}
    </svg>
  );
};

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
  const zoomModalRef = useRef<HTMLDivElement>(null);

  useExternalModalPresence(Boolean(zoomEntry));
  useDialogFocusTrap(zoomModalRef, Boolean(zoomEntry));

  useEffect(() => {
    if (!zoomEntry || typeof window === 'undefined') return;
    const onKeyDownCapture = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        e.stopPropagation();
        setZoomEntry(null);
      }
    };
    window.addEventListener('keydown', onKeyDownCapture, true);
    return () => window.removeEventListener('keydown', onKeyDownCapture, true);
  }, [zoomEntry]);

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
    if (!baseResolved.project || selectedUnicodes.size === 0) return;
    const baseProj = baseResolved.project;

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
    const affectedUnicodes: number[] = [];
    let skippedLockedCount = 0;

    for (const unicode of selectedUnicodes) {
      if (currentProject.glyphs?.[unicode]?.locked) {
        skippedLockedCount++;
        continue;
      }
      const srcGlyph = baseProj.glyphs?.[unicode];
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
  };

  const optionLabel = (snap: ProjectBackupSnapshot) =>
    `${snap.label} (${formatDateTime(snap.timestamp)} / ${snap.glyphCount}字)`;

  const baseUpm = baseResolved.project?.metadata?.unitsPerEm || 1000;
  const targetUpm = targetResolved.project?.metadata?.unitsPerEm || 1000;
  const baseAscender = baseResolved.project?.metadata?.ascender;
  const targetAscender = targetResolved.project?.metadata?.ascender;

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

      {zoomEntry && (
        <div
          className="fixed inset-0 z-[120] bg-black/70 flex items-center justify-center p-4"
          onClick={() => setZoomEntry(null)}
        >
          <div
            ref={zoomModalRef}
            role="dialog"
            aria-modal="true"
            aria-label={`${zoomEntry.char}の拡大比較`}
            tabIndex={-1}
            className={`w-full max-w-2xl rounded-2xl border shadow-2xl p-4 space-y-3 ${themeClasses.modalBg} ${themeClasses.border}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`text-lg font-bold ${themeClasses.textPrimary}`}>{zoomEntry.char}</span>
                <span className={`text-xs font-mono ${themeClasses.textMuted}`}>
                  U+{zoomEntry.unicode.toString(16).toUpperCase().padStart(4, '0')}
                </span>
                {kindBadge(zoomEntry)}
                <span className={`text-xs ${themeClasses.textMuted}`}>{zoomEntry.changedFields.join('・')}</span>
              </div>
              <button
                type="button"
                onClick={() => setZoomEntry(null)}
                className={`p-1.5 rounded-lg cursor-pointer ${themeClasses.activeToolHover}`}
                aria-label="拡大比較を閉じる"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1 text-center">
                <div className="text-[11px] font-bold text-orange-700 dark:text-orange-400">Before（比較元・橙破線）</div>
                <GlyphMiniPreview glyph={zoomEntry.baseGlyph} upm={baseUpm} className="w-full h-44 text-orange-700 dark:text-orange-400" />
              </div>
              <div className="space-y-1 text-center">
                <div className={`text-[11px] font-bold ${themeClasses.textPrimary}`}>重ね合わせ（橙破線=前 / 青塗り=後）</div>
                <GlyphOverlayPreview
                  baseGlyph={zoomEntry.baseGlyph}
                  targetGlyph={zoomEntry.targetGlyph}
                  baseUpm={baseUpm}
                  targetUpm={targetUpm}
                  baseAscender={baseAscender}
                  targetAscender={targetAscender}
                  baseOpacity={overlayOpacity / 100}
                  sizeClass="w-full h-44"
                />
              </div>
              <div className="space-y-1 text-center">
                <div className="text-[11px] font-bold text-sky-700 dark:text-sky-400">After（比較先・青塗り）</div>
                <GlyphMiniPreview glyph={zoomEntry.targetGlyph} upm={targetUpm} className="w-full h-44 text-sky-700 dark:text-sky-400" />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <label className={`flex items-center gap-2 ${themeClasses.textMuted}`}>
                <span>Before 透明度</span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={overlayOpacity}
                  onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                  className="w-36 accent-orange-600"
                />
                <span className="font-mono tabular-nums">{overlayOpacity}%</span>
              </label>
              <span className={`font-mono tabular-nums text-[11px] ${themeClasses.textMuted}`}>
                頂点: {zoomEntry.baseNodeCount} → {zoomEntry.targetNodeCount} · 送り幅: {zoomEntry.baseAdvanceWidth} → {zoomEntry.targetAdvanceWidth}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
