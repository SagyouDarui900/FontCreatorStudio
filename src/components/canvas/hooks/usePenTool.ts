import React, { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { PathContour, BezierNode, SpiroPointType, ToolMode } from '../../../types';
import {
  contoursToSvgPath,
  unionContours,
  hasContourIntersections,
  expandStrokeContours,
} from '../../../utils/path';
import { setPenMousePos, resetPenInteractionMeta } from '../penMouseStore';
import { STORAGE_KEYS, getStorageItem, setStorageItem } from '../../../utils/storageKeys';
import { solveHybridSpiroContourNodes } from './pointerPenDownAction';

interface UsePenToolOptions {
  toolMode?: ToolMode;
  contours: PathContour[];
  contoursRef?: React.MutableRefObject<PathContour[]>;
  autoResolveBrushOverlap: boolean;
  containerRef?: React.RefObject<HTMLDivElement | null>;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  showCanvasToast: (message: string, subText?: string) => void;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<'handleIn' | 'handleOut' | 'node' | null>>;
  isGlyphLocked?: boolean;
}

/**
 * Mirrors start handleOut -> handleIn and end handleIn -> handleOut for smooth/symmetric nodes
 * when closing a pen path so closing via button/shortcut matches clicking the start point.
 */
export function applyClosingHandleSymmetry(
  nodes: BezierNode[],
  skipStartMirror: boolean = false
): BezierNode[] {
  if (nodes.length < 3) return nodes;
  const nextNodes = nodes.map((node) => ({ ...node }));
  const startNode = nextNodes[0];
  const lastIdx = nextNodes.length - 1;
  const lastNode = nextNodes[lastIdx];

  if (
    !skipStartMirror &&
    startNode.handleOut &&
    !startNode.handleIn &&
    (startNode.type === 'smooth' || startNode.type === 'symmetric')
  ) {
    const hdx = startNode.handleOut.x - startNode.x;
    const hdy = startNode.handleOut.y - startNode.y;
    nextNodes[0] = {
      ...startNode,
      handleIn: {
        x: Number((startNode.x - hdx).toFixed(2)),
        y: Number((startNode.y - hdy).toFixed(2)),
      },
    };
  }

  if (
    lastIdx > 0 &&
    lastNode.handleIn &&
    !lastNode.handleOut &&
    (lastNode.type === 'smooth' || lastNode.type === 'symmetric')
  ) {
    const ldx = lastNode.x - lastNode.handleIn.x;
    const ldy = lastNode.y - lastNode.handleIn.y;
    nextNodes[lastIdx] = {
      ...lastNode,
      handleOut: {
        x: Number((lastNode.x + ldx).toFixed(2)),
        y: Number((lastNode.y + ldy).toFixed(2)),
      },
    };
  }

  return nextNodes;
}

export function usePenTool({
  contours,
  contoursRef,
  autoResolveBrushOverlap,
  onChangeContours,
  onCommitHistory,
  showCanvasToast,
  setSelectedContourId,
  setSelectedContourIds,
  setSelectedNodeId,
  setSelectedHandleType,
  isGlyphLocked = false,
}: UsePenToolOptions) {
  const [penStrokeWidth, setPenStrokeWidth] = useState<number>(() => {
    const saved = getStorageItem(STORAGE_KEYS.PEN_STROKE_WIDTH);
    if (saved) {
      const parsed = parseInt(saved, 10);
      if (!isNaN(parsed) && parsed >= 2 && parsed <= 300) return parsed;
    }
    return 36;
  });

  const [penCapStyle, setPenCapStyle] = useState<'round' | 'butt' | 'square'>(() => {
    const saved = getStorageItem(STORAGE_KEYS.PEN_CAP_STYLE);
    if (saved === 'round' || saved === 'butt' || saved === 'square') return saved;
    return 'round';
  });

  const [showPenStrokeMenu, setShowPenStrokeMenu] = useState<boolean>(false);

  const handleSetPenStrokeWidth = useCallback((width: number) => {
    const clamped = Math.max(2, Math.min(300, Math.round(width)));
    setPenStrokeWidth(clamped);
    setStorageItem(STORAGE_KEYS.PEN_STROKE_WIDTH, String(clamped));
  }, []);

  const handleResetPenStrokeWidth = useCallback(() => {
    setPenStrokeWidth(36);
    try {
      localStorage.removeItem(STORAGE_KEYS.PEN_STROKE_WIDTH.primary);
      STORAGE_KEYS.PEN_STROKE_WIDTH.legacy?.forEach((k) => localStorage.removeItem(k));
    } catch {}
  }, []);

  const handleSetPenCapStyle = useCallback((style: 'round' | 'butt' | 'square') => {
    setPenCapStyle(style);
    setStorageItem(STORAGE_KEYS.PEN_CAP_STYLE, style);
  }, []);

  useEffect(() => {
    const syncPenPrefs = (ev?: Event) => {
      const isResetAll =
        ev instanceof CustomEvent && Boolean((ev.detail as { resetAll?: boolean } | undefined)?.resetAll);
      const detail = (ev as CustomEvent<{ keys?: string[] }> | undefined)?.detail;
      const relevantKeys: string[] = [
        STORAGE_KEYS.PEN_STROKE_WIDTH.primary,
        STORAGE_KEYS.PEN_CAP_STYLE.primary,
      ];
      if (!isResetAll && detail?.keys && !detail.keys.some((k) => relevantKeys.includes(k))) {
        return;
      }
      const savedWidth = getStorageItem(STORAGE_KEYS.PEN_STROKE_WIDTH);
      if (savedWidth !== null) {
        const parsed = parseInt(savedWidth, 10);
        if (!isNaN(parsed) && parsed >= 2 && parsed <= 300) {
          setPenStrokeWidth(parsed);
        }
      } else if (isResetAll) {
        setPenStrokeWidth(36);
      }
      const savedCap = getStorageItem(STORAGE_KEYS.PEN_CAP_STYLE);
      if (savedCap === 'round' || savedCap === 'butt' || savedCap === 'square') {
        setPenCapStyle(savedCap);
      } else if (isResetAll) {
        setPenCapStyle('round');
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === STORAGE_KEYS.PEN_STROKE_WIDTH.primary ||
        e.key === STORAGE_KEYS.PEN_CAP_STYLE.primary
      ) {
        syncPenPrefs();
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('fcs_local_prefs_changed', syncPenPrefs);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('fcs_local_prefs_changed', syncPenPrefs);
    };
  }, []);

  const [activePenContour, setActivePenContourState] = useState<PathContour | null>(null);
  const activePenContourRef = useRef<PathContour | null>(null);
  const setActivePenContour = useCallback(
    (action: React.SetStateAction<PathContour | null>) => {
      const next =
        typeof action === 'function'
          ? (action as (prev: PathContour | null) => PathContour | null)(
              activePenContourRef.current
            )
          : action;
      activePenContourRef.current = next;
      setActivePenContourState(next);
    },
    []
  );

  // Undo the last placed node in the active pen path
  const handleUndoPenNode = useCallback(() => {
    const currentContour = activePenContourRef.current;
    if (!currentContour) return;
    if (currentContour.nodes.length <= 1) {
      setActivePenContour(null);
      setPenMousePos(null);
      resetPenInteractionMeta();
      setSelectedNodeId(null);
      setSelectedHandleType(null);
      showCanvasToast('パスを消去しました');
    } else {
      const spiroMeta = currentContour.spiroMeta;
      const anchorIndex = spiroMeta?.anchorIndex ?? 0;
      if (spiroMeta?.enabled) {
        const remainingPoints = spiroMeta.points.slice(0, -1);
        if (anchorIndex > 0 && remainingPoints.length <= 1) {
          const restoredNodes = currentContour.nodes.slice(0, anchorIndex + 1).map((n, idx, arr) =>
            idx === arr.length - 1 ? { ...n, handleOut: null } : n
          );
          setActivePenContour({
            ...currentContour,
            spiroMeta: undefined,
            nodes: restoredNodes,
          });
          setSelectedNodeId(restoredNodes[restoredNodes.length - 1].id);
          showCanvasToast('直前の頂点を取り消しました', `残り ${restoredNodes.length} 点`);
          return;
        }
        const remainingNodes = solveHybridSpiroContourNodes(
          currentContour.nodes,
          remainingPoints,
          false,
          anchorIndex
        );
        if (remainingNodes.length === 0) {
          setActivePenContour(null);
          setSelectedNodeId(null);
          setSelectedHandleType(null);
          showCanvasToast('パスを消去しました');
          return;
        }
        setActivePenContour({
          ...currentContour,
          nodes: remainingNodes,
          spiroMeta: {
            enabled: true,
            points: remainingPoints,
            anchorIndex,
          },
        });
        setSelectedNodeId(remainingNodes[remainingNodes.length - 1].id);
        showCanvasToast('直前の頂点を取り消しました', `残り ${remainingNodes.length} 点`);
        return;
      }
      const remainingNodes = currentContour.nodes.slice(0, -1);
      if (remainingNodes.length === 0) {
        setActivePenContour(null);
        setSelectedNodeId(null);
        setSelectedHandleType(null);
        showCanvasToast('パスを消去しました');
        return;
      }
      setActivePenContour({
        ...currentContour,
        nodes: remainingNodes,
      });
      setSelectedNodeId(remainingNodes[remainingNodes.length - 1].id);
      showCanvasToast('直前の頂点を取り消しました', `残り ${remainingNodes.length} 点`);
    }
  }, [setActivePenContour, setSelectedHandleType, setSelectedNodeId, showCanvasToast]);

  // Toggle the last placed vertex between corner and smooth/curve (triggered by C shortcut while drawing)
  const handleToggleActivePenLastNodeType = useCallback(() => {
    const currentContour = activePenContourRef.current;
    if (!currentContour || currentContour.nodes.length === 0) return;

    if (currentContour.spiroMeta?.enabled && currentContour.spiroMeta.points.length > 0) {
      const pts = currentContour.spiroMeta.points;
      const lastPt = pts[pts.length - 1];
      const nextSpiroType: SpiroPointType = lastPt.type === 'corner' ? 'g4' : 'corner';
      const nextPts = pts.map((pt, idx) =>
        idx === pts.length - 1 ? { ...pt, type: nextSpiroType } : pt
      );
      const anchorIndex = currentContour.spiroMeta.anchorIndex ?? 0;
      const solvedNodes = solveHybridSpiroContourNodes(
        currentContour.nodes,
        nextPts,
        false,
        anchorIndex
      );
      setActivePenContour({
        ...currentContour,
        nodes: solvedNodes,
        spiroMeta: {
          enabled: true,
          points: nextPts,
          anchorIndex,
        },
      });
      showCanvasToast(
        nextSpiroType === 'corner' ? '最後の頂点を「角」に切替' : '最後の頂点を「G4曲線」に切替'
      );
      return;
    }

    const lastIdx = currentContour.nodes.length - 1;
    const lastNode = currentContour.nodes[lastIdx];
    const hasOutOrSmooth = lastNode.type !== 'corner' || Boolean(lastNode.handleOut);
    if (hasOutOrSmooth) {
      const nextNodes = currentContour.nodes.map((node, idx) =>
        idx === lastIdx
          ? {
              ...node,
              type: 'corner' as const,
              handleOut: null,
            }
          : node
      );
      setActivePenContour({ ...currentContour, nodes: nextNodes });
      showCanvasToast('最後の頂点を直線（角）に切替');
    } else if (lastNode.handleIn) {
      const nextOut = {
        x: Number((lastNode.x - (lastNode.handleIn.x - lastNode.x)).toFixed(2)),
        y: Number((lastNode.y - (lastNode.handleIn.y - lastNode.y)).toFixed(2)),
      };
      const nextNodes = currentContour.nodes.map((node, idx) =>
        idx === lastIdx
          ? {
              ...node,
              type: 'smooth' as const,
              handleOut: nextOut,
            }
          : node
      );
      setActivePenContour({ ...currentContour, nodes: nextNodes });
      showCanvasToast('最後の頂点をスムーズ曲線に切替');
    } else {
      showCanvasToast('ハンドルがない直線頂点です', '次の点をドラッグすると曲線になります');
    }
  }, [setActivePenContour, showCanvasToast]);

  // Reset/Discard the entire in-progress pen path
  const handleResetPenContour = useCallback(() => {
    const currentContour = activePenContourRef.current;
    if (currentContour) {
      const count = currentContour.nodes.length;
      setActivePenContour(null);
      setPenMousePos(null);
      resetPenInteractionMeta();
      setSelectedNodeId(null);
      setSelectedHandleType(null);
      showCanvasToast('作図中のパスをリセット・破棄しました', `${count} 点を消去`);
    }
  }, [setActivePenContour, setSelectedHandleType, setSelectedNodeId, showCanvasToast]);

  // Finish and commit the in-progress pen path
  const handleFinishPenContour = useCallback(
    (closed: boolean = false, customStrokeWidth?: number) => {
      const currentContour = activePenContourRef.current;
      if (!currentContour || currentContour.nodes.length === 0) return;
      if (isGlyphLocked) {
        setActivePenContour(null);
        setPenMousePos(null);
        resetPenInteractionMeta();
        setSelectedNodeId(null);
        setSelectedHandleType(null);
        showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
        return;
      }
      if (currentContour.nodes.length === 1) {
        showCanvasToast('パスには2点以上の頂点が必要です', '作図を継続またはEscでキャンセル');
        return;
      }
      // Clear ref synchronously before committing so StrictMode double-invocation
      // or rapid tool switching cannot commit the same contour twice.
      activePenContourRef.current = null;
      setShowPenStrokeMenu(false);

      const targetWidth = customStrokeWidth ?? penStrokeWidth;
      const baseContours = contoursRef?.current || contours;

      if (!closed) {
        try {
          const rawContour: PathContour = {
            ...currentContour,
            closed: false,
          };
          const expanded = expandStrokeContours([rawContour], targetWidth, penCapStyle);
          if (expanded && expanded.length > 0) {
            let resultContours = expanded;
            let didSelfMerge = false;
            if (autoResolveBrushOverlap && hasContourIntersections(expanded)) {
              try {
                const selfMerged = unionContours(expanded, 1.2, false);
                if (selfMerged && selfMerged.length > 0) {
                  resultContours = selfMerged;
                  didSelfMerge = true;
                }
              } catch (e) {
                console.warn('Stroke self-merge fallback:', e);
              }
            }

            const nextContours = [...baseContours, ...resultContours];
            onCommitHistory?.();
            if (contoursRef) {
              contoursRef.current = nextContours;
            }
            onChangeContours(nextContours, { skipHistory: true });
            setSelectedContourId(null);
            setSelectedContourIds([]);
            setActivePenContour(null);
            setPenMousePos(null);
            resetPenInteractionMeta();
            setSelectedNodeId(null);
            setSelectedHandleType(null);
            showCanvasToast(
              `太さ ${targetWidth}px の線として確定しました`,
              `${resultContours.length} 個の輪郭 (端点: ${penCapStyle === 'round' ? '丸' : penCapStyle === 'butt' ? '平' : '角'})${didSelfMerge ? '・交差を自動結合しました' : ''}`
            );
            return;
          }
        } catch (err) {
          console.warn('Pen stroke expansion fallback:', err);
        }
      }

      const spiroAnchorIndex = currentContour.spiroMeta?.anchorIndex ?? 0;
      const finalizedNodes =
        currentContour.spiroMeta?.enabled
          ? spiroAnchorIndex > 0
            ? closed && currentContour.nodes.length >= 3
              ? applyClosingHandleSymmetry(
                  solveHybridSpiroContourNodes(
                    currentContour.nodes,
                    currentContour.spiroMeta.points,
                    false,
                    spiroAnchorIndex
                  ),
                  false
                )
              : solveHybridSpiroContourNodes(
                  currentContour.nodes,
                  currentContour.spiroMeta.points,
                  false,
                  spiroAnchorIndex
                )
            : solveHybridSpiroContourNodes(
                currentContour.nodes,
                currentContour.spiroMeta.points,
                closed,
                0
              )
          : closed && currentContour.nodes.length >= 3
          ? applyClosingHandleSymmetry(currentContour.nodes, false)
          : currentContour.nodes;

      const finalized: PathContour = {
        ...currentContour,
        closed,
        nodes: finalizedNodes,
      };

      if (closed && autoResolveBrushOverlap && hasContourIntersections([finalized])) {
        try {
          const selfMerged = unionContours([finalized], 1.2, true);
          if (selfMerged && selfMerged.length > 0) {
            const nextContours = [...baseContours, ...selfMerged];
            onCommitHistory?.();
            if (contoursRef) {
              contoursRef.current = nextContours;
            }
            onChangeContours(nextContours, { skipHistory: true });
            setSelectedContourId(selfMerged[0]?.id ?? null);
            setSelectedContourIds(selfMerged.map((c) => c.id));
            setActivePenContour(null);
            setPenMousePos(null);
            resetPenInteractionMeta();
            setSelectedNodeId(null);
            setSelectedHandleType(null);
            showCanvasToast(
              selfMerged.length > 1
                ? '交差を自動結合し、輪郭を確定しました'
                : '自動結合を実行し、閉じた輪郭として確定しました',
              `${selfMerged.length} 個の輪郭`
            );
            return;
          }
        } catch (err) {
          console.warn('Pen self-merge fallback:', err);
        }
      }

      const nextContours = [...baseContours, finalized];
      onCommitHistory?.();
      if (contoursRef) {
        contoursRef.current = nextContours;
      }
      onChangeContours(nextContours, { skipHistory: true });
      setSelectedContourId(closed ? finalized.id : null);
      setSelectedContourIds(closed ? [finalized.id] : []);
      setActivePenContour(null);
      setPenMousePos(null);
      resetPenInteractionMeta();
      setSelectedNodeId(null);
      setSelectedHandleType(null);
      showCanvasToast(
        closed ? '閉じた輪郭として確定しました' : `開いた線 (太さ: ${targetWidth}px) として確定しました`,
        `${finalized.nodes.length} 頂点`
      );
    },
    [
      isGlyphLocked,
      autoResolveBrushOverlap,
      contours,
      contoursRef,
      onChangeContours,
      onCommitHistory,
      penCapStyle,
      penStrokeWidth,
      setActivePenContour,
      setSelectedContourId,
      setSelectedContourIds,
      setSelectedNodeId,
      setSelectedHandleType,
      showCanvasToast,
    ]
  );

  // Tool-switch finalization/cleanup of an active pen contour is handled in
  // useToolModeCleanup so pen and brush share a single consistent lifecycle
  // without conflicting toasts or competing effects.

  const penSvgPath = useMemo(
    () => (activePenContour ? contoursToSvgPath([activePenContour]) : ''),
    [activePenContour]
  );

  return {
    penStrokeWidth,
    setPenStrokeWidth,
    handleSetPenStrokeWidth,
    handleResetPenStrokeWidth,
    penCapStyle,
    setPenCapStyle,
    handleSetPenCapStyle,
    showPenStrokeMenu,
    setShowPenStrokeMenu,
    activePenContour,
    setActivePenContour,
    handleUndoPenNode,
    handleToggleActivePenLastNodeType,
    handleResetPenContour,
    reset: handleResetPenContour,
    handleFinishPenContour,
    penSvgPath,
  };
}
