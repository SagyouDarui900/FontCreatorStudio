import React, { useCallback, useEffect } from 'react';
import { PathContour } from '../../../types';
import { getLoadedPaperSync, preloadPaper } from '../../../utils/paperLoader';

export type BezierHandleType = 'node' | 'handleIn' | 'handleOut';

import {
  slantSingleContour,
  rotateSingleContour,
  rotateMultipleContours,
  scaleSingleContour,
  scaleMultipleContours,
  flipSingleContourH,
  flipMultipleContoursH,
  flipSingleContourV,
  flipMultipleContoursV,
  duplicateContour,
  duplicateMultipleContours,
  unionContours,
  reverseContour,
  smoothStrokeContour,
  smoothContoursPreservingShape,
  straightenWobblyContour,
  simplifyContour,
  convertContourToCorners,
  convertContourToSmooth,
  expandStrokeContours,
} from '../../../utils/path';
import {
  tryBooleanSubtractContours,
  tryBooleanIntersectContours,
  tryBooleanExcludeContours,
} from '../../../utils/vectorBoolean';
import {
  alignContours,
  distributeContours,
  AlignDirection,
  DistributeDirection,
} from '../../../utils/geometry/alignment';

export interface UseContourTransformsOptions {
  contours: PathContour[];
  contoursRef?: React.MutableRefObject<PathContour[]>;
  selectedContourIds: string[];
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<BezierHandleType | null>>;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  showCanvasToast: (title: string, desc?: string) => void;
  smoothStrength: 'light' | 'standard' | 'strong' | 'mild';
  smoothPreserveCorners: boolean;
  penStrokeWidth: number;
  penCapStyle: 'round' | 'butt' | 'square';
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  activeBrushSvgDRef: React.MutableRefObject<string>;
  activeEraserPathRef: React.RefObject<SVGPathElement | null>;
  activeEraserSvgDRef: React.MutableRefObject<string>;
  brushStrokePointsRef: React.MutableRefObject<any[]>;
  isGlyphLocked?: boolean;
}

export function useContourTransforms({
  contours,
  contoursRef,
  selectedContourIds,
  setSelectedContourIds,
  setSelectedContourId: _setSelectedContourId,
  setSelectedNodeId,
  setSelectedHandleType,
  onChangeContours,
  onCommitHistory,
  showCanvasToast,
  smoothStrength,
  smoothPreserveCorners,
  penStrokeWidth,
  penCapStyle,
  activeBrushPathRef,
  activeBrushSvgDRef,
  activeEraserPathRef,
  activeEraserSvgDRef,
  brushStrokePointsRef,
  isGlyphLocked = false,
}: UseContourTransformsOptions) {
  const blockIfLocked = useCallback(() => {
    if (!isGlyphLocked) return false;
    showCanvasToast('この文字は編集ロックされています', '解除してから編集してください');
    return true;
  }, [isGlyphLocked, showCanvasToast]);

  const commitContours = useCallback(
    (nextContours: PathContour[]) => {
      onCommitHistory?.();
      if (contoursRef) {
        contoursRef.current = nextContours;
      }
      onChangeContours(nextContours, onCommitHistory ? { skipHistory: true } : undefined);
    },
    [contoursRef, onChangeContours, onCommitHistory]
  );

  // Transform operations for active selection (single or batch)
  const handleSlantSelected = useCallback(
    (angleDeg: number) => {
      if (blockIfLocked()) return;
      if (selectedContourIds.length === 0) return;
      const liveContours = contoursRef?.current || contours;
      const updated = liveContours.map((c) =>
        selectedContourIds.includes(c.id) ? slantSingleContour(c, angleDeg) : c
      );
      commitContours(updated);
    },
    [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours]
  );

  const handleRotateSelected = useCallback(
    (angleDeg: number) => {
      if (blockIfLocked()) return;
      if (selectedContourIds.length === 0) return;
      const liveContours = contoursRef?.current || contours;
      if (selectedContourIds.length === 1) {
        const updated = liveContours.map((c) =>
          selectedContourIds.includes(c.id) ? rotateSingleContour(c, angleDeg) : c
        );
        commitContours(updated);
      } else {
        const selected = liveContours.filter((c) => selectedContourIds.includes(c.id));
        const rotated = rotateMultipleContours(selected, angleDeg);
        const rotatedMap = new Map(rotated.map((c) => [c.id, c]));
        commitContours(liveContours.map((c) => rotatedMap.get(c.id) || c));
      }
    },
    [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours]
  );

  const handleScaleSelected = useCallback(
    (factor: number) => {
      if (blockIfLocked()) return;
      if (selectedContourIds.length === 0) return;
      const liveContours = contoursRef?.current || contours;
      if (selectedContourIds.length === 1) {
        const updated = liveContours.map((c) =>
          selectedContourIds.includes(c.id) ? scaleSingleContour(c, factor, factor) : c
        );
        commitContours(updated);
      } else {
        const selected = liveContours.filter((c) => selectedContourIds.includes(c.id));
        const scaled = scaleMultipleContours(selected, factor, factor);
        const scaledMap = new Map(scaled.map((c) => [c.id, c]));
        commitContours(liveContours.map((c) => scaledMap.get(c.id) || c));
      }
    },
    [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours]
  );

  const handleFlipHSelected = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length === 0) return;
    const liveContours = contoursRef?.current || contours;
    if (selectedContourIds.length === 1) {
      const updated = liveContours.map((c) =>
        selectedContourIds.includes(c.id) ? flipSingleContourH(c) : c
      );
      commitContours(updated);
    } else {
      const selected = liveContours.filter((c) => selectedContourIds.includes(c.id));
      const flipped = flipMultipleContoursH(selected);
      const flippedMap = new Map(flipped.map((c) => [c.id, c]));
      commitContours(liveContours.map((c) => flippedMap.get(c.id) || c));
    }
  }, [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours]);

  const handleFlipVSelected = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length === 0) return;
    const liveContours = contoursRef?.current || contours;
    if (selectedContourIds.length === 1) {
      const updated = liveContours.map((c) =>
        selectedContourIds.includes(c.id) ? flipSingleContourV(c) : c
      );
      commitContours(updated);
    } else {
      const selected = liveContours.filter((c) => selectedContourIds.includes(c.id));
      const flipped = flipMultipleContoursV(selected);
      const flippedMap = new Map(flipped.map((c) => [c.id, c]));
      commitContours(liveContours.map((c) => flippedMap.get(c.id) || c));
    }
  }, [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours]);

  const handleDuplicateSelected = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length === 0) return;
    const liveContours = contoursRef?.current || contours;
    if (selectedContourIds.length === 1) {
      const target = liveContours.find((c) => c.id === selectedContourIds[0]);
      if (!target) return;
      const dup = duplicateContour(target, 40, 40);
      commitContours([...liveContours, dup]);
      setSelectedContourIds([dup.id]);
      setSelectedNodeId(null);
      setSelectedHandleType(null);
    } else {
      const selected = liveContours.filter((c) => selectedContourIds.includes(c.id));
      const dups = duplicateMultipleContours(selected, 40, 40);
      commitContours([...liveContours, ...dups]);
      setSelectedContourIds(dups.map((d) => d.id));
      setSelectedNodeId(null);
      setSelectedHandleType(null);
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
  ]);

  const handleDeleteSelected = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length === 0) return;
    const liveContours = contoursRef?.current || contours;
    const remaining = liveContours.filter((c) => !selectedContourIds.includes(c.id));
    if (remaining.length === 0) {
      if (activeBrushPathRef.current) {
        activeBrushPathRef.current.setAttribute('d', '');
      }
      activeBrushSvgDRef.current = '';
      if (activeEraserPathRef.current) {
        activeEraserPathRef.current.setAttribute('d', '');
      }
      activeEraserSvgDRef.current = '';
      brushStrokePointsRef.current = [];
    }
    commitContours(remaining);
    setSelectedContourIds([]);
    setSelectedNodeId(null);
    setSelectedHandleType(null);
  }, [
    blockIfLocked,
    contours,
    contoursRef,
    selectedContourIds,
    commitContours,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    activeBrushPathRef,
    activeBrushSvgDRef,
    activeEraserPathRef,
    activeEraserSvgDRef,
    brushStrokePointsRef,
  ]);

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
    handleSlantSelected,
    handleRotateSelected,
    handleScaleSelected,
    handleFlipHSelected,
    handleFlipVSelected,
    handleDuplicateSelected,
    handleDeleteSelected,
    handleMergeSelectedContours,
    handleSubtractSelectedContours,
    handleIntersectSelectedContours,
    handleExcludeSelectedContours,
    handleReverseWindingSelected,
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
