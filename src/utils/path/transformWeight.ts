import { BezierNode, PathContour, Point } from '../../types';
import { generateId } from './id';
import {
  getContourPolygon,
  getContourSignedArea,
  getContoursBoundingBox,
  isPrecomputedContourContained,
  sampleContourPoints,
} from './bounds';

/**
 * 輪郭の線の太さ（ウェイト）を一括で太く(+)/細く(-)補正するアルゴリズム
 * 独立した重なりストロークはすべて外側へ太らせ、囲まれた中抜き穴のみ内側へ縮めて黒味を増す。
 * 開輪郭には「外側」がないため太くすることにならず、法線方向への平行移動にしか
 * ならない（ずれる向きは描いた順序で決まる）ので、開輪郭は変更せずに返す。
 * @param contours 補正対象の輪郭リスト
 * @param delta 太さオフセットピクセル (正: ボールド化, 負: スリム化)
 */
export function adjustContoursWeight(contours: PathContour[], delta: number): PathContour[] {
  if (!contours || contours.length === 0 || delta === 0) return contours;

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
    const minNodes = contour.closed ? 3 : 2;
    if (!contour.nodes || contour.nodes.length < minNodes) {
      return contour;
    }

    // Open contours have no "outside": shifting nodes along the local normal
    // only translates the stroke instead of thickening it, and the shift
    // direction depends on the drawing order. Leave them unchanged (return
    // a copy so callers never share node objects with the input).
    if (!contour.closed) {
      return {
        ...contour,
        nodes: contour.nodes.map((node) => ({ ...node })),
      };
    }

    const n = contour.nodes.length;
    const bboxI = bboxes[cIdx];
    const signedArea = signedAreas[cIdx];
    const absAreaI = absAreas[cIdx];
    const sampledI = sampledPolys[cIdx];

    // True hole detection via containment parity using precomputed bboxes/polygons
    let enclosingCount = 0;
    if (contour.closed && bboxI && sampledI.length > 0) {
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
    // In screen Y-down coords:
    // - CW contour (signedArea >= 0): right-hand normal (vy, -vx) points OUTWARD.
    // - CCW contour (signedArea < 0): right-hand normal (vy, -vx) points INWARD.
    const normalToOutwardSign = signedArea >= 0 ? 1 : -1;
    const glyphExpandSign = isHole ? -1 : 1;
    const effectiveDelta = delta * normalToOutwardSign * glyphExpandSign;

    const findDistinctNeighborIndex = (startIdx: number, step: 1 | -1): number | null => {
      const origin = contour.nodes[startIdx];
      for (let offset = 1; offset < n; offset++) {
        const nextIdx = startIdx + step * offset;
        if (!contour.closed && (nextIdx < 0 || nextIdx >= n)) {
          return null;
        }
        const candIdx = (nextIdx + n) % n;
        const cand = contour.nodes[candIdx];
        if (Math.hypot(cand.x - origin.x, cand.y - origin.y) > 0.05) {
          return candIdx;
        }
      }
      if (!contour.closed) {
        const clamped = startIdx + step;
        return clamped >= 0 && clamped < n ? clamped : null;
      }
      return (startIdx + step + n) % n;
    };

    const nodeDirections = contour.nodes.map((node, i) => {
      const prevIdx = findDistinctNeighborIndex(i, -1);
      const nextIdx = findDistinctNeighborIndex(i, 1);
      const prev = prevIdx !== null ? contour.nodes[prevIdx] : null;
      const next = nextIdx !== null ? contour.nodes[nextIdx] : null;

      const hasInHandle =
        node.handleIn && Math.hypot(node.x - node.handleIn.x, node.y - node.handleIn.y) > 0.05;
      const hasOutHandle =
        node.handleOut && Math.hypot(node.handleOut.x - node.x, node.handleOut.y - node.y) > 0.05;

      // Incoming tangent vector
      let v1x = hasInHandle ? node.x - node.handleIn!.x : prev ? node.x - prev.x : 0;
      let v1y = hasInHandle ? node.y - node.handleIn!.y : prev ? node.y - prev.y : 0;
      let len1 = Math.hypot(v1x, v1y);

      // Outgoing tangent vector
      let v2x = hasOutHandle ? node.handleOut!.x - node.x : next ? next.x - node.x : 0;
      let v2y = hasOutHandle ? node.handleOut!.y - node.y : next ? next.y - node.y : 0;
      let len2 = Math.hypot(v2x, v2y);

      // For open contour endpoints without handles/neighbor on one side, reuse the active segment tangent
      if (len1 < 1e-4 && len2 >= 1e-4) {
        v1x = v2x;
        v1y = v2y;
        len1 = len2;
      } else if (len2 < 1e-4 && len1 >= 1e-4) {
        v2x = v1x;
        v2y = v1y;
        len2 = len1;
      } else if (len1 < 1e-4 && len2 < 1e-4) {
        len1 = 1;
        len2 = 1;
      }

      // セグメントの法線 (90度右回転: normal = (vy, -vx))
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

      // Clamped miter factor keeps right-angle edges accurate without spiking acute corners
      const dot = avgNx * n1x + avgNy * n1y;
      const miterScale = dot > 0.35 ? Math.min(1.5, 1 / dot) : 1;

      return {
        prevIdx,
        nextIdx,
        unitShiftX: avgNx * miterScale,
        unitShiftY: avgNy * miterScale,
      };
    });

    const contourId = generateId();
    const nodeIds = contour.nodes.map(() => generateId());

    const buildAdjustedContour = (scaledDelta: number): PathContour => {
      const shiftedPositions = contour.nodes.map((node, i) => {
        const dir = nodeDirections[i];
        return {
          x: Math.round((node.x + dir.unitShiftX * scaledDelta) * 100) / 100,
          y: Math.round((node.y + dir.unitShiftY * scaledDelta) * 100) / 100,
        };
      });

      const shiftedNodes: BezierNode[] = contour.nodes.map((node, i) => {
        const dir = nodeDirections[i];
        const newPos = shiftedPositions[i];

        let handleIn: Point | null = null;
        if (node.handleIn) {
          let scale = 1;
          if (dir.prevIdx !== null) {
            const prevOld = contour.nodes[dir.prevIdx];
            const prevNew = shiftedPositions[dir.prevIdx];
            const oldChord = Math.hypot(node.x - prevOld.x, node.y - prevOld.y);
            const newChord = Math.hypot(newPos.x - prevNew.x, newPos.y - prevNew.y);
            if (oldChord > 1) {
              scale = Math.max(0.35, Math.min(1.8, newChord / oldChord));
            }
          }
          handleIn = {
            x: Math.round((newPos.x + (node.handleIn.x - node.x) * scale) * 100) / 100,
            y: Math.round((newPos.y + (node.handleIn.y - node.y) * scale) * 100) / 100,
          };
        }

        let handleOut: Point | null = null;
        if (node.handleOut) {
          let scale = 1;
          if (dir.nextIdx !== null) {
            const nextOld = contour.nodes[dir.nextIdx];
            const nextNew = shiftedPositions[dir.nextIdx];
            const oldChord = Math.hypot(nextOld.x - node.x, nextOld.y - node.y);
            const newChord = Math.hypot(nextNew.x - newPos.x, nextNew.y - newPos.y);
            if (oldChord > 1) {
              scale = Math.max(0.35, Math.min(1.8, newChord / oldChord));
            }
          }
          handleOut = {
            x: Math.round((newPos.x + (node.handleOut.x - node.x) * scale) * 100) / 100,
            y: Math.round((newPos.y + (node.handleOut.y - node.y) * scale) * 100) / 100,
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

    const isMovingInward = (!isHole && delta < 0) || (isHole && delta > 0);
    const hasCollapsedOrInverted = (candidate: PathContour): boolean => {
      if (!isMovingInward || absAreaI <= 1) return false;
      const candSignedArea = getContourSignedArea(candidate);
      if ((signedArea > 0 && candSignedArea <= 0) || (signedArea < 0 && candSignedArea >= 0)) {
        return true;
      }
      if (Math.abs(candSignedArea) < absAreaI * 0.08) {
        return true;
      }
      if (bboxI) {
        const candBbox = getContoursBoundingBox([candidate]);
        if ((bboxI.width > 4 && candBbox.width < 2) || (bboxI.height > 4 && candBbox.height < 2)) {
          return true;
        }
      }
      return false;
    };

    const fullResult = buildAdjustedContour(effectiveDelta);
    if (!hasCollapsedOrInverted(fullResult)) {
      return fullResult;
    }

    // Clamp inward offset scale via binary search so heavy thinning never flips winding inside-out
    let lo = 0;
    let hi = 1;
    for (let iter = 0; iter < 10; iter++) {
      const mid = (lo + hi) / 2;
      const probe = buildAdjustedContour(effectiveDelta * mid);
      if (hasCollapsedOrInverted(probe)) {
        hi = mid;
      } else {
        lo = mid;
      }
    }
    return buildAdjustedContour(effectiveDelta * lo);
  });
}
