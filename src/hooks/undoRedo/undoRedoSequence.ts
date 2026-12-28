import { safeFromCodePoint } from '../../utils/font/compilerHelpers';
import type { BatchUndoPartialResult } from './undoRedoHelpers';

export interface RecordedBatchTargets {
  unicodes: number[];
  ivsKeys: string[];
  includeProject: boolean;
}

export type GlyphOrIvsCandidate =
  | { kind: 'glyph'; unicode: number; seq: number }
  | { kind: 'ivs'; key: string; seq: number };

export function findNewestIvsEntry(
  stacks: Record<string, object[]>,
  getTopSeq: (stack: object[]) => number
): { kind: 'ivs'; key: string; seq: number } | null {
  let best: { kind: 'ivs'; key: string; seq: number } | null = null;
  for (const [key, stack] of Object.entries(stacks)) {
    const seq = getTopSeq(stack);
    if (seq >= 0 && (!best || seq > best.seq)) {
      best = { kind: 'ivs', key, seq };
    }
  }
  return best;
}

export function findNewestGlyphOrIvsEntry(
  glyphStacks: Record<string, object[]>,
  ivsStacks: Record<string, object[]>,
  getTopSeq: (stack: object[]) => number
): GlyphOrIvsCandidate | null {
  let best: GlyphOrIvsCandidate | null = null;
  for (const [key, stack] of Object.entries(glyphStacks)) {
    const seq = getTopSeq(stack);
    if (seq >= 0 && (!best || seq > best.seq)) {
      best = { kind: 'glyph', unicode: Number(key), seq };
    }
  }
  for (const [key, stack] of Object.entries(ivsStacks)) {
    const seq = getTopSeq(stack);
    if (seq >= 0 && (!best || seq > best.seq)) {
      best = { kind: 'ivs', key, seq };
    }
  }
  return best;
}

export function computeMissingBatchTargets(
  recorded: RecordedBatchTargets | undefined,
  matchedUnicodes: number[],
  matchedIvsKeys: string[],
  projMatches: boolean
): BatchUndoPartialResult | null {
  if (!recorded) return null;
  const missingUnicodes = recorded.unicodes.filter((u) => !matchedUnicodes.includes(u));
  const missingIvsKeys = recorded.ivsKeys.filter((k) => !matchedIvsKeys.includes(k));
  const missingProject = recorded.includeProject && !projMatches;
  if (missingUnicodes.length === 0 && missingIvsKeys.length === 0 && !missingProject) {
    return null;
  }
  return { missingUnicodes, missingIvsKeys, missingProject };
}

export function formatPartialBatchToast(
  operation: 'Undo' | 'Redo',
  missing: BatchUndoPartialResult,
  getGlyphChar: (unicode: number) => string | undefined
): string {
  const parts: string[] = [];
  for (const unicode of missing.missingUnicodes) {
    parts.push(getGlyphChar(unicode) || safeFromCodePoint(unicode) || '');
  }
  for (const ivsKey of missing.missingIvsKeys) {
    parts.push(`IVS:${ivsKey}`);
  }
  if (missing.missingProject) parts.push('プロジェクト設定');
  const label = parts.length > 0 ? `（${parts.join('、')}）` : '';
  const verb = operation === 'Undo' ? '取り消し' : 'やり直し';
  return `一括操作の${verb}で、一部の対象の履歴が上限で削除されていたため戻せませんでした${label}。残りの対象は${verb}ました。`;
}

export function formatCrossBoundaryBatchToast(
  operation: 'Undo' | 'Redo',
  recorded: RecordedBatchTargets,
  activeIvsKey: string | null | undefined,
  getGlyphChar: (unicode: number) => string | undefined
): string | null {
  const parts: string[] = [];
  if (activeIvsKey) {
    for (const unicode of recorded.unicodes) {
      parts.push(`${getGlyphChar(unicode) || safeFromCodePoint(unicode) || ''}（基底グリフ）`);
    }
    for (const ivsKey of recorded.ivsKeys) {
      if (ivsKey !== activeIvsKey) parts.push(`IVS:${ivsKey}`);
    }
  } else {
    for (const ivsKey of recorded.ivsKeys) {
      parts.push(`IVS:${ivsKey}`);
    }
  }
  if (recorded.includeProject) parts.push('プロジェクト設定');
  if (parts.length === 0) return null;
  const verb = operation === 'Undo' ? '取り消し' : 'やり直し';
  return `一括操作の${verb}で、画面に表示されていない対象（${parts.join('、')}）も${verb}しました。`;
}
