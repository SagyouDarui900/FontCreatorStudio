import React from 'react';
import { FontProject } from '../../../types';
import {
  findContourIntersections,
  QualityIssue,
  QualityIssueType,
} from '../../../utils/quality';
import { QualityState } from './useQualityState';

export interface IntersectionFixTarget {
  char: string;
  unicode: number;
  ivsKey?: string;
  intersectionCount: number;
  contourCount: number;
  nodeCount: number;
}

export interface IntersectionFixSummary {
  targets: IntersectionFixTarget[];
  totalIntersections: number;
  totalContours: number;
  totalNodes: number;
}

/**
 * Pre-apply quantities for merge_intersection fixes, computed from the
 * current project without changing any shape: how many intersections,
 * contours and nodes the fix will touch. Locked glyphs and glyphs
 * without contours are left out because fixQualityIssue skips them.
 * Duplicated (target, fix type) pairs are counted once, matching
 * batchFixQualityIssues.
 */
export function collectIntersectionFixTargets(
  project: FontProject,
  issues: QualityIssue[]
): IntersectionFixSummary {
  const targets: IntersectionFixTarget[] = [];
  const seen = new Set<string>();
  for (const issue of issues) {
    if (!issue.canAutoFix || issue.autoFixType !== 'merge_intersection') continue;
    const targetId = issue.ivsKey ? `ivs:${issue.ivsKey}` : String(issue.unicode);
    const fixKey = `${targetId}:${issue.autoFixType}`;
    if (seen.has(fixKey)) continue;
    seen.add(fixKey);
    const glyph = issue.ivsKey
      ? project.ivsVariants?.[issue.ivsKey]?.glyph
      : project.glyphs?.[issue.unicode];
    if (!glyph || glyph.locked || !glyph.contours || glyph.contours.length === 0) continue;
    const intersectionCount =
      issue.details?.intersectionCount ?? findContourIntersections(glyph.contours).length;
    if (intersectionCount <= 0) continue;
    targets.push({
      char: issue.char,
      unicode: issue.unicode,
      ...(issue.ivsKey ? { ivsKey: issue.ivsKey } : {}),
      intersectionCount,
      contourCount: glyph.contours.length,
      nodeCount: glyph.contours.reduce((sum, c) => sum + (c.nodes?.length ?? 0), 0),
    });
  }
  return {
    targets,
    totalIntersections: targets.reduce((sum, t) => sum + t.intersectionCount, 0),
    totalContours: targets.reduce((sum, t) => sum + t.contourCount, 0),
    totalNodes: targets.reduce((sum, t) => sum + t.nodeCount, 0),
  };
}

/**
 * Confirmation text for an intersection fix. It states how many
 * intersections will be fixed and that the boolean union may fall back
 * to rasterization, which rounds coordinates to 0.1 units and
 * regenerates nodes (losing the original Bézier handles and node ids).
 * No post-apply shape diff is computed; only pre-apply counts are shown.
 */
export function buildIntersectionFixMessage(
  summary: IntersectionFixSummary,
  scope: 'single' | 'batch'
): string {
  const target =
    scope === 'single'
      ? `文字「${summary.targets[0].char}」の交差 ${summary.totalIntersections} 箇所（対象輪郭 ${summary.totalContours} 個、ノード ${summary.totalNodes} 個）`
      : `交差のある ${summary.targets.length} 文字、交差合計 ${summary.totalIntersections} 箇所（対象輪郭合計 ${summary.totalContours} 個、ノード合計 ${summary.totalNodes} 個）`;
  return (
    `${target}を${scope === 'single' ? '修正' : '一括修正'}します。` +
    '修正はブーリアン結合です。結合にはラスター化が使われる場合があり、その場合は座標が 0.1 単位に丸められ、ノードが再生成されるため、元のベジェハンドルとノード ID は失われます。' +
    '元に戻す場合は Undo を使ってください。実行しますか？'
  );
}

export function buildSkipNote(lockedCount?: number, pixelCount?: number): string {
  const parts: string[] = [];
  if (lockedCount && lockedCount > 0) parts.push(`ロック保護 ${lockedCount}件除外`);
  if (pixelCount && pixelCount > 0) parts.push(`ドット専用 ${pixelCount}件対象外`);
  return parts.length > 0 ? `（${parts.join('・')}）` : '';
}

export function collectIssueTargetIds(issues: QualityIssue[], issueType?: QualityIssueType): {
  targetUnicodes: number[];
  targetIvsKeys: string[];
} {
  const filtered = issueType ? issues.filter((i) => i.type === issueType) : issues;
  return {
    targetUnicodes: Array.from(new Set(filtered.filter((i) => !i.ivsKey).map((i) => i.unicode))),
    targetIvsKeys: Array.from(new Set(filtered.filter((i) => i.ivsKey).map((i) => i.ivsKey!))),
  };
}

export interface QualityActionsSharedContext {
  mountedRef: React.MutableRefObject<boolean>;
  isOpenRef: React.MutableRefObject<boolean>;
  projectRef: React.MutableRefObject<FontProject>;
  reportRef: React.MutableRefObject<QualityState['report']>;
  filteredIssuesRef: React.MutableRefObject<QualityIssue[]>;
  batchTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  batchGenerationRef: React.MutableRefObject<number>;
  batchAbortRef: React.MutableRefObject<AbortController | null>;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  applyChangedGlyphPatch: (beforeProject: FontProject, afterProject: FontProject) => void;
  commitBatchGlyphChanges: (beforeProject: FontProject, afterProject: FontProject, label: string) => void;
  runScan: (targetProject?: FontProject) => void;
  commitHistory?: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onMetricsChanged?: (reason?: 'palt' | 'kerning' | 'advanceWidth') => void;
  state: QualityState;
}
