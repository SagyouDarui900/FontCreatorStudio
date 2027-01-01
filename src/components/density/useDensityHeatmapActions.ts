import React, { useEffect, useRef, useState } from 'react';
import { FontProject, GlyphData, PathContour } from '../../types';
import {
  NodeDensityInfo,
  safePreservingNodeOptimization,
  simplifyAllDenseContoursInGlyph,
  simplifyContourClusterInGlyph,
  simplifySingleContourInGlyph,
} from '../../utils/quality';
import { MAX_HEATMAP_ZOOM, MIN_HEATMAP_ZOOM } from './index';

interface UseDensityHeatmapActionsParams {
  isOpen: boolean;
  isTopModal: boolean;
  unicode: number | null;
  glyph?: GlyphData;
  char: string;
  tolerance: number;
  setTolerance: React.Dispatch<React.SetStateAction<number>>;
  selectedNode: NodeDensityInfo | null;
  setSelectedNode: React.Dispatch<React.SetStateAction<NodeDensityInfo | null>>;
  setSelectedContourIndex: React.Dispatch<React.SetStateAction<number | null>>;
  setShowHeatmapNodes: React.Dispatch<React.SetStateAction<boolean>>;
  setShowHotspots: React.Dispatch<React.SetStateAction<boolean>>;
  setShowMetricsGuides: React.Dispatch<React.SetStateAction<boolean>>;
  setZoomLevel: React.Dispatch<React.SetStateAction<number>>;
  isFullscreen: boolean;
  setIsFullscreen: React.Dispatch<React.SetStateAction<boolean>>;
  allProblemUnicodes: number[];
  onSelectUnicode?: (unicode: number) => void;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  commitHistory?: () => void;
  onRefreshQualityReport?: () => void;
  onClose: () => void;
}

export function useDensityHeatmapActions({
  isOpen,
  isTopModal,
  unicode,
  glyph,
  char,
  tolerance,
  setTolerance,
  selectedNode,
  setSelectedNode,
  setSelectedContourIndex,
  setShowHeatmapNodes,
  setShowHotspots,
  setShowMetricsGuides,
  setZoomLevel,
  isFullscreen,
  setIsFullscreen,
  allProblemUnicodes,
  onSelectUnicode,
  setProject,
  onShowToast,
  commitHistory,
  onRefreshQualityReport,
  onClose,
}: UseDensityHeatmapActionsParams) {
  // Undo history stack for the current glyph
  const [undoStack, setUndoStack] = useState<PathContour[][]>([]);
  const [lastActionMessage, setLastActionMessage] = useState<string | null>(null);

  const notify = (text: string, type: 'success' | 'info' | 'warning' | 'error' = 'info') => {
    if (onShowToast) {
      onShowToast(text, type);
    }
  };

  // Push previous contours to undo stack before mutation
  const pushUndo = (currentContours: PathContour[]) => {
    setUndoStack((prev) => [...prev.slice(-10), currentContours]);
  };

  // Handle single contour simplification
  const handleSimplifyContour = (contourIndex: number) => {
    if (!glyph || !glyph.contours || contourIndex < 0 || contourIndex >= glyph.contours.length || unicode === null) return;
    if (commitHistory) commitHistory();
    pushUndo(glyph.contours);

    const result = simplifySingleContourInGlyph(glyph.contours, contourIndex, tolerance);

    if (result.reducedCount > 0) {
      const updatedGlyph: GlyphData = {
        ...glyph,
        contours: result.updatedContours,
      };
      setProject((prev) => ({
        ...prev,
        updatedAt: Date.now(),
        glyphs: {
          ...prev.glyphs,
          [unicode]: updatedGlyph,
        },
      }));

      const msg = `輪郭 #${contourIndex + 1} を単純化: ${result.beforeNodeCount} → ${result.afterNodeCount} ノード (${result.reducedCount}個削減)`;
      setLastActionMessage(msg);
      notify(msg, 'success');
      if (onRefreshQualityReport) onRefreshQualityReport();
    } else {
      notify(`輪郭 #${contourIndex + 1} はすでに最適なアンカー数です`, 'info');
    }
  };

  // Handle cluster simplification around clicked node
  const handleSimplifyNodeCluster = (node: NodeDensityInfo) => {
    if (!glyph || !glyph.contours || unicode === null) return;
    if (commitHistory) commitHistory();
    pushUndo(glyph.contours);

    const result = simplifyContourClusterInGlyph(glyph.contours, node.contourIndex, node.nodeIndex, 60, tolerance);

    if (result.reducedCount > 0) {
      const updatedGlyph: GlyphData = {
        ...glyph,
        contours: result.updatedContours,
      };
      setProject((prev) => ({
        ...prev,
        updatedAt: Date.now(),
        glyphs: {
          ...prev.glyphs,
          [unicode]: updatedGlyph,
        },
      }));

      const msg = `ノード #${node.nodeIndex + 1} 周辺の密集クラスタを単純化: -${result.reducedCount} ノード削減`;
      setLastActionMessage(msg);
      notify(msg, 'success');
      setSelectedNode(null);
      if (onRefreshQualityReport) onRefreshQualityReport();
    } else {
      notify('指定ノード周辺はすでに最適化されています', 'info');
    }
  };

  // Handle simplify all dense contours in this glyph
  const handleSimplifyAllDense = () => {
    if (!glyph || !glyph.contours || glyph.contours.length === 0 || unicode === null) return;
    if (commitHistory) commitHistory();
    pushUndo(glyph.contours);

    const result = simplifyAllDenseContoursInGlyph(glyph.contours, tolerance, 30);

    if (result.reducedCount > 0) {
      const updatedGlyph: GlyphData = {
        ...glyph,
        contours: result.updatedContours,
      };
      setProject((prev) => ({
        ...prev,
        updatedAt: Date.now(),
        glyphs: {
          ...prev.glyphs,
          [unicode]: updatedGlyph,
        },
      }));

      const msg = `文字「${char}」の過密輪郭を一括単純化: ${result.beforeNodeCount} → ${result.afterNodeCount} ノード (-${result.reducedCount}個 / -${result.reductionPercentage}%)`;
      setLastActionMessage(msg);
      notify(msg, 'success');
      if (onRefreshQualityReport) onRefreshQualityReport();
    } else {
      notify('過密な輪郭は見つかりませんでした（すでに最適化されています）', 'info');
    }
  };

  // Handle safe full glyph optimization
  const handleSafeOptimizeAll = () => {
    if (!glyph || !glyph.contours || glyph.contours.length === 0 || unicode === null) return;
    if (commitHistory) commitHistory();
    pushUndo(glyph.contours);

    const beforeCount = glyph.contours.reduce((sum, c) => sum + (c.nodes?.length || 0), 0);
    const optimizedContours = safePreservingNodeOptimization(glyph.contours, {
      level: tolerance >= 5 ? 'strong' : tolerance <= 2 ? 'mild' : 'normal',
      preserveSharpCorners: true,
      maxBboxDeviation: 1.5,
    });
    const afterCount = optimizedContours.reduce((sum, c) => sum + (c.nodes?.length || 0), 0);
    const reduced = beforeCount - afterCount;

    if (reduced > 0) {
      const updatedGlyph: GlyphData = {
        ...glyph,
        contours: optimizedContours,
      };
      setProject((prev) => ({
        ...prev,
        updatedAt: Date.now(),
        glyphs: {
          ...prev.glyphs,
          [unicode]: updatedGlyph,
        },
      }));

      const msg = `文字「${char}」の形状を保護して最適化: ${beforeCount} → ${afterCount} ノード (-${reduced}個)`;
      setLastActionMessage(msg);
      notify(msg, 'success');
      if (onRefreshQualityReport) onRefreshQualityReport();
    } else {
      notify(`文字「${char}」はすでに直線・角が最適化されています`, 'info');
    }
  };

  // Undo last action
  const handleUndo = () => {
    if (undoStack.length === 0 || !glyph || unicode === null) return;
    const prevContours = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));

    const updatedGlyph: GlyphData = {
      ...glyph,
      contours: prevContours,
    };
    setProject((prev) => ({
      ...prev,
      updatedAt: Date.now(),
      glyphs: {
        ...prev.glyphs,
        [unicode]: updatedGlyph,
      },
    }));

    notify('直前の単純化を取り消しました', 'info');
    setLastActionMessage('元に戻しました');
    if (onRefreshQualityReport) onRefreshQualityReport();
  };

  // Previous & Next Problematic Glyph Navigation
  const currentIndexInProblems = unicode !== null ? allProblemUnicodes.indexOf(unicode) : -1;
  const hasPrev = currentIndexInProblems > 0;
  const hasNext = currentIndexInProblems !== -1 && currentIndexInProblems < allProblemUnicodes.length - 1;

  const handlePrevGlyph = () => {
    if (hasPrev && onSelectUnicode) {
      onSelectUnicode(allProblemUnicodes[currentIndexInProblems - 1]);
      setSelectedContourIndex(null);
      setSelectedNode(null);
      setUndoStack([]);
    }
  };

  const handleNextGlyph = () => {
    if (hasNext && onSelectUnicode) {
      onSelectUnicode(allProblemUnicodes[currentIndexInProblems + 1]);
      setSelectedContourIndex(null);
      setSelectedNode(null);
      setUndoStack([]);
    }
  };

  // Keyboard shortcut listener for Density Heatmap Modal
  const shortcutsRef = useRef({
    selectedNode,
    isFullscreen,
    onClose,
    notify,
    handleUndo,
    handleSimplifyAllDense,
    hasPrev,
    hasNext,
    handlePrevGlyph,
    handleNextGlyph,
  });
  shortcutsRef.current = {
    selectedNode,
    isFullscreen,
    onClose,
    notify,
    handleUndo,
    handleSimplifyAllDense,
    hasPrev,
    hasNext,
    handlePrevGlyph,
    handleNextGlyph,
  };

  useEffect(() => {
    if (!isOpen || !isTopModal) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const {
        selectedNode: nodeSel,
        isFullscreen: fullscreen,
        onClose: closeModal,
        notify: showToastMessage,
        handleUndo: undo,
        handleSimplifyAllDense: simplifyAllDense,
        hasPrev: canPrev,
        hasNext: canNext,
        handlePrevGlyph: goPrev,
        handleNextGlyph: goNext,
      } = shortcutsRef.current;

      const activeEl = document.activeElement;
      const activeTag = activeEl?.tagName.toLowerCase();
      const isInput =
        activeTag === 'input' ||
        activeTag === 'textarea' ||
        activeTag === 'select' ||
        Boolean(activeEl instanceof HTMLElement && activeEl.isContentEditable);
      const isInteractiveButton = Boolean(
        activeEl instanceof HTMLElement &&
          activeEl.closest('button, a[href], [role="button"], [role="menuitem"], [role="tab"]')
      );

      if (e.key === 'Escape') {
        if (e.repeat) return;
        e.preventDefault();
        if (nodeSel) {
          setSelectedNode(null);
        } else if (fullscreen) {
          setIsFullscreen(false);
        } else {
          closeModal();
        }
        return;
      }

      if ((e.key === 'f' || e.key === 'F') && !isInput && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z') {
        if (isInput) return;
        e.preventDefault();
        undo();
        return;
      }

      if (e.key === 'Enter' && !isInput && !isInteractiveButton && !e.repeat) {
        e.preventDefault();
        simplifyAllDense();
        return;
      }

      if (!isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === '1') {
          e.preventDefault();
          setTolerance(2.0);
          showToastMessage('単純化強度: 軽度 (2.0px) に設定しました', 'info');
        } else if (e.key === '2') {
          e.preventDefault();
          setTolerance(3.5);
          showToastMessage('単純化強度: 標準 (3.5px) に設定しました', 'info');
        } else if (e.key === '3') {
          e.preventDefault();
          setTolerance(5.0);
          showToastMessage('単純化強度: 強力 (5.0px) に設定しました', 'info');
        } else if (e.key.toLowerCase() === 'p') {
          e.preventDefault();
          setShowHeatmapNodes((prev) => !prev);
        } else if (e.key.toLowerCase() === 'h') {
          e.preventDefault();
          setShowHotspots((prev) => !prev);
        } else if (e.key.toLowerCase() === 'm') {
          e.preventDefault();
          setShowMetricsGuides((prev) => !prev);
        } else if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          setZoomLevel((z) => Math.min(MAX_HEATMAP_ZOOM, Math.round(z * 1.25 * 10) / 10));
        } else if (e.key === '-' || e.key === '_') {
          e.preventDefault();
          setZoomLevel((z) => Math.max(MIN_HEATMAP_ZOOM, Math.round((z / 1.25) * 10) / 10));
        } else if (e.key === '0') {
          e.preventDefault();
          setZoomLevel(1.0);
        } else if (e.key === 'ArrowLeft') {
          if (canPrev) {
            e.preventDefault();
            goPrev();
          }
        } else if (e.key === 'ArrowRight') {
          if (canNext) {
            e.preventDefault();
            goNext();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, setIsFullscreen, setSelectedNode, setShowHeatmapNodes, setShowHotspots, setShowMetricsGuides, setTolerance, setZoomLevel]);

  return {
    undoStack,
    lastActionMessage,
    currentIndexInProblems,
    hasPrev,
    hasNext,
    handleSimplifyContour,
    handleSimplifyNodeCluster,
    handleSimplifyAllDense,
    handleSafeOptimizeAll,
    handleUndo,
    handlePrevGlyph,
    handleNextGlyph,
  };
}
