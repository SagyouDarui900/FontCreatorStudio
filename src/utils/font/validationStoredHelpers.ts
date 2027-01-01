import {
  GlyphAnchor,
  GlyphAnchorRole,
  GlyphComponentRef,
  PathContour,
} from '../../types';
import { RemovedValidationCounts } from './validationShared';

/**
 * Validate one contour list the same way for base glyphs and IVS variant
 * glyphs (M7): drop non-object contours, non-object / non-finite nodes and
 * contours left with fewer than 2 nodes, counting each removal in
 * `removed` so the restore report matches the base-glyph counts.
 */
export function validateContourList(rawContours: unknown, removed: RemovedValidationCounts): PathContour[] {
  const list = Array.isArray(rawContours) ? rawContours : [];
  const validContours: PathContour[] = [];
  for (let ci = 0; ci < list.length; ci++) {
    const c = list[ci];
    if (!c || typeof c !== 'object' || Array.isArray(c)) {
      removed.contours++;
      continue;
    }
    const rawNodes = Array.isArray((c as Record<string, unknown>).nodes)
      ? (c as Record<string, any>).nodes
      : [];
    const validNodes = [];
    for (let ni = 0; ni < rawNodes.length; ni++) {
      const n = rawNodes[ni];
      if (!n || typeof n !== 'object' || Array.isArray(n)) {
        removed.nodes++;
        continue;
      }
      if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) {
        removed.nodes++;
        continue;
      }
      const handleIn =
        n.handleIn && typeof n.handleIn === 'object' && Number.isFinite(n.handleIn.x) && Number.isFinite(n.handleIn.y)
          ? { x: n.handleIn.x, y: n.handleIn.y }
          : null;
      const handleOut =
        n.handleOut && typeof n.handleOut === 'object' && Number.isFinite(n.handleOut.x) && Number.isFinite(n.handleOut.y)
          ? { x: n.handleOut.x, y: n.handleOut.y }
          : null;
      validNodes.push({
        id: typeof n.id === 'string' ? n.id : `node_${ci}_${ni}`,
        x: n.x,
        y: n.y,
        type: (n.type === 'smooth' || n.type === 'symmetric' ? n.type : 'corner') as 'corner' | 'smooth' | 'symmetric',
        handleIn,
        handleOut,
      });
    }
    if (validNodes.length < 2) {
      removed.contours++;
      continue;
    }
    validContours.push({
      id: typeof (c as Record<string, unknown>).id === 'string' ? (c as Record<string, any>).id : `contour_${ci}`,
      nodes: validNodes,
      closed: Boolean((c as Record<string, unknown>).closed),
    });
  }
  return validContours;
}

export function sanitizeComponentRefs(rawRefs: unknown): GlyphComponentRef[] | undefined {
  if (!Array.isArray(rawRefs) || rawRefs.length === 0) return undefined;
  const normalized: GlyphComponentRef[] = [];
  for (let i = 0; i < rawRefs.length; i++) {
    const r = rawRefs[i];
    if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
    const raw = r as Record<string, unknown>;
    if (raw.sourceType !== 'customPart' && raw.sourceType !== 'glyph') continue;
    if (typeof raw.sourceId !== 'string' || raw.sourceId.length === 0) continue;
    if (!Array.isArray(raw.contourIds)) continue;
    const contourIds = raw.contourIds.filter(
      (cid): cid is string => typeof cid === 'string' && cid.length > 0
    );
    if (contourIds.length === 0) continue;
    const offsetRaw = raw.offset as Record<string, unknown> | undefined;
    const scaleRaw = raw.scale as Record<string, unknown> | undefined;
    if (
      !offsetRaw ||
      typeof offsetRaw !== 'object' ||
      !Number.isFinite(offsetRaw.x) ||
      !Number.isFinite(offsetRaw.y) ||
      !scaleRaw ||
      typeof scaleRaw !== 'object' ||
      !Number.isFinite(scaleRaw.x) ||
      !Number.isFinite(scaleRaw.y)
    ) {
      continue;
    }
    const id = typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : `comp_ref_${i}`;
    normalized.push({
      id,
      sourceType: raw.sourceType,
      sourceId: raw.sourceId,
      contourIds,
      offset: { x: offsetRaw.x as number, y: offsetRaw.y as number },
      scale: { x: scaleRaw.x as number, y: scaleRaw.y as number },
      ...(typeof raw.rotationDeg === 'number' && Number.isFinite(raw.rotationDeg)
        ? { rotationDeg: raw.rotationDeg }
        : {}),
    });
  }
  return normalized.length > 0 ? normalized : undefined;
}

const VALID_ANCHOR_ROLES: ReadonlySet<GlyphAnchorRole> = new Set([
  'base',
  'mark',
  'dakuten',
  'handakuten',
  'accent',
]);

export function sanitizeGlyphAnchors(rawAnchors: unknown): GlyphAnchor[] | undefined {
  if (!Array.isArray(rawAnchors) || rawAnchors.length === 0) return undefined;
  const out: GlyphAnchor[] = [];
  for (let i = 0; i < rawAnchors.length; i++) {
    const a = rawAnchors[i];
    if (!a || typeof a !== 'object' || Array.isArray(a)) continue;
    const raw = a as Record<string, unknown>;
    if (typeof raw.x !== 'number' || !Number.isFinite(raw.x)) continue;
    if (typeof raw.y !== 'number' || !Number.isFinite(raw.y)) continue;
    const id = typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : `anchor_${i}`;
    const name = typeof raw.name === 'string' && raw.name.trim().length > 0 ? raw.name.trim() : `anchor_${i + 1}`;
    const role =
      typeof raw.role === 'string' && VALID_ANCHOR_ROLES.has(raw.role as GlyphAnchorRole)
        ? (raw.role as GlyphAnchorRole)
        : undefined;
    out.push({
      id,
      name,
      x: Math.round(raw.x),
      y: Math.round(raw.y),
      ...(role ? { role } : {}),
    });
  }
  return out.length > 0 ? out : undefined;
}

export function sanitizeOptionalPositiveInt(val: unknown): number | undefined {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? Math.round(val) : undefined;
}

export function sanitizeOptionalInt(val: unknown): number | undefined {
  return typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : undefined;
}
