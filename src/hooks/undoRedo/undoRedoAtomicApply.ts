import type { FontProject, GlyphData } from '../../types';
import {
  buildRestoredIvsVariant,
  type IvsVariantMeta,
  type ProjectConfigSnapshot,
} from './undoRedoHelpers';
import { applyProjectConfigSnapshot } from './undoRedoBatchMatch';

export interface AtomicGlyphUpdate {
  unicode: number;
  deleteGlyph?: boolean;
  restored?: GlyphData;
}

export interface AtomicIvsUpdate {
  ivsKey: string;
  deleteIvs: boolean;
  restored?: GlyphData;
  meta?: IvsVariantMeta;
}

/**
 * Pure helper shared by undoAtomicBatch and redoAtomicBatch to apply glyph,
 * IVS variant, and optional project-level snapshot updates atomically while
 * preserving current per-glyph and per-variant lock flags.
 */
export function applyAtomicBatchProjectUpdates(
  prevProj: FontProject,
  glyphUpdates: AtomicGlyphUpdate[],
  ivsUpdates: AtomicIvsUpdate[],
  projectConfig: ProjectConfigSnapshot | null
): FontProject {
  let nextGlyphs = prevProj.glyphs;
  if (glyphUpdates.length > 0) {
    nextGlyphs = { ...prevProj.glyphs };
    for (const upd of glyphUpdates) {
      if (upd.deleteGlyph) {
        delete nextGlyphs[upd.unicode];
      } else if (upd.restored) {
        nextGlyphs[upd.unicode] = {
          ...upd.restored,
          locked: prevProj.glyphs[upd.unicode]?.locked,
        };
      }
    }
  }

  let nextIvsVariants = prevProj.ivsVariants;
  if (ivsUpdates.length > 0) {
    nextIvsVariants = { ...(prevProj.ivsVariants || {}) };
    for (const upd of ivsUpdates) {
      if (upd.deleteIvs) {
        delete nextIvsVariants[upd.ivsKey];
        continue;
      }
      if (!upd.restored) continue;
      const existingVariant = nextIvsVariants[upd.ivsKey];
      if (!existingVariant) {
        const recreated = buildRestoredIvsVariant(upd.ivsKey, upd.restored, upd.meta);
        if (recreated) nextIvsVariants[upd.ivsKey] = recreated;
        continue;
      }
      nextIvsVariants[upd.ivsKey] = {
        ...existingVariant,
        ...(upd.meta ? { collection: upd.meta.collection, note: upd.meta.note } : {}),
        glyph: {
          ...upd.restored,
          locked: existingVariant.glyph?.locked,
        },
        updatedAt: Date.now(),
      };
    }
  }

  const updated: FontProject = {
    ...prevProj,
    glyphs: nextGlyphs,
    ...(nextIvsVariants !== prevProj.ivsVariants ? { ivsVariants: nextIvsVariants } : {}),
    updatedAt: Date.now(),
  };
  return projectConfig ? applyProjectConfigSnapshot(updated, projectConfig) : updated;
}
