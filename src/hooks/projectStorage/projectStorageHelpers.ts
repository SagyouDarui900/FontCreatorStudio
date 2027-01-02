import { FontProject } from '../../types';
import { markIndexedDBDirtyKeys } from '../../utils/indexedDBStorage';
import { LOCAL_STORAGE_PROJECT_KEY } from '../../utils/storageManager';

export interface ProjectDirtyHint {
  unicodes?: number[];
  ivsKeys?: string[];
  internalIds?: string[];
}

let activeProjectDirtyHint: ProjectDirtyHint | null = null;

/**
 * Run a synchronous `setProject` call with explicit mutated key hints so
 * `markProjectDirtyDiff` skips full O(N) scans over `prev.glyphs` /
 * `prev.ivsVariants` when only known glyph keys changed.
 */
export function withProjectDirtyHint<T>(hint: ProjectDirtyHint, fn: () => T): T {
  const previousHint = activeProjectDirtyHint;
  activeProjectDirtyHint = hint;
  try {
    return fn();
  } finally {
    activeProjectDirtyHint = previousHint;
  }
}

export function consumeProjectDirtyHint(): ProjectDirtyHint | null {
  const hint = activeProjectDirtyHint;
  activeProjectDirtyHint = null;
  return hint;
}

export function markProjectDirtyDiff(
  prev: FontProject,
  next: FontProject,
  hint?: ProjectDirtyHint | null
): void {
  if (!next || next === prev) return;
  if (!prev || prev.id !== next.id) {
    markIndexedDBDirtyKeys(next.id, { fullSync: true });
    return;
  }

  const unicodes: number[] = [];
  if (prev.glyphs !== next.glyphs) {
    const prevGlyphs = prev.glyphs || {};
    const nextGlyphs = next.glyphs || {};
    if (hint?.unicodes && hint.unicodes.length > 0) {
      for (let i = 0; i < hint.unicodes.length; i++) {
        const u = hint.unicodes[i];
        if (Number.isFinite(u) && nextGlyphs[u] !== prevGlyphs[u]) {
          unicodes.push(u);
        }
      }
    } else if (!hint?.ivsKeys || hint.ivsKeys.length === 0) {
      for (const k in nextGlyphs) {
        if (!Object.prototype.hasOwnProperty.call(nextGlyphs, k)) continue;
        const u = Number(k);
        if (Number.isFinite(u) && nextGlyphs[u] !== prevGlyphs[u]) {
          unicodes.push(u);
        }
      }
      for (const k in prevGlyphs) {
        if (!Object.prototype.hasOwnProperty.call(prevGlyphs, k)) continue;
        const u = Number(k);
        if (Number.isFinite(u) && !nextGlyphs[u]) {
          unicodes.push(u);
        }
      }
    }
  }

  const ivsKeys: string[] = [];
  if (prev.ivsVariants !== next.ivsVariants) {
    const prevIvs = prev.ivsVariants || {};
    const nextIvs = next.ivsVariants || {};
    if (hint?.ivsKeys && hint.ivsKeys.length > 0) {
      for (let i = 0; i < hint.ivsKeys.length; i++) {
        const k = hint.ivsKeys[i];
        if (nextIvs[k] !== prevIvs[k]) {
          ivsKeys.push(k);
        }
      }
    } else if (!hint?.unicodes || hint.unicodes.length === 0) {
      for (const k in nextIvs) {
        if (!Object.prototype.hasOwnProperty.call(nextIvs, k)) continue;
        if (nextIvs[k] !== prevIvs[k]) {
          ivsKeys.push(k);
        }
      }
      for (const k in prevIvs) {
        if (!Object.prototype.hasOwnProperty.call(prevIvs, k)) continue;
        if (!nextIvs[k]) {
          ivsKeys.push(k);
        }
      }
    }
  }

  const internalIds: string[] = [];
  if (prev.internalGlyphs !== next.internalGlyphs) {
    const prevInternal = prev.internalGlyphs || {};
    const nextInternal = next.internalGlyphs || {};
    if (hint?.internalIds && hint.internalIds.length > 0) {
      for (let i = 0; i < hint.internalIds.length; i++) {
        const id = hint.internalIds[i];
        if (nextInternal[id] !== prevInternal[id]) {
          internalIds.push(id);
        }
      }
    } else if (!hint?.unicodes?.length && !hint?.ivsKeys?.length) {
      for (const id in nextInternal) {
        if (!Object.prototype.hasOwnProperty.call(nextInternal, id)) continue;
        if (nextInternal[id] !== prevInternal[id]) {
          internalIds.push(id);
        }
      }
      for (const id in prevInternal) {
        if (!Object.prototype.hasOwnProperty.call(prevInternal, id)) continue;
        if (!nextInternal[id]) {
          internalIds.push(id);
        }
      }
    }
  }

  if (unicodes.length > 0 || ivsKeys.length > 0 || internalIds.length > 0) {
    markIndexedDBDirtyKeys(next.id, { unicodes, ivsKeys, internalIds });
  }
}

export const LOCAL_STORAGE_KEY = LOCAL_STORAGE_PROJECT_KEY;

/**
 * H5: choose which stored copy to restore by updatedAt. Returns 'db'
 * when the IndexedDB copy is newer or the two are equal (IndexedDB wins
 * ties, as before), 'local' when the LocalStorage copy is newer, and
 * null when neither copy exists. Missing or non-finite updatedAt counts
 * as 0, so a copy without a timestamp never beats a timestamped one.
 */
export function selectNewerStoredProject(
  dbProject: FontProject | null,
  localProject: FontProject | null
): 'db' | 'local' | null {
  if (dbProject && !localProject) return 'db';
  if (localProject && !dbProject) return 'local';
  if (!dbProject || !localProject) return null;
  const dbAt =
    typeof dbProject.updatedAt === 'number' && Number.isFinite(dbProject.updatedAt)
      ? dbProject.updatedAt
      : 0;
  const localAt =
    typeof localProject.updatedAt === 'number' && Number.isFinite(localProject.updatedAt)
      ? localProject.updatedAt
      : 0;
  return localAt > dbAt ? 'local' : 'db';
}

// IndexedDB auto-save retry policy: bounded retries, no infinite loop.
export const MAX_INDEXEDDB_AUTO_SAVE_RETRIES = 3;
export const INDEXEDDB_AUTO_SAVE_RETRY_DELAY_MS = 5000;
export const AUTO_SAVE_ERROR_TOAST_THROTTLE_MS = 120000;
export const LOCAL_STORAGE_SAFE_JSON_BYTES = 1_500_000;
export const OVERSIZED_INFO_SESSION_KEY = 'fcs_oversized_idb_notified_projects';

export function hasSessionNotifiedOversizedProject(projectId: string): boolean {
  if (!projectId) return false;
  try {
    if (typeof sessionStorage === 'undefined') return false;
    const raw = sessionStorage.getItem(OVERSIZED_INFO_SESSION_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.includes(projectId);
  } catch {
    return false;
  }
}

export function markSessionNotifiedOversizedProject(projectId: string): void {
  if (!projectId) return;
  try {
    if (typeof sessionStorage === 'undefined') return;
    const raw = sessionStorage.getItem(OVERSIZED_INFO_SESSION_KEY);
    const prev: string[] = (() => {
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string')
        : [];
    })();
    if (prev.includes(projectId)) return;
    const next = [...prev.slice(-49), projectId];
    sessionStorage.setItem(OVERSIZED_INFO_SESSION_KEY, JSON.stringify(next));
  } catch {
    // ignore sessionStorage / private mode errors
  }
}

function estimateContourArrayStorageBytes(contours?: { nodes: unknown[] }[]): number {
  if (!contours || contours.length === 0) return 0;
  let bytes = 16;
  for (let i = 0; i < contours.length; i++) {
    bytes += 64 + (contours[i]?.nodes?.length ?? 0) * 105;
  }
  return bytes;
}

function estimateGlyphExtrasBytes(g: FontProject['glyphs'][number]): number {
  let extra = 0;
  if (g.anchors?.length) extra += g.anchors.length * 96;
  if (g.notes) extra += g.notes.length * 2;
  if (g.tags?.length) {
    for (let i = 0; i < g.tags.length; i++) {
      extra += 8 + (g.tags[i]?.length ?? 0) * 2;
    }
  }
  if (g.componentRefs?.length) extra += g.componentRefs.length * 140;
  return extra;
}

/**
 * Fast O(total nodes + pixels) estimate of serialized UTF-16 JSON size for a FontProject
 * without allocating a giant JSON string on the main thread.
 */
export function estimateProjectStorageBytes(project: FontProject): number {
  let bytes = 2048;
  if (project.kerning) {
    bytes += Object.keys(project.kerning).length * 32;
  }
  const glyphs = project.glyphs;
  for (const key in glyphs) {
    if (!Object.prototype.hasOwnProperty.call(glyphs, key)) continue;
    const g = glyphs[key as unknown as number];
    if (!g) continue;
    bytes += 180;
    bytes += estimateContourArrayStorageBytes(g.contours);
    bytes += estimateContourArrayStorageBytes(g.vectorContoursBackup);
    bytes += estimateGlyphExtrasBytes(g);
    if (g.pixelData?.data) {
      bytes += 128 + g.pixelData.data.length * 2.2;
    }
  }
  if (project.ivsVariants) {
    for (const ivsKey in project.ivsVariants) {
      if (!Object.prototype.hasOwnProperty.call(project.ivsVariants, ivsKey)) continue;
      const variant = project.ivsVariants[ivsKey];
      if (!variant?.glyph) continue;
      bytes += 220;
      bytes += estimateContourArrayStorageBytes(variant.glyph.contours);
      bytes += estimateContourArrayStorageBytes(variant.glyph.vectorContoursBackup);
      bytes += estimateGlyphExtrasBytes(variant.glyph);
      if (variant.glyph.pixelData?.data) {
        bytes += 128 + variant.glyph.pixelData.data.length * 2.2;
      }
    }
  }
  if (project.internalGlyphs) {
    for (const internalId in project.internalGlyphs) {
      if (!Object.prototype.hasOwnProperty.call(project.internalGlyphs, internalId)) continue;
      const g = project.internalGlyphs[internalId];
      if (!g) continue;
      bytes += 180;
      bytes += estimateContourArrayStorageBytes(g.contours);
      bytes += estimateContourArrayStorageBytes(g.vectorContoursBackup);
      bytes += estimateGlyphExtrasBytes(g);
      if (g.pixelData?.data) {
        bytes += 128 + g.pixelData.data.length * 2.2;
      }
    }
  }
  if (project.kerningGroups?.length) {
    for (const group of project.kerningGroups) {
      bytes += 96 + (group?.glyphUnicodes?.length ?? 0) * 8;
    }
  }
  if (project.kerningClassPairs?.length) {
    bytes += project.kerningClassPairs.length * 96;
  }
  if (project.openTypeFeatures) {
    const ot = project.openTypeFeatures;
    bytes += 256;
    bytes += (ot.verticalWriting?.substitutions?.length ?? 0) * 140;
    bytes += (ot.ligatures?.length ?? 0) * 180;
    bytes += (ot.contextualAlternates?.length ?? 0) * 200;
    bytes += (ot.stylisticSets?.length ?? 0) * 160;
    bytes += (ot.customKerningPairs?.length ?? 0) * 120;
    bytes += (ot.palt?.paltList?.length ?? 0) * 140;
    bytes += (ot.palt?.vpalList?.length ?? 0) * 140;
    if (ot.customFeaSource) {
      bytes += ot.customFeaSource.length * 2;
    }
  }
  if (project.mojikumiSettings) {
    bytes += 1024;
  }
  if (project.masters?.length) {
    for (const master of project.masters) {
      bytes += 160;
      const mGlyphs = master?.glyphs;
      if (!mGlyphs) continue;
      for (const mk in mGlyphs) {
        if (!Object.prototype.hasOwnProperty.call(mGlyphs, mk)) continue;
        const mg = mGlyphs[mk as unknown as number];
        if (!mg) continue;
        bytes += 160;
        bytes += estimateContourArrayStorageBytes(mg.contours);
        bytes += estimateContourArrayStorageBytes(mg.vectorContoursBackup);
        bytes += estimateGlyphExtrasBytes(mg);
        if (mg.pixelData?.data) {
          bytes += 128 + mg.pixelData.data.length * 2.2;
        }
      }
    }
  }
  return Math.ceil(bytes);
}
