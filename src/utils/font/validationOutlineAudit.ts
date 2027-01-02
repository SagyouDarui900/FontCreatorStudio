import type { FontProject, GlyphData } from '../../types';
import { getContoursBoundingBox, hasContourIntersections } from '../path';
import { clampUnitsPerEm, computeGlyphSafeScale } from './metrics';

export interface PreExportOutlineAuditResult {
  format: 'otf' | 'ttf';
  totalGlyphs: number;
  blockingErrors: string[];
  warnings: string[];
  stats: {
    emptyGlyphs: number;
    openContourGlyphs: number;
    zeroAreaGlyphs: number;
    excessiveNodeGlyphs: number;
    selfIntersectingGlyphs: number;
    outOfEmBoundsGlyphs: number;
    int16OverflowGlyphs: number;
  };
}

/**
 * Fast pre-export outline quality audit for ExportModal & batch exporters.
 * Surfaces blocking TrueType/OpenType hazards and geometric warnings without
 * blocking valid artistic outlines or duplicating full validation warnings.
 */
export function auditPreExportOutlines(
  project: FontProject,
  format: 'otf' | 'ttf' = 'otf',
  scaleFactor = 1.0
): PreExportOutlineAuditResult {
  const upm = clampUnitsPerEm(project.metadata?.unitsPerEm);
  const effectiveScale =
    typeof scaleFactor === 'number' && Number.isFinite(scaleFactor) && scaleFactor > 0
      ? scaleFactor
      : 1.0;
  const primaryGlyphs = Object.values(project.glyphs || {});
  const ivsGlyphs: GlyphData[] = Object.values(project.ivsVariants || {})
    .map((v) => v?.glyph)
    .filter((g): g is GlyphData => Boolean(g));
  const internalGlyphs: GlyphData[] = Object.values(project.internalGlyphs || {}).filter(
    (g): g is GlyphData => Boolean(g)
  );
  const glyphList: GlyphData[] = [...primaryGlyphs, ...ivsGlyphs, ...internalGlyphs];
  const stats = {
    emptyGlyphs: 0,
    openContourGlyphs: 0,
    zeroAreaGlyphs: 0,
    excessiveNodeGlyphs: 0,
    selfIntersectingGlyphs: 0,
    outOfEmBoundsGlyphs: 0,
    int16OverflowGlyphs: 0,
  };
  const blockingErrors: string[] = [];
  const warnings: string[] = [];

  if (format === 'ttf' && glyphList.length > 65000) {
    blockingErrors.push(`グリフ数（${glyphList.length}件）がTrueType (.ttf) の上限（65,535件）に近いか超過しています。`);
  }

  const formatSample = (chars: string[]): string =>
    chars.length > 0 ? `（例: ${chars.slice(0, 5).join('・')}${chars.length > 5 ? ' ほか' : ''}）` : '';

  const openSamples: string[] = [];
  const zeroAreaSamples: string[] = [];
  const excessiveSamples: string[] = [];
  const intersectSamples: string[] = [];
  const outBoundsSamples: string[] = [];
  const overflowSamples: string[] = [];
  let nonFiniteCount = 0;

  for (const g of glyphList) {
    if (!g) continue;
    const label = g.char || `U+${g.unicode.toString(16).toUpperCase()}`;
    const hasPixel =
      !!g.pixelData?.data && Array.isArray(g.pixelData.data) && g.pixelData.data.some((d) => d !== 0);
    const contours = g.contours || [];

    if (contours.length === 0) {
      if (!hasPixel && g.unicode !== 32 && g.unicode !== 0x3000) {
        stats.emptyGlyphs++;
      }
      continue;
    }

    let hasOpen = false;
    let hasZeroArea = false;
    let totalNodes = 0;
    let hasNonFinite = false;

    for (const c of contours) {
      const nodes = c.nodes || [];
      totalNodes += nodes.length;
      if (c.closed === false) hasOpen = true;
      if (nodes.length < 3) {
        hasZeroArea = true;
      } else if (nodes.every((n) => n.x === nodes[0].x && n.y === nodes[0].y)) {
        hasZeroArea = true;
      }
      for (const n of nodes) {
        if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) {
          hasNonFinite = true;
          break;
        }
        if (n.handleIn && (!Number.isFinite(n.handleIn.x) || !Number.isFinite(n.handleIn.y))) {
          hasNonFinite = true;
          break;
        }
        if (n.handleOut && (!Number.isFinite(n.handleOut.x) || !Number.isFinite(n.handleOut.y))) {
          hasNonFinite = true;
          break;
        }
      }
    }

    if (hasNonFinite) {
      nonFiniteCount++;
      continue;
    }

    if (hasOpen) {
      stats.openContourGlyphs++;
      if (openSamples.length < 6) openSamples.push(label);
    }
    if (hasZeroArea) {
      stats.zeroAreaGlyphs++;
      if (zeroAreaSamples.length < 6) zeroAreaSamples.push(label);
    }
    if (totalNodes > 350) {
      stats.excessiveNodeGlyphs++;
      if (excessiveSamples.length < 6) excessiveSamples.push(label);
    }

    const bbox = getContoursBoundingBox(contours);
    if (bbox.width <= 0.1 && bbox.height <= 0.1 && !hasZeroArea) {
      stats.zeroAreaGlyphs++;
      if (zeroAreaSamples.length < 6) zeroAreaSamples.push(label);
    }

    const safeScale =
      bbox.width > 0 && bbox.height > 0
        ? computeGlyphSafeScale(bbox, upm, effectiveScale)
        : effectiveScale;
    const scaledMinX = bbox.centerX + (bbox.minX - bbox.centerX) * safeScale;
    const scaledMaxX = bbox.centerX + (bbox.maxX - bbox.centerX) * safeScale;
    const anchorY = Math.round(upm * 0.45);
    const scaledMinY = anchorY + (bbox.minY - anchorY) * safeScale;
    const scaledMaxY = anchorY + (bbox.maxY - anchorY) * safeScale;

    if (
      scaledMinX < -upm * 0.35 ||
      scaledMaxX > upm * 1.35 ||
      scaledMinY < -upm * 0.35 ||
      scaledMaxY > upm * 1.35
    ) {
      stats.outOfEmBoundsGlyphs++;
      if (outBoundsSamples.length < 6) outBoundsSamples.push(label);
    }

    if (
      scaledMinX < -32768 ||
      scaledMaxX > 32767 ||
      scaledMinY < -32768 ||
      scaledMaxY > 32767
    ) {
      stats.int16OverflowGlyphs++;
      if (overflowSamples.length < 6) overflowSamples.push(label);
    }

    if (hasContourIntersections(contours)) {
      stats.selfIntersectingGlyphs++;
      if (intersectSamples.length < 6) intersectSamples.push(label);
    }
  }

  if (nonFiniteCount > 0) {
    blockingErrors.push(`不正な数値座標 (NaN/Infinity) を含むグリフが ${nonFiniteCount} 件あります。「品質チェック」で修復してください。`);
  }
  if (format === 'ttf' && stats.int16OverflowGlyphs > 0) {
    blockingErrors.push(
      `TrueType (.ttf) の16ビット座標上限 (-32768〜32767) を超えるグリフが ${stats.int16OverflowGlyphs} 件あります${formatSample(overflowSamples)}。`
    );
  }

  if (stats.selfIntersectingGlyphs > 0) {
    warnings.push(
      `パスの自己交差・重なりが ${stats.selfIntersectingGlyphs} 件見つかりました${formatSample(intersectSamples)}。書き出し時の「重なり自動結合」または品質チェックを推奨します。`
    );
  }
  if (stats.openContourGlyphs > 0) {
    warnings.push(
      `閉じていない開いた輪郭を含むグリフが ${stats.openContourGlyphs} 件あります${formatSample(openSamples)}。`
    );
  }
  if (stats.zeroAreaGlyphs > 0) {
    warnings.push(
      `面積がゼロまたは2頂点以下の輪郭を含むグリフが ${stats.zeroAreaGlyphs} 件あります${formatSample(zeroAreaSamples)}。`
    );
  }
  if (stats.excessiveNodeGlyphs > 0) {
    warnings.push(
      `ノード数が多い（350点超）グリフが ${stats.excessiveNodeGlyphs} 件あります${formatSample(excessiveSamples)}。`
    );
  }
  if (stats.outOfEmBoundsGlyphs > 0) {
    warnings.push(
      `Emボックスを大きくはみ出しているグリフが ${stats.outOfEmBoundsGlyphs} 件あります${formatSample(outBoundsSamples)}。環境により上下がクリップされる場合があります。`
    );
  }

  return {
    format,
    totalGlyphs: glyphList.length,
    blockingErrors,
    warnings,
    stats,
  };
}
