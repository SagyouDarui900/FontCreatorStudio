import { PathContour, Point, ShapeType, ToolMode } from "../../../types";
import { snapToStraightAngle } from "../stroke_modules/straightAndExpand";
import {
  DEFAULT_SHAPE_PARAMETERS,
  ShapeDragBuildOptions,
  ShapeParameters,
} from "./shapeTypes";
import {
  createCircleContour,
  createEllipseContour,
  createLineContour,
  createRectContour,
  createRightTriangleContour,
  createRoundedRectContour,
  createSquareContour,
  createTriangleContour,
} from "./basicShapes";
import {
  createDiamondContour,
  createHeartContour,
  createHexagonContour,
  createRegularPolygonContour,
  createSparkleContour,
  createStarContour,
  createStarburstContour,
} from "./polygonAndSymbolShapes";
import {
  createCrescentContour,
  createParallelogramContour,
  createPillContour,
  createRingContours,
  createSemicircleContour,
} from "./decorativeShapes";
import {
  createArchContour,
  createArrowContour,
  createChamferRectContour,
  createChevronContour,
  createCrossContour,
  createFlowerContour,
  createFrameContours,
  createLBracketContour,
  createQuarterArcContour,
  createTeardropContour,
  createTrapezoidContour,
} from "./typographyShapes";

/**
 * Generate standard preset contours from ShapeType
 */
export function generateShapeByType(
  type: ShapeType,
  cx: number = 500,
  cy: number = 500,
  size: number = 600
): PathContour[] {
  const half = size / 2;
  switch (type) {
    case 'circle':
      return [createCircleContour(cx, cy, half)];
    case 'ellipse':
      return [createEllipseContour(cx, cy, half, half * 0.65)];
    case 'square':
      return [createSquareContour(cx, cy, size)];
    case 'rect':
      return [createRectContour(cx - half, cy - half * 0.65, cx + half, cy + half * 0.65)];
    case 'rounded_rect':
      return [createRoundedRectContour(cx, cy, size, size * 0.8, 80)];
    case 'triangle':
      return [createTriangleContour(cx, cy, size, size, 'up')];
    case 'triangle_down':
      return [createTriangleContour(cx, cy, size, size, 'down')];
    case 'right_triangle':
      return [createRightTriangleContour(cx, cy, size, size)];
    case 'star':
      return [createStarContour(cx, cy, half, half * 0.42, 5)];
    case 'heart':
      return [createHeartContour(cx, cy, size, size)];
    case 'sparkle':
      return [createSparkleContour(cx, cy, half, 0.22)];
    case 'starburst':
      return [createStarburstContour(cx, cy, half, 0.45, 8)];
    case 'diamond':
      return [createDiamondContour(cx, cy, size * 0.8, size)];
    case 'hexagon':
    case 'polygon':
      return [createHexagonContour(cx, cy, half)];
    case 'semicircle':
      return [createSemicircleContour(cx, cy, half, half, 'top')];
    case 'ring':
      return createRingContours(cx, cy, half, half * 0.55);
    case 'pill':
      return [createPillContour(cx, cy, size, size * 0.5)];
    case 'parallelogram':
      return [createParallelogramContour(cx, cy, size, size * 0.65, 18)];
    case 'crescent':
      return [createCrescentContour(cx, cy, half)];
    case 'line':
      return [createLineContour(cx - half, cy, cx + half, cy, Math.max(24, Math.round(size * 0.08)))];
    case 'frame':
      return createFrameContours(cx, cy, size, size, Math.max(12, Math.round(size * 0.175)));
    case 'chamfer_rect':
      return [createChamferRectContour(cx, cy, size, size * 0.85, 0.22)];
    case 'trapezoid':
      return [createTrapezoidContour(cx, cy, size, size * 0.78, 0.58, 'up')];
    case 'cross':
      return [createCrossContour(cx, cy, size, size, 0.34)];
    case 'l_bracket':
      return [createLBracketContour(cx, cy, size, size, 0.3, 'bl')];
    case 'quarter_arc':
      return [createQuarterArcContour(cx, cy, size, size, 'bl', false, 0.35)];
    case 'arch':
      return [createArchContour(cx, cy, size, size, 'up', false, 0.32)];
    case 'teardrop':
      return [createTeardropContour(cx, cy, size * 0.78, size, 'up')];
    case 'arrow':
      return [createArrowContour(cx, cy, size, size * 0.76, 'right', 0.38, 0.42)];
    case 'chevron':
      return [createChevronContour(cx, cy, size * 0.75, size, 'right', 0.34)];
    case 'flower':
      return [createFlowerContour(cx, cy, half, 0.56, 6)];
    default:
      return [createSquareContour(cx, cy, size)];
  }
}

function fitContourToRadii(
  contour: PathContour,
  cx: number,
  cy: number,
  baseR: number,
  rx: number,
  ry: number
): PathContour {
  if (baseR <= 0 || (Math.abs(rx - baseR) < 0.01 && Math.abs(ry - baseR) < 0.01)) {
    return contour;
  }
  const sx = rx / baseR;
  const sy = ry / baseR;
  const scalePoint = (pt: Point): Point => ({
    x: Math.round(cx + (pt.x - cx) * sx),
    y: Math.round(cy + (pt.y - cy) * sy),
  });
  return {
    ...contour,
    nodes: contour.nodes.map((node) => {
      const pos = scalePoint(node);
      return {
        ...node,
        x: pos.x,
        y: pos.y,
        handleIn: node.handleIn ? scalePoint(node.handleIn) : null,
        handleOut: node.handleOut ? scalePoint(node.handleOut) : null,
      };
    }),
  };
}

export function createShapeContoursFromPoints(
  mode: ToolMode,
  p1: Point,
  p2: Point,
  options?: ShapeDragBuildOptions
): PathContour[] {
  const params: ShapeParameters = {
    ...DEFAULT_SHAPE_PARAMETERS,
    ...(options?.params || {}),
  };
  let startX = p1.x;
  let startY = p1.y;
  let endX = p2.x;
  let endY = p2.y;

  const lockRatio =
    Boolean(options?.shiftKey) ||
    Boolean(options?.forceSquare) ||
    mode === 'square' ||
    mode === 'circle';

  const useCenterMode =
    !options?.ignoreCenterMode && (Boolean(options?.altKey) || Boolean(options?.fromCenter));

  if (mode === 'line') {
    let lStartX = p1.x;
    let lStartY = p1.y;
    let lEndX = p2.x;
    let lEndY = p2.y;
    if (lockRatio) {
      const snapped = snapToStraightAngle(p1.x, p1.y, p2.x, p2.y);
      lEndX = snapped.x;
      lEndY = snapped.y;
    }
    if (useCenterMode) {
      const dx = lEndX - p1.x;
      const dy = lEndY - p1.y;
      lStartX = p1.x - dx;
      lStartY = p1.y - dy;
      lEndX = p1.x + dx;
      lEndY = p1.y + dy;
    }
    const lineW = options?.params?.lineWidth ?? options?.lineWidth ?? DEFAULT_SHAPE_PARAMETERS.lineWidth;
    return [createLineContour(lStartX, lStartY, lEndX, lEndY, lineW, params.lineCap)];
  }

  if (useCenterMode) {
    const dx = Math.abs(endX - startX);
    const dy = Math.abs(endY - startY);
    const maxD = lockRatio ? Math.max(dx, dy) : 0;
    const rx = lockRatio ? maxD : dx;
    const ry = lockRatio ? maxD : dy;
    startX = p1.x - rx;
    startY = p1.y - ry;
    endX = p1.x + rx;
    endY = p1.y + ry;
  } else if (lockRatio) {
    const dx = endX - startX;
    const dy = endY - startY;
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    endX = startX + (dx >= 0 ? side : -side);
    endY = startY + (dy >= 0 ? side : -side);
  }

  const rawMinX = Math.min(startX, endX);
  const rawMaxX = Math.max(startX, endX);
  const rawMinY = Math.min(startY, endY);
  const rawMaxY = Math.max(startY, endY);
  const width = Math.max(16, rawMaxX - rawMinX);
  const height = Math.max(16, rawMaxY - rawMinY);
  const cx = (rawMinX + rawMaxX) / 2;
  const cy = (rawMinY + rawMaxY) / 2;
  const rx = width / 2;
  const ry = height / 2;
  const baseR = Math.max(rx, ry);

  switch (mode) {
    case 'rect':
    case 'square':
      return [createRectContour(cx - rx, cy - ry, cx + rx, cy + ry)];
    case 'rounded_rect': {
      const radius =
        params.cornerRadiusMode === 'px'
          ? params.cornerRadiusPx
          : Math.min(width, height) * Math.max(0, Math.min(0.5, params.cornerRadiusRatio));
      return [createRoundedRectContour(cx, cy, width, height, radius)];
    }
    case 'pill':
      return [createPillContour(cx, cy, width, height)];
    case 'ellipse':
    case 'circle':
      return [createEllipseContour(cx, cy, rx, ry)];
    case 'triangle':
      return [createTriangleContour(cx, cy, width, height, params.triangleDirection)];
    case 'triangle_down':
      return [createTriangleContour(cx, cy, width, height, 'down')];
    case 'right_triangle':
      return [createRightTriangleContour(cx, cy, width, height, params.rightTriangleCorner)];
    case 'semicircle':
      return [createSemicircleContour(cx, cy, rx, ry, params.semicircleDirection)];
    case 'ring': {
      if (params.ringThicknessMode === 'px') {
        const t = Math.max(2, params.ringThicknessPx);
        return createRingContours(cx, cy, rx, rx - t, ry, ry - t);
      }
      const ratio = Math.max(0.1, Math.min(0.95, params.ringInnerRatio));
      return createRingContours(cx, cy, rx, rx * ratio, ry, ry * ratio);
    }
    case 'parallelogram':
      return [createParallelogramContour(cx, cy, width, height, params.parallelogramSlantDeg, true)];
    case 'star': {
      const pts = Math.max(3, Math.min(24, Math.round(params.starPoints)));
      const inner = Math.max(0.1, Math.min(0.9, params.starInnerRatio));
      return [fitContourToRadii(createStarContour(cx, cy, baseR, baseR * inner, pts), cx, cy, baseR, rx, ry)];
    }
    case 'heart':
      return [createHeartContour(cx, cy, width, height)];
    case 'sparkle': {
      const inner = Math.max(0.08, Math.min(0.6, params.sparkleInnerRatio));
      return [fitContourToRadii(createSparkleContour(cx, cy, baseR, inner), cx, cy, baseR, rx, ry)];
    }
    case 'starburst': {
      const pts = Math.max(4, Math.min(24, Math.round(params.starburstPoints)));
      const inner = Math.max(0.1, Math.min(0.9, params.starburstInnerRatio));
      return [fitContourToRadii(createStarburstContour(cx, cy, baseR, inner, pts), cx, cy, baseR, rx, ry)];
    }
    case 'diamond':
      return [createDiamondContour(cx, cy, width, height)];
    case 'hexagon':
      return [fitContourToRadii(createHexagonContour(cx, cy, baseR), cx, cy, baseR, rx, ry)];
    case 'polygon':
      return [fitContourToRadii(createRegularPolygonContour(cx, cy, baseR, params.polygonSides), cx, cy, baseR, rx, ry)];
    case 'crescent':
      return [fitContourToRadii(createCrescentContour(cx, cy, baseR), cx, cy, baseR, rx, ry)];
    case 'frame': {
      if (params.frameThicknessMode === 'px') {
        const t = Math.max(2, params.frameThicknessPx);
        return createFrameContours(cx, cy, width, height, t, t);
      }
      const ratio = Math.max(0.1, Math.min(0.9, params.frameInnerRatio));
      return createFrameContours(cx, cy, width, height, rx * (1 - ratio), ry * (1 - ratio));
    }
    case 'chamfer_rect':
      return [createChamferRectContour(cx, cy, width, height, params.chamferRatio)];
    case 'trapezoid':
      return [createTrapezoidContour(cx, cy, width, height, params.trapezoidTopRatio, params.trapezoidDirection)];
    case 'cross':
      return [createCrossContour(cx, cy, width, height, params.crossThicknessRatio)];
    case 'l_bracket':
      return [createLBracketContour(cx, cy, width, height, params.lBracketThicknessRatio, params.lBracketCorner)];
    case 'quarter_arc':
      return [createQuarterArcContour(
        cx,
        cy,
        width,
        height,
        params.quarterArcCorner,
        params.quarterArcHollow,
        params.quarterArcThicknessRatio
      )];
    case 'arch':
      return [createArchContour(
        cx,
        cy,
        width,
        height,
        params.archDirection,
        params.archHollow,
        params.archThicknessRatio
      )];
    case 'teardrop':
      return [createTeardropContour(cx, cy, width, height, params.teardropDirection)];
    case 'arrow':
      return [createArrowContour(
        cx,
        cy,
        width,
        height,
        params.arrowDirection,
        params.arrowShaftRatio,
        params.arrowHeadRatio
      )];
    case 'chevron':
      return [createChevronContour(cx, cy, width, height, params.chevronDirection, params.chevronThicknessRatio)];
    case 'flower':
      return [fitContourToRadii(
        createFlowerContour(cx, cy, baseR, params.flowerInnerRatio, params.flowerPetals),
        cx,
        cy,
        baseR,
        rx,
        ry
      )];
    default:
      return [createRectContour(cx - rx, cy - ry, cx + rx, cy + ry)];
  }
}
