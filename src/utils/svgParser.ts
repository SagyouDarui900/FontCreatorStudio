import { PathContour } from '../types';
import { contoursHaveFiniteCoordinates } from './pathUtils';
import {
  IDENTITY_MATRIX,
  applyMatrixToContours,
  getElementTransformMatrix,
  multiplyMatrices,
  parseSvgTransform,
  type SvgMatrix,
} from './svgTransform';
import { parseSvgPathData } from './svgPathData';
import {
  getEffectivePresentationAttr,
  hasDisplayNoneInChain,
  hasNonRenderingAncestorBelow,
  isElementHidden,
  isInNonRenderingContainer,
  isNoneValue,
  isTransparentPaint,
  parseSvgLengthPx,
  stripSvgDoctype,
} from './svgPresentation';
import {
  SVG_BASELINE_Y,
  SVG_FIT_MARGIN,
  fitContoursToEmBox,
  isShapeElement,
  mergeClosedContourEndpoints,
  parseShapeElement,
  type SvgFitMode,
} from './svgShapeElements';

export {
  parseSvgTransform,
  type SvgMatrix,
  parseSvgPathData,
  stripSvgDoctype,
  type SvgFitMode,
  SVG_FIT_MARGIN,
  SVG_BASELINE_Y,
  fitContoursToEmBox,
  mergeClosedContourEndpoints,
};

export interface SvgParseOptions {
  fitMode?: SvgFitMode;
  maxContours?: number;
  /** EM size of the project the contours are fitted into (default 1000). */
  unitsPerEm?: number;
}

export interface SvgParseResult {
  contours: PathContour[];
  width: number;
  height: number;
  rawPathCount: number;
  /** Non-fatal notices for the caller to display (skipped shapes, limits, ...). */
  warnings: string[];
  /** Number of contours dropped by the contour limit. */
  truncatedContourCount: number;
}

/** Maximum number of contours taken from one SVG. */
export const SVG_MAX_CONTOURS = 1000;
/** Maximum total `<use>` element expansions allowed per SVG to prevent exponential expansion. */
export const SVG_MAX_USE_EXPANSIONS = 250;

/**
 * Parses SVG XML string and extracts all vector paths, polygons, rectangles, circles
 * and converts them into the app's internal PathContour[] cubic Bezier format.
 */
export function parseSvgStringToContours(
  svgString: string,
  fitToEm: boolean = true,
  options?: SvgParseOptions
): SvgParseResult {
  const warnings: string[] = [];
  const fitMode: SvgFitMode = options?.fitMode ?? 'center';
  const maxContours = options?.maxContours ?? SVG_MAX_CONTOURS;
  const requestedUnitsPerEm = options?.unitsPerEm;
  const unitsPerEm =
    typeof requestedUnitsPerEm === 'number' &&
    Number.isFinite(requestedUnitsPerEm) &&
    requestedUnitsPerEm > 0
      ? requestedUnitsPerEm
      : 1000;

  const parser = new DOMParser();
  const doc = parser.parseFromString(stripSvgDoctype(svgString), 'image/svg+xml');

  const parserError = doc.querySelector('parsererror');
  if (parserError) {
    throw new Error('SVGファイルの解析に失敗しました: XML構文エラー');
  }

  const svgEl = doc.querySelector('svg');
  let viewBoxX = 0;
  let viewBoxY = 0;
  let viewBoxW = 1000;
  let viewBoxH = 1000;

  if (svgEl) {
    const viewBoxAttr = svgEl.getAttribute('viewBox');
    if (viewBoxAttr) {
      const parts = viewBoxAttr.trim().split(/[\s,]+/).map(Number);
      if (
        parts.length === 4 &&
        parts.every((v) => Number.isFinite(v)) &&
        parts[2] > 0 &&
        parts[3] > 0
      ) {
        viewBoxX = parts[0];
        viewBoxY = parts[1];
        viewBoxW = parts[2];
        viewBoxH = parts[3];
      }
    } else {
      const w = parseSvgLengthPx(svgEl.getAttribute('width'), 1000);
      const h = parseSvgLengthPx(svgEl.getAttribute('height'), 1000);
      if (Number.isFinite(w) && w > 0) viewBoxW = w;
      if (Number.isFinite(h) && h > 0) viewBoxH = h;
    }
  }

  const contours: PathContour[] = [];
  let strokeOnlySkipped = 0;
  let overflowContourCount = 0;
  let useExpansionCount = 0;
  let useLimitWarned = false;

  const collectShape = (el: Element, matrix: SvgMatrix | null, useEl?: Element | null) => {
    if (matrix === null) {
      warnings.push('非有限の数値を含む transform があるため、その要素を除外しました。');
      return;
    }
    if (isElementHidden(el, useEl)) {
      return;
    }
    const fill = getEffectivePresentationAttr(el, 'fill', useEl);
    const fillOpacityAttr = getEffectivePresentationAttr(el, 'fill-opacity', useEl);
    const fillOpacity = fillOpacityAttr !== null ? parseFloat(fillOpacityAttr) : 1;
    const isUnfilled =
      isNoneValue(fill) ||
      isTransparentPaint(fill) ||
      (Number.isFinite(fillOpacity) && fillOpacity <= 0);
    if (isUnfilled) {
      const stroke = getEffectivePresentationAttr(el, 'stroke', useEl);
      if (stroke !== null && !isNoneValue(stroke) && !isTransparentPaint(stroke)) {
        // Stroke-only shape: converting a stroke outline is not supported,
        // so it is excluded with a notice instead of becoming a filled shape.
        strokeOnlySkipped += 1;
      }
      // fill="none" / transparent without a visible stroke is invisible in SVG; skip silently.
      return;
    }
    if (contours.length >= maxContours) {
      overflowContourCount += 1;
      return;
    }
    const parsed = parseShapeElement(el, warnings);
    if (parsed) {
      contours.push(...applyMatrixToContours(parsed, matrix));
    }
  };

  const collectFromSubtree = (
    root: Element,
    baseMatrix: SvgMatrix,
    useEl: Element | null,
    depth: number
  ) => {
    if (depth > 5) {
      warnings.push('<use> の参照が深すぎるため処理を中止しました。');
      return;
    }
    if (contours.length >= maxContours && overflowContourCount > 0) {
      return;
    }
    const tag = root.tagName.toLowerCase();
    if (tag === 'use') {
      resolveUseElement(root, baseMatrix, depth, warnings, contours, true, (el, matrix) =>
        collectShape(el, matrix, root)
      );
      return;
    }
    if (tag === 'g' || tag === 'svg' || tag === 'symbol') {
      const shapes = root.querySelectorAll(
        'path, rect, circle, ellipse, polygon, polyline, use'
      );
      for (let i = 0; i < shapes.length; i += 1) {
        const child = shapes[i];
        if (contours.length >= maxContours && overflowContourCount > 0) break;
        // Definitions nested below the referenced group are not visible.
        if (hasNonRenderingAncestorBelow(child, root)) continue;
        if (child.tagName.toLowerCase() === 'use') {
          if (hasDisplayNoneInChain(child)) continue;
          resolveUseElement(child, baseMatrix, depth, warnings, contours, true, (el, matrix) =>
            collectShape(el, matrix, child as Element)
          );
          continue;
        }
        const chain = getElementTransformMatrix(child, svgEl, warnings);
        if (chain === null) {
          warnings.push('非有限の数値を含む transform があるため、その要素を除外しました。');
          continue;
        }
        collectShape(child, multiplyMatrices(baseMatrix, chain), useEl);
      }
      return;
    }
    const chain = getElementTransformMatrix(root, svgEl, warnings);
    if (chain === null) {
      warnings.push('非有限の数値を含む transform があるため、その要素を除外しました。');
      return;
    }
    collectShape(root, multiplyMatrices(baseMatrix, chain), useEl);
  };

  const resolveUseElement = (
    useEl: Element,
    baseMatrix: SvgMatrix,
    depth: number,
    warningsArg: string[],
    out: PathContour[],
    fromDefs: boolean,
    emit: (el: Element, matrix: SvgMatrix | null) => void
  ) => {
    if (hasDisplayNoneInChain(useEl)) {
      return;
    }
    useExpansionCount += 1;
    if (useExpansionCount > SVG_MAX_USE_EXPANSIONS) {
      if (!useLimitWarned) {
        useLimitWarned = true;
        warningsArg.push(`<use> の展開回数が上限 ${SVG_MAX_USE_EXPANSIONS} 回を超えたため残りを中止しました。`);
      }
      return;
    }
    const href =
      useEl.getAttribute('href') || useEl.getAttribute('xlink:href');
    if (!href || !href.startsWith('#')) {
      warningsArg.push('<use> 要素の参照先を解決できなかったため除外しました。');
      return;
    }
    const target = doc.getElementById(href.slice(1));
    if (!target) {
      warningsArg.push(`<use> 要素の参照先 "${href}" が見つからなかったため除外しました。`);
      return;
    }
    // A <use> reached through another <use> lives inside <defs>; its chain
    // stops before the outer <svg> so that transform is not applied twice.
    const useMatrix = getElementTransformMatrix(useEl, fromDefs ? svgEl : null, warningsArg);
    if (useMatrix === null) {
      warningsArg.push('非有限の数値を含む transform があるため、その要素を除外しました。');
      return;
    }
    const x = parseFloat(useEl.getAttribute('x') || '0');
    const y = parseFloat(useEl.getAttribute('y') || '0');
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      warningsArg.push('<use> 要素の x / y が非有限のため除外しました。');
      return;
    }
    const combined = multiplyMatrices(
      multiplyMatrices(baseMatrix, useMatrix),
      [1, 0, 0, 1, x, y] as SvgMatrix
    );
    const targetTag = target.tagName.toLowerCase();
    if (targetTag === 'g' || targetTag === 'svg' || targetTag === 'symbol') {
      let targetMatrix = combined;
      if (targetTag === 'symbol') {
        const vbAttr = target.getAttribute('viewBox');
        if (vbAttr) {
          const vb = vbAttr.trim().split(/[\s,]+/).map(Number);
          if (vb.length === 4 && vb.every((v) => Number.isFinite(v)) && vb[2] > 0 && vb[3] > 0) {
            const symW = parseSvgLengthPx(useEl.getAttribute('width'), parseSvgLengthPx(target.getAttribute('width'), vb[2]));
            const symH = parseSvgLengthPx(useEl.getAttribute('height'), parseSvgLengthPx(target.getAttribute('height'), vb[3]));
            const sx = symW / vb[2];
            const sy = symH / vb[3];
            const scale = Math.min(sx, sy);
            const tx = (symW - vb[2] * scale) / 2 - vb[0] * scale;
            const ty = (symH - vb[3] * scale) / 2 - vb[1] * scale;
            targetMatrix = multiplyMatrices(combined, [scale, 0, 0, scale, tx, ty] as SvgMatrix);
          }
        }
      }
      collectFromSubtree(target, targetMatrix, useEl, depth + 1);
      return;
    }
    if (targetTag === 'use') {
      resolveUseElement(target, combined, depth + 1, warningsArg, out, true, emit);
      return;
    }
    if (isShapeElement(target)) {
      const chain = getElementTransformMatrix(target, svgEl, warningsArg);
      if (chain === null) {
        warningsArg.push('非有限の数値を含む transform があるため、その要素を除外しました。');
        return;
      }
      emit(target, multiplyMatrices(combined, chain));
      return;
    }
    warningsArg.push(`<use> 要素の参照先 "${href}" は図形ではないため除外しました。`);
  };

  // Collect visible shapes in document order. Elements inside <defs>,
  // <symbol>, <clipPath>, <mask>, <pattern>, or <marker> are definitions, not
  // directly visible shapes, and are skipped here (<use> resolves symbols/defs).
  const elements = doc.querySelectorAll('path, rect, circle, ellipse, polygon, polyline, use');
  elements.forEach((el) => {
    if (isInNonRenderingContainer(el)) return;
    const tag = el.tagName.toLowerCase();
    if (tag === 'use') {
      resolveUseElement(el, [...IDENTITY_MATRIX] as SvgMatrix, 0, warnings, contours, false, (targetEl, matrix) =>
        collectShape(targetEl, matrix, el)
      );
      return;
    }
    const matrix = getElementTransformMatrix(el, null, warnings);
    collectShape(el, matrix);
  });

  if (strokeOnlySkipped > 0) {
    warnings.push(
      `fill="none" の線だけのパス ${strokeOnlySkipped} 件を除外しました。線の塗りつぶし変換には未対応のため、塗りつぶし形状としては取り込めません。`
    );
  }

  if (contours.length === 0) {
    return {
      contours: [],
      width: viewBoxW,
      height: viewBoxH,
      rawPathCount: 0,
      warnings,
      truncatedContourCount: 0,
    };
  }

  // Non-finite coordinates must never reach glyph or part state.
  if (!contoursHaveFiniteCoordinates(contours)) {
    throw new Error(
      'SVGに非有限の座標（Infinity / NaN）が含まれているため取り込みを中止しました。'
    );
  }

  const rawPathCount = contours.length + overflowContourCount;
  let truncatedContourCount = overflowContourCount;
  let limitedContours = contours;
  if (contours.length > maxContours) {
    truncatedContourCount += contours.length - maxContours;
    limitedContours = contours.slice(0, maxContours);
  }
  if (truncatedContourCount > 0) {
    warnings.push(
      `輪郭数が上限 ${maxContours} を超えたため、最初の ${maxContours} 件だけを取り込み、${truncatedContourCount} 件を除外しました。`
    );
  }

  // Fit contours into the project EM box if requested.
  let finalContours = limitedContours;
  if (fitToEm) {
    finalContours = fitContoursToEmBox(limitedContours, fitMode, {
      x: viewBoxX,
      y: viewBoxY,
      width: viewBoxW,
      height: viewBoxH,
    }, warnings, unitsPerEm);
  }

  // Merge Z endpoints in fitted units, so the threshold is applied after
  // fitting rather than in the source coordinate system.
  finalContours = mergeClosedContourEndpoints(finalContours, 2);

  if (!contoursHaveFiniteCoordinates(finalContours)) {
    throw new Error(
      'SVGに非有限の座標（Infinity / NaN）が含まれているため取り込みを中止しました。'
    );
  }

  return {
    contours: finalContours,
    width: viewBoxW,
    height: viewBoxH,
    rawPathCount,
    warnings,
    truncatedContourCount,
  };
}

