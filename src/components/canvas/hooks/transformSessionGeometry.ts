import {
  PathContour,
  Point,
  GridSettings,
  SnapGuideLine,
  CustomGuideline,
  SnapMetrics,
} from '../../../types';
import { getContoursBoundingBox } from '../../../utils/path';
import { transformSpiroMeta } from '../../../utils/path/stroke_modules/spiro';
import {
  snapContourMovement,
  snapSinglePoint,
  getSnapThreshold,
  type SnapTargetCache,
} from '../../../utils/snap';

export function areSnapGuidesEqual(a: SnapGuideLine[], b: SnapGuideLine[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ga = a[i];
    const gb = b[i];
    if (
      ga.id !== gb.id ||
      ga.type !== gb.type ||
      ga.position !== gb.position ||
      ga.targetType !== gb.targetType ||
      ga.targetName !== gb.targetName ||
      ga.snapPoint?.x !== gb.snapPoint?.x ||
      ga.snapPoint?.y !== gb.snapPoint?.y
    ) {
      return false;
    }
  }
  return true;
}

export type TransformHandleType =
  | 'move'
  | 'rotate'
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w';

export interface TransformSessionData {
  handle: TransformHandleType;
  startPoint: Point;
  initialBBox: ReturnType<typeof getContoursBoundingBox>;
  initialContours: PathContour[];
  targetIds: string[];
  allInitialNodes?: Point[];
  pointerId?: number;
  pointerType?: string;
  hasActivated?: boolean;
}

export interface ComputeTransformSessionFrameArgs {
  move: { pos: Point; altKey: boolean; shiftKey: boolean; targetIds: string[] };
  activeSession: TransformSessionData;
  currentContours: PathContour[];
  gridSettings: GridSettings;
  snapMetrics: SnapMetrics;
  customGuidelines: CustomGuideline[];
  liveZoom: number;
  snapThresholdPx: number;
  snapTargetCache: SnapTargetCache;
}

export interface ComputeTransformSessionFrameResult {
  nextContours: PathContour[];
  guides: SnapGuideLine[];
  rotateAngle?: number;
}

export function computeTransformSessionFrame({
  move,
  activeSession,
  currentContours,
  gridSettings,
  snapMetrics,
  customGuidelines,
  liveZoom,
  snapThresholdPx,
  snapTargetCache,
}: ComputeTransformSessionFrameArgs): ComputeTransformSessionFrameResult {
  const { pos, altKey, shiftKey, targetIds: activeTargetIds } = move;
  const activeTargetIdSet = new Set(activeTargetIds);
  const { handle, startPoint, initialBBox, initialContours, allInitialNodes: precomputedNodes } =
    activeSession;
  const rawDx = pos.x - startPoint.x;
  const rawDy = pos.y - startPoint.y;

  if (handle === 'move') {
    let finalDx = rawDx;
    let finalDy = rawDy;
    let guides: SnapGuideLine[] = [];

    if (!altKey && (Boolean(gridSettings.snapToGuides) || Boolean(gridSettings.snapToGrid))) {
      const otherContours = currentContours.filter((c) => !activeTargetIdSet.has(c.id));
      const snapThreshold = getSnapThreshold(liveZoom, snapThresholdPx);
      const allInitialNodes = precomputedNodes || initialContours.flatMap((c) => c.nodes);
      const snapResult = snapContourMovement(
        initialBBox,
        rawDx,
        rawDy,
        otherContours,
        snapMetrics,
        customGuidelines,
        snapThreshold,
        allInitialNodes,
        gridSettings,
        snapTargetCache
      );
      finalDx = snapResult.dx;
      finalDy = snapResult.dy;
      guides = snapResult.activeGuides;
    }

    const updatedMap = new Map<string, PathContour>();
    for (const ic of initialContours) {
      updatedMap.set(ic.id, {
        ...ic,
        nodes: ic.nodes.map((n) => ({
          ...n,
          x: Math.round(n.x + finalDx),
          y: Math.round(n.y + finalDy),
          handleIn: n.handleIn
            ? { x: Math.round(n.handleIn.x + finalDx), y: Math.round(n.handleIn.y + finalDy) }
            : null,
          handleOut: n.handleOut
            ? { x: Math.round(n.handleOut.x + finalDx), y: Math.round(n.handleOut.y + finalDy) }
            : null,
        })),
        ...(ic.spiroMeta?.enabled
          ? {
              spiroMeta: transformSpiroMeta(
                ic.spiroMeta,
                (p) => ({ x: p.x + finalDx, y: p.y + finalDy }),
                Math.round
              ),
            }
          : {}),
      });
    }

    return {
      nextContours: currentContours.map((c) => updatedMap.get(c.id) || c),
      guides,
    };
  }

  if (handle === 'rotate') {
    const { centerX, centerY } = initialBBox;
    const startAngle = Math.atan2(startPoint.y - centerY, startPoint.x - centerX);
    const currAngle = Math.atan2(pos.y - centerY, pos.x - centerX);
    let delta = currAngle - startAngle;

    if (shiftKey) {
      const step = (15 * Math.PI) / 180;
      delta = Math.round(delta / step) * step;
    }

    const deg = Math.round((delta * 180) / Math.PI);
    const cos = Math.cos(delta);
    const sin = Math.sin(delta);

    const rotPoint = (p: Point) => {
      const rx = p.x - centerX;
      const ry = p.y - centerY;
      return {
        x: Math.round(centerX + rx * cos - ry * sin),
        y: Math.round(centerY + rx * sin + ry * cos),
      };
    };

    const updatedMap = new Map<string, PathContour>();
    for (const ic of initialContours) {
      updatedMap.set(ic.id, {
        ...ic,
        nodes: ic.nodes.map((n) => ({
          ...n,
          ...rotPoint({ x: n.x, y: n.y }),
          handleIn: n.handleIn ? rotPoint(n.handleIn) : null,
          handleOut: n.handleOut ? rotPoint(n.handleOut) : null,
        })),
        ...(ic.spiroMeta?.enabled
          ? { spiroMeta: transformSpiroMeta(ic.spiroMeta, rotPoint) }
          : {}),
      });
    }

    return {
      nextContours: currentContours.map((c) => updatedMap.get(c.id) || c),
      guides: [],
      rotateAngle: deg,
    };
  }

  // Handle Resizing (8 Handles: nw, n, ne, e, se, s, sw, w)
  const { minX, minY, maxX, maxY, width, height } = initialBBox;
  const hasWidth = width >= 1e-3;
  const hasHeight = height >= 1e-3;
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const minW = Math.min(8, safeW);
  const minH = Math.min(8, safeH);

  // Compute the target edge relative to the initial bounding-box edge so
  // clicking anywhere inside a padded handle hitbox never introduces an
  // instant offset stretch on the first drag frame.
  const edgeTargetX =
    handle === 'e' || handle === 'ne' || handle === 'se'
      ? maxX + rawDx
      : handle === 'w' || handle === 'nw' || handle === 'sw'
      ? minX + rawDx
      : pos.x;
  const edgeTargetY =
    handle === 's' || handle === 'se' || handle === 'sw'
      ? maxY + rawDy
      : handle === 'n' || handle === 'ne' || handle === 'nw'
      ? minY + rawDy
      : pos.y;

  let snapX = edgeTargetX;
  let snapY = edgeTargetY;

  const isHorizontalOnly = handle === 'e' || handle === 'w';
  const isVerticalOnly = handle === 'n' || handle === 's';
  let activeResizeGuides: SnapGuideLine[] = [];

  if (
    !altKey &&
    (Boolean(gridSettings.snapToGuides) || Boolean(gridSettings.snapToGrid)) &&
    !(isHorizontalOnly && !hasWidth) &&
    !(isVerticalOnly && !hasHeight) &&
    (hasWidth || hasHeight)
  ) {
    const otherContours = currentContours.filter((c) => !activeTargetIdSet.has(c.id));
    const snapThreshold = getSnapThreshold(liveZoom, snapThresholdPx);
    const snapResult = snapSinglePoint(
      { x: edgeTargetX, y: edgeTargetY },
      otherContours,
      snapMetrics,
      customGuidelines,
      snapThreshold,
      gridSettings,
      undefined,
      undefined,
      snapTargetCache
    );
    if (isHorizontalOnly) {
      snapX = snapResult.point.x;
      activeResizeGuides = snapResult.activeGuides.filter((g) => g.type === 'v');
    } else if (isVerticalOnly) {
      snapY = snapResult.point.y;
      activeResizeGuides = snapResult.activeGuides.filter((g) => g.type === 'h');
    } else {
      snapX = snapResult.point.x;
      snapY = snapResult.point.y;
      activeResizeGuides = snapResult.activeGuides.filter((g) =>
        g.type === 'v' ? hasWidth : hasHeight
      );
    }
  }

  let scaleX = 1;
  let scaleY = 1;
  let anchorX = minX;
  let anchorY = minY;

  const isPreserveAspect = shiftKey;

  const computeAspectScale = (
    newW: number,
    newH: number
  ): { scale: number; axis: 'x' | 'y' } => {
    const minScale =
      !hasWidth
        ? minH / safeH
        : !hasHeight
        ? minW / safeW
        : Math.min(minW / safeW, minH / safeH);
    const clampedMin = Math.min(1, minScale);
    if (!hasWidth) {
      return { scale: Math.max(clampedMin, newH / safeH), axis: 'y' };
    }
    if (!hasHeight) {
      return { scale: Math.max(clampedMin, newW / safeW), axis: 'x' };
    }
    const sx = newW / safeW;
    const sy = newH / safeH;
    const useX = Math.abs(sx - 1) >= Math.abs(sy - 1);
    return { scale: Math.max(clampedMin, useX ? sx : sy), axis: useX ? 'x' : 'y' };
  };

  const applyCornerScale = (newW: number, newH: number) => {
    if (isPreserveAspect) {
      const { scale, axis } = computeAspectScale(newW, newH);
      scaleX = hasWidth ? scale : 1;
      scaleY = hasHeight ? scale : 1;
      activeResizeGuides = activeResizeGuides.filter((g) =>
        axis === 'x' ? g.type === 'v' : g.type === 'h'
      );
    } else {
      scaleX = hasWidth ? newW / safeW : 1;
      scaleY = hasHeight ? newH / safeH : 1;
    }
  };

  switch (handle) {
    case 'se': {
      anchorX = minX;
      anchorY = minY;
      const newW = Math.max(minW, snapX - minX);
      const newH = Math.max(minH, snapY - minY);
      applyCornerScale(newW, newH);
      break;
    }
    case 'nw': {
      anchorX = maxX;
      anchorY = maxY;
      const newW = Math.max(minW, maxX - snapX);
      const newH = Math.max(minH, maxY - snapY);
      applyCornerScale(newW, newH);
      break;
    }
    case 'ne': {
      anchorX = minX;
      anchorY = maxY;
      const newW = Math.max(minW, snapX - minX);
      const newH = Math.max(minH, maxY - snapY);
      applyCornerScale(newW, newH);
      break;
    }
    case 'sw': {
      anchorX = maxX;
      anchorY = minY;
      const newW = Math.max(minW, maxX - snapX);
      const newH = Math.max(minH, snapY - minY);
      applyCornerScale(newW, newH);
      break;
    }
    case 'e': {
      anchorX = minX;
      anchorY = minY;
      const newW = Math.max(minW, snapX - minX);
      scaleX = hasWidth ? newW / safeW : 1;
      scaleY = 1;
      break;
    }
    case 'w': {
      anchorX = maxX;
      anchorY = minY;
      const newW = Math.max(minW, maxX - snapX);
      scaleX = hasWidth ? newW / safeW : 1;
      scaleY = 1;
      break;
    }
    case 's': {
      anchorX = minX;
      anchorY = minY;
      const newH = Math.max(minH, snapY - minY);
      scaleX = 1;
      scaleY = hasHeight ? newH / safeH : 1;
      break;
    }
    case 'n': {
      anchorX = minX;
      anchorY = maxY;
      const newH = Math.max(minH, maxY - snapY);
      scaleX = 1;
      scaleY = hasHeight ? newH / safeH : 1;
      break;
    }
  }

  const transformPoint = (p: Point): Point => {
    let nx: number;
    let ny: number;
    if (handle === 'nw' || handle === 'w' || handle === 'sw') {
      nx = anchorX - (anchorX - p.x) * scaleX;
    } else {
      nx = anchorX + (p.x - anchorX) * scaleX;
    }

    if (handle === 'nw' || handle === 'n' || handle === 'ne') {
      ny = anchorY - (anchorY - p.y) * scaleY;
    } else {
      ny = anchorY + (p.y - anchorY) * scaleY;
    }

    return { x: Math.round(nx), y: Math.round(ny) };
  };

  const updatedMap = new Map<string, PathContour>();
  for (const ic of initialContours) {
    updatedMap.set(ic.id, {
      ...ic,
      nodes: ic.nodes.map((n) => ({
        ...n,
        ...transformPoint({ x: n.x, y: n.y }),
        handleIn: n.handleIn ? transformPoint(n.handleIn) : null,
        handleOut: n.handleOut ? transformPoint(n.handleOut) : null,
      })),
      ...(ic.spiroMeta?.enabled
        ? { spiroMeta: transformSpiroMeta(ic.spiroMeta, transformPoint) }
        : {}),
    });
  }

  return {
    nextContours: currentContours.map((c) => updatedMap.get(c.id) || c),
    guides: activeResizeGuides,
  };
}
