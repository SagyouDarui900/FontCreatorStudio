import React, { useCallback } from 'react';
import { PathContour } from '../../../types';
import {
  smoothStrokeContour,
  smoothContoursPreservingShape,
  straightenWobblyContour,
  simplifyContour,
  convertContourToCorners,
  convertContourToSmooth,
  expandStrokeContours,
} from '../../../utils/path';
import {
  alignContours,
  distributeContours,
  AlignDirection,
  DistributeDirection,
} from '../../../utils/geometry/alignment';
import type { BezierHandleType } from './useContourTransforms';

interface UseContourOptimizeOpsOptions {
  contours: PathContour[];
  contoursRef?: React.MutableRefObject<PathContour[]>;
  selectedContourIds: string[];
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<BezierHandleType | null>>;
  blockIfLocked: () => boolean;
  commitContours: (nextContours: PathContour[]) => void;
  showCanvasToast: (title: string, desc?: string) => void;
  smoothStrength: 'light' | 'standard' | 'strong' | 'mild';
  smoothPreserveCorners: boolean;
  penStrokeWidth: number;
  penCapStyle: 'round' | 'butt' | 'square';
}

export function useContourOptimizeOps({
  contours,
  contoursRef,
  selectedContourIds,
  setSelectedContourIds,
  setSelectedNodeId,
  setSelectedHandleType,
  blockIfLocked,
  commitContours,
  showCanvasToast,
  smoothStrength,
  smoothPreserveCorners,
  penStrokeWidth,
  penCapStyle,
}: UseContourOptimizeOpsOptions) {
  const defaultLevel: 'mild' | 'standard' | 'strong' =
    smoothStrength === 'light' ? 'mild' : smoothStrength;

  const handleSmoothStrokeAll = useCallback(
    (
      level: 'mild' | 'standard' | 'strong' = defaultLevel,
      preserveCorners: boolean = smoothPreserveCorners
    ) => {
      if (blockIfLocked()) return;
      const liveContours = contoursRef?.current || contours;
      if (liveContours.length === 0) return;
      const result = smoothContoursPreservingShape(liveContours, { level, preserveCorners });
      commitContours(result.contours);

      const levelName = level === 'mild' ? 'マイルド' : level === 'strong' ? '強力' : '標準';
      showCanvasToast(
        `全ストロークを一括平滑化 (${levelName})`,
        `全パーツ合計: ${result.totalOriginalPoints}点 → ${result.totalReducedPoints}点 (-${result.totalReductionPercent}% 削減)`
      );
    },
    [blockIfLocked, contours, contoursRef, commitContours, showCanvasToast, defaultLevel, smoothPreserveCorners]
  );

  // Shape-Preserving Stroke Smoothing & Anchor Point Reduction
  const handleSmoothStrokeSelected = useCallback(
    (
      level: 'mild' | 'standard' | 'strong' = defaultLevel,
      preserveCorners: boolean = smoothPreserveCorners
    ) => {
      if (blockIfLocked()) return;
      if (selectedContourIds.length === 0) {
        handleSmoothStrokeAll(level, preserveCorners);
        return;
      }
      const liveContours = contoursRef?.current || contours;
      const updated = liveContours.map((c) => {
        if (!selectedContourIds.includes(c.id)) return c;
        return smoothStrokeContour(c, { level, preserveCorners }).contour;
      });
      commitContours(updated);

      const levelName = level === 'mild' ? 'マイルド' : level === 'strong' ? '強力' : '標準';
      showCanvasToast(
        `選択パスを平滑化 (${levelName})`,
        `${selectedContourIds.length}個のパスのアンカーポイント最適化完了`
      );
    },
    [
      blockIfLocked,
      contours,
      contoursRef,
      selectedContourIds,
      handleSmoothStrokeAll,
      commitContours,
      showCanvasToast,
      defaultLevel,
      smoothPreserveCorners,
    ]
  );

  const handleStraightenWobblyAll = useCallback(() => {
    if (blockIfLocked()) return;
    const liveContours = contoursRef?.current || contours;
    if (liveContours.length === 0) return;
    const updated = liveContours.map((c) => straightenWobblyContour(c));
    commitContours(updated);
    showCanvasToast('全ストロークの歪み・うねりを直線化補正しました', `${liveContours.length}個のパーツ`);
  }, [blockIfLocked, contours, contoursRef, commitContours, showCanvasToast]);

  // 1-Click Straighten & De-wobble wobbly strokes
  const handleStraightenWobblySelected = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length === 0) {
      handleStraightenWobblyAll();
      return;
    }
    const liveContours = contoursRef?.current || contours;
    const updated = liveContours.map((c) => {
      if (!selectedContourIds.includes(c.id)) return c;
      return straightenWobblyContour(c);
    });
    commitContours(updated);
    showCanvasToast('選択パスの歪み・うねりを直線化補正しました', `${selectedContourIds.length}個のパーツ`);
  }, [blockIfLocked, contours, contoursRef, selectedContourIds, handleStraightenWobblyAll, commitContours, showCanvasToast]);

  // Path Simplification & Curvature Conversions
  const handleSimplifyAll = useCallback(
    (tolerance: number = 6) => {
      if (blockIfLocked()) return;
      const liveContours = contoursRef?.current || contours;
      if (liveContours.length === 0) return;
      const simplified = liveContours.map((c) => simplifyContour(c, tolerance));
      commitContours(simplified);
    },
    [blockIfLocked, contours, contoursRef, commitContours]
  );

  const handleSimplifySelected = useCallback(
    (tolerance: number = 6) => {
      if (blockIfLocked()) return;
      if (selectedContourIds.length === 0) return;
      const liveContours = contoursRef?.current || contours;
      const updated = liveContours.map((c) =>
        selectedContourIds.includes(c.id) ? simplifyContour(c, tolerance) : c
      );
      commitContours(updated);
    },
    [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours]
  );

  const handleConvertToCornersSelected = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length === 0) return;
    const liveContours = contoursRef?.current || contours;
    const updated = liveContours.map((c) =>
      selectedContourIds.includes(c.id) ? convertContourToCorners(c) : c
    );
    commitContours(updated);
  }, [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours]);

  const handleConvertToSmoothSelected = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length === 0) return;
    const liveContours = contoursRef?.current || contours;
    const updated = liveContours.map((c) =>
      selectedContourIds.includes(c.id) ? convertContourToSmooth(c) : c
    );
    commitContours(updated);
  }, [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours]);

  const handleToggleClosedSelected = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length === 0) return;
    const liveContours = contoursRef?.current || contours;
    let skippedShortOpen = false;
    let changed = false;
    const updated = liveContours.map((c) => {
      if (!selectedContourIds.includes(c.id)) return c;
      if (!c.closed && c.nodes.length < 3) {
        skippedShortOpen = true;
        return c;
      }
      changed = true;
      return { ...c, closed: !c.closed };
    });
    if (changed) {
      commitContours(updated);
    }
    if (skippedShortOpen) {
      showCanvasToast('2点以下の開いたパスは閉じられません', '3点以上の頂点を追加してから閉じてください');
    }
  }, [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours, showCanvasToast]);

  const handleExpandStrokeSelected = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length === 0) return;
    const liveContours = contoursRef?.current || contours;
    const targetContours = liveContours.filter((c) => selectedContourIds.includes(c.id));
    const nonTargetContours = liveContours.filter((c) => !selectedContourIds.includes(c.id));
    const expanded = expandStrokeContours(targetContours, penStrokeWidth, penCapStyle);
    if (expanded && expanded.length > 0) {
      commitContours([...nonTargetContours, ...expanded]);
      setSelectedContourIds(expanded.map((e) => e.id));
      setSelectedNodeId(null);
      setSelectedHandleType(null);
      showCanvasToast(
        `選択パスを太さ ${penStrokeWidth}px の線輪郭に変換しました`,
        `${expanded.length} 個の輪郭 (端点: ${penCapStyle === 'round' ? '丸' : penCapStyle === 'butt' ? '平' : '角'})`
      );
    } else {
      showCanvasToast('線輪郭に変換できませんでした', '対象のパス形状や太さを確認してください');
    }
  }, [
    blockIfLocked,
    contours,
    contoursRef,
    selectedContourIds,
    penStrokeWidth,
    penCapStyle,
    commitContours,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    showCanvasToast,
  ]);

  const handleAlignSelected = useCallback(
    (direction: AlignDirection) => {
      if (blockIfLocked()) return;
      if (selectedContourIds.length === 0) {
        showCanvasToast('整列するパスを選択してください');
        return;
      }
      if (!direction.startsWith('emBox') && selectedContourIds.length < 2) {
        showCanvasToast('整列には2つ以上のパスを選択してください');
        return;
      }
      const liveContours = contoursRef?.current || contours;
      const updated = alignContours(liveContours, selectedContourIds, direction);
      commitContours(updated);
      showCanvasToast('パスを整列しました');
    },
    [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours, showCanvasToast]
  );

  const handleDistributeSelected = useCallback(
    (direction: DistributeDirection) => {
      if (blockIfLocked()) return;
      if (selectedContourIds.length < 3) {
        showCanvasToast('等間隔分布には3つ以上のパスが必要です');
        return;
      }
      const liveContours = contoursRef?.current || contours;
      const updated = distributeContours(liveContours, selectedContourIds, direction);
      commitContours(updated);
      showCanvasToast('パスを等間隔に分布しました');
    },
    [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours, showCanvasToast]
  );

  return {
    handleSmoothStrokeAll,
    handleSmoothStrokeSelected,
    handleStraightenWobblyAll,
    handleStraightenWobblySelected,
    handleSimplifyAll,
    handleSimplifySelected,
    handleConvertToCornersSelected,
    handleConvertToSmoothSelected,
    handleToggleClosedSelected,
    handleExpandStrokeSelected,
    handleAlignSelected,
    handleDistributeSelected,
  };
}
