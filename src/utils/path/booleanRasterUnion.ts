import {
  BezierNode,
  PathContour,
  Point,
} from "../../types";
import type { BooleanUnionOptions } from "../vectorBoolean";
import { generateId } from "./id";
import { contoursToSvgPath } from "./svg";
import {
  isPointInPolygon,
  normalizeGlyphContoursWinding,
} from "./bounds";
import { rdpSimplify } from "../imageVectorizer";
import { computeEraserBitmapScale } from "./eraser";

export function rasterizeClusterToContours(
  workingCluster: PathContour[],
  cluster: PathContour[],
  bbox: { minX: number; minY: number; maxX: number; maxY: number },
  smoothing: number,
  preservedHoles: PathContour[],
  options?: BooleanUnionOptions
): PathContour[] {
  const margin = 24;
  const minX = Math.floor(bbox.minX - margin);
  const minY = Math.floor(bbox.minY - margin);
  const maxX = Math.ceil(bbox.maxX + margin);
  const maxY = Math.ceil(bbox.maxY + margin);
  const w = Math.max(32, maxX - minX);
  const h = Math.max(32, maxY - minY);

  // 超高解像度スーパーサンプリング（Safari の 4096px / 16M px 上限内に収める）
  const scale = computeEraserBitmapScale(w, h);
  const canvasW = Math.max(32, Math.round(w * scale));
  const canvasH = Math.max(32, Math.round(h * scale));

  const canvas: HTMLCanvasElement | OffscreenCanvas | null =
    typeof document !== 'undefined'
      ? document.createElement('canvas')
      : typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(canvasW, canvasH)
        : null;
  if (!canvas) {
    return cluster;
  }
  if ('width' in canvas) {
    canvas.width = canvasW;
    canvas.height = canvasH;
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!ctx) {
    return cluster;
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasW, canvasH);

  ctx.scale(scale, scale);
  ctx.translate(-minX, -minY);

  // 輪郭群の包含関係（内外階層）に基づきワインディングを正規化:
  // 外輪郭群は正の向き（Clockwise / +1）、内包される穴（「あ」「日」「口」など）は負の向き（Counter-Clockwise / -1）
  // これによりNon-Zero塗りつぶし時、重なり合う外側ストロークは加算融合（+1 + 1 = 2）され、
  // 内側の穴は(+1 + -1 = 0)として完全に白抜き保持される
  // Direction 5: structural holes of this cluster that the unresolved
  // intersection does not touch. They are excluded from the raster
  // input below and re-added bit-exact afterwards, so an untouched
  // counter is not rebuilt by the 0.1 rounding / RDP / Catmull-Rom
  // pass. A hole qualifies only when it crosses no other contour of
  // the cluster and contains no other contour (an island inside it
  // would be lost if the hole were excluded from the raster input).
  const rasterCluster =
    preservedHoles.length > 0
      ? workingCluster.filter((c) => !preservedHoles.includes(c))
      : workingCluster;
  if (rasterCluster.length === 0) {
    // Everything in the cluster is an untouched hole: nothing to
    // rasterize, keep the cluster as-is.
    return cluster;
  }
  const alignedCluster = normalizeGlyphContoursWinding(rasterCluster, options?.solidIds);

  ctx.fillStyle = '#000000';
  const clusterSvg = contoursToSvgPath(alignedCluster);
  try {
    const p2d = new Path2D(clusterSvg);
    ctx.fill(p2d, 'nonzero');
  } catch {
    // ignore parse failure
  }

  let imgData: ImageData;
  try {
    imgData = ctx.getImageData(0, 0, canvasW, canvasH);
  } catch {
    return cluster;
  }
  const data = imgData.data;
  const binary = new Uint8Array(canvasW * canvasH);

  for (let i = 0; i < data.length; i += 4) {
    const brightness = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    binary[i / 4] = brightness < 128 ? 1 : 0;
  }

  const edgeMap = new Map<string, Point[]>();
  const visitedEdges = new Set<string>();

  const addEdge = (p1: Point, p2: Point) => {
    const key = `${p1.x},${p1.y}`;
    let list = edgeMap.get(key);
    if (!list) {
      list = [];
      edgeMap.set(key, list);
    }
    list.push(p2);
  };

  const getPixel = (px: number, py: number): number => {
    if (px < 0 || px >= canvasW || py < 0 || py >= canvasH) return 0;
    return binary[py * canvasW + px];
  };

  // Scan through canvasH / canvasW inclusive so outer boundary edges against OOB 0 pixels are emitted
  for (let y = 0; y <= canvasH; y++) {
    for (let x = 0; x <= canvasW; x++) {
      const top = getPixel(x, y - 1);
      const bottom = getPixel(x, y);
      if (top !== bottom) {
        if (top === 0 && bottom === 1) addEdge({ x, y }, { x: x + 1, y });
        else addEdge({ x: x + 1, y }, { x, y });
      }
      const left = getPixel(x - 1, y);
      const right = getPixel(x, y);
      if (left !== right) {
        if (left === 1 && right === 0) addEdge({ x, y }, { x, y: y + 1 });
        else addEdge({ x, y: y + 1 }, { x, y });
      }
    }
  }

  const loops: Point[][] = [];
  for (const [startKey, targets] of edgeMap.entries()) {
    while (targets.length > 0) {
      const nextP = targets.pop()!;
      const [sx, sy] = startKey.split(',').map(Number);
      const startPt: Point = { x: sx, y: sy };
      const initialEdgeKey = `${startPt.x},${startPt.y}->${nextP.x},${nextP.y}`;
      if (visitedEdges.has(initialEdgeKey)) continue;
      visitedEdges.add(initialEdgeKey);

      const loop: Point[] = [startPt, nextP];
      let curr = nextP;
      let steps = 0;
      const maxSteps = canvasW * canvasH * 2;
      let closed = false;

      while (steps++ < maxSteps) {
        if (curr.x === startPt.x && curr.y === startPt.y) {
          closed = true;
          break;
        }
        const currKey = `${curr.x},${curr.y}`;
        const outList = edgeMap.get(currKey);
        if (!outList || outList.length === 0) break;

        let chosen: Point | null = null;
        let chosenIdx = -1;
        for (let i = 0; i < outList.length; i++) {
          const cand = outList[i];
          const k = `${curr.x},${curr.y}->${cand.x},${cand.y}`;
          if (!visitedEdges.has(k)) {
            chosen = cand;
            chosenIdx = i;
            break;
          }
        }
        if (!chosen) break;
        outList.splice(chosenIdx, 1);
        visitedEdges.add(`${curr.x},${curr.y}->${chosen.x},${chosen.y}`);
        loop.push(chosen);
        curr = chosen;
      }

      // 正常に始点に循環到達したループのみを採用し、末尾の重複始点を削除
      if (closed && loop.length >= 4) {
        loop.pop();
        loops.push(loop);
      }
    }
  }

  const round1 = (v: number) => Math.round(v * 10) / 10;
  const transformedLoops = loops.map((loop) =>
    loop.map((p) => ({
      x: round1(minX + p.x / scale),
      y: round1(minY + p.y / scale),
    }))
  );

  // 微小ゴミノイズ（面積 < 25 font units）を除去。ただし他のループに
  // 包含されるループ（カウンタなどの穴）は、面積が小さくても残す。
  // 穴を消すとカウンタが塗りつぶされる。包含の判定にはループの
  // 重心を代表点として使う。
  const validLoops = transformedLoops.filter((loop, loopIdx) => {
    if (loop.length < 3) return false;
    let a = 0;
    for (let i = 0; i < loop.length; i++) {
      const j = (i + 1) % loop.length;
      a += loop[i].x * loop[j].y - loop[j].x * loop[i].y;
    }
    if (Math.abs(a / 2) >= 25) return true;
    const cx = loop.reduce((s, p) => s + p.x, 0) / loop.length;
    const cy = loop.reduce((s, p) => s + p.y, 0) / loop.length;
    for (let k = 0; k < transformedLoops.length; k++) {
      if (k === loopIdx) continue;
      if (isPointInPolygon({ x: cx, y: cy }, transformedLoops[k])) return true;
    }
    return false;
  });

  const simplified = validLoops
    .map((loop) => {
      if (loop.length <= 4) return loop;
      const half = Math.floor(loop.length / 2);
      const h1 = rdpSimplify(loop.slice(0, half + 1), smoothing);
      const h2 = rdpSimplify([...loop.slice(half), loop[0]], smoothing);
      const merged = [...h1.slice(0, -1), ...h2.slice(0, -1)];
      return merged.length >= 3 ? merged : loop;
    })
    .filter((l) => l.length >= 3);

  if (simplified.length === 0) {
    return cluster;
  }

  // 多角形頂点列を高品位なベジェ曲線ノード列に復元
  const mergedClusterContours = simplified.map((pts) => {
    const numPts = pts.length;
    const nodes: BezierNode[] = [];

    for (let i = 0; i < numPts; i++) {
      const curr = pts[i];
      const prev = pts[(i - 1 + numPts) % numPts];
      const next = pts[(i + 1) % numPts];

      const v1x = curr.x - prev.x;
      const v1y = curr.y - prev.y;
      const d1 = Math.hypot(v1x, v1y);

      const v2x = next.x - curr.x;
      const v2y = next.y - curr.y;
      const d2 = Math.hypot(v2x, v2y);

      if (d1 < 0.001 || d2 < 0.001) {
        nodes.push({ id: generateId(), x: curr.x, y: curr.y, type: 'corner' });
        continue;
      }

      const dot = (v1x * v2x + v1y * v2y) / (d1 * d2);
      // 急峻な折れ角（> 42°）はシャープな角ノードとして保持
      if (dot < 0.74) {
        nodes.push({ id: generateId(), x: curr.x, y: curr.y, type: 'corner' });
      } else {
        // 滑らかな曲線部：オーバーシュート抑制付きCatmull-Rom接線ハンドル
        const dx = (next.x - prev.x) * 0.25;
        const dy = (next.y - prev.y) * 0.25;
        const hLen = Math.hypot(dx, dy);
        const maxAllowed = Math.min(d1, d2) * 0.32;
        const s = hLen > maxAllowed && hLen > 0.001 ? maxAllowed / hLen : 1.0;
        const hx = dx * s;
        const hy = dy * s;

        nodes.push({
          id: generateId(),
          x: curr.x,
          y: curr.y,
          type: 'smooth',
          handleIn: { x: round1(curr.x - hx), y: round1(curr.y - hy) },
          handleOut: { x: round1(curr.x + hx), y: round1(curr.y + hy) },
        });
      }
    }

    return {
      id: generateId(),
      closed: true,
      nodes,
    };
  });

  // Direction 5: re-add the untouched structural holes bit-exact while
  // normalizing their winding together with the merged outer contours.
  return normalizeGlyphContoursWinding([...mergedClusterContours, ...preservedHoles]);
}
