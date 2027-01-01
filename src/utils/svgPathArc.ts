import { Point } from '../types';

/**
 * Parses arc (A) arguments. The large-arc and sweep flags are single
 * characters (0 or 1) and may be joined to the following number without a
 * separator (for example "A 30 50 0 01162.55 162.45"), so they are read one
 * character at a time instead of splitting on numbers.
 */
export function parseArcArgs(argStr: string): number[] {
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

export interface BezierArcSegment {
  cp1: Point;
  cp2: Point;
  end: Point;
}

export function arcToBeziers(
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
