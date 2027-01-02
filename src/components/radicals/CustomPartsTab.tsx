import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, Layers, Search, Undo2 } from 'lucide-react';
import { CustomPart, GlyphData, PartCategory, PathContour } from '../../types';
import { ComponentImpactModal } from '../metrics/ComponentImpactModal';
import {
  buildReverseCustomPartReferencesMap,
  ReverseComponentReferenceEntry,
} from '../../utils/componentRefs';
import { getThemeClasses, ThemeClasses } from '../../utils/theme';
import { RadicalsDensity } from './types';
import { useExternalModalPresence } from '../../contexts/ModalContext';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';
import { CustomPartSaveForm, PART_CATEGORY_OPTIONS } from './CustomPartSaveForm';
import { CustomPartCard } from './CustomPartCard';

export { PART_CATEGORY_OPTIONS };

type CustomPartsSortKey = 'name' | 'updated' | 'created';

const SORT_OPTIONS: { id: CustomPartsSortKey; label: string }[] = [
  { id: 'updated', label: '更新日時順' },
  { id: 'created', label: '作成日時順' },
  { id: 'name', label: '名前順' },
];

interface CustomPartsTabProps {
  isLight: boolean;
  themeClasses?: ThemeClasses;
  gridDensity?: RadicalsDensity;
  showSaveInput: boolean;
  setShowSaveInput: (s: boolean) => void;
  createOnlyFrame: boolean;
  setCreateOnlyFrame: (c: boolean) => void;
  newPartName: string;
  setNewPartName: (n: string) => void;
  newPartCategory: PartCategory;
  setNewPartCategory: (c: PartCategory) => void;
  selectedChar: string;
  currentContours: PathContour[];
  customParts: CustomPart[];
  setCustomParts: React.Dispatch<React.SetStateAction<CustomPart[]>>;
  handleCreateNameFrame: (name?: string) => void;
  handleSaveContoursAsPart: (
    contours: PathContour[],
    defaultName: string,
    options?: { overwriteExisting?: boolean; category?: PartCategory }
  ) => void;
  handleInsertWithPlacement: (
    contours: PathContour[],
    name?: string,
    category?: string,
    linkMeta?: { sourceType: 'customPart' | 'glyph'; sourceId: string }
  ) => void;
  onBatchInsertCustomPart?: (part: CustomPart) => void;
  allGlyphs?: Record<number, GlyphData>;
  unitsPerEm?: number;
  showNotice: (msg: string) => void;
}

export const CustomPartsTab: React.FC<CustomPartsTabProps> = React.memo(({
  isLight,
  themeClasses,
  gridDensity = 'medium',
  showSaveInput,
  setShowSaveInput,
  createOnlyFrame,
  setCreateOnlyFrame,
  newPartName,
  setNewPartName,
  newPartCategory,
  setNewPartCategory,
  selectedChar,
  currentContours,
  customParts,
  setCustomParts,
  handleCreateNameFrame,
  handleSaveContoursAsPart,
  handleInsertWithPlacement,
  onBatchInsertCustomPart,
  allGlyphs,
  unitsPerEm = 1000,
  showNotice,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortKey, setSortKey] = useState<CustomPartsSortKey>('updated');
  const [pendingDelete, setPendingDelete] = useState<CustomPart | null>(null);
  const [impactTarget, setImpactTarget] = useState<{
    part: CustomPart;
    entries: ReverseComponentReferenceEntry[];
  } | null>(null);
  const [deletedPart, setDeletedPart] = useState<{ part: CustomPart; index: number } | null>(null);
  const deletedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  useExternalModalPresence(Boolean(pendingDelete));
  useDialogFocusTrap(deleteDialogRef, Boolean(pendingDelete), () => setPendingDelete(null));

  useEffect(() => {
    return () => {
      if (deletedTimerRef.current !== null) {
        clearTimeout(deletedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!deletedPart) return;
    deletedTimerRef.current = setTimeout(() => {
      setDeletedPart(null);
      deletedTimerRef.current = null;
    }, 10000);
    return () => {
      if (deletedTimerRef.current !== null) {
        clearTimeout(deletedTimerRef.current);
        deletedTimerRef.current = null;
      }
    };
  }, [deletedPart]);

  const filteredParts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = q
      ? customParts.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.description || '').toLowerCase().includes(q)
        )
      : [...customParts];
    const updatedOf = (p: CustomPart) => p.updatedAt ?? p.createdAt;
    if (sortKey === 'name') {
      matched.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    } else if (sortKey === 'created') {
      matched.sort((a, b) => b.createdAt - a.createdAt);
    } else {
      matched.sort((a, b) => updatedOf(b) - updatedOf(a));
    }
    return matched;
  }, [customParts, searchQuery, sortKey]);

  const customPartRefsMap = useMemo(
    () => buildReverseCustomPartReferencesMap(allGlyphs),
    [allGlyphs]
  );

  const handlePartCategoryChange = (part: CustomPart, category: PartCategory) => {
    setCustomParts((prev) =>
      prev.map((p) => (p.id === part.id ? { ...p, category, updatedAt: Date.now() } : p))
    );
  };

  const confirmDelete = () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    const index = customParts.findIndex((p) => p.id === target.id);
    setPendingDelete(null);
    if (index < 0) return;
    setDeletedPart({ part: target, index });
    setCustomParts((prev) => prev.filter((p) => p.id !== target.id));
    showNotice(`「${target.name}」をマイパーツから削除しました`);
  };

  const restoreDeletedPart = () => {
    if (!deletedPart) return;
    const { part, index } = deletedPart;
    if (deletedTimerRef.current !== null) {
      clearTimeout(deletedTimerRef.current);
      deletedTimerRef.current = null;
    }
    setDeletedPart(null);
    setCustomParts((prev) => {
      if (prev.some((p) => p.id === part.id)) return prev;
      const next = [...prev];
      next.splice(Math.min(index, next.length), 0, part);
      return next;
    });
    showNotice(`「${part.name}」を復元しました`);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 p-2 space-y-2">
      {/* Informational Guidance Banner */}
      {customParts.length === 0 ? (
        <div
          className={`p-2 rounded-lg border text-[11px] leading-relaxed shrink-0 ${
            isLight
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-200'
          }`}
        >
          <div className="font-bold flex items-center gap-1.5 mb-0.5">
            <Layers className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>メインキャンバス連動型マイパーツ</span>
          </div>
          <p className="text-[10px] text-stone-600 dark:text-stone-300">
            キャンバスで輪郭を選択し、上部ツールバーの<strong>「部首パーツに登録」</strong>を押すと1クリックで即時保存されます。
          </p>
        </div>
      ) : (
        <div
          className={`px-2 py-1 rounded border text-[10px] flex items-center gap-1.5 shrink-0 min-w-0 ${
            isLight
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-200'
          }`}
        >
          <Layers className="w-3 h-3 text-emerald-600 shrink-0" />
          <span className="truncate">ツールバーの「部首パーツに登録」からも即時追加可能</span>
        </div>
      )}

      {/* Manual Save & Name Frame Creation Actions */}
      <CustomPartSaveForm
        isLight={isLight}
        showSaveInput={showSaveInput}
        setShowSaveInput={setShowSaveInput}
        createOnlyFrame={createOnlyFrame}
        setCreateOnlyFrame={setCreateOnlyFrame}
        newPartName={newPartName}
        setNewPartName={setNewPartName}
        newPartCategory={newPartCategory}
        setNewPartCategory={setNewPartCategory}
        selectedChar={selectedChar}
        currentContours={currentContours}
        handleCreateNameFrame={handleCreateNameFrame}
        handleSaveContoursAsPart={handleSaveContoursAsPart}
      />

      {/* Search, Count & Sort */}
      {customParts.length > 0 && (
        <div className="space-y-1.5 shrink-0">
          <div className="flex gap-1.5 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-stone-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="パーツ名で検索..."
                className={`w-full pl-8 pr-3 py-1.5 rounded-md border text-xs ${
                  isLight
                    ? 'bg-white border-stone-300 text-stone-800 focus:border-emerald-600'
                    : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-emerald-100 focus:border-emerald-500'
                }`}
              />
            </div>
            <select
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as CustomPartsSortKey)}
              className={`px-1.5 py-1.5 rounded-md border text-[11px] shrink-0 cursor-pointer ${
                isLight ? 'bg-white border-stone-300 text-stone-800' : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-emerald-100'
              }`}
              title="並び替え"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between gap-1 text-[10px] text-stone-500 dark:text-stone-400 px-0.5">
            <span className="tabular-nums">
              表示 {filteredParts.length} / {customParts.length} 件
            </span>
            {searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-emerald-700 dark:text-emerald-400 underline cursor-pointer whitespace-nowrap"
              >
                検索を解除
              </button>
            )}
          </div>
        </div>
      )}

      {/* Deleted Part Undo Bar */}
      {deletedPart && (
        <div
          className={`px-2 py-1.5 rounded border text-[11px] flex items-center justify-between gap-2 shrink-0 ${
            isLight
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-amber-950/60 border-amber-700 text-amber-200'
          }`}
        >
          <span className="truncate">「{deletedPart.part.name}」を削除しました</span>
          <button
            type="button"
            onClick={restoreDeletedPart}
            className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-800 text-white hover:bg-emerald-900 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Undo2 className="w-3 h-3" />
            <span>取り消す</span>
          </button>
        </div>
      )}

      {/* Saved Parts Grid / Name Frame Cards */}
      {customParts.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-stone-500 space-y-2">
          <BookmarkPlus className="w-10 h-10 opacity-30 text-emerald-600" />
          <p className="text-xs font-bold text-stone-700 dark:text-stone-300">マイパーツはまだありません</p>
          <p className="text-[10px] leading-relaxed max-w-xs text-stone-500">
            キャンバス上で偏や旁のパスを選択し、上部ツールバーの「部首パーツに登録」をクリックすると、ここに1クリックで保存されます。
          </p>
        </div>
      ) : filteredParts.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-stone-500 space-y-2">
          <Search className="w-8 h-8 opacity-30 text-emerald-600" />
          <p className="text-xs font-bold text-stone-700 dark:text-stone-300">条件に一致するパーツがありません</p>
          <p className="text-[10px] leading-relaxed max-w-xs text-stone-500">
            検索語句を変えるか、検索を解除してください。
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="px-2.5 py-1 rounded text-[11px] bg-emerald-800 text-white font-bold hover:bg-emerald-900 cursor-pointer"
          >
            検索を解除
          </button>
        </div>
      ) : (
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain grid gap-1.5 content-start pr-0.5 pb-28 sm:pb-8"
          style={{
            gridTemplateColumns: `repeat(auto-fill, minmax(${
              gridDensity === 'large' ? 108 : gridDensity === 'compact' ? 72 : 88
            }px, 1fr))`,
          }}
        >
          {filteredParts.map((part) => (
            <CustomPartCard
              key={part.id}
              part={part}
              isLight={isLight}
              gridDensity={gridDensity}
              refs={customPartRefsMap.get(part.id)}
              currentContours={currentContours}
              handleInsertWithPlacement={handleInsertWithPlacement}
              handleSaveContoursAsPart={handleSaveContoursAsPart}
              onBatchInsertCustomPart={onBatchInsertCustomPart}
              onPartCategoryChange={handlePartCategoryChange}
              onOpenImpact={(targetPart, entries) => setImpactTarget({ part: targetPart, entries })}
              onRequestDelete={setPendingDelete}
              showNotice={showNotice}
            />
          ))}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setPendingDelete(null)}
        >
          <div
            ref={deleteDialogRef}
            role="alertdialog"
            aria-modal="true"
            aria-label="マイパーツの削除確認"
            tabIndex={-1}
            className={`w-full max-w-xs rounded-lg border p-3 space-y-2 shadow-xl ${
              isLight ? 'bg-white border-stone-300' : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)]'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-xs font-bold text-stone-800 dark:text-emerald-100">
              「{pendingDelete.name}」を削除しますか
            </p>
            <p className="text-[11px] leading-relaxed text-stone-500 dark:text-stone-400">
              削除したパーツは、表示される「取り消す」ボタンで10秒以内であれば復元できます。
            </p>
            <div className="flex justify-end gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="px-2.5 py-1 rounded text-[11px] border border-stone-300 dark:border-stone-700 cursor-pointer whitespace-nowrap"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="px-3 py-1 rounded text-[11px] bg-red-600 text-white font-bold hover:bg-red-700 cursor-pointer whitespace-nowrap"
              >
                削除する
              </button>
            </div>
          </div>
        </div>
      )}

      {impactTarget && (
        <ComponentImpactModal
          isOpen
          onClose={() => setImpactTarget(null)}
          sourceLabel={impactTarget.part.name}
          entries={impactTarget.entries}
          glyphs={allGlyphs}
          upm={unitsPerEm}
          themeClasses={themeClasses ?? getThemeClasses(isLight ? 'light' : 'dark')}
        />
      )}
    </div>
  );
});
CustomPartsTab.displayName = 'CustomPartsTab';
