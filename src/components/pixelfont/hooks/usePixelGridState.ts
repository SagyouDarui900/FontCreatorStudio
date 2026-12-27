import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { FontProject, GlyphData, PixelGlyphData } from '../../../types';
import { PixelGridPreset, PixelDotShape } from '../types';
import { PRESET_SIZES } from '../constants';
import {
  resamplePixelGrid,
  pixelGridToContours,
  rasterizeGlyphToPixelGrid,
  normalizePixelGrid,
  isPixelDataLengthValid,
} from '../../../utils/pixelFontUtils';
import { countFilledPixelGlyphs } from '../../../utils/glyphCompletion';

export interface PendingGridSizeChange {
  width: number;
  height: number;
  preset?: PixelGridPreset;
  notifyLabel?: string;
}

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

const safeCodePointChar = (cp: number, fallback: string = 'A'): string =>
  Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : fallback;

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

  const [preset, setPreset] = useState<PixelGridPreset>(() => {
    const found = PRESET_SIZES.find((p) => p.w === defaultW && p.h === defaultH);
    return found ? found.id : 'custom';
  });
  const [gridWidth, setGridWidth] = useState<number>(defaultW);
  const [gridHeight, setGridHeight] = useState<number>(defaultH);
  const [pendingGridSizeChange, setPendingGridSizeChange] = useState<PendingGridSizeChange | null>(null);
  const [sizeResetNonce, setSizeResetNonce] = useState<number>(0);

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

  // Last grid written to the project by autoSaveGlyph (or loaded from it).
  // Comparing the live grid against this snapshot tells whether the user
  // has unsaved edits, without saving on every glyph switch or load.
  const savedGridRef = useRef<{ unicode: number; width: number; height: number; grid: Uint8Array }>({
    unicode: selectedUnicode,
    width: defaultW,
    height: defaultH,
    grid: new Uint8Array(defaultW * defaultH),
  });
  const prevSizeRef = useRef<{ w: number; h: number }>({ w: defaultW, h: defaultH });

  // Whether the pre-edit glyph of the current pixel-editing session has
  // been registered in the main (per-glyph) undo history. The modal has
  // its own 40-step grid history, but closing the modal used to make a
  // single Ctrl+Z wipe the whole pixel edit at once. Registering once
  // per session (first stroke / restore / save of the current glyph)
  // makes the pixel edit one undoable step in the main history.
  // M9: register the project-level history for a pixel-font settings
  // change before the glyph history, so the glyph edit is undone first
  // and the settings change after it (same order as FontInfoModal).
  // Only commits when the save would actually change the settings, so a
  // stroke that leaves them alone adds no project entry.
  const commitPixelSettingsHistoryIfNeeded = useCallback(
    (grid?: Uint8Array, w?: number, h?: number, shape?: PixelDotShape, merge?: boolean, uCode?: number) => {
      const prev = projectRef.current.pixelFontSettings;
      const targetGrid = grid ?? currentGridRef.current;
      const hasFilledPixels = targetGrid ? targetGrid.some((v) => v !== 0) : false;
      const targetU = uCode ?? currentUnicode;
      const ivsKey = activeIvsKeyRef.current;
      const effectiveIvsKey =
        ivsKey && targetU === selectedUnicodeRef.current && projectRef.current.ivsVariants?.[ivsKey]
          ? ivsKey
          : null;
      const nextIsPixel = hasFilledPixels
        ? true
        : Boolean(prev?.isPixelFontProject) &&
          countFilledPixelGlyphs(projectRef.current, { unicode: targetU, ivsKey: effectiveIvsKey }) > 0;
      const nextWidth = prev?.defaultWidth ?? (w ?? gridWidth);
      const nextHeight = prev?.defaultHeight ?? (h ?? gridHeight);
      const nextDotShape = shape ?? dotShape;
      const nextMerge = merge ?? mergeContours;
      const changed =
        !prev ||
        prev.isPixelFontProject !== nextIsPixel ||
        prev.defaultWidth !== nextWidth ||
        prev.defaultHeight !== nextHeight ||
        (prev.dotShape ?? 'square') !== nextDotShape ||
        (prev.mergeContours ?? true) !== nextMerge;
      if (changed) commitProjectHistory?.();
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

  const isCurrentGridDirty = useCallback(() => {
    const saved = savedGridRef.current;
    const cur = currentGridRef.current;
    if (
      !saved ||
      saved.unicode !== currentUnicode ||
      saved.width !== gridWidth ||
      saved.height !== gridHeight ||
      saved.grid.length !== cur.length
    ) {
      return false;
    }
    for (let i = 0; i < cur.length; i++) {
      if (cur[i] !== saved.grid[i]) return true;
    }
    return false;
  }, [currentUnicode, gridWidth, gridHeight]);

  const projectRef = useRef(project);
  projectRef.current = project;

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
  }, [isOpen]);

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
      // Toggling dot shape or contour-merge preference on a pure vector glyph
      // (whose preview was only rasterized on modal open) must not overwrite
      // the vector contours or flip the project into pixel mode.
      if (options?.onlyIfPixelGlyph && !targetGlyph?.pixelData && !isCurrentGridDirty()) {
        return;
      }
      // M9: register the project history when this save changes the
      // pixel font settings. commitMainHistoryOnce already did this for
      // the stroke paths; this covers direct saves, and the equality
      // check in commitProjectHistory makes a repeat call a no-op.
      commitPixelSettingsHistoryIfNeeded(targetGrid, w, h, shape, merge, uCode);
      // Only a grid with filled pixels (or another existing pixel glyph) marks
      // the project as a pixel font project. Merely opening or switching
      // glyphs must not convert a vector project.
      const hasFilledPixels = targetGrid.some((v) => v !== 0);

      setProject((prev) => {
        const upm = prev.metadata.unitsPerEm || 1000;
        const ascender = prev.metadata.ascender ?? 800;
        const descender = prev.metadata.descender ?? -200;
        const prevIvsVariant =
          ivsKey && uCode === selectedUnicodeRef.current
            ? prev.ivsVariants?.[ivsKey]
            : undefined;
        if (prevIvsVariant?.glyph.locked) return prev;
        if (!prevIvsVariant && prev.glyphs[uCode]?.locked) return prev;
        const existing = prevIvsVariant ? prevIvsVariant.glyph : prev.glyphs[uCode];
        const fallbackChar = safeCodePointChar(uCode > 0 ? uCode : 65, 'A');
        const g: GlyphData = existing || {
          unicode: uCode,
          char: fallbackChar,
          name: `uni${(uCode || 65).toString(16).toUpperCase().padStart(4, '0')}`,
          advanceWidth: upm,
          lsb: 50,
          contours: [],
        };

        const contours = pixelGridToContours(
          targetGrid,
          w,
          h,
          upm,
          ascender,
          descender,
          g.advanceWidth || upm,
          shape,
          merge
        );

        const vectorContoursBackup =
          g.vectorContoursBackup || (g.pixelData ? undefined : g.contours && g.contours.length > 0 ? g.contours : undefined);

        const pixelData: PixelGlyphData = {
          width: w,
          height: h,
          data: Array.from(targetGrid),
          shape,
        };

        // The project-wide default grid size is not updated here: drawing
        // one glyph at a different size must not change the default for
        // every other glyph. Defaults change only on explicit preset or
        // size operations (handlePresetSelect / requestGridSizeChange).
        // Keep the existing defaults when present; fall back to the
        // current size only when the project has no settings yet.
        const prevSettings = prev.pixelFontSettings;
        const updatedGlyph: GlyphData = {
          ...g,
          unicode: uCode,
          char: g.char || fallbackChar,
          contours,
          vectorContoursBackup,
          pixelData,
          modified: true,
        };
        const effectiveIvsKey = prevIvsVariant && ivsKey ? ivsKey : null;
        const nextIsPixel = hasFilledPixels
          ? true
          : Boolean(prevSettings?.isPixelFontProject) &&
            countFilledPixelGlyphs(prev, { unicode: uCode, ivsKey: effectiveIvsKey }) > 0;
        const nextSettings = {
          isPixelFontProject: nextIsPixel,
          defaultWidth: prevSettings?.defaultWidth ?? w,
          defaultHeight: prevSettings?.defaultHeight ?? h,
          dotShape: shape,
          mergeContours: merge,
          ...(prevSettings?.proportionalSpacing !== undefined
            ? { proportionalSpacing: prevSettings.proportionalSpacing }
            : {}),
        };
        if (prevIvsVariant && ivsKey) {
          return {
            ...prev,
            pixelFontSettings: nextSettings,
            ivsVariants: {
              ...prev.ivsVariants,
              [ivsKey]: {
                ...prevIvsVariant,
                glyph: updatedGlyph,
                updatedAt: Date.now(),
              },
            },
            updatedAt: Date.now(),
          };
        }
        return {
          ...prev,
          pixelFontSettings: nextSettings,
          glyphs: {
            ...prev.glyphs,
            [uCode]: updatedGlyph,
          },
          updatedAt: Date.now(),
        };
      });
      savedGridRef.current = { unicode: uCode, width: w, height: h, grid: new Uint8Array(targetGrid) };
    },
    [currentUnicode, gridWidth, gridHeight, dotShape, mergeContours, setProject, commitPixelSettingsHistoryIfNeeded, notifyLocked, isCurrentGridDirty]
  );

  const autoSaveGlyphRef = useRef(autoSaveGlyph);
  autoSaveGlyphRef.current = autoSaveGlyph;

  // Save the current glyph only when the live grid differs from the last
  // saved snapshot. Glyph switches and loads use this instead of saving
  // unconditionally.
  const commitCurrentGlyphEdits = useCallback(() => {
    if (isCurrentGridDirty()) {
      commitMainHistoryOnce(currentUnicode);
      autoSaveGlyphRef.current(currentGridRef.current, currentUnicode, gridWidth, gridHeight);
    }
  }, [currentUnicode, gridWidth, gridHeight, isCurrentGridDirty, commitMainHistoryOnce]);

  const loadGlyphPixelGrid = useCallback((uCode: number, w: number, h: number, opts?: { preserveHistory?: boolean }) => {
    const proj = projectRef.current;
    const ivsKey = activeIvsKeyRef.current;
    const ivsVariant =
      ivsKey && uCode === selectedUnicodeRef.current
        ? proj.ivsVariants?.[ivsKey]
        : undefined;
    const g = ivsVariant ? ivsVariant.glyph : proj.glyphs[uCode];
    // A new glyph (or size) starts a new pixel-editing session: the
    // next stroke registers the pre-edit glyph in the main history.
    mainHistoryCommittedRef.current = false;
    // Capture the pre-load grid before replacing it, so a size change can
    // keep the previous state in the history.
    const prevGridBeforeLoad = new Uint8Array(currentGridRef.current);
    const prevSizeBeforeLoad = { ...prevSizeRef.current };
    let loadedGrid = new Uint8Array(w * h);

    if (g && g.pixelData && g.pixelData.data && g.pixelData.data.length > 0) {
      if (!isPixelDataLengthValid(g.pixelData)) {
        // Refuse the broken pixelData instead of silently showing a blank
        // grid: fall back to the vector contours when they exist.
        onShowToast(
          `文字「${g.char || `U+${uCode.toString(16).toUpperCase()}`}」のピクセルデータが破損しています（長さが幅×高さと一致しません）。ピクセルデータの読み込みを中止しました。`,
          'error'
        );
        if (g.contours && g.contours.length > 0) {
          loadedGrid = new Uint8Array(
            rasterizeGlyphToPixelGrid(
              g,
              w,
              h,
              proj.metadata.unitsPerEm || 1000,
              proj.metadata.ascender ?? 800,
              proj.metadata.descender ?? -200
            )
          );
        }
      } else {
        // Normalize values to 0/1 on load so every path agrees on filled.
        const normalized = normalizePixelGrid(g.pixelData.data);
        if (g.pixelData.data.length === w * h && g.pixelData.width === w && g.pixelData.height === h) {
          loadedGrid = normalized;
        } else if (
          g.pixelData.width &&
          g.pixelData.height &&
          g.pixelData.data.length === g.pixelData.width * g.pixelData.height
        ) {
          // Display-only resample: opening a glyph at another size must
          // not overwrite the stored pixelData.
          loadedGrid = new Uint8Array(resamplePixelGrid(normalized, g.pixelData.width, g.pixelData.height, w, h));
        } else if (g.pixelData.data.length === w * h) {
          loadedGrid = normalized;
        }
      }
    } else if (g && g.contours && g.contours.length > 0) {
      loadedGrid = new Uint8Array(
        rasterizeGlyphToPixelGrid(
          g,
          w,
          h,
          proj.metadata.unitsPerEm || 1000,
          proj.metadata.ascender ?? 800,
          proj.metadata.descender ?? -200
        )
      );
    }

    currentGridRef.current = loadedGrid;
    savedGridRef.current = { unicode: uCode, width: w, height: h, grid: new Uint8Array(loadedGrid) };
    if (opts?.preserveHistory && historyRef.current.length > 0) {
      // Keep the pre-change state in the history: resample the grid from
      // before the size change to the new size as the first entry, then
      // the loaded grid.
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

  // Restore the vector contours saved before the glyph became a pixel
  // glyph. The pixelData is removed, so the next load rasterizes the
  // restored contours instead of the pixel grid.
  const handleRestoreVectorContours = useCallback(() => {
    if (isCurrentGlyphLocked) {
      notifyLocked();
      return;
    }
    const proj = projectRef.current;
    const ivsKey = activeIvsKeyRef.current;
    const ivsVariant =
      ivsKey && currentUnicode === selectedUnicodeRef.current
        ? proj.ivsVariants?.[ivsKey]
        : undefined;
    const g = ivsVariant ? ivsVariant.glyph : proj.glyphs[currentUnicode];
    const backup = g?.vectorContoursBackup;
    if (!backup || backup.length === 0) return;
    const upm = proj.metadata.unitsPerEm || 1000;
    const asc = proj.metadata.ascender ?? 800;
    const desc = proj.metadata.descender ?? -200;
    const rasterized = rasterizeGlyphToPixelGrid(
      { ...g, contours: backup },
      gridWidth,
      gridHeight,
      upm,
      asc,
      desc
    );
    const effectiveIvsKeyForCheck = ivsVariant && ivsKey ? ivsKey : null;
    const clearsProjectPixelFlag =
      Boolean(proj.pixelFontSettings?.isPixelFontProject) &&
      countFilledPixelGlyphs(proj, { unicode: currentUnicode, ivsKey: effectiveIvsKeyForCheck }) === 0;
    if (clearsProjectPixelFlag) {
      commitProjectHistory?.();
    }
    commitMainHistoryOnce(currentUnicode, false);
    setProject((prev) => {
      const prevIvsVariant =
        ivsKey && currentUnicode === selectedUnicodeRef.current
          ? prev.ivsVariants?.[ivsKey]
          : undefined;
      const effIvsKey = prevIvsVariant && ivsKey ? ivsKey : null;
      const nextPixelSettings =
        prev.pixelFontSettings?.isPixelFontProject &&
        countFilledPixelGlyphs(prev, { unicode: currentUnicode, ivsKey: effIvsKey }) === 0
          ? { ...prev.pixelFontSettings, isPixelFontProject: false }
          : prev.pixelFontSettings;
      if (prevIvsVariant && ivsKey) {
        if (prevIvsVariant.glyph.locked) return prev;
        const { pixelData: _removed, ...rest } = prevIvsVariant.glyph;
        return {
          ...prev,
          ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
          ivsVariants: {
            ...prev.ivsVariants,
            [ivsKey]: {
              ...prevIvsVariant,
              glyph: { ...rest, contours: backup, modified: true },
              updatedAt: Date.now(),
            },
          },
          updatedAt: Date.now(),
        };
      }
      const existing = prev.glyphs[currentUnicode];
      if (!existing || existing.locked) return prev;
      const { pixelData: _removed, ...rest } = existing;
      return {
        ...prev,
        ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
        glyphs: {
          ...prev.glyphs,
          [currentUnicode]: { ...rest, contours: backup, modified: true },
        },
        updatedAt: Date.now(),
      };
    });
    const nextGrid = new Uint8Array(rasterized);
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
      const prevHist = historyRef.current;
      const prevIdx = historyIdxRef.current;
      const newHistory: Uint8Array[] = prevHist.slice(0, prevIdx + 1).map((h) => new Uint8Array(h));
      newHistory.push(new Uint8Array(nextGrid));
      if (newHistory.length > 40) newHistory.shift();
      const nextIdx = newHistory.length - 1;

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
      const src = currentGridRef.current;
      const next = new Uint8Array(gridWidth * gridHeight);
      for (let y = 0; y < gridHeight; y++) {
        for (let x = 0; x < gridWidth; x++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < gridWidth && ny >= 0 && ny < gridHeight) {
            next[ny * gridWidth + nx] = src[y * gridWidth + x];
          }
        }
      }
      pushHistory(next);
    },
    [gridWidth, gridHeight, pushHistory]
  );

  // Explicit size operations update the project-wide default grid size.
  // Drawing one glyph at another size (autoSaveGlyph) does not.
  const updatePixelDefaultSize = useCallback(
    (w: number, h: number) => {
      // M9: an explicit default-size change is a project-level change;
      // register its history first, but only when the size changes.
      const prevSettings = projectRef.current.pixelFontSettings;
      if (prevSettings?.defaultWidth === w && prevSettings?.defaultHeight === h) return;
      commitProjectHistory?.();
      setProject((prev) => {
        const prevSettings = prev.pixelFontSettings;
        return {
          ...prev,
          pixelFontSettings: {
            isPixelFontProject: prevSettings?.isPixelFontProject ?? false,
            defaultWidth: w,
            defaultHeight: h,
            dotShape: prevSettings?.dotShape ?? 'square',
            mergeContours: prevSettings?.mergeContours ?? true,
            ...(prevSettings?.proportionalSpacing !== undefined
              ? { proportionalSpacing: prevSettings.proportionalSpacing }
              : {}),
          },
          updatedAt: Date.now(),
        };
      });
    },
    [setProject, commitProjectHistory]
  );

  const requestGridSizeChange = useCallback(
    (
      w: number,
      h: number,
      options?: { preset?: PixelGridPreset; notifyLabel?: string }
    ): boolean => {
      const nextW = Math.max(3, Math.min(128, Math.floor(w) || 12));
      const nextH = Math.max(3, Math.min(128, Math.floor(h) || 12));
      if (nextW === gridWidth && nextH === gridHeight) {
        if (options?.preset) {
          setPreset(options.preset);
        }
        if (options?.notifyLabel) {
          onShowToast(`解像度を ${options.notifyLabel} に変更しました`, 'info');
        }
        return true;
      }
      setPendingGridSizeChange({
        width: nextW,
        height: nextH,
        preset: options?.preset,
        notifyLabel: options?.notifyLabel,
      });
      return false;
    },
    [gridWidth, gridHeight, onShowToast]
  );

  const confirmGridSizeChange = useCallback(() => {
    const pending = pendingGridSizeChange;
    if (!pending) return;
    setPendingGridSizeChange(null);
    setGridWidth(pending.width);
    setGridHeight(pending.height);
    if (pending.preset) {
      setPreset(pending.preset);
    }
    updatePixelDefaultSize(pending.width, pending.height);
    if (pending.notifyLabel) {
      onShowToast(`解像度を ${pending.notifyLabel} に変更しました`, 'info');
    }
  }, [pendingGridSizeChange, updatePixelDefaultSize, onShowToast]);

  const cancelGridSizeChange = useCallback(() => {
    setPendingGridSizeChange(null);
    setSizeResetNonce((n) => n + 1);
  }, []);

  const handlePresetSelect = (
    p: PixelGridPreset,
    options?: { notifyOnApply?: boolean }
  ): boolean => {
    const found = PRESET_SIZES.find((item) => item.id === p);
    if (found && p !== 'custom') {
      return requestGridSizeChange(found.w, found.h, {
        preset: p,
        notifyLabel: options?.notifyOnApply ? found.label : undefined,
      });
    }
    setPreset(p);
    if (options?.notifyOnApply && found) {
      onShowToast(`解像度を ${found.label} に変更しました`, 'info');
    }
    return true;
  };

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
    const empty = new Uint8Array(gridWidth * gridHeight);
    pushHistory(empty);
  };

  const handleInvert = () => {
    const src = currentGridRef.current;
    const next = new Uint8Array(gridWidth * gridHeight);
    for (let i = 0; i < src.length; i++) {
      next[i] = src[i] === 1 ? 0 : 1;
    }
    pushHistory(next);
  };

  const handleFlipH = () => {
    const src = currentGridRef.current;
    const next = new Uint8Array(gridWidth * gridHeight);
    for (let y = 0; y < gridHeight; y++) {
      for (let x = 0; x < gridWidth; x++) {
        next[y * gridWidth + (gridWidth - 1 - x)] = src[y * gridWidth + x];
      }
    }
    pushHistory(next);
  };

  const handleFlipV = () => {
    const src = currentGridRef.current;
    const next = new Uint8Array(gridWidth * gridHeight);
    for (let y = 0; y < gridHeight; y++) {
      for (let x = 0; x < gridWidth; x++) {
        next[(gridHeight - 1 - y) * gridWidth + x] = src[y * gridWidth + x];
      }
    }
    pushHistory(next);
  };

  const handleRotate90 = () => {
    if (gridWidth !== gridHeight) {
      onShowToast('回転は正方形グリッドのみ対応しています', 'info');
      return;
    }
    const src = currentGridRef.current;
    const next = new Uint8Array(gridWidth * gridHeight);
    for (let y = 0; y < gridHeight; y++) {
      for (let x = 0; x < gridWidth; x++) {
        next[x * gridWidth + (gridHeight - 1 - y)] = src[y * gridWidth + x];
      }
    }
    pushHistory(next);
  };

  const handleAddOutline = () => {
    const src = currentGridRef.current;
    const next = new Uint8Array(src);
    for (let y = 0; y < gridHeight; y++) {
      for (let x = 0; x < gridWidth; x++) {
        if (src[y * gridWidth + x] === 1) {
          const neighbors = [
            [x + 1, y],
            [x - 1, y],
            [x, y + 1],
            [x, y - 1],
            [x + 1, y + 1],
            [x - 1, y + 1],
            [x + 1, y - 1],
            [x - 1, y - 1],
          ];
          for (const [nx, ny] of neighbors) {
            if (nx >= 0 && nx < gridWidth && ny >= 0 && ny < gridHeight) {
              next[ny * gridWidth + nx] = 1;
            }
          }
        }
      }
    }
    pushHistory(next);
  };

  const handleAddShadow = () => {
    const src = currentGridRef.current;
    const next = new Uint8Array(src);
    for (let y = 0; y < gridHeight; y++) {
      for (let x = 0; x < gridWidth; x++) {
        if (src[y * gridWidth + x] === 1) {
          const nx = x + 1;
          const ny = y + 1;
          if (nx < gridWidth && ny < gridHeight) {
            next[ny * gridWidth + nx] = 1;
          }
        }
      }
    }
    pushHistory(next);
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
