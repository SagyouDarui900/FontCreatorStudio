import { BezierNode, PathContour } from '../../types';
import { getContourSignedArea } from './bounds';

export type MasterCompatibilityIssue =
  | 'node_count'
  | 'closed_mismatch'
  | 'winding_reversed'
  | 'start_point_shifted';

export interface ContourCompatibilityDetail {
  index: number;
  nodesA: number;
  nodesB: number;
  closedA: boolean;
  closedB: boolean;
  windingMatch: boolean;
  startShiftSuggested: number;
  needsAlignment: boolean;
  issues: MasterCompatibilityIssue[];
}

export type MasterCompatibilityStatus =
  | 'empty'
  | 'compatible'
  | 'alignable'
  | 'node_count_mismatch'
  | 'closed_mismatch'
  | 'contour_count_mismatch';

export interface MasterCompatibilityReport {
  status: MasterCompatibilityStatus;
  compatible: boolean;
  alignable: boolean;
  contourCountA: number;
  contourCountB: number;
  contourDetails: ContourCompatibilityDetail[];
  summary: string;
}

function reverseBezierNodes(nodes: BezierNode[]): BezierNode[] {
  const reversed: BezierNode[] = [];
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    reversed.push({
      ...n,
      handleIn: n.handleOut ? { x: n.handleOut.x, y: n.handleOut.y } : null,
      handleOut: n.handleIn ? { x: n.handleIn.x, y: n.handleIn.y } : null,
    });
  }
  return reversed;
}

function rotateBezierNodes(nodes: BezierNode[], shift: number): BezierNode[] {
  const len = nodes.length;
  if (len <= 1) return nodes;
  const k = ((shift % len) + len) % len;
  if (k === 0) return nodes;
  return [...nodes.slice(k), ...nodes.slice(0, k)].map((n) => ({
    ...n,
    handleIn: n.handleIn ? { x: n.handleIn.x, y: n.handleIn.y } : null,
    handleOut: n.handleOut ? { x: n.handleOut.x, y: n.handleOut.y } : null,
  }));
}

function findOptimalClosedStartShift(nodesA: BezierNode[], nodesB: BezierNode[]): number {
  const n = Math.min(nodesA.length, nodesB.length);
  if (n <= 1) return 0;

  let bestOffset = 0;
  let bestScore = Infinity;

  for (let offset = 0; offset < n; offset++) {
    let score = 0;
    for (let i = 0; i < n; i++) {
      const a = nodesA[i];
      const b = nodesB[(i + offset) % n];
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      score += dx * dx + dy * dy;
    }
    if (score < bestScore - 1e-6) {
      bestScore = score;
      bestOffset = offset;
    }
  }
  return bestOffset;
}

function areOpenContoursReversed(nodesA: BezierNode[], nodesB: BezierNode[]): boolean {
  if (nodesA.length < 2 || nodesB.length < 2) return false;
  const startA = nodesA[0];
  const endA = nodesA[nodesA.length - 1];
  const startB = nodesB[0];
  const endB = nodesB[nodesB.length - 1];

  const directDist =
    Math.hypot(startA.x - startB.x, startA.y - startB.y) +
    Math.hypot(endA.x - endB.x, endA.y - endB.y);
  const reverseDist =
    Math.hypot(startA.x - endB.x, startA.y - endB.y) +
    Math.hypot(endA.x - startB.x, endA.y - startB.y);

  return reverseDist + 1e-3 < directDist;
}

export function analyzeMasterCompatibility(
  contoursA: PathContour[],
  contoursB: PathContour[]
): MasterCompatibilityReport {
  const countA = contoursA?.length ?? 0;
  const countB = contoursB?.length ?? 0;

  if (countA === 0 || countB === 0) {
    return {
      status: 'empty',
      compatible: false,
      alignable: false,
      contourCountA: countA,
      contourCountB: countB,
      contourDetails: [],
      summary: '両方のマスターに輪郭のある文字を選択してください',
    };
  }

  const maxLen = Math.max(countA, countB);
  const details: ContourCompatibilityDetail[] = [];

  for (let i = 0; i < maxLen; i++) {
    const cA = contoursA[i];
    const cB = contoursB[i];
    const nodesA = cA?.nodes ?? [];
    const nodesB = cB?.nodes ?? [];
    const closedA = Boolean(cA?.closed);
    const closedB = Boolean(cB?.closed);
    const issues: MasterCompatibilityIssue[] = [];

    let windingMatch = true;
    let startShiftSuggested = 0;

    if (cA && cB) {
      if (closedA !== closedB) {
        issues.push('closed_mismatch');
      }
      if (nodesA.length !== nodesB.length) {
        issues.push('node_count');
      }

      if (closedA && closedB) {
        const areaA = getContourSignedArea(cA);
        const areaB = getContourSignedArea(cB);
        if ((areaA > 1e-3 && areaB < -1e-3) || (areaA < -1e-3 && areaB > 1e-3)) {
          windingMatch = false;
          issues.push('winding_reversed');
        }
        if (nodesA.length === nodesB.length && nodesA.length > 1) {
          const bCandidate = windingMatch ? nodesB : reverseBezierNodes(nodesB);
          startShiftSuggested = findOptimalClosedStartShift(nodesA, bCandidate);
          if (startShiftSuggested !== 0) {
            issues.push('start_point_shifted');
          }
        }
      } else if (!closedA && !closedB) {
        if (areOpenContoursReversed(nodesA, nodesB)) {
          windingMatch = false;
          issues.push('winding_reversed');
        }
      }
    } else {
      issues.push('node_count');
    }

    details.push({
      index: i,
      nodesA: nodesA.length,
      nodesB: nodesB.length,
      closedA,
      closedB,
      windingMatch,
      startShiftSuggested,
      needsAlignment: !windingMatch || startShiftSuggested !== 0,
      issues,
    });
  }

  if (countA !== countB) {
    return {
      status: 'contour_count_mismatch',
      compatible: false,
      alignable: false,
      contourCountA: countA,
      contourCountB: countB,
      contourDetails: details,
      summary: `注意: 輪郭数が異なります（A: ${countA} / B: ${countB}）— 50%で切り替わります`,
    };
  }

  const hasClosedMismatch = details.some((d) => d.closedA !== d.closedB);
  const hasNodeMismatch = details.some((d) => d.nodesA !== d.nodesB);
  const hasNeedsAlignment = details.some((d) => d.needsAlignment);

  if (hasClosedMismatch) {
    return {
      status: 'closed_mismatch',
      compatible: false,
      alignable: false,
      contourCountA: countA,
      contourCountB: countB,
      contourDetails: details,
      summary: '注意: 開輪郭と閉輪郭が混在しています（開輪郭として補間されます）',
    };
  }

  if (hasNodeMismatch) {
    return {
      status: 'node_count_mismatch',
      compatible: false,
      alignable: hasNeedsAlignment,
      contourCountA: countA,
      contourCountB: countB,
      contourDetails: details,
      summary: hasNeedsAlignment
        ? '輪郭数一致（頂点数が異なるためリサンプリング補間・パスの向き調整可）'
        : '輪郭数一致（自動リサンプリング補間）',
    };
  }

  if (hasNeedsAlignment) {
    return {
      status: 'alignable',
      compatible: true,
      alignable: true,
      contourCountA: countA,
      contourCountB: countB,
      contourDetails: details,
      summary: 'トポロジー一致（開始点・パスの向きの整列を推奨）',
    };
  }

  return {
    status: 'compatible',
    compatible: true,
    alignable: false,
    contourCountA: countA,
    contourCountB: countB,
    contourDetails: details,
    summary: 'トポロジー一致（1:1 頂点補間）',
  };
}

/**
 * Align targetContours (Master B) winding direction and closed-contour start node
 * to match referenceContours (Master A) without changing the rendered geometry.
 */
export function alignContoursToReference(
  referenceContours: PathContour[],
  targetContours: PathContour[]
): { contours: PathContour[]; changedCount: number } {
  const count = Math.min(referenceContours.length, targetContours.length);
  let changedCount = 0;

  const aligned = targetContours.map((cB, idx) => {
    if (idx >= count) return cB;
    const cA = referenceContours[idx];
    if (!cA || !cB || cB.nodes.length === 0) return cB;

    let nextNodes: BezierNode[] = cB.nodes.map((n) => ({
      ...n,
      handleIn: n.handleIn ? { x: n.handleIn.x, y: n.handleIn.y } : null,
      handleOut: n.handleOut ? { x: n.handleOut.x, y: n.handleOut.y } : null,
    }));
    let contourChanged = false;

    if (cA.closed && cB.closed) {
      const areaA = getContourSignedArea(cA);
      const areaB = getContourSignedArea(cB);
      if ((areaA > 1e-3 && areaB < -1e-3) || (areaA < -1e-3 && areaB > 1e-3)) {
        nextNodes = reverseBezierNodes(nextNodes);
        contourChanged = true;
      }

      if (cA.nodes.length === nextNodes.length && nextNodes.length > 1) {
        const bestShift = findOptimalClosedStartShift(cA.nodes, nextNodes);
        if (bestShift !== 0) {
          nextNodes = rotateBezierNodes(nextNodes, bestShift);
          contourChanged = true;
        }
      }
    } else if (!cA.closed && !cB.closed) {
      if (areOpenContoursReversed(cA.nodes, nextNodes)) {
        nextNodes = reverseBezierNodes(nextNodes);
        contourChanged = true;
      }
    }

    if (contourChanged) {
      changedCount++;
      return {
        ...cB,
        nodes: nextNodes,
      };
    }
    return cB;
  });

  return { contours: aligned, changedCount };
}
