import type React from 'react';
import type { FontProject, GlyphData } from '../../types';
import { safeFromCodePoint } from '../../utils/font/compilerHelpers';
import {
  areGlyphsEqual,
  cloneGlyph,
  deepEqualConfigValues,
  makeAbsentIvsPlaceholder,
  projectConfigsEqual,
  snapshotIvsVariantMeta,
  snapshotProjectConfig,
  touchHistoryGlyphOrder,
  touchIvsHistoryOrder,
  type BatchTargets,
  type IvsVariantMeta,
  type ProjectConfigSnapshot,
} from './undoRedoHelpers';
import type { EvictionInput, EvictionResult } from './undoRedoBudget';
import type { SyncHistoryMapsFn } from './undoRedoSingleCommit';

export interface CommitAtomicBatchParams {
  targetUnicodes: number[];
  targetIvsKeys?: string[];
  options?: { includeProject?: boolean; label?: string };
  selectedUnicode: number;
  activeIvsKey?: string | null;
  effectiveMaxHistoryGlyphs: number;
  effectiveMaxProjectHistoryEntries: number;
  projectRef: React.MutableRefObject<FontProject>;
  undoStacksRef: React.MutableRefObject<Record<number, GlyphData[]>>;
  redoStacksRef: React.MutableRefObject<Record<number, GlyphData[]>>;
  ivsUndoStacksRef: React.MutableRefObject<Record<string, GlyphData[]>>;
  ivsRedoStacksRef: React.MutableRefObject<Record<string, GlyphData[]>>;
  projectUndoStackRef: React.MutableRefObject<ProjectConfigSnapshot[]>;
  projectRedoStackRef: React.MutableRefObject<ProjectConfigSnapshot[]>;
  setProjectUndoStack: React.Dispatch<React.SetStateAction<ProjectConfigSnapshot[]>>;
  setProjectRedoStack: React.Dispatch<React.SetStateAction<ProjectConfigSnapshot[]>>;
  historyOrderRef: React.MutableRefObject<number[]>;
  ivsHistoryOrderRef: React.MutableRefObject<string[]>;
  opSeqRef: React.MutableRefObject<WeakMap<object, number>>;
  batchIdMapRef: React.MutableRefObject<WeakMap<object, string>>;
  batchTargetsRef: React.MutableRefObject<Map<string, BatchTargets>>;
  absentGlyphEntriesRef: React.MutableRefObject<WeakSet<object>>;
  absentIvsEntriesRef: React.MutableRefObject<WeakSet<object>>;
  ivsVariantMetaMapRef: React.MutableRefObject<WeakMap<object, IvsVariantMeta>>;
  nextSequence: () => number;
  applyEvictionAndBudget: (input: EvictionInput) => EvictionResult;
  syncHistoryMaps: SyncHistoryMapsFn;
}

export function commitAtomicBatchAction({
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
}: CommitAtomicBatchParams): void {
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
}
