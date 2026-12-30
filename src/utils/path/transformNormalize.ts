import { PathContour } from '../../types';
import { generateId } from './id';
import { getContoursBoundingBox, normalizeGlyphContoursWinding } from './bounds';
import { optimizeContourNodes } from './stroke';
import { SMALL_KANA_UNICODES, resolveBaselineY } from '../font/constants';
import { scaleContours, transformContours } from './transformCore';
import { adjustContoursWeight } from './transformWeight';

export interface SmallKanaOptions {
  scale?: number; // 0.60 ~ 0.85, default 0.72
  placement?: 'bottom-left' | 'center' | 'bottom-center' | 'baseline';
  offsetX?: number;
  offsetY?: number;
  weightDelta?: number; // 光学補正（線の太さ加減算）
  unitsPerEm?: number;
  /** プロジェクトの ascender。渡された場合は小書き文字の下端を resolveBaselineY(ascender, upm) に合わせる。 */
  ascender?: number;
}

/**
 * Scale contours down for small kana (customizable scale, placement and optical weight boost)
 */
export function createSmallKanaContours(
  contours: PathContour[],
  options?: SmallKanaOptions
): PathContour[] {
  if (!contours || contours.length === 0) return [];

  const scale = options?.scale ?? 0.72;
  const placement = options?.placement ?? 'bottom-left';
  const offsetX = options?.offsetX ?? 0;
  const offsetY = options?.offsetY ?? 0;
  const weightDelta = options?.weightDelta ?? 0;
  const upm = options?.unitsPerEm && options.unitsPerEm > 0 ? options.unitsPerEm : 1000;
  const emScale = upm / 1000;

  // Normalize winding first so additive overlapping strokes and counter holes behave consistently
  let working = normalizeGlyphContoursWinding(contours);

  // Scale down
  working = scaleContours(working, scale, scale);

  // Optional optical weight boost to prevent small kana strokes from looking too thin
  // weightDelta は 1000 UPM 基準の値として扱い、emScale で換算する。
  if (weightDelta !== 0) {
    working = adjustContoursWeight(working, weightDelta * emScale);
  }

  const newBbox = getContoursBoundingBox(working);

  let dx = 0;
  let dy = 0;
  // ascender が渡された場合はプロジェクトのベースラインに合わせる。
  // 渡されない場合は従来の 780 * emScale を維持する。
  const targetBaselineY =
    options?.ascender !== undefined
      ? resolveBaselineY(options.ascender, upm)
      : 780 * emScale;

  switch (placement) {
    case 'bottom-left':
      // Traditional Japanese Kana typesetting: bottom-left offset (LSB ~110, baseline 780)
      dx = 110 * emScale - newBbox.minX;
      dy = targetBaselineY - newBbox.maxY;
      break;
    case 'center':
      // Centered inside em box
      dx = 500 * emScale - (newBbox.minX + newBbox.width / 2);
      dy = 500 * emScale - (newBbox.minY + newBbox.height / 2);
      break;
    case 'bottom-center':
      dx = 500 * emScale - (newBbox.minX + newBbox.width / 2);
      dy = targetBaselineY - newBbox.maxY;
      break;
    case 'baseline':
      // Aligned with normal baseline, LSB 140
      dx = 140 * emScale - newBbox.minX;
      dy = targetBaselineY - newBbox.maxY;
      break;
  }

  // offsetX / offsetY は 1000 UPM 基準の値として扱い、emScale で換算する。
  dx += offsetX * emScale;
  dy += offsetY * emScale;

  // 結果が em ボックス（minX >= 0、maxX <= upm）やベースライン
  // （maxY <= targetBaselineY）をはみ出さないよう dx / dy をクランプする。
  // 幅・高さが収まる範囲より大きい場合は左端・上端に合わせる。
  const clampShift = (
    shift: number,
    min: number,
    max: number,
    lo: number,
    hi: number
  ): number => {
    if (max - min > hi - lo) return lo - min;
    return Math.min(Math.max(shift, lo - min), hi - max);
  };
  dx = clampShift(dx, newBbox.minX, newBbox.maxX, 0, upm);
  dy = clampShift(dy, newBbox.minY, newBbox.maxY, 0, targetBaselineY);

  const shifted = transformContours(working, (p) => ({
    x: Math.round(p.x + dx),
    y: Math.round(p.y + dy),
  }));

  // Ensure fresh unique IDs even when weightDelta === 0
  return shifted.map((contour) => ({
    ...contour,
    id: generateId(),
    nodes: contour.nodes.map((node) => ({
      ...node,
      id: generateId(),
    })),
  }));
}

const SMALL_KANA_PROTECTED_UNICODES = SMALL_KANA_UNICODES;

const PUNCTUATION_PROTECTED_UNICODES = new Set<number>([
  0x0021, 0x0022, 0x0027, 0x0028, 0x0029, 0x002c, 0x002d, 0x002e, 0x002f, 0x003a, 0x003b, 0x003f,
  0x005b, 0x005c, 0x005d, 0x005f, 0x0060, 0x007b, 0x007c, 0x007d,
  0x3001, 0x3002, 0x3008, 0x3009, 0x300a, 0x300b, 0x300c, 0x300d, 0x300e, 0x300f,
  0x3010, 0x3011, 0x3014, 0x3015, 0x301c, 0x30fb, 0x30fc,
  0xff01, 0xff08, 0xff09, 0xff0c, 0xff0e, 0xff1a, 0xff1b, 0xff1f, 0xff3b, 0xff3d, 0xff5b, 0xff5d,
  0x2025, 0x2026,
]);

const NARROW_PROPORTIONAL_PROTECTED_UNICODES = new Set<number>([
  0x0031, // 1
  0x0049, // I
  0x004a, // J
  0x0066, // f
  0x0069, // i
  0x006a, // j
  0x006c, // l
  0x0072, // r
  0x0074, // t
  0x3044, // い
  0x304f, // く
  0x3053, // こ
  0x3057, // し
  0x3078, // へ
  0x308a, // り
  0x30a4, // イ
  0x30af, // ク
  0x30b3, // コ
  0x30b7, // シ
  0x30d8, // ヘ
  0x30ea, // リ
  0x30ec, // レ
  0x30ce, // ノ
  0x30cf, // ハ
  0xff11, // １
  0xff29, // Ｉ
  0xff49, // ｉ
  0xff4c, // ｌ
]);

const PUNCTUATION_KEEP_Y_UNICODES = new Set<number>([
  0x002c, 0x002d, 0x002e, 0x003a, 0x003b, 0x005f,
  0x3001, 0x3002, 0x301c, 0x30fb, 0x30fc,
  0xff0c, 0xff0e, 0xff1a, 0xff1b, 0x2025, 0x2026,
]);

export function isSmallKanaOrNarrowProtectedUnicode(unicode?: number): boolean {
  if (unicode === undefined) return false;
  if (SMALL_KANA_PROTECTED_UNICODES.has(unicode)) return true;
  if (unicode >= 0x31f0 && unicode <= 0x31ff) return true;
  if (NARROW_PROPORTIONAL_PROTECTED_UNICODES.has(unicode)) return true;
  return PUNCTUATION_PROTECTED_UNICODES.has(unicode);
}

export interface GlyphNormalizeConfig {
  targetWidth?: number; // e.g. 800 for kana, 860 for kanji, 600 for latin
  targetHeight?: number; // e.g. 800 for kana, 860 for kanji, 700 for latin cap
  mode: 'fitBox' | 'scalePercentage' | 'centerOnly';
  scaleFactor?: number; // 0.5 to 2.0
  scaleFactorX?: number; // explicit X scale factor
  scaleFactorY?: number; // explicit Y scale factor
  offsetX?: number; // explicit horizontal offset (in project UPM coords)
  offsetY?: number; // explicit vertical offset (+ downward in canvas coords)
  rotateDeg?: number; // rotation around glyph center in degrees
  slantDeg?: number; // oblique slant angle in degrees
  /**
   * Amounts of rotation / slant / percentage scaling already applied to
   * the input contours (for example by an earlier normalizeGlyph call
   * with the same settings). When given, rotateDeg / slantDeg /
   * scaleFactor are treated as absolute targets and only the remaining
   * delta is applied, so applying the same settings twice does not
   * accumulate. Omitted values mean nothing was applied yet, which
   * keeps the previous relative behaviour. The caller records the
   * applied amounts; normalizeGlyph itself keeps no state.
   */
  appliedRotateDeg?: number;
  appliedSlantDeg?: number;
  appliedScaleFactorX?: number;
  appliedScaleFactorY?: number;
  alignHorizontal: 'center' | 'keep' | 'left';
  alignVertical: 'center' | 'baseline' | 'keep';
  targetCenterX?: number; // default 500
  targetCenterY?: number; // default 500
  targetBaselineY?: number; // default 800
  unifyAdvanceWidth?: boolean;
  targetAdvanceWidth?: number; // e.g. 1000 for fullwidth, 500 for halfwidth
  optimizePoints?: boolean; // reduce & clean nodes
  weightDelta?: number; // +/- delta for stroke weight normalization
  normalizeWinding?: boolean; // clockwise outer, counter-clockwise inner
  protectSmallKanaOrNarrow?: boolean;
  /** Maintain proportional natural width using height-based fitting while preventing over-expansion of small/narrow glyphs. */
  proportionalProtect?: boolean;
  unicode?: number;
}

/**
 * Apply normalization / sizing unification to a single glyph's contours and metrics
 */
export function normalizeGlyph(
  contours: PathContour[],
  config: GlyphNormalizeConfig
): { contours: PathContour[]; advanceWidth?: number; lsb?: number } {
  if (!contours || contours.length === 0) {
    return {
      contours: [],
      advanceWidth: config.unifyAdvanceWidth ? config.targetAdvanceWidth : undefined,
      lsb: 0,
    };
  }

  const bbox = getContoursBoundingBox(contours);
  if (bbox.width <= 0 || bbox.height <= 0) {
    return { contours, advanceWidth: config.targetAdvanceWidth, lsb: 0 };
  }

  let scaleX = 1;
  let scaleY = 1;

  const targetW = config.targetWidth || 800;
  const targetH = config.targetHeight || 800;
  const isNarrowAspect =
    bbox.width < targetW * 0.45 && bbox.width / Math.max(1, bbox.height) < 0.62;
  const isTinyUnlabeled =
    config.unicode === undefined &&
    config.mode === 'fitBox' &&
    bbox.width < targetW * 0.35 &&
    bbox.height < targetH * 0.35;
  const isTinyLabeled =
    config.proportionalProtect &&
    bbox.width < targetW * 0.32 &&
    bbox.height < targetH * 0.32;

  const isProtected = Boolean(
    config.protectSmallKanaOrNarrow &&
      (isSmallKanaOrNarrowProtectedUnicode(config.unicode) ||
        isNarrowAspect ||
        isTinyUnlabeled ||
        isTinyLabeled)
  );

  if (config.mode === 'fitBox') {
    const isExplicitlyProtected = isSmallKanaOrNarrowProtectedUnicode(config.unicode);
    const useProportionalTallNarrow = Boolean(
      config.proportionalProtect && isNarrowAspect && bbox.height >= targetH * 0.5
    );
    let scale = Math.min(targetW / bbox.width, targetH / bbox.height);
    if (useProportionalTallNarrow) {
      // Narrow tall glyphs keep height-aligned scale without horizontal bloat
      scale = Math.min(targetH / bbox.height, 1.05);
    }
    if (isProtected && (!useProportionalTallNarrow || isExplicitlyProtected)) {
      scale = Math.min(scale, 1.0);
    }
    scaleX = scale;
    scaleY = scale;
  } else if (config.mode === 'scalePercentage') {
    const rawX = config.scaleFactorX ?? config.scaleFactor ?? 1.0;
    const rawY = config.scaleFactorY ?? config.scaleFactor ?? 1.0;
    // Absolute target: divide out what was already applied so a second
    // call with the same settings is a no-op for scaling.
    const appliedX =
      Number.isFinite(config.appliedScaleFactorX) && (config.appliedScaleFactorX as number) > 0
        ? (config.appliedScaleFactorX as number)
        : 1.0;
    const appliedY =
      Number.isFinite(config.appliedScaleFactorY) && (config.appliedScaleFactorY as number) > 0
        ? (config.appliedScaleFactorY as number)
        : 1.0;
    const targetX = Number.isFinite(rawX) && rawX > 0 ? rawX : 1.0;
    const targetY = Number.isFinite(rawY) && rawY > 0 ? rawY : 1.0;
    scaleX = Math.max(0.05, Math.min(5.0, targetX / appliedX));
    scaleY = Math.max(0.05, Math.min(5.0, targetY / appliedY));
  }

  const targetRotateDeg = Number.isFinite(config.rotateDeg) ? config.rotateDeg! : 0;
  const targetSlantDeg = Number.isFinite(config.slantDeg) ? config.slantDeg! : 0;
  // Absolute targets: only the delta from what was already applied.
  const appliedRotateDeg = Number.isFinite(config.appliedRotateDeg) ? config.appliedRotateDeg! : 0;
  const appliedSlantDeg = Number.isFinite(config.appliedSlantDeg) ? config.appliedSlantDeg! : 0;
  const rotateDeg = targetRotateDeg - appliedRotateDeg;
  const slantDeg = targetSlantDeg - appliedSlantDeg;
  const offsetX = Number.isFinite(config.offsetX) ? config.offsetX! : 0;
  const offsetY = Number.isFinite(config.offsetY) ? config.offsetY! : 0;
  const hasLinearExtra = Math.abs(rotateDeg) > 1e-4 || Math.abs(slantDeg) > 1e-4;

  const targetCX = config.targetCenterX ?? 500;
  const targetCY = config.targetCenterY ?? 500;
  const baselineY = config.targetBaselineY ?? 800;
  const preservePunctY = Boolean(
    isProtected && config.unicode !== undefined && PUNCTUATION_KEEP_Y_UNICODES.has(config.unicode)
  );

  let transformed: PathContour[];

  if (!hasLinearExtra) {
    const newHeight = bbox.height * scaleY;
    let finalCX = bbox.centerX;
    let finalCY = bbox.centerY;

    if (config.alignHorizontal === 'center') {
      finalCX = targetCX;
    }

    if (preservePunctY) {
      finalCY = bbox.centerY;
    } else if (config.alignVertical === 'center') {
      finalCY = targetCY;
    } else if (config.alignVertical === 'baseline') {
      finalCY = baselineY - newHeight / 2;
    }

    const dx = finalCX - bbox.centerX * scaleX + offsetX;
    const dy = finalCY - bbox.centerY * scaleY + offsetY;

    transformed = transformContours(contours, (p) => ({
      x: Math.round(p.x * scaleX + dx),
      y: Math.round(p.y * scaleY + dy),
    }));
  } else {
    const cx = bbox.centerX;
    const cy = bbox.centerY;
    const tanSlant = Math.tan((slantDeg * Math.PI) / 180);
    const radRot = (rotateDeg * Math.PI) / 180;
    const cosRot = Math.cos(radRot);
    const sinRot = Math.sin(radRot);

    const linearTransformed = transformContours(contours, (p) => {
      const sx = (p.x - cx) * scaleX;
      const sy = (p.y - cy) * scaleY;
      const shearedX = sx + sy * tanSlant;
      const rx = shearedX * cosRot - sy * sinRot;
      const ry = shearedX * sinRot + sy * cosRot;
      return { x: cx + rx, y: cy + ry };
    });

    const postBbox = getContoursBoundingBox(linearTransformed);
    let finalCX = postBbox.centerX;
    let finalCY = postBbox.centerY;

    if (config.alignHorizontal === 'center') {
      finalCX = targetCX;
    }
    if (preservePunctY) {
      finalCY = bbox.centerY;
    } else if (config.alignVertical === 'center') {
      finalCY = targetCY;
    } else if (config.alignVertical === 'baseline') {
      finalCY = baselineY - postBbox.height / 2;
    }

    const dx = finalCX - postBbox.centerX + offsetX;
    const dy = finalCY - postBbox.centerY + offsetY;

    transformed = transformContours(linearTransformed, (p) => ({
      x: Math.round(p.x + dx),
      y: Math.round(p.y + dy),
    }));
  }

  // Stroke weight adjustment (bolding or slimming)
  if (config.weightDelta && config.weightDelta !== 0) {
    transformed = adjustContoursWeight(transformed, config.weightDelta);
  }

  if (config.optimizePoints) {
    transformed = optimizeContourNodes(transformed);
  }

  if (config.normalizeWinding) {
    transformed = normalizeGlyphContoursWinding(transformed);
  }

  const finalBbox = getContoursBoundingBox(transformed);
  // lsb never goes below 0: a glyph overflowing to the left of the
  // origin keeps lsb 0, as before (the Math.max(0, ...) guard was
  // dropped at some point; restore it).
  const lsb = finalBbox.width > 0 || finalBbox.height > 0 ? Math.max(0, Math.round(finalBbox.minX)) : 0;

  return {
    contours: transformed,
    advanceWidth: config.unifyAdvanceWidth ? config.targetAdvanceWidth : undefined,
    lsb,
  };
}
