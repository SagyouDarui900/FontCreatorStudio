import type React from 'react';
import type { GlyphData } from '../../types';
import type { BatchUndoPartialResult, ProjectConfigSnapshot } from './undoRedoHelpers';
import type { GlyphOrIvsCandidate } from './undoRedoSequence';

export interface DispatchHistoryStepParams {
  operation: 'Undo' | 'Redo';
  activeIvsKey?: string | null;
  glyphStacksRef: React.MutableRefObject<Record<number, GlyphData[]>>;
  ivsStacksRef: React.MutableRefObject<Record<string, GlyphData[]>>;
  projectStackRef: React.MutableRefObject<ProjectConfigSnapshot[]>;
  batchIdMapRef: React.MutableRefObject<WeakMap<object, string>>;
  newestIvs: () => { kind: 'ivs'; key: string; seq: number } | null;
  newestGlyph: () => GlyphOrIvsCandidate | null;
  topSeq: (stack: readonly object[] | undefined) => number;
  runAtomicBatch: (batchId: string) => BatchUndoPartialResult | null;
  runGlyphStack: (unicode: number) => void;
  runIvsStack: (ivsKey: string) => void;
  runProjectStack: () => void;
  notifyBatchTargets: (operation: 'Undo' | 'Redo', batchId: string) => void;
}

export function resolveAndDispatchHistoryStep({
  operation,
  activeIvsKey,
  glyphStacksRef,
  ivsStacksRef,
  projectStackRef,
  batchIdMapRef,
  newestIvs,
  newestGlyph,
  topSeq,
  runAtomicBatch,
  runGlyphStack,
  runIvsStack,
  runProjectStack,
  notifyBatchTargets,
}: DispatchHistoryStepParams): BatchUndoPartialResult | null {
  if (activeIvsKey) {
    const bestIvs = newestIvs();
    const projectStack = projectStackRef.current;
    if (!bestIvs && projectStack.length === 0) return null;
    const useIvs = Boolean(
      bestIvs && (projectStack.length === 0 || bestIvs.seq >= topSeq(projectStack))
    );
    let topEntry: object | undefined;
    if (useIvs && bestIvs) {
      const stack = ivsStacksRef.current[bestIvs.key];
      topEntry = stack && stack.length > 0 ? stack[stack.length - 1] : undefined;
    } else if (projectStack.length > 0) {
      topEntry = projectStack[projectStack.length - 1];
    }
    const batchId = topEntry ? batchIdMapRef.current.get(topEntry) : undefined;
    if (batchId) {
      const partial = runAtomicBatch(batchId);
      if (!partial) notifyBatchTargets(operation, batchId);
      return partial;
    }
    if (useIvs && bestIvs) {
      runIvsStack(bestIvs.key);
    } else {
      runProjectStack();
    }
    return null;
  }

  const bestGlyph = newestGlyph();
  const projectStack = projectStackRef.current;
  if (!bestGlyph && projectStack.length === 0) return null;
  const useGlyph = Boolean(
    bestGlyph && (projectStack.length === 0 || bestGlyph.seq >= topSeq(projectStack))
  );
  let topEntry: object | undefined;
  if (useGlyph && bestGlyph) {
    const stack =
      bestGlyph.kind === 'glyph'
        ? glyphStacksRef.current[bestGlyph.unicode]
        : ivsStacksRef.current[bestGlyph.key];
    topEntry = stack && stack.length > 0 ? stack[stack.length - 1] : undefined;
  } else if (projectStack.length > 0) {
    topEntry = projectStack[projectStack.length - 1];
  }
  const batchId = topEntry ? batchIdMapRef.current.get(topEntry) : undefined;
  if (batchId) {
    const partial = runAtomicBatch(batchId);
    if (!partial) notifyBatchTargets(operation, batchId);
    return partial;
  }
  if (useGlyph && bestGlyph) {
    if (bestGlyph.kind === 'glyph') runGlyphStack(bestGlyph.unicode);
    else runIvsStack(bestGlyph.key);
  } else {
    runProjectStack();
  }
  return null;
}
