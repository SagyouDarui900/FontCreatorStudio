import React from 'react';
import { Layers, Copy, Trash2, X } from 'lucide-react';
import { ToolMode } from '../../../types';

export interface MobileSelectionActionBarProps {
  toolMode: ToolMode;
  selectedContourIds: string[];
  isLight: boolean;
  handleMergeSelectedContours: () => void;
  setShowMobilePartSheet: (show: boolean) => void;
  handleDuplicateSelected: () => void;
  handleDeleteSelected: () => void;
  setSelectedContourIds: (ids: string[]) => void;
  setSelectedContourId?: (id: string | null) => void;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedHandleType?: (t: 'node' | 'handleIn' | 'handleOut' | null) => void;
  isGlyphLocked?: boolean;
}

export const MobileSelectionActionBar: React.FC<MobileSelectionActionBarProps> = React.memo(({
  toolMode,
  selectedContourIds,
  isLight,
  handleMergeSelectedContours,
  setShowMobilePartSheet,
  handleDuplicateSelected,
  handleDeleteSelected,
  setSelectedContourIds,
  setSelectedContourId,
  setSelectedNodeId,
  setSelectedHandleType,
  isGlyphLocked = false,
}) => {
  if ((toolMode !== 'select' && toolMode !== 'node') || selectedContourIds.length === 0) {
    return null;
  }

  return (
    <div
      className={`sm:hidden absolute bottom-2 left-2 right-2 z-30 flex items-center justify-between px-3 py-1.5 rounded-xl border shadow-md whitespace-nowrap ${
        isLight
          ? 'bg-white border-emerald-300 text-stone-800'
          : 'bg-[var(--fcs-surface-inset)] border-emerald-700 text-emerald-100'
      }`}
    >
      <div className="flex items-center space-x-1 shrink-0">
        <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
          選択中{selectedContourIds.length > 1 ? ` (${selectedContourIds.length}個)` : ''}
        </span>
      </div>
      <div className="flex items-center space-x-1">
        {selectedContourIds.length >= 2 && (
          <button
            type="button"
            disabled={isGlyphLocked}
            onClick={handleMergeSelectedContours}
            className="min-w-[36px] min-h-[36px] px-2.5 py-1 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-45 disabled:cursor-not-allowed"
            title="選択したパスを合体"
          >
            <Layers className="w-3.5 h-3.5" />
            <span className="max-sm:hidden">合体</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowMobilePartSheet(true)}
          className="min-h-[36px] px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center"
        >
          変形
        </button>
        <button
          type="button"
          disabled={isGlyphLocked}
          onClick={handleDuplicateSelected}
          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-600 dark:text-emerald-300 disabled:opacity-45 disabled:cursor-not-allowed"
          title="複製"
          aria-label="複製"
        >
          <Copy className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={isGlyphLocked}
          onClick={handleDeleteSelected}
          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-600 dark:text-rose-400 disabled:opacity-45 disabled:cursor-not-allowed"
          title="削除"
          aria-label="削除"
        >
          <Trash2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            setSelectedContourIds([]);
            setSelectedContourId?.(null);
            setSelectedNodeId(null);
            setSelectedHandleType?.(null);
          }}
          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-400"
          title="選択解除"
          aria-label="選択解除"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
});

MobileSelectionActionBar.displayName = 'MobileSelectionActionBar';
