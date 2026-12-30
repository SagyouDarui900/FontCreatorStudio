import React, { useState, useCallback, useRef } from 'react';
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
  IvsVariantMeta,
  EMPTY_HISTORY_STACK,
  estimateGlyphHistoryBytes,
  BatchUndoPartialResult,
  BatchTargets,
} from './undoRedo/undoRedoHelpers';
import {
  applyEvictionAndBudgetToMaps,
  type EvictionInput,
  type EvictionResult,
} from './undoRedo/undoRedoBudget';
import {
  computeMissingBatchTargets,
  findNewestGlyphOrIvsEntry,
  findNewestIvsEntry,
  formatCrossBoundaryBatchToast,
  formatPartialBatchToast,
} from './undoRedo/undoRedoSequence';
import { applySingleIvsHistoryStep } from './undoRedo/undoRedoIvsSingle';
import { applySingleGlyphHistoryStep } from './undoRedo/undoRedoGlyphSingle';
import {
  applyProjectStackStep,
  runAtomicBatchStep,
} from './undoRedo/undoRedoAtomicBatch';
import { commitBatchHistoryAction } from './undoRedo/undoRedoCommitBatch';
import { hasAnyHistoryEntry } from './undoRedo/undoRedoStackOps';
import {
  commitSingleHistoryAction,
  pushSingleSnapshotAction,
  setActiveUndoStackAction,
} from './undoRedo/undoRedoSingleCommit';
import { commitAtomicBatchAction } from './undoRedo/undoRedoCommitAtomic';
import { resolveAndDispatchHistoryStep } from './undoRedo/undoRedoDispatchStep';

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

  const currentUndoStack = activeIvsKey
    ? ivsUndoStacks[activeIvsKey] || EMPTY_HISTORY_STACK
    : undoStacks[selectedUnicode] || EMPTY_HISTORY_STACK;
  const currentRedoStack = activeIvsKey
    ? ivsRedoStacks[activeIvsKey] || EMPTY_HISTORY_STACK
    : redoStacks[selectedUnicode] || EMPTY_HISTORY_STACK;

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
    [selectedUnicode, projectRef, applyEvictionAndBudget, effectiveMaxHistoryGlyphs, activeIvsKey, nextSequence, syncHistoryMaps]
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
  }, [projectRef, nextSequence, effectiveMaxProjectHistoryEntries]);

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
    [activeIvsKey, selectedUnicode]
  );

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
    [activeIvsKey, selectedUnicode, currentGlyphRef, projectRef, setProject, applyEvictionAndBudget, effectiveMaxHistoryGlyphs, opSeqOf, syncHistoryMaps, nextSequence]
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
    [selectedUnicode, activeIvsKey, currentGlyphRef, projectRef, setProject, applyEvictionAndBudget, effectiveMaxHistoryGlyphs, opSeqOf, syncHistoryMaps, nextSequence]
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
  }, [projectRef, setProject, opSeqOf, nextSequence, effectiveMaxProjectHistoryEntries]);

  // Undo the most recent operation, whichever kind it was: compare the
  // sequence numbers stamped on the top entries of the glyph undo stacks
  // and the project undo stack. While an IVS variant is being edited, a
  // project-level change is no longer blanket-disabled: it is undone
  // whenever it is newer than the newest IVS entry, and the IVS entry is
  // undone whenever it is newer. The base glyph stack stays out of reach
  // while IVS editing is active, as before.
  //
  // M6 / H4: the glyph candidate is the most recent entry across ALL
  // base glyphs, not only the selected one. A batch operation (UPM
  // scaling, batch synthesis) registers one entry per glyph after the
  // project entry, so the project entry is deferred until every glyph
  // entry stamped after it has been undone, and the Undo button stays
  // enabled while any glyph still has history.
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
    [activeIvsKey, selectedUnicode, currentGlyphRef, projectRef, setProject, applyEvictionAndBudget, effectiveMaxHistoryGlyphs, opSeqOf, syncHistoryMaps, nextSequence]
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
    [selectedUnicode, activeIvsKey, currentGlyphRef, projectRef, setProject, applyEvictionAndBudget, effectiveMaxHistoryGlyphs, opSeqOf, syncHistoryMaps, nextSequence]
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
  }, [projectRef, setProject, opSeqOf, nextSequence, effectiveMaxProjectHistoryEntries]);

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
    ]
  );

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
    [activeIvsKey, selectedUnicode, applyEvictionAndBudget, effectiveMaxHistoryGlyphs, nextSequence, syncHistoryMaps]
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
    [activeIvsKey, selectedUnicode, applyEvictionAndBudget, effectiveMaxHistoryGlyphs, nextSequence, syncHistoryMaps]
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
