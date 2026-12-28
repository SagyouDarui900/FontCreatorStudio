import type React from 'react';
import type { FontProject, GlyphData } from '../../types';
import { safeFromCodePoint } from '../../utils/font/compilerHelpers';
import {
  areGlyphsEqual,
  cloneGlyph,
  makeAbsentIvsPlaceholder,
  snapshotIvsVariantMeta,
  touchHistoryGlyphOrder,
  touchIvsHistoryOrder,
  type IvsVariantMeta,
} from './undoRedoHelpers';
import type { EvictionInput, EvictionResult } from './undoRedoBudget';

export interface CommitBatchHistoryActionParams {
  targetUnicodes: number[];
  targetIvsKeys?: string[];
  selectedUnicode: number;
  activeIvsKey?: string | null;
  effectiveMaxHistoryGlyphs: number;
  projectRef: React.MutableRefObject<FontProject>;
  undoStacksRef: React.MutableRefObject<Record<number, GlyphData[]>>;
  redoStacksRef: React.MutableRefObject<Record<number, GlyphData[]>>;
  ivsUndoStacksRef: React.MutableRefObject<Record<string, GlyphData[]>>;
  ivsRedoStacksRef: React.MutableRefObject<Record<string, GlyphData[]>>;
  historyOrderRef: React.MutableRefObject<number[]>;
  ivsHistoryOrderRef: React.MutableRefObject<string[]>;
  opSeqRef: React.MutableRefObject<WeakMap<object, number>>;
  absentGlyphEntriesRef: React.MutableRefObject<WeakSet<object>>;
  absentIvsEntriesRef: React.MutableRefObject<WeakSet<object>>;
  ivsVariantMetaMapRef: React.MutableRefObject<WeakMap<object, IvsVariantMeta>>;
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
}

/**
 * Snapshot multiple base glyphs and/or IVS variants onto their respective undo
 * stacks, updating LRU order, eviction budgets, and clearing redo stacks only
 * for targets that actually gained a new snapshot.
 */
export function commitBatchHistoryAction({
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
}: CommitBatchHistoryActionParams): void {
  const hasUnicodes = Boolean(targetUnicodes && targetUnicodes.length > 0);
  const hasIvs = Boolean(targetIvsKeys && targetIvsKeys.length > 0);
  if (!hasUnicodes && !hasIvs) return;

  if (hasUnicodes) {
    const uniqueTargets = Array.from(new Set(targetUnicodes));
    const maxEntries = Math.max(effectiveMaxHistoryGlyphs, uniqueTargets.length);

    let order = historyOrderRef.current;
    const nextUndoMap = { ...undoStacksRef.current };
    const nextRedoMap = { ...redoStacksRef.current };
    let undoChanged = false;
    let redoChanged = false;
    const evictedSet = new Set<number>();

    for (const unicode of uniqueTargets) {
      const glyphExists = Boolean(projectRef.current.glyphs[unicode]);
      const existingGlyph = projectRef.current.glyphs[unicode] || {
        unicode,
        char: safeFromCodePoint(unicode) || '',
        advanceWidth: projectRef.current.metadata?.unitsPerEm || 1000,
        lsb: 50,
        contours: [],
      };

      const touched = touchHistoryGlyphOrder(order, unicode, maxEntries);
      order = touched.nextOrder;
      for (const ev of touched.evicted) evictedSet.add(ev);

      const currentUndo = nextUndoMap[unicode] || [];
      const last = currentUndo.length > 0 ? currentUndo[currentUndo.length - 1] : null;
      // L9: record a missing glyph as "did not exist" (see commitHistory).
      const lastIsAbsent = last ? absentGlyphEntriesRef.current.has(last) : false;
      const shouldAdd = !glyphExists
        ? !last || !lastIsAbsent
        : !last || !areGlyphsEqual(last, existingGlyph);
      if (shouldAdd) {
        const entry = cloneGlyph(existingGlyph);
        if (!glyphExists) absentGlyphEntriesRef.current.add(entry);
        opSeqRef.current.set(entry, nextSequence());
        nextUndoMap[unicode] = [...currentUndo.slice(-49), entry];
        undoChanged = true;
        // M4: clear Redo only when an entry was actually added.
        if (nextRedoMap[unicode] && nextRedoMap[unicode].length > 0) {
          delete nextRedoMap[unicode];
          redoChanged = true;
        }
      }
    }

    historyOrderRef.current = order;
    const nextIvsUndoMap = { ...ivsUndoStacksRef.current };
    const nextIvsRedoMap = { ...ivsRedoStacksRef.current };
    const budgetResult = applyEvictionAndBudget({
      undoMap: nextUndoMap,
      redoMap: nextRedoMap,
      ivsUndoMap: nextIvsUndoMap,
      ivsRedoMap: nextIvsRedoMap,
      evicted: Array.from(evictedSet),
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
        undoChanged: undoChanged || budgetResult.undoChanged,
        redoChanged: redoChanged || budgetResult.redoChanged,
        ivsUndoChanged: budgetResult.ivsUndoChanged,
        ivsRedoChanged: budgetResult.ivsRedoChanged,
      }
    );
  }

  if (hasIvs && targetIvsKeys) {
    const uniqueIvsKeys = Array.from(new Set(targetIvsKeys));
    const maxEntries = Math.max(effectiveMaxHistoryGlyphs, uniqueIvsKeys.length);
    let ivsOrder = ivsHistoryOrderRef.current;
    const nextIvsUndoMap = { ...ivsUndoStacksRef.current };
    const nextIvsRedoMap = { ...ivsRedoStacksRef.current };
    let ivsUndoChanged = false;
    let ivsRedoChanged = false;
    const evictedIvsSet = new Set<string>();

    for (const ivsKey of uniqueIvsKeys) {
      const variant = projectRef.current.ivsVariants?.[ivsKey];
      const touched = touchIvsHistoryOrder(ivsOrder, ivsKey, maxEntries);
      ivsOrder = touched.nextOrder;
      for (const ev of touched.evicted) evictedIvsSet.add(ev);
      const currentUndo = nextIvsUndoMap[ivsKey] || [];
      const last = currentUndo.length > 0 ? currentUndo[currentUndo.length - 1] : null;
      const lastIsAbsent = last ? absentIvsEntriesRef.current.has(last) : false;

      if (!variant) {
        if (!last || !lastIsAbsent) {
          const entry = cloneGlyph(
            makeAbsentIvsPlaceholder(
              ivsKey,
              projectRef.current.metadata?.unitsPerEm || 1000,
              selectedUnicode
            )
          );
          absentIvsEntriesRef.current.add(entry);
          opSeqRef.current.set(entry, nextSequence());
          nextIvsUndoMap[ivsKey] = [...currentUndo.slice(-49), entry];
          ivsUndoChanged = true;
          if (nextIvsRedoMap[ivsKey] && nextIvsRedoMap[ivsKey].length > 0) {
            delete nextIvsRedoMap[ivsKey];
            ivsRedoChanged = true;
          }
        }
      } else {
        const existingGlyph = variant.glyph;
        if (!last || lastIsAbsent || !areGlyphsEqual(last, existingGlyph)) {
          const entry = cloneGlyph(existingGlyph);
          ivsVariantMetaMapRef.current.set(entry, snapshotIvsVariantMeta(variant));
          opSeqRef.current.set(entry, nextSequence());
          nextIvsUndoMap[ivsKey] = [...currentUndo.slice(-49), entry];
          ivsUndoChanged = true;
          // M4: clear Redo only when an entry was actually added.
          if (nextIvsRedoMap[ivsKey] && nextIvsRedoMap[ivsKey].length > 0) {
            delete nextIvsRedoMap[ivsKey];
            ivsRedoChanged = true;
          }
        }
      }
    }

    ivsHistoryOrderRef.current = ivsOrder;
    const nextUndoMap = { ...undoStacksRef.current };
    const nextRedoMap = { ...redoStacksRef.current };
    const eviction = applyEvictionAndBudget({
      undoMap: nextUndoMap,
      redoMap: nextRedoMap,
      ivsUndoMap: nextIvsUndoMap,
      ivsRedoMap: nextIvsRedoMap,
      evictedIvsKeys: Array.from(evictedIvsSet),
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
        undoChanged: eviction.undoChanged,
        redoChanged: eviction.redoChanged,
        ivsUndoChanged: ivsUndoChanged || eviction.ivsUndoChanged,
        ivsRedoChanged: ivsRedoChanged || eviction.ivsRedoChanged,
      }
    );
  }
}
