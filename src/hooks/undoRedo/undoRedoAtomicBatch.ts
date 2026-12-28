import type React from 'react';
import type { FontProject, GlyphData } from '../../types';
import {
  snapshotProjectConfig,
  type BatchUndoPartialResult,
  type IvsVariantMeta,
  type ProjectConfigSnapshot,
} from './undoRedoHelpers';
import type { EvictionInput, EvictionResult } from './undoRedoBudget';
import { applyAtomicBatchProjectUpdates } from './undoRedoAtomicApply';
import {
  applyProjectConfigSnapshot,
  findMatchingBatchTargets,
} from './undoRedoBatchMatch';
import {
  processAtomicBatchGlyphTargets,
  processAtomicBatchIvsTargets,
} from './undoRedoBatchLoops';

export interface ApplyProjectStackStepParams {
  direction: 'undo' | 'redo';
  projectRef: React.MutableRefObject<FontProject>;
  projectUndoStackRef: React.MutableRefObject<ProjectConfigSnapshot[]>;
  projectRedoStackRef: React.MutableRefObject<ProjectConfigSnapshot[]>;
  setProjectUndoStack: React.Dispatch<React.SetStateAction<ProjectConfigSnapshot[]>>;
  setProjectRedoStack: React.Dispatch<React.SetStateAction<ProjectConfigSnapshot[]>>;
  opSeqOf: (entry: object) => number;
  opSeqRef: React.MutableRefObject<WeakMap<object, number>>;
  redoSeqRef: React.MutableRefObject<WeakMap<object, number>>;
  nextSequence: () => number;
  effectiveMaxProjectHistoryEntries: number;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
}

/**
 * Pop one project-level config snapshot from the undo or redo stack, push the
 * current snapshot to the opposite stack, and apply the popped snapshot.
 */
export function applyProjectStackStep({
  direction,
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
}: ApplyProjectStackStepParams): void {
  const isUndo = direction === 'undo';
  const sourceStack = isUndo ? projectUndoStackRef.current : projectRedoStackRef.current;
  if (sourceStack.length === 0) return;

  const popped = sourceStack[sourceStack.length - 1];
  const seq = opSeqOf(popped);
  const nextSource = sourceStack.slice(0, sourceStack.length - 1);
  const oppositeSnapshot = snapshotProjectConfig(projectRef.current);
  opSeqRef.current.set(oppositeSnapshot, seq);
  if (isUndo) {
    redoSeqRef.current.set(oppositeSnapshot, nextSequence());
  }

  const destStack = isUndo ? projectRedoStackRef.current : projectUndoStackRef.current;
  const nextDest = [
    ...destStack.slice(-(effectiveMaxProjectHistoryEntries - 1)),
    oppositeSnapshot,
  ];

  if (isUndo) {
    projectUndoStackRef.current = nextSource;
    projectRedoStackRef.current = nextDest;
    setProjectUndoStack(nextSource);
    setProjectRedoStack(nextDest);
  } else {
    projectRedoStackRef.current = nextSource;
    projectUndoStackRef.current = nextDest;
    setProjectRedoStack(nextSource);
    setProjectUndoStack(nextDest);
  }

  setProject((prevProj) => applyProjectConfigSnapshot(prevProj, popped));
}

export interface RunAtomicBatchStepParams {
  direction: 'undo' | 'redo';
  batchId: string;
  activeIvsKey?: string | null;
  selectedUnicode: number;
  currentGlyphRef: React.MutableRefObject<GlyphData>;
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
  opSeqOf: (entry: object) => number;
  opSeqRef: React.MutableRefObject<WeakMap<object, number>>;
  redoSeqRef: React.MutableRefObject<WeakMap<object, number>>;
  batchIdMapRef: React.MutableRefObject<WeakMap<object, string>>;
  absentGlyphEntriesRef: React.MutableRefObject<WeakSet<object>>;
  absentIvsEntriesRef: React.MutableRefObject<WeakSet<object>>;
  ivsVariantMetaMapRef: React.MutableRefObject<WeakMap<object, IvsVariantMeta>>;
  effectiveMaxHistoryGlyphs: number;
  effectiveMaxProjectHistoryEntries: number;
  nextSequence: () => number;
  applyEvictionAndBudget: (input: EvictionInput) => EvictionResult;
  syncHistoryMaps: (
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
  missingBatchTargets: (
    batchId: string,
    matchedUnicodes: number[],
    matchedIvsKeys: string[],
    projMatches: boolean
  ) => BatchUndoPartialResult | null;
  notifyBatchPartial: (
    operation: 'Undo' | 'Redo',
    missing: BatchUndoPartialResult
  ) => BatchUndoPartialResult;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
}

/**
 * Undo or redo every glyph, IVS variant, and optional project config snapshot
 * sharing `batchId` as a single atomic operation.
 */
export function runAtomicBatchStep({
  direction,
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
}: RunAtomicBatchStepParams): BatchUndoPartialResult | null {
  const isUndo = direction === 'undo';
  const projStack = isUndo ? projectUndoStackRef.current : projectRedoStackRef.current;
  const { matchedUnicodes, matchedIvsKeys, projMatches } = findMatchingBatchTargets(
    isUndo ? undoStacksRef.current : redoStacksRef.current,
    isUndo ? ivsUndoStacksRef.current : ivsRedoStacksRef.current,
    projStack,
    batchIdMapRef.current,
    batchId
  );

  if (matchedUnicodes.length === 0 && matchedIvsKeys.length === 0 && !projMatches) return null;

  const partial = missingBatchTargets(batchId, matchedUnicodes, matchedIvsKeys, projMatches);
  const redoSeq = isUndo ? nextSequence() : undefined;

  let order = historyOrderRef.current;
  let ivsOrder = ivsHistoryOrderRef.current;
  const evictedSet = new Set<number>();
  const evictedIvsSet = new Set<string>();
  const nextUndoMap = { ...undoStacksRef.current };
  const nextRedoMap = { ...redoStacksRef.current };
  const nextIvsUndoMap = { ...ivsUndoStacksRef.current };
  const nextIvsRedoMap = { ...ivsRedoStacksRef.current };

  const { order: nextOrder, glyphUpdates } = processAtomicBatchGlyphTargets({
    direction,
    matchedUnicodes,
    sourceMap: isUndo ? nextUndoMap : nextRedoMap,
    destMap: isUndo ? nextRedoMap : nextUndoMap,
    order,
    evictedSet,
    effectiveMaxHistoryGlyphs,
    selectedUnicode,
    activeIvsKey,
    projectRef,
    currentGlyphRef,
    opSeqOf,
    opSeqRef,
    redoSeqRef,
    batchIdMapRef,
    absentGlyphEntriesRef,
    batchId,
    redoSeq,
  });
  order = nextOrder;

  const { ivsOrder: nextIvsOrder, ivsUpdates } = processAtomicBatchIvsTargets({
    matchedIvsKeys,
    sourceMap: isUndo ? nextIvsUndoMap : nextIvsRedoMap,
    destMap: isUndo ? nextIvsRedoMap : nextIvsUndoMap,
    ivsOrder,
    evictedIvsSet,
    effectiveMaxHistoryGlyphs,
    activeIvsKey,
    selectedUnicode,
    projectRef,
    currentGlyphRef,
    opSeqOf,
    opSeqRef,
    redoSeqRef,
    batchIdMapRef,
    absentIvsEntriesRef,
    ivsVariantMetaMapRef,
    batchId,
    redoSeq,
  });
  ivsOrder = nextIvsOrder;

  historyOrderRef.current = order;
  ivsHistoryOrderRef.current = ivsOrder;

  if (matchedUnicodes.length > 0 || matchedIvsKeys.length > 0) {
    const eviction = applyEvictionAndBudget({
      undoMap: nextUndoMap,
      redoMap: nextRedoMap,
      ivsUndoMap: nextIvsUndoMap,
      ivsRedoMap: nextIvsRedoMap,
      evicted: Array.from(evictedSet),
      evictedIvsKeys: Array.from(evictedIvsSet),
      protectedUnicodes: [selectedUnicode, ...matchedUnicodes.slice(-24)],
      protectedIvsKeys: [
        ...(activeIvsKey ? [activeIvsKey] : []),
        ...matchedIvsKeys.slice(-24),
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
        undoChanged: matchedUnicodes.length > 0 || eviction.undoChanged,
        redoChanged: matchedUnicodes.length > 0 || eviction.redoChanged,
        ivsUndoChanged: matchedIvsKeys.length > 0 || eviction.ivsUndoChanged,
        ivsRedoChanged: matchedIvsKeys.length > 0 || eviction.ivsRedoChanged,
      }
    );
  }

  let targetProjectConfig: ProjectConfigSnapshot | null = null;
  if (projMatches) {
    targetProjectConfig = projStack[projStack.length - 1];
    const seq = opSeqOf(targetProjectConfig);
    const nextSource = projStack.slice(0, projStack.length - 1);
    const oppositeSnapshot = snapshotProjectConfig(projectRef.current);
    opSeqRef.current.set(oppositeSnapshot, seq);
    if (isUndo && redoSeq !== undefined) {
      redoSeqRef.current.set(oppositeSnapshot, redoSeq);
    }
    batchIdMapRef.current.set(oppositeSnapshot, batchId);
    const destStack = isUndo ? projectRedoStackRef.current : projectUndoStackRef.current;
    const nextDest = [
      ...destStack.slice(-(effectiveMaxProjectHistoryEntries - 1)),
      oppositeSnapshot,
    ];
    if (isUndo) {
      projectUndoStackRef.current = nextSource;
      projectRedoStackRef.current = nextDest;
      setProjectUndoStack(nextSource);
      setProjectRedoStack(nextDest);
    } else {
      projectRedoStackRef.current = nextSource;
      projectUndoStackRef.current = nextDest;
      setProjectRedoStack(nextSource);
      setProjectUndoStack(nextDest);
    }
  }

  setProject((prevProj) =>
    applyAtomicBatchProjectUpdates(prevProj, glyphUpdates, ivsUpdates, targetProjectConfig)
  );
  if (partial) return notifyBatchPartial(isUndo ? 'Undo' : 'Redo', partial);
  return null;
}
