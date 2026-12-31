import {
  FontProject,
  GlyphComponentRef,
  GlyphData,
  IvsGlyphVariant,
  PathContour,
} from '../types';
import { applyComponentRefTransform } from './componentRefCore';

export {
  COMPONENT_SOURCE_UPDATED_EVENT,
  type ComponentSourceUpdatedDetail,
  dispatchComponentSourceUpdated,
  cloneComponentRef,
  areComponentRefsEqual,
  computeComponentRefTransform,
  applyComponentRefTransform,
  buildGlyphComponentRef,
  detachModifiedComponentRefs,
  detachSingleComponentRef,
  resyncSingleComponentRef,
} from './componentRefCore';

export interface DependentGlyphSummary {
  total: number;
  unlocked: number;
  locked: number;
  unlockedUnicodes: number[];
  unlockedIvsKeys: string[];
  lockedLabels: string[];
}

export function findDependentGlyphSummary(
  project: FontProject,
  sourceType: 'customPart' | 'glyph',
  sourceId: string
): DependentGlyphSummary {
  const unlockedUnicodes: number[] = [];
  const unlockedIvsKeys: string[] = [];
  const lockedLabels: string[] = [];

  const matches = (refs?: GlyphComponentRef[]): boolean =>
    Boolean(refs?.some((r) => r.sourceType === sourceType && r.sourceId === sourceId));

  for (const [key, glyph] of Object.entries(project.glyphs || {})) {
    const unicode = Number(key);
    if (!glyph || !Number.isFinite(unicode)) continue;
    if (sourceType === 'glyph' && String(unicode) === sourceId) continue;
    if (!matches(glyph.componentRefs)) continue;
    if (glyph.locked) {
      lockedLabels.push(glyph.char || `U+${unicode.toString(16).toUpperCase().padStart(4, '0')}`);
    } else {
      unlockedUnicodes.push(unicode);
    }
  }

  for (const [ivsKey, variant] of Object.entries(project.ivsVariants || {})) {
    if (!variant?.glyph) continue;
    if (!matches(variant.glyph.componentRefs)) continue;
    if (variant.glyph.locked) {
      lockedLabels.push(`${variant.glyph.char || 'IVS'}(IVS)`);
    } else {
      unlockedIvsKeys.push(ivsKey);
    }
  }

  return {
    total: unlockedUnicodes.length + unlockedIvsKeys.length + lockedLabels.length,
    unlocked: unlockedUnicodes.length + unlockedIvsKeys.length,
    locked: lockedLabels.length,
    unlockedUnicodes,
    unlockedIvsKeys,
    lockedLabels,
  };
}

export interface PropagateComponentUpdatesResult {
  updatedProject: FontProject;
  changedUnicodes: number[];
  changedIvsKeys: string[];
  lockedSkippedCount: number;
  lockedSkippedLabels: string[];
}

function replaceRefsContoursInGlyph(
  glyph: GlyphData,
  sourceType: 'customPart' | 'glyph',
  sourceId: string,
  updatedSourceContours: PathContour[],
  timestamp: number,
  referenceHalfStroke?: number
): GlyphData | null {
  const refs = glyph.componentRefs;
  if (!refs || refs.length === 0) return null;

  const matchingRefs = refs.filter(
    (r) => r.sourceType === sourceType && r.sourceId === sourceId
  );
  if (matchingRefs.length === 0) return null;

  let nextContours = [...(glyph.contours || [])];
  const nextRefs: GlyphComponentRef[] = [];

  for (const ref of refs) {
    if (ref.sourceType !== sourceType || ref.sourceId !== sourceId) {
      nextRefs.push(ref);
      continue;
    }

    const oldIds = new Set(ref.contourIds);
    const replacementContours = applyComponentRefTransform(updatedSourceContours, ref, {
      referenceHalfStroke,
    });
    const firstOldIdx = nextContours.findIndex((c) => oldIds.has(c.id));
    const filtered = nextContours.filter((c) => !oldIds.has(c.id));
    if (firstOldIdx >= 0) {
      // Preserve visual layer position where the first linked contour originally lived
      const clampedIdx = Math.min(firstOldIdx, filtered.length);
      filtered.splice(clampedIdx, 0, ...replacementContours);
    } else {
      filtered.push(...replacementContours);
    }
    nextContours = filtered;
    nextRefs.push({
      ...ref,
      contourIds: replacementContours.map((c) => c.id),
    });
  }

  return {
    ...glyph,
    contours: nextContours,
    componentRefs: nextRefs,
    modified: true,
    updatedAt: timestamp,
  };
}

/**
 * Propagate parent component contour updates to all linked glyphs and IVS variants,
 * skipping locked glyphs and returning affected targets for atomic batch Undo recording.
 */
export function propagateComponentRefUpdates(
  project: FontProject,
  sourceType: 'customPart' | 'glyph',
  sourceId: string,
  updatedSourceContours: PathContour[]
): PropagateComponentUpdatesResult {
  if (!updatedSourceContours || updatedSourceContours.length === 0) {
    return {
      updatedProject: project,
      changedUnicodes: [],
      changedIvsKeys: [],
      lockedSkippedCount: 0,
      lockedSkippedLabels: [],
    };
  }

  const now = Date.now();
  const projectUpm =
    project.metadata?.unitsPerEm && Number.isFinite(project.metadata.unitsPerEm) && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : 1000;
  const referenceHalfStroke = sourceType === 'glyph' ? 32 * (projectUpm / 1000) : 32;
  const changedUnicodes: number[] = [];
  const changedIvsKeys: string[] = [];
  const lockedSkippedLabels: string[] = [];

  const nextGlyphs = { ...(project.glyphs || {}) };
  for (const [key, glyph] of Object.entries(project.glyphs || {})) {
    const unicode = Number(key);
    if (!glyph || !Number.isFinite(unicode)) continue;
    if (sourceType === 'glyph' && String(unicode) === sourceId) continue;
    const hasMatch = glyph.componentRefs?.some(
      (r) => r.sourceType === sourceType && r.sourceId === sourceId
    );
    if (!hasMatch) continue;
    if (glyph.locked) {
      lockedSkippedLabels.push(glyph.char || `U+${unicode.toString(16).toUpperCase().padStart(4, '0')}`);
      continue;
    }
    const updatedGlyph = replaceRefsContoursInGlyph(
      glyph,
      sourceType,
      sourceId,
      updatedSourceContours,
      now,
      referenceHalfStroke
    );
    if (updatedGlyph) {
      nextGlyphs[unicode] = updatedGlyph;
      changedUnicodes.push(unicode);
    }
  }

  let nextIvsVariants = project.ivsVariants;
  if (project.ivsVariants) {
    const ivsCopy: Record<string, IvsGlyphVariant> = { ...project.ivsVariants };
    let ivsChanged = false;
    for (const [ivsKey, variant] of Object.entries(project.ivsVariants)) {
      if (!variant?.glyph) continue;
      const hasMatch = variant.glyph.componentRefs?.some(
        (r) => r.sourceType === sourceType && r.sourceId === sourceId
      );
      if (!hasMatch) continue;
      if (variant.glyph.locked) {
        lockedSkippedLabels.push(`${variant.glyph.char || 'IVS'}(IVS)`);
        continue;
      }
      const updatedGlyph = replaceRefsContoursInGlyph(
        variant.glyph,
        sourceType,
        sourceId,
        updatedSourceContours,
        now,
        referenceHalfStroke
      );
      if (updatedGlyph) {
        ivsCopy[ivsKey] = {
          ...variant,
          glyph: updatedGlyph,
          updatedAt: now,
        };
        changedIvsKeys.push(ivsKey);
        ivsChanged = true;
      }
    }
    if (ivsChanged) {
      nextIvsVariants = ivsCopy;
    }
  }

  if (changedUnicodes.length === 0 && changedIvsKeys.length === 0) {
    return {
      updatedProject: project,
      changedUnicodes: [],
      changedIvsKeys: [],
      lockedSkippedCount: lockedSkippedLabels.length,
      lockedSkippedLabels,
    };
  }

  return {
    updatedProject: {
      ...project,
      glyphs: nextGlyphs,
      ...(nextIvsVariants !== undefined ? { ivsVariants: nextIvsVariants } : {}),
      updatedAt: now,
    },
    changedUnicodes,
    changedIvsKeys,
    lockedSkippedCount: lockedSkippedLabels.length,
    lockedSkippedLabels,
  };
}

export interface ReverseComponentReferenceEntry {
  key: string;
  kind: 'glyph' | 'ivs';
  unicode?: number;
  ivsKey?: string;
  label: string;
  locked: boolean;
  refCount: number;
}

/**
 * List all glyphs and IVS variants referencing a given source component (glyph or custom part).
 */
export function findReverseComponentReferences(
  project: FontProject,
  sourceType: 'customPart' | 'glyph',
  sourceId: string
): ReverseComponentReferenceEntry[] {
  const results: ReverseComponentReferenceEntry[] = [];

  for (const [key, glyph] of Object.entries(project.glyphs || {})) {
    const unicode = Number(key);
    if (!glyph || !Number.isFinite(unicode)) continue;
    if (sourceType === 'glyph' && String(unicode) === sourceId) continue;
    const count =
      glyph.componentRefs?.filter(
        (r) => r.sourceType === sourceType && r.sourceId === sourceId
      ).length ?? 0;
    if (count === 0) continue;
    results.push({
      key: `g:${unicode}`,
      kind: 'glyph',
      unicode,
      label: glyph.char || `U+${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
      locked: Boolean(glyph.locked),
      refCount: count,
    });
  }

  for (const [ivsKey, variant] of Object.entries(project.ivsVariants || {})) {
    if (!variant?.glyph) continue;
    const count =
      variant.glyph.componentRefs?.filter(
        (r) => r.sourceType === sourceType && r.sourceId === sourceId
      ).length ?? 0;
    if (count === 0) continue;
    results.push({
      key: `i:${ivsKey}`,
      kind: 'ivs',
      ivsKey,
      label: `${variant.glyph.char || 'IVS'}(IVS)`,
      locked: Boolean(variant.glyph.locked),
      refCount: count,
    });
  }

  results.sort((a, b) => (a.unicode ?? Infinity) - (b.unicode ?? Infinity));
  return results;
}

/**
 * Build a Map from customPart ID to its sorted reverse reference entries in a single O(glyphs) pass.
 */
export function buildReverseCustomPartReferencesMap(
  glyphs?: Record<number, GlyphData>,
  ivsVariants?: Record<string, IvsGlyphVariant>
): Map<string, ReverseComponentReferenceEntry[]> {
  const byPartId = new Map<string, ReverseComponentReferenceEntry[]>();
  if (!glyphs && !ivsVariants) return byPartId;

  const accumulate = (
    refs: GlyphComponentRef[] | undefined,
    entryFactory: (count: number) => ReverseComponentReferenceEntry
  ) => {
    if (!refs || refs.length === 0) return;
    const counts = new Map<string, number>();
    for (const r of refs) {
      if (r.sourceType !== 'customPart') continue;
      counts.set(r.sourceId, (counts.get(r.sourceId) ?? 0) + 1);
    }
    for (const [partId, count] of counts) {
      let list = byPartId.get(partId);
      if (!list) {
        list = [];
        byPartId.set(partId, list);
      }
      list.push(entryFactory(count));
    }
  };

  for (const [key, glyph] of Object.entries(glyphs || {})) {
    const unicode = Number(key);
    if (!glyph || !Number.isFinite(unicode)) continue;
    accumulate(glyph.componentRefs, (refCount) => ({
      key: `g:${unicode}`,
      kind: 'glyph',
      unicode,
      label: glyph.char || `U+${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
      locked: Boolean(glyph.locked),
      refCount,
    }));
  }

  for (const [ivsKey, variant] of Object.entries(ivsVariants || {})) {
    if (!variant?.glyph) continue;
    accumulate(variant.glyph.componentRefs, (refCount) => ({
      key: `i:${ivsKey}`,
      kind: 'ivs',
      ivsKey,
      label: `${variant.glyph.char || 'IVS'}(IVS)`,
      locked: Boolean(variant.glyph.locked),
      refCount,
    }));
  }

  for (const list of byPartId.values()) {
    list.sort((a, b) => (a.unicode ?? Infinity) - (b.unicode ?? Infinity));
  }
  return byPartId;
}

/**
 * Build a Map from source glyph Unicode to its sorted reverse reference entries in a single O(glyphs) pass.
 */
export function buildReverseGlyphReferencesMap(
  glyphs?: Record<number, GlyphData>,
  ivsVariants?: Record<string, IvsGlyphVariant>
): Map<number, ReverseComponentReferenceEntry[]> {
  const bySourceUnicode = new Map<number, ReverseComponentReferenceEntry[]>();
  if (!glyphs && !ivsVariants) return bySourceUnicode;

  const accumulate = (
    refs: GlyphComponentRef[] | undefined,
    selfUnicode: number | null,
    entryFactory: (count: number) => ReverseComponentReferenceEntry
  ) => {
    if (!refs || refs.length === 0) return;
    let counts: Map<number, number> | null = null;
    for (const r of refs) {
      if (r.sourceType !== 'glyph') continue;
      const sourceUnicode = Number(r.sourceId);
      if (!Number.isFinite(sourceUnicode)) continue;
      if (selfUnicode !== null && sourceUnicode === selfUnicode) continue;
      if (!counts) counts = new Map<number, number>();
      counts.set(sourceUnicode, (counts.get(sourceUnicode) ?? 0) + 1);
    }
    if (!counts) return;
    for (const [sourceUnicode, count] of counts) {
      let list = bySourceUnicode.get(sourceUnicode);
      if (!list) {
        list = [];
        bySourceUnicode.set(sourceUnicode, list);
      }
      list.push(entryFactory(count));
    }
  };

  if (glyphs) {
    for (const key in glyphs) {
      const glyph = glyphs[key as unknown as number];
      if (!glyph || !glyph.componentRefs?.length) continue;
      const unicode = Number(key);
      if (!Number.isFinite(unicode)) continue;
      accumulate(glyph.componentRefs, unicode, (refCount) => ({
        key: `g:${unicode}`,
        kind: 'glyph',
        unicode,
        label: glyph.char || `U+${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
        locked: Boolean(glyph.locked),
        refCount,
      }));
    }
  }

  if (ivsVariants) {
    for (const ivsKey in ivsVariants) {
      const variant = ivsVariants[ivsKey];
      if (!variant?.glyph || !variant.glyph.componentRefs?.length) continue;
      accumulate(variant.glyph.componentRefs, null, (refCount) => ({
        key: `i:${ivsKey}`,
        kind: 'ivs',
        ivsKey,
        label: `${variant.glyph.char || 'IVS'}(IVS)`,
        locked: Boolean(variant.glyph.locked),
        refCount,
      }));
    }
  }

  for (const list of bySourceUnicode.values()) {
    if (list.length > 1) {
      list.sort((a, b) => (a.unicode ?? Infinity) - (b.unicode ?? Infinity));
    }
  }
  return bySourceUnicode;
}
