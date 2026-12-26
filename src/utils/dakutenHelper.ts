import { PathContour, GlyphData, GlyphComponentRef, PixelFontProjectSettings } from '../types';
import { generateId } from './path/id';
import { getContoursBoundingBox, normalizeGlyphContoursWinding } from './path/bounds';
import { isGlyphCompleted, resolveSourceContours, computeLsbFromContours } from './glyphCompletion';
import { buildGlyphComponentRef } from './componentRefs';

export { resolveSourceContours };

/**
 * 日本語の清音・濁音・半濁音の対応マップ
 */
export interface DakutenPairInfo {
  seionChar: string;
  seionCode: number;
  dakuChar?: string;
  dakuCode?: number;
  handakuChar?: string;
  handakuCode?: number;
}

export const DAKUTEN_MAPPINGS: Record<string, { daku?: string; handaku?: string; seion?: string; type: 'seion' | 'daku' | 'handaku' }> = {
  // ひらがな
  'か': { daku: 'が', type: 'seion' },
  'き': { daku: 'ぎ', type: 'seion' },
  'く': { daku: 'ぐ', type: 'seion' },
  'け': { daku: 'げ', type: 'seion' },
  'こ': { daku: 'ご', type: 'seion' },
  'さ': { daku: 'ざ', type: 'seion' },
  'し': { daku: 'じ', type: 'seion' },
  'す': { daku: 'ず', type: 'seion' },
  'せ': { daku: 'ぜ', type: 'seion' },
  'そ': { daku: 'ぞ', type: 'seion' },
  'た': { daku: 'だ', type: 'seion' },
  'ち': { daku: 'ぢ', type: 'seion' },
  'つ': { daku: 'づ', type: 'seion' },
  'て': { daku: 'で', type: 'seion' },
  'と': { daku: 'ど', type: 'seion' },
  'は': { daku: 'ば', handaku: 'ぱ', type: 'seion' },
  'ひ': { daku: 'び', handaku: 'ぴ', type: 'seion' },
  'ふ': { daku: 'ぶ', handaku: 'ぷ', type: 'seion' },
  'へ': { daku: 'べ', handaku: 'ぺ', type: 'seion' },
  'ほ': { daku: 'ぼ', handaku: 'ぽ', type: 'seion' },
  'う': { daku: 'ゔ', type: 'seion' },

  // ひらがな濁音
  'が': { seion: 'か', type: 'daku' },
  'ぎ': { seion: 'き', type: 'daku' },
  'ぐ': { seion: 'く', type: 'daku' },
  'げ': { seion: 'け', type: 'daku' },
  'ご': { seion: 'こ', type: 'daku' },
  'ざ': { seion: 'さ', type: 'daku' },
  'じ': { seion: 'し', type: 'daku' },
  'ず': { seion: 'す', type: 'daku' },
  'ぜ': { seion: 'せ', type: 'daku' },
  'ぞ': { seion: 'そ', type: 'daku' },
  'だ': { seion: 'た', type: 'daku' },
  'ぢ': { seion: 'ち', type: 'daku' },
  'づ': { seion: 'つ', type: 'daku' },
  'で': { seion: 'て', type: 'daku' },
  'ど': { seion: 'と', type: 'daku' },
  'ば': { seion: 'は', type: 'daku' },
  'び': { seion: 'ひ', type: 'daku' },
  'ぶ': { seion: 'ふ', type: 'daku' },
  'べ': { seion: 'へ', type: 'daku' },
  'ぼ': { seion: 'ほ', type: 'daku' },
  'ゔ': { seion: 'う', type: 'daku' },

  // ひらがな半濁音
  'ぱ': { seion: 'は', type: 'handaku' },
  'ぴ': { seion: 'ひ', type: 'handaku' },
  'ぷ': { seion: 'ふ', type: 'handaku' },
  'ぺ': { seion: 'へ', type: 'handaku' },
  'ぽ': { seion: 'ほ', type: 'handaku' },

  // カタカナ
  'カ': { daku: 'ガ', type: 'seion' },
  'キ': { daku: 'ギ', type: 'seion' },
  'ク': { daku: 'グ', type: 'seion' },
  'ケ': { daku: 'ゲ', type: 'seion' },
  'コ': { daku: 'ゴ', type: 'seion' },
  'サ': { daku: 'ザ', type: 'seion' },
  'シ': { daku: 'ジ', type: 'seion' },
  'ス': { daku: 'ズ', type: 'seion' },
  'セ': { daku: 'ゼ', type: 'seion' },
  'ソ': { daku: 'ゾ', type: 'seion' },
  'タ': { daku: 'ダ', type: 'seion' },
  'チ': { daku: 'ヂ', type: 'seion' },
  'ツ': { daku: 'ヅ', type: 'seion' },
  'テ': { daku: 'デ', type: 'seion' },
  'ト': { daku: 'ド', type: 'seion' },
  'ハ': { daku: 'バ', handaku: 'パ', type: 'seion' },
  'ヒ': { daku: 'ビ', handaku: 'ピ', type: 'seion' },
  'フ': { daku: 'ブ', handaku: 'プ', type: 'seion' },
  'ヘ': { daku: 'ベ', handaku: 'ペ', type: 'seion' },
  'ホ': { daku: 'ボ', handaku: 'ポ', type: 'seion' },
  'ウ': { daku: 'ヴ', type: 'seion' },
  'ワ': { daku: 'ヷ', type: 'seion' },
  'ヰ': { daku: 'ヸ', type: 'seion' },
  'ヱ': { daku: 'ヹ', type: 'seion' },
  'ヲ': { daku: 'ヺ', type: 'seion' },

  // カタカナ濁音
  'ガ': { seion: 'カ', type: 'daku' },
  'ギ': { seion: 'キ', type: 'daku' },
  'グ': { seion: 'ク', type: 'daku' },
  'ゲ': { seion: 'ケ', type: 'daku' },
  'ゴ': { seion: 'コ', type: 'daku' },
  'ザ': { seion: 'サ', type: 'daku' },
  'ジ': { seion: 'シ', type: 'daku' },
  'ズ': { seion: 'ス', type: 'daku' },
  'ゼ': { seion: 'セ', type: 'daku' },
  'ゾ': { seion: 'ソ', type: 'daku' },
  'ダ': { seion: 'タ', type: 'daku' },
  'ヂ': { seion: 'チ', type: 'daku' },
  'ヅ': { seion: 'ツ', type: 'daku' },
  'デ': { seion: 'テ', type: 'daku' },
  'ド': { seion: 'ト', type: 'daku' },
  'バ': { seion: 'ハ', type: 'daku' },
  'ビ': { seion: 'ヒ', type: 'daku' },
  'ブ': { seion: 'フ', type: 'daku' },
  'ベ': { seion: 'ヘ', type: 'daku' },
  'ボ': { seion: 'ホ', type: 'daku' },
  'ヴ': { seion: 'ウ', type: 'daku' },
  'ヷ': { seion: 'ワ', type: 'daku' },
  'ヸ': { seion: 'ヰ', type: 'daku' },
  'ヹ': { seion: 'ヱ', type: 'daku' },
  'ヺ': { seion: 'ヲ', type: 'daku' },

  // カタカナ半濁音
  'パ': { seion: 'ハ', type: 'handaku' },
  'ピ': { seion: 'ヒ', type: 'handaku' },
  'プ': { seion: 'フ', type: 'handaku' },
  'ペ': { seion: 'ヘ', type: 'handaku' },
  'ポ': { seion: 'ホ', type: 'handaku' },
};

export type DakutenStyle = 'none' | 'standard' | 'brush' | 'round' | 'square';
export type HandakutenStyle = 'none' | 'standard' | 'brush' | 'solid';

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
function translateContours(contours: PathContour[], dx: number, dy: number): PathContour[] {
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
function clampToEmBox(accent: PathContour[], upm: number): PathContour[] {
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
function placeAccentNearParentTopRight(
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



/**
 * 生成先グリフから補助データを除く。contours を置き換えるときに古い
 * pixelData と vectorContoursBackup が残らないようにする。
 */
function withoutAuxData(existing: GlyphData | undefined): Omit<GlyphData, 'pixelData' | 'vectorContoursBackup'> {
  const rest = { ...(existing || {}) } as Partial<GlyphData>;
  delete rest.pixelData;
  delete rest.vectorContoursBackup;
  return rest as Omit<GlyphData, 'pixelData' | 'vectorContoursBackup'>;
}

interface SynthesizedDakutenResult {
  combined: PathContour[];
  accentContours: PathContour[];
  usedStandalone: boolean;
}

export function synthesizeDakutenContoursWithAccent(
  baseContours: PathContour[],
  isHandakuten: boolean,
  options?: {
    offsetX?: number;
    offsetY?: number;
    baseOffsetX?: number;
    scale?: number;
    dakuStyle?: DakutenStyle;
    handakuStyle?: HandakutenStyle;
    unitsPerEm?: number;
    standaloneAccentContours?: PathContour[];
  }
): SynthesizedDakutenResult {
  if (!baseContours || baseContours.length === 0) {
    return { combined: [], accentContours: [], usedStandalone: false };
  }
  const ox = options?.offsetX ?? 0;
  const oy = options?.offsetY ?? 0;
  const box = options?.baseOffsetX ?? 0;
  const scale = options?.scale ?? 1;
  const unitsPerEm = options?.unitsPerEm && options.unitsPerEm > 0 ? options.unitsPerEm : 1000;
  const emScale = unitsPerEm / 1000;

  const normalizedBase = translateContours(
    normalizeGlyphContoursWinding(cloneContours(baseContours)),
    box * emScale,
    0
  );
  const baseBbox = getContoursBoundingBox(normalizedBase);

  const scaleContoursAroundCenter = (contours: PathContour[], s: number): PathContour[] => {
    if (Math.abs(s - 1) <= 0.001 || contours.length === 0) return contours;
    const bbox = getContoursBoundingBox(contours);
    const cx = bbox.centerX;
    const cy = bbox.centerY;
    const round2 = (v: number): number => Math.round(v * 100) / 100;
    return contours.map((c) => ({
      ...c,
      nodes: c.nodes.map((n) => ({
        ...n,
        x: round2(cx + (n.x - cx) * s),
        y: round2(cy + (n.y - cy) * s),
        handleIn: n.handleIn
          ? { x: round2(cx + (n.handleIn.x - cx) * s), y: round2(cy + (n.handleIn.y - cy) * s) }
          : null,
        handleOut: n.handleOut
          ? { x: round2(cx + (n.handleOut.x - cx) * s), y: round2(cy + (n.handleOut.y - cy) * s) }
          : null,
      })),
    }));
  };

  const dakuStyle = options?.dakuStyle ?? 'standard';
  const handakuStyle = options?.handakuStyle ?? 'standard';
  const activeStyle = isHandakuten ? handakuStyle : dakuStyle;

  if (activeStyle === 'none') {
    return {
      combined: normalizedBase,
      accentContours: [],
      usedStandalone: false,
    };
  }

  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const standalone = options?.standaloneAccentContours;
  const usedStandalone = Boolean(standalone && standalone.length > 0);
  const accent =
    usedStandalone && standalone
      ? scaleContoursAroundCenter(normalizeGlyphContoursWinding(cloneContours(standalone)), safeScale)
      : isHandakuten
        ? createHandakutenContours(0, 0, handakuStyle, safeScale, unitsPerEm)
        : createDakutenContours(0, 0, dakuStyle, safeScale, unitsPerEm);

  const { contours: placedAccent, clampDx, clampDy } = placeAccentNearParentTopRight(
    accent,
    baseBbox,
    unitsPerEm
  );
  // Shift base by the placement clamp delta so baseOffsetX doesn't drift the accent away from its parent
  const alignedBase =
    box !== 0 && (Math.abs(clampDx) > 0.001 || Math.abs(clampDy) > 0.001)
      ? translateContours(normalizedBase, clampDx, clampDy)
      : normalizedBase;
  const offsetAccent = clampToEmBox(
    translateContours(placedAccent, ox * emScale, oy * emScale),
    unitsPerEm
  );

  return {
    combined: [...alignedBase, ...offsetAccent],
    accentContours: offsetAccent,
    usedStandalone,
  };
}

/**
 * 親文字の輪郭と濁点・半濁点を合成
 */
export function synthesizeDakutenContours(
  baseContours: PathContour[],
  isHandakuten: boolean,
  options?: {
    offsetX?: number;
    offsetY?: number;
    baseOffsetX?: number;
    scale?: number;
    dakuStyle?: DakutenStyle;
    handakuStyle?: HandakutenStyle;
    unitsPerEm?: number;
    /** プロジェクト内の standalone 濁点・半濁点グリフ（U+309B / U+309C）の輪郭。ある場合は手続き生成の代わりに使う。 */
    standaloneAccentContours?: PathContour[];
  }
): PathContour[] {
  return synthesizeDakutenContoursWithAccent(baseContours, isHandakuten, options).combined;
}

/**
 * 作成済みのすべての清音から濁音・半濁音を一括自動合成
 */
export function batchSynthesizeDakuten(
  glyphs: Record<number, GlyphData>,
  options?: {
    overwriteExisting?: boolean;
    scope?: 'all' | 'hiragana' | 'katakana';
    offsetX?: number;
    offsetY?: number;
    baseOffsetX?: number;
    scale?: number;
    dakuStyle?: DakutenStyle;
    handakuStyle?: HandakutenStyle;
    unitsPerEm?: number;
    ascender?: number;
    descender?: number;
    /** M16: project pixel-font settings; see kanaHelper. */
    pixelFontSettings?: PixelFontProjectSettings;
    /** When true and standalone U+309B/U+309C exists, record GlyphComponentRef on target glyphs. */
    linkComponentRef?: boolean;
  }
): {
  updatedGlyphs: Record<number, GlyphData>;
  generatedCount: number;
  linkedCount: number;
  details: { sourceChar: string; targetChar: string; isHandakuten: boolean }[];
} {
  const updatedGlyphs = { ...glyphs };
  let generatedCount = 0;
  let linkedCount = 0;
  const details: { sourceChar: string; targetChar: string; isHandakuten: boolean }[] = [];

  const overwrite = options?.overwriteExisting ?? false;
  const scope = options?.scope ?? 'all';
  const upm = options?.unitsPerEm && options.unitsPerEm > 0 ? options.unitsPerEm : 1000;
  const linkComponentRef = Boolean(options?.linkComponentRef);

  // standalone の濁点・半濁点グリフ（U+309B / U+309C）。輪郭または pixelData がある
  // 場合はその解決済み輪郭を濁点・半濁点の形状として使う。ない場合は手続き生成を使う。
  const standaloneDakuten = glyphs[0x309b];
  const standaloneHandakuten = glyphs[0x309c];
  const resolvedStandaloneDaku = standaloneDakuten
    ? resolveSourceContours(
        standaloneDakuten,
        upm,
        options?.ascender,
        options?.descender,
        options?.pixelFontSettings
      )
    : [];
  const resolvedStandaloneHandaku = standaloneHandakuten
    ? resolveSourceContours(
        standaloneHandakuten,
        upm,
        options?.ascender,
        options?.descender,
        options?.pixelFontSettings
      )
    : [];
  const standaloneDakutenContours =
    resolvedStandaloneDaku.length > 0 ? resolvedStandaloneDaku : undefined;
  const standaloneHandakutenContours =
    resolvedStandaloneHandaku.length > 0 ? resolvedStandaloneHandaku : undefined;

  const buildTarget = (
    sourceChar: string,
    sourceGlyph: GlyphData,
    sourceContours: PathContour[],
    targetChar: string,
    targetCode: number,
    isHandakuten: boolean
  ): void => {
    const existing = glyphs[targetCode];
    if (existing?.locked) return;
    if (isGlyphCompleted(existing) && !overwrite) return;
    const accentSourceContours = isHandakuten
      ? standaloneHandakutenContours
      : standaloneDakutenContours;
    const { combined, accentContours, usedStandalone } = synthesizeDakutenContoursWithAccent(
      sourceContours,
      isHandakuten,
      {
        ...options,
        standaloneAccentContours: accentSourceContours,
      }
    );
    // 合成後の輪郭の bounding box から lsb を再計算する（負のオーバーハングも保持）。
    const combinedBbox = getContoursBoundingBox(combined);
    const lsb = computeLsbFromContours(combined, 0);
    // advanceWidth は親文字の値を維持し、合成後の右端がそれを超える場合だけ
    // 右端座標 + 最小余白（最大 5% UPM）まで広げる。
    const baseAdvance = sourceGlyph.advanceWidth || existing?.advanceWidth || upm;
    const rightMargin = Math.max(0, Math.min(Math.max(0, lsb), Math.round(upm * 0.05)));
    const minRequiredAdvance = Math.round(combinedBbox.maxX + rightMargin);
    const advanceWidth = Math.max(baseAdvance, minRequiredAdvance);

    const accentSourceId = String(isHandakuten ? 0x309c : 0x309b);
    let nextComponentRefs: GlyphComponentRef[] | undefined;
    if (linkComponentRef && usedStandalone && accentSourceContours && accentContours.length > 0) {
      const ref = buildGlyphComponentRef(
        'glyph',
        accentSourceId,
        accentSourceContours,
        accentContours
      );
      const preserved = (existing?.componentRefs || []).filter(
        (r) => !(r.sourceType === 'glyph' && r.sourceId === accentSourceId)
      );
      nextComponentRefs = [...preserved, ref];
      linkedCount++;
    } else if (existing?.componentRefs) {
      // Replacing contours breaks old contourIds on manual overwrite without link mode
      nextComponentRefs = undefined;
    }

    updatedGlyphs[targetCode] = {
      ...withoutAuxData(existing),
      unicode: targetCode,
      char: targetChar,
      name: `uni${targetCode.toString(16).toUpperCase().padStart(4, '0')}`,
      advanceWidth,
      lsb,
      contours: combined,
      ...(nextComponentRefs ? { componentRefs: nextComponentRefs } : {}),
      modified: true,
    };
    if (!nextComponentRefs && 'componentRefs' in updatedGlyphs[targetCode]) {
      delete updatedGlyphs[targetCode].componentRefs;
    }
    generatedCount++;
    details.push({ sourceChar, targetChar, isHandakuten });
  };

  for (const [char, mapping] of Object.entries(DAKUTEN_MAPPINGS)) {
    if (mapping.type !== 'seion') continue;

    const sourceCode = char.codePointAt(0);
    if (!sourceCode) continue;

    const isHiragana = sourceCode >= 0x3041 && sourceCode <= 0x3096;
    const isKatakana = sourceCode >= 0x30a1 && sourceCode <= 0x30fa;

    if (scope === 'hiragana' && !isHiragana) continue;
    if (scope === 'katakana' && !isKatakana) continue;

    const sourceGlyph = glyphs[sourceCode];
    if (!sourceGlyph) continue;
    // contours が空でも pixelData がある親文字は対象に含める。
    const sourceContours = resolveSourceContours(
      sourceGlyph,
      upm,
      options?.ascender,
      options?.descender,
      options?.pixelFontSettings
    );
    if (sourceContours.length === 0) {
      // 親文字が未作成ならスキップ
      continue;
    }

    // 濁音
    if (mapping.daku) {
      const targetChar = mapping.daku;
      const targetCode = targetChar.codePointAt(0);
      if (targetCode) {
        buildTarget(char, sourceGlyph, sourceContours, targetChar, targetCode, false);
      }
    }

    // 半濁音
    if (mapping.handaku) {
      const targetChar = mapping.handaku;
      const targetCode = targetChar.codePointAt(0);
      if (targetCode) {
        buildTarget(char, sourceGlyph, sourceContours, targetChar, targetCode, true);
      }
    }
  }

  return { updatedGlyphs, generatedCount, linkedCount, details };
}
