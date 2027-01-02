import {
  BezierNode,
  BrushStyle,
  PathContour,
  Point,
  UserPenPreset,
} from "../../../types";
import { generateId } from "../id";
import { getContourSignedArea, reverseContour } from "../bounds";
import { simplifyPointsRDP } from "./smoothing";
import { roughnessGrainFrequency } from "./presetWidth";
import { pixelGridSize } from "./outlineSpecialStrokes";

export interface BuildCappedStrokeLoopParams {
  resampled: { x: number; y: number }[];
  rightOffsets: Point[];
  leftOffsets: Point[];
  txArr: Float64Array;
  tyArr: Float64Array;
  nxArr: Float64Array;
  nyArr: Float64Array;
  turnArr: Float64Array;
  dwL_ds: Float64Array;
  dwR_ds: Float64Array;
  smoothedLeftWidths: Float64Array;
  smoothedRightWidths: Float64Array;
  intensityNorm: number;
  roundCap: boolean;
  isChiselStyle: boolean;
  isTailFlick: boolean;
  tailFlickFactor: number;
  customPreset?: Partial<UserPenPreset>;
}

function segmentIntersection2D(a: Point, b: Point, c: Point, d: Point): Point | null {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const cdx = d.x - c.x;
  const cdy = d.y - c.y;
  const denom = abx * cdy - aby * cdx;
  if (Math.abs(denom) < 1e-6) return null;
  const acx = c.x - a.x;
  const acy = c.y - a.y;
  const t = (acx * cdy - acy * cdx) / denom;
  const u = (acx * aby - acy * abx) / denom;
  if (t > 1e-4 && t < 1 - 1e-4 && u > 1e-4 && u < 1 - 1e-4) {
    return {
      x: Number((a.x + t * abx).toFixed(2)),
      y: Number((a.y + t * aby).toFixed(2)),
    };
  }
  return null;
}

/**
 * Collapses small local self-intersection loops (inner-corner bow-ties) on a
 * single side's offset boundary without distorting large intentional loops.
 */
function trimOffsetSideBowTies(pts: Point[], maxWindow: number = 28): Point[] {
  if (pts.length < 4) return pts;
  const out = [...pts];
  let splices = 0;
  const maxSplices = out.length;

  for (let i = 0; i < out.length - 3 && splices < maxSplices; i++) {
    const a = out[i];
    const b = out[i + 1];
    const minABX = Math.min(a.x, b.x);
    const maxABX = Math.max(a.x, b.x);
    const minABY = Math.min(a.y, b.y);
    const maxABY = Math.max(a.y, b.y);

    const limit = Math.min(out.length - 2, i + maxWindow);
    for (let j = i + 2; j <= limit; j++) {
      const c = out[j];
      const d = out[j + 1];
      if (
        maxABX < Math.min(c.x, d.x) ||
        minABX > Math.max(c.x, d.x) ||
        maxABY < Math.min(c.y, d.y) ||
        minABY > Math.max(c.y, d.y)
      ) {
        continue;
      }
      const hit = segmentIntersection2D(a, b, c, d);
      if (!hit) continue;

      let bypassedLen = Math.hypot(hit.x - b.x, hit.y - b.y) + Math.hypot(c.x - hit.x, c.y - hit.y);
      for (let k = i + 1; k < j; k++) {
        bypassedLen += Math.hypot(out[k + 1].x - out[k].x, out[k + 1].y - out[k].y);
      }
      if (bypassedLen <= 220) {
        out.splice(i + 1, j - i, hit);
        splices++;
        i = Math.max(-1, i - 1);
        break;
      }
    }
  }
  return out;
}

/**
 * Adaptively sample left/right offset boundaries, simplify with RDP, and
 * assemble a closed outline loop with start and end caps.
 */
export function buildCappedStrokeLoop(params: BuildCappedStrokeLoopParams): Point[] {
  const {
    resampled,
    rightOffsets,
    leftOffsets,
    txArr,
    tyArr,
    nxArr,
    nyArr,
    turnArr,
    dwL_ds,
    dwR_ds,
    smoothedLeftWidths,
    smoothedRightWidths,
    intensityNorm,
    roundCap,
    isChiselStyle,
    isTailFlick,
    tailFlickFactor,
    customPreset: cp,
  } = params;

  const n = resampled.length;

  // 9. Adaptive Boundary Sampling
  const baseSampleDist = intensityNorm <= 0.05 ? 6.0 : 6.0 + 4.0 * intensityNorm;
  const sampleTurnThreshold = intensityNorm <= 0.05 ? 0.16 : 0.16 + 0.12 * intensityNorm;

  const sampleRight: { pt: Point; idx: number }[] = [{ pt: rightOffsets[0], idx: 0 }];
  let accumDistRight = 0;
  let accumTurnRight = 0;

  for (let i = 1; i < n; i++) {
    const d = Math.hypot(rightOffsets[i].x - rightOffsets[i - 1].x, rightOffsets[i].y - rightOffsets[i - 1].y);
    accumDistRight += d;
    accumTurnRight += Math.abs(turnArr[i]);
    const isEnd = i === n - 1;
    const localGrad = Math.abs(dwR_ds[i]);
    const localTurn = Math.abs(turnArr[i]);
    const dynamicThresh = Math.max(3.0, baseSampleDist / (1.0 + 5.0 * localGrad + 2.5 * localTurn));

    if (accumDistRight >= dynamicThresh || accumTurnRight >= sampleTurnThreshold || isEnd) {
      sampleRight.push({ pt: rightOffsets[i], idx: i });
      accumDistRight = 0;
      accumTurnRight = 0;
    }
  }

  const sampleLeft: { pt: Point; idx: number }[] = [{ pt: leftOffsets[n - 1], idx: n - 1 }];
  let accumDistLeft = 0;
  let accumTurnLeft = 0;

  for (let i = n - 2; i >= 0; i--) {
    const d = Math.hypot(leftOffsets[i].x - leftOffsets[i + 1].x, leftOffsets[i].y - leftOffsets[i + 1].y);
    accumDistLeft += d;
    accumTurnLeft += Math.abs(turnArr[i]);
    const isStart = i === 0;
    const localGrad = Math.abs(dwL_ds[i]);
    const localTurn = Math.abs(turnArr[i]);
    const dynamicThresh = Math.max(3.0, baseSampleDist / (1.0 + 5.0 * localGrad + 2.5 * localTurn));

    if (accumDistLeft >= dynamicThresh || accumTurnLeft >= sampleTurnThreshold || isStart) {
      sampleLeft.push({ pt: leftOffsets[i], idx: i });
      accumDistLeft = 0;
      accumTurnLeft = 0;
    }
  }

  // 10. Assemble Closed Loop with Caps
  const cleanRightPts = trimOffsetSideBowTies(sampleRight.map((s) => s.pt));
  const cleanLeftPts = trimOffsetSideBowTies(sampleLeft.map((s) => s.pt));
  const cleanRight = cleanRightPts.length > 4
    ? simplifyPointsRDP(cleanRightPts, 0.45)
    : cleanRightPts;
  const cleanLeft = cleanLeftPts.length > 4
    ? simplifyPointsRDP(cleanLeftPts, 0.45)
    : cleanLeftPts;

  const loopPoints: Point[] = [];

  for (let i = 0; i < cleanRight.length; i++) {
    loopPoints.push(cleanRight[i]);
  }

  // lineCap: the preset field overrides the roundCap parameter.
  const lineCap = cp?.lineCap ?? (roundCap ? 'round' : 'butt');

  // End Cap
  const endP = resampled[n - 1];
  const endTx = txArr[n - 1];
  const endTy = tyArr[n - 1];
  const endNx = nxArr[n - 1];
  const endNy = nyArr[n - 1];
  const endLeftW = smoothedLeftWidths[n - 1];
  const endRightW = smoothedRightWidths[n - 1];
  const endHalfW = (endLeftW + endRightW) / 2;

  const tipShape = cp?.taperTipShape || 'round';
  const isForcedSharpEnd = cp
    ? tipShape === 'sharp' || Boolean(cp.forceTaperEnd) || endHalfW <= 2.5
    : endHalfW <= 2.5;
  const isSharpEnd = isForcedSharpEnd || isTailFlick;

  if (isForcedSharpEnd && !isChiselStyle) {
    const tipExt = Math.max(2.0, Math.min(10.0, endHalfW * 1.15));
    loopPoints.push({
      x: Number((endP.x + endTx * tipExt * 0.45 - endNx * endRightW * 0.45).toFixed(2)),
      y: Number((endP.y + endTy * tipExt * 0.45 - endNy * endRightW * 0.45).toFixed(2)),
    });
    loopPoints.push({
      x: Number((endP.x + endTx * tipExt).toFixed(2)),
      y: Number((endP.y + endTy * tipExt).toFixed(2)),
    });
    loopPoints.push({
      x: Number((endP.x + endTx * tipExt * 0.45 + endNx * endLeftW * 0.45).toFixed(2)),
      y: Number((endP.y + endTy * tipExt * 0.45 + endNy * endLeftW * 0.45).toFixed(2)),
    });
  } else if (tailFlickFactor > 0.05 && lineCap === 'round' && !isChiselStyle && endHalfW > 2.0) {
    // Smoothly morph semicircular end cap into a tapered flick tip as tailFlickFactor rises
    const sharpTipExt = Math.max(2.0, Math.min(10.0, endHalfW * 1.15));
    const capAngles = [-1.178, -0.785, -0.393, 0, 0.393, 0.785, 1.178];
    const sharpPts = [
      { t: 0.45 * sharpTipExt, n: -0.45 * endRightW },
      { t: 0.45 * sharpTipExt, n: -0.45 * endRightW },
      { t: 0.72 * sharpTipExt, n: -0.22 * endRightW },
      { t: sharpTipExt, n: 0 },
      { t: 0.72 * sharpTipExt, n: 0.22 * endLeftW },
      { t: 0.45 * sharpTipExt, n: 0.45 * endLeftW },
      { t: 0.45 * sharpTipExt, n: 0.45 * endLeftW },
    ];
    for (let k = 0; k < capAngles.length; k++) {
      const phi = capAngles[k];
      const roundT = Math.cos(phi) * endHalfW;
      const normalW = phi < 0 ? endRightW : endLeftW;
      const roundN = Math.sin(phi) * normalW;
      const tExt = roundT + (sharpPts[k].t - roundT) * tailFlickFactor;
      const nExt = roundN + (sharpPts[k].n - roundN) * tailFlickFactor;
      loopPoints.push({
        x: Number((endP.x + endTx * tExt + endNx * nExt).toFixed(2)),
        y: Number((endP.y + endTy * tExt + endNy * nExt).toFixed(2)),
      });
    }
  } else if (isSharpEnd && !isChiselStyle) {
    const tipExt = Math.max(2.0, Math.min(10.0, endHalfW * 1.15));
    loopPoints.push({
      x: Number((endP.x + endTx * tipExt * 0.45 - endNx * endRightW * 0.45).toFixed(2)),
      y: Number((endP.y + endTy * tipExt * 0.45 - endNy * endRightW * 0.45).toFixed(2)),
    });
    loopPoints.push({
      x: Number((endP.x + endTx * tipExt).toFixed(2)),
      y: Number((endP.y + endTy * tipExt).toFixed(2)),
    });
    loopPoints.push({
      x: Number((endP.x + endTx * tipExt * 0.45 + endNx * endLeftW * 0.45).toFixed(2)),
      y: Number((endP.y + endTy * tipExt * 0.45 + endNy * endLeftW * 0.45).toFixed(2)),
    });
  } else if (lineCap === 'round' && !isChiselStyle) {
    if (endHalfW > 2.0) {
      const capAngles = [-1.178, -0.785, -0.393, 0, 0.393, 0.785, 1.178];
      for (const phi of capAngles) {
        const c = Math.cos(phi);
        const s = Math.sin(phi);
        const normalW = phi < 0 ? endRightW : endLeftW;
        loopPoints.push({
          x: Number((endP.x + endTx * c * endHalfW + endNx * s * normalW).toFixed(2)),
          y: Number((endP.y + endTy * c * endHalfW + endNy * s * normalW).toFixed(2)),
        });
      }
    } else {
      loopPoints.push({
        x: Number((endP.x + endTx * Math.max(1.8, endHalfW * 0.9)).toFixed(2)),
        y: Number((endP.y + endTy * Math.max(1.8, endHalfW * 0.9)).toFixed(2)),
      });
    }
  } else if (lineCap === 'square' && !isChiselStyle) {
    loopPoints.push({
      x: Number((endP.x + endTx * endHalfW - endNx * endRightW).toFixed(2)),
      y: Number((endP.y + endTy * endHalfW - endNy * endRightW).toFixed(2)),
    });
    loopPoints.push({
      x: Number((endP.x + endTx * endHalfW + endNx * endLeftW).toFixed(2)),
      y: Number((endP.y + endTy * endHalfW + endNy * endLeftW).toFixed(2)),
    });
  }

  for (let i = 0; i < cleanLeft.length; i++) {
    loopPoints.push(cleanLeft[i]);
  }

  // Start Cap
  const startP = resampled[0];
  const startTx = txArr[0];
  const startTy = tyArr[0];
  const startNx = nxArr[0];
  const startNy = nyArr[0];
  const startLeftW = smoothedLeftWidths[0];
  const startRightW = smoothedRightWidths[0];
  const startHalfW = (startLeftW + startRightW) / 2;

  const isSharpStart = cp
    ? tipShape === 'sharp' || Boolean(cp.forceTaper) || startHalfW <= 2.5
    : startHalfW <= 2.5;

  if (isSharpStart && !isChiselStyle) {
    const tipExt = Math.max(2.0, Math.min(10.0, startHalfW * 1.15));
    loopPoints.push({
      x: Number((startP.x - startTx * tipExt * 0.45 + startNx * startLeftW * 0.45).toFixed(2)),
      y: Number((startP.y - startTy * tipExt * 0.45 + startNy * startLeftW * 0.45).toFixed(2)),
    });
    loopPoints.push({
      x: Number((startP.x - startTx * tipExt).toFixed(2)),
      y: Number((startP.y - startTy * tipExt).toFixed(2)),
    });
    loopPoints.push({
      x: Number((startP.x - startTx * tipExt * 0.45 - startNx * startRightW * 0.45).toFixed(2)),
      y: Number((startP.y - startTy * tipExt * 0.45 - startNy * startRightW * 0.45).toFixed(2)),
    });
  } else if (lineCap === 'round' && !isChiselStyle) {
    if (startHalfW > 2.0) {
      const capAngles = [1.178, 0.785, 0.393, 0, -0.393, -0.785, -1.178];
      for (const phi of capAngles) {
        const c = Math.cos(phi);
        const s = Math.sin(phi);
        const normalW = phi > 0 ? startLeftW : startRightW;
        loopPoints.push({
          x: Number((startP.x - startTx * c * startHalfW + startNx * s * normalW).toFixed(2)),
          y: Number((startP.y - startTy * c * startHalfW + startNy * s * normalW).toFixed(2)),
        });
      }
    } else {
      loopPoints.push({
        x: Number((startP.x - startTx * Math.max(1.8, startHalfW * 0.9)).toFixed(2)),
        y: Number((startP.y - startTy * Math.max(1.8, startHalfW * 0.9)).toFixed(2)),
      });
    }
  } else if (lineCap === 'square' && !isChiselStyle) {
    loopPoints.push({
      x: Number((startP.x - startTx * startHalfW + startNx * startLeftW).toFixed(2)),
      y: Number((startP.y - startTy * startHalfW + startNy * startLeftW).toFixed(2)),
    });
    loopPoints.push({
      x: Number((startP.x - startTx * startHalfW - startNx * startRightW).toFixed(2)),
      y: Number((startP.y - startTy * startHalfW - startNy * startRightW).toFixed(2)),
    });
  }

  return loopPoints;
}

/**
 * Deduplicate loop points, apply pixel grid quantization / slant / roughness,
 * convert to smooth G1-continuous Bézier nodes, and normalize winding direction.
 */
export function finalizeOutlineContour(
  loopPoints: Point[],
  strokeWidth: number,
  style: BrushStyle,
  cp?: Partial<UserPenPreset>
): PathContour {
  const cleanLoop: Point[] = [];
  for (let i = 0; i < loopPoints.length; i++) {
    if (cleanLoop.length === 0) {
      cleanLoop.push(loopPoints[i]);
      continue;
    }
    const prev = cleanLoop[cleanLoop.length - 1];
    const curr = loopPoints[i];
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) >= 1.2) {
      cleanLoop.push(curr);
    }
  }

  const simplifiedLoop: Point[] = cleanLoop;

  // pixel_dot: snap the outline to a pixel grid so the stroke reads as
  // bitmap-like steps. The corner nodes forced below keep the steps from
  // being smoothed back into curves by the bezier conversion.
  if (style === 'pixel_dot') {
    const grid = pixelGridSize(strokeWidth);
    for (const p of simplifiedLoop) {
      p.x = Math.round(p.x / grid) * grid;
      p.y = Math.round(p.y / grid) * grid;
    }
    for (let i = simplifiedLoop.length - 1; i > 0; i--) {
      if (
        simplifiedLoop[i].x === simplifiedLoop[i - 1].x &&
        simplifiedLoop[i].y === simplifiedLoop[i - 1].y
      ) {
        simplifiedLoop.splice(i, 1);
      }
    }
    if (
      simplifiedLoop.length > 1 &&
      simplifiedLoop[0].x === simplifiedLoop[simplifiedLoop.length - 1].x &&
      simplifiedLoop[0].y === simplifiedLoop[simplifiedLoop.length - 1].y
    ) {
      simplifiedLoop.pop();
    }
  }

  // axisSlant / edgeRoughness: applied to the closed outline loop.
  if (cp) {
    if (cp.axisSlant && cp.axisSlant !== 0) {
      const slantRad = (Math.max(-45, Math.min(45, cp.axisSlant)) * Math.PI) / 180;
      const tanSlant = Math.tan(slantRad);
      let cy = 0;
      for (const p of simplifiedLoop) {
        cy += p.y;
      }
      cy /= Math.max(1, simplifiedLoop.length);
      for (const p of simplifiedLoop) {
        p.x = Number((p.x + (cy - p.y) * tanSlant).toFixed(2));
      }
    }
    // Double-line and dotted pens skip edge roughness so paired jump vertices
    // stay coincident and do not fill gaps with slivers.
    if (cp.edgeRoughness && cp.edgeRoughness > 0 && style !== 'double_line' && style !== 'dotted') {
      const amp = (cp.edgeRoughness / 100) * 2.5;
      const grainFreq = roughnessGrainFrequency(cp.roughnessScale);
      for (let i = 0; i < simplifiedLoop.length; i++) {
        const n1 = Math.sin(i * 12.9898 * grainFreq) * 43758.5453;
        const n2 = Math.sin(i * 78.233 * grainFreq) * 12543.21;
        const r1 = n1 - Math.floor(n1) - 0.5;
        const r2 = n2 - Math.floor(n2) - 0.5;
        simplifiedLoop[i].x = Number((simplifiedLoop[i].x + r1 * 2 * amp).toFixed(2));
        simplifiedLoop[i].y = Number((simplifiedLoop[i].y + r2 * 2 * amp).toFixed(2));
      }
    }
  }

  // lineJoin: how sharp turns of the outline are joined.
  const lineJoin = cp?.lineJoin ?? 'miter';
  const preserveCorners = cp?.smoothPreserveCorners !== false;

  // 11. Convert to smooth G1-continuous Bézier nodes
  const total = simplifiedLoop.length;
  const nodes: BezierNode[] = simplifiedLoop.map((p) => ({
    id: generateId(),
    x: p.x,
    y: p.y,
    type: 'smooth',
  }));

  for (let i = 0; i < total; i++) {
    const prev = nodes[(i - 1 + total) % total];
    const curr = nodes[i];
    const next = nodes[(i + 1) % total];

    const vPrevX = curr.x - prev.x;
    const vPrevY = curr.y - prev.y;
    const dPrev = Math.hypot(vPrevX, vPrevY);

    const vNextX = next.x - curr.x;
    const vNextY = next.y - curr.y;
    const dNext = Math.hypot(vNextX, vNextY);

    if (dPrev < 0.1 || dNext < 0.1) {
      curr.handleIn = { x: curr.x, y: curr.y };
      curr.handleOut = { x: curr.x, y: curr.y };
      continue;
    }

    const uPrevX = vPrevX / dPrev;
    const uPrevY = vPrevY / dPrev;
    const uNextX = vNextX / dNext;
    const uNextY = vNextY / dNext;

    let tanX = uPrevX + uNextX;
    let tanY = uPrevY + uNextY;
    let tanLen = Math.hypot(tanX, tanY);

    if (tanLen < 0.001) {
      tanX = -uPrevY;
      tanY = uPrevX;
      tanLen = Math.hypot(tanX, tanY) || 1;
    }

    tanX /= tanLen;
    tanY /= tanLen;

    const dot = uPrevX * uNextX + uPrevY * uNextY;
    const cosAngle = Math.max(-1, Math.min(1, dot));

    if (cosAngle < 0.76 && lineJoin !== 'round' && (preserveCorners || lineJoin === 'bevel')) {
      curr.type = 'corner';
      if (lineJoin === 'bevel') {
        curr.handleIn = null;
        curr.handleOut = null;
      } else if (cosAngle < 0.35) {
        const inL = Math.min(dPrev * 0.22, 22);
        const outL = Math.min(dNext * 0.22, 22);
        curr.handleIn = inL > 0.5 ? {
          x: Number((curr.x - uPrevX * inL).toFixed(2)),
          y: Number((curr.y - uPrevY * inL).toFixed(2)),
        } : null;
        curr.handleOut = outL > 0.5 ? {
          x: Number((curr.x + uNextX * outL).toFixed(2)),
          y: Number((curr.y + uNextY * outL).toFixed(2)),
        } : null;
      } else {
        const inL = Math.min(dPrev * 0.25, 35);
        const outL = Math.min(dNext * 0.25, 35);
        curr.handleIn = {
          x: Number((curr.x - uPrevX * inL).toFixed(2)),
          y: Number((curr.y - uPrevY * inL).toFixed(2)),
        };
        curr.handleOut = {
          x: Number((curr.x + uNextX * outL).toFixed(2)),
          y: Number((curr.y + uNextY * outL).toFixed(2)),
        };
      }
      continue;
    }

    const cornerDamping = Math.max(0.04, Math.pow((1 + cosAngle) * 0.5, 0.65));
    const handleRatio = 0.35 * cornerDamping;

    const hInLen = Math.min(dPrev * handleRatio, 110);
    const hOutLen = Math.min(dNext * handleRatio, 110);

    curr.handleIn = {
      x: Number((curr.x - tanX * hInLen).toFixed(2)),
      y: Number((curr.y - tanY * hInLen).toFixed(2)),
    };
    curr.handleOut = {
      x: Number((curr.x + tanX * hOutLen).toFixed(2)),
      y: Number((curr.y + tanY * hOutLen).toFixed(2)),
    };
  }

  // pixel_dot: straight stair-step edges. Corner nodes with no handles
  // render as straight segments between grid points.
  if (style === 'pixel_dot') {
    for (const node of nodes) {
      node.type = 'corner';
      node.handleIn = null;
      node.handleOut = null;
    }
  }

  const resultContour: PathContour = {
    id: generateId(),
    closed: true,
    nodes,
  };

  if (getContourSignedArea(resultContour) < 0) {
    return reverseContour(resultContour);
  }
  return resultContour;
}
