import { FontProject, GlyphData, PathContour } from '../../types';
import { getContoursBoundingBox } from '../path/bounds';
import { resolveContourOverlaps } from '../path/booleanOperations';
import { equalizeContoursStrokeWidth } from '../path/stroke_modules/strokeAnalysis';
import { optimizeContoursExtrema } from '../path/stroke_modules/extrema';
import {
  QualityIssue,
  QualityIssueType,
} from './types';
import { safePreservingNodeOptimization } from './nodeOptimizer';
import { resolveBaselineY } from '../font/constants';
import { computeLsbFromContours, isPixelOnlyGlyph } from '../glyphCompletion';

const CONTOUR_EPSILON = 1e-4;

function arePointsGeometricallyEqual(
  p1?: { x: number; y: number } | null,
  p2?: { x: number; y: number } | null
): boolean {
  if (!p1 && !p2) return true;
  if (!p1 || !p2) return false;
  return (
    Math.abs(p1.x - p2.x) <= CONTOUR_EPSILON && Math.abs(p1.y - p2.y) <= CONTOUR_EPSILON
  );
}

/**
 * Geometry-only contour comparison (node positions, types and handles;
 * contour / node ids are ignored because some fixers regenerate them).
 * Used to tell a no-change fix from a real one: when the geometry is
 * identical, fixQualityIssue returns the original project instead of a
 * new glyph object, so callers do not count it as fixed or push history
 * for it.
 */
export function areContoursGeometricallyEqual(a: PathContour[], b: PathContour[]): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ca = a[i];
    const cb = b[i];
    if (ca.closed !== cb.closed || ca.nodes.length !== cb.nodes.length) return false;
    for (let j = 0; j < ca.nodes.length; j++) {
      const na = ca.nodes[j];
      const nb = cb.nodes[j];
      if (Math.abs(na.x - nb.x) > CONTOUR_EPSILON || Math.abs(na.y - nb.y) > CONTOUR_EPSILON) {
        return false;
      }
      if ((na.type || 'corner') !== (nb.type || 'corner')) return false;
      if (!arePointsGeometricallyEqual(na.handleIn, nb.handleIn)) return false;
      if (!arePointsGeometricallyEqual(na.handleOut, nb.handleOut)) return false;
    }
  }
  return true;
}

export function fixQualityIssue(
  project: FontProject,
  issue: QualityIssue
): {
  updatedProject: FontProject;
  success: boolean;
  message: string;
  lockedSkipped?: boolean;
  pixelSkipped?: boolean;
} {
  const isIvs = Boolean(issue.ivsKey);
  const targetIvsVariant =
    isIvs && issue.ivsKey ? project.ivsVariants?.[issue.ivsKey] : undefined;
  const glyph: GlyphData | undefined = isIvs
    ? targetIvsVariant?.glyph
    : project.glyphs?.[issue.unicode];
  if (!glyph) {
    return { updatedProject: project, success: false, message: '対象グリフが存在しません' };
  }

  if (glyph.locked) {
    return {
      updatedProject: project,
      success: false,
      lockedSkipped: true,
      message: `文字「${issue.char}」はロック保護されているため変更できません`,
    };
  }

  if (!glyph.contours || glyph.contours.length === 0) {
    if (isPixelOnlyGlyph(glyph)) {
      return {
        updatedProject: project,
        success: false,
        pixelSkipped: true,
        message: `文字「${issue.char}」はピクセル（ドット）専用グリフのため、ベクター形状の自動修正対象外です`,
      };
    }
    return { updatedProject: project, success: false, message: '対象グリフが存在しません' };
  }

  let newContours: PathContour[] = [...glyph.contours];

  let successMessage = `文字「${issue.char}」の「${issue.title}」を安全に修正しました`;

  switch (issue.autoFixType) {
    case 'remove_isolated': {
      newContours = newContours.filter((c) => c.nodes && c.nodes.length > 1);
      successMessage = `文字「${issue.char}」の無効な孤立頂点を安全に除去しました`;
      break;
    }

    case 'simplify_nodes': {
      // 文字の形・角・筆先・曲率を崩さない厳格な保護型最適化
      newContours = safePreservingNodeOptimization(newContours);
      successMessage = `文字「${issue.char}」の形状を崩さずに、過剰ノードを安全に最適化しました`;
      break;
    }

    case 'align_baseline': {
      const bbox = getContoursBoundingBox(newContours);
      const upm =
        typeof project.metadata?.unitsPerEm === 'number' &&
        Number.isFinite(project.metadata.unitsPerEm) &&
        project.metadata.unitsPerEm > 0
          ? project.metadata.unitsPerEm
          : 1000;
      const topLimit = Math.round(upm * 0.03);
      const bottomLimit = Math.round(upm * 0.97);
      const overflowBottomTarget = Math.round(upm * 0.96);
      const targetBaselineY =
        issue.details?.targetBaselineY ??
        resolveBaselineY(project.metadata?.ascender, project.metadata?.unitsPerEm);
      let deltaY = 0;

      if (issue.details?.deviationType === 'overflow_top') {
        deltaY = topLimit - bbox.minY; // 上端がはみ出しているため下へ移動
        if (bbox.maxY + deltaY > bottomLimit) {
          deltaY = Math.max(0, bottomLimit - bbox.maxY);
        }
      } else if (issue.details?.deviationType === 'overflow_bottom') {
        const isNonDescenderLatin =
          issue.unicode >= 0x0020 &&
          issue.unicode <= 0x007e &&
          /[a-zA-Z0-9]/.test(issue.char) &&
          !new Set(['g', 'j', 'p', 'q', 'y', 'ç']).has(issue.char);
        const safeTargetY = isNonDescenderLatin
          ? Math.min(overflowBottomTarget, targetBaselineY)
          : overflowBottomTarget;
        deltaY = safeTargetY - bbox.maxY; // 下端が床を突き抜けているため上へ移動
        if (bbox.minY + deltaY < topLimit) {
          deltaY = topLimit - bbox.minY;
        }
      } else {
        deltaY = targetBaselineY - bbox.maxY;
        if (bbox.minY + deltaY < topLimit) {
          deltaY = topLimit - bbox.minY;
        }
        if (bbox.maxY + deltaY > bottomLimit) {
          deltaY = bottomLimit - bbox.maxY;
        }
      }

      // 微小な差 (<= 2px) の場合は形を最優先して移動しない
      if (Math.abs(deltaY) <= 2) {
        return {
          updatedProject: project,
          success: true,
          message: `文字「${issue.char}」は許容範囲内のため位置を維持しました`,
        };
      }

      newContours = newContours.map((c) => ({
        ...c,
        nodes: (c.nodes || []).map((n) => ({
          ...n,
          y: Math.round(n.y + deltaY),
          handleIn: n.handleIn ? { ...n.handleIn, y: Math.round(n.handleIn.y + deltaY) } : null,
          handleOut: n.handleOut ? { ...n.handleOut, y: Math.round(n.handleOut.y + deltaY) } : null,
        })),
      }));
      successMessage = `文字「${issue.char}」の形状を維持したまま、ベースライン位置へ平行移動しました`;
      break;
    }

    case 'merge_intersection': {
      const resolved = resolveContourOverlaps(newContours);
      if (resolved && resolved.length > 0) {
        newContours = resolved;
        successMessage = `文字「${issue.char}」の一筆書き交差・重なり部分を自動結合し、白抜きを解消しました`;
      } else {
        return {
          updatedProject: project,
          success: false,
          message: `文字「${issue.char}」の交差結合処理に失敗しました`,
        };
      }
      break;
    }

    case 'equalize_strokes': {
      const upm =
        typeof project.metadata?.unitsPerEm === 'number' &&
        Number.isFinite(project.metadata.unitsPerEm) &&
        project.metadata.unitsPerEm > 0
          ? project.metadata.unitsPerEm
          : 1000;
      const eqResult = equalizeContoursStrokeWidth(newContours, {
        mode: 'balanced',
        strength: 0.65,
        preserveSharpCorners: true,
        upm,
      });
      newContours = eqResult.contours;
      successMessage = `文字「${issue.char}」のストローク線幅を均一化しました (補強: ${eqResult.thinFixedCount}箇所, 調整: ${eqResult.thickFixedCount}箇所)`;
      break;
    }

    case 'optimize_extrema': {
      const upm =
        typeof project.metadata?.unitsPerEm === 'number' &&
        Number.isFinite(project.metadata.unitsPerEm) &&
        project.metadata.unitsPerEm > 0
          ? project.metadata.unitsPerEm
          : 1000;
      const extResult = optimizeContoursExtrema(newContours, {
        alignHandlesToAxis: true,
        minDistanceThreshold: Math.max(2, Math.round(5 * (upm / 1000))),
      });
      newContours = extResult.contours;
      successMessage = `文字「${issue.char}」のベジェ曲線極点にノードを ${extResult.addedNodesCount} 箇所追加し、軸整列を完了しました`;
      break;
    }

    default:
      return { updatedProject: project, success: false, message: 'この問題の自動修正には対応していません' };
  }

  // No geometric change (e.g. no isolated nodes to remove, nothing to
  // simplify): return the original project so callers do not count this
  // as a fix, write a new glyph object, or push history for it. This
  // also keeps the stored lsb, which recomputing from the bbox could
  // shift by rounding. Mirrors the align_baseline early return above,
  // which already returns the original project for a negligible delta.
  if (areContoursGeometricallyEqual(glyph.contours, newContours)) {
    return {
      updatedProject: project,
      success: true,
      message: `文字「${issue.char}」はすでに修正済みのため変更はありませんでした`,
    };
  }

  const updatedGlyph: GlyphData = {
    ...glyph,
    contours: newContours,
    lsb: computeLsbFromContours(newContours, glyph.lsb ?? 0),
    modified: true,
  };

  if (isIvs && issue.ivsKey && project.ivsVariants && targetIvsVariant) {
    return {
      updatedProject: {
        ...project,
        ivsVariants: {
          ...project.ivsVariants,
          [issue.ivsKey]: {
            ...targetIvsVariant,
            glyph: updatedGlyph,
            updatedAt: Date.now(),
          },
        },
        updatedAt: Date.now(),
      },
      success: true,
      message: successMessage,
    };
  }

  return {
    updatedProject: {
      ...project,
      glyphs: {
        ...project.glyphs,
        [issue.unicode]: updatedGlyph,
      },
      updatedAt: Date.now(),
    },
    success: true,
    message: successMessage,
  };
}

export function batchFixQualityIssues(
  project: FontProject,
  issues: QualityIssue[],
  filterType?: QualityIssueType
): {
  updatedProject: FontProject;
  fixedCount: number;
  lockedSkippedCount: number;
  pixelSkippedCount: number;
} {
  let currentProject = project;
  let fixedCount = 0;
  let lockedSkippedCount = 0;
  let pixelSkippedCount = 0;

  const targetIssues = filterType
    ? issues.filter((iss) => {
        if (!iss.canAutoFix) return false;
        if (filterType === 'excessive_nodes') {
          return iss.type === 'excessive_nodes' || iss.type === 'isolated_node';
        }
        return iss.type === filterType;
      })
    : issues.filter((iss) => iss.canAutoFix);

  // 同一文字に対して同一種類の修正が重複適用されないよう整理
  const appliedFixes = new Set<string>();
  const countedLockedIds = new Set<string>();
  const countedPixelIds = new Set<string>();

  for (const iss of targetIssues) {
    const targetId = iss.ivsKey ? `ivs:${iss.ivsKey}` : String(iss.unicode);
    const fixKey = `${targetId}:${iss.autoFixType || iss.type}`;
    if (appliedFixes.has(fixKey)) continue;
    appliedFixes.add(fixKey);

    const res = fixQualityIssue(currentProject, iss);
    if (res.success) {
      // A no-change fix returns the original project (see
      // fixQualityIssue); it must not be counted as fixed.
      if (res.updatedProject !== currentProject) {
        currentProject = res.updatedProject;
        fixedCount++;
      }
    } else if (res.lockedSkipped && !countedLockedIds.has(targetId)) {
      countedLockedIds.add(targetId);
      lockedSkippedCount++;
    } else if (res.pixelSkipped && !countedPixelIds.has(targetId)) {
      countedPixelIds.add(targetId);
      pixelSkippedCount++;
    }
  }

  return {
    updatedProject: currentProject,
    fixedCount,
    lockedSkippedCount,
    pixelSkippedCount,
  };
}
