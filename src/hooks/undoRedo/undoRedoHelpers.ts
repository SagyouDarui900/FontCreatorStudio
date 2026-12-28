import {
  FontProject,
  GlyphData,
  IvsGlyphVariant,
  PathContour,
  Point,
  PixelGlyphData,
  parseIvsVariantKey,
} from '../../types';
import { areComponentRefsEqual, cloneComponentRef } from '../../utils/componentRefs';

const EPSILON = 1e-4;

const arePointsEqual = (p1?: Point | null, p2?: Point | null): boolean => {
  if (!p1 && !p2) return true;
  if (!p1 || !p2) return false;
  return Math.abs(p1.x - p2.x) <= EPSILON && Math.abs(p1.y - p2.y) <= EPSILON;
};

const areSpiroMetaEqual = (
  a?: PathContour['spiroMeta'],
  b?: PathContour['spiroMeta']
): boolean => {
  if (a === b) return true;
  if (!a && !b) return true;
  if (!a || !b) return false;
  if (Boolean(a.enabled) !== Boolean(b.enabled)) return false;
  const pa = a.points || [];
  const pb = b.points || [];
  if (pa.length !== pb.length) return false;
  for (let i = 0; i < pa.length; i++) {
    const p1 = pa[i];
    const p2 = pb[i];
    if (p1.id !== p2.id || p1.type !== p2.type) return false;
    if (Math.abs(p1.x - p2.x) > EPSILON || Math.abs(p1.y - p2.y) > EPSILON) return false;
  }
  return true;
};

const cloneSpiroMeta = (
  spiroMeta?: PathContour['spiroMeta']
): PathContour['spiroMeta'] => {
  if (!spiroMeta) return undefined;
  return {
    ...spiroMeta,
    points: spiroMeta.points
      ? spiroMeta.points.map((pt) => ({ ...pt }))
      : [],
  };
};

export const areContoursEqual = (a: PathContour[], b: PathContour[]): boolean => {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ca = a[i];
    const cb = b[i];
    if (ca.id !== cb.id || ca.closed !== cb.closed || ca.nodes.length !== cb.nodes.length) {
      return false;
    }
    if (!areSpiroMetaEqual(ca.spiroMeta, cb.spiroMeta)) {
      return false;
    }
    for (let j = 0; j < ca.nodes.length; j++) {
      const na = ca.nodes[j];
      const nb = cb.nodes[j];
      if (na.id !== nb.id) return false;
      if (Math.abs(na.x - nb.x) > EPSILON || Math.abs(na.y - nb.y) > EPSILON) return false;
      if ((na.type || 'corner') !== (nb.type || 'corner')) return false;

      // handleIn existence and x, y
      const hasHandleInA = Boolean(na.handleIn);
      const hasHandleInB = Boolean(nb.handleIn);
      if (hasHandleInA !== hasHandleInB) return false;
      if (hasHandleInA && !arePointsEqual(na.handleIn, nb.handleIn)) return false;

      // handleOut existence and x, y
      const hasHandleOutA = Boolean(na.handleOut);
      const hasHandleOutB = Boolean(nb.handleOut);
      if (hasHandleOutA !== hasHandleOutB) return false;
      if (hasHandleOutA && !arePointsEqual(na.handleOut, nb.handleOut)) return false;
    }
  }
  return true;
};

export const arePixelDataEqual = (a?: PixelGlyphData, b?: PixelGlyphData): boolean => {
  if (a === b) return true;
  if (!a || !b) return false;
  if (
    a.width !== b.width ||
    a.height !== b.height ||
    a.shape !== b.shape ||
    a.data.length !== b.data.length
  ) {
    return false;
  }
  for (let i = 0; i < a.data.length; i++) {
    if (a.data[i] !== b.data[i]) return false;
  }
  return true;
};

export const areGlyphsEqual = (a: GlyphData, b: GlyphData): boolean => {
  if (a === b) return true;
  if (
    a.unicode !== b.unicode ||
    a.char !== b.char ||
    a.advanceWidth !== b.advanceWidth ||
    a.lsb !== b.lsb
  ) {
    return false;
  }
  if (!areContoursEqual(a.contours, b.contours)) return false;
  if (!areContoursEqual(a.vectorContoursBackup || [], b.vectorContoursBackup || [])) return false;
  if (!arePixelDataEqual(a.pixelData, b.pixelData)) return false;
  if (!areComponentRefsEqual(a.componentRefs, b.componentRefs)) return false;
  return true;
};

export const cloneGlyph = (g: GlyphData): GlyphData => ({
  ...g,
  contours: (g.contours || []).map((c) => ({
    ...c,
    ...(c.spiroMeta ? { spiroMeta: cloneSpiroMeta(c.spiroMeta) } : {}),
    nodes: c.nodes.map((n) => ({
      ...n,
      handleIn: n.handleIn ? { x: n.handleIn.x, y: n.handleIn.y } : null,
      handleOut: n.handleOut ? { x: n.handleOut.x, y: n.handleOut.y } : null,
    })),
  })),
  vectorContoursBackup: g.vectorContoursBackup
    ? g.vectorContoursBackup.map((c) => ({
        ...c,
        ...(c.spiroMeta ? { spiroMeta: cloneSpiroMeta(c.spiroMeta) } : {}),
        nodes: c.nodes.map((n) => ({
          ...n,
          handleIn: n.handleIn ? { x: n.handleIn.x, y: n.handleIn.y } : null,
          handleOut: n.handleOut ? { x: n.handleOut.x, y: n.handleOut.y } : null,
        })),
      }))
    : undefined,
  pixelData: g.pixelData
    ? {
        ...g.pixelData,
        data: [...g.pixelData.data],
      }
    : undefined,
  componentRefs: g.componentRefs ? g.componentRefs.map(cloneComponentRef) : undefined,
});

export const MAX_HISTORY_GLYPHS = 150;
export const MAX_HISTORY_BYTES = 32 * 1024 * 1024;
/** Maximum number of project-level (metadata / kerning / OpenType / mojikumi) snapshots kept. */
export const MAX_PROJECT_HISTORY_ENTRIES = 50;

/** Project-level data the per-glyph undo stack cannot restore. */
export interface ProjectConfigSnapshot {
  metadata: FontProject['metadata'];
  kerning?: Record<string, number>;
  openTypeFeatures?: FontProject['openTypeFeatures'];
  mojikumiSettings?: FontProject['mojikumiSettings'];
  pixelFontSettings?: FontProject['pixelFontSettings'];
}

export function cloneConfigSection<T>(value: T): T {
  if (typeof globalThis.structuredClone === 'function') {
    try {
      return globalThis.structuredClone(value);
    } catch {
      // fallback below
    }
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

export function deepEqualConfigValues(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqualConfigValues(a[i], b[i])) return false;
    }
    return true;
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    if (!Object.prototype.hasOwnProperty.call(objB, key)) return false;
    if (!deepEqualConfigValues(objA[key], objB[key])) return false;
  }
  return true;
}

export function snapshotProjectConfig(project: FontProject): ProjectConfigSnapshot {
  return {
    metadata: cloneConfigSection(project.metadata),
    kerning: project.kerning ? { ...project.kerning } : undefined,
    openTypeFeatures: project.openTypeFeatures
      ? cloneConfigSection(project.openTypeFeatures)
      : undefined,
    mojikumiSettings: project.mojikumiSettings
      ? cloneConfigSection(project.mojikumiSettings)
      : undefined,
    pixelFontSettings: project.pixelFontSettings
      ? cloneConfigSection(project.pixelFontSettings)
      : undefined,
  };
}

export function projectConfigsEqual(a: ProjectConfigSnapshot, b: ProjectConfigSnapshot): boolean {
  return deepEqualConfigValues(a, b);
}

export type IvsVariantMeta = Omit<IvsGlyphVariant, 'glyph'>;

export function snapshotIvsVariantMeta(variant: IvsGlyphVariant): IvsVariantMeta {
  return {
    id: variant.id,
    baseUnicode: variant.baseUnicode,
    selectorCode: variant.selectorCode,
    ...(variant.collection !== undefined ? { collection: variant.collection } : {}),
    ...(variant.note !== undefined ? { note: variant.note } : {}),
    ...(variant.updatedAt !== undefined ? { updatedAt: variant.updatedAt } : {}),
  };
}

export function makeAbsentIvsPlaceholder(
  ivsKey: string,
  unitsPerEm: number,
  fallbackUnicode: number
): GlyphData {
  const parsed = parseIvsVariantKey(ivsKey);
  const baseUnicode = parsed?.baseUnicode ?? fallbackUnicode;
  const baseHex = baseUnicode.toString(16).toUpperCase().padStart(4, '0');
  const selHex = (parsed?.selectorCode ?? 0).toString(16).toUpperCase().padStart(4, '0');
  let charStr: string;
  try {
    charStr = String.fromCodePoint(baseUnicode);
  } catch {
    charStr = '';
  }
  return {
    unicode: baseUnicode,
    char: charStr,
    name: parsed ? `uni${baseHex}.u${selHex}` : ivsKey,
    advanceWidth: unitsPerEm || 1000,
    lsb: 50,
    contours: [],
  };
}

export function buildRestoredIvsVariant(
  ivsKey: string,
  glyph: GlyphData,
  meta?: IvsVariantMeta
): IvsGlyphVariant | null {
  if (meta) {
    return {
      ...meta,
      glyph,
      updatedAt: Date.now(),
    };
  }
  const parsed = parseIvsVariantKey(ivsKey);
  if (!parsed) return null;
  return {
    id: ivsKey,
    baseUnicode: parsed.baseUnicode,
    selectorCode: parsed.selectorCode,
    glyph,
    updatedAt: Date.now(),
  };
}

export const EMPTY_HISTORY_STACK: GlyphData[] = [];

function estimateContourListBytes(contours?: PathContour[]): number {
  if (!contours || contours.length === 0) return 0;
  let bytes = 0;
  for (let i = 0; i < contours.length; i++) {
    const c = contours[i];
    bytes += 64 + c.nodes.length * 96;
    if (c.spiroMeta?.points) {
      bytes += 48 + c.spiroMeta.points.length * 64;
    }
  }
  return bytes;
}

const glyphHistoryBytesCache = new WeakMap<GlyphData, number>();
const stackHistoryBytesCache = new WeakMap<GlyphData[], number>();

export function estimateGlyphHistoryBytes(glyph: GlyphData): number {
  const cached = glyphHistoryBytesCache.get(glyph);
  if (cached !== undefined) return cached;
  let bytes = 256;
  bytes += estimateContourListBytes(glyph.contours);
  bytes += estimateContourListBytes(glyph.vectorContoursBackup);
  if (glyph.pixelData?.data) {
    bytes += 128 + glyph.pixelData.data.length * 8;
  }
  if (glyph.componentRefs) {
    bytes += glyph.componentRefs.length * 160;
  }
  glyphHistoryBytesCache.set(glyph, bytes);
  return bytes;
}

export function estimateStackBytes(stack?: GlyphData[]): number {
  if (!stack || stack.length === 0) return 0;
  const cached = stackHistoryBytesCache.get(stack);
  if (cached !== undefined) return cached;
  let total = 0;
  for (let i = 0; i < stack.length; i++) {
    total += estimateGlyphHistoryBytes(stack[i]);
  }
  stackHistoryBytesCache.set(stack, total);
  return total;
}

export function computeMapsTotalBytes(
  ...maps: Array<Record<number, GlyphData[]> | Record<string, GlyphData[]>>
): number {
  let total = 0;
  for (const map of maps) {
    for (const key of Object.keys(map)) {
      total += estimateStackBytes((map as Record<string, GlyphData[]>)[key]);
    }
  }
  return total;
}

export function touchHistoryGlyphOrder(
  order: number[],
  unicode: number,
  maxEntries: number = MAX_HISTORY_GLYPHS
): { nextOrder: number[]; evicted: number[] } {
  const filtered = order.filter((u) => u !== unicode);
  filtered.push(unicode);
  if (filtered.length <= maxEntries) {
    return { nextOrder: filtered, evicted: [] };
  }
  const excess = filtered.length - maxEntries;
  return {
    nextOrder: filtered.slice(excess),
    evicted: filtered.slice(0, excess),
  };
}

export function touchIvsHistoryOrder(
  order: string[],
  ivsKey: string,
  maxEntries: number = MAX_HISTORY_GLYPHS
): { nextOrder: string[]; evicted: string[] } {
  const filtered = order.filter((k) => k !== ivsKey);
  filtered.push(ivsKey);
  if (filtered.length <= maxEntries) {
    return { nextOrder: filtered, evicted: [] };
  }
  const excess = filtered.length - maxEntries;
  return {
    nextOrder: filtered.slice(excess),
    evicted: filtered.slice(0, excess),
  };
}

/** Targets actually snapshotted by one commitAtomicBatch call, keyed by batchId. */
export interface BatchUndoPartialResult {
  missingUnicodes: number[];
  missingIvsKeys: string[];
  missingProject: boolean;
}

export interface BatchTargets {
  unicodes: number[];
  ivsKeys: string[];
  includeProject: boolean;
}
