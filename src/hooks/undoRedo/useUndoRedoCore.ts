import React, { useCallback, useRef, useState } from 'react';
import { FontProject, GlyphData } from '../../types';
import {
  BatchTargets,
  BatchUndoPartialResult,
  IvsVariantMeta,
  ProjectConfigSnapshot,
} from './undoRedoHelpers';
import {
  applyEvictionAndBudgetToMaps,
  type EvictionInput,
  type EvictionResult,
} from './undoRedoBudget';
import {
  computeMissingBatchTargets,
  findNewestGlyphOrIvsEntry,
  findNewestIvsEntry,
  formatCrossBoundaryBatchToast,
  formatPartialBatchToast,
} from './undoRedoSequence';

interface UseUndoRedoCoreParams {
  projectRef: React.MutableRefObject<FontProject>;
  activeIvsKey: string | null;
  maxHistoryBytes: number;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export function useUndoRedoCore({
  projectRef,
  activeIvsKey,
  maxHistoryBytes,
  onShowToast,
}: UseUndoRedoCoreParams) {
  // Store undo & redo histories isolated per glyph Unicode to prevent cross-glyph warping and contamination
  const [undoStacks, setUndoStacks] = useState<Record<number, GlyphData[]>>({});
  const [redoStacks, setRedoStacks] = useState<Record<number, GlyphData[]>>({});

  // Isolated undo/redo stacks for IVS variant glyphs keyed by IvsGlyphVariant.id
  const [ivsUndoStacks, setIvsUndoStacks] = useState<Record<string, GlyphData[]>>({});
  const [ivsRedoStacks, setIvsRedoStacks] = useState<Record<string, GlyphData[]>>({});
  const ivsUndoStacksRef = useRef<Record<string, GlyphData[]>>({});
  const ivsRedoStacksRef = useRef<Record<string, GlyphData[]>>({});

  // Project-level undo/redo for data the per-glyph stacks cannot restore:
  // metadata, kerning, OpenType features and mojikumi settings. These
  // stacks hold config-only snapshots; glyph edits never touch them.
  const [projectUndoStack, setProjectUndoStack] = useState<ProjectConfigSnapshot[]>([]);
  const [projectRedoStack, setProjectRedoStack] = useState<ProjectConfigSnapshot[]>([]);
  const projectUndoStackRef = useRef<ProjectConfigSnapshot[]>([]);
  const projectRedoStackRef = useRef<ProjectConfigSnapshot[]>([]);

  // Keep synchronous mirrors so Undo/Redo never invoke sibling setState/setProject inside another updater
  const undoStacksRef = useRef<Record<number, GlyphData[]>>({});
  const redoStacksRef = useRef<Record<number, GlyphData[]>>({});
  const historyOrderRef = useRef<number[]>([]);
  // MRU order of IVS variant keys with history, capped at MAX_HISTORY_GLYPHS
  // like the base-glyph order. Used by the shared eviction below.
  const ivsHistoryOrderRef = useRef<string[]>([]);

  // History entries that stand for "this glyph did not exist" (L9).
  // commitHistory for a missing glyph pushes a placeholder glyph marked
  // here; undoing it deletes the glyph instead of restoring an empty
  // placeholder, so undoing an add-only import removes the added glyph.
  // The marker lives in a WeakSet, not on the glyph, so it never leaks
  // into the project or a saved file.
  const absentGlyphEntriesRef = useRef(new WeakSet<object>());
  const absentIvsEntriesRef = useRef(new WeakSet<object>());
  const ivsVariantMetaMapRef = useRef(new WeakMap<object, IvsVariantMeta>());

  // Monotonic operation sequence shared by the glyph, IVS and project
  // histories. Every committed entry is stamped with the sequence number
  // of its operation (see opSeqRef); Undo compares the top entries of the
  // candidate stacks by that number and undoes the most recent operation
  // first, so a project-level change made after a glyph edit is undone
  // before that edit instead of being unreachable behind it. A second
  // number (see redoSeqRef) records when an entry was moved to a redo
  // stack by an Undo; Redo compares that number instead, because the
  // order operations were undone is not the same as the order they were
  // committed once new operations interleave with Undos. An entry moved
  // back to an undo stack by a Redo keeps its original operation number.
  const sequenceRef = useRef(0);
  const opSeqRef = useRef(new WeakMap<object, number>());
  const redoSeqRef = useRef(new WeakMap<object, number>());
  const batchIdMapRef = useRef(new WeakMap<object, string>());
  // Batch targets recorded at commit time (see commitAtomicBatch). Undo /
  // Redo compare the recorded targets against the entries they actually
  // find, so a target whose entry was evicted is detected and reported
  // instead of silently leaving that glyph un-restored.
  const batchTargetsRef = useRef(new Map<string, BatchTargets>());
  // Toast sink kept in a ref so the Undo/Redo callbacks stay stable even
  // when the caller's toast function identity changes.
  const onShowToastRef = useRef(onShowToast);
  onShowToastRef.current = onShowToast;

  const notifyBatchPartial = useCallback(
    (
      operation: 'Undo' | 'Redo',
      missing: BatchUndoPartialResult
    ): BatchUndoPartialResult => {
      const msg = formatPartialBatchToast(
        operation,
        missing,
        (unicode) => projectRef.current.glyphs[unicode]?.char
      );
      onShowToastRef.current?.(msg, 'warning');
      return missing;
    },
    [projectRef]
  );

  const missingBatchTargets = useCallback(
    (
      batchId: string,
      matchedUnicodes: number[],
      matchedIvsKeys: string[],
      projMatches: boolean
    ): BatchUndoPartialResult | null =>
      computeMissingBatchTargets(
        batchTargetsRef.current.get(batchId),
        matchedUnicodes,
        matchedIvsKeys,
        projMatches
      ),
    []
  );

  const notifyBatchTargets = useCallback(
    (operation: 'Undo' | 'Redo', batchId: string): void => {
      const recorded = batchTargetsRef.current.get(batchId);
      if (!recorded) return;
      const msg = formatCrossBoundaryBatchToast(
        operation,
        recorded,
        activeIvsKey,
        (unicode) => projectRef.current.glyphs[unicode]?.char
      );
      if (msg) onShowToastRef.current?.(msg, 'info');
    },
    [activeIvsKey, projectRef]
  );

  const nextSequence = useCallback((): number => {
    sequenceRef.current += 1;
    return sequenceRef.current;
  }, []);

  const opSeqOf = useCallback((entry: object): number => {
    return opSeqRef.current.get(entry) ?? -1;
  }, []);

  const redoSeqOf = useCallback((entry: object): number => {
    return redoSeqRef.current.get(entry) ?? -1;
  }, []);

  const undoTopSeq = useCallback(
    (stack: readonly object[] | undefined): number => {
      if (!stack || stack.length === 0) return -1;
      return opSeqOf(stack[stack.length - 1]);
    },
    [opSeqOf]
  );

  const redoTopSeq = useCallback(
    (stack: readonly object[] | undefined): number => {
      if (!stack || stack.length === 0) return -1;
      return redoSeqOf(stack[stack.length - 1]);
    },
    [redoSeqOf]
  );

  // Assign refs + state for the four history maps whose contents changed.
  // Callers pass the (possibly copied) maps together with one flag per map.
  const syncHistoryMaps = useCallback(
    (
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
    ) => {
      if (changed.undoChanged) {
        undoStacksRef.current = maps.undoMap;
        setUndoStacks(maps.undoMap);
      }
      if (changed.redoChanged) {
        redoStacksRef.current = maps.redoMap;
        setRedoStacks(maps.redoMap);
      }
      if (changed.ivsUndoChanged) {
        ivsUndoStacksRef.current = maps.ivsUndoMap;
        setIvsUndoStacks(maps.ivsUndoMap);
      }
      if (changed.ivsRedoChanged) {
        ivsRedoStacksRef.current = maps.ivsRedoMap;
        setIvsRedoStacks(maps.ivsRedoMap);
      }
    },
    []
  );

  const applyEvictionAndBudget = useCallback(
    (input: EvictionInput): EvictionResult =>
      applyEvictionAndBudgetToMaps(input, {
        maxHistoryBytes,
        historyOrderRef,
        ivsHistoryOrderRef,
        opSeqRef,
      }),
    [maxHistoryBytes]
  );

  const newestGlyphUndo = useCallback(
    () => findNewestGlyphOrIvsEntry(undoStacksRef.current, ivsUndoStacksRef.current, undoTopSeq),
    [undoTopSeq]
  );

  const newestIvsUndo = useCallback(
    () => findNewestIvsEntry(ivsUndoStacksRef.current, undoTopSeq),
    [undoTopSeq]
  );

  const newestIvsRedo = useCallback(
    () => findNewestIvsEntry(ivsRedoStacksRef.current, redoTopSeq),
    [redoTopSeq]
  );

  const newestGlyphRedo = useCallback(
    () => findNewestGlyphOrIvsEntry(redoStacksRef.current, ivsRedoStacksRef.current, redoTopSeq),
    [redoTopSeq]
  );

  const clearHistory = useCallback(() => {
    undoStacksRef.current = {};
    redoStacksRef.current = {};
    ivsUndoStacksRef.current = {};
    ivsRedoStacksRef.current = {};
    absentGlyphEntriesRef.current = new WeakSet();
    absentIvsEntriesRef.current = new WeakSet();
    ivsVariantMetaMapRef.current = new WeakMap();
    historyOrderRef.current = [];
    ivsHistoryOrderRef.current = [];
    sequenceRef.current = 0;
    opSeqRef.current = new WeakMap();
    redoSeqRef.current = new WeakMap();
    batchIdMapRef.current = new WeakMap();
    batchTargetsRef.current.clear();
    projectUndoStackRef.current = [];
    projectRedoStackRef.current = [];
    setUndoStacks({});
    setRedoStacks({});
    setIvsUndoStacks({});
    setIvsRedoStacks({});
    setProjectUndoStack([]);
    setProjectRedoStack([]);
  }, []);

  return {
    undoStacks,
    setUndoStacks,
    redoStacks,
    ivsUndoStacks,
    setIvsUndoStacks,
    ivsRedoStacks,
    projectUndoStack,
    setProjectUndoStack,
    projectRedoStack,
    setProjectRedoStack,
    undoStacksRef,
    redoStacksRef,
    ivsUndoStacksRef,
    ivsRedoStacksRef,
    projectUndoStackRef,
    projectRedoStackRef,
    historyOrderRef,
    ivsHistoryOrderRef,
    absentGlyphEntriesRef,
    absentIvsEntriesRef,
    ivsVariantMetaMapRef,
    opSeqRef,
    redoSeqRef,
    batchIdMapRef,
    batchTargetsRef,
    notifyBatchPartial,
    missingBatchTargets,
    notifyBatchTargets,
    nextSequence,
    opSeqOf,
    undoTopSeq,
    redoTopSeq,
    syncHistoryMaps,
    applyEvictionAndBudget,
    newestGlyphUndo,
    newestIvsUndo,
    newestIvsRedo,
    newestGlyphRedo,
    clearHistory,
  };
}

export type UndoRedoCore = ReturnType<typeof useUndoRedoCore>;
