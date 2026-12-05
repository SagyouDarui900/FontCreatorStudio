// Shared display scale for the mojikumi (Japanese typesetting) views.
//
// L15: Q (quarter-millimetre) to screen-pixel conversion must be the same
// in every view, so the same Q size renders at the same size in the book
// spread, magazine, compare, poetry and manuscript views.
export const MOJIKUMI_Q_TO_PX = 1.35;

/** Returns true when a non-whitespace character has not been drawn in the custom font project. */
export function isMissingDrawnChar(ch: string, drawnChars?: Set<string>): boolean {
  if (!drawnChars || !ch || /^\s$/.test(ch)) return false;
  return !drawnChars.has(ch);
}

