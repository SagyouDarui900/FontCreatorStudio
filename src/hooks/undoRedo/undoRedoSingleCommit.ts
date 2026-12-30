import type React from 'react';
import type { FontProject, GlyphData } from '../../types';
import { safeFromCodePoint } from '../../utils/font/compilerHelpers';
import {
  areGlyphsEqual,
  cloneGlyph,
  touchHistoryGlyphOrder,
  touchIvsHistoryOrder,
} from './undoRedoHelpers';
import type { EvictionInput, EvictionResult } from './undoRedoBudget';
import { stampMissingOpSequences } from './undoRedoStackOps';

export interface HistoryMapRefs {
  undoStacksRef: React.MutableRefObject<Record<number, GlyphData[]>>;
  redoStacksRef: React.MutableRefObject<Record<number, GlyphData[]>>;
  ivsUndoStacksRef: React.MutableRefObject<Record<string, GlyphData[]>>;
  ivsRedoStacksRef: React.MutableRefObject<Record<string, GlyphData[]>>;
  historyOrderRef: React.MutableRefObject<number[]>;
  ivsHistoryOrderRef: React.MutableRefObject<string[]>;
  opSeqRef: React.MutableRefObject<WeakMap<object, number>>;
}

export type SyncHistoryMapsFn = (
  maps: {
    undoMap: Record<number, GlyphData[]>;
    redoMap: Record<number, GlyphData[]>;
    ivsUndoMap: Record<string, GlyphData[]>;
    ivsRedoMap: Record<string, GlyphData[]>;
  },
  changed: {
    undoChanged: boolean;
    redoChanged: boolean;
    ivsUndoChanged: boolean;
    ivsRedoChanged: boolean;
  }
) => void;

export interface CommitSingleHistoryParams extends HistoryMapRefs {
  targetUnicode?: number;
  selectedUnicode: number;
  selectedChar: string;
  activeIvsKey?: string | null;
  effectiveMaxHistoryGlyphs: number;
  projectRef: React.MutableRefObject<FontProject>;
  absentGlyphEntriesRef: React.MutableRefObject<WeakSet<object>>;
  nextSequence: () => number;
  applyEvictionAndBudget: (input: EvictionInput) => EvictionResult;
  syncHistoryMaps: SyncHistoryMapsFn;
}

export function commitSingleHistoryAction({
  targetUnicode,
  selectedUnicode,
  selectedChar,
  activeIvsKey,
  effectiveMaxHistoryGlyphs,
  projectRef,
  undoStacksRef,
  redoStacksRef,
  ivsUndoStacksRef,
  ivsRedoStacksRef,
  historyOrderRef,
  ivsHistoryOrderRef,
  opSeqRef,
  absentGlyphEntriesRef,
  nextSequence,
  applyEvictionAndBudget,
  syncHistoryMaps,
}: CommitSingleHistoryParams): void {
  if (targetUnicode === undefined && activeIvsKey) {
    const variant = projectRef.current.ivsVariants?.[activeIvsKey];
    if (!variant) return;
    const existingGlyph = variant.glyph;
    const { nextOrder, evicted } = touchIvsHistoryOrder(
      ivsHistoryOrderRef.current,
      activeIvsKey,
      effectiveMaxHistoryGlyphs
    );
    ivsHistoryOrderRef.current = nextOrder;
    const currentUndo = ivsUndoStacksRef.current[activeIvsKey] || [];
    const last = currentUndo.length > 0 ? currentUndo[currentUndo.length - 1] : null;
    const nextIvsUndoMap = { ...ivsUndoStacksRef.current };
    const nextIvsRedoMap = { ...ivsRedoStacksRef.current };
    let ivsUndoChanged = false;
    let ivsRedoChanged = false;

    // M4: clear Redo only when an entry was actually added. A
    // no-change commit must not discard a usable Redo stack.
    if (!last || !areGlyphsEqual(last, existingGlyph)) {
      const entry = cloneGlyph(existingGlyph);
      opSeqRef.current.set(entry, nextSequence());
      nextIvsUndoMap[activeIvsKey] = [...currentUndo.slice(-49), entry];
      ivsUndoChanged = true;
      if (nextIvsRedoMap[activeIvsKey] && nextIvsRedoMap[activeIvsKey].length > 0) {
        delete nextIvsRedoMap[activeIvsKey];
        ivsRedoChanged = true;
      }
    }
    const nextUndoMap = { ...undoStacksRef.current };
    const nextRedoMap = { ...redoStacksRef.current };
    const eviction = applyEvictionAndBudget({
      undoMap: nextUndoMap,
      redoMap: nextRedoMap,
      ivsUndoMap: nextIvsUndoMap,
      ivsRedoMap: nextIvsRedoMap,
      evictedIvsKeys: evicted,
      protectedUnicodes: [selectedUnicode],
      protectedIvsKeys: [activeIvsKey],
    });
    syncHistoryMaps(
      {
        undoMap: nextUndoMap,
        redoMap: nextRedoMap,
        ivsUndoMap: nextIvsUndoMap,
        ivsRedoMap: nextIvsRedoMap,
      },
      {
        undoChanged: eviction.undoChanged,
        redoChanged: eviction.redoChanged,
        ivsUndoChanged: ivsUndoChanged || eviction.ivsUndoChanged,
        ivsRedoChanged: ivsRedoChanged || eviction.ivsRedoChanged,
      }
    );
    return;
  }

  const unicode = targetUnicode ?? selectedUnicode;
  const glyphExists = Boolean(projectRef.current.glyphs[unicode]);
  const existingGlyph = projectRef.current.glyphs[unicode] || {
    unicode,
    char: unicode === selectedUnicode ? selectedChar : safeFromCodePoint(unicode) || '',
    advanceWidth: projectRef.current.metadata?.unitsPerEm || 1000,
    lsb: 50,
    contours: [],
  };

  const { nextOrder, evicted } = touchHistoryGlyphOrder(
    historyOrderRef.current,
    unicode,
    effectiveMaxHistoryGlyphs
  );
  historyOrderRef.current = nextOrder;

  const currentUndo = undoStacksRef.current[unicode] || [];
  const last = currentUndo.length > 0 ? currentUndo[currentUndo.length - 1] : null;
  const nextUndoMap = { ...undoStacksRef.current };
  const nextRedoMap = { ...redoStacksRef.current };
  let undoChanged = false;
  let redoChanged = false;

  // L9: a missing glyph is recorded as "did not exist", not as an
  // empty placeholder glyph. Undoing it deletes the glyph.
  const lastIsAbsent = last ? absentGlyphEntriesRef.current.has(last) : false;
  if (!glyphExists) {
    if (!last || !lastIsAbsent) {
      const entry = cloneGlyph(existingGlyph);
      absentGlyphEntriesRef.current.add(entry);
      opSeqRef.current.set(entry, nextSequence());
      nextUndoMap[unicode] = [...currentUndo.slice(-49), entry];
      undoChanged = true;
      if (nextRedoMap[unicode] && nextRedoMap[unicode].length > 0) {
        delete nextRedoMap[unicode];
        redoChanged = true;
      }
    }
  } else if (!last || !areGlyphsEqual(last, existingGlyph)) {
    const entry = cloneGlyph(existingGlyph);
    opSeqRef.current.set(entry, nextSequence());
    nextUndoMap[unicode] = [...currentUndo.slice(-49), entry];
    undoChanged = true;
    // M4: clear Redo only when an entry was actually added. A
    // no-change commit must not discard a usable Redo stack.
    if (nextRedoMap[unicode] && nextRedoMap[unicode].length > 0) {
      delete nextRedoMap[unicode];
      redoChanged = true;
    }
  }

  const nextIvsUndoMap = { ...ivsUndoStacksRef.current };
  const nextIvsRedoMap = { ...ivsRedoStacksRef.current };
  const budgetResult = applyEvictionAndBudget({
    undoMap: nextUndoMap,
    redoMap: nextRedoMap,
    ivsUndoMap: nextIvsUndoMap,
    ivsRedoMap: nextIvsRedoMap,
    evicted,
    protectedUnicodes: [selectedUnicode, unicode],
    protectedIvsKeys: activeIvsKey ? [activeIvsKey] : [],
  });
  syncHistoryMaps(
    {
      undoMap: nextUndoMap,
      redoMap: nextRedoMap,
      ivsUndoMap: nextIvsUndoMap,
      ivsRedoMap: nextIvsRedoMap,
    },
    {
      undoChanged: undoChanged || budgetResult.undoChanged,
      redoChanged: redoChanged || budgetResult.redoChanged,
      ivsUndoChanged: budgetResult.ivsUndoChanged,
      ivsRedoChanged: budgetResult.ivsRedoChanged,
    }
  );
}

export interface PushSingleSnapshotParams extends HistoryMapRefs {
  glyph: GlyphData;
  targetUnicode?: number;
  selectedUnicode: number;
  activeIvsKey?: string | null;
  effectiveMaxHistoryGlyphs: number;
  nextSequence: () => number;
  applyEvictionAndBudget: (input: EvictionInput) => EvictionResult;
  syncHistoryMaps: SyncHistoryMapsFn;
}

export function pushSingleSnapshotAction({
  glyph,
  targetUnicode,
  selectedUnicode,
  activeIvsKey,
  effectiveMaxHistoryGlyphs,
  undoStacksRef,
  redoStacksRef,
  ivsUndoStacksRef,
  ivsRedoStacksRef,
  historyOrderRef,
  ivsHistoryOrderRef,
  opSeqRef,
  nextSequence,
  applyEvictionAndBudget,
  syncHistoryMaps,
}: PushSingleSnapshotParams): void {
  if (targetUnicode === undefined && activeIvsKey) {
    const { nextOrder, evicted } = touchIvsHistoryOrder(
      ivsHistoryOrderRef.current,
      activeIvsKey,
      effectiveMaxHistoryGlyphs
    );
    ivsHistoryOrderRef.current = nextOrder;
    const stack = ivsUndoStacksRef.current[activeIvsKey] || [];
    const entry = cloneGlyph(glyph);
    opSeqRef.current.set(entry, nextSequence());
    const nextIvsUndoMap = {
      ...ivsUndoStacksRef.current,
      [activeIvsKey]: [...stack.slice(-49), entry],
    };
    const nextIvsRedoMap = { ...ivsRedoStacksRef.current };
    let ivsRedoChanged = false;
    if (nextIvsRedoMap[activeIvsKey]?.length) {
      delete nextIvsRedoMap[activeIvsKey];
      ivsRedoChanged = true;
    }
    const nextUndoMap = { ...undoStacksRef.current };
    const nextRedoMap = { ...redoStacksRef.current };
    const eviction = applyEvictionAndBudget({
      undoMap: nextUndoMap,
      redoMap: nextRedoMap,
      ivsUndoMap: nextIvsUndoMap,
      ivsRedoMap: nextIvsRedoMap,
      evictedIvsKeys: evicted,
      protectedUnicodes: [selectedUnicode],
      protectedIvsKeys: [activeIvsKey],
    });
    syncHistoryMaps(
      {
        undoMap: nextUndoMap,
        redoMap: nextRedoMap,
        ivsUndoMap: nextIvsUndoMap,
        ivsRedoMap: nextIvsRedoMap,
      },
      {
        undoChanged: eviction.undoChanged,
        redoChanged: eviction.redoChanged,
        ivsUndoChanged: true,
        ivsRedoChanged: ivsRedoChanged || eviction.ivsRedoChanged,
      }
    );
    return;
  }

  const unicode = targetUnicode ?? glyph.unicode ?? selectedUnicode;
  const { nextOrder, evicted } = touchHistoryGlyphOrder(
    historyOrderRef.current,
    unicode,
    effectiveMaxHistoryGlyphs
  );
  historyOrderRef.current = nextOrder;

  const stack = undoStacksRef.current[unicode] || [];
  const entry = cloneGlyph(glyph);
  opSeqRef.current.set(entry, nextSequence());
  const nextUndoMap: Record<number, GlyphData[]> = {
    ...undoStacksRef.current,
    [unicode]: [...stack.slice(-49), entry],
  };
  const nextRedoMap: Record<number, GlyphData[]> = { ...redoStacksRef.current };
  let redoChanged = false;

  if (nextRedoMap[unicode] && nextRedoMap[unicode].length > 0) {
    delete nextRedoMap[unicode];
    redoChanged = true;
  }

  const nextIvsUndoMap = { ...ivsUndoStacksRef.current };
  const nextIvsRedoMap = { ...ivsRedoStacksRef.current };
  const evictionResult = applyEvictionAndBudget({
    undoMap: nextUndoMap,
    redoMap: nextRedoMap,
    ivsUndoMap: nextIvsUndoMap,
    ivsRedoMap: nextIvsRedoMap,
    evicted,
    protectedUnicodes: [selectedUnicode, unicode],
    protectedIvsKeys: activeIvsKey ? [activeIvsKey] : [],
  });
  syncHistoryMaps(
    {
      undoMap: nextUndoMap,
      redoMap: nextRedoMap,
      ivsUndoMap: nextIvsUndoMap,
      ivsRedoMap: nextIvsRedoMap,
    },
    {
      undoChanged: true,
      redoChanged: redoChanged || evictionResult.redoChanged,
      ivsUndoChanged: evictionResult.ivsUndoChanged,
      ivsRedoChanged: evictionResult.ivsRedoChanged,
    }
  );
}

export interface SetActiveUndoStackParams extends HistoryMapRefs {
  action: React.SetStateAction<GlyphData[]>;
  selectedUnicode: number;
  activeIvsKey?: string | null;
  effectiveMaxHistoryGlyphs: number;
  nextSequence: () => number;
  applyEvictionAndBudget: (input: EvictionInput) => EvictionResult;
  syncHistoryMaps: SyncHistoryMapsFn;
}

export function setActiveUndoStackAction({
  action,
  selectedUnicode,
  activeIvsKey,
  effectiveMaxHistoryGlyphs,
  undoStacksRef,
  redoStacksRef,
  ivsUndoStacksRef,
  ivsRedoStacksRef,
  historyOrderRef,
  ivsHistoryOrderRef,
  opSeqRef,
  nextSequence,
  applyEvictionAndBudget,
  syncHistoryMaps,
}: SetActiveUndoStackParams): void {
  if (activeIvsKey) {
    const { nextOrder, evicted } = touchIvsHistoryOrder(
      ivsHistoryOrderRef.current,
      activeIvsKey,
      effectiveMaxHistoryGlyphs
    );
    ivsHistoryOrderRef.current = nextOrder;
    const currentStack = ivsUndoStacksRef.current[activeIvsKey] || [];
    const nextStack = typeof action === 'function' ? action(currentStack) : action;
    stampMissingOpSequences(nextStack, opSeqRef.current, nextSequence);
    const nextIvsUndoMap = { ...ivsUndoStacksRef.current, [activeIvsKey]: nextStack };
    const nextIvsRedoMap = { ...ivsRedoStacksRef.current };
    const nextUndoMap = { ...undoStacksRef.current };
    const nextRedoMap = { ...redoStacksRef.current };
    const eviction = applyEvictionAndBudget({
      undoMap: nextUndoMap,
      redoMap: nextRedoMap,
      ivsUndoMap: nextIvsUndoMap,
      ivsRedoMap: nextIvsRedoMap,
      evictedIvsKeys: evicted,
      protectedUnicodes: [selectedUnicode],
      protectedIvsKeys: [activeIvsKey],
    });
    syncHistoryMaps(
      {
        undoMap: nextUndoMap,
        redoMap: nextRedoMap,
        ivsUndoMap: nextIvsUndoMap,
        ivsRedoMap: nextIvsRedoMap,
      },
      {
        undoChanged: eviction.undoChanged,
        redoChanged: eviction.redoChanged,
        ivsUndoChanged: true,
        ivsRedoChanged: eviction.ivsRedoChanged,
      }
    );
    return;
  }

  const { nextOrder, evicted } = touchHistoryGlyphOrder(
    historyOrderRef.current,
    selectedUnicode,
    effectiveMaxHistoryGlyphs
  );
  historyOrderRef.current = nextOrder;

  const currentStack = undoStacksRef.current[selectedUnicode] || [];
  const nextStack = typeof action === 'function' ? action(currentStack) : action;
  stampMissingOpSequences(nextStack, opSeqRef.current, nextSequence);
  const nextUndoMap: Record<number, GlyphData[]> = {
    ...undoStacksRef.current,
    [selectedUnicode]: nextStack,
  };
  const nextRedoMap: Record<number, GlyphData[]> = { ...redoStacksRef.current };
  const nextIvsUndoMap = { ...ivsUndoStacksRef.current };
  const nextIvsRedoMap = { ...ivsRedoStacksRef.current };
  const evictionResult = applyEvictionAndBudget({
    undoMap: nextUndoMap,
    redoMap: nextRedoMap,
    ivsUndoMap: nextIvsUndoMap,
    ivsRedoMap: nextIvsRedoMap,
    evicted,
    protectedUnicodes: [selectedUnicode],
    protectedIvsKeys: activeIvsKey ? [activeIvsKey] : [],
  });

  syncHistoryMaps(
    {
      undoMap: nextUndoMap,
      redoMap: nextRedoMap,
      ivsUndoMap: nextIvsUndoMap,
      ivsRedoMap: nextIvsRedoMap,
    },
    {
      undoChanged: true,
      redoChanged: evictionResult.redoChanged,
      ivsUndoChanged: evictionResult.ivsUndoChanged,
      ivsRedoChanged: evictionResult.ivsRedoChanged,
    }
  );
}
