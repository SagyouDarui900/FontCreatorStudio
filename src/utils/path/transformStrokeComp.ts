import type { BezierNode, PathContour, Point } from '../../types';
import { generateId } from './id';
import {
  getContourPolygon,
  getContourSignedArea,
  getContoursBoundingBox,
  isPrecomputedContourContained,
  sampleContourPoints,
} from './bounds';

export interface AnisotropicStrokeCompensationOptions {
  /** Reference half-stroke width in source UPM units (default 32 at 1000 UPM). */
  referenceHalfStroke?: number;
}

/**
 * Compensate stroke thickness after anisotropic (non-uniform) scaling `(scaleX, scaleY)`.
 * Shifts closed contours along outward edge normals proportionally to `(1 - ratioX, 1 - ratioY)`
 * so vertical and horizontal stems maintain visual weight parity (e.g. 木 -> きへん).
 */
export function compensateAnisotropicStrokeWidth(
  contours: PathContour[],
  scaleX: number,
  scaleY: number,
  options?: AnisotropicStrokeCompensationOptions
): PathContour[] {
  if (!contours || contours.length === 0) return contours;
  const absSx = Math.abs(scaleX);
  const absSy = Math.abs(scaleY);
  if (!Number.isFinite(absSx) || !Number.isFinite(absSy) || absSx <= 1e-4 || absSy <= 1e-4) {
    return contours;
  }

  const maxScale = Math.max(absSx, absSy);
  const ratioX = absSx / maxScale;
  const ratioY = absSy / maxScale;
  if (Math.abs(ratioX - ratioY) <= 0.02) {
    return contours;
  }

  const baseHalfStroke =
    options?.referenceHalfStroke !== undefined &&
    Number.isFinite(options.referenceHalfStroke) &&
    options.referenceHalfStroke > 0
      ? options.referenceHalfStroke
      : 32;

  const targetHalfStroke = baseHalfStroke * maxScale;
  const compX = targetHalfStroke * (1 - ratioX);
  const compY = targetHalfStroke * (1 - ratioY);
  if (Math.abs(compX) < 0.25 && Math.abs(compY) < 0.25) {
    return contours;
  }

  const contourCount = contours.length;
  const bboxes = contours.map((c) =>
    c.closed && c.nodes && c.nodes.length >= 3 ? getContoursBoundingBox([c]) : null
  );
  const absAreas = contours.map((c) =>
    c.closed && c.nodes && c.nodes.length >= 3 ? Math.abs(getContourSignedArea(c)) : 0
  );
  const signedAreas = contours.map((c) =>
    c.closed && c.nodes && c.nodes.length >= 3 ? getContourSignedArea(c) : 0
  );
  const sampledPolys = contours.map((c) =>
    c.closed && c.nodes && c.nodes.length >= 3 ? sampleContourPoints(c, 8) : []
  );
  const hitPolys = contours.map((c) =>
    c.closed && c.nodes && c.nodes.length >= 3 ? getContourPolygon(c, 8) : []
  );

  return contours.map((contour, cIdx) => {
    if (!contour.closed || !contour.nodes || contour.nodes.length < 3) {
      return {
        ...contour,
        nodes: (contour.nodes || []).map((node) => ({ ...node })),
      };
    }

    const n = contour.nodes.length;
    const bboxI = bboxes[cIdx];
    const signedArea = signedAreas[cIdx];
    const absAreaI = absAreas[cIdx];
    const sampledI = sampledPolys[cIdx];

    let enclosingCount = 0;
    if (bboxI && sampledI.length > 0) {
      for (let j = 0; j < contourCount; j++) {
        if (cIdx === j) continue;
        const bboxJ = bboxes[j];
        const hitPolyJ = hitPolys[j];
        if (!bboxJ || hitPolyJ.length < 3) continue;
        if (
          isPrecomputedContourContained(
            bboxI,
            absAreaI,
            sampledI,
            bboxJ,
            absAreas[j],
            hitPolyJ
          )
        ) {
          enclosingCount++;
        }
      }
    }

    const isHole = enclosingCount % 2 === 1;
    // In screen Y-down coords, signedArea >= 0 -> CW -> right-hand normal (vy, -vx) points OUTWARD.
    const normalToOutwardSign = signedArea >= 0 ? 1 : -1;
    const glyphExpandSign = isHole ? -1 : 1;
    const signFactor = normalToOutwardSign * glyphExpandSign;

    const findDistinctNeighborIndex = (startIdx: number, step: 1 | -1): number => {
      const origin = contour.nodes[startIdx];
      for (let offset = 1; offset < n; offset++) {
        const candIdx = (startIdx + step * offset + n) % n;
        const cand = contour.nodes[candIdx];
        if (Math.hypot(cand.x - origin.x, cand.y - origin.y) > 0.05) {
          return candIdx;
        }
      }
      return (startIdx + step + n) % n;
    };

    const nodeDirections = contour.nodes.map((node, i) => {
      const prevIdx = findDistinctNeighborIndex(i, -1);
      const nextIdx = findDistinctNeighborIndex(i, 1);
      const prev = contour.nodes[prevIdx];
      const next = contour.nodes[nextIdx];

      const hasInHandle =
        node.handleIn && Math.hypot(node.x - node.handleIn.x, node.y - node.handleIn.y) > 0.05;
      const hasOutHandle =
        node.handleOut && Math.hypot(node.handleOut.x - node.x, node.handleOut.y - node.y) > 0.05;

      const v1x = hasInHandle ? node.x - node.handleIn!.x : node.x - prev.x;
      const v1y = hasInHandle ? node.y - node.handleIn!.y : node.y - prev.y;
      const len1 = Math.hypot(v1x, v1y) || 1;

      const v2x = hasOutHandle ? node.handleOut!.x - node.x : next.x - node.x;
      const v2y = hasOutHandle ? node.handleOut!.y - node.y : next.y - node.y;
      const len2 = Math.hypot(v2x, v2y) || 1;

      const n1x = v1y / len1;
      const n1y = -v1x / len1;
      const n2x = v2y / len2;
      const n2y = -v2x / len2;

      let avgNx = (n1x + n2x) / 2;
      let avgNy = (n1y + n2y) / 2;
      const avgLen = Math.hypot(avgNx, avgNy);
      if (avgLen < 1e-4) {
        avgNx = n1x;
        avgNy = n1y;
      } else {
        avgNx /= avgLen;
        avgNy /= avgLen;
      }

      const dot = avgNx * n1x + avgNy * n1y;
      const miterScale = dot > 0.35 ? Math.min(1.5, 1 / dot) : 1;

      return {
        prevIdx,
        nextIdx,
        unitShiftX: avgNx * miterScale * signFactor,
        unitShiftY: avgNy * miterScale * signFactor,
      };
    });

    const contourId = contour.id || generateId();
    const nodeIds = contour.nodes.map((nd) => nd.id || generateId());

    const buildCompensated = (scaleFactor: number): PathContour => {
      const shiftedPositions = contour.nodes.map((node, i) => {
        const dir = nodeDirections[i];
        return {
          x: Math.round((node.x + dir.unitShiftX * compX * scaleFactor) * 100) / 100,
          y: Math.round((node.y + dir.unitShiftY * compY * scaleFactor) * 100) / 100,
        };
      });

      const shiftedNodes: BezierNode[] = contour.nodes.map((node, i) => {
        const dir = nodeDirections[i];
        const newPos = shiftedPositions[i];

        let handleIn: Point | null = null;
        if (node.handleIn) {
          let hScale = 1;
          const prevOld = contour.nodes[dir.prevIdx];
          const prevNew = shiftedPositions[dir.prevIdx];
          const oldChord = Math.hypot(node.x - prevOld.x, node.y - prevOld.y);
          const newChord = Math.hypot(newPos.x - prevNew.x, newPos.y - prevNew.y);
          if (oldChord > 1) {
            hScale = Math.max(0.35, Math.min(1.8, newChord / oldChord));
          }
          handleIn = {
            x: Math.round((newPos.x + (node.handleIn.x - node.x) * hScale) * 100) / 100,
            y: Math.round((newPos.y + (node.handleIn.y - node.y) * hScale) * 100) / 100,
          };
        }

        let handleOut: Point | null = null;
        if (node.handleOut) {
          let hScale = 1;
          const nextOld = contour.nodes[dir.nextIdx];
          const nextNew = shiftedPositions[dir.nextIdx];
          const oldChord = Math.hypot(nextOld.x - node.x, nextOld.y - node.y);
          const newChord = Math.hypot(nextNew.x - newPos.x, nextNew.y - newPos.y);
          if (oldChord > 1) {
            hScale = Math.max(0.35, Math.min(1.8, newChord / oldChord));
          }
          handleOut = {
            x: Math.round((newPos.x + (node.handleOut.x - node.x) * hScale) * 100) / 100,
            y: Math.round((newPos.y + (node.handleOut.y - node.y) * hScale) * 100) / 100,
          };
        }

        return {
          ...node,
          id: nodeIds[i],
          x: newPos.x,
          y: newPos.y,
          handleIn,
          handleOut,
        };
      });

      return {
        ...contour,
        id: contourId,
        spiroMeta: undefined,
        nodes: shiftedNodes,
      };
    };

    const hasCollapsed = (candidate: PathContour): boolean => {
      if (!isHole || absAreaI <= 1) return false;
      const candSigned = getContourSignedArea(candidate);
      if ((signedArea > 0 && candSigned <= 0) || (signedArea < 0 && candSigned >= 0)) {
        return true;
      }
      if (Math.abs(candSigned) < absAreaI * 0.08) return true;
      if (bboxI) {
        const candBbox = getContoursBoundingBox([candidate]);
        if ((bboxI.width > 4 && candBbox.width < 2) || (bboxI.height > 4 && candBbox.height < 2)) {
          return true;
        }
      }
      return false;
    };

    const full = buildCompensated(1);
    if (!hasCollapsed(full)) return full;

    let lo = 0;
    let hi = 1;
    for (let iter = 0; iter < 10; iter++) {
      const mid = (lo + hi) / 2;
      if (hasCollapsed(buildCompensated(mid))) hi = mid;
      else lo = mid;
    }
    return buildCompensated(lo);
  });
}
