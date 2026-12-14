import { FontProject } from '../../types';

/**
 * Generate PostScript (CFF) stem hints (BlueValues, StdHW, StdVW) and TrueType gasp/cvt/prep tables.
 */
export function generateHintingTables(project: FontProject) {
  const features = project.openTypeFeatures;
  const hintSettings = features?.hintSettings || { psAutoHint: true, ttHint: true };

  const upm = project.metadata?.unitsPerEm || 1000;
  const stemWidth = Math.round(upm * 0.1);

  const psHints = hintSettings.psAutoHint
    ? {
        blueValues: [-15, 0, upm * 0.7, upm * 0.75, upm, upm + 15],
        otherBlues: [-250, -200],
        stdHW: [stemWidth],
        stdVW: [stemWidth],
      }
    : null;

  const ttHints = hintSettings.ttHint
    ? {
        gaspTable: hintSettings.gaspTable || [
          { ppem: 8, flags: 0x0003 }, // Dof grid-fit + grayscale
          { ppem: 16, flags: 0x000f },
        ],
        cvtEntries: [stemWidth, Math.round(stemWidth * 2)],
      }
    : null;

  return {
    psHints,
    ttHints,
  };
}
