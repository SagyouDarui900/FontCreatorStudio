import { BezierNode, PathContour, Point } from "../../../types";
import { generateId } from "../id";
import { reverseContour } from "../bounds";
import { createRectContour } from "./basicShapes";

const KAPPA = 0.5522847498;

function cornerContour(pts: Point[]): PathContour {
  return {
    id: generateId(),
    closed: true,
    nodes: pts.map((p) => ({
      id: generateId(),
      x: Math.round(p.x),
      y: Math.round(p.y),
      type: 'corner',
    })),
  };
}

/**
 * Create a hollow rectangular Frame / 四角枠 (2 concentric contours with opposite winding)
 */
export function createFrameContours(
  cx: number,
  cy: number,
  width: number,
  height: number,
  thicknessX: number,
  thicknessY: number = thicknessX
): PathContour[] {
  const w2 = Math.max(4, width / 2);
  const h2 = Math.max(4, height / 2);
  const tx = Math.max(2, Math.min(w2 - 2, thicknessX));
  const ty = Math.max(2, Math.min(h2 - 2, thicknessY));

  const outer = createRectContour(
    Math.round(cx - w2),
    Math.round(cy - h2),
    Math.round(cx + w2),
    Math.round(cy + h2)
  );
  const inner = reverseContour(
    createRectContour(
      Math.round(cx - w2 + tx),
      Math.round(cy - h2 + ty),
      Math.round(cx + w2 - tx),
      Math.round(cy + h2 - ty)
    )
  );
  return [outer, inner];
}

/**
 * Create a Chamfered Rectangle / 角切り・面取り四角形 (8 nodes)
 */
export function createChamferRectContour(
  cx: number,
  cy: number,
  width: number,
  height: number,
  chamferRatio: number = 0.22
): PathContour {
  const w2 = width / 2;
  const h2 = height / 2;
  const minX = cx - w2;
  const maxX = cx + w2;
  const minY = cy - h2;
  const maxY = cy + h2;
  const maxC = Math.max(2, Math.min(w2, h2) - 2);
  const c = Math.max(2, Math.min(maxC, Math.min(width, height) * Math.max(0.04, Math.min(0.45, chamferRatio))));

  return cornerContour([
    { x: minX + c, y: minY },
    { x: maxX - c, y: minY },
    { x: maxX, y: minY + c },
    { x: maxX, y: maxY - c },
    { x: maxX - c, y: maxY },
    { x: minX + c, y: maxY },
    { x: minX, y: maxY - c },
    { x: minX, y: minY + c },
  ]);
}

/**
 * Create a Trapezoid / 台形 contour (CW in SVG y-down coords)
 */
export function createTrapezoidContour(
  cx: number,
  cy: number,
  width: number,
  height: number,
  narrowRatio: number = 0.6,
  direction: 'up' | 'down' | 'left' | 'right' = 'up'
): PathContour {
  const w2 = width / 2;
  const h2 = height / 2;
  const minX = cx - w2;
  const maxX = cx + w2;
  const minY = cy - h2;
  const maxY = cy + h2;
  const ratio = Math.max(0.1, Math.min(0.95, narrowRatio));

  if (direction === 'down') {
    const bw2 = w2 * ratio;
    return cornerContour([
      { x: minX, y: minY },
      { x: maxX, y: minY },
      { x: cx + bw2, y: maxY },
      { x: cx - bw2, y: maxY },
    ]);
  }
  if (direction === 'left') {
    const lh2 = h2 * ratio;
    return cornerContour([
      { x: minX, y: cy - lh2 },
      { x: maxX, y: minY },
      { x: maxX, y: maxY },
      { x: minX, y: cy + lh2 },
    ]);
  }
  if (direction === 'right') {
    const rh2 = h2 * ratio;
    return cornerContour([
      { x: minX, y: minY },
      { x: maxX, y: cy - rh2 },
      { x: maxX, y: cy + rh2 },
      { x: minX, y: maxY },
    ]);
  }
  // Default: 'up' (top edge narrower)
  const tw2 = w2 * ratio;
  return cornerContour([
    { x: cx - tw2, y: minY },
    { x: cx + tw2, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ]);
}

/**
 * Create a Cross / Plus / 十字 contour (12 nodes, CW in SVG y-down coords)
 */
export function createCrossContour(
  cx: number,
  cy: number,
  width: number,
  height: number,
  thicknessRatio: number = 0.34
): PathContour {
  const w2 = width / 2;
  const h2 = height / 2;
  const ratio = Math.max(0.1, Math.min(0.75, thicknessRatio));
  const aw2 = Math.max(2, w2 * ratio);
  const ah2 = Math.max(2, h2 * ratio);

  return cornerContour([
    { x: cx - aw2, y: cy - h2 },
    { x: cx + aw2, y: cy - h2 },
    { x: cx + aw2, y: cy - ah2 },
    { x: cx + w2, y: cy - ah2 },
    { x: cx + w2, y: cy + ah2 },
    { x: cx + aw2, y: cy + ah2 },
    { x: cx + aw2, y: cy + h2 },
    { x: cx - aw2, y: cy + h2 },
    { x: cx - aw2, y: cy + ah2 },
    { x: cx - w2, y: cy + ah2 },
    { x: cx - w2, y: cy - ah2 },
    { x: cx - aw2, y: cy - ah2 },
  ]);
}

/**
 * Create an L-Bracket / L字・コーナー contour (6 nodes, CW in SVG y-down coords)
 */
export function createLBracketContour(
  cx: number,
  cy: number,
  width: number,
  height: number,
  thicknessRatio: number = 0.3,
  corner: 'bl' | 'br' | 'tl' | 'tr' = 'bl'
): PathContour {
  const w2 = width / 2;
  const h2 = height / 2;
  const minX = cx - w2;
  const maxX = cx + w2;
  const minY = cy - h2;
  const maxY = cy + h2;
  const ratio = Math.max(0.1, Math.min(0.7, thicknessRatio));
  const tx = Math.max(2, width * ratio);
  const ty = Math.max(2, height * ratio);

  if (corner === 'tl') {
    return cornerContour([
      { x: minX, y: minY },
      { x: maxX, y: minY },
      { x: maxX, y: minY + ty },
      { x: minX + tx, y: minY + ty },
      { x: minX + tx, y: maxY },
      { x: minX, y: maxY },
    ]);
  }
  if (corner === 'tr') {
    return cornerContour([
      { x: minX, y: minY },
      { x: maxX, y: minY },
      { x: maxX, y: maxY },
      { x: maxX - tx, y: maxY },
      { x: maxX - tx, y: minY + ty },
      { x: minX, y: minY + ty },
    ]);
  }
  if (corner === 'br') {
    return cornerContour([
      { x: maxX - tx, y: minY },
      { x: maxX, y: minY },
      { x: maxX, y: maxY },
      { x: minX, y: maxY },
      { x: minX, y: maxY - ty },
      { x: maxX - tx, y: maxY - ty },
    ]);
  }
  // Default: 'bl' (bottom-left elbow, classic L)
  return cornerContour([
    { x: minX, y: minY },
    { x: minX + tx, y: minY },
    { x: minX + tx, y: maxY - ty },
    { x: maxX, y: maxY - ty },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ]);
}

/**
 * Create a Quarter Circle Sector or Hollow Quarter Arc / 扇形・1/4円弧 contour
 * `corner` specifies which corner holds the center of the arc ('bl' | 'br' | 'tl' | 'tr').
 */
export function createQuarterArcContour(
  cx: number,
  cy: number,
  width: number,
  height: number,
  corner: 'bl' | 'br' | 'tl' | 'tr' = 'bl',
  hollow: boolean = false,
  thicknessRatio: number = 0.35
): PathContour {
  const minX = Math.round(cx - width / 2);
  const maxX = Math.round(cx + width / 2);
  const minY = Math.round(cy - height / 2);
  const maxY = Math.round(cy + height / 2);
  const rx = Math.max(4, maxX - minX);
  const ry = Math.max(4, maxY - minY);
  const kx = Math.round(rx * KAPPA);
  const ky = Math.round(ry * KAPPA);
  const ratio = Math.max(0.12, Math.min(0.85, thicknessRatio));
  const irx = Math.max(2, Math.round(rx * (1 - ratio)));
  const iry = Math.max(2, Math.round(ry * (1 - ratio)));
  const ikx = Math.round(irx * KAPPA);
  const iky = Math.round(iry * KAPPA);

  // All 4 orientations trace CW in SVG y-down coords.
  if (corner === 'tl') {
    // Center at (minX, minY), arc from (maxX, minY) down-left to (minX, maxY)
    if (!hollow) {
      return {
        id: generateId(),
        closed: true,
        nodes: [
          { id: generateId(), x: minX, y: minY, type: 'corner' },
          { id: generateId(), x: maxX, y: minY, handleIn: null, handleOut: { x: maxX, y: minY + ky }, type: 'corner' },
          { id: generateId(), x: minX, y: maxY, handleIn: { x: minX + kx, y: maxY }, handleOut: null, type: 'corner' },
        ],
      };
    }
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: minX + irx, y: minY, type: 'corner' },
        { id: generateId(), x: maxX, y: minY, handleIn: null, handleOut: { x: maxX, y: minY + ky }, type: 'corner' },
        { id: generateId(), x: minX, y: maxY, handleIn: { x: minX + kx, y: maxY }, handleOut: null, type: 'corner' },
        { id: generateId(), x: minX, y: minY + iry, handleIn: null, handleOut: { x: minX + ikx, y: minY + iry }, type: 'corner' },
      ],
    };
  }
  if (corner === 'tr') {
    // Center at (maxX, minY), arc from (maxX, maxY) up-left to (minX, minY)
    if (!hollow) {
      return {
        id: generateId(),
        closed: true,
        nodes: [
          { id: generateId(), x: maxX, y: minY, type: 'corner' },
          { id: generateId(), x: maxX, y: maxY, handleIn: null, handleOut: { x: maxX - kx, y: maxY }, type: 'corner' },
          { id: generateId(), x: minX, y: minY, handleIn: { x: minX, y: minY + ky }, handleOut: null, type: 'corner' },
        ],
      };
    }
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: maxX, y: minY + iry, type: 'corner' },
        { id: generateId(), x: maxX, y: maxY, handleIn: null, handleOut: { x: maxX - kx, y: maxY }, type: 'corner' },
        { id: generateId(), x: minX, y: minY, handleIn: { x: minX, y: minY + ky }, handleOut: null, type: 'corner' },
        { id: generateId(), x: maxX - irx, y: minY, handleIn: null, handleOut: { x: maxX - irx, y: minY + iky }, type: 'corner' },
      ],
    };
  }
  if (corner === 'br') {
    // Center at (maxX, maxY), arc from (minX, maxY) up-right to (maxX, minY)
    if (!hollow) {
      return {
        id: generateId(),
        closed: true,
        nodes: [
          { id: generateId(), x: maxX, y: maxY, type: 'corner' },
          { id: generateId(), x: minX, y: maxY, handleIn: null, handleOut: { x: minX, y: maxY - ky }, type: 'corner' },
          { id: generateId(), x: maxX, y: minY, handleIn: { x: maxX - kx, y: minY }, handleOut: null, type: 'corner' },
        ],
      };
    }
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: maxX - irx, y: maxY, type: 'corner' },
        { id: generateId(), x: minX, y: maxY, handleIn: null, handleOut: { x: minX, y: maxY - ky }, type: 'corner' },
        { id: generateId(), x: maxX, y: minY, handleIn: { x: maxX - kx, y: minY }, handleOut: null, type: 'corner' },
        { id: generateId(), x: maxX, y: maxY - iry, handleIn: null, handleOut: { x: maxX - ikx, y: maxY - iry }, type: 'corner' },
      ],
    };
  }

  // Default: 'bl' — center at (minX, maxY), arc from (minX, minY) down-right to (maxX, maxY)
  if (!hollow) {
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: minX, y: maxY, type: 'corner' },
        { id: generateId(), x: minX, y: minY, handleIn: null, handleOut: { x: minX + kx, y: minY }, type: 'corner' },
        { id: generateId(), x: maxX, y: maxY, handleIn: { x: maxX, y: maxY - ky }, handleOut: null, type: 'corner' },
      ],
    };
  }
  return {
    id: generateId(),
    closed: true,
    nodes: [
      { id: generateId(), x: minX, y: maxY - iry, type: 'corner' },
      { id: generateId(), x: minX, y: minY, handleIn: null, handleOut: { x: minX + kx, y: minY }, type: 'corner' },
      { id: generateId(), x: maxX, y: maxY, handleIn: { x: maxX, y: maxY - ky }, handleOut: null, type: 'corner' },
      { id: generateId(), x: minX + irx, y: maxY, handleIn: null, handleOut: { x: minX + irx, y: maxY - iky }, type: 'corner' },
    ],
  };
}

/**
 * Create an Arch / U-shape / 門型・アーチ contour (solid dome or hollow U-arch)
 */
export function createArchContour(
  cx: number,
  cy: number,
  width: number,
  height: number,
  direction: 'up' | 'down' | 'left' | 'right' = 'up',
  hollow: boolean = false,
  thicknessRatio: number = 0.32
): PathContour {
  const minX = Math.round(cx - width / 2);
  const maxX = Math.round(cx + width / 2);
  const minY = Math.round(cy - height / 2);
  const maxY = Math.round(cy + height / 2);
  const w = Math.max(8, maxX - minX);
  const h = Math.max(8, maxY - minY);
  const ratio = Math.max(0.12, Math.min(0.46, thicknessRatio));

  if (direction === 'up' || direction === 'down') {
    const rx = w / 2;
    const ry = Math.min(h * 0.72, rx);
    const ox = Math.round(rx * KAPPA);
    const oy = Math.round(ry * KAPPA);
    const t = Math.max(2, Math.round(Math.min(w, h) * ratio));
    const irx = Math.max(2, rx - t);
    const iry = Math.max(2, Math.min(h - t - 2, ry - t));
    const iox = Math.round(irx * KAPPA);
    const ioy = Math.round(iry * KAPPA);

    if (direction === 'up') {
      const springY = Math.round(minY + ry);
      if (!hollow) {
        return {
          id: generateId(),
          closed: true,
          nodes: [
            { id: generateId(), x: minX, y: maxY, type: 'corner' },
            { id: generateId(), x: minX, y: springY, handleIn: null, handleOut: { x: minX, y: springY - oy }, type: 'corner' },
            { id: generateId(), x: Math.round(cx), y: minY, handleIn: { x: Math.round(cx - ox), y: minY }, handleOut: { x: Math.round(cx + ox), y: minY }, type: 'smooth' },
            { id: generateId(), x: maxX, y: springY, handleIn: { x: maxX, y: springY - oy }, handleOut: null, type: 'corner' },
            { id: generateId(), x: maxX, y: maxY, type: 'corner' },
          ],
        };
      }
      const innerSpringY = Math.min(maxY - 2, Math.round(minY + t + iry));
      return {
        id: generateId(),
        closed: true,
        nodes: [
          { id: generateId(), x: minX, y: maxY, type: 'corner' },
          { id: generateId(), x: minX, y: springY, handleIn: null, handleOut: { x: minX, y: springY - oy }, type: 'corner' },
          { id: generateId(), x: Math.round(cx), y: minY, handleIn: { x: Math.round(cx - ox), y: minY }, handleOut: { x: Math.round(cx + ox), y: minY }, type: 'smooth' },
          { id: generateId(), x: maxX, y: springY, handleIn: { x: maxX, y: springY - oy }, handleOut: null, type: 'corner' },
          { id: generateId(), x: maxX, y: maxY, type: 'corner' },
          { id: generateId(), x: Math.round(cx + irx), y: maxY, type: 'corner' },
          { id: generateId(), x: Math.round(cx + irx), y: innerSpringY, handleIn: null, handleOut: { x: Math.round(cx + irx), y: innerSpringY - ioy }, type: 'corner' },
          { id: generateId(), x: Math.round(cx), y: minY + t, handleIn: { x: Math.round(cx + iox), y: minY + t }, handleOut: { x: Math.round(cx - iox), y: minY + t }, type: 'smooth' },
          { id: generateId(), x: Math.round(cx - irx), y: innerSpringY, handleIn: { x: Math.round(cx - irx), y: innerSpringY - ioy }, handleOut: null, type: 'corner' },
          { id: generateId(), x: Math.round(cx - irx), y: maxY, type: 'corner' },
        ],
      };
    } else {
      // 'down' (U-shape)
      const springY = Math.round(maxY - ry);
      if (!hollow) {
        return {
          id: generateId(),
          closed: true,
          nodes: [
            { id: generateId(), x: minX, y: minY, type: 'corner' },
            { id: generateId(), x: maxX, y: minY, type: 'corner' },
            { id: generateId(), x: maxX, y: springY, handleIn: null, handleOut: { x: maxX, y: springY + oy }, type: 'corner' },
            { id: generateId(), x: Math.round(cx), y: maxY, handleIn: { x: Math.round(cx + ox), y: maxY }, handleOut: { x: Math.round(cx - ox), y: maxY }, type: 'smooth' },
            { id: generateId(), x: minX, y: springY, handleIn: { x: minX, y: springY + oy }, handleOut: null, type: 'corner' },
          ],
        };
      }
      const innerSpringY = Math.max(minY + 2, Math.round(maxY - t - iry));
      return {
        id: generateId(),
        closed: true,
        nodes: [
          { id: generateId(), x: minX, y: minY, type: 'corner' },
          { id: generateId(), x: Math.round(cx - irx), y: minY, type: 'corner' },
          { id: generateId(), x: Math.round(cx - irx), y: innerSpringY, handleIn: null, handleOut: { x: Math.round(cx - irx), y: innerSpringY + ioy }, type: 'corner' },
          { id: generateId(), x: Math.round(cx), y: maxY - t, handleIn: { x: Math.round(cx - iox), y: maxY - t }, handleOut: { x: Math.round(cx + iox), y: maxY - t }, type: 'smooth' },
          { id: generateId(), x: Math.round(cx + irx), y: innerSpringY, handleIn: { x: Math.round(cx + irx), y: innerSpringY + ioy }, handleOut: null, type: 'corner' },
          { id: generateId(), x: Math.round(cx + irx), y: minY, type: 'corner' },
          { id: generateId(), x: maxX, y: minY, type: 'corner' },
          { id: generateId(), x: maxX, y: springY, handleIn: null, handleOut: { x: maxX, y: springY + oy }, type: 'corner' },
          { id: generateId(), x: Math.round(cx), y: maxY, handleIn: { x: Math.round(cx + ox), y: maxY }, handleOut: { x: Math.round(cx - ox), y: maxY }, type: 'smooth' },
          { id: generateId(), x: minX, y: springY, handleIn: { x: minX, y: springY + oy }, handleOut: null, type: 'corner' },
        ],
      };
    }
  }

  // Horizontal arches: 'right' or 'left'
  const ry = h / 2;
  const rx = Math.min(w * 0.72, ry);
  const ox = Math.round(rx * KAPPA);
  const oy = Math.round(ry * KAPPA);
  const t = Math.max(2, Math.round(Math.min(w, h) * ratio));
  const iry = Math.max(2, ry - t);
  const irx = Math.max(2, Math.min(w - t - 2, rx - t));
  const iox = Math.round(irx * KAPPA);
  const ioy = Math.round(iry * KAPPA);

  if (direction === 'right') {
    const springX = Math.round(maxX - rx);
    if (!hollow) {
      return {
        id: generateId(),
        closed: true,
        nodes: [
          { id: generateId(), x: minX, y: minY, type: 'corner' },
          { id: generateId(), x: springX, y: minY, handleIn: null, handleOut: { x: springX + ox, y: minY }, type: 'corner' },
          { id: generateId(), x: maxX, y: Math.round(cy), handleIn: { x: maxX, y: Math.round(cy - oy) }, handleOut: { x: maxX, y: Math.round(cy + oy) }, type: 'smooth' },
          { id: generateId(), x: springX, y: maxY, handleIn: { x: springX + ox, y: maxY }, handleOut: null, type: 'corner' },
          { id: generateId(), x: minX, y: maxY, type: 'corner' },
        ],
      };
    }
    const innerSpringX = Math.max(minX + 2, Math.round(maxX - t - irx));
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: minX, y: minY, type: 'corner' },
        { id: generateId(), x: springX, y: minY, handleIn: null, handleOut: { x: springX + ox, y: minY }, type: 'corner' },
        { id: generateId(), x: maxX, y: Math.round(cy), handleIn: { x: maxX, y: Math.round(cy - oy) }, handleOut: { x: maxX, y: Math.round(cy + oy) }, type: 'smooth' },
        { id: generateId(), x: springX, y: maxY, handleIn: { x: springX + ox, y: maxY }, handleOut: null, type: 'corner' },
        { id: generateId(), x: minX, y: maxY, type: 'corner' },
        { id: generateId(), x: minX, y: Math.round(cy + iry), type: 'corner' },
        { id: generateId(), x: innerSpringX, y: Math.round(cy + iry), handleIn: null, handleOut: { x: innerSpringX + iox, y: Math.round(cy + iry) }, type: 'corner' },
        { id: generateId(), x: maxX - t, y: Math.round(cy), handleIn: { x: maxX - t, y: Math.round(cy + ioy) }, handleOut: { x: maxX - t, y: Math.round(cy - ioy) }, type: 'smooth' },
        { id: generateId(), x: innerSpringX, y: Math.round(cy - iry), handleIn: { x: innerSpringX + iox, y: Math.round(cy - iry) }, handleOut: null, type: 'corner' },
        { id: generateId(), x: minX, y: Math.round(cy - iry), type: 'corner' },
      ],
    };
  }

  // 'left'
  const springX = Math.round(minX + rx);
  if (!hollow) {
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: maxX, y: minY, type: 'corner' },
        { id: generateId(), x: maxX, y: maxY, type: 'corner' },
        { id: generateId(), x: springX, y: maxY, handleIn: null, handleOut: { x: springX - ox, y: maxY }, type: 'corner' },
        { id: generateId(), x: minX, y: Math.round(cy), handleIn: { x: minX, y: Math.round(cy + oy) }, handleOut: { x: minX, y: Math.round(cy - oy) }, type: 'smooth' },
        { id: generateId(), x: springX, y: minY, handleIn: { x: springX - ox, y: minY }, handleOut: null, type: 'corner' },
      ],
    };
  }
  const innerSpringX = Math.min(maxX - 2, Math.round(minX + t + irx));
  return {
    id: generateId(),
    closed: true,
    nodes: [
      { id: generateId(), x: maxX, y: minY, type: 'corner' },
      { id: generateId(), x: maxX, y: Math.round(cy - iry), type: 'corner' },
      { id: generateId(), x: innerSpringX, y: Math.round(cy - iry), handleIn: null, handleOut: { x: innerSpringX - iox, y: Math.round(cy - iry) }, type: 'corner' },
      { id: generateId(), x: minX + t, y: Math.round(cy), handleIn: { x: minX + t, y: Math.round(cy - ioy) }, handleOut: { x: minX + t, y: Math.round(cy + ioy) }, type: 'smooth' },
      { id: generateId(), x: innerSpringX, y: Math.round(cy + iry), handleIn: { x: innerSpringX - iox, y: Math.round(cy + iry) }, handleOut: null, type: 'corner' },
      { id: generateId(), x: maxX, y: Math.round(cy + iry), type: 'corner' },
      { id: generateId(), x: maxX, y: maxY, type: 'corner' },
      { id: generateId(), x: springX, y: maxY, handleIn: null, handleOut: { x: springX - ox, y: maxY }, type: 'corner' },
      { id: generateId(), x: minX, y: Math.round(cy), handleIn: { x: minX, y: Math.round(cy + oy) }, handleOut: { x: minX, y: Math.round(cy - oy) }, type: 'smooth' },
      { id: generateId(), x: springX, y: minY, handleIn: { x: springX - ox, y: minY }, handleOut: null, type: 'corner' },
    ],
  };
}

/**
 * Create a Teardrop / Droplet / 雫 contour (4-node cubic Bezier, CW in SVG y-down coords)
 */
export function createTeardropContour(
  cx: number,
  cy: number,
  width: number,
  height: number,
  direction: 'up' | 'down' | 'left' | 'right' = 'up'
): PathContour {
  const w2 = width / 2;
  const h2 = height / 2;
  const minX = cx - w2;
  const maxX = cx + w2;
  const minY = cy - h2;
  const maxY = cy + h2;

  if (direction === 'down') {
    const bellyY = cy - h2 * 0.28;
    const rx = w2;
    const topRy = bellyY - minY;
    const ox = rx * KAPPA;
    const oyTop = topRy * KAPPA;
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: Math.round(cx), y: Math.round(minY), handleIn: { x: Math.round(cx - ox), y: Math.round(minY) }, handleOut: { x: Math.round(cx + ox), y: Math.round(minY) }, type: 'symmetric' },
        { id: generateId(), x: Math.round(maxX), y: Math.round(bellyY), handleIn: { x: Math.round(maxX), y: Math.round(bellyY - oyTop) }, handleOut: { x: Math.round(maxX), y: Math.round(bellyY + h2 * 0.5) }, type: 'corner' },
        { id: generateId(), x: Math.round(cx), y: Math.round(maxY), handleIn: { x: Math.round(cx + w2 * 0.16), y: Math.round(maxY - h2 * 0.3) }, handleOut: { x: Math.round(cx - w2 * 0.16), y: Math.round(maxY - h2 * 0.3) }, type: 'corner' },
        { id: generateId(), x: Math.round(minX), y: Math.round(bellyY), handleIn: { x: Math.round(minX), y: Math.round(bellyY + h2 * 0.5) }, handleOut: { x: Math.round(minX), y: Math.round(bellyY - oyTop) }, type: 'corner' },
      ],
    };
  }
  if (direction === 'left') {
    const bellyX = cx + w2 * 0.28;
    const ry = h2;
    const rightRx = maxX - bellyX;
    const oy = ry * KAPPA;
    const oxRight = rightRx * KAPPA;
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: Math.round(minX), y: Math.round(cy), handleIn: { x: Math.round(minX + w2 * 0.3), y: Math.round(cy + h2 * 0.16) }, handleOut: { x: Math.round(minX + w2 * 0.3), y: Math.round(cy - h2 * 0.16) }, type: 'corner' },
        { id: generateId(), x: Math.round(bellyX), y: Math.round(minY), handleIn: { x: Math.round(bellyX - w2 * 0.5), y: Math.round(minY) }, handleOut: { x: Math.round(bellyX + oxRight), y: Math.round(minY) }, type: 'corner' },
        { id: generateId(), x: Math.round(maxX), y: Math.round(cy), handleIn: { x: Math.round(maxX), y: Math.round(cy - oy) }, handleOut: { x: Math.round(maxX), y: Math.round(cy + oy) }, type: 'symmetric' },
        { id: generateId(), x: Math.round(bellyX), y: Math.round(maxY), handleIn: { x: Math.round(bellyX + oxRight), y: Math.round(maxY) }, handleOut: { x: Math.round(bellyX - w2 * 0.5), y: Math.round(maxY) }, type: 'corner' },
      ],
    };
  }
  if (direction === 'right') {
    const bellyX = cx - w2 * 0.28;
    const ry = h2;
    const leftRx = bellyX - minX;
    const oy = ry * KAPPA;
    const oxLeft = leftRx * KAPPA;
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: Math.round(minX), y: Math.round(cy), handleIn: { x: Math.round(minX), y: Math.round(cy + oy) }, handleOut: { x: Math.round(minX), y: Math.round(cy - oy) }, type: 'symmetric' },
        { id: generateId(), x: Math.round(bellyX), y: Math.round(minY), handleIn: { x: Math.round(bellyX - oxLeft), y: Math.round(minY) }, handleOut: { x: Math.round(bellyX + w2 * 0.5), y: Math.round(minY) }, type: 'corner' },
        { id: generateId(), x: Math.round(maxX), y: Math.round(cy), handleIn: { x: Math.round(maxX - w2 * 0.3), y: Math.round(cy - h2 * 0.16) }, handleOut: { x: Math.round(maxX - w2 * 0.3), y: Math.round(cy + h2 * 0.16) }, type: 'corner' },
        { id: generateId(), x: Math.round(bellyX), y: Math.round(maxY), handleIn: { x: Math.round(bellyX + w2 * 0.5), y: Math.round(maxY) }, handleOut: { x: Math.round(bellyX - oxLeft), y: Math.round(maxY) }, type: 'corner' },
      ],
    };
  }
  // Default: 'up' (tip at top, round belly at bottom)
  const bellyY = cy + h2 * 0.28;
  const rx = w2;
  const botRy = maxY - bellyY;
  const ox = rx * KAPPA;
  const oyBot = botRy * KAPPA;
  return {
    id: generateId(),
    closed: true,
    nodes: [
      { id: generateId(), x: Math.round(cx), y: Math.round(minY), handleIn: { x: Math.round(cx - w2 * 0.16), y: Math.round(minY + h2 * 0.3) }, handleOut: { x: Math.round(cx + w2 * 0.16), y: Math.round(minY + h2 * 0.3) }, type: 'corner' },
      { id: generateId(), x: Math.round(maxX), y: Math.round(bellyY), handleIn: { x: Math.round(maxX), y: Math.round(bellyY - h2 * 0.5) }, handleOut: { x: Math.round(maxX), y: Math.round(bellyY + oyBot) }, type: 'corner' },
      { id: generateId(), x: Math.round(cx), y: Math.round(maxY), handleIn: { x: Math.round(cx + ox), y: Math.round(maxY) }, handleOut: { x: Math.round(cx - ox), y: Math.round(maxY) }, type: 'symmetric' },
      { id: generateId(), x: Math.round(minX), y: Math.round(bellyY), handleIn: { x: Math.round(minX), y: Math.round(bellyY + oyBot) }, handleOut: { x: Math.round(minX), y: Math.round(bellyY - h2 * 0.5) }, type: 'corner' },
    ],
  };
}

/**
 * Create an Arrow / 矢印 contour (7 nodes, CW in SVG y-down coords)
 */
export function createArrowContour(
  cx: number,
  cy: number,
  width: number,
  height: number,
  direction: 'right' | 'left' | 'up' | 'down' = 'right',
  shaftRatio: number = 0.38,
  headRatio: number = 0.42
): PathContour {
  const minX = cx - width / 2;
  const maxX = cx + width / 2;
  const minY = cy - height / 2;
  const maxY = cy + height / 2;
  const sRatio = Math.max(0.14, Math.min(0.75, shaftRatio));
  const hRatio = Math.max(0.18, Math.min(0.78, headRatio));

  if (direction === 'left') {
    const headEndX = minX + width * hRatio;
    const sh2 = (height * sRatio) / 2;
    return cornerContour([
      { x: minX, y: cy },
      { x: headEndX, y: minY },
      { x: headEndX, y: cy - sh2 },
      { x: maxX, y: cy - sh2 },
      { x: maxX, y: cy + sh2 },
      { x: headEndX, y: cy + sh2 },
      { x: headEndX, y: maxY },
    ]);
  }
  if (direction === 'up') {
    const headEndY = minY + height * hRatio;
    const sw2 = (width * sRatio) / 2;
    return cornerContour([
      { x: cx, y: minY },
      { x: maxX, y: headEndY },
      { x: cx + sw2, y: headEndY },
      { x: cx + sw2, y: maxY },
      { x: cx - sw2, y: maxY },
      { x: cx - sw2, y: headEndY },
      { x: minX, y: headEndY },
    ]);
  }
  if (direction === 'down') {
    const headStartY = maxY - height * hRatio;
    const sw2 = (width * sRatio) / 2;
    return cornerContour([
      { x: cx - sw2, y: minY },
      { x: cx + sw2, y: minY },
      { x: cx + sw2, y: headStartY },
      { x: maxX, y: headStartY },
      { x: cx, y: maxY },
      { x: minX, y: headStartY },
      { x: cx - sw2, y: headStartY },
    ]);
  }
  // Default: 'right'
  const headStartX = maxX - width * hRatio;
  const sh2 = (height * sRatio) / 2;
  return cornerContour([
    { x: minX, y: cy - sh2 },
    { x: headStartX, y: cy - sh2 },
    { x: headStartX, y: minY },
    { x: maxX, y: cy },
    { x: headStartX, y: maxY },
    { x: headStartX, y: cy + sh2 },
    { x: minX, y: cy + sh2 },
  ]);
}

/**
 * Create a Chevron / 山型・矢羽根 contour (6 nodes, CW in SVG y-down coords)
 */
export function createChevronContour(
  cx: number,
  cy: number,
  width: number,
  height: number,
  direction: 'right' | 'left' | 'up' | 'down' = 'right',
  thicknessRatio: number = 0.34
): PathContour {
  const minX = cx - width / 2;
  const maxX = cx + width / 2;
  const minY = cy - height / 2;
  const maxY = cy + height / 2;
  const ratio = Math.max(0.15, Math.min(0.6, thicknessRatio));

  if (direction === 'left') {
    const arm = Math.max(4, width * ratio);
    const foldX = Math.min(maxX - 2, minX + arm);
    return cornerContour([
      { x: maxX - arm, y: minY },
      { x: maxX, y: minY },
      { x: foldX, y: cy },
      { x: maxX, y: maxY },
      { x: maxX - arm, y: maxY },
      { x: minX, y: cy },
    ]);
  }
  if (direction === 'up') {
    const arm = Math.max(4, height * ratio);
    const foldY = Math.min(maxY - 2, minY + arm);
    return cornerContour([
      { x: cx, y: minY },
      { x: maxX, y: maxY - arm },
      { x: maxX, y: maxY },
      { x: cx, y: foldY },
      { x: minX, y: maxY },
      { x: minX, y: maxY - arm },
    ]);
  }
  if (direction === 'down') {
    const arm = Math.max(4, height * ratio);
    const foldY = Math.max(minY + 2, maxY - arm);
    return cornerContour([
      { x: minX, y: minY },
      { x: cx, y: foldY },
      { x: maxX, y: minY },
      { x: maxX, y: minY + arm },
      { x: cx, y: maxY },
      { x: minX, y: minY + arm },
    ]);
  }
  // Default: 'right'
  const arm = Math.max(4, width * ratio);
  const foldX = Math.max(minX + 2, maxX - arm);
  return cornerContour([
    { x: minX, y: minY },
    { x: minX + arm, y: minY },
    { x: maxX, y: cy },
    { x: minX + arm, y: maxY },
    { x: minX, y: maxY },
    { x: foldX, y: cy },
  ]);
}

/**
 * Create a Scalloped Flower / 花形 contour (CW in SVG y-down coords)
 */
export function createFlowerContour(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRatio: number = 0.56,
  petals: number = 6
): PathContour {
  const safePetals = Math.max(4, Math.min(12, Math.round(petals)));
  const safeInnerRatio = Math.max(0.3, Math.min(0.85, innerRatio));
  const inR = outerRadius * safeInnerRatio;
  const nodes: BezierNode[] = [];
  const stepAngle = (Math.PI * 2) / safePetals;
  const petalHandleSpan = outerRadius * Math.sin(stepAngle / 2) * 0.72;

  for (let i = 0; i < safePetals; i++) {
    const tipAngle = -Math.PI / 2 + i * stepAngle;
    const valleyAngle = tipAngle + stepAngle / 2;

    // Outer rounded petal peak
    const tx = Math.round(cx + outerRadius * Math.cos(tipAngle));
    const ty = Math.round(cy + outerRadius * Math.sin(tipAngle));
    const tangent = tipAngle + Math.PI / 2;
    const hx = Math.round(petalHandleSpan * Math.cos(tangent));
    const hy = Math.round(petalHandleSpan * Math.sin(tangent));
    nodes.push({
      id: generateId(),
      x: tx,
      y: ty,
      handleIn: { x: tx - hx, y: ty - hy },
      handleOut: { x: tx + hx, y: ty + hy },
      type: 'smooth',
    });

    // Inner cusp valley
    const vx = Math.round(cx + inR * Math.cos(valleyAngle));
    const vy = Math.round(cy + inR * Math.sin(valleyAngle));
    nodes.push({
      id: generateId(),
      x: vx,
      y: vy,
      type: 'corner',
    });
  }

  return {
    id: generateId(),
    closed: true,
    nodes,
  };
}
