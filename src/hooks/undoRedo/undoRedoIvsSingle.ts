import type React from 'react';
import type { FontProject, GlyphData } from '../../types';
import type { EvictionInput, EvictionResult } from './undoRedoBudget';
import {
  cloneGlyph,
  makeAbsentIvsPlaceholder,
  snapshotIvsVariantMeta,
  touchIvsHistoryOrder,
  type IvsVariantMeta,
} from './undoRedoHelpers';
import {
  removeIvsVariantFromProject,
  restoreIvsVariantOnProject,
} from './undoRedoSingleApply';

export interface ApplySingleIvsHistoryStepParams {
  ivsKey: string;
  direction: 'undo' | 'redo';
  selectedUnicode: number;
  activeIvsKey?: string | null;
  effectiveMaxHistoryGlyphs: number;
  projectRef: React.MutableRefObject<FontProject>;
  currentGlyphRef: React.MutableRefObject<GlyphData>;
  ivsHistoryOrderRef: React.MutableRefObject<string[]>;
  undoStacksRef: React.MutableRefObject<Record<number, GlyphData[]>>;
  redoStacksRef: React.MutableRefObject<Record<number, GlyphData[]>>;
  ivsUndoStacksRef: React.MutableRefObject<Record<string, GlyphData[]>>;
  ivsRedoStacksRef: React.MutableRefObject<Record<string, GlyphData[]>>;
  opSeqOf: (entry: object) => number;
  opSeqRef: React.MutableRefObject<WeakMap<object, number>>;
  redoSeqRef: React.MutableRefObject<WeakMap<object, number>>;
  absentIvsEntriesRef: React.MutableRefObject<WeakSet<GlyphData>>;
  ivsVariantMetaMapRef: React.MutableRefObject<WeakMap<GlyphData, IvsVariantMeta>>;
  nextSequence: () => number;
  applyEvictionAndBudget: (input: EvictionInput) => EvictionResult;
  syncHistoryMaps: (
    maps: {
      undoMap: Record<number, GlyphData[]>;
      redoMap: Record<number, GlyphData[]>;
      ivsUndoMap: Record<string, GlyphData[]>;
      ivsRedoMap: Record<string, GlyphData[]>;
    },
    flags: {
      undoChanged: boolean;
      redoChanged: boolean;
      ivsUndoChanged: boolean;
      ivsRedoChanged: boolean;
    }
  ) => void;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
}

/**
 * Shared single-entry IVS variant Undo/Redo step used by both `undoIvsStack`
 * and `redoIvsStack` inside `useUndoRedo`.
 */
export function applySingleIvsHistoryStep({
  ivsKey,
  direction,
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
}: ApplySingleIvsHistoryStepParams): void {
  const sourceStacks = direction === 'undo' ? ivsUndoStacksRef.current : ivsRedoStacksRef.current;
  const destStacks = direction === 'undo' ? ivsRedoStacksRef.current : ivsUndoStacksRef.current;
  const stack = sourceStacks[ivsKey] || [];
  if (stack.length === 0) return;

  const { nextOrder, evicted } = touchIvsHistoryOrder(
    ivsHistoryOrderRef.current,
    ivsKey,
    effectiveMaxHistoryGlyphs
  );
  ivsHistoryOrderRef.current = nextOrder;

  const target = stack[stack.length - 1];
  const seq = opSeqOf(target);
  const nextSourceStack = stack.slice(0, stack.length - 1);
  // M6/H4: an IVS entry can be undone/redone while another glyph is selected;
  // only read/write currentGlyphRef when this variant is the active one.
  const isActiveIvs = activeIvsKey === ivsKey;
  const currentVariant = projectRef.current.ivsVariants?.[ivsKey];
  const isAbsentEntry = absentIvsEntriesRef.current.has(target);
  const targetMeta = ivsVariantMetaMapRef.current.get(target);
  const destList = destStacks[ivsKey] || [];
  let oppositeEntry: GlyphData;
  if (currentVariant) {
    const currentSnapshot = isActiveIvs ? currentGlyphRef.current : currentVariant.glyph;
    oppositeEntry = cloneGlyph(currentSnapshot);
    ivsVariantMetaMapRef.current.set(oppositeEntry, snapshotIvsVariantMeta(currentVariant));
  } else {
    oppositeEntry = cloneGlyph(
      makeAbsentIvsPlaceholder(
        ivsKey,
        projectRef.current.metadata?.unitsPerEm || 1000,
        selectedUnicode
      )
    );
    absentIvsEntriesRef.current.add(oppositeEntry);
  }
  opSeqRef.current.set(oppositeEntry, seq);
  if (direction === 'undo') {
    redoSeqRef.current.set(oppositeEntry, nextSequence());
  }
  const nextDestStack = [...destList.slice(-49), oppositeEntry];

  const nextIvsUndoMap =
    direction === 'undo'
      ? { ...ivsUndoStacksRef.current, [ivsKey]: nextSourceStack }
      : { ...ivsUndoStacksRef.current, [ivsKey]: nextDestStack };
  const nextIvsRedoMap =
    direction === 'undo'
      ? { ...ivsRedoStacksRef.current, [ivsKey]: nextDestStack }
      : { ...ivsRedoStacksRef.current, [ivsKey]: nextSourceStack };
  const nextUndoMap = { ...undoStacksRef.current };
  const nextRedoMap = { ...redoStacksRef.current };
  const eviction = applyEvictionAndBudget({
    undoMap: nextUndoMap,
    redoMap: nextRedoMap,
    ivsUndoMap: nextIvsUndoMap,
    ivsRedoMap: nextIvsRedoMap,
    evictedIvsKeys: evicted,
    protectedUnicodes: [selectedUnicode],
    protectedIvsKeys: [ivsKey],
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
      ivsRedoChanged: true,
    }
  );

  if (isAbsentEntry) {
    if (isActiveIvs) {
      currentGlyphRef.current = makeAbsentIvsPlaceholder(
        ivsKey,
        projectRef.current.metadata?.unitsPerEm || 1000,
        selectedUnicode
      );
    }
    setProject((prevProj) => removeIvsVariantFromProject(prevProj, ivsKey));
    return;
  }

  const restoredGlyph: GlyphData = {
    ...target,
    // L7: keep the lock state the variant glyph has now (see undoGlyphStack).
    locked: currentVariant?.glyph?.locked,
    modified: true,
  };
  if (isActiveIvs) currentGlyphRef.current = restoredGlyph;

  setProject((prevProj) =>
    restoreIvsVariantOnProject(prevProj, ivsKey, restoredGlyph, targetMeta)
  );
}
