/**
 * Stamps any history stack entries missing a sequence number in stack order
 * (oldest first), preserving recency ordering for externally supplied stacks.
 */
export function stampMissingOpSequences(
  entries: object[],
  opSeqMap: WeakMap<object, number>,
  nextSeq: () => number
): void {
  for (const entry of entries) {
    if (!opSeqMap.has(entry)) {
      opSeqMap.set(entry, nextSeq());
    }
  }
}

/**
 * Checks whether any stack in the glyph, IVS, or project maps contains at least
 * one entry.
 */
export function hasAnyHistoryEntry(
  glyphStacks: Record<string, object[]>,
  ivsStacks: Record<string, object[]>,
  projectStack: object[]
): boolean {
  return (
    projectStack.length > 0 ||
    Object.values(glyphStacks).some((s) => s.length > 0) ||
    Object.values(ivsStacks).some((s) => s.length > 0)
  );
}
