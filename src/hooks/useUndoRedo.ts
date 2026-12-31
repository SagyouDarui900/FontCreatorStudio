import React, { useCallback } from 'react';
import {
  FontProject,
  GlyphData,
  PathContour,
} from '../types';
import {
  areContoursEqual,
  arePixelDataEqual,
  areGlyphsEqual,
  cloneGlyph,
  MAX_HISTORY_GLYPHS,
  MAX_HISTORY_BYTES,
  MAX_PROJECT_HISTORY_ENTRIES,
  ProjectConfigSnapshot,
  snapshotProjectConfig,
  projectConfigsEqual,
  EMPTY_HISTORY_STACK,
  estimateGlyphHistoryBytes,
  BatchUndoPartialResult,
} from './undoRedo/undoRedoHelpers';
import { commitBatchHistoryAction } from './undoRedo/undoRedoCommitBatch';
import { hasAnyHistoryEntry } from './undoRedo/undoRedoStackOps';
import {
  commitSingleHistoryAction,
  pushSingleSnapshotAction,
  setActiveUndoStackAction,
} from './undoRedo/undoRedoSingleCommit';
import { commitAtomicBatchAction } from './undoRedo/undoRedoCommitAtomic';
import { useUndoRedoCore } from './undoRedo/useUndoRedoCore';
import { useUndoRedoSteps } from './undoRedo/useUndoRedoSteps';

export {
  areContoursEqual,
  arePixelDataEqual,
  areGlyphsEqual,
  cloneGlyph,
  MAX_HISTORY_GLYPHS,
  MAX_HISTORY_BYTES,
  MAX_PROJECT_HISTORY_ENTRIES,
  estimateGlyphHistoryBytes,
};
export type { ProjectConfigSnapshot, BatchUndoPartialResult };

interface UseUndoRedoOptions {
  projectRef: React.MutableRefObject<FontProject>;
  currentGlyphRef: React.MutableRefObject<GlyphData>;
  selectedUnicode: number;
  selectedChar: string;
  activeIvsKey?: string | null;
  setSelectedUnicode?: (unicode: number) => void;
  setSelectedChar?: (char: string) => void;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  maxHistoryGlyphs?: number;
  maxHistoryBytes?: number;
  maxProjectHistoryEntries?: number;
  /**
   * Optional toast sink for history warnings (e.g. a batch Undo that
   * could only restore part of its targets because some entries were
   * evicted). When omitted, the warning is still returned from
   * handleUndo / handleRedo so the caller can display it.
   */
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export function useUndoRedo({
  projectRef,
  currentGlyphRef,
  selectedUnicode,
  selectedChar,
  activeIvsKey = null,
  setProject,
  maxHistoryGlyphs = MAX_HISTORY_GLYPHS,
  maxHistoryBytes = MAX_HISTORY_BYTES,
  maxProjectHistoryEntries = MAX_PROJECT_HISTORY_ENTRIES,
  onShowToast,
}: UseUndoRedoOptions) {
  const effectiveMaxHistoryGlyphs =
    Number.isFinite(maxHistoryGlyphs) && maxHistoryGlyphs > 0
      ? Math.max(1, Math.round(maxHistoryGlyphs))
      : MAX_HISTORY_GLYPHS;
  const effectiveMaxProjectHistoryEntries =
    Number.isFinite(maxProjectHistoryEntries) && maxProjectHistoryEntries > 0
      ? Math.max(1, Math.round(maxProjectHistoryEntries))
      : MAX_PROJECT_HISTORY_ENTRIES;

  const core = useUndoRedoCore({
    projectRef,
    activeIvsKey,
    maxHistoryBytes,
    onShowToast,
  });

  const {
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
    batchIdMapRef,
    batchTargetsRef,
    nextSequence,
    syncHistoryMaps,
    applyEvictionAndBudget,
    clearHistory,
  } = core;

  const currentUndoStack = activeIvsKey
    ? ivsUndoStacks[activeIvsKey] || EMPTY_HISTORY_STACK
    : undoStacks[selectedUnicode] || EMPTY_HISTORY_STACK;
  const currentRedoStack = activeIvsKey
    ? ivsRedoStacks[activeIvsKey] || EMPTY_HISTORY_STACK
    : redoStacks[selectedUnicode] || EMPTY_HISTORY_STACK;

  const commitHistory = useCallback(
    (targetUnicode?: number) => {
      commitSingleHistoryAction({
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
      });
    },
    [
      activeIvsKey,
      selectedUnicode,
      selectedChar,
      projectRef,
      applyEvictionAndBudget,
      effectiveMaxHistoryGlyphs,
      nextSequence,
      syncHistoryMaps,
      undoStacksRef,
      redoStacksRef,
      ivsUndoStacksRef,
      ivsRedoStacksRef,
      historyOrderRef,
      ivsHistoryOrderRef,
      opSeqRef,
      absentGlyphEntriesRef,
    ]
  );

  const commitBatchHistory = useCallback(
    (targetUnicodes: number[], targetIvsKeys?: string[]) => {
      commitBatchHistoryAction({
        targetUnicodes,
        targetIvsKeys,
        selectedUnicode,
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
        absentIvsEntriesRef,
        ivsVariantMetaMapRef,
        nextSequence,
        applyEvictionAndBudget,
        syncHistoryMaps,
      });
    },
    [
      selectedUnicode,
      projectRef,
      applyEvictionAndBudget,
      effectiveMaxHistoryGlyphs,
      activeIvsKey,
      nextSequence,
      syncHistoryMaps,
      undoStacksRef,
      redoStacksRef,
      ivsUndoStacksRef,
      ivsRedoStacksRef,
      historyOrderRef,
      ivsHistoryOrderRef,
      opSeqRef,
      absentGlyphEntriesRef,
      absentIvsEntriesRef,
      ivsVariantMetaMapRef,
    ]
  );

  /**
   * Snapshot the current project-level config (metadata, kerning, OpenType
   * features, mojikumi settings) so a config-only change can be undone.
   * Call before the change is applied. Consecutive identical snapshots
   * are ignored, and the redo stack is cleared like commitHistory does.
   */
  const commitProjectHistory = useCallback(() => {
    const snapshot = snapshotProjectConfig(projectRef.current);
    const last =
      projectUndoStackRef.current.length > 0
        ? projectUndoStackRef.current[projectUndoStackRef.current.length - 1]
        : null;
    if (last && projectConfigsEqual(last, snapshot)) return;
    // Stamp the snapshot with the operation sequence so Undo/Redo can
    // compare it against the most recent glyph (or IVS) entry and undo
    // whichever operation happened last.
    opSeqRef.current.set(snapshot, nextSequence());
    const nextUndo = [...projectUndoStackRef.current.slice(-(effectiveMaxProjectHistoryEntries - 1)), snapshot];
    projectUndoStackRef.current = nextUndo;
    setProjectUndoStack(nextUndo);
    if (projectRedoStackRef.current.length > 0) {
      projectRedoStackRef.current = [];
      setProjectRedoStack([]);
    }
  }, [
    projectRef,
    nextSequence,
    effectiveMaxProjectHistoryEntries,
    projectUndoStackRef,
    projectRedoStackRef,
    setProjectUndoStack,
    setProjectRedoStack,
    opSeqRef,
  ]);

  /**
   * Atomically snapshot multiple glyphs, IVS variants, and/or project config
   * under a single shared batchId so one Ctrl+Z / Redo reverts or restores
   * the entire batch operation together.
   *
   * Like commitHistory / commitBatchHistory, a target whose current state
   * is already the top undo entry is not snapshotted again and its Redo
   * stack is left alone, so a no-change batch does not consume Undo steps
   * or discard a usable Redo. For IVS variants the stored collection /
   * note metadata is compared as well, so a metadata-only change still
   * gets an entry. The targets actually snapshotted are recorded by
   * batchId so a later Undo / Redo can detect targets evicted since.
   */
  const commitAtomicBatch = useCallback(
    (
      targetUnicodes: number[],
      targetIvsKeys?: string[],
      options?: { includeProject?: boolean; label?: string }
    ) => {
      commitAtomicBatchAction({
        targetUnicodes,
        targetIvsKeys,
        options,
        selectedUnicode,
        activeIvsKey,
        effectiveMaxHistoryGlyphs,
        effectiveMaxProjectHistoryEntries,
        projectRef,
        undoStacksRef,
        redoStacksRef,
        ivsUndoStacksRef,
        ivsRedoStacksRef,
        projectUndoStackRef,
        projectRedoStackRef,
        setProjectUndoStack,
        setProjectRedoStack,
        historyOrderRef,
        ivsHistoryOrderRef,
        opSeqRef,
        batchIdMapRef,
        batchTargetsRef,
        absentGlyphEntriesRef,
        absentIvsEntriesRef,
        ivsVariantMetaMapRef,
        nextSequence,
        applyEvictionAndBudget,
        syncHistoryMaps,
      });
    },
    [
      selectedUnicode,
      activeIvsKey,
      projectRef,
      applyEvictionAndBudget,
      effectiveMaxHistoryGlyphs,
      effectiveMaxProjectHistoryEntries,
      nextSequence,
      syncHistoryMaps,
      undoStacksRef,
      redoStacksRef,
      ivsUndoStacksRef,
      ivsRedoStacksRef,
      projectUndoStackRef,
      projectRedoStackRef,
      setProjectUndoStack,
      setProjectRedoStack,
      historyOrderRef,
      ivsHistoryOrderRef,
      opSeqRef,
      batchIdMapRef,
      batchTargetsRef,
      absentGlyphEntriesRef,
      absentIvsEntriesRef,
      ivsVariantMetaMapRef,
    ]
  );

  /**
   * Remove the most recent undo entry for a glyph, but only when its
   * contours still match `expectedContours`. A cancelled transform drag
   * commits history in a RAF callback and then restores the pre-drag
   * contours, leaving a phantom entry whose contours equal the restored
   * ones; discarding exactly that entry makes the next Ctrl+Z undo the
   * previous real edit. When no history was committed (the RAF never
   * fired) the top entry does not match and nothing is removed, so a
   * legitimate earlier entry is never lost.
   */
  const discardLastHistoryEntry = useCallback(
    (expectedContours?: PathContour[], targetUnicode?: number): boolean => {
      if (targetUnicode === undefined && activeIvsKey) {
        const stack = ivsUndoStacksRef.current[activeIvsKey] || [];
        if (stack.length === 0) return false;
        const top = stack[stack.length - 1];
        if (expectedContours && !areContoursEqual(top.contours || [], expectedContours)) {
          return false;
        }
        const nextUndoMap = {
          ...ivsUndoStacksRef.current,
          [activeIvsKey]: stack.slice(0, stack.length - 1),
        };
        ivsUndoStacksRef.current = nextUndoMap;
        setIvsUndoStacks(nextUndoMap);
        return true;
      }

      const unicode = targetUnicode ?? selectedUnicode;
      const stack = undoStacksRef.current[unicode] || [];
      if (stack.length === 0) return false;
      const top = stack[stack.length - 1];
      if (expectedContours && !areContoursEqual(top.contours || [], expectedContours)) {
        return false;
      }
      const nextUndoMap = {
        ...undoStacksRef.current,
        [unicode]: stack.slice(0, stack.length - 1),
      };
      undoStacksRef.current = nextUndoMap;
      setUndoStacks(nextUndoMap);
      return true;
    },
    [activeIvsKey, selectedUnicode, ivsUndoStacksRef, setIvsUndoStacks, undoStacksRef, setUndoStacks]
  );

  const { handleUndo, handleRedo } = useUndoRedoSteps({
    core,
    selectedUnicode,
    activeIvsKey,
    currentGlyphRef,
    projectRef,
    setProject,
    effectiveMaxHistoryGlyphs,
    effectiveMaxProjectHistoryEntries,
  });

  const pushSnapshot = useCallback(
    (glyph: GlyphData, targetUnicode?: number) => {
      pushSingleSnapshotAction({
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
      });
    },
    [
      activeIvsKey,
      selectedUnicode,
      applyEvictionAndBudget,
      effectiveMaxHistoryGlyphs,
      nextSequence,
      syncHistoryMaps,
      undoStacksRef,
      redoStacksRef,
      ivsUndoStacksRef,
      ivsRedoStacksRef,
      historyOrderRef,
      ivsHistoryOrderRef,
      opSeqRef,
    ]
  );

  const setUndoStack = useCallback(
    (action: React.SetStateAction<GlyphData[]>) => {
      setActiveUndoStackAction({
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
      });
    },
    [
      activeIvsKey,
      selectedUnicode,
      applyEvictionAndBudget,
      effectiveMaxHistoryGlyphs,
      nextSequence,
      syncHistoryMaps,
      undoStacksRef,
      redoStacksRef,
      ivsUndoStacksRef,
      ivsRedoStacksRef,
      historyOrderRef,
      ivsHistoryOrderRef,
      opSeqRef,
    ]
  );

  return {
    undoStack: currentUndoStack,
    redoStack: currentRedoStack,
    undoStacks,
    redoStacks,
    ivsUndoStacks,
    ivsRedoStacks,
    setUndoStack,
    pushSnapshot,
    commitHistory,
    commitBatchHistory,
    commitAtomicBatch,
    commitProjectHistory,
    discardLastHistoryEntry,
    clearHistory,
    handleUndo,
    handleRedo,
    // The project stack is reachable whenever its entries exist, including
    // while an IVS variant is being edited: project-level changes are
    // unrelated to the IVS glyph, so they are no longer disabled by IVS
    // editing. handleUndo/handleRedo still pick the most recent operation
    // first by sequence number.
    //
    // M6: Undo/Redo stay enabled while ANY glyph (not only the selected
    // one) still has history, because handleUndo falls back to the most
    // recent entry of another glyph.
    canUndo: hasAnyHistoryEntry(undoStacks, ivsUndoStacks, projectUndoStack),
    canRedo: hasAnyHistoryEntry(redoStacks, ivsRedoStacks, projectRedoStack),
  };
}
