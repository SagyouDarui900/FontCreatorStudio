import {
  PathContour,
  Point,
  RadicalPlacement,
} from "../../types";
import { generateId } from "./id";
import {
  getContoursBoundingBox,
  reverseContour,
} from "./bounds";
import { transformSpiroMeta, duplicateSpiroMeta } from "./stroke_modules/spiro";
import { SCREEN_BASELINE_Y } from "../font/constants";
import {
  compensateAnisotropicStrokeWidth,
  type AnisotropicStrokeCompensationOptions,
} from "./transformStrokeComp";
import {
  smoothAndFixTransformedContours,
  transformContours,
  flipContoursHorizontal,
  flipContoursVertical,
  slantContours,
  scaleContours,
  centerContoursInBox,
  fitContoursToEmBox,
  rotateContours,
} from "./transformCore";
import { adjustContoursWeight } from "./transformWeight";
import {
  type SmallKanaOptions,
  createSmallKanaContours,
  isSmallKanaOrNarrowProtectedUnicode,
  type GlyphNormalizeConfig,
  normalizeGlyph,
} from "./transformNormalize";

export {
  compensateAnisotropicStrokeWidth,
  type AnisotropicStrokeCompensationOptions,
  smoothAndFixTransformedContours,
  transformContours,
  flipContoursHorizontal,
  flipContoursVertical,
  slantContours,
  scaleContours,
  centerContoursInBox,
  fitContoursToEmBox,
  rotateContours,
  adjustContoursWeight,
  type SmallKanaOptions,
  createSmallKanaContours,
  isSmallKanaOrNarrowProtectedUnicode,
  type GlyphNormalizeConfig,
  normalizeGlyph,
};
export {
  duplicateMultipleContours,
  flipMultipleContoursH,
  flipMultipleContoursV,
  resolveValidUpm,
  rotateMultipleContours,
  scaleContoursBetweenUpm,
  scaleMultipleContours,
} from "./transformMulti";

export interface PlacementTransformOptions {
  /** Baseline Y in screen coordinates. Placed contours never extend below it. Defaults to 800. */
  baselineY?: number;
  /**
   * Units per em of the project. The target boxes are defined for a 1000 UPM
   * em and are scaled by unitsPerEm / 1000. Defaults to 1000.
   */
  unitsPerEm?: number;
  /**
   * Fit target placement box non-uniformly and compensate anisotropic stroke thickness
   * so horizontal/vertical stems maintain consistent weight.
   */
  preserveStrokeWidth?: boolean;
  /**
   * Internal flag: fit target placement box non-uniformly without applying stroke compensation yet.
   */
  fitPlacementBox?: boolean;
}

/** Placement categories that map directly to a placement position. */
const PLACEMENT_CATEGORIES = new Set([
  'hen',
  'tsukuri',
  'kanmuri',
  'ashi',
  'tare',
  'nyo',
  'kamae',
]);

/**
 * Slant / Italicize a single contour / part around its own center
 */
export function slantSingleContour(contour: PathContour, angleDeg: number = 12, customOriginY?: number): PathContour {
  const rad = (angleDeg * Math.PI) / 180;
  const tan = Math.tan(rad);
  const bbox = getContoursBoundingBox([contour]);
  const cy = customOriginY !== undefined ? customOriginY : bbox.centerY;

  const round2 = (v: number) => Math.round(v * 100) / 100;

  return {
    ...contour,
    nodes: contour.nodes.map((node) => {
      const x = round2(node.x + (node.y - cy) * tan);
      const y = node.y;
      const handleIn = node.handleIn
        ? { x: round2(node.handleIn.x + (node.handleIn.y - cy) * tan), y: node.handleIn.y }
        : null;
      const handleOut = node.handleOut
        ? { x: round2(node.handleOut.x + (node.handleOut.y - cy) * tan), y: node.handleOut.y }
        : null;

      return {
        ...node,
        x,
        y,
        handleIn,
        handleOut,
      };
    }),
    ...(contour.spiroMeta?.enabled
      ? {
          spiroMeta: transformSpiroMeta(
            contour.spiroMeta,
            (p) => ({ x: p.x + (p.y - cy) * tan, y: p.y }),
            round2
          ),
        }
      : {}),
  };
}

/**
 * Rotate a single contour / part around its center
 */
export function rotateSingleContour(
  contour: PathContour,
  angleDeg: number = 90,
  customCx?: number,
  customCy?: number
): PathContour {
  const bbox = getContoursBoundingBox([contour]);
  const cx = customCx !== undefined ? customCx : bbox.centerX;
  const cy = customCy !== undefined ? customCy : bbox.centerY;

  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const rotatePoint = (p: Point) => {
    const rx = p.x - cx;
    const ry = p.y - cy;
    return {
      x: Math.round((cx + rx * cos - ry * sin) * 100) / 100,
      y: Math.round((cy + rx * sin + ry * cos) * 100) / 100,
    };
  };

  return {
    ...contour,
    nodes: contour.nodes.map((node) => ({
      ...node,
      ...rotatePoint({ x: node.x, y: node.y }),
      handleIn: node.handleIn ? rotatePoint(node.handleIn) : null,
      handleOut: node.handleOut ? rotatePoint(node.handleOut) : null,
    })),
    ...(contour.spiroMeta?.enabled
      ? { spiroMeta: transformSpiroMeta(contour.spiroMeta, rotatePoint) }
      : {}),
  };
}

/**
 * Scale a single contour / part around its center
 */
export function scaleSingleContour(
  contour: PathContour,
  scaleX: number,
  scaleY: number
): PathContour {
  const bbox = getContoursBoundingBox([contour]);
  const cx = bbox.centerX;
  const cy = bbox.centerY;

  const scalePoint = (p: Point) => ({
    x: Math.round(cx + (p.x - cx) * scaleX),
    y: Math.round(cy + (p.y - cy) * scaleY),
  });

  return {
    ...contour,
    nodes: contour.nodes.map((node) => ({
      ...node,
      ...scalePoint({ x: node.x, y: node.y }),
      handleIn: node.handleIn ? scalePoint(node.handleIn) : null,
      handleOut: node.handleOut ? scalePoint(node.handleOut) : null,
    })),
    ...(contour.spiroMeta?.enabled
      ? { spiroMeta: transformSpiroMeta(contour.spiroMeta, scalePoint) }
      : {}),
  };
}

/**
 * Flip a single contour horizontally
 */
export function flipSingleContourH(contour: PathContour): PathContour {
  const bbox = getContoursBoundingBox([contour]);
  const cx = bbox.centerX;

  const flipPoint = (p: Point) => ({
    x: Math.round(2 * cx - p.x),
    y: p.y,
  });

  return reverseContour({
    ...contour,
    nodes: contour.nodes.map((node) => ({
      ...node,
      ...flipPoint({ x: node.x, y: node.y }),
      handleIn: node.handleIn ? flipPoint(node.handleIn) : null,
      handleOut: node.handleOut ? flipPoint(node.handleOut) : null,
    })),
    ...(contour.spiroMeta?.enabled
      ? { spiroMeta: transformSpiroMeta(contour.spiroMeta, flipPoint) }
      : {}),
  });
}

/**
 * Flip a single contour vertically
 */
export function flipSingleContourV(contour: PathContour): PathContour {
  const bbox = getContoursBoundingBox([contour]);
  const cy = bbox.centerY;

  const flipPoint = (p: Point) => ({
    x: p.x,
    y: Math.round(2 * cy - p.y),
  });

  return reverseContour({
    ...contour,
    nodes: contour.nodes.map((node) => ({
      ...node,
      ...flipPoint({ x: node.x, y: node.y }),
      handleIn: node.handleIn ? flipPoint(node.handleIn) : null,
      handleOut: node.handleOut ? flipPoint(node.handleOut) : null,
    })),
    ...(contour.spiroMeta?.enabled
      ? { spiroMeta: transformSpiroMeta(contour.spiroMeta, flipPoint) }
      : {}),
  });
}

/**
 * Duplicate a contour with slight offset
 */
export function duplicateContour(contour: PathContour, offsetX: number = 30, offsetY: number = 30): PathContour {
  const newNodes = contour.nodes.map((node) => ({
    ...node,
    id: generateId(),
    x: node.x + offsetX,
    y: node.y + offsetY,
    handleIn: node.handleIn ? { x: node.handleIn.x + offsetX, y: node.handleIn.y + offsetY } : null,
    handleOut: node.handleOut ? { x: node.handleOut.x + offsetX, y: node.handleOut.y + offsetY } : null,
  }));
  return {
    ...contour,
    id: generateId(),
    nodes: newNodes,
    ...(contour.spiroMeta?.enabled
      ? { spiroMeta: duplicateSpiroMeta(contour.spiroMeta, newNodes, offsetX, offsetY) }
      : {}),
  };
}




export interface RadicalPlacementTargetBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Target box for a radical placement, defined for a 1000 UPM em (M20).
 * This is the pre-clamp box: transformContoursForPlacement additionally
 * clamps the box height so the placed contours never extend below the
 * baseline. The radical studio shows these boxes as its placement
 * guides, so the two must stay in sync (see RADICAL_PLACEMENT_GUIDE_BOXES).
 */
export function getRadicalPlacementTargetBox(
  placement: RadicalPlacement,
  defaultCategory?: string
): RadicalPlacementTargetBox {
  // Resolve 'auto' placement using defaultCategory if provided
  let effectivePlacement: string = placement;
  if (placement === 'auto') {
    effectivePlacement =
      defaultCategory && PLACEMENT_CATEGORIES.has(defaultCategory)
        ? defaultCategory
        : 'hen';
  }

  let targetX: number;
  let targetY: number;
  let targetW: number;
  let targetH: number;

  switch (effectivePlacement) {
    case 'hen':
      // Left side: width ~380, height ~660, X ~80
      targetX = 80;
      targetY = 160;
      targetW = 380;
      targetH = 660;
      break;
    case 'tsukuri':
      // Right side: width ~490, height ~660, X ~450 (55% proportion)
      targetX = 450;
      targetY = 160;
      targetW = 490;
      targetH = 660;
      break;
    case 'kanmuri':
      // Top side: width ~800, height ~300, Y ~140
      targetX = 100;
      targetY = 140;
      targetW = 800;
      targetH = 300;
      break;
    case 'ashi':
      // Bottom side: width ~800, height ~340, Y ~520
      targetX = 100;
      targetY = 520;
      targetW = 800;
      targetH = 340;
      break;
    case 'tare':
      // Top-left hanging (广, 疒, 尸, 户)
      targetX = 90;
      targetY = 140;
      targetW = 760;
      targetH = 700;
      break;
    case 'nyo':
      // Left-bottom enclosing (⻌, 廴, 走)
      targetX = 90;
      targetY = 220;
      targetW = 820;
      targetH = 640;
      break;
    case 'kamae':
      // Enclosure frame (門, 囗, 冂, 匚)
      targetX = 100;
      targetY = 150;
      targetW = 800;
      targetH = 700;
      break;
    case 'center_small':
      // Centered 60% scale
      targetX = 200;
      targetY = 240;
      targetW = 600;
      targetH = 520;
      break;
    default:
      // Unknown placement: fall back to the hen (left side) target box.
      targetX = 80;
      targetY = 160;
      targetW = 380;
      targetH = 660;
      break;
  }

  return { x: targetX, y: targetY, w: targetW, h: targetH };
}

/**
 * Transform contours according to placement position (Hen, Tsukuri, Kanmuri, Ashi, etc.)
 *
 * `placement === 'auto'` resolves through `defaultCategory`. When the category
 * does not identify one of hen / tsukuri / kanmuri / ashi / tare / nyo / kamae
 * (for example 'other', 'stroke', 'geometric', 'kana', 'basic', 'all', or an
 * absent value), the placement defaults to 'hen' (left side) instead of
 * returning the contours unchanged at full size.
 *
 * The placed contours never extend below `options.baselineY` (default 800):
 * each placement target box is clamped so its bottom edge is at most the
 * baseline, and the contours are scaled to fit the clamped box.
 *
 * The target boxes are defined for a 1000 UPM em and are scaled by
 * `options.unitsPerEm / 1000` (default 1000), so the same relative position
 * and size hold for other units-per-em values.
 */
export function transformContoursForPlacement(
  contours: PathContour[],
  placement: RadicalPlacement,
  defaultCategory?: string,
  options?: PlacementTransformOptions
): PathContour[] {
  if (!contours || contours.length === 0 || placement === 'original') {
    return contours;
  }
  // 'full' is not a RadicalPlacement value; treat it as 'original' so a
  // stale caller can never scale full-size contours by accident.
  if ((placement as string) === 'full') {
    return contours;
  }

  const bbox = getContoursBoundingBox(contours);
  if (bbox.width <= 0 || bbox.height <= 0) return contours;

  const baselineY =
    options?.baselineY !== undefined && Number.isFinite(options.baselineY)
      ? options.baselineY
      : SCREEN_BASELINE_Y;

  const targetBox = getRadicalPlacementTargetBox(placement, defaultCategory);
  let targetX = targetBox.x;
  let targetY = targetBox.y;
  let targetW = targetBox.w;
  let targetH = targetBox.h;

  // Target boxes are defined for a 1000 UPM em. Scale them to the
  // project's units per em so placement lands at the same relative
  // position and size for other UPM values (e.g. 2048).
  const upmScale =
    options?.unitsPerEm !== undefined &&
    Number.isFinite(options.unitsPerEm) &&
    options.unitsPerEm > 0
      ? options.unitsPerEm / 1000
      : 1;
  targetX *= upmScale;
  targetY *= upmScale;
  targetW *= upmScale;
  targetH *= upmScale;

  // Clamp the target box so the placed contours never extend below the
  // baseline (for example ashi ends at 860 and nyo at 860 with the
  // unclamped boxes, while the default baseline is 800).
  const clampedTargetH = Math.min(targetH, baselineY - targetY);
  if (clampedTargetH <= 0) return contours;
  targetH = clampedTargetH;

  const scaleX = targetW / bbox.width;
  const scaleY = targetH / bbox.height;

  if (options?.preserveStrokeWidth || options?.fitPlacementBox) {
    // Non-uniformly fit target radical box (e.g. narrow 偏 or flat 冠/脚), then restore vertical/horizontal stroke weight parity.
    const upmScaleRef =
      options?.unitsPerEm !== undefined &&
      Number.isFinite(options.unitsPerEm) &&
      options.unitsPerEm > 0
        ? options.unitsPerEm / 1000
        : 1;
    const fitted = transformContours(contours, (p) => ({
      x: Math.round((targetX + (p.x - bbox.minX) * scaleX) * 100) / 100,
      y: Math.round((targetY + (p.y - bbox.minY) * scaleY) * 100) / 100,
    }));
    if (options?.fitPlacementBox && !options?.preserveStrokeWidth) {
      return fitted;
    }
    return compensateAnisotropicStrokeWidth(fitted, scaleX, scaleY, {
      referenceHalfStroke: 32 * upmScaleRef,
    });
  }

  // Use proportional scale to prevent aspect ratio distortion
  const scale = Math.min(scaleX, scaleY);
  const finalW = bbox.width * scale;
  const finalH = bbox.height * scale;

  const actualX = targetX + (targetW - finalW) / 2;
  const actualY = targetY + (targetH - finalH) / 2;

  return transformContours(contours, (p) => ({
    x: Math.round((actualX + (p.x - bbox.minX) * scale) * 100) / 100,
    y: Math.round((actualY + (p.y - bbox.minY) * scale) * 100) / 100,
  }));
}


