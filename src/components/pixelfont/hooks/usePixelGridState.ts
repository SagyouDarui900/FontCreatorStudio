import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { FontProject, GlyphData } from '../../../types';
import { PixelDotShape } from '../types';
import { PRESET_SIZES } from '../constants';
import { resamplePixelGrid } from '../../../utils/pixelFontUtils';
import {
  addOutlinePixelGrid,
  addShadowPixelGrid,
  flipHorizontalPixelGrid,
  flipVerticalPixelGrid,
  invertPixelGrid,
  rotate90PixelGrid,
  safeCodePointChar,
  shiftPixelGrid,
} from './pixelGridTransforms';
import {
  buildRestoredVectorProject,
  buildUpdatedPixelGlyphProject,
  loadGlyphPixelGridData,
} from './pixelGridStorageHelpers';
import {
  usePixelGridSizeControls,
  type PendingGridSizeChange,
} from './usePixelGridSizeControls';
import {
  appendPixelHistorySnapshot,
  hasPixelSettingsChanged,
  isPixelGridBufferDirty,
  prepareVectorContourRestore,
} from './pixelGridActionHelpers';

export type { PendingGridSizeChange };

interface UsePixelGridStateProps {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  isOpen: boolean;
  selectedUnicode: number;
  activeIvsKey?: string | null;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  /** Commit history for one glyph (target unicode) before pixel edits. */
  commitHistory?: (targetUnicode?: number) => void;
  /** Commit project-level config history before pixel font settings change. */
  commitProjectHistory?: () => void;
}

export function usePixelGridState({
  project,
  setProject,
  isOpen,
  selectedUnicode,
  activeIvsKey = null,
  onShowToast,
  commitHistory,
  commitProjectHistory,
}: UsePixelGridStateProps) {
  const defaultW = project.pixelFontSettings?.defaultWidth || 16;
  const defaultH = project.pixelFontSettings?.defaultHeight || 16;

  const projectRef = useRef(project);
  projectRef.current = project;

  const {
    preset,
    setPreset,
    gridWidth,
    setGridWidth,
    gridHeight,
    setGridHeight,
    pendingGridSizeChange,
    setPendingGridSizeChange,
    sizeResetNonce,
    requestGridSizeChange,
    confirmGridSizeChange,
    cancelGridSizeChange,
    handlePresetSelect,
  } = usePixelGridSizeControls({
    defaultW,
    defaultH,
    projectRef,
    setProject,
    onShowToast,
    commitProjectHistory,
  });

  const [currentUnicode, setCurrentUnicode] = useState<number>(selectedUnicode);
  const [dotShape, setDotShape] = useState<PixelDotShape>(project.pixelFontSettings?.dotShape || 'square');
  const [mergeContours, setMergeContours] = useState<boolean>(project.pixelFontSettings?.mergeContours ?? true);

  const [grid, setGrid] = useState<Uint8Array>(() => new Uint8Array(defaultW * defaultH));
  const currentGridRef = useRef<Uint8Array>(grid);
  useEffect(() => {
    currentGridRef.current = grid;
  }, [grid]);

  const [history, setHistory] = useState<Uint8Array[]>([]);
  const [historyIdx, setHistoryIdx] = useState<number>(-1);
  const historyRef = useRef<Uint8Array[]>([]);
  const historyIdxRef = useRef<number>(-1);

  const savedGridRef = useRef<{ unicode: number; width: number; height: number; grid: Uint8Array }>({
    unicode: selectedUnicode,
    width: defaultW,
    height: defaultH,
    grid: new Uint8Array(defaultW * defaultH),
  });
  const prevSizeRef = useRef<{ w: number; h: number }>({ w: defaultW, h: defaultH });

  const commitPixelSettingsHistoryIfNeeded = useCallback(
    (grid?: Uint8Array, w?: number, h?: number, shape?: PixelDotShape, merge?: boolean, uCode?: number) => {
      if (
        hasPixelSettingsChanged({
          project: projectRef.current,
          targetGrid: grid ?? currentGridRef.current,
          targetU: uCode ?? currentUnicode,
          ivsKey: activeIvsKeyRef.current,
          selectedUnicode: selectedUnicodeRef.current,
          width: w ?? gridWidth,
          height: h ?? gridHeight,
          dotShape: shape ?? dotShape,
          mergeContours: merge ?? mergeContours,
        })
      ) {
        commitProjectHistory?.();
      }
    },
    [currentUnicode, gridWidth, gridHeight, dotShape, mergeContours, commitProjectHistory]
  );

  const activeIvsKeyRef = useRef<string | null>(activeIvsKey);
  activeIvsKeyRef.current = activeIvsKey;
  const selectedUnicodeRef = useRef<number>(selectedUnicode);
  selectedUnicodeRef.current = selectedUnicode;

  const isEditingIvs = Boolean(
    activeIvsKey &&
      currentUnicode === selectedUnicode &&
      project.ivsVariants?.[activeIvsKey]
  );

  const mainHistoryCommittedRef = useRef(false);
  const commitMainHistoryOnce = useCallback(
    (uCode: number, withPixelSettings: boolean = true) => {
      if (mainHistoryCommittedRef.current) return;
      mainHistoryCommittedRef.current = true;
      if (withPixelSettings) commitPixelSettingsHistoryIfNeeded();
      const ivsKey = activeIvsKeyRef.current;
      const editingIvs = Boolean(
        ivsKey &&
          uCode === selectedUnicodeRef.current &&
          projectRef.current.ivsVariants?.[ivsKey]
      );
      commitHistory?.(editingIvs ? undefined : uCode);
    },
    [commitHistory, commitPixelSettingsHistoryIfNeeded]
  );

  const isCurrentGridDirty = useCallback(
    () =>
      isPixelGridBufferDirty(
        savedGridRef.current,
        currentGridRef.current,
        currentUnicode,
        gridWidth,
        gridHeight
      ),
    [currentUnicode, gridWidth, gridHeight]
  );

  const currentGlyph = useMemo(() => {
    if (isEditingIvs && activeIvsKey) {
      const ivsGlyph = project.ivsVariants?.[activeIvsKey]?.glyph;
      if (ivsGlyph) return ivsGlyph;
    }
    return (
      project.glyphs[currentUnicode] || {
        unicode: currentUnicode,
        char: safeCodePointChar(currentUnicode || 65, 'A'),
        name: `uni${(currentUnicode || 65).toString(16).toUpperCase().padStart(4, '0')}`,
        advanceWidth: project.metadata.unitsPerEm || 1000,
        lsb: 50,
        contours: [],
      }
    );
  }, [isEditingIvs, activeIvsKey, project.ivsVariants, project.glyphs, currentUnicode, project.metadata.unitsPerEm]);

  const isCurrentGlyphLocked = Boolean(currentGlyph?.locked);

  const notifyLocked = useCallback(() => {
    const label = currentGlyph?.char || `U+${currentUnicode.toString(16).toUpperCase().padStart(4, '0')}`;
    onShowToast(`文字「${label}」は編集ロックされています。メイン画面の鍵アイコンで解除してください。`, 'warning');
  }, [currentGlyph?.char, currentUnicode, onShowToast]);

  useEffect(() => {
    if (selectedUnicode) {
      setCurrentUnicode(selectedUnicode);
    }
  }, [selectedUnicode]);

  const prevIsOpenRef = useRef(false);
  useEffect(() => {
    if (isOpen && !prevIsOpenRef.current) {
      const settings = projectRef.current.pixelFontSettings;
      if (settings) {
        const w = settings.defaultWidth || 16;
        const h = settings.defaultHeight || 16;
        const found = PRESET_SIZES.find((p) => p.w === w && p.h === h);
        setPreset(found ? found.id : 'custom');
        setGridWidth(w);
        setGridHeight(h);
        setDotShape(settings.dotShape || 'square');
        setMergeContours(settings.mergeContours ?? true);
      }
    } else if (!isOpen) {
      setPendingGridSizeChange(null);
    }
    prevIsOpenRef.current = isOpen;
  }, [isOpen, setPreset, setGridWidth, setGridHeight, setPendingGridSizeChange]);

  const autoSaveGlyph = useCallback(
    (
      targetGrid: Uint8Array,
      uCode: number = currentUnicode,
      customW?: number,
      customH?: number,
      customDotShape?: PixelDotShape,
      customMergeContours?: boolean,
      options?: { onlyIfPixelGlyph?: boolean }
    ) => {
      const w = customW ?? gridWidth;
      const h = customH ?? gridHeight;
      const shape = customDotShape ?? dotShape;
      const merge = customMergeContours ?? mergeContours;
      const ivsKey = activeIvsKeyRef.current;
      const targetIvsVariant =
        ivsKey && uCode === selectedUnicodeRef.current
          ? projectRef.current.ivsVariants?.[ivsKey]
          : undefined;
      const targetGlyph = targetIvsVariant ? targetIvsVariant.glyph : projectRef.current.glyphs[uCode];
      if (targetGlyph?.locked) {
        notifyLocked();
        return;
      }
      if (options?.onlyIfPixelGlyph && !targetGlyph?.pixelData && !isCurrentGridDirty()) {
        return;
      }
      commitPixelSettingsHistoryIfNeeded(targetGrid, w, h, shape, merge, uCode);
      const hasFilledPixels = targetGrid.some((v) => v !== 0);

      setProject((prev) =>
        buildUpdatedPixelGlyphProject(prev, {
          targetGrid,
          uCode,
          w,
          h,
          shape,
          merge,
          ivsKey,
          selectedUnicode: selectedUnicodeRef.current,
          hasFilledPixels,
        })
      );
      savedGridRef.current = { unicode: uCode, width: w, height: h, grid: new Uint8Array(targetGrid) };
    },
    [currentUnicode, gridWidth, gridHeight, dotShape, mergeContours, setProject, commitPixelSettingsHistoryIfNeeded, notifyLocked, isCurrentGridDirty]
  );

  const autoSaveGlyphRef = useRef(autoSaveGlyph);
  autoSaveGlyphRef.current = autoSaveGlyph;

  const commitCurrentGlyphEdits = useCallback(() => {
    if (isCurrentGridDirty()) {
      commitMainHistoryOnce(currentUnicode);
      autoSaveGlyphRef.current(currentGridRef.current, currentUnicode, gridWidth, gridHeight);
    }
  }, [currentUnicode, gridWidth, gridHeight, isCurrentGridDirty, commitMainHistoryOnce]);

  const loadGlyphPixelGrid = useCallback((uCode: number, w: number, h: number, opts?: { preserveHistory?: boolean }) => {
    const proj = projectRef.current;
    const ivsKey = activeIvsKeyRef.current;
    mainHistoryCommittedRef.current = false;
    const prevGridBeforeLoad = new Uint8Array(currentGridRef.current);
    const prevSizeBeforeLoad = { ...prevSizeRef.current };
    const loadedGrid = loadGlyphPixelGridData({
      proj,
      uCode,
      w,
      h,
      ivsKey,
      selectedUnicode: selectedUnicodeRef.current,
      onShowToast,
    });

    currentGridRef.current = loadedGrid;
    savedGridRef.current = { unicode: uCode, width: w, height: h, grid: new Uint8Array(loadedGrid) };
    if (opts?.preserveHistory && historyRef.current.length > 0) {
      const resampledPrev =
        prevGridBeforeLoad.length === w * h
          ? new Uint8Array(prevGridBeforeLoad)
          : new Uint8Array(
              resamplePixelGrid(prevGridBeforeLoad, prevSizeBeforeLoad.w, prevSizeBeforeLoad.h, w, h)
            );
      const keptHist = [resampledPrev, new Uint8Array(loadedGrid)];
      historyRef.current = keptHist;
      historyIdxRef.current = 1;
      setGrid(loadedGrid);
      setHistory(keptHist);
      setHistoryIdx(1);
      return;
    }
    const initialHist = [new Uint8Array(loadedGrid)];
    historyRef.current = initialHist;
    historyIdxRef.current = 0;
    setGrid(loadedGrid);
    setHistory(initialHist);
    setHistoryIdx(0);
  }, [onShowToast]);

  useEffect(() => {
    if (isOpen) {
      const sizeChanged = prevSizeRef.current.w !== gridWidth || prevSizeRef.current.h !== gridHeight;
      prevSizeRef.current = { w: gridWidth, h: gridHeight };
      loadGlyphPixelGrid(currentUnicode, gridWidth, gridHeight, { preserveHistory: sizeChanged });
    }
  }, [isOpen, currentUnicode, activeIvsKey, gridWidth, gridHeight, loadGlyphPixelGrid]);

  const handleRestoreVectorContours = useCallback(() => {
    if (isCurrentGlyphLocked) {
      notifyLocked();
      return;
    }
    const ivsKey = activeIvsKeyRef.current;
    const prepared = prepareVectorContourRestore({
      proj: projectRef.current,
      currentUnicode,
      ivsKey,
      selectedUnicode: selectedUnicodeRef.current,
      gridWidth,
      gridHeight,
    });
    if (!prepared) return;
    if (prepared.clearsProjectPixelFlag) {
      commitProjectHistory?.();
    }
    commitMainHistoryOnce(currentUnicode, false);
    setProject((prev) =>
      buildRestoredVectorProject(prev, {
        currentUnicode,
        ivsKey,
        selectedUnicode: selectedUnicodeRef.current,
        backup: prepared.backup,
      })
    );
    const nextGrid = new Uint8Array(prepared.rasterized);
    currentGridRef.current = nextGrid;
    savedGridRef.current = { unicode: currentUnicode, width: gridWidth, height: gridHeight, grid: new Uint8Array(nextGrid) };
    const nextHist = [new Uint8Array(nextGrid)];
    historyRef.current = nextHist;
    historyIdxRef.current = 0;
    setGrid(nextGrid);
    setHistory(nextHist);
    setHistoryIdx(0);
    onShowToast('ベクター輪郭に戻しました', 'success');
  }, [isCurrentGlyphLocked, notifyLocked, currentUnicode, gridWidth, gridHeight, setProject, onShowToast, commitMainHistoryOnce, commitProjectHistory]);

  const pushHistory = useCallback(
    (nextGrid: Uint8Array) => {
      if (isCurrentGlyphLocked) {
        notifyLocked();
        return;
      }
      const { newHistory, nextIdx } = appendPixelHistorySnapshot(
        historyRef.current,
        historyIdxRef.current,
        nextGrid
      );
      historyRef.current = newHistory;
      historyIdxRef.current = nextIdx;
      currentGridRef.current = nextGrid;

      setHistory(newHistory);
      setHistoryIdx(nextIdx);
      setGrid(nextGrid);
      commitMainHistoryOnce(currentUnicode);
      autoSaveGlyphRef.current(nextGrid, currentUnicode);
    },
    [isCurrentGlyphLocked, notifyLocked, currentUnicode, commitMainHistoryOnce]
  );

  const handleUndo = useCallback(() => {
    if (isCurrentGlyphLocked) {
      notifyLocked();
      return;
    }
    if (historyIdxRef.current > 0) {
      const targetIdx = historyIdxRef.current - 1;
      const targetGrid = new Uint8Array(historyRef.current[targetIdx]);
      historyIdxRef.current = targetIdx;
      currentGridRef.current = targetGrid;
      setHistoryIdx(targetIdx);
      setGrid(targetGrid);
      autoSaveGlyphRef.current(targetGrid, currentUnicode);
    }
  }, [isCurrentGlyphLocked, notifyLocked, currentUnicode]);

  const handleRedo = useCallback(() => {
    if (isCurrentGlyphLocked) {
      notifyLocked();
      return;
    }
    if (historyIdxRef.current < historyRef.current.length - 1) {
      const targetIdx = historyIdxRef.current + 1;
      const targetGrid = new Uint8Array(historyRef.current[targetIdx]);
      historyIdxRef.current = targetIdx;
      currentGridRef.current = targetGrid;
      setHistoryIdx(targetIdx);
      setGrid(targetGrid);
      autoSaveGlyphRef.current(targetGrid, currentUnicode);
    }
  }, [isCurrentGlyphLocked, notifyLocked, currentUnicode]);

  const handleShift = useCallback(
    (dx: number, dy: number) => {
      pushHistory(shiftPixelGrid(currentGridRef.current, gridWidth, gridHeight, dx, dy));
    },
    [gridWidth, gridHeight, pushHistory]
  );

  const activePixelCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] === 1) count++;
    }
    return count;
  }, [grid]);

  const totalDrawnPixelGlyphs = useMemo(() => {
    return (Object.values(project.glyphs) as GlyphData[]).filter(
      (g) => (g.pixelData && g.pixelData.data.some((d) => d === 1)) || (g.contours && g.contours.length > 0)
    ).length;
  }, [project.glyphs]);

  const handleClear = () => {
    pushHistory(new Uint8Array(gridWidth * gridHeight));
  };

  const handleInvert = () => {
    pushHistory(invertPixelGrid(currentGridRef.current, gridWidth, gridHeight));
  };

  const handleFlipH = () => {
    pushHistory(flipHorizontalPixelGrid(currentGridRef.current, gridWidth, gridHeight));
  };

  const handleFlipV = () => {
    pushHistory(flipVerticalPixelGrid(currentGridRef.current, gridWidth, gridHeight));
  };

  const handleRotate90 = () => {
    if (gridWidth !== gridHeight) {
      onShowToast('回転は正方形グリッドのみ対応しています', 'info');
      return;
    }
    pushHistory(rotate90PixelGrid(currentGridRef.current, gridWidth, gridHeight));
  };

  const handleAddOutline = () => {
    pushHistory(addOutlinePixelGrid(currentGridRef.current, gridWidth, gridHeight));
  };

  const handleAddShadow = () => {
    pushHistory(addShadowPixelGrid(currentGridRef.current, gridWidth, gridHeight));
  };

  return {
    preset,
    setPreset,
    gridWidth,
    setGridWidth,
    gridHeight,
    setGridHeight,
    currentUnicode,
    setCurrentUnicode,
    dotShape,
    setDotShape,
    mergeContours,
    setMergeContours,
    grid,
    setGrid,
    currentGridRef,
    history,
    historyIdx,
    currentGlyph,
    isCurrentGlyphLocked,
    notifyLocked,
    isEditingIvs,
    activePixelCount,
    totalDrawnPixelGlyphs,
    pushHistory,
    handleUndo,
    handleRedo,
    handleShift,
    handlePresetSelect,
    handleClear,
    handleInvert,
    handleFlipH,
    handleFlipV,
    handleRotate90,
    handleAddOutline,
    handleAddShadow,
    autoSaveGlyph,
    commitCurrentGlyphEdits,
    isCurrentGridDirty,
    requestGridSizeChange,
    pendingGridSizeChange,
    confirmGridSizeChange,
    cancelGridSizeChange,
    sizeResetNonce,
    handleRestoreVectorContours,
    loadGlyphPixelGrid,
  };
}
