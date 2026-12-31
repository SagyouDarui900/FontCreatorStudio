import React from 'react';
import { FontProject, GlyphData } from '../../../types';
import { GlyphSynthesisPersistedState, KanaScope } from '../types';

export const DEFAULT_SYNTHESIS_PERSISTED_STATE: GlyphSynthesisPersistedState = {
  activeTab: 'dakuten',
  dakuScope: 'all',
  dakuStyle: 'none',
  handakuStyle: 'none',
  dakuOffsetX: 0,
  dakuOffsetY: 0,
  dakuBaseOffsetX: -40,
  dakuScale: 1.0,
  dakuOverwrite: false,
  dakuLinkComponentRef: false,
  smallScope: 'all',
  smallScale: 0.72,
  smallPlacement: 'bottom-left',
  smallOffsetX: 0,
  smallOffsetY: 0,
  smallWeightBoost: 4,
  smallOverwrite: false,
  smallShrinkAdvanceWidth: false,
};

export interface UseGlyphSynthesisStateParams {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject?: React.Dispatch<React.SetStateAction<FontProject>>;
  onUpdateProject?: (updater: (prev: FontProject) => FontProject) => void;
  commitHistory?: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  commitProjectHistory?: () => void;
  persistedState?: Partial<GlyphSynthesisPersistedState>;
  onPersistedStateChange?: (next: GlyphSynthesisPersistedState) => void;
  onMetricsChanged?: (reason: string) => void;
  showToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onShowToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const matchesKanaScope = (code: number, scope: KanaScope): boolean => {
  if (scope === 'hiragana') return code >= 0x3041 && code <= 0x3096;
  if (scope === 'katakana') return code >= 0x30a1 && code <= 0x30fa;
  return true;
};

export type SynthesisNotify = (
  msg: string,
  type?: 'info' | 'success' | 'warning' | 'error'
) => void;

export interface HistoryCommitHandlers {
  commitHistory?: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
}

export function commitSynthesisBatch({
  changedUnicodes,
  updatedGlyphs,
  label,
  warnMessage,
  commitAtomicBatch,
  commitBatchHistory,
  commitHistory,
  updateProject,
  onMetricsChanged,
}: HistoryCommitHandlers & {
  changedUnicodes: number[];
  updatedGlyphs: Record<number, GlyphData>;
  label: string;
  warnMessage: string;
  updateProject: (updater: (prev: FontProject) => FontProject) => void;
  onMetricsChanged?: (reason: string) => void;
}): boolean {
  const hasUndo = Boolean(commitAtomicBatch || commitBatchHistory || commitHistory);
  if (commitAtomicBatch) {
    commitAtomicBatch(changedUnicodes, undefined, { label });
  } else if (commitBatchHistory) {
    commitBatchHistory(changedUnicodes);
  } else if (commitHistory) {
    for (const u of changedUnicodes) {
      commitHistory(u);
    }
  } else {
    console.warn(warnMessage);
  }

  const glyphPatch: Record<number, GlyphData> = {};
  for (const u of changedUnicodes) {
    if (updatedGlyphs[u]) glyphPatch[u] = updatedGlyphs[u];
  }

  updateProject((prev) => ({
    ...prev,
    glyphs: { ...prev.glyphs, ...glyphPatch },
    updatedAt: Date.now(),
  }));

  onMetricsChanged?.('palt');
  return hasUndo;
}
