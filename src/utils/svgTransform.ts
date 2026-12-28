import type { PathContour, Point } from '../types';
import { transformContours } from './pathUtils';

/** SVG 2D matrix [a, b, c, d, e, f]: x' = a*x + c*y + e, y' = b*x + d*y + f. */
export type SvgMatrix = [number, number, number, number, number, number];

export const IDENTITY_MATRIX: SvgMatrix = [1, 0, 0, 1, 0, 0];

/**
 * Parse a whitespace/comma-separated list of SVG numbers (including exponents).
 */
export function parseSvgNumbers(str: string): number[] {
  if (!str) return [];
  const matches = str.match(/[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g);
  return matches ? matches.map(Number) : [];
}

export function multiplyMatrices(m1: SvgMatrix, m2: SvgMatrix): SvgMatrix {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

function isFiniteMatrix(m: SvgMatrix): boolean {
  return m.every((v) => Number.isFinite(v));
}

function applyMatrixToPoint(m: SvgMatrix, p: Point): Point {
  const [a, b, c, d, e, f] = m;
  return { x: a * p.x + c * p.y + e, y: b * p.x + d * p.y + f };
}

/**
 * Parses an SVG transform attribute into a single matrix.
 * Functions are applied left to right, per the SVG specification:
 * transform="translate(100,0) scale(2)" scales first, then translates.
 * Returns null when the attribute contains a non-finite number.
 * Unknown functions are reported through `warnings` and ignored.
 */
export function parseSvgTransform(
  transformStr: string | null | undefined,
  warnings?: string[]
): SvgMatrix | null {
  if (!transformStr) return [...IDENTITY_MATRIX] as SvgMatrix;
  const fnRegex = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  const known = new Set(['matrix', 'translate', 'scale', 'rotate', 'skewX', 'skewY']);
  const unknownReported = new Set<string>();
  let result: SvgMatrix = [...IDENTITY_MATRIX] as SvgMatrix;
  let match: RegExpExecArray | null;
  while ((match = fnRegex.exec(transformStr)) !== null) {
    const name = match[1];
    const args = parseSvgNumbers(match[2]);
    if (!known.has(name)) {
      if (warnings && !unknownReported.has(name)) {
        unknownReported.add(name);
        warnings.push(`未対応の transform 関数 "${name}" を無視しました。`);
      }
      continue;
    }
    if (args.some((v) => !Number.isFinite(v))) return null;
    let m: SvgMatrix | null = null;
    switch (name) {
      case 'matrix': {
        if (args.length >= 6) {
          m = [args[0], args[1], args[2], args[3], args[4], args[5]];
        }
        break;
      }
      case 'translate': {
        const tx = args[0] ?? 0;
        const ty = args.length >= 2 ? args[1] : 0;
        m = [1, 0, 0, 1, tx, ty];
        break;
      }
      case 'scale': {
        const sx = args[0] ?? 1;
        const sy = args.length >= 2 ? args[1] : sx;
        m = [sx, 0, 0, sy, 0, 0];
        break;
      }
      case 'rotate': {
        const angle = ((args[0] ?? 0) * Math.PI) / 180;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const rot: SvgMatrix = [cos, sin, -sin, cos, 0, 0];
        if (args.length >= 3) {
          const cx = args[1];
          const cy = args[2];
          // T(cx, cy) * R * T(-cx, -cy)
          m = multiplyMatrices(
            [1, 0, 0, 1, cx, cy],
            multiplyMatrices(rot, [1, 0, 0, 1, -cx, -cy])
          );
        } else {
          m = rot;
        }
        break;
      }
      case 'skewX': {
        const angle = ((args[0] ?? 0) * Math.PI) / 180;
        m = [1, 0, Math.tan(angle), 1, 0, 0];
        break;
      }
      case 'skewY': {
        const angle = ((args[0] ?? 0) * Math.PI) / 180;
        m = [1, Math.tan(angle), 0, 1, 0, 0];
        break;
      }
    }
    if (m) {
      if (!isFiniteMatrix(m)) return null;
      result = multiplyMatrices(result, m);
    }
  }
  return result;
}

function isIdentityMatrix(m: SvgMatrix): boolean {
  return (
    m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1 && m[4] === 0 && m[5] === 0
  );
}

export function applyMatrixToContours(contours: PathContour[], m: SvgMatrix): PathContour[] {
  if (isIdentityMatrix(m)) return contours;
  return transformContours(contours, (p) => applyMatrixToPoint(m, p));
}

/**
 * Combined transform of an element and its ancestors, from the outermost
 * ancestor down to the element itself. Stops before `stopExclusive`
 * (used for <use> targets so the outer <svg> transform is not applied twice).
 */
export function getElementTransformMatrix(
  el: Element,
  stopExclusive?: Element | null,
  warnings?: string[]
): SvgMatrix | null {
  const chain: Element[] = [];
  let current: Element | null = el;
  while (current && current !== stopExclusive) {
    chain.unshift(current);
    current = current.parentElement;
  }
  let result: SvgMatrix = [...IDENTITY_MATRIX] as SvgMatrix;
  for (const node of chain) {
    const m = parseSvgTransform(node.getAttribute('transform'), warnings);
    if (m === null) return null;
    result = multiplyMatrices(result, m);
  }
  return result;
}
