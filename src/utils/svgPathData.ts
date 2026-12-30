import { BezierNode, PathContour, Point } from '../types';
import { generateId } from './pathUtils';
import { parseSvgNumbers as parseNumbers } from './svgTransform';

/**
 * Parses standard SVG `d` attribute into PathContour[]
 * Supports M, m, L, l, H, h, V, v, C, c, S, s, Q, q, T, t, A, a, Z, z
 */
export function parseSvgPathData(d: string, warnings?: string[]): PathContour[] {
  const contours: PathContour[] = [];
  const commandRegex = /([a-df-z])([^a-df-z]*)/gi;
  let match: RegExpExecArray | null;

  let currentPos: Point = { x: 0, y: 0 };
  let startPos: Point = { x: 0, y: 0 };
  let currentContour: PathContour | null = null;
  let prevControlPoint: Point | null = null;
  let prevCommand: string | null = null;
  let hasMove = false;
  let warnedNoMove = false;

  /** Pushes a contour only when it has more than one node. */
  const pushContour = (contour: PathContour | null) => {
    if (contour && contour.nodes.length > 1) {
      contours.push(contour);
    }
  };

  const ensureContour = () => {
    if (!currentContour) {
      if (!hasMove && !warnedNoMove) {
        warnedNoMove = true;
        warnings?.push(
          'Mコマンドなしで始まるパスがあります。最初の座標から輪郭を開始しました。'
        );
      }
      currentContour = {
        id: generateId(),
        closed: false,
        // After a previous subpath (M or Z) the current point is the subpath
        // start, so seed with it. Without any M, start empty instead of
        // creating a node at the origin (0, 0).
        nodes: hasMove
          ? [{ id: generateId(), x: currentPos.x, y: currentPos.y, type: 'corner' }]
          : [],
      };
    }
  };

  while ((match = commandRegex.exec(d)) !== null) {
    const cmd = match[1];
    const isRelative = cmd === cmd.toLowerCase();
    const upperCmd = cmd.toUpperCase();
    const args =
      upperCmd === 'A' ? parseArcArgs(match[2]) : parseNumbers(match[2]);
    if (args.some((v) => !Number.isFinite(v))) {
      throw new Error(
        'SVGパスに非有限の数値（Infinity / NaN）が含まれています。'
      );
    }
    let argIdx = 0;

    switch (upperCmd) {
      case 'M': {
        // Move to
        pushContour(currentContour);
        currentContour = null;
        if (args.length >= 2) {
          const x = isRelative ? currentPos.x + args[0] : args[0];
          const y = isRelative ? currentPos.y + args[1] : args[1];
          currentPos = { x, y };
          startPos = { x, y };
          currentContour = {
            id: generateId(),
            closed: false,
            nodes: [{ id: generateId(), x, y, type: 'corner' }],
          };
          prevControlPoint = null;
          hasMove = true;
          argIdx = 2;

          // Subsequent coordinates are implicit L / l
          while (argIdx + 1 < args.length) {
            const lx = isRelative ? currentPos.x + args[argIdx++] : args[argIdx++];
            const ly = isRelative ? currentPos.y + args[argIdx++] : args[argIdx++];
            currentContour.nodes.push({ id: generateId(), x: lx, y: ly, type: 'corner' });
            currentPos = { x: lx, y: ly };
          }
        }
        prevCommand = 'M';
        break;
      }

      case 'L': {
        // Line to
        ensureContour();
        while (argIdx + 1 < args.length) {
          const x = isRelative ? currentPos.x + args[argIdx++] : args[argIdx++];
          const y = isRelative ? currentPos.y + args[argIdx++] : args[argIdx++];
          currentContour!.nodes.push({ id: generateId(), x, y, type: 'corner' });
          currentPos = { x, y };
          prevControlPoint = null;
          prevCommand = 'L';
        }
        break;
      }

      case 'H': {
        // Horizontal Line to
        ensureContour();
        while (argIdx < args.length) {
          const x = isRelative ? currentPos.x + args[argIdx++] : args[argIdx++];
          currentContour!.nodes.push({
            id: generateId(),
            x,
            y: currentPos.y,
            type: 'corner',
          });
          currentPos = { x, y: currentPos.y };
          prevControlPoint = null;
          prevCommand = 'H';
        }
        break;
      }

      case 'V': {
        // Vertical Line to
        ensureContour();
        while (argIdx < args.length) {
          const y = isRelative ? currentPos.y + args[argIdx++] : args[argIdx++];
          currentContour!.nodes.push({
            id: generateId(),
            x: currentPos.x,
            y,
            type: 'corner',
          });
          currentPos = { x: currentPos.x, y };
          prevControlPoint = null;
          prevCommand = 'V';
        }
        break;
      }

      case 'C': {
        // Cubic Bezier curve
        ensureContour();
        while (argIdx + 5 < args.length) {
          const cp1x = isRelative ? currentPos.x + args[argIdx++] : args[argIdx++];
          const cp1y = isRelative ? currentPos.y + args[argIdx++] : args[argIdx++];
          const cp2x = isRelative ? currentPos.x + args[argIdx++] : args[argIdx++];
          const cp2y = isRelative ? currentPos.y + args[argIdx++] : args[argIdx++];
          const x = isRelative ? currentPos.x + args[argIdx++] : args[argIdx++];
          const y = isRelative ? currentPos.y + args[argIdx++] : args[argIdx++];

          const lastNode = currentContour!.nodes[currentContour!.nodes.length - 1];
          if (lastNode) {
            lastNode.handleOut = { x: cp1x, y: cp1y };
          }

          const newNode: BezierNode = {
            id: generateId(),
            x,
            y,
            type: 'smooth',
            handleIn: { x: cp2x, y: cp2y },
          };
          currentContour!.nodes.push(newNode);

          prevControlPoint = { x: cp2x, y: cp2y };
          currentPos = { x, y };
          prevCommand = 'C';
        }
        break;
      }

      case 'S': {
        // Smooth Cubic Bezier: reflect only after C or S.
        ensureContour();
        while (argIdx + 3 < args.length) {
          let cp1x = currentPos.x;
          let cp1y = currentPos.y;
          if ((prevCommand === 'C' || prevCommand === 'S') && prevControlPoint) {
            cp1x = 2 * currentPos.x - prevControlPoint.x;
            cp1y = 2 * currentPos.y - prevControlPoint.y;
          }

          const cp2x = isRelative ? currentPos.x + args[argIdx++] : args[argIdx++];
          const cp2y = isRelative ? currentPos.y + args[argIdx++] : args[argIdx++];
          const x = isRelative ? currentPos.x + args[argIdx++] : args[argIdx++];
          const y = isRelative ? currentPos.y + args[argIdx++] : args[argIdx++];

          const lastNode = currentContour!.nodes[currentContour!.nodes.length - 1];
          if (lastNode) {
            lastNode.handleOut = { x: cp1x, y: cp1y };
          }

          const newNode: BezierNode = {
            id: generateId(),
            x,
            y,
            type: 'smooth',
            handleIn: { x: cp2x, y: cp2y },
          };
          currentContour!.nodes.push(newNode);

          prevControlPoint = { x: cp2x, y: cp2y };
          currentPos = { x, y };
          prevCommand = 'S';
        }
        break;
      }

      case 'Q': {
        // Quadratic Bezier -> Elevate to Cubic Bezier
        ensureContour();
        while (argIdx + 3 < args.length) {
          const qpx = isRelative ? currentPos.x + args[argIdx++] : args[argIdx++];
          const qpy = isRelative ? currentPos.y + args[argIdx++] : args[argIdx++];
          const x = isRelative ? currentPos.x + args[argIdx++] : args[argIdx++];
          const y = isRelative ? currentPos.y + args[argIdx++] : args[argIdx++];

          // Elevate Quadratic (p0, qp, p1) to Cubic (cp1, cp2)
          const cp1x = currentPos.x + (2 / 3) * (qpx - currentPos.x);
          const cp1y = currentPos.y + (2 / 3) * (qpy - currentPos.y);
          const cp2x = x + (2 / 3) * (qpx - x);
          const cp2y = y + (2 / 3) * (qpy - y);

          const lastNode = currentContour!.nodes[currentContour!.nodes.length - 1];
          if (lastNode) {
            lastNode.handleOut = { x: cp1x, y: cp1y };
          }

          const newNode: BezierNode = {
            id: generateId(),
            x,
            y,
            type: 'smooth',
            handleIn: { x: cp2x, y: cp2y },
          };
          currentContour!.nodes.push(newNode);

          prevControlPoint = { x: qpx, y: qpy };
          currentPos = { x, y };
          prevCommand = 'Q';
        }
        break;
      }

      case 'T': {
        // Smooth Quadratic Bezier -> Elevate to Cubic Bezier.
        // Reflect only after Q or T.
        ensureContour();
        while (argIdx + 1 < args.length) {
          let qpx = currentPos.x;
          let qpy = currentPos.y;
          if ((prevCommand === 'Q' || prevCommand === 'T') && prevControlPoint) {
            qpx = 2 * currentPos.x - prevControlPoint.x;
            qpy = 2 * currentPos.y - prevControlPoint.y;
          }

          const x = isRelative ? currentPos.x + args[argIdx++] : args[argIdx++];
          const y = isRelative ? currentPos.y + args[argIdx++] : args[argIdx++];

          const cp1x = currentPos.x + (2 / 3) * (qpx - currentPos.x);
          const cp1y = currentPos.y + (2 / 3) * (qpy - currentPos.y);
          const cp2x = x + (2 / 3) * (qpx - x);
          const cp2y = y + (2 / 3) * (qpy - y);

          const lastNode = currentContour!.nodes[currentContour!.nodes.length - 1];
          if (lastNode) {
            lastNode.handleOut = { x: cp1x, y: cp1y };
          }

          const newNode: BezierNode = {
            id: generateId(),
            x,
            y,
            type: 'smooth',
            handleIn: { x: cp2x, y: cp2y },
          };
          currentContour!.nodes.push(newNode);

          prevControlPoint = { x: qpx, y: qpy };
          currentPos = { x, y };
          prevCommand = 'T';
        }
        break;
      }

      case 'A': {
        // Elliptical Arc -> Convert to Cubic Bezier segments
        ensureContour();
        while (argIdx + 6 < args.length) {
          const rx = args[argIdx++];
          const ry = args[argIdx++];
          const angle = args[argIdx++];
          const largeArcFlag = Boolean(args[argIdx++]);
          const sweepFlag = Boolean(args[argIdx++]);
          const endX = isRelative ? currentPos.x + args[argIdx++] : args[argIdx++];
          const endY = isRelative ? currentPos.y + args[argIdx++] : args[argIdx++];

          const segments = arcToBeziers(
            currentPos.x,
            currentPos.y,
            rx,
            ry,
            angle,
            largeArcFlag,
            sweepFlag,
            endX,
            endY
          );

          for (const seg of segments) {
            const lastNode = currentContour!.nodes[currentContour!.nodes.length - 1];
            if (lastNode) {
              lastNode.handleOut = { x: seg.cp1.x, y: seg.cp1.y };
            }
            const newNode: BezierNode = {
              id: generateId(),
              x: seg.end.x,
              y: seg.end.y,
              type: 'smooth',
              handleIn: { x: seg.cp2.x, y: seg.cp2.y },
            };
            currentContour!.nodes.push(newNode);
          }

          currentPos = { x: endX, y: endY };
          prevControlPoint = null;
          prevCommand = 'A';
        }
        break;
      }

      case 'Z': {
        // Close Path. Endpoint merging is done after fitting, in fitted
        // units, by mergeClosedContourEndpoints.
        if (currentContour) {
          currentContour.closed = true;
          pushContour(currentContour);
          currentContour = null;
        }
        currentPos = { ...startPos };
        prevControlPoint = null;
        prevCommand = 'Z';
        break;
      }
    }
  }

  pushContour(currentContour);

  return contours;
}

/**
 * Parses arc (A) arguments. The large-arc and sweep flags are single
 * characters (0 or 1) and may be joined to the following number without a
 * separator (for example "A 30 50 0 01162.55 162.45"), so they are read one
 * character at a time instead of splitting on numbers.
 */
function parseArcArgs(argStr: string): number[] {
  const values: number[] = [];
  let i = 0;
  const n = argStr.length;
  const numberRegex = /[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/y;
  const skipSeparators = () => {
    while (i < n) {
      const ch = argStr[i];
      if (ch === ' ' || ch === ',' || ch === '\t' || ch === '\n' || ch === '\r') {
        i++;
      } else {
        break;
      }
    }
  };
  const readNumber = (): number | null => {
    skipSeparators();
    numberRegex.lastIndex = i;
    const m = numberRegex.exec(argStr);
    if (!m) return null;
    i = numberRegex.lastIndex;
    return Number(m[0]);
  };
  const readFlag = (): number | null => {
    skipSeparators();
    if (i < n && (argStr[i] === '0' || argStr[i] === '1')) {
      const v = argStr[i] === '1' ? 1 : 0;
      i++;
      return v;
    }
    return null;
  };
  while (true) {
    skipSeparators();
    if (i >= n) break;
    const rx = readNumber();
    if (rx === null) break;
    const ry = readNumber();
    if (ry === null) break;
    const rot = readNumber();
    if (rot === null) break;
    const large = readFlag();
    if (large === null) break;
    const sweep = readFlag();
    if (sweep === null) break;
    const x = readNumber();
    if (x === null) break;
    const y = readNumber();
    if (y === null) break;
    values.push(rx, ry, rot, large, sweep, x, y);
  }
  return values;
}

export function createRectContourDirect(
  x: number,
  y: number,
  w: number,
  h: number,
  rx = 0,
  ry = 0
): PathContour {
  if (rx <= 0 || ry <= 0) {
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x, y, type: 'corner' },
        { id: generateId(), x: x + w, y, type: 'corner' },
        { id: generateId(), x: x + w, y: y + h, type: 'corner' },
        { id: generateId(), x, y: y + h, type: 'corner' },
      ],
    };
  }
  const k = 0.5522847498;
  const kx = rx * k;
  const ky = ry * k;
  return {
    id: generateId(),
    closed: true,
    nodes: [
      {
        id: generateId(),
        x: x + rx,
        y,
        type: 'corner',
        handleIn: { x: x + rx - kx, y },
      },
      {
        id: generateId(),
        x: x + w - rx,
        y,
        type: 'corner',
        handleOut: { x: x + w - rx + kx, y },
      },
      {
        id: generateId(),
        x: x + w,
        y: y + ry,
        type: 'corner',
        handleIn: { x: x + w, y: y + ry - ky },
      },
      {
        id: generateId(),
        x: x + w,
        y: y + h - ry,
        type: 'corner',
        handleOut: { x: x + w, y: y + h - ry + ky },
      },
      {
        id: generateId(),
        x: x + w - rx,
        y: y + h,
        type: 'corner',
        handleIn: { x: x + w - rx + kx, y: y + h },
      },
      {
        id: generateId(),
        x: x + rx,
        y: y + h,
        type: 'corner',
        handleOut: { x: x + rx - kx, y: y + h },
      },
      {
        id: generateId(),
        x,
        y: y + h - ry,
        type: 'corner',
        handleIn: { x, y: y + h - ry + ky },
      },
      {
        id: generateId(),
        x,
        y: y + ry,
        type: 'corner',
        handleOut: { x, y: y + ry - ky },
      },
    ],
  };
}

export function createEllipseContourDirect(cx: number, cy: number, rx: number, ry: number): PathContour {
  const kx = rx * 0.5522847498;
  const ky = ry * 0.5522847498;
  return {
    id: generateId(),
    closed: true,
    nodes: [
      {
        id: generateId(),
        x: cx,
        y: cy - ry,
        type: 'smooth',
        handleIn: { x: cx - kx, y: cy - ry },
        handleOut: { x: cx + kx, y: cy - ry },
      },
      {
        id: generateId(),
        x: cx + rx,
        y: cy,
        type: 'smooth',
        handleIn: { x: cx + rx, y: cy - ky },
        handleOut: { x: cx + rx, y: cy + ky },
      },
      {
        id: generateId(),
        x: cx,
        y: cy + ry,
        type: 'smooth',
        handleIn: { x: cx + kx, y: cy + ry },
        handleOut: { x: cx - kx, y: cy + ry },
      },
      {
        id: generateId(),
        x: cx - rx,
        y: cy,
        type: 'smooth',
        handleIn: { x: cx - rx, y: cy + ky },
        handleOut: { x: cx - rx, y: cy - ky },
      },
    ],
  };
}

interface BezierArcSegment {
  cp1: Point;
  cp2: Point;
  end: Point;
}

function arcToBeziers(
  x1: number,
  y1: number,
  rx: number,
  ry: number,
  angleDeg: number,
  largeArcFlag: boolean,
  sweepFlag: boolean,
  x2: number,
  y2: number
): BezierArcSegment[] {
  if (x1 === x2 && y1 === y2) return [];

  let radX = Math.abs(rx);
  let radY = Math.abs(ry);
  if (radX === 0 || radY === 0) {
    return [{
      cp1: { x: x1, y: y1 },
      cp2: { x: x2, y: y2 },
      end: { x: x2, y: y2 },
    }];
  }

  const phi = (angleDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);

  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cosPhi * dx + sinPhi * dy;
  const y1p = -sinPhi * dx + cosPhi * dy;

  const lambda = (x1p * x1p) / (radX * radX) + (y1p * y1p) / (radY * radY);
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    radX *= s;
    radY *= s;
  }

  const rxSq = radX * radX;
  const rySq = radY * radY;
  const x1pSq = x1p * x1p;
  const y1pSq = y1p * y1p;

  const num = rxSq * rySq - rxSq * y1pSq - rySq * x1pSq;
  const denom = rxSq * y1pSq + rySq * x1pSq;
  let factor = 0;
  if (denom > 0 && num > 0) {
    factor = Math.sqrt(num / denom);
  }
  if (largeArcFlag === sweepFlag) {
    factor = -factor;
  }

  const cxp = factor * ((radX * y1p) / radY);
  const cyp = factor * (-(radY * x1p) / radX);

  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

  const v1x = (x1p - cxp) / radX;
  const v1y = (y1p - cyp) / radY;
  const v2x = (-x1p - cxp) / radX;
  const v2y = (-y1p - cyp) / radY;

  const vectorAngle = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const len = Math.sqrt(ux * ux + uy * uy) * Math.sqrt(vx * vx + vy * vy);
    let a = Math.acos(Math.max(-1, Math.min(1, dot / (len || 1))));
    if (ux * vy - uy * vx < 0) a = -a;
    return a;
  };

  const theta1 = vectorAngle(1, 0, v1x, v1y);
  let dTheta = vectorAngle(v1x, v1y, v2x, v2y);

  if (!sweepFlag && dTheta > 0) {
    dTheta -= 2 * Math.PI;
  } else if (sweepFlag && dTheta < 0) {
    dTheta += 2 * Math.PI;
  }

  const segments = Math.max(1, Math.ceil(Math.abs(dTheta) / (Math.PI / 2)));
  const segDelta = dTheta / segments;
  const result: BezierArcSegment[] = [];

  for (let i = 0; i < segments; i++) {
    const startAng = theta1 + i * segDelta;
    const endAng = startAng + segDelta;
    const halfDelta = segDelta / 2;
    const alpha = (Math.sin(segDelta) * (Math.sqrt(4 + 3 * Math.tan(halfDelta) * Math.tan(halfDelta)) - 1)) / 3;

    const cosS = Math.cos(startAng);
    const sinS = Math.sin(startAng);
    const cosE = Math.cos(endAng);
    const sinE = Math.sin(endAng);

    const ep1x = cosPhi * radX * cosS - sinPhi * radY * sinS + cx;
    const ep1y = sinPhi * radX * cosS + cosPhi * radY * sinS + cy;
    const ep2x = cosPhi * radX * cosE - sinPhi * radY * sinE + cx;
    const ep2y = sinPhi * radX * cosE + cosPhi * radY * sinE + cy;

    const dxS = -cosPhi * radX * sinS - sinPhi * radY * cosS;
    const dyS = -sinPhi * radX * sinS + cosPhi * radY * cosS;
    const dxE = -cosPhi * radX * sinE - sinPhi * radY * cosE;
    const dyE = -sinPhi * radX * sinE + cosPhi * radY * cosE;

    result.push({
      cp1: { x: Math.round((ep1x + alpha * dxS) * 100) / 100, y: Math.round((ep1y + alpha * dyS) * 100) / 100 },
      cp2: { x: Math.round((ep2x - alpha * dxE) * 100) / 100, y: Math.round((ep2y - alpha * dyE) * 100) / 100 },
      end: { x: Math.round(ep2x * 100) / 100, y: Math.round(ep2y * 100) / 100 },
    });
  }

  return result;
}
