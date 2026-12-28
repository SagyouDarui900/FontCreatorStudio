import React, { useState, useCallback, useRef } from 'react';
import {
  FontProject,
  GlyphData,
  PathContour,
} from '../types';
import { safeFromCodePoint } from '../utils/font/compilerHelpers';
import {
  areContoursEqual,
  arePixelDataEqual,
  areGlyphsEqual,
  cloneGlyph,
  MAX_HISTORY_GLYPHS,
  MAX_HISTORY_BYTES,
  MAX_PROJECT_HISTORY_ENTRIES,
  ProjectConfigSnapshot,
  deepEqualConfigValues,
  snapshotProjectConfig,
  projectConfigsEqual,
  IvsVariantMeta,
  snapshotIvsVariantMeta,
  makeAbsentIvsPlaceholder,
  EMPTY_HISTORY_STACK,
  estimateGlyphHistoryBytes,
  touchHistoryGlyphOrder,
  touchIvsHistoryOrder,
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
import {
  hasAnyHistoryEntry,
  stampMissingOpSequences,
} from './undoRedo/undoRedoStackOps';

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
      const uniqueTargets = Array.from(new Set(targetUnicodes || []));
      const uniqueIvsKeys = Array.from(new Set(targetIvsKeys || []));
      const includeProject = Boolean(options?.includeProject);
      if (uniqueTargets.length === 0 && uniqueIvsKeys.length === 0 && !includeProject) return;

      const seq = nextSequence();
      const batchId = `batch_${Date.now()}_${seq}`;

      let order = historyOrderRef.current;
      let ivsOrder = ivsHistoryOrderRef.current;
      const nextUndoMap = { ...undoStacksRef.current };
      const nextRedoMap = { ...redoStacksRef.current };
      const nextIvsUndoMap = { ...ivsUndoStacksRef.current };
      const nextIvsRedoMap = { ...ivsRedoStacksRef.current };
      let undoChanged = false;
      let redoChanged = false;
      let ivsUndoChanged = false;
      let ivsRedoChanged = false;
      const evictedSet = new Set<number>();
      const evictedIvsSet = new Set<string>();
      const addedUnicodes: number[] = [];
      const addedIvsKeys: string[] = [];

      const maxBaseEntries = Math.max(effectiveMaxHistoryGlyphs, uniqueTargets.length);
      for (const unicode of uniqueTargets) {
        const glyphExists = Boolean(projectRef.current.glyphs[unicode]);
        const existingGlyph = projectRef.current.glyphs[unicode] || {
          unicode,
          char: safeFromCodePoint(unicode) || '',
          advanceWidth: projectRef.current.metadata?.unitsPerEm || 1000,
          lsb: 50,
          contours: [],
        };
        const touched = touchHistoryGlyphOrder(order, unicode, maxBaseEntries);
        order = touched.nextOrder;
        for (const ev of touched.evicted) evictedSet.add(ev);

        const currentUndo = nextUndoMap[unicode] || [];
        const last = currentUndo.length > 0 ? currentUndo[currentUndo.length - 1] : null;
        // Same no-change rule as commitHistory / commitBatchHistory: a
        // missing glyph is recorded only when the top entry does not
        // already say "did not exist"; an existing glyph only when it
        // differs from the top entry. Unchanged targets get no entry
        // and keep their Redo stack.
        const lastIsAbsent = last ? absentGlyphEntriesRef.current.has(last) : false;
        const shouldAdd = !glyphExists
          ? !last || !lastIsAbsent
          : !last || !areGlyphsEqual(last, existingGlyph);
        if (!shouldAdd) continue;
        const entry = cloneGlyph(existingGlyph);
        if (!glyphExists) absentGlyphEntriesRef.current.add(entry);
        opSeqRef.current.set(entry, seq);
        batchIdMapRef.current.set(entry, batchId);
        nextUndoMap[unicode] = [...currentUndo.slice(-49), entry];
        undoChanged = true;
        addedUnicodes.push(unicode);
        if (nextRedoMap[unicode] && nextRedoMap[unicode].length > 0) {
          delete nextRedoMap[unicode];
          redoChanged = true;
        }
      }

      const maxIvsEntries = Math.max(effectiveMaxHistoryGlyphs, uniqueIvsKeys.length);
      for (const ivsKey of uniqueIvsKeys) {
        const variant = projectRef.current.ivsVariants?.[ivsKey];
        const touched = touchIvsHistoryOrder(ivsOrder, ivsKey, maxIvsEntries);
        ivsOrder = touched.nextOrder;
        for (const ev of touched.evicted) evictedIvsSet.add(ev);

        const currentUndo = nextIvsUndoMap[ivsKey] || [];
        const last = currentUndo.length > 0 ? currentUndo[currentUndo.length - 1] : null;
        const lastIsAbsent = last ? absentIvsEntriesRef.current.has(last) : false;
        let shouldAdd: boolean;
        if (!variant) {
          shouldAdd = !last || !lastIsAbsent;
        } else if (!last || lastIsAbsent) {
          shouldAdd = true;
        } else {
          // Glyph shape unchanged: still snapshot when the stored
          // collection / note metadata differs, so a metadata-only
          // change (e.g. IVS異体字情報更新) stays undoable. When no
          // stored metadata exists for the top entry, snapshot to be
          // safe instead of assuming nothing changed.
          const lastMeta = ivsVariantMetaMapRef.current.get(last);
          const currentMeta = snapshotIvsVariantMeta(variant);
          shouldAdd =
            !areGlyphsEqual(last, variant.glyph) ||
            !lastMeta ||
            !deepEqualConfigValues(lastMeta, currentMeta);
        }
        if (!shouldAdd) continue;
        const entry = variant
          ? cloneGlyph(variant.glyph)
          : cloneGlyph(
              makeAbsentIvsPlaceholder(
                ivsKey,
                projectRef.current.metadata?.unitsPerEm || 1000,
                selectedUnicode
              )
            );
        if (!variant) {
          absentIvsEntriesRef.current.add(entry);
        } else {
          ivsVariantMetaMapRef.current.set(entry, snapshotIvsVariantMeta(variant));
        }
        opSeqRef.current.set(entry, seq);
        batchIdMapRef.current.set(entry, batchId);
        nextIvsUndoMap[ivsKey] = [...currentUndo.slice(-49), entry];
        ivsUndoChanged = true;
        addedIvsKeys.push(ivsKey);
        if (nextIvsRedoMap[ivsKey] && nextIvsRedoMap[ivsKey].length > 0) {
          delete nextIvsRedoMap[ivsKey];
          ivsRedoChanged = true;
        }
      }

      // Project config: same no-change rule as commitProjectHistory.
      let projectAdded = false;
      let projectSnapshot: ProjectConfigSnapshot | null = null;
      if (includeProject) {
        projectSnapshot = snapshotProjectConfig(projectRef.current);
        const lastProject =
          projectUndoStackRef.current.length > 0
            ? projectUndoStackRef.current[projectUndoStackRef.current.length - 1]
            : null;
        projectAdded = !lastProject || !projectConfigsEqual(lastProject, projectSnapshot);
      }

      // Nothing actually changed: leave history, Redo stacks and the
      // LRU order untouched instead of recording a no-op batch.
      if (addedUnicodes.length === 0 && addedIvsKeys.length === 0 && !projectAdded) return;

      batchTargetsRef.current.set(batchId, {
        unicodes: addedUnicodes,
        ivsKeys: addedIvsKeys,
        includeProject: projectAdded,
      });

      historyOrderRef.current = order;
      ivsHistoryOrderRef.current = ivsOrder;

      if (uniqueTargets.length > 0 || uniqueIvsKeys.length > 0) {
        const budgetResult = applyEvictionAndBudget({
          undoMap: nextUndoMap,
          redoMap: nextRedoMap,
          ivsUndoMap: nextIvsUndoMap,
          ivsRedoMap: nextIvsRedoMap,
          evicted: Array.from(evictedSet),
          evictedIvsKeys: Array.from(evictedIvsSet),
          protectedUnicodes: [selectedUnicode, ...uniqueTargets.slice(-24)],
          protectedIvsKeys: [
            ...(activeIvsKey ? [activeIvsKey] : []),
            ...uniqueIvsKeys.slice(-24),
          ],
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
            ivsUndoChanged: ivsUndoChanged || budgetResult.ivsUndoChanged,
            ivsRedoChanged: ivsRedoChanged || budgetResult.ivsRedoChanged,
          }
        );
      }

      if (includeProject && projectAdded && projectSnapshot) {
        const snapshot = projectSnapshot;
        opSeqRef.current.set(snapshot, seq);
        batchIdMapRef.current.set(snapshot, batchId);
        const nextProjectUndo = [
          ...projectUndoStackRef.current.slice(-(effectiveMaxProjectHistoryEntries - 1)),
          snapshot,
        ];
        projectUndoStackRef.current = nextProjectUndo;
        setProjectUndoStack(nextProjectUndo);
        if (projectRedoStackRef.current.length > 0) {
          projectRedoStackRef.current = [];
          setProjectRedoStack([]);
        }
      }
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
  const handleUndo = useCallback((): BatchUndoPartialResult | null => {
    if (activeIvsKey) {
      const bestIvs = newestIvsUndo();
      const projectStack = projectUndoStackRef.current;
      if (!bestIvs && projectStack.length === 0) return null;
      const useIvs = Boolean(
        bestIvs && (projectStack.length === 0 || bestIvs.seq >= undoTopSeq(projectStack))
      );
      let topEntry: object | undefined;
      if (useIvs && bestIvs) {
        const stack = ivsUndoStacksRef.current[bestIvs.key];
        topEntry = stack && stack.length > 0 ? stack[stack.length - 1] : undefined;
      } else if (projectStack.length > 0) {
        topEntry = projectStack[projectStack.length - 1];
      }
      const batchId = topEntry ? batchIdMapRef.current.get(topEntry) : undefined;
      if (batchId) {
        const partial = undoAtomicBatch(batchId);
        if (!partial) notifyBatchTargets('Undo', batchId);
        return partial;
      } else if (useIvs && bestIvs) {
        undoIvsStack(bestIvs.key);
      } else {
        undoProjectStack();
      }
      return null;
    }

    const bestGlyph = newestGlyphUndo();
    const projectStack = projectUndoStackRef.current;
    if (!bestGlyph && projectStack.length === 0) return null;
    const useGlyph = Boolean(
      bestGlyph && (projectStack.length === 0 || bestGlyph.seq >= undoTopSeq(projectStack))
    );
    let topEntry: object | undefined;
    if (useGlyph && bestGlyph) {
      const stack =
        bestGlyph.kind === 'glyph'
          ? undoStacksRef.current[bestGlyph.unicode]
          : ivsUndoStacksRef.current[bestGlyph.key];
      topEntry = stack && stack.length > 0 ? stack[stack.length - 1] : undefined;
    } else if (projectStack.length > 0) {
      topEntry = projectStack[projectStack.length - 1];
    }
    const batchId = topEntry ? batchIdMapRef.current.get(topEntry) : undefined;
    if (batchId) {
      const partial = undoAtomicBatch(batchId);
      if (!partial) notifyBatchTargets('Undo', batchId);
      return partial;
    }
    if (useGlyph && bestGlyph) {
      if (bestGlyph.kind === 'glyph') undoGlyphStack(bestGlyph.unicode);
      else undoIvsStack(bestGlyph.key);
    } else {
      undoProjectStack();
    }
    return null;
  }, [activeIvsKey, newestIvsUndo, newestGlyphUndo, undoTopSeq, undoGlyphStack, undoIvsStack, undoProjectStack, undoAtomicBatch, notifyBatchTargets]);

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
  const handleRedo = useCallback((): BatchUndoPartialResult | null => {
    if (activeIvsKey) {
      const bestIvs = newestIvsRedo();
      const projectStack = projectRedoStackRef.current;
      if (!bestIvs && projectStack.length === 0) return null;
      const useIvs = Boolean(
        bestIvs && (projectStack.length === 0 || bestIvs.seq >= redoTopSeq(projectStack))
      );
      let topEntry: object | undefined;
      if (useIvs && bestIvs) {
        const stack = ivsRedoStacksRef.current[bestIvs.key];
        topEntry = stack && stack.length > 0 ? stack[stack.length - 1] : undefined;
      } else if (projectStack.length > 0) {
        topEntry = projectStack[projectStack.length - 1];
      }
      const batchId = topEntry ? batchIdMapRef.current.get(topEntry) : undefined;
      if (batchId) {
        const partial = redoAtomicBatch(batchId);
        if (!partial) notifyBatchTargets('Redo', batchId);
        return partial;
      } else if (useIvs && bestIvs) {
        redoIvsStack(bestIvs.key);
      } else {
        redoProjectStack();
      }
      return null;
    }

    const bestGlyph = newestGlyphRedo();
    const projectStack = projectRedoStackRef.current;
    if (!bestGlyph && projectStack.length === 0) return null;
    const useGlyph = Boolean(
      bestGlyph && (projectStack.length === 0 || bestGlyph.seq >= redoTopSeq(projectStack))
    );
    let topEntry: object | undefined;
    if (useGlyph && bestGlyph) {
      const stack =
        bestGlyph.kind === 'glyph'
          ? redoStacksRef.current[bestGlyph.unicode]
          : ivsRedoStacksRef.current[bestGlyph.key];
      topEntry = stack && stack.length > 0 ? stack[stack.length - 1] : undefined;
    } else if (projectStack.length > 0) {
      topEntry = projectStack[projectStack.length - 1];
    }
    const batchId = topEntry ? batchIdMapRef.current.get(topEntry) : undefined;
    if (batchId) {
      const partial = redoAtomicBatch(batchId);
      if (!partial) notifyBatchTargets('Redo', batchId);
      return partial;
    }
    if (useGlyph && bestGlyph) {
      if (bestGlyph.kind === 'glyph') redoGlyphStack(bestGlyph.unicode);
      else redoIvsStack(bestGlyph.key);
    } else {
      redoProjectStack();
    }
    return null;
  }, [activeIvsKey, newestIvsRedo, newestGlyphRedo, redoTopSeq, redoGlyphStack, redoIvsStack, redoProjectStack, redoAtomicBatch, notifyBatchTargets]);

  const pushSnapshot = useCallback(
    (glyph: GlyphData, targetUnicode?: number) => {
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
    },
    [activeIvsKey, selectedUnicode, applyEvictionAndBudget, effectiveMaxHistoryGlyphs, nextSequence, syncHistoryMaps]
  );

  const setUndoStack = useCallback(
    (action: React.SetStateAction<GlyphData[]>) => {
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
