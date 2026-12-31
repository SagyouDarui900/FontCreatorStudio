import { BezierNode, PathContour, Point, StrokePoint, PressureCurveConfig } from "../../../types";
import { generateId } from "../id";
import { clampHalfWidth } from "./presetWidth";
import {
  SharpContourOptions,
  dedupPoints,
  finishContour,
  prepareGeometricStroke,
} from "./sharpBackbone";

/**
 * カクカク角丸筆（sharp_round）専用の幾何学的角丸アウトライン生成
 * 直線セグメントと45°/90°/水平垂直スナップの幾何学骨格をベースに、
 * 各コーナーのターンに滑らかな角丸フィレット（Round Join）および
 * ストローク両端に綺麗な半円ラウンドキャップ（Round Cap）を適用したモダン角丸文字用のアウトラインを生成
 * 筆圧で太さが変わり、入り抜き・にじみ・輪郭の荒れなどのカスタム設定も
 * 反映される。筆圧OFFでは従来どおり一定幅になる。
 */
export function createSharpRoundedContour(
  rawPoints: (Point | StrokePoint)[],
  strokeWidth: number = 35,
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off' = 'normal',
  pressureCurve?: PressureCurveConfig | null,
  options?: SharpContourOptions
): PathContour {
  if (!rawPoints || rawPoints.length === 0) {
    return { id: generateId(), closed: true, nodes: [] };
  }

  // minWidth / maxWidth also apply to a tap dot. At the defaults
  // this is the identity.
  const halfWidth = clampHalfWidth(Math.max(3, strokeWidth / 2), options?.customPreset);
  const kappa = 0.5522847498;
  const ox = halfWidth * kappa;

  // 1点のみ（ドット打ち・タップ）の場合は完全な円（4つのsmoothノード）
  if (rawPoints.length === 1) {
    const p = rawPoints[0];
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: p.x, y: p.y - halfWidth, handleIn: { x: p.x - ox, y: p.y - halfWidth }, handleOut: { x: p.x + ox, y: p.y - halfWidth }, type: 'smooth' },
        { id: generateId(), x: p.x + halfWidth, y: p.y, handleIn: { x: p.x + halfWidth, y: p.y - ox }, handleOut: { x: p.x + halfWidth, y: p.y + ox }, type: 'smooth' },
        { id: generateId(), x: p.x, y: p.y + halfWidth, handleIn: { x: p.x + ox, y: p.y + halfWidth }, handleOut: { x: p.x - ox, y: p.y + halfWidth }, type: 'smooth' },
        { id: generateId(), x: p.x - halfWidth, y: p.y, handleIn: { x: p.x - halfWidth, y: p.y + ox }, handleOut: { x: p.x - halfWidth, y: p.y - ox }, type: 'smooth' },
      ],
    };
  }

  const cleanPoints = dedupPoints(rawPoints);
  if (cleanPoints.length < 2) {
    const p = cleanPoints[0] || rawPoints[0];
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: p.x, y: p.y - halfWidth, handleIn: { x: p.x - ox, y: p.y - halfWidth }, handleOut: { x: p.x + ox, y: p.y - halfWidth }, type: 'smooth' },
        { id: generateId(), x: p.x + halfWidth, y: p.y, handleIn: { x: p.x + halfWidth, y: p.y - ox }, handleOut: { x: p.x + halfWidth, y: p.y + ox }, type: 'smooth' },
        { id: generateId(), x: p.x, y: p.y + halfWidth, handleIn: { x: p.x + ox, y: p.y + halfWidth }, handleOut: { x: p.x - ox, y: p.y + halfWidth }, type: 'smooth' },
        { id: generateId(), x: p.x - halfWidth, y: p.y, handleIn: { x: p.x - halfWidth, y: p.y + ox }, handleOut: { x: p.x - halfWidth, y: p.y - ox }, type: 'smooth' },
      ],
    };
  }

  const { backbone: finalBackbone, halfWidths } = prepareGeometricStroke(
    rawPoints,
    strokeWidth,
    3,
    pressureSensitivity,
    pressureCurve,
    options
  );
  const m = finalBackbone.length;

  // 単一セグメント（2点間の直線）の場合: カプセル／ピル形状（丸端の長方形）
  if (m === 2) {
    const p0 = finalBackbone[0];
    const p1 = finalBackbone[1];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy) || 1;
    const vx = dx / len;
    const vy = dy / len;
    const nx = -vy;
    const ny = vx;
    const w0 = halfWidths[0];
    const w1 = halfWidths[1];

    const capOffset1 = w1 * kappa;
    const capOffset0 = w0 * kappa;

    const nodes: BezierNode[] = [
      // 終端ラウンドキャップ (p1)
      {
        id: generateId(),
        x: Math.round(p1.x + nx * w1),
        y: Math.round(p1.y + ny * w1),
        handleOut: {
          x: Math.round(p1.x + nx * w1 + vx * capOffset1),
          y: Math.round(p1.y + ny * w1 + vy * capOffset1),
        },
        type: 'smooth',
      },
      {
        id: generateId(),
        x: Math.round(p1.x + vx * w1),
        y: Math.round(p1.y + vy * w1),
        handleIn: {
          x: Math.round(p1.x + vx * w1 + nx * capOffset1),
          y: Math.round(p1.y + vy * w1 + ny * capOffset1),
        },
        handleOut: {
          x: Math.round(p1.x + vx * w1 - nx * capOffset1),
          y: Math.round(p1.y + vy * w1 - ny * capOffset1),
        },
        type: 'smooth',
      },
      {
        id: generateId(),
        x: Math.round(p1.x - nx * w1),
        y: Math.round(p1.y - ny * w1),
        handleIn: {
          x: Math.round(p1.x - nx * w1 + vx * capOffset1),
          y: Math.round(p1.y - ny * w1 + vy * capOffset1),
        },
        type: 'smooth',
      },
      // 始端ラウンドキャップ (p0)
      {
        id: generateId(),
        x: Math.round(p0.x - nx * w0),
        y: Math.round(p0.y - ny * w0),
        handleOut: {
          x: Math.round(p0.x - nx * w0 - vx * capOffset0),
          y: Math.round(p0.y - ny * w0 - vy * capOffset0),
        },
        type: 'smooth',
      },
      {
        id: generateId(),
        x: Math.round(p0.x - vx * w0),
        y: Math.round(p0.y - vy * w0),
        handleIn: {
          x: Math.round(p0.x - vx * w0 - nx * capOffset0),
          y: Math.round(p0.y - vy * w0 - ny * capOffset0),
        },
        handleOut: {
          x: Math.round(p0.x - vx * w0 + nx * capOffset0),
          y: Math.round(p0.y - vy * w0 + ny * capOffset0),
        },
        type: 'smooth',
      },
      {
        id: generateId(),
        x: Math.round(p0.x + nx * w0),
        y: Math.round(p0.y + ny * w0),
        handleIn: {
          x: Math.round(p0.x + nx * w0 - vx * capOffset0),
          y: Math.round(p0.y + ny * w0 - vy * capOffset0),
        },
        type: 'smooth',
      },
    ];

    return finishContour(nodes, options?.customPreset);
  }

  // マルチセグメントの方向・法線ベクトル
  const segDirs: Point[] = [];
  const segNorms: Point[] = [];
  for (let i = 0; i < m - 1; i++) {
    const dx = finalBackbone[i + 1].x - finalBackbone[i].x;
    const dy = finalBackbone[i + 1].y - finalBackbone[i].y;
    const len = Math.hypot(dx, dy) || 1;
    const vx = dx / len;
    const vy = dy / len;
    segDirs.push({ x: vx, y: vy });
    segNorms.push({ x: -vy, y: vx });
  }

  const nodes: BezierNode[] = [];

  // 始端（p0）の半円ラウンドキャップ
  const v0 = segDirs[0];
  const n0 = segNorms[0];
  const capOffset0 = halfWidths[0] * kappa;
  const p0 = finalBackbone[0];

  // 始端キャップの頂点（-v0方向）
  nodes.push({
    id: generateId(),
    x: Math.round(p0.x - v0.x * halfWidths[0]),
    y: Math.round(p0.y - v0.y * halfWidths[0]),
    handleIn: {
      x: Math.round(p0.x - v0.x * halfWidths[0] - n0.x * capOffset0),
      y: Math.round(p0.y - v0.y * halfWidths[0] - n0.y * capOffset0),
    },
    handleOut: {
      x: Math.round(p0.x - v0.x * halfWidths[0] + n0.x * capOffset0),
      y: Math.round(p0.y - v0.y * halfWidths[0] + n0.y * capOffset0),
    },
    type: 'smooth',
  });

  // 始端の左側境界点
  nodes.push({
    id: generateId(),
    x: Math.round(p0.x + n0.x * halfWidths[0]),
    y: Math.round(p0.y + n0.y * halfWidths[0]),
    handleIn: {
      x: Math.round(p0.x + n0.x * halfWidths[0] - v0.x * capOffset0),
      y: Math.round(p0.y + n0.y * halfWidths[0] - v0.y * capOffset0),
    },
    type: 'smooth',
  });

  // 左側サイドのセグメント & 角丸ターン処理
  for (let i = 1; i < m - 1; i++) {
    const pt = finalBackbone[i];
    const w = halfWidths[i];
    const nPrev = segNorms[i - 1];
    const nCurr = segNorms[i];
    const vPrev = segDirs[i - 1];
    const vCurr = segDirs[i];

    const cross = vPrev.x * vCurr.y - vPrev.y * vCurr.x;
    const cosAngle = Math.max(-1, Math.min(1, vPrev.x * vCurr.x + vPrev.y * vCurr.y));
    const turnAngle = Math.acos(cosAngle);

    const sumNx = nPrev.x + nCurr.x;
    const sumNy = nPrev.y + nCurr.y;
    const sumLen = Math.hypot(sumNx, sumNy) || 1;
    const uNx = sumNx / sumLen;
    const uNy = sumNy / sumLen;

    if (cross < -0.05) {
      // 右に曲がる（左側は外角！円弧フィレットで丸める）
      const arcHandleLen = (4 / 3) * Math.tan(turnAngle / 4) * w;

      const qIn: Point = {
        x: Math.round(pt.x + nPrev.x * w),
        y: Math.round(pt.y + nPrev.y * w),
      };
      const qOut: Point = {
        x: Math.round(pt.x + nCurr.x * w),
        y: Math.round(pt.y + nCurr.y * w),
      };

      if (turnAngle > 1.4) {
        const apex: Point = {
          x: Math.round(pt.x + uNx * w),
          y: Math.round(pt.y + uNy * w),
        };
        const halfTan = (4 / 3) * Math.tan(turnAngle / 8) * w;
        const uVx = (vPrev.x + vCurr.x);
        const uVy = (vPrev.y + vCurr.y);
        const uVLen = Math.hypot(uVx, uVy) || 1;
        const tangX = uVx / uVLen;
        const tangY = uVy / uVLen;

        nodes.push({
          id: generateId(),
          x: qIn.x,
          y: qIn.y,
          handleOut: {
            x: Math.round(qIn.x + vPrev.x * halfTan),
            y: Math.round(qIn.y + vPrev.y * halfTan),
          },
          type: 'smooth',
        });
        nodes.push({
          id: generateId(),
          x: apex.x,
          y: apex.y,
          handleIn: {
            x: Math.round(apex.x - tangX * halfTan),
            y: Math.round(apex.y - tangY * halfTan),
          },
          handleOut: {
            x: Math.round(apex.x + tangX * halfTan),
            y: Math.round(apex.y + tangY * halfTan),
          },
          type: 'smooth',
        });
        nodes.push({
          id: generateId(),
          x: qOut.x,
          y: qOut.y,
          handleIn: {
            x: Math.round(qOut.x - vCurr.x * halfTan),
            y: Math.round(qOut.y - vCurr.y * halfTan),
          },
          type: 'smooth',
        });
      } else {
        nodes.push({
          id: generateId(),
          x: qIn.x,
          y: qIn.y,
          handleOut: {
            x: Math.round(qIn.x + vPrev.x * arcHandleLen),
            y: Math.round(qIn.y + vPrev.y * arcHandleLen),
          },
          type: 'smooth',
        });
        nodes.push({
          id: generateId(),
          x: qOut.x,
          y: qOut.y,
          handleIn: {
            x: Math.round(qOut.x - vCurr.x * arcHandleLen),
            y: Math.round(qOut.y - vCurr.y * arcHandleLen),
          },
          type: 'smooth',
        });
      }
    } else if (cross > 0.05) {
      // 左に曲がる（左側は内角！内角交点）
      const innerMiter = Math.min(1.4, 2 / sumLen);
      nodes.push({
        id: generateId(),
        x: Math.round(pt.x + uNx * w * innerMiter),
        y: Math.round(pt.y + uNy * w * innerMiter),
        type: 'corner',
      });
    } else {
      nodes.push({
        id: generateId(),
        x: Math.round(pt.x + nCurr.x * w),
        y: Math.round(pt.y + nCurr.y * w),
        type: 'smooth',
      });
    }
  }

  // 終端（pLast）の半円ラウンドキャップ
  const pLast = finalBackbone[m - 1];
  const vLast = segDirs[segDirs.length - 1];
  const nLast = segNorms[segNorms.length - 1];
  const capOffsetLast = halfWidths[m - 1] * kappa;

  nodes.push({
    id: generateId(),
    x: Math.round(pLast.x + nLast.x * halfWidths[m - 1]),
    y: Math.round(pLast.y + nLast.y * halfWidths[m - 1]),
    handleOut: {
      x: Math.round(pLast.x + nLast.x * halfWidths[m - 1] + vLast.x * capOffsetLast),
      y: Math.round(pLast.y + nLast.y * halfWidths[m - 1] + vLast.y * capOffsetLast),
    },
    type: 'smooth',
  });

  nodes.push({
    id: generateId(),
    x: Math.round(pLast.x + vLast.x * halfWidths[m - 1]),
    y: Math.round(pLast.y + vLast.y * halfWidths[m - 1]),
    handleIn: {
      x: Math.round(pLast.x + vLast.x * halfWidths[m - 1] + nLast.x * capOffsetLast),
      y: Math.round(pLast.y + vLast.y * halfWidths[m - 1] + nLast.y * capOffsetLast),
    },
    handleOut: {
      x: Math.round(pLast.x + vLast.x * halfWidths[m - 1] - nLast.x * capOffsetLast),
      y: Math.round(pLast.y + vLast.y * halfWidths[m - 1] - nLast.y * capOffsetLast),
    },
    type: 'smooth',
  });

  nodes.push({
    id: generateId(),
    x: Math.round(pLast.x - nLast.x * halfWidths[m - 1]),
    y: Math.round(pLast.y - nLast.y * halfWidths[m - 1]),
    handleIn: {
      x: Math.round(pLast.x - nLast.x * halfWidths[m - 1] + vLast.x * capOffsetLast),
      y: Math.round(pLast.y - nLast.y * halfWidths[m - 1] + vLast.y * capOffsetLast),
    },
    type: 'smooth',
  });

  // 右側サイドのセグメント & 角丸ターン処理（逆順に走査）
  for (let i = m - 2; i >= 1; i--) {
    const pt = finalBackbone[i];
    const w = halfWidths[i];
    const nPrev = segNorms[i - 1];
    const nCurr = segNorms[i];
    const vPrev = segDirs[i - 1];
    const vCurr = segDirs[i];

    const cross = vPrev.x * vCurr.y - vPrev.y * vCurr.x;
    const cosAngle = Math.max(-1, Math.min(1, vPrev.x * vCurr.x + vPrev.y * vCurr.y));
    const turnAngle = Math.acos(cosAngle);

    const sumNx = nPrev.x + nCurr.x;
    const sumNy = nPrev.y + nCurr.y;
    const sumLen = Math.hypot(sumNx, sumNy) || 1;
    const uNx = sumNx / sumLen;
    const uNy = sumNy / sumLen;

    if (cross > 0.05) {
      // 左に曲がる（右側は外角！円弧フィレットで丸める。逆方向）
      const arcHandleLen = (4 / 3) * Math.tan(turnAngle / 4) * w;

      const qIn: Point = {
        x: Math.round(pt.x - nCurr.x * w),
        y: Math.round(pt.y - nCurr.y * w),
      };
      const qOut: Point = {
        x: Math.round(pt.x - nPrev.x * w),
        y: Math.round(pt.y - nPrev.y * w),
      };

      if (turnAngle > 1.4) {
        const apex: Point = {
          x: Math.round(pt.x - uNx * w),
          y: Math.round(pt.y - uNy * w),
        };
        const halfTan = (4 / 3) * Math.tan(turnAngle / 8) * w;
        const uVx = (vPrev.x + vCurr.x);
        const uVy = (vPrev.y + vCurr.y);
        const uVLen = Math.hypot(uVx, uVy) || 1;
        const tangX = -uVx / uVLen;
        const tangY = -uVy / uVLen;

        nodes.push({
          id: generateId(),
          x: qIn.x,
          y: qIn.y,
          handleOut: {
            x: Math.round(qIn.x - vCurr.x * halfTan),
            y: Math.round(qIn.y - vCurr.y * halfTan),
          },
          type: 'smooth',
        });
        nodes.push({
          id: generateId(),
          x: apex.x,
          y: apex.y,
          handleIn: {
            x: Math.round(apex.x - tangX * halfTan),
            y: Math.round(apex.y - tangY * halfTan),
          },
          handleOut: {
            x: Math.round(apex.x + tangX * halfTan),
            y: Math.round(apex.y + tangY * halfTan),
          },
          type: 'smooth',
        });
        nodes.push({
          id: generateId(),
          x: qOut.x,
          y: qOut.y,
          handleIn: {
            x: Math.round(qOut.x + vPrev.x * halfTan),
            y: Math.round(qOut.y + vPrev.y * halfTan),
          },
          type: 'smooth',
        });
      } else {
        nodes.push({
          id: generateId(),
          x: qIn.x,
          y: qIn.y,
          handleOut: {
            x: Math.round(qIn.x - vCurr.x * arcHandleLen),
            y: Math.round(qIn.y - vCurr.y * arcHandleLen),
          },
          type: 'smooth',
        });
        nodes.push({
          id: generateId(),
          x: qOut.x,
          y: qOut.y,
          handleIn: {
            x: Math.round(qOut.x + vPrev.x * arcHandleLen),
            y: Math.round(qOut.y + vPrev.y * arcHandleLen),
          },
          type: 'smooth',
        });
      }
    } else if (cross < -0.05) {
      // 右に曲がる（右側は内角！内角交点）
      const innerMiter = Math.min(1.4, 2 / sumLen);
      nodes.push({
        id: generateId(),
        x: Math.round(pt.x - uNx * w * innerMiter),
        y: Math.round(pt.y - uNy * w * innerMiter),
        type: 'corner',
      });
    } else {
      nodes.push({
        id: generateId(),
        x: Math.round(pt.x - nPrev.x * w),
        y: Math.round(pt.y - nPrev.y * w),
        type: 'smooth',
      });
    }
  }

  // 始端の右側境界点と接続
  nodes.push({
    id: generateId(),
    x: Math.round(p0.x - n0.x * halfWidths[0]),
    y: Math.round(p0.y - n0.y * halfWidths[0]),
    handleOut: {
      x: Math.round(p0.x - n0.x * halfWidths[0] - v0.x * capOffset0),
      y: Math.round(p0.y - n0.y * halfWidths[0] - v0.y * capOffset0),
    },
    type: 'smooth',
  });

  // 近すぎる連続重複ノードを除去
  const deduplicatedNodes: BezierNode[] = [];
  for (let i = 0; i < nodes.length; i++) {
    if (deduplicatedNodes.length === 0) {
      deduplicatedNodes.push(nodes[i]);
      continue;
    }
    const prev = deduplicatedNodes[deduplicatedNodes.length - 1];
    const curr = nodes[i];
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) > 2) {
      deduplicatedNodes.push(curr);
    }
  }

  return finishContour(deduplicatedNodes, options?.customPreset);
}
