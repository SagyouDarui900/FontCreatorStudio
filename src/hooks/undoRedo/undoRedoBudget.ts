import type { GlyphData } from '../../types';
import {
  computeMapsTotalBytes,
  estimateGlyphHistoryBytes,
  estimateStackBytes,
} from './undoRedoHelpers';

export interface EvictionInput {
  undoMap: Record<number, GlyphData[]>;
  redoMap: Record<number, GlyphData[]>;
  ivsUndoMap: Record<string, GlyphData[]>;
  ivsRedoMap: Record<string, GlyphData[]>;
  evicted?: number[];
  protectedUnicodes?: number[];
  evictedIvsKeys?: string[];
  protectedIvsKeys?: string[];
}

export interface EvictionResult {
  undoChanged: boolean;
  redoChanged: boolean;
  ivsUndoChanged: boolean;
  ivsRedoChanged: boolean;
}

export interface EvictionContext {
  maxHistoryBytes: number;
  historyOrderRef: { current: number[] };
  ivsHistoryOrderRef: { current: string[] };
  opSeqRef: { current: WeakMap<object, number> };
}

/**
 * Enforce the shared history budget (MAX_HISTORY_BYTES / MAX_HISTORY_GLYPHS)
 * over base-glyph and IVS stacks together. Mutates the copied input maps in
 * place and returns flags indicating which kinds changed.
 */
export function applyEvictionAndBudgetToMaps(
  input: EvictionInput,
  ctx: EvictionContext
): EvictionResult {
  const { undoMap, redoMap, ivsUndoMap, ivsRedoMap } = input;
  const { maxHistoryBytes, historyOrderRef, ivsHistoryOrderRef, opSeqRef } = ctx;
  const evicted = input.evicted ?? [];
  const protectedUnicodes = input.protectedUnicodes ?? [];
  const evictedIvsKeys = input.evictedIvsKeys ?? [];
  const protectedIvsKeys = input.protectedIvsKeys ?? [];
  let undoChanged = false;
  let redoChanged = false;
  let ivsUndoChanged = false;
  let ivsRedoChanged = false;
  const protectedSet = new Set(protectedUnicodes);
  const protectedIvsSet = new Set(protectedIvsKeys);

  for (const u of evicted) {
    if (u in undoMap) {
      delete undoMap[u];
      undoChanged = true;
    }
    if (u in redoMap) {
      delete redoMap[u];
      redoChanged = true;
    }
  }
  for (const k of evictedIvsKeys) {
    if (k in ivsUndoMap) {
      delete ivsUndoMap[k];
      ivsUndoChanged = true;
    }
    if (k in ivsRedoMap) {
      delete ivsRedoMap[k];
      ivsRedoChanged = true;
    }
  }

  if (maxHistoryBytes <= 0 || !Number.isFinite(maxHistoryBytes)) {
    return { undoChanged, redoChanged, ivsUndoChanged, ivsRedoChanged };
  }

  let totalBytes = computeMapsTotalBytes(undoMap, redoMap, ivsUndoMap, ivsRedoMap);
  if (totalBytes <= maxHistoryBytes) {
    return { undoChanged, redoChanged, ivsUndoChanged, ivsRedoChanged };
  }

  // 1. Evict oldest non-protected stacks across base glyphs and IVS by last op sequence
  const stackLastSeq = (undo?: GlyphData[], redo?: GlyphData[]): number => {
    if (undo && undo.length > 0) return opSeqRef.current.get(undo[undo.length - 1]) ?? -1;
    if (redo && redo.length > 0) return opSeqRef.current.get(redo[redo.length - 1]) ?? -1;
    return -1;
  };
  const baseQueue = historyOrderRef.current.filter((u) => !protectedSet.has(u));
  const ivsQueue = ivsHistoryOrderRef.current.filter((k) => !protectedIvsSet.has(k));
  const evictedBase = new Set<number>();
  const evictedIvs = new Set<string>();
  while (totalBytes > maxHistoryBytes && (baseQueue.length > 0 || ivsQueue.length > 0)) {
    let takeBase: boolean;
    if (baseQueue.length === 0) takeBase = false;
    else if (ivsQueue.length === 0) takeBase = true;
    else {
      const baseSeq = stackLastSeq(undoMap[baseQueue[0]], redoMap[baseQueue[0]]);
      const ivsSeq = stackLastSeq(ivsUndoMap[ivsQueue[0]], ivsRedoMap[ivsQueue[0]]);
      takeBase = baseSeq <= ivsSeq;
    }
    if (takeBase) {
      const u = baseQueue.shift()!;
      totalBytes -= estimateStackBytes(undoMap[u]) + estimateStackBytes(redoMap[u]);
      if (u in undoMap) {
        delete undoMap[u];
        undoChanged = true;
      }
      if (u in redoMap) {
        delete redoMap[u];
        redoChanged = true;
      }
      evictedBase.add(u);
    } else {
      const k = ivsQueue.shift()!;
      totalBytes -= estimateStackBytes(ivsUndoMap[k]) + estimateStackBytes(ivsRedoMap[k]);
      if (k in ivsUndoMap) {
        delete ivsUndoMap[k];
        ivsUndoChanged = true;
      }
      if (k in ivsRedoMap) {
        delete ivsRedoMap[k];
        ivsRedoChanged = true;
      }
      evictedIvs.add(k);
    }
  }
  if (evictedBase.size > 0) {
    historyOrderRef.current = historyOrderRef.current.filter((u) => !evictedBase.has(u));
  }
  if (evictedIvs.size > 0) {
    ivsHistoryOrderRef.current = ivsHistoryOrderRef.current.filter((k) => !evictedIvs.has(k));
  }

  // 2. If protected glyphs alone still exceed budget, trim their redo stacks then oldest undo snapshots
  for (const protectedUnicode of protectedSet) {
    if (totalBytes <= maxHistoryBytes) break;
    const activeRedo = redoMap[protectedUnicode];
    if (activeRedo && activeRedo.length > 0) {
      const nextRedo = [...activeRedo];
      while (totalBytes > maxHistoryBytes && nextRedo.length > 0) {
        const removed = nextRedo.shift()!;
        totalBytes -= estimateGlyphHistoryBytes(removed);
        redoChanged = true;
      }
      if (nextRedo.length === 0) {
        delete redoMap[protectedUnicode];
      } else {
        redoMap[protectedUnicode] = nextRedo;
      }
    }
  }
  for (const protectedIvsKey of protectedIvsSet) {
    if (totalBytes <= maxHistoryBytes) break;
    const activeRedo = ivsRedoMap[protectedIvsKey];
    if (activeRedo && activeRedo.length > 0) {
      const nextRedo = [...activeRedo];
      while (totalBytes > maxHistoryBytes && nextRedo.length > 0) {
        const removed = nextRedo.shift()!;
        totalBytes -= estimateGlyphHistoryBytes(removed);
        ivsRedoChanged = true;
      }
      if (nextRedo.length === 0) {
        delete ivsRedoMap[protectedIvsKey];
      } else {
        ivsRedoMap[protectedIvsKey] = nextRedo;
      }
    }
  }

  for (const protectedUnicode of protectedSet) {
    if (totalBytes <= maxHistoryBytes) break;
    const activeUndo = undoMap[protectedUnicode];
    if (activeUndo && activeUndo.length > 1) {
      const nextUndo = [...activeUndo];
      while (totalBytes > maxHistoryBytes && nextUndo.length > 1) {
        const removed = nextUndo.shift()!;
        totalBytes -= estimateGlyphHistoryBytes(removed);
        undoChanged = true;
      }
      undoMap[protectedUnicode] = nextUndo;
    }
  }
  for (const protectedIvsKey of protectedIvsSet) {
    if (totalBytes <= maxHistoryBytes) break;
    const activeUndo = ivsUndoMap[protectedIvsKey];
    if (activeUndo && activeUndo.length > 1) {
      const nextUndo = [...activeUndo];
      while (totalBytes > maxHistoryBytes && nextUndo.length > 1) {
        const removed = nextUndo.shift()!;
        totalBytes -= estimateGlyphHistoryBytes(removed);
        ivsUndoChanged = true;
      }
      ivsUndoMap[protectedIvsKey] = nextUndo;
    }
  }

  return { undoChanged, redoChanged, ivsUndoChanged, ivsRedoChanged };
}
