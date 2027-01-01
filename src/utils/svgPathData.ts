import { BezierNode, PathContour, Point } from '../types';
import { generateId } from './pathUtils';
import { parseSvgNumbers as parseNumbers } from './svgTransform';
import { arcToBeziers, parseArcArgs } from './svgPathArc';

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

export {
  createRectContourDirect,
  createEllipseContourDirect,
} from './svgPathShapes';
