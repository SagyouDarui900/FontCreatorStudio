import {
  BezierNode,
  PathContour,
  Point,
  RadicalPlacement,
} from "../../types";
import { generateId } from "./id";
import {
  getContoursBoundingBox,
  reverseContour,
  normalizeGlyphContoursWinding,
  getContourSignedArea,
  sampleContourPoints,
  getContourPolygon,
  isPrecomputedContourContained,
} from "./bounds";
import { optimizeContourNodes } from "./stroke";
import { transformSpiroMeta, duplicateSpiroMeta } from "./stroke_modules/spiro";
import { SCREEN_BASELINE_Y, resolveBaselineY } from "../font/constants";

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

export function smoothAndFixTransformedContours(contours: PathContour[]): PathContour[] {
  return contours.map((contour) => {
    if (!contour.nodes || contour.nodes.length === 0) return contour;

    const nodes = contour.nodes.map((node) => {
      // Preserve subpixel precision
      const x = Math.round(node.x * 100) / 100;
      const y = Math.round(node.y * 100) / 100;
      let handleIn = node.handleIn
        ? { x: Math.round(node.handleIn.x * 100) / 100, y: Math.round(node.handleIn.y * 100) / 100 }
        : null;
      let handleOut = node.handleOut
        ? { x: Math.round(node.handleOut.x * 100) / 100, y: Math.round(node.handleOut.y * 100) / 100 }
        : null;

      // Re-align collinearity for smooth or symmetric Bezier nodes
      if ((node.type === 'smooth' || node.type === 'symmetric') && handleIn && handleOut) {
        const dxIn = handleIn.x - x;
        const dyIn = handleIn.y - y;
        const lenIn = Math.hypot(dxIn, dyIn);

        const dxOut = handleOut.x - x;
        const dyOut = handleOut.y - y;
        const lenOut = Math.hypot(dxOut, dyOut);

        if (lenIn > 0.05 && lenOut > 0.05) {
          const angle = Math.atan2(dyOut, dxOut);
          if (node.type === 'symmetric') {
            const avgLen = (lenIn + lenOut) / 2;
            handleOut = {
              x: Math.round((x + Math.cos(angle) * avgLen) * 100) / 100,
              y: Math.round((y + Math.sin(angle) * avgLen) * 100) / 100,
            };
            handleIn = {
              x: Math.round((x - Math.cos(angle) * avgLen) * 100) / 100,
              y: Math.round((y - Math.sin(angle) * avgLen) * 100) / 100,
            };
          } else {
            handleIn = {
              x: Math.round((x - Math.cos(angle) * lenIn) * 100) / 100,
              y: Math.round((y - Math.sin(angle) * lenIn) * 100) / 100,
            };
          }
        }
      }

      return {
        ...node,
        x,
        y,
        handleIn,
        handleOut,
      };
    });

    return {
      ...contour,
      spiroMeta: undefined,
      nodes,
    };
  });
}

/**
 * Transform contours by matrix/function with subpixel precision and smooth handle protection
 */
export function transformContours(
  contours: PathContour[],
  transformFn: (p: Point) => Point
): PathContour[] {
  const round2 = (v: number) => Math.round(v * 100) / 100;
  const transformed = contours.map((contour) => ({
    ...contour,
    nodes: contour.nodes.map((node) => {
      const newPt = transformFn({ x: node.x, y: node.y });
      let handleIn: Point | null = null;
      if (node.handleIn) {
        if (Math.abs(node.handleIn.x - node.x) < 0.01 && Math.abs(node.handleIn.y - node.y) < 0.01) {
          handleIn = { x: newPt.x, y: newPt.y };
        } else {
          handleIn = transformFn(node.handleIn);
        }
      }
      let handleOut: Point | null = null;
      if (node.handleOut) {
        if (Math.abs(node.handleOut.x - node.x) < 0.01 && Math.abs(node.handleOut.y - node.y) < 0.01) {
          handleOut = { x: newPt.x, y: newPt.y };
        } else {
          handleOut = transformFn(node.handleOut);
        }
      }
      return {
        ...node,
        x: round2(newPt.x),
        y: round2(newPt.y),
        handleIn: handleIn ? { x: round2(handleIn.x), y: round2(handleIn.y) } : null,
        handleOut: handleOut ? { x: round2(handleOut.x), y: round2(handleOut.y) } : null,
      };
    }),
    ...(contour.spiroMeta?.enabled
      ? { spiroMeta: transformSpiroMeta(contour.spiroMeta, transformFn, round2) }
      : {}),
  }));

  return transformed;
}

/**
 * Flip contours horizontally
 */
export function flipContoursHorizontal(contours: PathContour[]): PathContour[] {
  const bbox = getContoursBoundingBox(contours);
  const cx = bbox.centerX;
  return transformContours(contours, (p) => ({
    x: 2 * cx - p.x,
    y: p.y,
  }));
}

/**
 * Flip contours vertically
 */
export function flipContoursVertical(contours: PathContour[]): PathContour[] {
  const bbox = getContoursBoundingBox(contours);
  const cy = bbox.centerY;
  return transformContours(contours, (p) => ({
    x: p.x,
    y: 2 * cy - p.y,
  }));
}

/**
 * Slant / Italicize contours with high subpixel precision
 */
export function slantContours(contours: PathContour[], angleDeg: number = 12): PathContour[] {
  const rad = (angleDeg * Math.PI) / 180;
  const tan = Math.tan(rad);
  const bbox = getContoursBoundingBox(contours);
  const cy = bbox.centerY;

  return transformContours(contours, (p) => ({
    x: p.x + (p.y - cy) * tan,
    y: p.y,
  }));
}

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

/**
 * Scale contours around center
 */
export function scaleContours(contours: PathContour[], scaleX: number, scaleY: number = scaleX): PathContour[] {
  const bbox = getContoursBoundingBox(contours);
  const cx = bbox.centerX;
  const cy = bbox.centerY;

  return transformContours(contours, (p) => ({
    x: Math.round((cx + (p.x - cx) * scaleX) * 100) / 100,
    y: Math.round((cy + (p.y - cy) * scaleY) * 100) / 100,
  }));
}

/**
 * Center contours inside em-box (horizontally and vertically)
 */
export function centerContoursInBox(
  contours: PathContour[],
  boxWidth: number = 1000,
  _targetBaseline: number = 800,
  boxHeight: number = boxWidth
): PathContour[] {
  if (!contours || contours.length === 0) return [];
  const bbox = getContoursBoundingBox(contours);
  const dx = Math.round(boxWidth / 2 - bbox.centerX);
  const dy = Math.round(boxHeight / 2 - bbox.centerY);
  if (dx === 0 && dy === 0) return contours;
  return transformContours(contours, (p) => ({
    x: p.x + dx,
    y: p.y + dy,
  }));
}

/**
 * Auto-fit contours safely inside the standard Em-box (e.g. 85% for Kanji, or custom target ratio)
 * Pulls overflowing contours back inside the canvas boundaries with proportional scaling.
 */
export function fitContoursToEmBox(
  contours: PathContour[],
  boxWidth: number = 1000,
  boxHeight: number = 1000,
  targetRatio: number = 0.85
): PathContour[] {
  if (!contours || contours.length === 0) return [];
  const bbox = getContoursBoundingBox(contours);
  if (bbox.width <= 0 && bbox.height <= 0) return contours;

  const targetW = boxWidth * targetRatio;
  const targetH = boxHeight * targetRatio;

  // Scale down if contours exceed the target box
  const scaleX = bbox.width > targetW ? targetW / bbox.width : 1.0;
  const scaleY = bbox.height > targetH ? targetH / bbox.height : 1.0;
  const scale = Math.min(scaleX, scaleY);

  const targetCenterX = boxWidth / 2;
  const targetCenterY = boxHeight / 2;

  const currentCenterX = bbox.centerX;
  const currentCenterY = bbox.centerY;

  return transformContours(contours, (p) => ({
    x: Math.round((targetCenterX + (p.x - currentCenterX) * scale) * 10) / 10,
    y: Math.round((targetCenterY + (p.y - currentCenterY) * scale) * 10) / 10,
  }));
}

/**
 * Rotate contours around a center point (default center of em box: 500, 500)
 */
export function rotateContours(
  contours: PathContour[],
  angleDeg: number = 90,
  cx: number = 500,
  cy: number = 500
): PathContour[] {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  return transformContours(contours, (p) => {
    const rx = p.x - cx;
    const ry = p.y - cy;
    return {
      x: Math.round(cx + rx * cos - ry * sin),
      y: Math.round(cy + rx * sin + ry * cos),
    };
  });
}

/**
 * Ramer-Douglas-Peucker (RDP) algorithm to simplify a sequence of points
 * High-performance non-allocating stack-based iterative implementation with squared distance.
 */

export interface SmallKanaOptions {
  scale?: number; // 0.60 ~ 0.85, default 0.72
  placement?: 'bottom-left' | 'center' | 'bottom-center' | 'baseline';
  offsetX?: number;
  offsetY?: number;
  weightDelta?: number; // 光学補正（線の太さ加減算）
  unitsPerEm?: number;
  /** プロジェクトの ascender。渡された場合は小書き文字の下端を resolveBaselineY(ascender, upm) に合わせる。 */
  ascender?: number;
}

/**
 * Scale contours down for small kana (customizable scale, placement and optical weight boost)
 */
export function createSmallKanaContours(
  contours: PathContour[],
  options?: SmallKanaOptions
): PathContour[] {
  if (!contours || contours.length === 0) return [];

  const scale = options?.scale ?? 0.72;
  const placement = options?.placement ?? 'bottom-left';
  const offsetX = options?.offsetX ?? 0;
  const offsetY = options?.offsetY ?? 0;
  const weightDelta = options?.weightDelta ?? 0;
  const upm = options?.unitsPerEm && options.unitsPerEm > 0 ? options.unitsPerEm : 1000;
  const emScale = upm / 1000;

  // Normalize winding first so additive overlapping strokes and counter holes behave consistently
  let working = normalizeGlyphContoursWinding(contours);

  // Scale down
  working = scaleContours(working, scale, scale);

  // Optional optical weight boost to prevent small kana strokes from looking too thin
  // weightDelta は 1000 UPM 基準の値として扱い、emScale で換算する。
  if (weightDelta !== 0) {
    working = adjustContoursWeight(working, weightDelta * emScale);
  }

  const newBbox = getContoursBoundingBox(working);

  let dx = 0;
  let dy = 0;
  // ascender が渡された場合はプロジェクトのベースラインに合わせる。
  // 渡されない場合は従来の 780 * emScale を維持する。
  const targetBaselineY =
    options?.ascender !== undefined
      ? resolveBaselineY(options.ascender, upm)
      : 780 * emScale;

  switch (placement) {
    case 'bottom-left':
      // Traditional Japanese Kana typesetting: bottom-left offset (LSB ~110, baseline 780)
      dx = 110 * emScale - newBbox.minX;
      dy = targetBaselineY - newBbox.maxY;
      break;
    case 'center':
      // Centered inside em box
      dx = 500 * emScale - (newBbox.minX + newBbox.width / 2);
      dy = 500 * emScale - (newBbox.minY + newBbox.height / 2);
      break;
    case 'bottom-center':
      dx = 500 * emScale - (newBbox.minX + newBbox.width / 2);
      dy = targetBaselineY - newBbox.maxY;
      break;
    case 'baseline':
      // Aligned with normal baseline, LSB 140
      dx = 140 * emScale - newBbox.minX;
      dy = targetBaselineY - newBbox.maxY;
      break;
  }

  // offsetX / offsetY は 1000 UPM 基準の値として扱い、emScale で換算する。
  dx += offsetX * emScale;
  dy += offsetY * emScale;

  // 結果が em ボックス（minX >= 0、maxX <= upm）やベースライン
  // （maxY <= targetBaselineY）をはみ出さないよう dx / dy をクランプする。
  // 幅・高さが収まる範囲より大きい場合は左端・上端に合わせる。
  const clampShift = (
    shift: number,
    min: number,
    max: number,
    lo: number,
    hi: number
  ): number => {
    if (max - min > hi - lo) return lo - min;
    return Math.min(Math.max(shift, lo - min), hi - max);
  };
  dx = clampShift(dx, newBbox.minX, newBbox.maxX, 0, upm);
  dy = clampShift(dy, newBbox.minY, newBbox.maxY, 0, targetBaselineY);

  const shifted = transformContours(working, (p) => ({
    x: Math.round(p.x + dx),
    y: Math.round(p.y + dy),
  }));

  // Ensure fresh unique IDs even when weightDelta === 0
  return shifted.map((contour) => ({
    ...contour,
    id: generateId(),
    nodes: contour.nodes.map((node) => ({
      ...node,
      id: generateId(),
    })),
  }));
}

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

  let targetX = 80;
  let targetY = 160;
  let targetW = 840;
  let targetH = 680;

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

/**
 * Optimize and clean contour nodes to prevent font bloating:
 * - Rounds coordinates to clean integers (eliminates float jitter and shrinks table size)
 * - Merges overlapping/collocated nodes (distance < 1 unit)
 * - Strips zero-length handles
 * - Removes redundant colinear nodes on straight segments
 * - Removes degenerate contours (< 2 nodes)
 */

const SMALL_KANA_PROTECTED_UNICODES = new Set<number>([
  0x3041, 0x3043, 0x3045, 0x3047, 0x3049, 0x3063, 0x3083, 0x3085, 0x3087, 0x308e, 0x3095, 0x3096,
  0x30a1, 0x30a3, 0x30a5, 0x30a7, 0x30a9, 0x30c3, 0x30e3, 0x30e5, 0x30e7, 0x30ee, 0x30f5, 0x30f6,
]);

const PUNCTUATION_PROTECTED_UNICODES = new Set<number>([
  0x0021, 0x0022, 0x0027, 0x0028, 0x0029, 0x002c, 0x002d, 0x002e, 0x002f, 0x003a, 0x003b, 0x003f,
  0x005b, 0x005c, 0x005d, 0x005f, 0x0060, 0x007b, 0x007c, 0x007d,
  0x3001, 0x3002, 0x3008, 0x3009, 0x300a, 0x300b, 0x300c, 0x300d, 0x300e, 0x300f,
  0x3010, 0x3011, 0x3014, 0x3015, 0x301c, 0x30fb, 0x30fc,
  0xff01, 0xff08, 0xff09, 0xff0c, 0xff0e, 0xff1a, 0xff1b, 0xff1f, 0xff3b, 0xff3d, 0xff5b, 0xff5d,
  0x2025, 0x2026,
]);

const NARROW_PROPORTIONAL_PROTECTED_UNICODES = new Set<number>([
  0x0031, // 1
  0x0049, // I
  0x004a, // J
  0x0066, // f
  0x0069, // i
  0x006a, // j
  0x006c, // l
  0x0072, // r
  0x0074, // t
  0x3044, // い
  0x304f, // く
  0x3053, // こ
  0x3057, // し
  0x3078, // へ
  0x308a, // り
  0x30a4, // イ
  0x30af, // ク
  0x30b3, // コ
  0x30b7, // シ
  0x30d8, // ヘ
  0x30ea, // リ
  0x30ec, // レ
  0x30ce, // ノ
  0x30cf, // ハ
  0xff11, // １
  0xff29, // Ｉ
  0xff49, // ｉ
  0xff4c, // ｌ
]);

const PUNCTUATION_KEEP_Y_UNICODES = new Set<number>([
  0x002c, 0x002d, 0x002e, 0x003a, 0x003b, 0x005f,
  0x3001, 0x3002, 0x301c, 0x30fb, 0x30fc,
  0xff0c, 0xff0e, 0xff1a, 0xff1b, 0x2025, 0x2026,
]);

export function isSmallKanaOrNarrowProtectedUnicode(unicode?: number): boolean {
  if (unicode === undefined) return false;
  if (SMALL_KANA_PROTECTED_UNICODES.has(unicode)) return true;
  if (unicode >= 0x31f0 && unicode <= 0x31ff) return true;
  if (NARROW_PROPORTIONAL_PROTECTED_UNICODES.has(unicode)) return true;
  return PUNCTUATION_PROTECTED_UNICODES.has(unicode);
}

export interface GlyphNormalizeConfig {
  targetWidth?: number; // e.g. 800 for kana, 860 for kanji, 600 for latin
  targetHeight?: number; // e.g. 800 for kana, 860 for kanji, 700 for latin cap
  mode: 'fitBox' | 'scalePercentage' | 'centerOnly';
  scaleFactor?: number; // 0.5 to 2.0
  scaleFactorX?: number; // explicit X scale factor
  scaleFactorY?: number; // explicit Y scale factor
  offsetX?: number; // explicit horizontal offset (in project UPM coords)
  offsetY?: number; // explicit vertical offset (+ downward in canvas coords)
  rotateDeg?: number; // rotation around glyph center in degrees
  slantDeg?: number; // oblique slant angle in degrees
  /**
   * Amounts of rotation / slant / percentage scaling already applied to
   * the input contours (for example by an earlier normalizeGlyph call
   * with the same settings). When given, rotateDeg / slantDeg /
   * scaleFactor are treated as absolute targets and only the remaining
   * delta is applied, so applying the same settings twice does not
   * accumulate. Omitted values mean nothing was applied yet, which
   * keeps the previous relative behaviour. The caller records the
   * applied amounts; normalizeGlyph itself keeps no state.
   */
  appliedRotateDeg?: number;
  appliedSlantDeg?: number;
  appliedScaleFactorX?: number;
  appliedScaleFactorY?: number;
  alignHorizontal: 'center' | 'keep' | 'left';
  alignVertical: 'center' | 'baseline' | 'keep';
  targetCenterX?: number; // default 500
  targetCenterY?: number; // default 500
  targetBaselineY?: number; // default 800
  unifyAdvanceWidth?: boolean;
  targetAdvanceWidth?: number; // e.g. 1000 for fullwidth, 500 for halfwidth
  optimizePoints?: boolean; // reduce & clean nodes
  weightDelta?: number; // +/- delta for stroke weight normalization
  normalizeWinding?: boolean; // clockwise outer, counter-clockwise inner
  protectSmallKanaOrNarrow?: boolean;
  /** Maintain proportional natural width using height-based fitting while preventing over-expansion of small/narrow glyphs. */
  proportionalProtect?: boolean;
  unicode?: number;
}

/**
 * Apply normalization / sizing unification to a single glyph's contours and metrics
 */
export function normalizeGlyph(
  contours: PathContour[],
  config: GlyphNormalizeConfig
): { contours: PathContour[]; advanceWidth?: number; lsb?: number } {
  if (!contours || contours.length === 0) {
    return {
      contours: [],
      advanceWidth: config.unifyAdvanceWidth ? config.targetAdvanceWidth : undefined,
      lsb: 0,
    };
  }

  const bbox = getContoursBoundingBox(contours);
  if (bbox.width <= 0 || bbox.height <= 0) {
    return { contours, advanceWidth: config.targetAdvanceWidth, lsb: 0 };
  }

  let scaleX = 1;
  let scaleY = 1;

  const targetW = config.targetWidth || 800;
  const targetH = config.targetHeight || 800;
  const isNarrowAspect =
    bbox.width < targetW * 0.45 && bbox.width / Math.max(1, bbox.height) < 0.62;
  const isTinyUnlabeled =
    config.unicode === undefined &&
    config.mode === 'fitBox' &&
    bbox.width < targetW * 0.35 &&
    bbox.height < targetH * 0.35;
  const isTinyLabeled =
    config.proportionalProtect &&
    bbox.width < targetW * 0.32 &&
    bbox.height < targetH * 0.32;

  const isProtected = Boolean(
    config.protectSmallKanaOrNarrow &&
      (isSmallKanaOrNarrowProtectedUnicode(config.unicode) ||
        isNarrowAspect ||
        isTinyUnlabeled ||
        isTinyLabeled)
  );

  if (config.mode === 'fitBox') {
    const isExplicitlyProtected = isSmallKanaOrNarrowProtectedUnicode(config.unicode);
    const useProportionalTallNarrow = Boolean(
      config.proportionalProtect && isNarrowAspect && bbox.height >= targetH * 0.5
    );
    let scale = Math.min(targetW / bbox.width, targetH / bbox.height);
    if (useProportionalTallNarrow) {
      // Narrow tall glyphs keep height-aligned scale without horizontal bloat
      scale = Math.min(targetH / bbox.height, 1.05);
    }
    if (isProtected && (!useProportionalTallNarrow || isExplicitlyProtected)) {
      scale = Math.min(scale, 1.0);
    }
    scaleX = scale;
    scaleY = scale;
  } else if (config.mode === 'scalePercentage') {
    const rawX = config.scaleFactorX ?? config.scaleFactor ?? 1.0;
    const rawY = config.scaleFactorY ?? config.scaleFactor ?? 1.0;
    // Absolute target: divide out what was already applied so a second
    // call with the same settings is a no-op for scaling.
    const appliedX =
      Number.isFinite(config.appliedScaleFactorX) && (config.appliedScaleFactorX as number) > 0
        ? (config.appliedScaleFactorX as number)
        : 1.0;
    const appliedY =
      Number.isFinite(config.appliedScaleFactorY) && (config.appliedScaleFactorY as number) > 0
        ? (config.appliedScaleFactorY as number)
        : 1.0;
    const targetX = Number.isFinite(rawX) && rawX > 0 ? rawX : 1.0;
    const targetY = Number.isFinite(rawY) && rawY > 0 ? rawY : 1.0;
    scaleX = Math.max(0.05, Math.min(5.0, targetX / appliedX));
    scaleY = Math.max(0.05, Math.min(5.0, targetY / appliedY));
  }

  const targetRotateDeg = Number.isFinite(config.rotateDeg) ? config.rotateDeg! : 0;
  const targetSlantDeg = Number.isFinite(config.slantDeg) ? config.slantDeg! : 0;
  // Absolute targets: only the delta from what was already applied.
  const appliedRotateDeg = Number.isFinite(config.appliedRotateDeg) ? config.appliedRotateDeg! : 0;
  const appliedSlantDeg = Number.isFinite(config.appliedSlantDeg) ? config.appliedSlantDeg! : 0;
  const rotateDeg = targetRotateDeg - appliedRotateDeg;
  const slantDeg = targetSlantDeg - appliedSlantDeg;
  const offsetX = Number.isFinite(config.offsetX) ? config.offsetX! : 0;
  const offsetY = Number.isFinite(config.offsetY) ? config.offsetY! : 0;
  const hasLinearExtra = Math.abs(rotateDeg) > 1e-4 || Math.abs(slantDeg) > 1e-4;

  const targetCX = config.targetCenterX ?? 500;
  const targetCY = config.targetCenterY ?? 500;
  const baselineY = config.targetBaselineY ?? 800;
  const preservePunctY = Boolean(
    isProtected && config.unicode !== undefined && PUNCTUATION_KEEP_Y_UNICODES.has(config.unicode)
  );

  let transformed: PathContour[];

  if (!hasLinearExtra) {
    const newHeight = bbox.height * scaleY;
    let finalCX = bbox.centerX;
    let finalCY = bbox.centerY;

    if (config.alignHorizontal === 'center') {
      finalCX = targetCX;
    }

    if (preservePunctY) {
      finalCY = bbox.centerY;
    } else if (config.alignVertical === 'center') {
      finalCY = targetCY;
    } else if (config.alignVertical === 'baseline') {
      finalCY = baselineY - newHeight / 2;
    }

    const dx = finalCX - bbox.centerX * scaleX + offsetX;
    const dy = finalCY - bbox.centerY * scaleY + offsetY;

    transformed = transformContours(contours, (p) => ({
      x: Math.round(p.x * scaleX + dx),
      y: Math.round(p.y * scaleY + dy),
    }));
  } else {
    const cx = bbox.centerX;
    const cy = bbox.centerY;
    const tanSlant = Math.tan((slantDeg * Math.PI) / 180);
    const radRot = (rotateDeg * Math.PI) / 180;
    const cosRot = Math.cos(radRot);
    const sinRot = Math.sin(radRot);

    const linearTransformed = transformContours(contours, (p) => {
      const sx = (p.x - cx) * scaleX;
      const sy = (p.y - cy) * scaleY;
      const shearedX = sx + sy * tanSlant;
      const rx = shearedX * cosRot - sy * sinRot;
      const ry = shearedX * sinRot + sy * cosRot;
      return { x: cx + rx, y: cy + ry };
    });

    const postBbox = getContoursBoundingBox(linearTransformed);
    let finalCX = postBbox.centerX;
    let finalCY = postBbox.centerY;

    if (config.alignHorizontal === 'center') {
      finalCX = targetCX;
    }
    if (preservePunctY) {
      finalCY = bbox.centerY;
    } else if (config.alignVertical === 'center') {
      finalCY = targetCY;
    } else if (config.alignVertical === 'baseline') {
      finalCY = baselineY - postBbox.height / 2;
    }

    const dx = finalCX - postBbox.centerX + offsetX;
    const dy = finalCY - postBbox.centerY + offsetY;

    transformed = transformContours(linearTransformed, (p) => ({
      x: Math.round(p.x + dx),
      y: Math.round(p.y + dy),
    }));
  }

  // Stroke weight adjustment (bolding or slimming)
  if (config.weightDelta && config.weightDelta !== 0) {
    transformed = adjustContoursWeight(transformed, config.weightDelta);
  }

  if (config.optimizePoints) {
    transformed = optimizeContourNodes(transformed);
  }

  if (config.normalizeWinding) {
    transformed = normalizeGlyphContoursWinding(transformed);
  }

  const finalBbox = getContoursBoundingBox(transformed);
  // lsb never goes below 0: a glyph overflowing to the left of the
  // origin keeps lsb 0, as before (the Math.max(0, ...) guard was
  // dropped at some point; restore it).
  const lsb = finalBbox.width > 0 || finalBbox.height > 0 ? Math.max(0, Math.round(finalBbox.minX)) : 0;

  return {
    contours: transformed,
    advanceWidth: config.unifyAdvanceWidth ? config.targetAdvanceWidth : undefined,
    lsb,
  };
}

/**
 * Create a straight line segment contour (closed bar)
 */

export function rotateMultipleContours(
  contours: PathContour[],
  angleDeg: number,
  customCx?: number,
  customCy?: number
): PathContour[] {
  const bbox = getContoursBoundingBox(contours);
  const cx = customCx !== undefined ? customCx : bbox.centerX;
  const cy = customCy !== undefined ? customCy : bbox.centerY;

  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const rotPoint = (p: Point) => {
    const rx = p.x - cx;
    const ry = p.y - cy;
    return {
      x: Math.round(cx + rx * cos - ry * sin),
      y: Math.round(cy + rx * sin + ry * cos),
    };
  };

  return contours.map((contour) => ({
    ...contour,
    nodes: contour.nodes.map((n) => ({
      ...n,
      ...rotPoint({ x: n.x, y: n.y }),
      handleIn: n.handleIn ? rotPoint(n.handleIn) : null,
      handleOut: n.handleOut ? rotPoint(n.handleOut) : null,
    })),
    ...(contour.spiroMeta?.enabled
      ? { spiroMeta: transformSpiroMeta(contour.spiroMeta, rotPoint) }
      : {}),
  }));
}

/**
 * Scale multiple contours relative to their shared bounding box center or anchor
 */
export function scaleMultipleContours(
  contours: PathContour[],
  scaleX: number,
  scaleY: number,
  originX?: number,
  originY?: number
): PathContour[] {
  const bbox = getContoursBoundingBox(contours);
  const ox = originX !== undefined ? originX : bbox.centerX;
  const oy = originY !== undefined ? originY : bbox.centerY;

  const scalePoint = (p: Point) => ({
    x: Math.round(ox + (p.x - ox) * scaleX),
    y: Math.round(oy + (p.y - oy) * scaleY),
  });

  return contours.map((contour) => ({
    ...contour,
    nodes: contour.nodes.map((n) => ({
      ...n,
      ...scalePoint({ x: n.x, y: n.y }),
      handleIn: n.handleIn ? scalePoint(n.handleIn) : null,
      handleOut: n.handleOut ? scalePoint(n.handleOut) : null,
    })),
    ...(contour.spiroMeta?.enabled
      ? { spiroMeta: transformSpiroMeta(contour.spiroMeta, scalePoint) }
      : {}),
  }));
}

/**
 * Compute the signed area of a 2D contour using the shoelace formula.
 * Takes Bézier curve handles into account by dense sampling if present.
 * In screen coordinates (Y downwards):
 * - Positive area (> 0) means CLOCKWISE in screen space (Clockwise in TrueType font Y-up space)
 * - Negative area (< 0) means COUNTER-CLOCKWISE in screen space (Counter-Clockwise in TrueType space)
 */

export function flipMultipleContoursH(contours: PathContour[], customCx?: number): PathContour[] {
  const bbox = getContoursBoundingBox(contours);
  const cx = customCx !== undefined ? customCx : bbox.centerX;
  const flipped = transformContours(contours, (p) => ({
    x: 2 * cx - p.x,
    y: p.y,
  }));
  // Mirroring flips polygon orientation (winding). Reverse to preserve original winding!
  return flipped.map(reverseContour);
}

/**
 * Flip multiple contours vertically around their collective center
 */
export function flipMultipleContoursV(contours: PathContour[], customCy?: number): PathContour[] {
  const bbox = getContoursBoundingBox(contours);
  const cy = customCy !== undefined ? customCy : bbox.centerY;
  const flipped = transformContours(contours, (p) => ({
    x: p.x,
    y: 2 * cy - p.y,
  }));
  // Mirroring flips polygon orientation (winding). Reverse to preserve original winding!
  return flipped.map(reverseContour);
}

/**
 * Duplicate an array of contours with offset
 */
export function duplicateMultipleContours(
  contours: PathContour[],
  offsetX: number = 30,
  offsetY: number = 30
): PathContour[] {
  return contours.map((c) => {
    const newNodes = c.nodes.map((n) => ({
      ...n,
      id: generateId(),
      x: n.x + offsetX,
      y: n.y + offsetY,
      handleIn: n.handleIn ? { x: n.handleIn.x + offsetX, y: n.handleIn.y + offsetY } : null,
      handleOut: n.handleOut ? { x: n.handleOut.x + offsetX, y: n.handleOut.y + offsetY } : null,
    }));
    return {
      ...c,
      id: generateId(),
      nodes: newNodes,
      ...(c.spiroMeta?.enabled
        ? { spiroMeta: duplicateSpiroMeta(c.spiroMeta, newNodes, offsetX, offsetY) }
        : {}),
    };
  });
}

/**
 * Resolve a valid positive UPM value, falling back to 1000 when omitted or invalid.
 */
export function resolveValidUpm(unitsPerEm?: number): number {
  return typeof unitsPerEm === 'number' && Number.isFinite(unitsPerEm) && unitsPerEm > 0
    ? unitsPerEm
    : 1000;
}

/**
 * Scale contours proportionally from one EM coordinate space to another (e.g. 1000 <-> 2048).
 */
export function scaleContoursBetweenUpm(
  contours: PathContour[],
  fromUpm?: number,
  toUpm?: number
): PathContour[] {
  if (!contours || contours.length === 0) return contours;
  const from = resolveValidUpm(fromUpm);
  const to = resolveValidUpm(toUpm);
  if (from === to) {
    return contours.map((c) => ({
      ...c,
      nodes: c.nodes.map((n) => ({
        ...n,
        handleIn: n.handleIn ? { ...n.handleIn } : null,
        handleOut: n.handleOut ? { ...n.handleOut } : null,
      })),
      ...(c.spiroMeta
        ? {
            spiroMeta: {
              ...c.spiroMeta,
              points: c.spiroMeta.points?.map((pt) => ({ ...pt })),
            },
          }
        : {}),
    }));
  }
  const factor = to / from;
  return transformContours(contours, (p) => ({
    x: p.x * factor,
    y: p.y * factor,
  }));
}

/**
 * 2つの線分 (p1-p2) と (p3-p4) の交点を計算
 */
