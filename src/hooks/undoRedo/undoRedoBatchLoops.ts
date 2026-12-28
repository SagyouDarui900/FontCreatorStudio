import type React from 'react';
import type { FontProject, GlyphData } from '../../types';
import { safeFromCodePoint } from '../../utils/font/compilerHelpers';
import {
  cloneGlyph,
  makeAbsentIvsPlaceholder,
  snapshotIvsVariantMeta,
  touchHistoryGlyphOrder,
  touchIvsHistoryOrder,
  type IvsVariantMeta,
} from './undoRedoHelpers';
import type { AtomicGlyphUpdate, AtomicIvsUpdate } from './undoRedoAtomicApply';

export interface ProcessAtomicBatchIvsParams {
  matchedIvsKeys: string[];
  sourceMap: Record<string, GlyphData[]>;
  destMap: Record<string, GlyphData[]>;
  ivsOrder: string[];
  evictedIvsSet: Set<string>;
  effectiveMaxHistoryGlyphs: number;
  activeIvsKey?: string | null;
  selectedUnicode: number;
  projectRef: React.MutableRefObject<FontProject>;
  currentGlyphRef: React.MutableRefObject<GlyphData>;
  opSeqOf: (entry: object) => number;
  opSeqRef: React.MutableRefObject<WeakMap<object, number>>;
  redoSeqRef: React.MutableRefObject<WeakMap<object, number>>;
  batchIdMapRef: React.MutableRefObject<WeakMap<object, string>>;
  absentIvsEntriesRef: React.MutableRefObject<WeakSet<GlyphData>>;
  ivsVariantMetaMapRef: React.MutableRefObject<WeakMap<GlyphData, IvsVariantMeta>>;
  batchId: string;
  /** Defined only during Undo to stamp the redo sequence number onto created redo entries. */
  redoSeq?: number;
}

/**
 * Shared IVS variant loop for both `undoAtomicBatch` and `redoAtomicBatch`.
 * Mutates `sourceMap`, `destMap`, `evictedIvsSet`, and `currentGlyphRef` (when
 * the active IVS variant is affected), returning the updated LRU order and
 * project updates to apply atomically.
 */
export function processAtomicBatchIvsTargets({
  matchedIvsKeys,
  sourceMap,
  destMap,
  ivsOrder: initialIvsOrder,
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
}: ProcessAtomicBatchIvsParams): { ivsOrder: string[]; ivsUpdates: AtomicIvsUpdate[] } {
  let ivsOrder = initialIvsOrder;
  const ivsUpdates: AtomicIvsUpdate[] = [];
  const cap = Math.max(effectiveMaxHistoryGlyphs, matchedIvsKeys.length);

  for (const ivsKey of matchedIvsKeys) {
    const stack = sourceMap[ivsKey] || [];
    if (stack.length === 0) continue;
    const touched = touchIvsHistoryOrder(ivsOrder, ivsKey, cap);
    ivsOrder = touched.nextOrder;
    for (const ev of touched.evicted) evictedIvsSet.add(ev);

    const target = stack[stack.length - 1];
    const seq = opSeqOf(target);
    sourceMap[ivsKey] = stack.slice(0, stack.length - 1);

    const isActiveIvs = activeIvsKey === ivsKey;
    const currentVariant = projectRef.current.ivsVariants?.[ivsKey];
    const isAbsentEntry = absentIvsEntriesRef.current.has(target);
    const targetMeta = ivsVariantMetaMapRef.current.get(target);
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
    if (redoSeq !== undefined) {
      redoSeqRef.current.set(oppositeEntry, redoSeq);
    }
    batchIdMapRef.current.set(oppositeEntry, batchId);
    const destList = destMap[ivsKey] || [];
    destMap[ivsKey] = [...destList.slice(-49), oppositeEntry];

    if (isAbsentEntry) {
      if (isActiveIvs) {
        currentGlyphRef.current = makeAbsentIvsPlaceholder(
          ivsKey,
          projectRef.current.metadata?.unitsPerEm || 1000,
          selectedUnicode
        );
      }
      ivsUpdates.push({ ivsKey, deleteIvs: true });
    } else {
      const restoredGlyph: GlyphData = {
        ...target,
        locked: currentVariant?.glyph?.locked,
        modified: true,
      };
      if (isActiveIvs) currentGlyphRef.current = restoredGlyph;
      ivsUpdates.push({ ivsKey, deleteIvs: false, restored: restoredGlyph, meta: targetMeta });
    }
  }

  return { ivsOrder, ivsUpdates };
}

export interface ProcessAtomicBatchGlyphsParams {
  direction: 'undo' | 'redo';
  matchedUnicodes: number[];
  sourceMap: Record<number, GlyphData[]>;
  destMap: Record<number, GlyphData[]>;
  order: number[];
  evictedSet: Set<number>;
  effectiveMaxHistoryGlyphs: number;
  selectedUnicode: number;
  activeIvsKey?: string | null;
  projectRef: React.MutableRefObject<FontProject>;
  currentGlyphRef: React.MutableRefObject<GlyphData>;
  opSeqOf: (entry: object) => number;
  opSeqRef: React.MutableRefObject<WeakMap<object, number>>;
  redoSeqRef: React.MutableRefObject<WeakMap<object, number>>;
  batchIdMapRef: React.MutableRefObject<WeakMap<object, string>>;
  absentGlyphEntriesRef: React.MutableRefObject<WeakSet<GlyphData>>;
  batchId: string;
  redoSeq?: number;
}

/**
 * Shared base-glyph loop for both `undoAtomicBatch` and `redoAtomicBatch`.
 * Preserves the exact IVS-editing guard (never reading or overwriting
 * `currentGlyphRef` while `activeIvsKey` is active).
 */
export function processAtomicBatchGlyphTargets({
  direction,
  matchedUnicodes,
  sourceMap,
  destMap,
  order: initialOrder,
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
}: ProcessAtomicBatchGlyphsParams): { order: number[]; glyphUpdates: AtomicGlyphUpdate[] } {
  let order = initialOrder;
  const glyphUpdates: AtomicGlyphUpdate[] = [];
  const cap = Math.max(effectiveMaxHistoryGlyphs, matchedUnicodes.length);

  for (const unicode of matchedUnicodes) {
    const stack = sourceMap[unicode] || [];
    if (stack.length === 0) continue;
    const touched = touchHistoryGlyphOrder(order, unicode, cap);
    order = touched.nextOrder;
    for (const ev of touched.evicted) evictedSet.add(ev);

    const target = stack[stack.length - 1];
    const seq = opSeqOf(target);
    sourceMap[unicode] = stack.slice(0, stack.length - 1);

    // While an IVS variant is being edited, currentGlyphRef holds that
    // variant's glyph, not the base glyph's.
    const isSelected = unicode === selectedUnicode && !activeIvsKey;

    if (direction === 'undo') {
      const currentGlyph = isSelected
        ? currentGlyphRef.current
        : projectRef.current.glyphs[unicode];
      if (currentGlyph) {
        const redoEntry = cloneGlyph(currentGlyph);
        opSeqRef.current.set(redoEntry, seq);
        if (redoSeq !== undefined) {
          redoSeqRef.current.set(redoEntry, redoSeq);
        }
        batchIdMapRef.current.set(redoEntry, batchId);
        const redoList = destMap[unicode] || [];
        destMap[unicode] = [...redoList.slice(-49), redoEntry];
      }

      if (absentGlyphEntriesRef.current.has(target)) {
        if (isSelected) {
          currentGlyphRef.current = {
            unicode,
            char: currentGlyph?.char || safeFromCodePoint(unicode) || '',
            name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
            advanceWidth: projectRef.current.metadata?.unitsPerEm || 1000,
            lsb: 50,
            contours: [],
            modified: false,
          };
        }
        glyphUpdates.push({ unicode, deleteGlyph: true });
      } else {
        const restoredGlyph: GlyphData = {
          ...target,
          locked: projectRef.current.glyphs[unicode]?.locked,
          modified: true,
        };
        if (isSelected) currentGlyphRef.current = restoredGlyph;
        glyphUpdates.push({ unicode, deleteGlyph: false, restored: restoredGlyph });
      }
    } else {
      const currentGlyph =
        (isSelected ? currentGlyphRef.current : projectRef.current.glyphs[unicode]) || {
          unicode,
          char: safeFromCodePoint(unicode) || '',
          name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
          advanceWidth: projectRef.current.metadata?.unitsPerEm || 1000,
          lsb: 50,
          contours: [],
        };
      const undoEntry = cloneGlyph(currentGlyph);
      opSeqRef.current.set(undoEntry, seq);
      batchIdMapRef.current.set(undoEntry, batchId);
      if (!projectRef.current.glyphs[unicode]) {
        absentGlyphEntriesRef.current.add(undoEntry);
      }
      const undoList = destMap[unicode] || [];
      destMap[unicode] = [...undoList.slice(-49), undoEntry];

      const restoredGlyph: GlyphData = {
        ...target,
        locked: projectRef.current.glyphs[unicode]?.locked,
        modified: true,
      };
      if (isSelected) currentGlyphRef.current = restoredGlyph;
      glyphUpdates.push({ unicode, restored: restoredGlyph });
    }
  }

  return { order, glyphUpdates };
}
