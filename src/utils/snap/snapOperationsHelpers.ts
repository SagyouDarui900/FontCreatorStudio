import { PathContour, Point, SnapGuideLine, GridSettings } from '../../types';
import { MetricsTargets, CustomGuideTarget } from './types';
import { projectPointOntoLine } from './math';
import {
  buildContourBBoxCache,
  getHorizontalSnapTargets,
  getVerticalSnapTargets,
} from './targets';

export type SnapTarget = ReturnType<typeof getHorizontalSnapTargets>[number];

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

export function getNearestCenterAlignedGrid(pos: number, step: number, centerOrigin: number): number {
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
export function isGuideSnapEnabled(gridSettings?: GridSettings): boolean {
  return gridSettings?.snapToGuides === true;
}

/**
 * M2: grid snapping only applies to grid lines that are actually drawn.
 * `showGrid` OFF means no visible grid lines, so there is nothing to
 * snap to. The `snapToGrid` setting itself is left untouched.
 */
export function isGridSnapEnabled(gridSettings?: GridSettings): boolean {
  return gridSettings?.snapToGrid === true && gridSettings?.showGrid === true;
}

/**
 * M10: one comparison rule for both snap functions. A candidate's score
 * is its distance minus a priority bonus (0.3 per priority point, the
 * factor `snapContourMovement` already used). A smaller score wins; an
 * exact score tie keeps the earlier target, so the higher-priority lines
 * listed first (baseline, LSB) win ties instead of the last-added
 * custom guide winning through `<=`.
 */
export function targetScore(diff: number, targetPriority: number, sourcePriority = 0, extraBonus = 0): number {
  return diff - (targetPriority + sourcePriority + extraBonus) * 0.3;
}

/**
 * M10 (grid vs guide): the grid wins only when it is strictly closer
 * than the guide candidate; on a tie the guide wins. Both snap
 * functions use this rule.
 */
export function gridBeatsGuide(
  gridDiff: number | null,
  guideDiff: number | null
): boolean {
  return gridDiff !== null && (guideDiff === null || gridDiff < guideDiff);
}

export interface DiagonalCandidate {
  guide: CustomGuideTarget;
  projected: Point;
  distance: number;
}

export function findBestDiagonalGuide(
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

export function diagonalSnapGuide(candidate: DiagonalCandidate, idPrefix = 'snap-diag'): SnapGuideLine {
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
