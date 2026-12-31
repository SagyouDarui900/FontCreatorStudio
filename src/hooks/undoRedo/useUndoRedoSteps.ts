import React, { useCallback } from 'react';
import { FontProject, GlyphData } from '../../types';
import { BatchUndoPartialResult } from './undoRedoHelpers';
import { applySingleIvsHistoryStep } from './undoRedoIvsSingle';
import { applySingleGlyphHistoryStep } from './undoRedoGlyphSingle';
import {
  applyProjectStackStep,
  runAtomicBatchStep,
} from './undoRedoAtomicBatch';
import { resolveAndDispatchHistoryStep } from './undoRedoDispatchStep';
import type { UndoRedoCore } from './useUndoRedoCore';

interface UseUndoRedoStepsParams {
  core: UndoRedoCore;
  selectedUnicode: number;
  activeIvsKey: string | null;
  currentGlyphRef: React.MutableRefObject<GlyphData>;
  projectRef: React.MutableRefObject<FontProject>;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  effectiveMaxHistoryGlyphs: number;
  effectiveMaxProjectHistoryEntries: number;
}

export function useUndoRedoSteps({
  core,
  selectedUnicode,
  activeIvsKey,
  currentGlyphRef,
  projectRef,
  setProject,
  effectiveMaxHistoryGlyphs,
  effectiveMaxProjectHistoryEntries,
}: UseUndoRedoStepsParams) {
  const {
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
    absentGlyphEntriesRef,
    absentIvsEntriesRef,
    ivsVariantMetaMapRef,
    opSeqRef,
    redoSeqRef,
    batchIdMapRef,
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
  } = core;

  // Undo one base-glyph entry: pop its undo stack, push the current glyph
  // onto its redo stack carrying the undone operation's sequence number
  // and stamped with a fresh redo-time sequence number (so a later Redo
  // re-applies operations in the reverse order they were undone), and run
  // the shared eviction over the base + IVS maps.
  //
  // L7: the restored glyph keeps the lock state the glyph has now.
  // Locking is a guard, not edit content, so Undo must not flip it.
  // L9: an entry marked "did not exist" deletes the glyph instead of
  // restoring an empty placeholder. M6: this may undo a glyph other than
  // the selected one; currentGlyphRef is then left alone, and the redo
  // snapshot comes from the project, not from the selected glyph.
  const undoGlyphStack = useCallback(
    (unicode: number) => {
      applySingleGlyphHistoryStep({
        unicode,
        direction: 'undo',
        selectedUnicode,
        activeIvsKey,
        effectiveMaxHistoryGlyphs,
        projectRef,
        currentGlyphRef,
        historyOrderRef,
        undoStacksRef,
        redoStacksRef,
        ivsUndoStacksRef,
        ivsRedoStacksRef,
        opSeqOf,
        opSeqRef,
        redoSeqRef,
        absentGlyphEntriesRef,
        nextSequence,
        applyEvictionAndBudget,
        syncHistoryMaps,
        setProject,
      });
    },
    [
      activeIvsKey,
      selectedUnicode,
      currentGlyphRef,
      projectRef,
      setProject,
      applyEvictionAndBudget,
      effectiveMaxHistoryGlyphs,
      opSeqOf,
      syncHistoryMaps,
      nextSequence,
      historyOrderRef,
      undoStacksRef,
      redoStacksRef,
      ivsUndoStacksRef,
      ivsRedoStacksRef,
      opSeqRef,
      redoSeqRef,
      absentGlyphEntriesRef,
    ]
  );

  const undoIvsStack = useCallback(
    (ivsKey: string) => {
      applySingleIvsHistoryStep({
        ivsKey,
        direction: 'undo',
        selectedUnicode,
        activeIvsKey,
        effectiveMaxHistoryGlyphs,
        projectRef,
        currentGlyphRef,
        ivsHistoryOrderRef,
        undoStacksRef,
        redoStacksRef,
        ivsUndoStacksRef,
        ivsRedoStacksRef,
        opSeqOf,
        opSeqRef,
        redoSeqRef,
        absentIvsEntriesRef,
        ivsVariantMetaMapRef,
        nextSequence,
        applyEvictionAndBudget,
        syncHistoryMaps,
        setProject,
      });
    },
    [
      selectedUnicode,
      activeIvsKey,
      currentGlyphRef,
      projectRef,
      setProject,
      applyEvictionAndBudget,
      effectiveMaxHistoryGlyphs,
      opSeqOf,
      syncHistoryMaps,
      nextSequence,
      ivsHistoryOrderRef,
      undoStacksRef,
      redoStacksRef,
      ivsUndoStacksRef,
      ivsRedoStacksRef,
      opSeqRef,
      redoSeqRef,
      absentIvsEntriesRef,
      ivsVariantMetaMapRef,
    ]
  );

  const undoProjectStack = useCallback(() => {
    applyProjectStackStep({
      direction: 'undo',
      projectRef,
      projectUndoStackRef,
      projectRedoStackRef,
      setProjectUndoStack,
      setProjectRedoStack,
      opSeqOf,
      opSeqRef,
      redoSeqRef,
      nextSequence,
      effectiveMaxProjectHistoryEntries,
      setProject,
    });
  }, [
    projectRef,
    setProject,
    opSeqOf,
    nextSequence,
    effectiveMaxProjectHistoryEntries,
    projectUndoStackRef,
    projectRedoStackRef,
    setProjectUndoStack,
    setProjectRedoStack,
    opSeqRef,
    redoSeqRef,
  ]);

  const undoAtomicBatch = useCallback(
    (batchId: string) =>
      runAtomicBatchStep({
        direction: 'undo',
        batchId,
        activeIvsKey,
        selectedUnicode,
        currentGlyphRef,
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
        opSeqOf,
        opSeqRef,
        redoSeqRef,
        batchIdMapRef,
        absentGlyphEntriesRef,
        absentIvsEntriesRef,
        ivsVariantMetaMapRef,
        effectiveMaxHistoryGlyphs,
        effectiveMaxProjectHistoryEntries,
        nextSequence,
        applyEvictionAndBudget,
        syncHistoryMaps,
        missingBatchTargets,
        notifyBatchPartial,
        setProject,
      }),
    [
      activeIvsKey,
      selectedUnicode,
      currentGlyphRef,
      projectRef,
      setProject,
      applyEvictionAndBudget,
      effectiveMaxHistoryGlyphs,
      effectiveMaxProjectHistoryEntries,
      opSeqOf,
      syncHistoryMaps,
      nextSequence,
      missingBatchTargets,
      notifyBatchPartial,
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
      redoSeqRef,
      batchIdMapRef,
      absentGlyphEntriesRef,
      absentIvsEntriesRef,
      ivsVariantMetaMapRef,
    ]
  );

  // Returns the batch targets a batch Undo could not restore (if any);
  // null when the Undo was complete or was not a batch Undo. Callers
  // ignore the return value unless they need to surface the gap
  // themselves; when onShowToast was given, the warning is also shown.
  const handleUndo = useCallback(
    (): BatchUndoPartialResult | null =>
      resolveAndDispatchHistoryStep({
        operation: 'Undo',
        activeIvsKey,
        glyphStacksRef: undoStacksRef,
        ivsStacksRef: ivsUndoStacksRef,
        projectStackRef: projectUndoStackRef,
        batchIdMapRef,
        newestIvs: newestIvsUndo,
        newestGlyph: newestGlyphUndo,
        topSeq: undoTopSeq,
        runAtomicBatch: undoAtomicBatch,
        runGlyphStack: undoGlyphStack,
        runIvsStack: undoIvsStack,
        runProjectStack: undoProjectStack,
        notifyBatchTargets,
      }),
    [
      activeIvsKey,
      newestIvsUndo,
      newestGlyphUndo,
      undoTopSeq,
      undoGlyphStack,
      undoIvsStack,
      undoProjectStack,
      undoAtomicBatch,
      notifyBatchTargets,
      undoStacksRef,
      ivsUndoStacksRef,
      projectUndoStackRef,
      batchIdMapRef,
    ]
  );

  const redoGlyphStack = useCallback(
    (unicode: number) => {
      applySingleGlyphHistoryStep({
        unicode,
        direction: 'redo',
        selectedUnicode,
        activeIvsKey,
        effectiveMaxHistoryGlyphs,
        projectRef,
        currentGlyphRef,
        historyOrderRef,
        undoStacksRef,
        redoStacksRef,
        ivsUndoStacksRef,
        ivsRedoStacksRef,
        opSeqOf,
        opSeqRef,
        redoSeqRef,
        absentGlyphEntriesRef,
        nextSequence,
        applyEvictionAndBudget,
        syncHistoryMaps,
        setProject,
      });
    },
    [
      activeIvsKey,
      selectedUnicode,
      currentGlyphRef,
      projectRef,
      setProject,
      applyEvictionAndBudget,
      effectiveMaxHistoryGlyphs,
      opSeqOf,
      syncHistoryMaps,
      nextSequence,
      historyOrderRef,
      undoStacksRef,
      redoStacksRef,
      ivsUndoStacksRef,
      ivsRedoStacksRef,
      opSeqRef,
      redoSeqRef,
      absentGlyphEntriesRef,
    ]
  );

  const redoIvsStack = useCallback(
    (ivsKey: string) => {
      applySingleIvsHistoryStep({
        ivsKey,
        direction: 'redo',
        selectedUnicode,
        activeIvsKey,
        effectiveMaxHistoryGlyphs,
        projectRef,
        currentGlyphRef,
        ivsHistoryOrderRef,
        undoStacksRef,
        redoStacksRef,
        ivsUndoStacksRef,
        ivsRedoStacksRef,
        opSeqOf,
        opSeqRef,
        redoSeqRef,
        absentIvsEntriesRef,
        ivsVariantMetaMapRef,
        nextSequence,
        applyEvictionAndBudget,
        syncHistoryMaps,
        setProject,
      });
    },
    [
      selectedUnicode,
      activeIvsKey,
      currentGlyphRef,
      projectRef,
      setProject,
      applyEvictionAndBudget,
      effectiveMaxHistoryGlyphs,
      opSeqOf,
      syncHistoryMaps,
      nextSequence,
      ivsHistoryOrderRef,
      undoStacksRef,
      redoStacksRef,
      ivsUndoStacksRef,
      ivsRedoStacksRef,
      opSeqRef,
      redoSeqRef,
      absentIvsEntriesRef,
      ivsVariantMetaMapRef,
    ]
  );

  const redoProjectStack = useCallback(() => {
    applyProjectStackStep({
      direction: 'redo',
      projectRef,
      projectUndoStackRef,
      projectRedoStackRef,
      setProjectUndoStack,
      setProjectRedoStack,
      opSeqOf,
      opSeqRef,
      redoSeqRef,
      nextSequence,
      effectiveMaxProjectHistoryEntries,
      setProject,
    });
  }, [
    projectRef,
    setProject,
    opSeqOf,
    nextSequence,
    effectiveMaxProjectHistoryEntries,
    projectUndoStackRef,
    projectRedoStackRef,
    setProjectUndoStack,
    setProjectRedoStack,
    opSeqRef,
    redoSeqRef,
  ]);

  const redoAtomicBatch = useCallback(
    (batchId: string) =>
      runAtomicBatchStep({
        direction: 'redo',
        batchId,
        activeIvsKey,
        selectedUnicode,
        currentGlyphRef,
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
        opSeqOf,
        opSeqRef,
        redoSeqRef,
        batchIdMapRef,
        absentGlyphEntriesRef,
        absentIvsEntriesRef,
        ivsVariantMetaMapRef,
        effectiveMaxHistoryGlyphs,
        effectiveMaxProjectHistoryEntries,
        nextSequence,
        applyEvictionAndBudget,
        syncHistoryMaps,
        missingBatchTargets,
        notifyBatchPartial,
        setProject,
      }),
    [
      activeIvsKey,
      selectedUnicode,
      currentGlyphRef,
      projectRef,
      setProject,
      applyEvictionAndBudget,
      effectiveMaxHistoryGlyphs,
      effectiveMaxProjectHistoryEntries,
      nextSequence,
      opSeqOf,
      syncHistoryMaps,
      missingBatchTargets,
      notifyBatchPartial,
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
      redoSeqRef,
      batchIdMapRef,
      absentGlyphEntriesRef,
      absentIvsEntriesRef,
      ivsVariantMetaMapRef,
    ]
  );

  // Redo mirrors handleUndo: redo the most recently undone operation
  // first, comparing the redo-time sequence numbers stamped on the top
  // entries of the current glyph (or IVS) redo stack and the project redo
  // stack. An entry moved back to an undo stack by a Redo keeps its
  // original operation sequence number, so the relative order of glyph
  // and project operations is preserved across Undo/Redo cycles.
  // Same return contract as handleUndo (see above).
  const handleRedo = useCallback(
    (): BatchUndoPartialResult | null =>
      resolveAndDispatchHistoryStep({
        operation: 'Redo',
        activeIvsKey,
        glyphStacksRef: redoStacksRef,
        ivsStacksRef: ivsRedoStacksRef,
        projectStackRef: projectRedoStackRef,
        batchIdMapRef,
        newestIvs: newestIvsRedo,
        newestGlyph: newestGlyphRedo,
        topSeq: redoTopSeq,
        runAtomicBatch: redoAtomicBatch,
        runGlyphStack: redoGlyphStack,
        runIvsStack: redoIvsStack,
        runProjectStack: redoProjectStack,
        notifyBatchTargets,
      }),
    [
      activeIvsKey,
      newestIvsRedo,
      newestGlyphRedo,
      redoTopSeq,
      redoGlyphStack,
      redoIvsStack,
      redoProjectStack,
      redoAtomicBatch,
      notifyBatchTargets,
      redoStacksRef,
      ivsRedoStacksRef,
      projectRedoStackRef,
      batchIdMapRef,
    ]
  );

  return {
    handleUndo,
    handleRedo,
  };
}
