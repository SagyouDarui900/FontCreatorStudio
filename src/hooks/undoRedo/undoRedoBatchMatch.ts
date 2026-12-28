import type { FontProject, GlyphData } from '../../types';
import type { ProjectConfigSnapshot } from './undoRedoHelpers';

export interface MatchingBatchTargets {
  matchedUnicodes: number[];
  matchedIvsKeys: string[];
  projMatches: boolean;
}

/**
 * Collect base glyph unicodes, IVS variant keys, and whether the project
 * config stack top all belong to `batchId`.
 */
export function findMatchingBatchTargets(
  glyphStacks: Record<number, GlyphData[]>,
  ivsStacks: Record<string, GlyphData[]>,
  projectStack: ProjectConfigSnapshot[],
  batchIdMap: WeakMap<object, string>,
  batchId: string
): MatchingBatchTargets {
  const matchedUnicodes: number[] = [];
  for (const [key, stack] of Object.entries(glyphStacks)) {
    if (stack && stack.length > 0 && batchIdMap.get(stack[stack.length - 1]) === batchId) {
      matchedUnicodes.push(Number(key));
    }
  }
  const matchedIvsKeys: string[] = [];
  for (const [key, stack] of Object.entries(ivsStacks)) {
    if (stack && stack.length > 0 && batchIdMap.get(stack[stack.length - 1]) === batchId) {
      matchedIvsKeys.push(key);
    }
  }
  const projMatches =
    projectStack.length > 0 &&
    batchIdMap.get(projectStack[projectStack.length - 1]) === batchId;

  return { matchedUnicodes, matchedIvsKeys, projMatches };
}

/**
 * Apply a saved ProjectConfigSnapshot onto a FontProject (shared across
 * project undo/redo and atomic batch updates).
 */
export function applyProjectConfigSnapshot(
  prevProj: FontProject,
  snapshot: ProjectConfigSnapshot
): FontProject {
  return {
    ...prevProj,
    metadata: snapshot.metadata,
    kerning: snapshot.kerning,
    openTypeFeatures: snapshot.openTypeFeatures,
    mojikumiSettings: snapshot.mojikumiSettings,
    // M9: pixel font settings are part of the project snapshot.
    pixelFontSettings: snapshot.pixelFontSettings,
    updatedAt: Date.now(),
  };
}
