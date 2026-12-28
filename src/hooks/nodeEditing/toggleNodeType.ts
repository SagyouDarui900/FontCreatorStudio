import type { PathContour } from '../../types';

const roundTenth = (v: number) => Math.round(v * 10) / 10;

export interface ToggleNodeTypesResult {
  updated: PathContour[];
  count: number;
  primaryIsCorner: boolean;
}

/**
 * Toggle the node type (corner <-> smooth) for all `targetIds` across
 * `liveContours`, matching the primary targeted node's direction.
 */
export function toggleNodeTypesInContours(
  liveContours: PathContour[],
  targetIds: string[]
): ToggleNodeTypesResult {
  let primaryIsCorner = true;
  for (const c of liveContours) {
    const found = c.nodes.find((n) => targetIds.includes(n.id));
    if (found) {
      primaryIsCorner = found.type !== 'smooth' && found.type !== 'symmetric';
      break;
    }
  }

  let count = 0;
  const updated = liveContours.map((c) => {
    const hasAny = c.nodes.some((n) => targetIds.includes(n.id));
    if (!hasAny) return c;

    return {
      ...c,
      ...(c.spiroMeta?.enabled ? { spiroMeta: undefined } : {}),
      nodes: c.nodes.map((node, idx) => {
        if (!targetIds.includes(node.id)) return node;
        count++;

        if (!primaryIsCorner) {
          return {
            ...node,
            type: 'corner' as const,
          };
        }

        // Convert to smooth
        let handleIn = node.handleIn;
        let handleOut = node.handleOut;
        if (!handleIn && !handleOut) {
          // L8: on an open contour the end nodes have only one real
          // neighbour. Measuring against the opposite end would bend
          // the end toward it, so use only the adjacent segment.
          const len = c.nodes.length;
          const prev = !c.closed && idx === 0 ? null : c.nodes[(idx - 1 + len) % len];
          const next = !c.closed && idx === len - 1 ? null : c.nodes[(idx + 1) % len];
          if (prev && next) {
            const angle = Math.atan2(next.y - prev.y, next.x - prev.x);
            const hLen = Math.min(45, Math.hypot(next.x - prev.x, next.y - prev.y) * 0.25);
            handleOut = {
              x: roundTenth(node.x + Math.cos(angle) * hLen),
              y: roundTenth(node.y + Math.sin(angle) * hLen),
            };
            handleIn = {
              x: roundTenth(node.x - Math.cos(angle) * hLen),
              y: roundTenth(node.y - Math.sin(angle) * hLen),
            };
          } else if (prev || next) {
            // Open contour endpoint: generate only the handle on the
            // side of the real adjacent segment.
            const other = (prev ?? next)!;
            const angle = Math.atan2(other.y - node.y, other.x - node.x);
            const hLen = Math.min(45, Math.hypot(other.x - node.x, other.y - node.y) * 0.25);
            const handle = {
              x: roundTenth(node.x + Math.cos(angle) * hLen),
              y: roundTenth(node.y + Math.sin(angle) * hLen),
            };
            if (prev) handleIn = handle;
            else handleOut = handle;
          }
        } else if (handleOut && !handleIn) {
          handleIn = {
            x: roundTenth(node.x - (handleOut.x - node.x)),
            y: roundTenth(node.y - (handleOut.y - node.y)),
          };
        } else if (handleIn && !handleOut) {
          handleOut = {
            x: roundTenth(node.x - (handleIn.x - node.x)),
            y: roundTenth(node.y - (handleIn.y - node.y)),
          };
        } else if (handleIn && handleOut) {
          const dxOut = handleOut.x - node.x;
          const dyOut = handleOut.y - node.y;
          const lenOut = Math.hypot(dxOut, dyOut) || 40;
          const dxIn = node.x - handleIn.x;
          const dyIn = node.y - handleIn.y;
          const lenIn = Math.hypot(dxIn, dyIn) || 40;
          const avgDx = dxOut / lenOut + dxIn / lenIn;
          const avgDy = dyOut / lenOut + dyIn / lenIn;
          const norm = Math.hypot(avgDx, avgDy);
          const dirX = norm > 1e-6 ? avgDx / norm : dxOut / lenOut;
          const dirY = norm > 1e-6 ? avgDy / norm : dyOut / lenOut;
          handleOut = {
            x: roundTenth(node.x + dirX * lenOut),
            y: roundTenth(node.y + dirY * lenOut),
          };
          handleIn = {
            x: roundTenth(node.x - dirX * lenIn),
            y: roundTenth(node.y - dirY * lenIn),
          };
        }

        return {
          ...node,
          type: 'smooth' as const,
          handleIn,
          handleOut,
        };
      }),
    };
  });

  return { updated, count, primaryIsCorner };
}
