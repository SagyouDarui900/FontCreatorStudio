import type React from 'react';
import type { FontProject, GlyphData } from '../../types';
import { safeFromCodePoint } from '../../utils/font/compilerHelpers';
import type { EvictionInput, EvictionResult } from './undoRedoBudget';
import { cloneGlyph, touchHistoryGlyphOrder } from './undoRedoHelpers';

export interface ApplySingleGlyphHistoryStepParams {
  unicode: number;
  direction: 'undo' | 'redo';
  selectedUnicode: number;
  activeIvsKey?: string | null;
  effectiveMaxHistoryGlyphs: number;
  projectRef: React.MutableRefObject<FontProject>;
  currentGlyphRef: React.MutableRefObject<GlyphData>;
  historyOrderRef: React.MutableRefObject<number[]>;
  undoStacksRef: React.MutableRefObject<Record<number, GlyphData[]>>;
  redoStacksRef: React.MutableRefObject<Record<number, GlyphData[]>>;
  ivsUndoStacksRef: React.MutableRefObject<Record<string, GlyphData[]>>;
  ivsRedoStacksRef: React.MutableRefObject<Record<string, GlyphData[]>>;
  opSeqOf: (entry: object) => number;
  opSeqRef: React.MutableRefObject<WeakMap<object, number>>;
  redoSeqRef: React.MutableRefObject<WeakMap<object, number>>;
  absentGlyphEntriesRef: React.MutableRefObject<WeakSet<object>>;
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
 * Shared single-entry base glyph Undo/Redo step used by both `undoGlyphStack`
 * and `redoGlyphStack` inside `useUndoRedo`.
 */
export function applySingleGlyphHistoryStep({
  unicode,
  direction,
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
}: ApplySingleGlyphHistoryStepParams): void {
  const sourceStacks = direction === 'undo' ? undoStacksRef.current : redoStacksRef.current;
  const destStacks = direction === 'undo' ? redoStacksRef.current : undoStacksRef.current;
  const stack = sourceStacks[unicode] || [];
  if (stack.length === 0) return;

  const { nextOrder, evicted } = touchHistoryGlyphOrder(
    historyOrderRef.current,
    unicode,
    effectiveMaxHistoryGlyphs
  );
  historyOrderRef.current = nextOrder;

  const target = stack[stack.length - 1];
  const seq = opSeqOf(target);
  const nextSourceStack = stack.slice(0, stack.length - 1);
  // M6: this may undo/redo a glyph other than the selected one;
  // currentGlyphRef is then left alone, and the opposite snapshot
  // comes from the project rather than the selected glyph.
  const isSelected = unicode === selectedUnicode;
  const existingCurrent = isSelected
    ? currentGlyphRef.current
    : projectRef.current.glyphs[unicode];
  const isAbsentEntry = direction === 'undo' && absentGlyphEntriesRef.current.has(target);
  const destList = destStacks[unicode] || [];

  let nextDestStack = destList;
  if (direction === 'undo') {
    if (existingCurrent) {
      const redoEntry = cloneGlyph(existingCurrent);
      opSeqRef.current.set(redoEntry, seq);
      redoSeqRef.current.set(redoEntry, nextSequence());
      nextDestStack = [...destList.slice(-49), redoEntry];
    }
  } else {
    const currentGlyph = existingCurrent || {
      unicode,
      char: safeFromCodePoint(unicode) || '',
      name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
      advanceWidth: projectRef.current.metadata?.unitsPerEm || 1000,
      lsb: 50,
      contours: [],
    };
    const undoEntry = cloneGlyph(currentGlyph);
    opSeqRef.current.set(undoEntry, seq);
    // L9: the glyph does not exist now (it was deleted by undoing an
    // add), so the entry pushed back to the undo stack stands for
    // "did not exist" again and a later Undo deletes it again.
    if (!projectRef.current.glyphs[unicode]) {
      absentGlyphEntriesRef.current.add(undoEntry);
    }
    nextDestStack = [...destList.slice(-49), undoEntry];
  }

  const nextUndoMap =
    direction === 'undo'
      ? { ...undoStacksRef.current, [unicode]: nextSourceStack }
      : { ...undoStacksRef.current, [unicode]: nextDestStack };
  const nextRedoMap =
    direction === 'undo'
      ? { ...redoStacksRef.current, [unicode]: nextDestStack }
      : { ...redoStacksRef.current, [unicode]: nextSourceStack };
  const nextIvsUndoMap = { ...ivsUndoStacksRef.current };
  const nextIvsRedoMap = { ...ivsRedoStacksRef.current };
  const eviction = applyEvictionAndBudget({
    undoMap: nextUndoMap,
    redoMap: nextRedoMap,
    ivsUndoMap: nextIvsUndoMap,
    ivsRedoMap: nextIvsRedoMap,
    evicted,
    protectedUnicodes: [unicode],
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
      redoChanged: true,
      ivsUndoChanged: eviction.ivsUndoChanged,
      ivsRedoChanged: eviction.ivsRedoChanged,
    }
  );

  // L9: an entry marked "did not exist" deletes the glyph instead of
  // restoring an empty placeholder.
  if (isAbsentEntry) {
    if (isSelected) {
      currentGlyphRef.current = {
        unicode,
        char: existingCurrent?.char || safeFromCodePoint(unicode) || '',
        name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
        advanceWidth: projectRef.current.metadata?.unitsPerEm || 1000,
        lsb: 50,
        contours: [],
        modified: false,
      };
    }
    setProject((prevProj) => {
      if (!prevProj.glyphs[unicode]) return prevProj;
      const nextGlyphs = { ...prevProj.glyphs };
      delete nextGlyphs[unicode];
      return { ...prevProj, glyphs: nextGlyphs, updatedAt: Date.now() };
    });
    return;
  }

  // L7: Locking is a guard, not edit content, so Undo/Redo must not flip it.
  const currentLocked = projectRef.current.glyphs[unicode]?.locked;
  const restoredGlyph: GlyphData = {
    ...target,
    locked: currentLocked,
    modified: true,
  };
  if (isSelected) currentGlyphRef.current = restoredGlyph;

  setProject((prevProj) => ({
    ...prevProj,
    glyphs: {
      ...prevProj.glyphs,
      [unicode]: restoredGlyph,
    },
    updatedAt: Date.now(),
  }));
}
