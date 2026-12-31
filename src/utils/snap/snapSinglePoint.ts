import { PathContour, Point, SnapGuideLine, GridSettings } from '../../types';
import { MetricsTargets, CustomGuideTarget, SnapPointResult } from './types';
import {
  buildContourBBoxCache,
  getHorizontalSnapTargets,
  getVerticalSnapTargets,
} from './targets';
import {
  SnapTarget,
  SnapTargetCache,
  DiagonalCandidate,
  getNearestCenterAlignedGrid,
  isGuideSnapEnabled,
  isGridSnapEnabled,
  targetScore,
  gridBeatsGuide,
  findBestDiagonalGuide,
  diagonalSnapGuide,
} from './snapOperationsHelpers';

/**
 * Snap a single point (Node drag, Pen tool, Shape drawing) to Baseline, LSB, Metrics, Guides, and Grid
 */
export function snapSinglePoint(
  rawPos: Point,
  otherContours: PathContour[],
  metrics: MetricsTargets,
  customGuides: CustomGuideTarget[] = [],
  threshold: number,
  gridSettings?: GridSettings,
  currentContourNodes?: { id?: string; x: number; y: number }[],
  excludeNodeId?: string,
  snapTargetCache?: SnapTargetCache
): SnapPointResult {
  const allowGuideSnap = isGuideSnapEnabled(gridSettings);
  const allowGridSnap = isGridSnapEnabled(gridSettings);

  // If both guide snap and grid snap are disabled, return raw point directly with zero snapping
  if (!allowGuideSnap && !allowGridSnap) {
    return { point: { x: Math.round(rawPos.x), y: Math.round(rawPos.y) }, activeGuides: [] };
  }

  let baseHTargets: SnapTarget[];
  let baseVTargets: SnapTarget[];
  let hNodeInsertIndex = 0;
  let vNodeInsertIndex = 0;
  let scanSameContourInline = false;

  if (snapTargetCache && allowGuideSnap) {
    // Session cache for the metric / guide / other-contour targets;
    // same-contour node targets are scanned directly in-place at their
    // exact section index with zero per-frame array/string/Set allocations.
    const base = snapTargetCache.getBaseTargets(otherContours, metrics, customGuides, gridSettings);
    baseHTargets = base.hTargets;
    baseVTargets = base.vTargets;
    hNodeInsertIndex = base.hNodeInsertIndex;
    vNodeInsertIndex = base.vNodeInsertIndex;
    scanSameContourInline = true;
  } else {
    const bboxCache = buildContourBBoxCache(otherContours);
    baseHTargets = allowGuideSnap
      ? getHorizontalSnapTargets(metrics, otherContours, customGuides, gridSettings, currentContourNodes, excludeNodeId, bboxCache)
      : [];
    baseVTargets = allowGuideSnap
      ? getVerticalSnapTargets(metrics, otherContours, customGuides, gridSettings, currentContourNodes, excludeNodeId, bboxCache)
      : [];
  }

  // Y axis snap — M10: pick by score (distance minus priority bonus),
  // not by distance alone, so the priority design in targets.ts applies.
  let snappedY = rawPos.y;
  let bestTargetY: SnapTarget | null = null;
  let bestGuideDiffY: number | null = null;
  let bestScoreY = Number.POSITIVE_INFINITY;

  const evalTargetY = (target: SnapTarget) => {
    const diff = Math.abs(rawPos.y - target.position);
    if (diff <= threshold) {
      const score = targetScore(diff, target.priority);
      if (score < bestScoreY) {
        bestTargetY = target;
        bestGuideDiffY = diff;
        bestScoreY = score;
      }
    }
  };

  if (scanSameContourInline) {
    const hSplit = Math.min(hNodeInsertIndex, baseHTargets.length);
    for (let i = 0; i < hSplit; i++) {
      evalTargetY(baseHTargets[i]);
    }
    if (currentContourNodes && currentContourNodes.length > 0) {
      const bandThreshold = threshold + 1;
      let seenY: Set<number> | null = null;
      let bestSameNodeY: { pos: number; rounded: number } | null = null;
      for (let i = 0; i < currentContourNodes.length; i++) {
        const node = currentContourNodes[i];
        if (node.id && node.id === excludeNodeId) continue;
        const diff = Math.abs(rawPos.y - node.y);
        if (diff > bandThreshold) continue;
        const rounded = Math.round(node.y);
        if (seenY === null) {
          seenY = new Set<number>();
        } else if (seenY.has(rounded)) {
          continue;
        }
        seenY.add(rounded);
        if (diff <= threshold) {
          const score = targetScore(diff, 8);
          if (score < bestScoreY) {
            bestScoreY = score;
            bestGuideDiffY = diff;
            bestSameNodeY = { pos: node.y, rounded };
            bestTargetY = null;
          }
        }
      }
      if (bestSameNodeY !== null) {
        bestTargetY = {
          position: bestSameNodeY.pos,
          name: `同パス頂点 (Y: ${bestSameNodeY.rounded})`,
          type: 'node',
          color: '#06b6d4',
          priority: 8,
        };
      }
    }
    for (let i = hSplit; i < baseHTargets.length; i++) {
      evalTargetY(baseHTargets[i]);
    }
  } else {
    for (let i = 0; i < baseHTargets.length; i++) {
      evalTargetY(baseHTargets[i]);
    }
  }

  // Evaluate grid snap for Y
  const gridCenterOrigin = (metrics.upm ?? 1000) / 2;
  let gridSnapY: number | null = null;
  let gridDiffY: number | null = null;
  if (allowGridSnap && (gridSettings?.gridSize ?? 0) > 1) {
    const step = gridSettings!.gridSize;
    const nearestGridY = getNearestCenterAlignedGrid(rawPos.y, step, gridCenterOrigin);
    const diff = Math.abs(rawPos.y - nearestGridY);
    if (diff <= threshold) {
      gridSnapY = nearestGridY;
      gridDiffY = diff;
    }
  }

  // M10: grid wins only when strictly closer than the guide; on a tie
  // the guide wins.
  const useGridY = gridBeatsGuide(gridDiffY, bestGuideDiffY);

  if (useGridY && gridSnapY !== null) {
    snappedY = gridSnapY;
  } else if (bestTargetY) {
    snappedY = bestTargetY.position;
  }
  const appliedDiffY = useGridY && gridDiffY !== null
    ? gridDiffY
    : bestTargetY && bestGuideDiffY !== null
      ? bestGuideDiffY
      : threshold + 1;

  // X axis snap
  let snappedX = rawPos.x;
  let bestTargetX: SnapTarget | null = null;
  let bestGuideDiffX: number | null = null;
  let bestScoreX = Number.POSITIVE_INFINITY;

  const evalTargetX = (target: SnapTarget) => {
    const diff = Math.abs(rawPos.x - target.position);
    if (diff <= threshold) {
      const score = targetScore(diff, target.priority);
      if (score < bestScoreX) {
        bestTargetX = target;
        bestGuideDiffX = diff;
        bestScoreX = score;
      }
    }
  };

  if (scanSameContourInline) {
    const vSplit = Math.min(vNodeInsertIndex, baseVTargets.length);
    for (let i = 0; i < vSplit; i++) {
      evalTargetX(baseVTargets[i]);
    }
    if (currentContourNodes && currentContourNodes.length > 0) {
      const bandThreshold = threshold + 1;
      let seenX: Set<number> | null = null;
      let bestSameNodeX: { pos: number; rounded: number } | null = null;
      for (let i = 0; i < currentContourNodes.length; i++) {
        const node = currentContourNodes[i];
        if (node.id && node.id === excludeNodeId) continue;
        const diff = Math.abs(rawPos.x - node.x);
        if (diff > bandThreshold) continue;
        const rounded = Math.round(node.x);
        if (seenX === null) {
          seenX = new Set<number>();
        } else if (seenX.has(rounded)) {
          continue;
        }
        seenX.add(rounded);
        if (diff <= threshold) {
          const score = targetScore(diff, 8);
          if (score < bestScoreX) {
            bestScoreX = score;
            bestGuideDiffX = diff;
            bestSameNodeX = { pos: node.x, rounded };
            bestTargetX = null;
          }
        }
      }
      if (bestSameNodeX !== null) {
        bestTargetX = {
          position: bestSameNodeX.pos,
          name: `同パス頂点 (X: ${bestSameNodeX.rounded})`,
          type: 'node',
          color: '#06b6d4',
          priority: 8,
        };
      }
    }
    for (let i = vSplit; i < baseVTargets.length; i++) {
      evalTargetX(baseVTargets[i]);
    }
  } else {
    for (let i = 0; i < baseVTargets.length; i++) {
      evalTargetX(baseVTargets[i]);
    }
  }

  // Evaluate grid snap for X
  let gridSnapX: number | null = null;
  let gridDiffX: number | null = null;
  if (allowGridSnap && (gridSettings?.gridSize ?? 0) > 1) {
    const step = gridSettings!.gridSize;
    const nearestGridX = getNearestCenterAlignedGrid(rawPos.x, step, gridCenterOrigin);
    const diff = Math.abs(rawPos.x - nearestGridX);
    if (diff <= threshold) {
      gridSnapX = nearestGridX;
      gridDiffX = diff;
    }
  }

  const useGridX = gridBeatsGuide(gridDiffX, bestGuideDiffX);

  if (useGridX && gridSnapX !== null) {
    snappedX = gridSnapX;
  } else if (bestTargetX) {
    snappedX = bestTargetX.position;
  }
  const appliedDiffX = useGridX && gridDiffX !== null
    ? gridDiffX
    : bestTargetX && bestGuideDiffX !== null
      ? bestGuideDiffX
      : threshold + 1;

  // Diagonal Guidelines snap evaluation
  let diagonalCandidate: DiagonalCandidate | null = null;
  if (allowGuideSnap) {
    diagonalCandidate = findBestDiagonalGuide(rawPos, customGuides, threshold);
  }

  const activeGuides: SnapGuideLine[] = [];
  // H2/L7: the diagonal wins only when it is strictly closer than the
  // snap distance actually applied on either axis (guide or grid
  // winner). A single-axis snap is no longer unconditionally discarded,
  // and a grid win is no longer ignored in the comparison.
  if (diagonalCandidate && diagonalCandidate.distance < Math.min(appliedDiffX, appliedDiffY)) {
    snappedX = diagonalCandidate.projected.x;
    snappedY = diagonalCandidate.projected.y;
    activeGuides.push(diagonalSnapGuide(diagonalCandidate, 'snap-pt-diag'));
  } else {
    if (useGridY && gridSnapY !== null) {
      activeGuides.push({
        id: `snap-pt-grid-h-${gridSnapY}`,
        type: 'h',
        position: gridSnapY,
        targetName: `グリッド線 (Y: ${gridSnapY})`,
        targetType: 'grid',
        color: '#10b981',
        // L14: the marker uses the snapped X, symmetric with the V guide.
        snapPoint: { x: snappedX, y: gridSnapY },
      });
    } else if (bestTargetY) {
      activeGuides.push({
        id: `snap-pt-h-${bestTargetY.type}-${bestTargetY.position}`,
        type: 'h',
        position: bestTargetY.position,
        targetName: bestTargetY.name,
        targetType: bestTargetY.type,
        color: bestTargetY.color,
        // L14: the marker uses the snapped X, symmetric with the V guide.
        snapPoint: { x: snappedX, y: bestTargetY.position },
      });
    }

    if (useGridX && gridSnapX !== null) {
      activeGuides.push({
        id: `snap-pt-grid-v-${gridSnapX}`,
        type: 'v',
        position: gridSnapX,
        targetName: `グリッド線 (X: ${gridSnapX})`,
        targetType: 'grid',
        color: '#10b981',
        snapPoint: { x: gridSnapX, y: snappedY },
      });
    } else if (bestTargetX) {
      activeGuides.push({
        id: `snap-pt-v-${bestTargetX.type}-${bestTargetX.position}`,
        type: 'v',
        position: bestTargetX.position,
        targetName: bestTargetX.name,
        targetType: bestTargetX.type,
        color: bestTargetX.color,
        snapPoint: { x: bestTargetX.position, y: snappedY },
      });
    }
  }

  return {
    point: { x: Math.round(snappedX), y: Math.round(snappedY) },
    activeGuides,
  };
}
