import React, { useCallback, useEffect } from 'react';
import { PathContour } from '../../../types';
import { getLoadedPaperSync, preloadPaper } from '../../../utils/paperLoader';
import { unionContours, reverseContour } from '../../../utils/path';
import {
  tryBooleanSubtractContours,
  tryBooleanIntersectContours,
  tryBooleanExcludeContours,
} from '../../../utils/vectorBoolean';
import type { BezierHandleType } from './useContourTransforms';

interface UseContourBooleanOpsOptions {
  contours: PathContour[];
  contoursRef?: React.MutableRefObject<PathContour[]>;
  selectedContourIds: string[];
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<BezierHandleType | null>>;
  blockIfLocked: () => boolean;
  commitContours: (nextContours: PathContour[]) => void;
  showCanvasToast: (title: string, desc?: string) => void;
}

export function useContourBooleanOps({
  contours,
  contoursRef,
  selectedContourIds,
  setSelectedContourIds,
  setSelectedNodeId,
  setSelectedHandleType,
  blockIfLocked,
  commitContours,
  showCanvasToast,
}: UseContourBooleanOpsOptions) {
  useEffect(() => {
    if (selectedContourIds.length >= 2) {
      preloadPaper();
    }
  }, [selectedContourIds.length]);

  // Merge / Union selected contours into a single path or resolve single-stroke cursive overlaps
  const handleMergeSelectedContours = useCallback(() => {
    if (blockIfLocked()) return;
    const liveContours = contoursRef?.current || contours;
    const isExplicit = selectedContourIds.length > 0;
    const targets = isExplicit
      ? liveContours.filter((c) => selectedContourIds.includes(c.id))
      : liveContours;

    if (targets.length === 0) {
      showCanvasToast('対象となる輪郭がありません');
      return;
    }

    const merged = unionContours(targets, 1.2, true);
    if (merged.length === 0) {
      showCanvasToast('重なり白抜き解消に失敗しました');
      return;
    }
    // unionContours returns the input unchanged when there is nothing to
    // merge (no overlaps, no self-intersection). Do not report that as a
    // successful merge, and do not commit a no-op change to history.
    if (merged.length === targets.length && merged.every((m) => targets.includes(m))) {
      showCanvasToast('結合する重なりがありませんでした', '重なっているパスを選択して実行してください');
      return;
    }

    const otherContours = isExplicit
      ? liveContours.filter((c) => !selectedContourIds.includes(c.id))
      : [];
    const newContours = [...otherContours, ...merged];
    commitContours(newContours);
    setSelectedContourIds(merged.map((m) => m.id));
    setSelectedNodeId(null);
    setSelectedHandleType(null);

    if (targets.length === 1) {
      showCanvasToast(
        '一筆書きの交差・重なり白抜きを解消しました',
        '交差ループが融解され、滑らかな単一輪郭になりました'
      );
    } else {
      showCanvasToast(
        `${targets.length}個のパスを結合し、白抜きを解消しました`,
        `重なりが結合され、${merged.length}個の輪郭になりました`
      );
    }
  }, [
    blockIfLocked,
    contours,
    contoursRef,
    selectedContourIds,
    commitContours,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    showCanvasToast,
  ]);

  // Boolean Difference (型抜き): Subtract cutter paths from base path
  const handleSubtractSelectedContours = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length < 2) {
      showCanvasToast('型抜きには2つ以上のパスを選択してください');
      return;
    }
    const liveContours = contoursRef?.current || contours;
    const selected = liveContours.filter((c) => selectedContourIds.includes(c.id));
    const base = [selected[0]];
    const cutters = selected.slice(1);
    if (!getLoadedPaperSync()) {
      preloadPaper();
      showCanvasToast('結合エンジンを読み込み中です', '少し待ってからもう一度実行してください');
      return;
    }
    const result = tryBooleanSubtractContours(base, cutters);
    if (!result.ok) {
      showCanvasToast('型抜きに失敗しました');
      return;
    }
    if (result.contours.length === 0) {
      showCanvasToast('型抜き結果が空になりました');
      return;
    }
    const other = liveContours.filter((c) => !selectedContourIds.includes(c.id));
    const updated = [...other, ...result.contours];
    commitContours(updated);
    setSelectedContourIds(result.contours.map((r) => r.id));
    setSelectedNodeId(null);
    setSelectedHandleType(null);
    showCanvasToast('パスを型抜き（前面で背面を切り抜き）しました');
  }, [
    blockIfLocked,
    contours,
    contoursRef,
    selectedContourIds,
    commitContours,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    showCanvasToast,
  ]);

  // Boolean Intersection (交差): Keep only overlapping region
  const handleIntersectSelectedContours = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length < 2) {
      showCanvasToast('交差には2つ以上のパスを選択してください');
      return;
    }
    const liveContours = contoursRef?.current || contours;
    const selected = liveContours.filter((c) => selectedContourIds.includes(c.id));
    const base = [selected[0]];
    const cutters = selected.slice(1);
    if (!getLoadedPaperSync()) {
      preloadPaper();
      showCanvasToast('結合エンジンを読み込み中です', '少し待ってからもう一度実行してください');
      return;
    }
    const result = tryBooleanIntersectContours(base, cutters);
    if (!result.ok) {
      showCanvasToast('交差の計算に失敗しました');
      return;
    }
    if (result.contours.length === 0) {
      showCanvasToast('交差部分がありませんでした');
      return;
    }
    const other = liveContours.filter((c) => !selectedContourIds.includes(c.id));
    const updated = [...other, ...result.contours];
    commitContours(updated);
    setSelectedContourIds(result.contours.map((r) => r.id));
    setSelectedNodeId(null);
    setSelectedHandleType(null);
    showCanvasToast('パスの交差重なり部分を抽出しました');
  }, [
    blockIfLocked,
    contours,
    contoursRef,
    selectedContourIds,
    commitContours,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    showCanvasToast,
  ]);

  // Boolean Exclude (排他 / XOR): Keep non-overlapping regions only
  const handleExcludeSelectedContours = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length < 2) {
      showCanvasToast('排他には2つ以上のパスを選択してください');
      return;
    }
    const liveContours = contoursRef?.current || contours;
    const selected = liveContours.filter((c) => selectedContourIds.includes(c.id));
    const base = [selected[0]];
    const cutters = selected.slice(1);
    if (!getLoadedPaperSync()) {
      preloadPaper();
      showCanvasToast('結合エンジンを読み込み中です', '少し待ってからもう一度実行してください');
      return;
    }
    const result = tryBooleanExcludeContours(base, cutters);
    if (!result.ok) {
      showCanvasToast('排他の計算に失敗しました');
      return;
    }
    if (result.contours.length === 0) {
      showCanvasToast('排他結果が空になりました');
      return;
    }
    const other = liveContours.filter((c) => !selectedContourIds.includes(c.id));
    const updated = [...other, ...result.contours];
    commitContours(updated);
    setSelectedContourIds(result.contours.map((r) => r.id));
    setSelectedNodeId(null);
    setSelectedHandleType(null);
    showCanvasToast('パスの重なりを除いた領域（排他）を作成しました');
  }, [
    blockIfLocked,
    contours,
    contoursRef,
    selectedContourIds,
    commitContours,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    showCanvasToast,
  ]);

  // Reverse / Flip Winding Order (時計回り ⇄ 反時計回り) to fix transparent overlaps or create holes
  const handleReverseWindingSelected = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length === 0) return;
    const liveContours = contoursRef?.current || contours;
    const targets = liveContours.filter((c) => selectedContourIds.includes(c.id));
    if (targets.length === 0) return;
    const hasOpen = targets.some((c) => !c.closed);
    const hasClosed = targets.some((c) => c.closed);
    const updated = liveContours.map((c) => {
      if (!selectedContourIds.includes(c.id)) return c;
      return reverseContour(c);
    });
    commitContours(updated);
    if (hasOpen && !hasClosed) {
      showCanvasToast('開いたパスの始点・終点を反転しました');
    } else if (hasOpen && hasClosed) {
      showCanvasToast(
        '輪郭の向きを反転しました',
        '閉輪郭は白抜き/黒塗り、開輪郭は描画方向が反転します'
      );
    } else {
      showCanvasToast(
        '輪郭の向き（回転方向）を反転しました',
        '重なりが白抜き/黒塗りに反転します'
      );
    }
  }, [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours, showCanvasToast]);

  return {
    handleMergeSelectedContours,
    handleSubtractSelectedContours,
    handleIntersectSelectedContours,
    handleExcludeSelectedContours,
    handleReverseWindingSelected,
  };
}
