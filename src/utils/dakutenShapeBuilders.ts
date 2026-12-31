import { PathContour } from '../types';
import { generateId } from './path/id';
import { getContoursBoundingBox } from './path/bounds';
import type { DakutenStyle, HandakutenStyle } from './dakutenMappings';

/**
 * 標準濁点「゛」の2本ストローク輪郭を生成 (全スタイルでスケール・オフセット対応)
 */
export function createDakutenContours(
  customOffsetX = 0,
  customOffsetY = 0,
  style: DakutenStyle = 'standard',
  scale = 1,
  unitsPerEm = 1000
): PathContour[] {
  if (style === 'none') return [];
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const upm = Number.isFinite(unitsPerEm) && unitsPerEm > 0 ? unitsPerEm : 1000;
  const emScale = upm / 1000;
  const anchorX = 835 * emScale;
  const anchorY = 220 * emScale;

  const transformPt = (x: number, y: number) => ({
    // customOffsetX / customOffsetY は 1000 UPM 基準の値として扱い、
    // 形状と同じ emScale で換算して加算する。
    x: Math.round((anchorX + (x * emScale - anchorX) * safeScale + customOffsetX * emScale) * 100) / 100,
    y: Math.round((anchorY + (y * emScale - anchorY) * safeScale + customOffsetY * emScale) * 100) / 100,
  });

  if (style === 'round') {
    // 丸みのある小丸（丸文字・ポップ手書き向け）
    const makeCircle = (cx: number, cy: number, r: number): PathContour => {
      const top = transformPt(cx, cy - r);
      const topIn = transformPt(cx - r * 0.552, cy - r);
      const topOut = transformPt(cx + r * 0.552, cy - r);

      const right = transformPt(cx + r, cy);
      const rightIn = transformPt(cx + r, cy - r * 0.552);
      const rightOut = transformPt(cx + r, cy + r * 0.552);

      const bottom = transformPt(cx, cy + r);
      const bottomIn = transformPt(cx + r * 0.552, cy + r);
      const bottomOut = transformPt(cx - r * 0.552, cy + r);

      const left = transformPt(cx - r, cy);
      const leftIn = transformPt(cx - r, cy + r * 0.552);
      const leftOut = transformPt(cx - r, cy - r * 0.552);

      return {
        id: generateId(),
        closed: true,
        nodes: [
          { id: generateId(), ...top, handleIn: topIn, handleOut: topOut, type: 'smooth' },
          { id: generateId(), ...right, handleIn: rightIn, handleOut: rightOut, type: 'smooth' },
          { id: generateId(), ...bottom, handleIn: bottomIn, handleOut: bottomOut, type: 'smooth' },
          { id: generateId(), ...left, handleIn: leftIn, handleOut: leftOut, type: 'smooth' },
        ],
      };
    };
    return [
      makeCircle(780, 195, 35),
      makeCircle(855, 235, 35),
    ];
  }

  if (style === 'brush') {
    // 書道・筆風（入りが細く、腹が出て、鋭く払う形状）
    const stroke1: PathContour = {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), ...transformPt(755, 155), handleIn: null, handleOut: null, type: 'corner' },
        {
          id: generateId(),
          ...transformPt(825, 180),
          handleIn: transformPt(810, 165),
          handleOut: transformPt(835, 195),
          type: 'smooth',
        },
        { id: generateId(), ...transformPt(800, 255), handleIn: null, handleOut: null, type: 'corner' },
        {
          id: generateId(),
          ...transformPt(735, 215),
          handleIn: transformPt(760, 245),
          handleOut: transformPt(730, 180),
          type: 'smooth',
        },
      ],
    };
    const stroke2: PathContour = {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), ...transformPt(830, 190), handleIn: null, handleOut: null, type: 'corner' },
        {
          id: generateId(),
          ...transformPt(900, 220),
          handleIn: transformPt(885, 205),
          handleOut: transformPt(910, 235),
          type: 'smooth',
        },
        { id: generateId(), ...transformPt(875, 295), handleIn: null, handleOut: null, type: 'corner' },
        {
          id: generateId(),
          ...transformPt(810, 255),
          handleIn: transformPt(835, 285),
          handleOut: transformPt(805, 220),
          type: 'smooth',
        },
      ],
    };
    return [stroke1, stroke2];
  }

  // standard or square
  const isSquare = style === 'square';
  const slant = isSquare ? 15 : 25;
  const stroke1: PathContour = {
    id: generateId(),
    closed: true,
    nodes: [
      { id: generateId(), ...transformPt(770, 155), handleIn: null, handleOut: null, type: 'corner' },
      { id: generateId(), ...transformPt(825, 180), handleIn: null, handleOut: null, type: 'corner' },
      { id: generateId(), ...transformPt(825 - slant, 245), handleIn: null, handleOut: null, type: 'corner' },
      { id: generateId(), ...transformPt(770 - slant, 220), handleIn: null, handleOut: null, type: 'corner' },
    ],
  };

  const stroke2: PathContour = {
    id: generateId(),
    closed: true,
    nodes: [
      { id: generateId(), ...transformPt(845, 195), handleIn: null, handleOut: null, type: 'corner' },
      { id: generateId(), ...transformPt(900, 220), handleIn: null, handleOut: null, type: 'corner' },
      { id: generateId(), ...transformPt(900 - slant, 285), handleIn: null, handleOut: null, type: 'corner' },
      { id: generateId(), ...transformPt(845 - slant, 260), handleIn: null, handleOut: null, type: 'corner' },
    ],
  };

  return [stroke1, stroke2];
}

/**
 * 標準半濁点「゜」の輪郭を生成 (スタイル対応・ベジェハンドル補正済)
 */
export function createHandakutenContours(
  customOffsetX = 0,
  customOffsetY = 0,
  style: HandakutenStyle = 'standard',
  scale = 1,
  unitsPerEm = 1000
): PathContour[] {
  if (style === 'none') return [];
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const upm = Number.isFinite(unitsPerEm) && unitsPerEm > 0 ? unitsPerEm : 1000;
  const emScale = upm / 1000;
  // customOffsetX / customOffsetY は 1000 UPM 基準の値として扱い、
  // 形状と同じ emScale で換算して加算する。
  // 濁点のアンカー y 220 と同じ値にする。従来の 215 との 5 ユニットの
  // 差に意図を示す記録はなく、濁点と半濁点で位置を揃える。
  const cx = Math.round((835 * emScale + customOffsetX * emScale) * 100) / 100;
  const cy = Math.round((220 * emScale + customOffsetY * emScale) * 100) / 100;
  // 濁点と同じく節点座標を小数第 2 位に丸める。
  const round2 = (v: number): number => Math.round(v * 100) / 100;
  const roundContour = (c: PathContour): PathContour => ({
    ...c,
    nodes: c.nodes.map((n) => ({
      ...n,
      x: round2(n.x),
      y: round2(n.y),
      handleIn: n.handleIn ? { x: round2(n.handleIn.x), y: round2(n.handleIn.y) } : null,
      handleOut: n.handleOut ? { x: round2(n.handleOut.x), y: round2(n.handleOut.y) } : null,
    })),
  });

  const outerRx = Math.round((style === 'brush' ? 64 : 60) * safeScale * emScale);
  const outerRy = Math.round((style === 'brush' ? 56 : 60) * safeScale * emScale);
  const innerRx = style === 'solid' ? 0 : Math.round((style === 'brush' ? 28 : 30) * safeScale * emScale);
  const innerRy = style === 'solid' ? 0 : Math.round((style === 'brush' ? 25 : 30) * safeScale * emScale);
  const innerCx = style === 'brush' ? cx - Math.round(2 * safeScale * emScale) : cx;
  const innerCy = style === 'brush' ? cy + Math.round(2 * safeScale * emScale) : cy;

  // 外側楕円 (時計回り)
  const outerCircle: PathContour = {
    id: generateId(),
    closed: true,
    nodes: [
      {
        id: generateId(),
        x: cx,
        y: cy - outerRy,
        handleIn: { x: cx - outerRx * 0.552, y: cy - outerRy },
        handleOut: { x: cx + outerRx * 0.552, y: cy - outerRy },
        type: 'smooth',
      },
      {
        id: generateId(),
        x: cx + outerRx,
        y: cy,
        handleIn: { x: cx + outerRx, y: cy - outerRy * 0.552 },
        handleOut: { x: cx + outerRx, y: cy + outerRy * 0.552 },
        type: 'smooth',
      },
      {
        id: generateId(),
        x: cx,
        y: cy + outerRy,
        handleIn: { x: cx + outerRx * 0.552, y: cy + outerRy },
        handleOut: { x: cx - outerRx * 0.552, y: cy + outerRy },
        type: 'smooth',
      },
      {
        id: generateId(),
        x: cx - outerRx,
        y: cy,
        handleIn: { x: cx - outerRx, y: cy + outerRy * 0.552 },
        handleOut: { x: cx - outerRx, y: cy - outerRy * 0.552 },
        type: 'smooth',
      },
    ],
  };

  if (style === 'solid') {
    return [roundContour(outerCircle)];
  }

  // 内側楕円 (中抜き用・反時計回り)
  const innerCircle: PathContour = {
    id: generateId(),
    closed: true,
    nodes: [
      {
        id: generateId(),
        x: innerCx,
        y: innerCy - innerRy,
        handleIn: { x: innerCx + innerRx * 0.552, y: innerCy - innerRy },
        handleOut: { x: innerCx - innerRx * 0.552, y: innerCy - innerRy },
        type: 'smooth',
      },
      {
        id: generateId(),
        x: innerCx - innerRx,
        y: innerCy,
        handleIn: { x: innerCx - innerRx, y: innerCy - innerRy * 0.552 },
        handleOut: { x: innerCx - innerRx, y: innerCy + innerRy * 0.552 },
        type: 'smooth',
      },
      {
        id: generateId(),
        x: innerCx,
        y: innerCy + innerRy,
        handleIn: { x: innerCx - innerRx * 0.552, y: innerCy + innerRy },
        handleOut: { x: innerCx + innerRx * 0.552, y: innerCy + innerRy },
        type: 'smooth',
      },
      {
        id: generateId(),
        x: innerCx + innerRx,
        y: innerCy,
        handleIn: { x: innerCx + innerRx, y: innerCy + innerRy * 0.552 },
        handleOut: { x: innerCx + innerRx, y: innerCy - innerRy * 0.552 },
        type: 'smooth',
      },
    ],
  };

  return [roundContour(outerCircle), roundContour(innerCircle)];
}

/**
 * 輪郭ディープコピー（新しいユニークIDを採番）
 */
export function cloneContours(contours: PathContour[]): PathContour[] {
  return contours.map((c) => ({
    id: generateId(),
    closed: c.closed,
    nodes: c.nodes.map((n) => ({
      id: generateId(),
      x: n.x,
      y: n.y,
      type: n.type,
      handleIn: n.handleIn ? { ...n.handleIn } : null,
      handleOut: n.handleOut ? { ...n.handleOut } : null,
    })),
  }));
}

/**
 * 輪郭を平行移動する。節点とハンドルを小数第 2 位に丸める。
 */
export function translateContours(contours: PathContour[], dx: number, dy: number): PathContour[] {
  if (dx === 0 && dy === 0) return contours;
  const round2 = (v: number): number => Math.round(v * 100) / 100;
  return contours.map((c) => ({
    ...c,
    nodes: c.nodes.map((n) => ({
      ...n,
      x: round2(n.x + dx),
      y: round2(n.y + dy),
      handleIn: n.handleIn ? { x: round2(n.handleIn.x + dx), y: round2(n.handleIn.y + dy) } : null,
      handleOut: n.handleOut ? { x: round2(n.handleOut.x + dx), y: round2(n.handleOut.y + dy) } : null,
    })),
  }));
}

/**
 * 輪郭が em ボックス内に収まるよう平行移動する。em ボックスより大きい
 * 場合は左端・上端に合わせる。
 */
export function clampToEmBox(accent: PathContour[], upm: number): PathContour[] {
  const bbox = getContoursBoundingBox(accent);
  if (bbox.width <= 0 || bbox.height <= 0) return accent;
  let dx = 0;
  let dy = 0;
  if (bbox.width > upm) {
    dx = -bbox.minX;
  } else {
    if (bbox.minX < 0) dx = -bbox.minX;
    if (bbox.maxX + dx > upm) dx -= bbox.maxX + dx - upm;
  }
  if (bbox.height > upm) {
    dy = -bbox.minY;
  } else {
    if (bbox.minY < 0) dy = -bbox.minY;
    if (bbox.maxY + dy > upm) dy -= bbox.maxY + dy - upm;
  }
  return translateContours(accent, dx, dy);
}

/**
 * 濁点・半濁点の輪郭を親文字の右上付近に配置する。濁点の bounding box の
 * 右端を親文字の右端に、濁点の上端を親文字の上端 + 50 emScale に合わせる。
 * 標準的な全角仮名（親文字が x 100-900、y 100-800 付近）では従来の固定
 * 位置（x 745-900、y 155-285 付近）とほぼ同じになる。em ボックス内に
 * 収まるようクランプする。
 */
export function placeAccentNearParentTopRight(
  accent: PathContour[],
  baseBbox: ReturnType<typeof getContoursBoundingBox>,
  upm: number
): { contours: PathContour[]; clampDx: number; clampDy: number } {
  const accentBbox = getContoursBoundingBox(accent);
  if (accentBbox.width <= 0 || accentBbox.height <= 0) {
    return { contours: accent, clampDx: 0, clampDy: 0 };
  }
  const emScale = upm / 1000;
  const targetRight = baseBbox.maxX;
  const targetTop = baseBbox.minY + 50 * emScale;
  const dx = targetRight - accentBbox.maxX;
  const dy = targetTop - accentBbox.minY;
  const rawPlaced = translateContours(accent, dx, dy);
  const rawBox = getContoursBoundingBox(rawPlaced);
  const clamped = clampToEmBox(rawPlaced, upm);
  const clampedBox = getContoursBoundingBox(clamped);
  return {
    contours: clamped,
    clampDx: clampedBox.minX - rawBox.minX,
    clampDy: clampedBox.minY - rawBox.minY,
  };
}
