import {
  FontProject,
  GlyphComponentRef,
  GlyphData,
  IvsGlyphVariant,
  PathContour,
  Point,
} from '../types';
import { compensateAnisotropicStrokeWidth, generateId, getContoursBoundingBox } from './path';

const EPSILON = 1e-3;
const round2 = (v: number): number => Math.round(v * 100) / 100;
const round4 = (v: number): number => Math.round(v * 10000) / 10000;

export const COMPONENT_SOURCE_UPDATED_EVENT = 'font_component_source_updated';

export interface ComponentSourceUpdatedDetail {
  sourceType: 'customPart' | 'glyph';
  sourceId: string;
  contours: PathContour[];
  name?: string;
}

export function dispatchComponentSourceUpdated(detail: ComponentSourceUpdatedDetail): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(COMPONENT_SOURCE_UPDATED_EVENT, { detail }));
  }
}

export function cloneComponentRef(ref: GlyphComponentRef): GlyphComponentRef {
  return {
    id: ref.id,
    sourceType: ref.sourceType,
    sourceId: ref.sourceId,
    contourIds: [...ref.contourIds],
    offset: { x: ref.offset.x, y: ref.offset.y },
    scale: { x: ref.scale.x, y: ref.scale.y },
    ...(ref.rotationDeg !== undefined ? { rotationDeg: ref.rotationDeg } : {}),
    ...(ref.preserveStrokeWidth ? { preserveStrokeWidth: true } : {}),
  };
}

export function areComponentRefsEqual(
  a?: GlyphComponentRef[],
  b?: GlyphComponentRef[]
): boolean {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i++) {
    const ra = listA[i];
    const rb = listB[i];
    if (
      ra.id !== rb.id ||
      ra.sourceType !== rb.sourceType ||
      ra.sourceId !== rb.sourceId ||
      Boolean(ra.preserveStrokeWidth) !== Boolean(rb.preserveStrokeWidth) ||
      ra.contourIds.length !== rb.contourIds.length ||
      Math.abs(ra.offset.x - rb.offset.x) > EPSILON ||
      Math.abs(ra.offset.y - rb.offset.y) > EPSILON ||
      Math.abs(ra.scale.x - rb.scale.x) > EPSILON ||
      Math.abs(ra.scale.y - rb.scale.y) > EPSILON ||
      Math.abs((ra.rotationDeg ?? 0) - (rb.rotationDeg ?? 0)) > EPSILON
    ) {
      return false;
    }
    for (let j = 0; j < ra.contourIds.length; j++) {
      if (ra.contourIds[j] !== rb.contourIds[j]) return false;
    }
  }
  return true;
}

/**
 * Compute affine mapping `{ offset, scale }` from `sourceContours` bbox
 * to `placedContours` bbox so `x' = x * scale.x + offset.x`, `y' = y * scale.y + offset.y`.
 */
export function computeComponentRefTransform(
  sourceContours: PathContour[],
  placedContours: PathContour[]
): { offset: { x: number; y: number }; scale: { x: number; y: number } } {
  if (
    !sourceContours ||
    sourceContours.length === 0 ||
    !placedContours ||
    placedContours.length === 0
  ) {
    return { offset: { x: 0, y: 0 }, scale: { x: 1, y: 1 } };
  }

  const srcBox = getContoursBoundingBox(sourceContours);
  const dstBox = getContoursBoundingBox(placedContours);

  const scaleX = srcBox.width > 1e-4 ? dstBox.width / srcBox.width : 1;
  const scaleY = srcBox.height > 1e-4 ? dstBox.height / srcBox.height : 1;

  const offsetX = dstBox.minX - srcBox.minX * scaleX;
  const offsetY = dstBox.minY - srcBox.minY * scaleY;

  return {
    offset: { x: round2(offsetX), y: round2(offsetY) },
    scale: { x: round4(scaleX), y: round4(scaleY) },
  };
}

/**
 * Clone `sourceContours` with new contour/node IDs and transform using `ref`.
 */
export function applyComponentRefTransform(
  sourceContours: PathContour[],
  ref: Pick<GlyphComponentRef, 'offset' | 'scale' | 'rotationDeg' | 'preserveStrokeWidth'>,
  options?: { referenceHalfStroke?: number }
): PathContour[] {
  if (!sourceContours || sourceContours.length === 0) return [];
  const sx = Number.isFinite(ref.scale.x) && ref.scale.x !== 0 ? ref.scale.x : 1;
  const sy = Number.isFinite(ref.scale.y) && ref.scale.y !== 0 ? ref.scale.y : 1;
  const ox = Number.isFinite(ref.offset.x) ? ref.offset.x : 0;
  const oy = Number.isFinite(ref.offset.y) ? ref.offset.y : 0;
  const rotDeg = Number.isFinite(ref.rotationDeg) ? (ref.rotationDeg as number) : 0;
  const hasRot = Math.abs(rotDeg) > 1e-4;

  const scaled: PathContour[] = sourceContours.map((c) => ({
    ...c,
    id: generateId(),
    nodes: c.nodes.map((n) => ({
      ...n,
      id: generateId(),
      x: n.x * sx,
      y: n.y * sy,
      handleIn: n.handleIn ? { x: n.handleIn.x * sx, y: n.handleIn.y * sy } : null,
      handleOut: n.handleOut ? { x: n.handleOut.x * sx, y: n.handleOut.y * sy } : null,
    })),
  }));

  const compensatedScaled = ref.preserveStrokeWidth
    ? compensateAnisotropicStrokeWidth(scaled, sx, sy, {
        referenceHalfStroke: options?.referenceHalfStroke,
      })
    : scaled;

  if (!hasRot) {
    return compensatedScaled.map((c) => ({
      ...c,
      nodes: c.nodes.map((n) => ({
        ...n,
        x: round2(n.x + ox),
        y: round2(n.y + oy),
        handleIn: n.handleIn
          ? { x: round2(n.handleIn.x + ox), y: round2(n.handleIn.y + oy) }
          : null,
        handleOut: n.handleOut
          ? { x: round2(n.handleOut.x + ox), y: round2(n.handleOut.y + oy) }
          : null,
      })),
    }));
  }

  const bbox = getContoursBoundingBox(compensatedScaled);
  const cx = bbox.centerX;
  const cy = bbox.centerY;
  const rad = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const rotateAndTranslate = (p: Point): Point => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    return {
      x: round2(cx + dx * cos - dy * sin + ox),
      y: round2(cy + dx * sin + dy * cos + oy),
    };
  };

  return compensatedScaled.map((c) => ({
    ...c,
    nodes: c.nodes.map((n) => {
      const pt = rotateAndTranslate({ x: n.x, y: n.y });
      return {
        ...n,
        x: pt.x,
        y: pt.y,
        handleIn: n.handleIn ? rotateAndTranslate(n.handleIn) : null,
        handleOut: n.handleOut ? rotateAndTranslate(n.handleOut) : null,
      };
    }),
  }));
}

export function buildGlyphComponentRef(
  sourceType: 'customPart' | 'glyph',
  sourceId: string,
  sourceContours: PathContour[],
  placedContours: PathContour[],
  rotationDeg?: number,
  preserveStrokeWidth?: boolean,
  overrideTransform?: { offset: { x: number; y: number }; scale: { x: number; y: number } }
): GlyphComponentRef {
  const { offset, scale } =
    overrideTransform ?? computeComponentRefTransform(sourceContours, placedContours);
  return {
    id: generateId(),
    sourceType,
    sourceId,
    contourIds: placedContours.map((c) => c.id),
    offset,
    scale,
    ...(rotationDeg !== undefined && Number.isFinite(rotationDeg) && Math.abs(rotationDeg) > 1e-4
      ? { rotationDeg }
      : {}),
    ...(preserveStrokeWidth ? { preserveStrokeWidth: true } : {}),
  };
}

function arePointsExact(a?: Point | null, b?: Point | null): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return Math.abs(a.x - b.x) <= EPSILON && Math.abs(a.y - b.y) <= EPSILON;
}

function areSingleContoursExact(a?: PathContour, b?: PathContour): boolean {
  if (!a || !b) return false;
  if (a.id !== b.id || a.closed !== b.closed || a.nodes.length !== b.nodes.length) {
    return false;
  }
  for (let i = 0; i < a.nodes.length; i++) {
    const na = a.nodes[i];
    const nb = b.nodes[i];
    if (
      na.id !== nb.id ||
      Math.abs(na.x - nb.x) > EPSILON ||
      Math.abs(na.y - nb.y) > EPSILON ||
      (na.type || 'corner') !== (nb.type || 'corner') ||
      !arePointsExact(na.handleIn, nb.handleIn) ||
      !arePointsExact(na.handleOut, nb.handleOut)
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Check `componentRefs` against `prevContours` -> `nextContours`.
 * Any ref whose linked contour IDs were deleted, split, or modified
 * on the canvas is automatically detached so manual edits are preserved.
 */
export function detachModifiedComponentRefs(
  prevContours: PathContour[],
  nextContours: PathContour[],
  refs?: GlyphComponentRef[]
): { componentRefs: GlyphComponentRef[] | undefined; detachedCount: number } {
  if (!refs || refs.length === 0) {
    return { componentRefs: undefined, detachedCount: 0 };
  }

  const prevById = new Map<string, PathContour>();
  for (const c of prevContours || []) prevById.set(c.id, c);

  const nextById = new Map<string, PathContour>();
  for (const c of nextContours || []) nextById.set(c.id, c);

  const kept: GlyphComponentRef[] = [];
  let detachedCount = 0;

  for (const ref of refs) {
    if (!ref.contourIds || ref.contourIds.length === 0) {
      detachedCount++;
      continue;
    }
    const intact = ref.contourIds.every((cid) =>
      areSingleContoursExact(prevById.get(cid), nextById.get(cid))
    );
    if (intact) {
      kept.push(ref);
    } else {
      detachedCount++;
    }
  }

  return {
    componentRefs: kept.length > 0 ? kept : undefined,
    detachedCount,
  };
}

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

/**
 * Detach a single componentRef entry while preserving the placed contours as independent paths.
 */
export function detachSingleComponentRef(
  refs: GlyphComponentRef[] | undefined,
  refId: string
): GlyphComponentRef[] | undefined {
  if (!refs || refs.length === 0) return undefined;
  const next = refs.filter((r) => r.id !== refId);
  return next.length > 0 ? next : undefined;
}

/**
 * Resync a single componentRef entry against updated source contours, keeping layer position intact.
 */
export function resyncSingleComponentRef(
  contours: PathContour[],
  refs: GlyphComponentRef[] | undefined,
  refId: string,
  sourceContours: PathContour[],
  options?: { unitsPerEm?: number }
): { contours: PathContour[]; componentRefs: GlyphComponentRef[] | undefined } | null {
  if (!refs || refs.length === 0 || !sourceContours || sourceContours.length === 0) {
    return null;
  }
  const target = refs.find((r) => r.id === refId);
  if (!target) return null;

  const projectUpm =
    options?.unitsPerEm && Number.isFinite(options.unitsPerEm) && options.unitsPerEm > 0
      ? options.unitsPerEm
      : 1000;
  const referenceHalfStroke = target.sourceType === 'glyph' ? 32 * (projectUpm / 1000) : 32;

  const oldIds = new Set(target.contourIds);
  const replacementContours = applyComponentRefTransform(sourceContours, target, {
    referenceHalfStroke,
  });
  const firstOldIdx = contours.findIndex((c) => oldIds.has(c.id));
  const filtered = contours.filter((c) => !oldIds.has(c.id));
  if (firstOldIdx >= 0) {
    filtered.splice(Math.min(firstOldIdx, filtered.length), 0, ...replacementContours);
  } else {
    filtered.push(...replacementContours);
  }

  const nextRefs = refs.map((r) =>
    r.id === refId
      ? { ...r, contourIds: replacementContours.map((c) => c.id) }
      : r
  );

  return { contours: filtered, componentRefs: nextRefs };
}

