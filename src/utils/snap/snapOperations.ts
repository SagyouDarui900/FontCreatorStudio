import { PathContour, Point, SnapGuideLine, GridSettings } from '../../types';
import { MetricsTargets, CustomGuideTarget, SnapMovementResult, SnapPointResult } from './types';
import { projectPointOntoLine } from './math';
import {
  buildContourBBoxCache,
  getHorizontalSnapTargets,
  getVerticalSnapTargets,
} from './targets';

/**
 * Session-scoped cache for the snap target lists.
 *
 * During a drag the other contours do not change (the drag replaces
 * only the dragged contour, which is excluded from `otherContours`),
 * and metrics / custom guides / grid settings do not change either —
 * so the target list built on the first snap call is identical on
 * every later call of the same session. Rebuilding it per pointermove
 * re-ran a bbox pass over every other contour, rebuilt ~100 target
 * objects with formatted names, and re-ran the source × target double
 * loop setup. The cache holds the built lists in a session ref (see
 * useTransformSession / useNodeEditing) and reuses them while the
 * other-contour object identities and the metrics / guides / settings
 * references are unchanged.
 *
 * The lists are built without same-contour node targets (section 5):
 * those are the only part that moves during a node drag, so
 * `snapSinglePoint` rebuilds just that part per call and splices it
 * in at `hNodeInsertIndex` / `vNodeInsertIndex` — the position where
 * section 5 sits in the built list (after the metric/frame targets,
 * before the guide/contour targets), so target order — and therefore
 * tie-breaking — is unchanged. One difference remains: the cached
 * contour targets were deduped without the node targets present, so
 * a contour target at the same quantized position as a node target
 * stays in the list instead of being suppressed. That cannot change
 * the snap result: for the same source point the node target (priority
 * 8) always beats the contour target (priority 3-4) by 1.2 score at a
 * position difference of at most 0.01, and the active guides come
 * from the best target only.
 */
export interface SnapTargetCache {
  getBaseTargets(
    otherContours: PathContour[],
    metrics: MetricsTargets,
    customGuides: CustomGuideTarget[],
    gridSettings?: GridSettings
  ): {
    hTargets: SnapTarget[];
    vTargets: SnapTarget[];
    hNodeInsertIndex: number;
    vNodeInsertIndex: number;
  };
}

export function createSnapTargetCache(): SnapTargetCache {
  let cached: {
    otherContours: PathContour[];
    metrics: MetricsTargets;
    customGuides: CustomGuideTarget[];
    gridSettings?: GridSettings;
    hTargets: SnapTarget[];
    vTargets: SnapTarget[];
    hNodeInsertIndex: number;
    vNodeInsertIndex: number;
  } | null = null;

  return {
    getBaseTargets(otherContours, metrics, customGuides, gridSettings) {
      if (
        cached !== null &&
        cached.metrics === metrics &&
        cached.customGuides === customGuides &&
        cached.gridSettings === gridSettings &&
        cached.otherContours.length === otherContours.length &&
        cached.otherContours.every((c, i) => c === otherContours[i])
      ) {
        return cached;
      }
      const bboxCache = buildContourBBoxCache(otherContours);
      const hTargets = getHorizontalSnapTargets(
        metrics,
        otherContours,
        customGuides,
        gridSettings,
        undefined,
        undefined,
        bboxCache
      );
      const vTargets = getVerticalSnapTargets(
        metrics,
        otherContours,
        customGuides,
        gridSettings,
        undefined,
        undefined,
        bboxCache
      );
      // Node targets (section 5) slot in after the metric/frame
      // targets (sections 1-4). Probe with one dummy node to find
      // that slot once per cache build; the probe has no other
      // contours, so it costs no bbox work.
      const hProbe = getHorizontalSnapTargets(metrics, [], [], gridSettings, [{ x: 0, y: 0 }]);
      const vProbe = getVerticalSnapTargets(metrics, [], [], gridSettings, [{ x: 0, y: 0 }]);
      const entry = {
        otherContours: [...otherContours],
        metrics,
        customGuides,
        gridSettings,
        hTargets,
        vTargets,
        hNodeInsertIndex: Math.max(0, hProbe.findIndex((t) => t.type === 'node')),
        vNodeInsertIndex: Math.max(0, vProbe.findIndex((t) => t.type === 'node')),
      };
      cached = entry;
      return entry;
    },
  };
}

function getNearestCenterAlignedGrid(pos: number, step: number, centerOrigin: number): number {
  return Math.round((pos - centerOrigin) / step) * step + centerOrigin;
}

/**
 * L13: snap radius in font units for a zoom level. The old
 * `Math.max(7, Math.round(12 / zoom))` widened the on-screen radius at
 * high zoom (14 screen px at zoom 2, 21 at zoom 3). The radius is now
 * `Math.round(12 / zoom)` as-is, so it stays close to 12 screen px; the
 * floor of 1 only keeps the threshold from reaching 0 at extreme zoom.
 * `snapThresholdPx` is the on-screen radius in pixels (preferences
 * `snapThresholdPx`, default 12); callers that pass it use the user's
 * setting, callers that omit it keep the previous behavior.
 */
export function getSnapThreshold(zoom: number, snapThresholdPx = 12): number {
  const z = zoom && zoom > 0 ? zoom : 1;
  const base = Number.isFinite(snapThresholdPx) && snapThresholdPx > 0 ? snapThresholdPx : 12;
  return Math.max(1, Math.round(base / z));
}

/** L6: guide snapping is OFF unless explicitly enabled. An absent
 * `gridSettings` therefore means OFF, matching the `GridSettings`
 * comment "Undefined means OFF". */
function isGuideSnapEnabled(gridSettings?: GridSettings): boolean {
  return gridSettings?.snapToGuides === true;
}

/**
 * M2: grid snapping only applies to grid lines that are actually drawn.
 * `showGrid` OFF means no visible grid lines, so there is nothing to
 * snap to. The `snapToGrid` setting itself is left untouched.
 */
function isGridSnapEnabled(gridSettings?: GridSettings): boolean {
  return gridSettings?.snapToGrid === true && gridSettings?.showGrid === true;
}

type SnapTarget = ReturnType<typeof getHorizontalSnapTargets>[number];

/**
 * M10: one comparison rule for both snap functions. A candidate's score
 * is its distance minus a priority bonus (0.3 per priority point, the
 * factor `snapContourMovement` already used). A smaller score wins; an
 * exact score tie keeps the earlier target, so the higher-priority lines
 * listed first (baseline, LSB) win ties instead of the last-added
 * custom guide winning through `<=`.
 */
function targetScore(diff: number, targetPriority: number, sourcePriority = 0, extraBonus = 0): number {
  return diff - (targetPriority + sourcePriority + extraBonus) * 0.3;
}

/**
 * M10 (grid vs guide): the grid wins only when it is strictly closer
 * than the guide candidate; on a tie the guide wins. Both snap
 * functions use this rule.
 */
function gridBeatsGuide(
  gridDiff: number | null,
  guideDiff: number | null
): boolean {
  return gridDiff !== null && (guideDiff === null || gridDiff < guideDiff);
}

interface DiagonalCandidate {
  guide: CustomGuideTarget;
  projected: Point;
  distance: number;
}

function findBestDiagonalGuide(
  point: Point,
  customGuides: CustomGuideTarget[],
  threshold: number
): DiagonalCandidate | null {
  let best: DiagonalCandidate | null = null;
  for (const guide of customGuides) {
    if (guide.type === 'diagonal' && guide.p1) {
      const { projected, distance } = projectPointOntoLine(point, guide.p1, guide.p2, guide.angle);
      if (distance <= threshold && (best === null || distance < best.distance)) {
        best = { guide, projected, distance };
      }
    }
  }
  return best;
}

function diagonalSnapGuide(candidate: DiagonalCandidate, idPrefix = 'snap-diag'): SnapGuideLine {
  const { guide, projected } = candidate;
  return {
    id: `${idPrefix}-${guide.id}`,
    type: 'diagonal',
    position: 0,
    targetName: guide.label || `斜めガイド (${Math.round(guide.angle ?? 0)}°)`,
    targetType: 'custom',
    color: guide.color || '#06b6d4',
    snapPoint: { x: projected.x, y: projected.y },
    p1: guide.p1,
    p2: guide.p2,
    angle: guide.angle,
  };
}

/**
 * Snap contour movement (dragging entire path) to Baseline, LSB, Metrics, and other contours
 */
export function snapContourMovement(
  initialBBox: { minX: number; minY: number; maxX: number; maxY: number; centerX: number; centerY: number },
  rawDx: number,
  rawDy: number,
  otherContours: PathContour[],
  metrics: MetricsTargets,
  customGuides: CustomGuideTarget[] = [],
  threshold: number,
  activeContourNodes?: { x: number; y: number }[],
  gridSettings?: GridSettings,
  snapTargetCache?: SnapTargetCache
): SnapMovementResult {
  const allowGuideSnap = isGuideSnapEnabled(gridSettings);
  const allowGridSnap = isGridSnapEnabled(gridSettings);

  // If both guide snap and grid snap are disabled, return raw movement with zero snapping
  if (!allowGuideSnap && !allowGridSnap) {
    return { dx: rawDx, dy: rawDy, activeGuides: [] };
  }

  let hTargets: SnapTarget[];
  let vTargets: SnapTarget[];
  if (snapTargetCache && allowGuideSnap) {
    // Session cache: the target list is identical for the whole drag
    // (other contours, metrics, guides and settings do not change).
    const base = snapTargetCache.getBaseTargets(otherContours, metrics, customGuides, gridSettings);
    hTargets = base.hTargets;
    vTargets = base.vTargets;
  } else {
    const bboxCache = buildContourBBoxCache(otherContours);
    hTargets = allowGuideSnap
      ? getHorizontalSnapTargets(metrics, otherContours, customGuides, gridSettings, undefined, undefined, bboxCache)
      : [];
    vTargets = allowGuideSnap
      ? getVerticalSnapTargets(metrics, otherContours, customGuides, gridSettings, undefined, undefined, bboxCache)
      : [];
  }

  // Current tentative positions with raw delta
  const curMinX = initialBBox.minX + rawDx;
  const curCenterX = initialBBox.centerX + rawDx;
  const curMaxX = initialBBox.maxX + rawDx;

  const curMinY = initialBBox.minY + rawDy;
  const curCenterY = initialBBox.centerY + rawDy;
  const curMaxY = initialBBox.maxY + rawDy;

  // --- Horizontal Snapping (Y-axis: Baseline, etc.) ---
  const ySources = [
    { pos: curMaxY, name: '下端', priority: 3 }, // Bottom edge (especially for baseline)
    { pos: curMinY, name: '上端', priority: 2 },
    { pos: curCenterY, name: '中央', priority: 1 },
  ];

  const sampledContourNodes =
    activeContourNodes && activeContourNodes.length > 120
      ? (() => {
          const stride = Math.ceil(activeContourNodes.length / 64);
          const sampled: { x: number; y: number }[] = [];
          for (let i = 0; i < activeContourNodes.length; i += stride) {
            sampled.push(activeContourNodes[i]);
          }
          return sampled;
        })()
      : activeContourNodes;

  // L15: all nodes of the moved contour are snap sources (evenly sampled on very dense paths).
  if (sampledContourNodes && sampledContourNodes.length > 0) {
    for (const node of sampledContourNodes) {
      ySources.push({ pos: node.y + rawDy, name: 'アンカー', priority: 2 });
    }
  }

  let bestSnapY: { delta: number; target: SnapTarget; source: typeof ySources[0]; score: number; diff: number } | null = null;

  for (const src of ySources) {
    for (const target of hTargets) {
      const diff = Math.abs(src.pos - target.position);
      if (diff <= threshold) {
        // Boost priority for baseline with bottom edge
        const isBaselineBottom = target.type === 'baseline' && src.name === '下端';
        const score = targetScore(diff, target.priority, src.priority, isBaselineBottom ? 4 : 0);

        if (bestSnapY === null || score < bestSnapY.score) {
          bestSnapY = {
            delta: target.position - src.pos,
            target,
            source: src,
            score,
            diff,
          };
        }
      }
    }
  }

  // Check magnetic grid snap candidate
  const gridCenterOrigin = (metrics.upm ?? 1000) / 2;
  let bestGridSnapY: { delta: number; nearestGridY: number; source: typeof ySources[0]; diff: number } | null = null;
  if (allowGridSnap && (gridSettings?.gridSize ?? 0) > 1) {
    const step = gridSettings!.gridSize;
    for (const src of ySources) {
      const nearestGridY = getNearestCenterAlignedGrid(src.pos, step, gridCenterOrigin);
      const diff = Math.abs(src.pos - nearestGridY);
      if (diff <= threshold) {
        if (bestGridSnapY === null || diff < bestGridSnapY.diff) {
          bestGridSnapY = {
            delta: nearestGridY - src.pos,
            nearestGridY,
            source: src,
            diff,
          };
        }
      }
    }
  }

  // Determine whether guide snap or grid snap wins for Y (M10: grid wins
  // only when strictly closer; on a tie the guide wins).
  const useGridY = gridBeatsGuide(bestGridSnapY?.diff ?? null, bestSnapY?.diff ?? null);

  let finalDy = rawDy;
  if (useGridY && bestGridSnapY) {
    finalDy = rawDy + bestGridSnapY.delta;
  } else if (bestSnapY) {
    finalDy = rawDy + bestSnapY.delta;
  }

  // --- Vertical Snapping (X-axis: LSB, etc.) ---
  const xSources = [
    { pos: curMinX, name: '左端', priority: 3 }, // Left edge (especially for LSB)
    { pos: curCenterX, name: '中央', priority: 1 },
    { pos: curMaxX, name: '右端', priority: 2 },
  ];

  if (sampledContourNodes && sampledContourNodes.length > 0) {
    for (const node of sampledContourNodes) {
      xSources.push({ pos: node.x + rawDx, name: 'アンカー', priority: 2 });
    }
  }

  let bestSnapX: { delta: number; target: SnapTarget; source: typeof xSources[0]; score: number; diff: number } | null = null;

  for (const src of xSources) {
    for (const target of vTargets) {
      const diff = Math.abs(src.pos - target.position);
      if (diff <= threshold) {
        const isLsbLeft = target.type === 'lsb' && src.name === '左端';
        const score = targetScore(diff, target.priority, src.priority, isLsbLeft ? 4 : 0);

        if (bestSnapX === null || score < bestSnapX.score) {
          bestSnapX = {
            delta: target.position - src.pos,
            target,
            source: src,
            score,
            diff,
          };
        }
      }
    }
  }

  // Check magnetic grid snap candidate for X
  let bestGridSnapX: { delta: number; nearestGridX: number; source: typeof xSources[0]; diff: number } | null = null;
  if (allowGridSnap && (gridSettings?.gridSize ?? 0) > 1) {
    const step = gridSettings!.gridSize;
    for (const src of xSources) {
      const nearestGridX = getNearestCenterAlignedGrid(src.pos, step, gridCenterOrigin);
      const diff = Math.abs(src.pos - nearestGridX);
      if (diff <= threshold) {
        if (bestGridSnapX === null || diff < bestGridSnapX.diff) {
          bestGridSnapX = {
            delta: nearestGridX - src.pos,
            nearestGridX,
            source: src,
            diff,
          };
        }
      }
    }
  }

  const useGridX = gridBeatsGuide(bestGridSnapX?.diff ?? null, bestSnapX?.diff ?? null);

  let finalDx = rawDx;
  if (useGridX && bestGridSnapX) {
    finalDx = rawDx + bestGridSnapX.delta;
  } else if (bestSnapX) {
    finalDx = rawDx + bestSnapX.delta;
  }

  // --- Diagonal Guidelines (M9) ---
  // Like snapSinglePoint's projection snap, but applied as a movement
  // delta: each moved source point (bbox corners/center and every node)
  // is projected onto each diagonal guide, and the closest projection
  // within the threshold is a candidate delta adjustment.
  let diagonalCandidate: DiagonalCandidate | null = null;
  let diagonalSource: Point | null = null;
  if (allowGuideSnap) {
    const movedPoints: Point[] = [
      { x: curMinX, y: curMinY },
      { x: curMaxX, y: curMaxY },
      { x: curCenterX, y: curCenterY },
    ];
    if (sampledContourNodes) {
      for (const node of sampledContourNodes) {
        movedPoints.push({ x: node.x + rawDx, y: node.y + rawDy });
      }
    }
    for (const point of movedPoints) {
      const candidate = findBestDiagonalGuide(point, customGuides, threshold);
      if (candidate && (diagonalCandidate === null || candidate.distance < diagonalCandidate.distance)) {
        diagonalCandidate = candidate;
        diagonalSource = point;
      }
    }
  }

  // H2/L7 (same rule as snapSinglePoint): the diagonal wins only when
  // it is strictly closer than the snap distance actually applied on
  // either axis (guide or grid winner). An axis that did not snap
  // counts as threshold + 1, so an unopposed diagonal still wins.
  const appliedDiffY = useGridY && bestGridSnapY
    ? bestGridSnapY.diff
    : bestSnapY
      ? bestSnapY.diff
      : threshold + 1;
  const appliedDiffX = useGridX && bestGridSnapX
    ? bestGridSnapX.diff
    : bestSnapX
      ? bestSnapX.diff
      : threshold + 1;

  const activeGuides: SnapGuideLine[] = [];
  if (diagonalCandidate && diagonalSource && diagonalCandidate.distance < Math.min(appliedDiffX, appliedDiffY)) {
    finalDx = rawDx + (diagonalCandidate.projected.x - diagonalSource.x);
    finalDy = rawDy + (diagonalCandidate.projected.y - diagonalSource.y);
    activeGuides.push(diagonalSnapGuide(diagonalCandidate));
  } else {
    if (useGridY && bestGridSnapY) {
      activeGuides.push({
        id: `snap-grid-h-${bestGridSnapY.nearestGridY}`,
        type: 'h',
        position: bestGridSnapY.nearestGridY,
        targetName: `グリッド線 (Y: ${bestGridSnapY.nearestGridY}) [${bestGridSnapY.source.name}吸着]`,
        targetType: 'grid',
        color: '#10b981',
        matchedSource: bestGridSnapY.source.name,
        // L14: the marker X is the snapped center X, not the pre-snap one.
        snapPoint: { x: curCenterX + (finalDx - rawDx), y: bestGridSnapY.nearestGridY },
      });
    } else if (bestSnapY) {
      activeGuides.push({
        id: `snap-h-${bestSnapY.target.type}-${bestSnapY.target.position}`,
        type: 'h',
        position: bestSnapY.target.position,
        targetName: `${bestSnapY.target.name} [${bestSnapY.source.name}吸着]`,
        targetType: bestSnapY.target.type,
        color: bestSnapY.target.color,
        matchedSource: bestSnapY.source.name,
        // L14: the marker X is the snapped center X, not the pre-snap one.
        snapPoint: {
          x: curCenterX + (finalDx - rawDx),
          y: bestSnapY.target.position,
        },
      });
    }

    if (useGridX && bestGridSnapX) {
      activeGuides.push({
        id: `snap-grid-v-${bestGridSnapX.nearestGridX}`,
        type: 'v',
        position: bestGridSnapX.nearestGridX,
        targetName: `グリッド線 (X: ${bestGridSnapX.nearestGridX}) [${bestGridSnapX.source.name}吸着]`,
        targetType: 'grid',
        color: '#10b981',
        matchedSource: bestGridSnapX.source.name,
        snapPoint: { x: bestGridSnapX.nearestGridX, y: curCenterY + (finalDy - rawDy) },
      });
    } else if (bestSnapX) {
      activeGuides.push({
        id: `snap-v-${bestSnapX.target.type}-${bestSnapX.target.position}`,
        type: 'v',
        position: bestSnapX.target.position,
        targetName: `${bestSnapX.target.name} [${bestSnapX.source.name}吸着]`,
        targetType: bestSnapX.target.type,
        color: bestSnapX.target.color,
        matchedSource: bestSnapX.source.name,
        snapPoint: {
          x: bestSnapX.target.position,
          y: curCenterY + (finalDy - rawDy),
        },
      });
    }
  }

  return {
    dx: Math.round(finalDx),
    dy: Math.round(finalDy),
    activeGuides,
  };
}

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

  let baseHTargets: SnapTarget[] = [];
  let baseVTargets: SnapTarget[] = [];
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
