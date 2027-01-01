import { CustomPart, NodeType, PartCategory } from '../types';
import { generateId } from './path';

const VALID_PART_CATEGORIES: PartCategory[] = [
  'all',
  'hen',
  'tsukuri',
  'kanmuri',
  'ashi',
  'tare',
  'nyo',
  'kamae',
  'stroke',
  'geometric',
  'kana',
  'other',
];

function isFinitePoint(p: unknown): p is { x: number; y: number } {
  return (
    !!p &&
    typeof p === 'object' &&
    Number.isFinite((p as { x: unknown }).x) &&
    Number.isFinite((p as { y: unknown }).y)
  );
}

function sanitizeHandle(handle: unknown): { x: number; y: number } | null {
  return isFinitePoint(handle) ? { x: handle.x, y: handle.y } : null;
}

/**
 * Validate and normalize raw custom-part data from any load or import route.
 * - Node x/y must be finite numbers; nodes with non-finite coordinates are dropped.
 * - handleIn / handleOut x/y must be finite numbers; invalid handles become null.
 * - category must be one of the PartCategory values; anything else becomes 'other'.
 * - Duplicate ids (part, contour, or node) are replaced with a new id.
 * - Non-object entries, parts without a usable name, and contours left with
 *   no valid nodes are dropped.
 */
export function sanitizeCustomParts(rawParts: unknown): CustomPart[] {
  if (!Array.isArray(rawParts)) return [];
  const seenIds = new Set<string>();
  const uniqueId = (rawId: unknown): string => {
    let id = typeof rawId === 'string' && rawId.length > 0 ? rawId : generateId();
    while (seenIds.has(id)) {
      id = generateId();
    }
    seenIds.add(id);
    return id;
  };

  const sanitized: CustomPart[] = [];
  for (const raw of rawParts) {
    if (!raw || typeof raw !== 'object') continue;
    const p = raw as Record<string, unknown>;
    const contours: CustomPart['contours'] = [];
    if (Array.isArray(p.contours)) {
      for (const rawContour of p.contours) {
        if (!rawContour || typeof rawContour !== 'object') continue;
        const c = rawContour as Record<string, unknown>;
        if (!Array.isArray(c.nodes)) continue;
        const nodes = [];
        for (const rawNode of c.nodes) {
          if (!isFinitePoint(rawNode)) continue;
          const n = rawNode as Record<string, unknown>;
          nodes.push({
            id: uniqueId(n.id),
            x: (rawNode as { x: number }).x,
            y: (rawNode as { y: number }).y,
            handleIn: sanitizeHandle(n.handleIn),
            handleOut: sanitizeHandle(n.handleOut),
            type: (n.type === 'smooth' || n.type === 'symmetric' ? n.type : 'corner') as NodeType,
          });
        }
        if (nodes.length === 0) continue;
        const rawSpiro = c.spiroMeta as Record<string, unknown> | undefined;
        const validSpiroPoints =
          rawSpiro &&
          typeof rawSpiro === 'object' &&
          !Array.isArray(rawSpiro) &&
          typeof rawSpiro.enabled === 'boolean' &&
          Array.isArray(rawSpiro.points)
            ? rawSpiro.points.flatMap((pt): NonNullable<CustomPart['contours'][number]['spiroMeta']>['points'] => {
                if (!pt || typeof pt !== 'object' || Array.isArray(pt)) return [];
                const cp = pt as Record<string, unknown>;
                if (typeof cp.x !== 'number' || !Number.isFinite(cp.x) || typeof cp.y !== 'number' || !Number.isFinite(cp.y)) {
                  return [];
                }
                const ptType =
                  cp.type === 'corner' || cp.type === 'g2' || cp.type === 'g4' || cp.type === 'left' || cp.type === 'right'
                    ? cp.type
                    : 'corner';
                return [
                  {
                    ...(typeof cp.id === 'string' && cp.id.length > 0 ? { id: cp.id } : {}),
                    x: cp.x,
                    y: cp.y,
                    type: ptType,
                  },
                ];
              })
            : null;
        const validSpiroMeta =
          rawSpiro && validSpiroPoints && validSpiroPoints.length > 0
            ? {
                enabled: Boolean(rawSpiro.enabled),
                points: validSpiroPoints,
              }
            : undefined;
        contours.push({
          id: uniqueId(c.id),
          closed: Boolean(c.closed),
          nodes,
          ...(validSpiroMeta ? { spiroMeta: validSpiroMeta } : {}),
        });
      }
    }
    const trimmedName = typeof p.name === 'string' ? p.name.trim() : '';
    sanitized.push({
      id: uniqueId(p.id),
      name: trimmedName.length > 0 ? trimmedName : 'パーツ',
      char: typeof p.char === 'string' ? p.char : undefined,
      category: VALID_PART_CATEGORIES.includes(p.category as PartCategory)
        ? (p.category as PartCategory)
        : 'other',
      description: typeof p.description === 'string' ? p.description : '',
      contours,
      createdAt: typeof p.createdAt === 'number' && Number.isFinite(p.createdAt) ? p.createdAt : Date.now(),
      updatedAt:
        typeof p.updatedAt === 'number' && Number.isFinite(p.updatedAt) ? p.updatedAt : undefined,
      tags: Array.isArray(p.tags)
        ? (p.tags as unknown[]).filter((t): t is string => typeof t === 'string')
        : undefined,
    });
  }
  return sanitized;
}

/**
 * Optimize / compact custom parts contours (round node coordinates to 2 decimal places)
 * to drastically reduce memory footprint and payload size.
 * Nodes with non-finite coordinates are excluded instead of being rounded,
 * and invalid handles are dropped, so Math.round never receives NaN.
 */
export function compactCustomParts(parts: CustomPart[]): CustomPart[] {
  if (!parts) return [];
  return parts.map((p) => ({
    ...p,
    contours: (p.contours || [])
      .map((c) => {
        const compactedSpiroMeta =
          c.spiroMeta && Array.isArray(c.spiroMeta.points)
            ? {
                ...c.spiroMeta,
                points: c.spiroMeta.points
                  .filter((pt) => pt && Number.isFinite(pt.x) && Number.isFinite(pt.y))
                  .map((pt) => ({
                    ...pt,
                    x: Math.round(pt.x * 100) / 100,
                    y: Math.round(pt.y * 100) / 100,
                  })),
              }
            : c.spiroMeta;
        return {
          ...c,
          ...(compactedSpiroMeta !== undefined ? { spiroMeta: compactedSpiroMeta } : {}),
          nodes: (c.nodes || []).filter((n) => Number.isFinite(n.x) && Number.isFinite(n.y)).map((n) => ({
            ...n,
            x: Math.round(n.x * 100) / 100,
            y: Math.round(n.y * 100) / 100,
            handleIn:
              n.handleIn && Number.isFinite(n.handleIn.x) && Number.isFinite(n.handleIn.y)
                ? {
                    x: Math.round(n.handleIn.x * 100) / 100,
                    y: Math.round(n.handleIn.y * 100) / 100,
                  }
                : null,
            handleOut:
              n.handleOut && Number.isFinite(n.handleOut.x) && Number.isFinite(n.handleOut.y)
                ? {
                    x: Math.round(n.handleOut.x * 100) / 100,
                    y: Math.round(n.handleOut.y * 100) / 100,
                  }
                : null,
          })),
        };
      })
      .filter((c) => c.nodes.length > 0),
  }));
}
