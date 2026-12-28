import type { FontProject, GlyphData } from '../../types';
import { buildRestoredIvsVariant, type IvsVariantMeta } from './undoRedoHelpers';

/**
 * Removes an IVS variant from the project when undoing/redoing an absent entry.
 */
export function removeIvsVariantFromProject(prevProj: FontProject, ivsKey: string): FontProject {
  if (!prevProj.ivsVariants?.[ivsKey]) return prevProj;
  const nextIvsVariants = { ...prevProj.ivsVariants };
  delete nextIvsVariants[ivsKey];
  return {
    ...prevProj,
    ivsVariants: nextIvsVariants,
    updatedAt: Date.now(),
  };
}

/**
 * Restores or recreates an IVS variant entry on the project during Undo/Redo.
 */
export function restoreIvsVariantOnProject(
  prevProj: FontProject,
  ivsKey: string,
  restoredGlyph: GlyphData,
  meta?: IvsVariantMeta
): FontProject {
  const existingVariant = prevProj.ivsVariants?.[ivsKey];
  if (!existingVariant) {
    const recreated = buildRestoredIvsVariant(ivsKey, restoredGlyph, meta);
    if (!recreated) return prevProj;
    return {
      ...prevProj,
      ivsVariants: {
        ...(prevProj.ivsVariants || {}),
        [ivsKey]: recreated,
      },
      updatedAt: Date.now(),
    };
  }
  return {
    ...prevProj,
    ivsVariants: {
      ...prevProj.ivsVariants,
      [ivsKey]: {
        ...existingVariant,
        ...(meta ? { collection: meta.collection, note: meta.note } : {}),
        glyph: restoredGlyph,
        updatedAt: Date.now(),
      },
    },
    updatedAt: Date.now(),
  };
}
