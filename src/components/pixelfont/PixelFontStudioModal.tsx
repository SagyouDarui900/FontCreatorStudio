import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  X,
  Pencil,
  BookOpen,
  Grid,
  Gamepad2,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Download,
  Undo2,
  Redo2,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  FlipHorizontal,
  FlipVertical,
  RotateCw,
  Trash2,
  ImageIcon,
  Type,
  Upload,
  RotateCcw,
  Sparkles,
  Lock,
} from 'lucide-react';
import JSZip from 'jszip';
import { downloadBlob, downloadUrl, reduceScaleToFitCanvasArea, fitsCanvasArea, MAX_CANVAS_AREA_PX } from '../../utils/download';
import { FontProject, GlyphData } from '../../types';
import { getThemeClasses } from '../../utils/theme';
import {
  ExportOutputFormat,
  shareOrDownloadFont,
  deliverCompiledFontBlob,
  formatFontCompileError,
} from '../../utils/font';
import {
  FontWorkerProgress,
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../workers/fontWorkerClient';
import { pixelGridToContours, rasterizeGlyphToPixelGrid, resamplePixelGrid, normalizePixelGrid, drawPixelDotShape } from '../../utils/pixelFontUtils';
import { UNICODE_CATEGORIES, getCategoryCharList } from '../../data/unicodeTables';
import { PixelFontStudioModalProps } from './types';
import { usePixelGridState } from './hooks/usePixelGridState';
import { useIsTopModal } from '../modals/ModalStackFrame';
import { ConfirmDialog } from '../modals/ConfirmDialog';
import { usePixelTrace } from './hooks/usePixelTrace';
import { usePixelDrawing } from './hooks/usePixelDrawing';
import { PixelToolbar } from './PixelToolbar';
import { PixelGlyphDrawer } from './PixelGlyphDrawer';
import { PixelPresetsPanel } from './PixelPresetsPanel';
import { PixelExportPanel } from './PixelExportPanel';
import { PixelDrawingCanvas } from './PixelDrawingCanvas';

/**
 * Code-point guard (2-6b). Project glyph keys come from loaded project
 * data, so an invalid key (NaN, negative, or above U+10FFFF) must not
 * throw RangeError out of String.fromCodePoint and abort an export.
 */
export function isValidCodePoint(u: number): boolean {
  return Number.isInteger(u) && u >= 0 && u <= 0x10ffff;
}

/** String.fromCodePoint that returns '' for an invalid code point instead of throwing. */
export function charFromCodePoint(u: number): string {
  return isValidCodePoint(u) ? String.fromCodePoint(u) : '';
}

/** Fallback atlas/file label for an invalid code point, e.g. `U_110000` or `U_INVALID`. */
export function codePointFallbackLabel(u: number): string {
  if (Number.isInteger(u) && u >= 0) {
    return `U_${u.toString(16).toUpperCase().padStart(4, '0')}`;
  }
  return 'U_INVALID';
}

export const PixelFontStudioModal: React.FC<PixelFontStudioModalProps> = ({
  project,
  setProject,
  isOpen,
  onClose,
  isLight,
  theme = isLight ? 'light' : 'dark',
  selectedUnicode,
  activeIvsKey = null,
  onSelectGlyph,
  onShowToast,
  commitHistory,
  commitProjectHistory,
  onOpenExportModal,
}) => {
  const themeClasses = getThemeClasses(theme);
  const [glyphSearchQuery, setGlyphSearchQuery] = useState<string>('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [showGlyphDrawer, setShowGlyphDrawer] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<'canvas' | 'glyphs' | 'presets' | 'export'>('canvas');
  const [previewText, setPreviewText] = useState<string>('あいうえお ABC 123');
  const [pngScale, setPngScale] = useState<number>(8);
  const [exportFormat, setExportFormat] = useState<ExportOutputFormat>('otf');
  const [isExportingFont, setIsExportingFont] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<FontWorkerProgress | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) {
      exportAbortRef.current?.abort();
      exportAbortRef.current = null;
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
      exportAbortRef.current = null;
    };
  }, []);

  const {
    preset,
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
    isCurrentGlyphLocked,
    isEditingIvs,
    notifyLocked,
  } = usePixelGridState({
    project,
    setProject,
    isOpen,
    selectedUnicode,
    activeIvsKey,
    onShowToast,
    commitHistory,
    commitProjectHistory,
  });

  const {
    showTrace,
    setShowTrace,
    showTracePanel,
    setShowTracePanel,
    traceSource,
    setTraceSource,
    traceChar,
    setTraceChar,
    traceFontFamily,
    setTraceFontFamily,
    traceOpacity,
    setTraceOpacity,
    traceScale,
    setTraceScale,
    traceOffsetX,
    setTraceOffsetX,
    traceOffsetY,
    setTraceOffsetY,
    traceThreshold,
    setTraceThreshold,
    traceImageSrc,
    setTraceImageSrc,
    traceImageVersion,
    traceImageRef,
    fileInputRef,
    handleImageUpload,
    clearTraceImage,
    handleAutoBinarizeTrace,
  } = usePixelTrace({
    currentGlyph,
    gridWidth,
    gridHeight,
    pushHistory,
    onShowToast,
  });

  const {
    tool,
    setTool,
    brushSize,
    setBrushSize,
    brushStamp,
    setBrushStamp,
    showGridLines,
    setShowGridLines,
    showSubdivisions,
    setShowSubdivisions,
    showMetricsGuides,
    setShowMetricsGuides,
    symmetryH,
    setSymmetryH,
    symmetryV,
    setSymmetryV,
    isDrawing,
    previewGrid,
    hoverPos,
    setHoverPos,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    commitCurrentStroke,
  } = usePixelDrawing({
    gridWidth,
    gridHeight,
    grid,
    setGrid,
    currentGridRef,
    pushHistory,
    canvasRef,
    isLocked: isCurrentGlyphLocked,
    onLockedAttempt: notifyLocked,
  });

  const isTopModal = useIsTopModal();

  // Dedicated Keyboard Shortcuts
  useEffect(() => {
    if (!isOpen || !isTopModal || pendingGridSizeChange) return;

    const handleStudioKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const activeEl = document.activeElement;
      const isInputActive =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          (activeEl as HTMLElement).isContentEditable);

      if (isInputActive) return;

      if (e.key === 'Escape') {
        if (e.repeat) return;
        e.preventDefault();
        e.stopPropagation();
        if (isDrawing) {
          commitCurrentStroke();
        }
        if (isFullscreen) {
          setIsFullscreen(false);
          return;
        }
        onClose();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        e.stopPropagation();
        handleRedo();
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'f' && !e.repeat) {
          e.preventDefault();
          e.stopPropagation();
          setIsFullscreen((prev) => !prev);
          return;
        } else if (key === 'b' || key === 'p') {
          e.preventDefault();
          e.stopPropagation();
          setTool('pencil');
        } else if (key === 'e') {
          e.preventDefault();
          e.stopPropagation();
          setTool('eraser');
        } else if (key === 'g') {
          e.preventDefault();
          e.stopPropagation();
          setTool('bucket');
        } else if (key === 'l') {
          e.preventDefault();
          e.stopPropagation();
          setTool('line');
        } else if (key === 'r') {
          e.preventDefault();
          e.stopPropagation();
          setTool('rect');
        } else if (key === 'c') {
          e.preventDefault();
          e.stopPropagation();
          setTool('circle');
        }
      }

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'ArrowUp') handleShift(0, -1);
        else if (e.key === 'ArrowDown') handleShift(0, 1);
        else if (e.key === 'ArrowLeft') handleShift(-1, 0);
        else if (e.key === 'ArrowRight') handleShift(1, 0);
        return;
      }
    };

    window.addEventListener('keydown', handleStudioKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleStudioKeyDown, true);
    };
  }, [isOpen, isTopModal, pendingGridSizeChange, isFullscreen, handleUndo, handleRedo, onClose, handleShift, setTool, isDrawing, commitCurrentStroke]);

  // Project Glyphs & Categories
  const projectGlyphUnicodes = useMemo(() => {
    return Object.keys(project.glyphs)
      .map((k) => parseInt(k, 10))
      .sort((a, b) => a - b);
  }, [project.glyphs]);

  const displayedGlyphList = useMemo(() => {
    let pool: { unicode: number; char: string; hasData: boolean }[] = [];

    if (activeCategory === 'all') {
      pool = projectGlyphUnicodes.map((u) => {
        const g = project.glyphs[u];
        const hasData = Boolean(
          (g?.pixelData && g.pixelData.data.some((d) => d === 1)) || (g?.contours && g.contours.length > 0)
        );
        return {
          unicode: u,
          char: g?.char || (u ? charFromCodePoint(u) : ''),
          hasData,
        };
      });

      if (pool.length === 0) {
        const defaultCat = UNICODE_CATEGORIES.find((c) => c.id === 'hiragana');
        if (defaultCat) {
          pool = getCategoryCharList(defaultCat).map((item) => {
            const g = project.glyphs[item.code];
            const hasData = Boolean(
              (g?.pixelData && g.pixelData.data.some((d) => d === 1)) || (g?.contours && g.contours.length > 0)
            );
            return {
              unicode: item.code,
              char: item.char,
              hasData,
            };
          });
        }
      }
    } else if (activeCategory === 'drawn') {
      pool = projectGlyphUnicodes
        .filter((u) => {
          const g = project.glyphs[u];
          return Boolean(
            (g?.pixelData && g.pixelData.data.some((d) => d === 1)) || (g?.contours && g.contours.length > 0)
          );
        })
        .map((u) => ({
          unicode: u,
          char: project.glyphs[u]?.char || charFromCodePoint(u),
          hasData: true,
        }));
    } else {
      const targetCatId = activeCategory === 'basic_latin' ? 'basic_latin_alnum' : activeCategory;
      const cat = UNICODE_CATEGORIES.find((c) => c.id === targetCatId || c.id === activeCategory);
      if (cat) {
        const charItems = getCategoryCharList(cat);
        pool = charItems.map((item) => {
          const u = item.code;
          const g = project.glyphs[u];
          const hasData = Boolean(
            (g?.pixelData && g.pixelData.data.some((d) => d === 1)) || (g?.contours && g.contours.length > 0)
          );
          return {
            unicode: u,
            char: item.char,
            hasData,
          };
        });
      }
    }

    if (glyphSearchQuery.trim()) {
      const query = glyphSearchQuery.trim().toLowerCase();
      pool = pool.filter((item) => {
        const hex = item.unicode.toString(16).toLowerCase();
        const hexPadded = hex.padStart(4, '0');
        return (
          item.char.toLowerCase().includes(query) ||
          hex.includes(query) ||
          hexPadded.includes(query) ||
          `u+${hex}`.includes(query) ||
          `u+${hexPadded}`.includes(query) ||
          `0x${hex}`.includes(query) ||
          `0x${hexPadded}`.includes(query)
        );
      });
    }

    return pool;
  }, [projectGlyphUnicodes, project.glyphs, activeCategory, glyphSearchQuery]);

  const handleSelectGlyphItem = (unicode: number) => {
    // Save only when the current glyph has unsaved edits. Switching
    // glyphs must not rewrite the stored pixelData or mark the project
    // as a pixel font project.
    commitCurrentGlyphEdits();
    setCurrentUnicode(unicode);
    onSelectGlyph?.(unicode);
    loadGlyphPixelGrid(unicode, gridWidth, gridHeight);
    const g = project.glyphs[unicode];
    const ch = g?.char || (unicode ? charFromCodePoint(unicode) : '');
    if (ch) {
      setTraceChar(ch);
    }
  };

  const handlePrevGlyph = () => {
    const list = displayedGlyphList.length > 0 ? displayedGlyphList.map((i) => i.unicode) : projectGlyphUnicodes;
    const idx = list.indexOf(currentUnicode);
    if (idx > 0) {
      handleSelectGlyphItem(list[idx - 1]);
    } else if (idx === -1 && list.length > 0) {
      handleSelectGlyphItem(list[0]);
    }
  };

  const handleNextGlyph = () => {
    const list = displayedGlyphList.length > 0 ? displayedGlyphList.map((i) => i.unicode) : projectGlyphUnicodes;
    const idx = list.indexOf(currentUnicode);
    if (idx >= 0 && idx < list.length - 1) {
      handleSelectGlyphItem(list[idx + 1]);
    } else if (idx === -1 && list.length > 0) {
      handleSelectGlyphItem(list[0]);
    }
  };

  // Build up-to-date glyph & IVS maps including live current grid edits
  const buildEffectiveGlyphs = (): {
    glyphs: Record<number, GlyphData>;
    ivsVariants: FontProject['ivsVariants'];
  } => {
    const activeGrid = currentGridRef.current || grid;
    const upm = project.metadata.unitsPerEm || 1000;
    const asc = project.metadata.ascender ?? 800;
    const desc = project.metadata.descender ?? -200;
    const updatedGlyphs: Record<number, GlyphData> = { ...project.glyphs };
    const updatedIvsVariants = project.ivsVariants ? { ...project.ivsVariants } : undefined;
    const isCurrentActive = activeGrid.some((p) => p === 1);

    const buildUpdatedGlyph = (base: GlyphData, includeContours: boolean): GlyphData => ({
      ...base,
      unicode: currentUnicode,
      char: base.char || (currentUnicode ? charFromCodePoint(currentUnicode) : ''),
      contours: includeContours
        ? pixelGridToContours(
            activeGrid,
            gridWidth,
            gridHeight,
            upm,
            asc,
            desc,
            base.advanceWidth || upm,
            dotShape,
            mergeContours
          )
        : [],
      pixelData: {
        width: gridWidth,
        height: gridHeight,
        data: Array.from(activeGrid),
        shape: dotShape,
      },
      modified: true,
    });

    const targetBase =
      isEditingIvs && activeIvsKey && updatedIvsVariants?.[activeIvsKey]
        ? updatedIvsVariants[activeIvsKey].glyph
        : updatedGlyphs[currentUnicode];
    const hasMismatchedResolution = Boolean(
      targetBase?.pixelData &&
        targetBase.pixelData.width &&
        targetBase.pixelData.height &&
        (targetBase.pixelData.width !== gridWidth || targetBase.pixelData.height !== gridHeight)
    );
    // Keep the stored glyph at its original resolution when viewing a display-only resample without edits.
    if (hasMismatchedResolution && !isCurrentGridDirty()) {
      return { glyphs: updatedGlyphs, ivsVariants: updatedIvsVariants };
    }

    if (isEditingIvs && activeIvsKey && updatedIvsVariants?.[activeIvsKey]) {
      const ivsEntry = updatedIvsVariants[activeIvsKey];
      if (isCurrentActive) {
        updatedIvsVariants[activeIvsKey] = {
          ...ivsEntry,
          glyph: buildUpdatedGlyph(ivsEntry.glyph, true),
          updatedAt: Date.now(),
        };
      } else {
        updatedIvsVariants[activeIvsKey] = {
          ...ivsEntry,
          glyph: buildUpdatedGlyph(ivsEntry.glyph, false),
          updatedAt: Date.now(),
        };
      }
      return { glyphs: updatedGlyphs, ivsVariants: updatedIvsVariants };
    }

    if (isCurrentActive) {
      updatedGlyphs[currentUnicode] = buildUpdatedGlyph(currentGlyph, true);
    } else if (updatedGlyphs[currentUnicode]) {
      updatedGlyphs[currentUnicode] = buildUpdatedGlyph(updatedGlyphs[currentUnicode], false);
    }

    return { glyphs: updatedGlyphs, ivsVariants: updatedIvsVariants };
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const handleOpenFullExportModal = () => {
    commitCurrentGlyphEdits();
    onOpenExportModal?.();
  };

  // Unified font export handler supporting OTF, TTF, WOFF2, and WebFont Kit ZIP
  // through the shared compileExport worker / io.ts pipeline.
  const handleExportFontFile = async (format: ExportOutputFormat = exportFormat) => {
    // Save only when the live grid actually differs from the saved snapshot so
    // exporting while viewing another glyph at a mismatched grid size does not
    // overwrite its original resolution pixelData.
    commitCurrentGlyphEdits();

    const upm = project.metadata.unitsPerEm || 1000;
    const asc = project.metadata.ascender ?? 800;
    const desc = project.metadata.descender ?? -200;
    const { glyphs: updatedGlyphs, ivsVariants: updatedIvsVariants } = buildEffectiveGlyphs();

    const hasAnyGlyphs = Object.values(updatedGlyphs).some(
      (g) => (g.pixelData && g.pixelData.data && g.pixelData.data.some((d) => d === 1)) || (g.contours && g.contours.length > 0)
    );
    const hasAnyIvs = Boolean(
      updatedIvsVariants &&
        Object.values(updatedIvsVariants).some(
          (v) =>
            (v.glyph.pixelData?.data && v.glyph.pixelData.data.some((d) => d === 1)) ||
            (v.glyph.contours && v.glyph.contours.length > 0)
        )
    );

    if (!hasAnyGlyphs && !hasAnyIvs) {
      onShowToast('作成済みのドット文字がありません。先に文字を描画してください。', 'warning');
      return;
    }

    for (const [uStr, g] of Object.entries(updatedGlyphs)) {
      const u = parseInt(uStr, 10);
      if (g.pixelData && g.pixelData.data && (!g.contours || g.contours.length === 0)) {
        const gGrid = normalizePixelGrid(g.pixelData.data);
        if (gGrid.some((d) => d === 1)) {
          const c = pixelGridToContours(
            gGrid,
            g.pixelData.width || gridWidth,
            g.pixelData.height || gridHeight,
            upm,
            asc,
            desc,
            g.advanceWidth || upm,
            g.pixelData.shape || dotShape,
            mergeContours
          );
          updatedGlyphs[u] = { ...g, contours: c };
        }
      }
    }

    const projectToExport: FontProject = {
      ...project,
      glyphs: updatedGlyphs,
      ...(updatedIvsVariants ? { ivsVariants: updatedIvsVariants } : {}),
      pixelFontSettings: {
        isPixelFontProject: true,
        defaultWidth: gridWidth,
        defaultHeight: gridHeight,
        dotShape,
        mergeContours,
      },
      updatedAt: Date.now(),
    };

    // Warn when glyphs use different grid sizes: dots end up with
    // different sizes in the same em box.
    const exportSizes = new Set<string>();
    for (const g of Object.values(updatedGlyphs)) {
      if (g.pixelData && g.pixelData.width && g.pixelData.height) {
        exportSizes.add(`${g.pixelData.width}x${g.pixelData.height}`);
      }
    }
    if (exportSizes.size > 1) {
      onShowToast(
        `グリッドサイズが混在しています（${[...exportSizes].join('、')}）。ドットの寸法が文字ごとに異なります。`,
        'warning'
      );
    }

    exportAbortRef.current?.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setIsExportingFont(true);
    setExportProgress({ percent: 0, stage: '書き出し準備中...' });

    try {
      const exportOptions = {
        scaleFactor: 1.0,
        balanceSideBearings: false,
        mergeOverlaps: false,
        normalizeWinding: true,
        fallbackFormat: 'otf' as const,
      };
      let result: { method: 'share' | 'download' | 'cancelled'; filename: string; warnings: string[] };
      if (isWebWorkerSupported()) {
        const compiled = await runFontWorkerTask(
          'compileExport',
          {
            project: projectToExport,
            format,
            options: exportOptions,
          },
          {
            signal: controller.signal,
            onProgress: (p) => setExportProgress(p),
          }
        );
        const blob = new Blob([compiled.buffer], { type: compiled.mimeType });
        const delivery = await deliverCompiledFontBlob(
          blob,
          compiled.filename,
          compiled.mimeType,
          compiled.titleLabel,
          projectToExport.metadata.familyName,
          'share'
        );
        result = { ...delivery, warnings: compiled.warnings };
      } else {
        result = await shareOrDownloadFont(projectToExport, format, exportOptions);
      }

      if (result.method === 'cancelled') {
        onShowToast('フォントの共有・保存をキャンセルしました', 'info');
        return;
      }

      const formatLabel =
        format === 'web_kit_zip'
          ? 'Webフォントキット (.zip)'
          : `${format.toUpperCase()} 形式 (.${format})`;
      const warningNote =
        result.warnings.length > 0 ? `（警告: ${result.warnings[0]}）` : '';
      const familyLabel = project.metadata.familyName || 'PixelFont';
      const msg =
        result.method === 'share'
          ? `「${familyLabel}」の ${format === 'web_kit_zip' ? 'Webフォントキット' : format.toUpperCase()} 共有シートを開きました${warningNote}`
          : `「${familyLabel}」を ${formatLabel} で出力しました${warningNote}`;
      onShowToast(msg, result.warnings.length > 0 ? 'warning' : 'success');
    } catch (err: unknown) {
      if (err instanceof WorkerCancelledError) {
        onShowToast('フォントの書き出しを中断しました', 'info');
        return;
      }
      console.error('Failed to export pixel font:', err);
      onShowToast(formatFontCompileError(err), 'error');
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
      }
      setIsExportingFont(false);
      setExportProgress(null);
    }
  };

  const handleExportSinglePng = () => {
    const activeGrid = currentGridRef.current || grid;
    const requestedScale = Math.max(1, Math.min(32, pngScale || 8));
    // 2-6(a): a 128x128 grid at 32x is exactly 4096x4096, i.e. the canvas
    // area limit; lower the scale instead of producing an oversized canvas.
    const scale = reduceScaleToFitCanvasArea(gridWidth, gridHeight, requestedScale);
    const outW = gridWidth * scale;
    const outH = gridHeight * scale;
    const offCanvas = document.createElement('canvas');
    offCanvas.width = outW;
    offCanvas.height = outH;
    const oCtx = offCanvas.getContext('2d');
    if (!oCtx) return;

    oCtx.clearRect(0, 0, outW, outH);
    oCtx.fillStyle = '#000000';
    for (let gy = 0; gy < gridHeight; gy++) {
      for (let gx = 0; gx < gridWidth; gx++) {
        if (activeGrid[gy * gridWidth + gx] === 1) {
          drawPixelDotShape(oCtx, gx * scale, gy * scale, scale, scale, dotShape);
        }
      }
    }

    const codeHex = (currentUnicode || 0).toString(16).toUpperCase().padStart(4, '0');
    const safeChar = (currentGlyph.char || '').replace(/[\\/:*?"<>|\s]/g, '') || `U_${codeHex}`;
    let url: string;
    try {
      url = offCanvas.toDataURL('image/png');
    } catch {
      onShowToast('PNG画像の生成に失敗しました。グリッドサイズまたは倍率を下げてください。', 'error');
      return;
    }
    downloadUrl(url, `pixel_${safeChar}_U${codeHex}_${gridWidth}x${gridHeight}_x${scale}.png`);
    const scaleNote = scale < requestedScale ? `（Canvasの面積上限のため倍率を${requestedScale}倍から${scale}倍に下げました）` : '';
    onShowToast(`「${currentGlyph.char}」の単体PNG画像 (${outW}×${outH}、${scale}倍) をダウンロードしました${scaleNote}`, 'success');
  };

  const getGlyphBitmapAtStudioSize = (g: GlyphData): Uint8Array => {
    if (g.pixelData && g.pixelData.data && g.pixelData.data.length > 0) {
      const pw = g.pixelData.width || gridWidth;
      const ph = g.pixelData.height || gridHeight;
      const normalized = normalizePixelGrid(g.pixelData.data);
      return pw === gridWidth && ph === gridHeight && normalized.length === gridWidth * gridHeight
        ? normalized
        : resamplePixelGrid(normalized, pw, ph, gridWidth, gridHeight);
    }
    return rasterizeGlyphToPixelGrid(
      g,
      gridWidth,
      gridHeight,
      project.metadata.unitsPerEm || 1000,
      project.metadata.ascender ?? 800,
      project.metadata.descender ?? -200
    );
  };

  const handleExportSpritesheet = async () => {
    commitCurrentGlyphEdits();
    const { glyphs: effectiveGlyphs } = buildEffectiveGlyphs();
    const entries = (Object.entries(effectiveGlyphs) as [string, GlyphData][])
      .filter(
        ([_, g]) => (g.pixelData && g.pixelData.data.some((d) => d === 1)) || (g.contours && g.contours.length > 0)
      )
      .sort(([a], [b]) => parseInt(a, 10) - parseInt(b, 10));

    if (entries.length === 0) {
      onShowToast('作成済みのドット文字がありません', 'warning');
      return;
    }

    const cols = Math.ceil(Math.sqrt(entries.length));
    const rows = Math.ceil(entries.length / cols);
    const requestedCellScale = dotShape === 'square' ? 1 : Math.max(4, Math.min(16, pngScale || 8));
    // 2-6(a): lower the cell scale instead of producing a sheet past the
    // canvas area limit (16,777,216 px). Splitting the sheet would change
    // the atlas format callers rely on, and aborting would lose the
    // export for large fonts; lowering the scale keeps a single
    // PNG + atlas.json pair. When even scale 1 does not fit (square dots
    // with very many glyphs), abort with a warning instead.
    const cellScale = reduceScaleToFitCanvasArea(cols * gridWidth, rows * gridHeight, requestedCellScale);
    if (!fitsCanvasArea(cols * gridWidth, rows * gridHeight, cellScale)) {
      onShowToast(
        `スプライトシートがCanvasの面積上限（${MAX_CANVAS_AREA_PX.toLocaleString()}px）を超えるため出力できません。収録文字数を減らすか、グリッドサイズを小さくしてください。`,
        'error'
      );
      return;
    }
    const cellBoxW = gridWidth * cellScale;
    const cellBoxH = gridHeight * cellScale;
    const sheetCanvas = document.createElement('canvas');
    sheetCanvas.width = cols * cellBoxW;
    sheetCanvas.height = rows * cellBoxH;
    const sCtx = sheetCanvas.getContext('2d');
    if (!sCtx) return;

    sCtx.clearRect(0, 0, sheetCanvas.width, sheetCanvas.height);
    const atlasJson: Record<string, { char: string; unicode: number; x: number; y: number; w: number; h: number }> = {};

    entries.forEach(([uStr, g], idx) => {
      const u = parseInt(uStr, 10);
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const startX = col * cellBoxW;
      const startY = row * cellBoxH;

      const gGrid = getGlyphBitmapAtStudioSize(g);
      const glyphShape = g.pixelData?.shape || dotShape;

      sCtx.fillStyle = '#ffffff';
      for (let gy = 0; gy < gridHeight; gy++) {
        for (let gx = 0; gx < gridWidth; gx++) {
          if (gGrid[gy * gridWidth + gx] === 1) {
            drawPixelDotShape(
              sCtx,
              startX + gx * cellScale,
              startY + gy * cellScale,
              cellScale,
              cellScale,
              cellScale === 1 ? 'square' : glyphShape
            );
          }
        }
      }

      // 2-6(b): an invalid code point must not throw RangeError here and
      // abort the export. Fall back to a `U_XXXX` label for the atlas key.
      const keyChar = g.char || charFromCodePoint(u) || codePointFallbackLabel(u);
      atlasJson[keyChar] = {
        char: keyChar,
        unicode: Number.isInteger(u) ? u : 0,
        x: startX,
        y: startY,
        w: cellBoxW,
        h: cellBoxH,
      };
    });

    const safeFileBase = (project.name || 'pixel_font').replace(/[\\/:*?"<>|]/g, '_');
    let pngUrl: string;
    try {
      pngUrl = sheetCanvas.toDataURL('image/png');
    } catch {
      onShowToast('スプライトシート画像の生成に失敗しました。収録文字数またはグリッドサイズを減らしてください。', 'error');
      return;
    }

    // 2-3: pack the PNG and atlas.json into a single ZIP so the export is
    // one download instead of two back-to-back downloads in one handler.
    const pngName = `${safeFileBase}_spritesheet_${gridWidth}x${gridHeight}.png`;
    const zip = new JSZip();
    zip.file(pngName, pngUrl.slice(pngUrl.indexOf(',') + 1), { base64: true });
    zip.file(
      `${safeFileBase}_atlas.json`,
      JSON.stringify({ fontName: project.name, gridWidth, gridHeight, dotShape, cellScale, glyphs: atlasJson }, null, 2)
    );
    let zipBlob: Blob;
    try {
      zipBlob = await zip.generateAsync({ type: 'blob' });
    } catch {
      onShowToast('スプライトシートのZIP生成に失敗しました', 'error');
      return;
    }
    downloadBlob(zipBlob, `${safeFileBase}_spritesheet_${gridWidth}x${gridHeight}.zip`);

    const scaleNote = cellScale < requestedCellScale ? `（Canvasの面積上限のためセル倍率を${requestedCellScale}倍から${cellScale}倍に下げました）` : '';
    onShowToast(`全 ${entries.length} 文字のスプライトシート (PNG + atlas.json をZIPにまとめて) を出力しました${scaleNote}`, 'success');
  };

  const handleExportCHeader = () => {
    commitCurrentGlyphEdits();
    const { glyphs: effectiveGlyphs } = buildEffectiveGlyphs();
    const entries = (Object.entries(effectiveGlyphs) as [string, GlyphData][])
      .filter(
        ([_, g]) => (g.pixelData && g.pixelData.data.some((d) => d === 1)) || (g.contours && g.contours.length > 0)
      )
      .sort(([a], [b]) => parseInt(a, 10) - parseInt(b, 10));

    if (entries.length === 0) {
      onShowToast('作成済みのドット文字がありません', 'warning');
      return;
    }

    const macroId =
      (project.name || 'FONT')
        .toUpperCase()
        .replace(/[^A-Z0-9_]/g, '_')
        .replace(/^_+|_+$/g, '') || 'FONT';

    let code = `// Pixel Font: ${project.name || 'PixelFont'}\n`;
    code += `// Resolution: ${gridWidth}x${gridHeight}\n`;
    code += `// Total Glyphs: ${entries.length}\n\n`;
    code += `#ifndef PIXEL_FONT_${macroId}_H\n`;
    code += `#define PIXEL_FONT_${macroId}_H\n\n`;
    code += `#include <stdint.h>\n\n`;
    code += `const uint8_t FONT_WIDTH = ${gridWidth};\n`;
    code += `const uint8_t FONT_HEIGHT = ${gridHeight};\n\n`;

    entries.forEach(([uStr, g]) => {
      const u = parseInt(uStr, 10);
      const safeU = Number.isInteger(u) && u >= 0 ? u : 0;
      const uHex = safeU.toString(16).toUpperCase().padStart(4, '0');
      const gGrid = getGlyphBitmapAtStudioSize(g);
      const commentChar = (g.char || charFromCodePoint(u) || codePointFallbackLabel(u)).replace(/[\r\n]/g, ' ');

      code += `// Character: '${commentChar}' (U+${uHex})\n`;
      code += `const uint8_t glyph_0x${uHex}[] = {\n`;

      const bytesPerRow = Math.ceil(gridWidth / 8);
      for (let y = 0; y < gridHeight; y++) {
        code += '  ';
        for (let b = 0; b < bytesPerRow; b++) {
          let byteVal = 0;
          for (let bit = 0; bit < 8; bit++) {
            const gx = b * 8 + bit;
            if (gx < gridWidth && gGrid[y * gridWidth + gx] === 1) {
              byteVal |= 1 << (7 - bit);
            }
          }
          code += `0x${byteVal.toString(16).padStart(2, '0')}, `;
        }
        code += `// Row ${y}\n`;
      }
      code += `};\n\n`;
    });

    code += `#endif // PIXEL_FONT_${macroId}_H\n`;

    const safeFileBase = (project.name || 'pixel_font').replace(/[\\/:*?"<>|]/g, '_');
    downloadBlob(new Blob([code], { type: 'text/x-c' }), `${safeFileBase}_${gridWidth}x${gridHeight}.h`);
    onShowToast('C言語ヘッダー形式ビットマップ配列を出力しました', 'success');
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ピクセルフォント"
      className="fixed inset-0 z-[60] flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-black/75 pointer-events-auto"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onMouseMove={(e) => e.stopPropagation()}
      onMouseUp={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div
        className={`w-full ${
          isFullscreen
            ? 'h-[100dvh] max-h-none rounded-none border-0'
            : 'sm:max-w-7xl h-[100dvh] sm:h-[92dvh] sm:max-h-[92dvh] rounded-none border-0 sm:border'
        } flex flex-col overflow-hidden select-none ${themeClasses.modalBg} ${themeClasses.border}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          className="hidden"
        />

        {/* DESKTOP TOP HEADER */}
        <div
          className={`hidden md:flex items-center justify-between px-3.5 sm:px-5 py-2.5 border-b shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}
        >
          <div className="flex items-center space-x-3">
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="font-bold text-sm sm:text-base leading-none tracking-tight">
                  ピクセルフォント
                </h2>
                <span className="text-[10px] font-mono px-1.5 py-0.5 bg-emerald-700/20 text-emerald-600 dark:text-emerald-400 font-extrabold border border-emerald-500/30">
                  PIXEL FONT WORKSHOP
                </span>
              </div>
              <div className="flex items-center space-x-2 mt-0.5 text-xs">
                <span className="font-black text-emerald-600 dark:text-emerald-400 text-sm">
                  「{currentGlyph.char}」
                </span>
                <span className="font-mono text-[11px] opacity-70">
                  U+{(currentUnicode || 0).toString(16).toUpperCase().padStart(4, '0')}
                </span>
                <span className="text-stone-300 dark:text-stone-700">|</span>
                <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">
                  {gridWidth}×{gridHeight}
                </span>
                <span className="font-mono text-[10.5px] opacity-75">
                  ({activePixelCount} 点灯)
                </span>
                <span className="text-stone-300 dark:text-stone-700">|</span>
                <span className="text-[10.5px] font-bold text-stone-500 dark:text-stone-400">
                  総作図: {totalDrawnPixelGlyphs} 文字
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-1.5 sm:space-x-2">
            <button
              onClick={() => handleExportFontFile('otf')}
              className={`px-2.5 py-1 text-xs font-black flex items-center space-x-1.5 border transition-colors cursor-pointer ${themeClasses.accentBtn} ${themeClasses.accentBorder}`}
              title="作成したピクセルフォントを直接OTF形式でダウンロード (.otf)"
            >
              <Download className="w-3.5 h-3.5" />
              <span>OTF出力</span>
            </button>

            <button
              onClick={() => setShowGlyphDrawer(!showGlyphDrawer)}
              className={`px-2.5 py-1 text-xs font-bold border flex items-center space-x-1 transition-colors cursor-pointer ${
                showGlyphDrawer
                  ? themeClasses.activeTool
                  : isLight
                  ? 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
                  : 'bg-[#18261f] border-stone-700 text-stone-300 hover:bg-[#203429]'
              }`}
              title="文字一覧サイドバーの開閉"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>文字一覧</span>
            </button>

            <button
              onClick={() => {
                setShowTracePanel((prev) => {
                  const next = !prev;
                  if (next && !showTrace) setShowTrace(true);
                  return next;
                });
              }}
              className={`px-2.5 py-1 text-xs font-bold border flex items-center space-x-1 transition-colors cursor-pointer ${
                showTracePanel
                  ? themeClasses.activeTool
                  : isLight
                  ? 'bg-white border-stone-300 text-stone-700 hover:bg-stone-50'
                  : 'bg-[#18261f] border-stone-700 text-stone-300 hover:bg-[#203429]'
              }`}
              title="下絵・参照文字の表示設定"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>下絵</span>
            </button>

            <div className="flex items-center border border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-[#18261f]">
              <button
                onClick={handlePrevGlyph}
                className="p-1 hover:bg-emerald-100 dark:hover:bg-emerald-950 transition-colors cursor-pointer"
                title="前の文字"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 font-mono font-bold text-xs">{currentGlyph.char}</span>
              <button
                onClick={handleNextGlyph}
                className="p-1 hover:bg-emerald-100 dark:hover:bg-emerald-950 transition-colors cursor-pointer"
                title="次の文字"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              onClick={() => setIsFullscreen(!isFullscreen)}
              className={`p-1.5 border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
              title={isFullscreen ? 'ウィンドウサイズに戻す' : 'フルスクリーン表示'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              onClick={onClose}
              className={`p-1.5 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              title="スタジオを閉じる (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* MOBILE TOP HEADER */}
        <div
          className={`flex md:hidden items-center justify-between px-2.5 py-1.5 pt-[calc(0.375rem+env(safe-area-inset-top,0px))] border-b shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}
        >
          <div className="flex items-center space-x-2 min-w-0">
            <div className="flex items-center border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#18261f]">
              <button
                onClick={handlePrevGlyph}
                className="p-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center hover:bg-emerald-100 dark:hover:bg-emerald-950 transition-colors cursor-pointer"
                title="前の文字"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setMobileTab('glyphs')}
                className="px-2 min-h-[32px] flex items-center gap-1 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 cursor-pointer"
                title="文字一覧を開く"
              >
                <span className="font-mono font-black text-sm text-emerald-600 dark:text-emerald-400">
                  {currentGlyph.char}
                </span>
                <span className="text-[9px] font-mono opacity-60">
                  U+{(currentUnicode || 0).toString(16).toUpperCase()}
                </span>
              </button>
              <button
                onClick={handleNextGlyph}
                className="p-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center hover:bg-emerald-100 dark:hover:bg-emerald-950 transition-colors cursor-pointer"
                title="次の文字"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center space-x-1 shrink-0">
            <button
              onClick={handleUndo}
              disabled={isCurrentGlyphLocked || historyIdx <= 0}
              className="p-1.5 min-w-[36px] min-h-[36px] flex items-center justify-center border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 disabled:opacity-30 transition-colors cursor-pointer"
              title="元に戻す"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={handleRedo}
              disabled={isCurrentGlyphLocked || historyIdx >= history.length - 1}
              className="p-1.5 min-w-[36px] min-h-[36px] flex items-center justify-center border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 disabled:opacity-30 transition-colors cursor-pointer"
              title="やり直し"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 min-w-[40px] min-h-[40px] flex items-center justify-center text-stone-500 hover:text-stone-900 dark:hover:text-stone-100 transition-colors cursor-pointer"
              title="閉じる"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* DESKTOP RESOLUTION PRESET BAR */}
        <PixelPresetsPanel
          preset={preset}
          onPresetSelect={handlePresetSelect}
          gridWidth={gridWidth}
          setGridWidth={setGridWidth}
          gridHeight={gridHeight}
          setGridHeight={setGridHeight}
          onRequestGridSizeChange={requestGridSizeChange}
          sizeResetNonce={sizeResetNonce}
          loadGlyphPixelGrid={loadGlyphPixelGrid}
          currentUnicode={currentUnicode}
          dotShape={dotShape}
          setDotShape={setDotShape}
          autoSaveGlyph={autoSaveGlyph}
          grid={grid}
          isLight={isLight}
          isMobile={false}
          onShowToast={onShowToast}
        />

        {/* MAIN WORKSPACE AREA */}
        <div className="flex-1 flex overflow-hidden min-h-0 relative">
          {/* DESKTOP GLYPH DRAWER */}
          {showGlyphDrawer && (
            <PixelGlyphDrawer
              displayedGlyphList={displayedGlyphList}
              currentUnicode={currentUnicode}
              glyphSearchQuery={glyphSearchQuery}
              setGlyphSearchQuery={setGlyphSearchQuery}
              activeCategory={activeCategory}
              setActiveCategory={setActiveCategory}
              onSelectGlyphItem={handleSelectGlyphItem}
              isLight={isLight}
              isMobile={false}
            />
          )}

          {/* DESKTOP DRAWING TOOLS SIDEBAR */}
          <PixelToolbar
            tool={tool}
            setTool={setTool}
            brushSize={brushSize}
            setBrushSize={setBrushSize}
            brushStamp={brushStamp}
            setBrushStamp={setBrushStamp}
            symmetryH={symmetryH}
            setSymmetryH={setSymmetryH}
            symmetryV={symmetryV}
            setSymmetryV={setSymmetryV}
            isLight={isLight}
            isMobile={false}
          />

          {/* CANVAS WORKSPACE (DESKTOP ALWAYS, MOBILE ON 'canvas' TAB) */}
          <div
            className={`${
              mobileTab === 'canvas' ? 'flex' : 'hidden md:flex'
            } flex-1 flex-col items-center justify-between p-1.5 sm:p-3 relative overflow-hidden bg-stone-200/70 dark:bg-[#060a08]`}
          >
            {/* Top Transform & Quick FX Toolbar */}
            <div
              className={`w-full z-10 flex items-center justify-between p-1 sm:p-1.5 border overflow-x-auto no-scrollbar gap-1 max-sm:flex-wrap ${
                isLight ? 'bg-white/95 border-stone-300 text-stone-800' : 'bg-[#101812]/95 border-[#294232] text-emerald-200'
              }`}
            >
              <div className="flex items-center space-x-1 shrink-0">
                <button
                  onClick={handleUndo}
                  disabled={isCurrentGlyphLocked || historyIdx <= 0}
                  className="p-1.5 border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 hover:bg-stone-200 disabled:opacity-30 transition-opacity cursor-pointer disabled:cursor-not-allowed"
                  title="元に戻す (Undo)"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={handleRedo}
                  disabled={isCurrentGlyphLocked || historyIdx >= history.length - 1}
                  className="p-1.5 border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 hover:bg-stone-200 disabled:opacity-30 transition-opacity cursor-pointer disabled:cursor-not-allowed"
                  title="やり直し (Redo)"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>

                <div className="h-4 w-[1px] bg-stone-300 dark:bg-stone-700 mx-0.5 sm:mx-1" />

                <button
                  onClick={() => handleShift(-1, 0)}
                  disabled={isCurrentGlyphLocked}
                  className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="左に1px移動"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleShift(0, -1)}
                  disabled={isCurrentGlyphLocked}
                  className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="上に1px移動"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleShift(0, 1)}
                  disabled={isCurrentGlyphLocked}
                  className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="下に1px移動"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleShift(1, 0)}
                  disabled={isCurrentGlyphLocked}
                  className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="右に1px移動"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {isCurrentGlyphLocked && (
                <div className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 shrink-0">
                  <Lock className="w-3 h-3" />
                  <span>編集ロック中</span>
                </div>
              )}

              <div className="flex items-center space-x-1 shrink-0">
                <button
                  onClick={handleFlipH}
                  disabled={isCurrentGlyphLocked}
                  className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="左右反転"
                >
                  <FlipHorizontal className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={handleFlipV}
                  disabled={isCurrentGlyphLocked}
                  className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="上下反転"
                >
                  <FlipVertical className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={handleRotate90}
                  disabled={isCurrentGlyphLocked}
                  className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="90度回転"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={handleInvert}
                  disabled={isCurrentGlyphLocked}
                  className="px-2 py-1 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-[11px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="階調反転"
                >
                  反転
                </button>
                <button
                  onClick={handleAddOutline}
                  disabled={isCurrentGlyphLocked}
                  className="px-2 py-1 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-[11px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="1px 輪郭を太らせる"
                >
                  輪郭+
                </button>
                <button
                  onClick={handleAddShadow}
                  disabled={isCurrentGlyphLocked}
                  className="px-2 py-1 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-[11px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="右下に1px シャドウ"
                >
                  影+
                </button>

                <div className="h-4 w-[1px] bg-stone-300 dark:bg-stone-700 mx-0.5 sm:mx-1" />

                <button
                  onClick={handleClear}
                  disabled={isCurrentGlyphLocked}
                  className="p-1.5 border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-600 hover:bg-red-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="全消去"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Canvas Rendering */}
            <PixelDrawingCanvas
              canvasRef={canvasRef}
              grid={grid}
              previewGrid={previewGrid}
              gridWidth={gridWidth}
              gridHeight={gridHeight}
              isLight={isLight}
              dotShape={dotShape}
              showGridLines={showGridLines}
              showSubdivisions={showSubdivisions}
              showMetricsGuides={showMetricsGuides}
              showTrace={showTrace}
              traceSource={traceSource}
              traceChar={traceChar}
              currentGlyph={currentGlyph}
              traceFontFamily={traceFontFamily}
              traceOpacity={traceOpacity}
              traceScale={traceScale}
              traceOffsetX={traceOffsetX}
              traceOffsetY={traceOffsetY}
              traceImageVersion={traceImageVersion}
              traceImageRef={traceImageRef}
              hoverPos={hoverPos}
              isDrawing={isDrawing}
              brushSize={brushSize}
              brushStamp={brushStamp}
              project={project}
              handlePointerDown={handlePointerDown}
              handlePointerMove={handlePointerMove}
              handlePointerUp={handlePointerUp}
              handlePointerCancel={handlePointerCancel}
              onPointerLeave={() => setHoverPos(null)}
            />

            {/* Mobile Bottom Floating Tool Dock */}
            <PixelToolbar
              tool={tool}
              setTool={setTool}
              brushSize={brushSize}
              setBrushSize={setBrushSize}
              brushStamp={brushStamp}
              setBrushStamp={setBrushStamp}
              symmetryH={symmetryH}
              setSymmetryH={setSymmetryH}
              symmetryV={symmetryV}
              setSymmetryV={setSymmetryV}
              isLight={isLight}
              isMobile={true}
              showTrace={showTrace}
              setShowTrace={setShowTrace}
            />

            {/* Desktop Bottom Controls Bar */}
            <div className="hidden md:flex w-full items-center justify-between pt-1">
              <div className="flex items-center space-x-2 bg-white/95 dark:bg-[#101812]/95 px-3 py-1 border border-stone-300 dark:border-stone-800 text-[11px] font-bold">
                <label className="flex items-center space-x-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showGridLines}
                    onChange={(e) => setShowGridLines(e.target.checked)}
                    className="accent-emerald-600 cursor-pointer"
                  />
                  <span>方眼線</span>
                </label>
                <span className="opacity-40">|</span>
                <label className="flex items-center space-x-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSubdivisions}
                    onChange={(e) => setShowSubdivisions(e.target.checked)}
                    className="accent-emerald-600 cursor-pointer"
                  />
                  <span>中心線</span>
                </label>
                <span className="opacity-40">|</span>
                <label className="flex items-center space-x-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showMetricsGuides}
                    onChange={(e) => setShowMetricsGuides(e.target.checked)}
                    className="accent-emerald-600 cursor-pointer"
                  />
                  <span>基準線 (Baseline)</span>
                </label>
                <span className="opacity-40">|</span>
                <label className="flex items-center space-x-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showTrace}
                    onChange={(e) => setShowTrace(e.target.checked)}
                    className="accent-emerald-600 cursor-pointer"
                  />
                  <span className="text-emerald-600 dark:text-emerald-400">下絵表示</span>
                </label>
                {dotShape === 'square' && (
                  <>
                    <span className="opacity-40">|</span>
                    <label
                      className={`flex items-center space-x-1 ${isCurrentGlyphLocked ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                      title="隣接する正方形ドットを1つの輪郭パスに最適化結合します"
                    >
                      <input
                        type="checkbox"
                        checked={mergeContours}
                        disabled={isCurrentGlyphLocked}
                        onChange={(e) => {
                          if (isCurrentGlyphLocked) {
                            notifyLocked();
                            return;
                          }
                          const nextMerge = e.target.checked;
                          setMergeContours(nextMerge);
                          autoSaveGlyph(
                            currentGridRef.current,
                            currentUnicode,
                            undefined,
                            undefined,
                            undefined,
                            nextMerge
                          );
                        }}
                        className="accent-emerald-600 cursor-pointer disabled:cursor-not-allowed"
                      />
                      <span>輪郭結合</span>
                    </label>
                  </>
                )}
              </div>

              <div className="flex items-center space-x-1.5">
                {currentGlyph.pixelData && currentGlyph.vectorContoursBackup && currentGlyph.vectorContoursBackup.length > 0 && (
                  <button
                    onClick={handleRestoreVectorContours}
                    disabled={isCurrentGlyphLocked}
                    className="px-2.5 py-1 bg-stone-100 dark:bg-[#142018] hover:bg-stone-200 dark:hover:bg-[#1c2e22] text-xs font-bold flex items-center space-x-1 transition-colors border border-stone-300 dark:border-stone-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    title="ピクセル化する前のベクター輪郭に戻します"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>ベクター輪郭に戻す</span>
                  </button>
                )}
                <label className="flex items-center space-x-1 text-xs font-bold">
                  <span>PNG倍率</span>
                  <select
                    value={pngScale}
                    onChange={(e) => setPngScale(parseInt(e.target.value, 10))}
                    className="px-1 py-1 border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#142018] text-xs font-mono cursor-pointer"
                    title="単体PNG出力の拡大倍率"
                  >
                    {[1, 2, 4, 8, 16, 32].map((s) => (
                      <option key={s} value={s}>
                        {s}倍
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  onClick={handleExportSinglePng}
                  className="px-2.5 py-1 bg-stone-100 dark:bg-[#142018] hover:bg-stone-200 dark:hover:bg-[#1c2e22] text-xs font-bold flex items-center space-x-1 transition-colors border border-stone-300 dark:border-stone-700 cursor-pointer"
                  title="ドット絵を単体PNGとして保存"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>単体PNG</span>
                </button>
              </div>
            </div>
          </div>

          {/* DESKTOP TRACE SETTINGS PANEL */}
          {showTracePanel && (
            <div
              className={`hidden md:flex w-64 border-l-2 p-3 flex-col gap-3 shrink-0 overflow-y-auto ${
                isLight ? 'bg-stone-50 border-stone-300 text-stone-900' : 'bg-[#0f1712] border-[#294232] text-emerald-100'
              }`}
            >
              <div className="flex items-center justify-between border-b border-stone-300 dark:border-stone-800 pb-2">
                <span className={`flex items-center gap-1.5 text-xs font-extrabold ${themeClasses.accentText}`}>
                  <ImageIcon className="w-4 h-4" />
                  <span>下絵・トレース設定</span>
                </span>
                <button
                  onClick={() => setShowTracePanel(false)}
                  className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                  title="下絵設定を閉じる"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <label className="flex items-center justify-between p-2 border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#142018] text-xs font-bold cursor-pointer">
                <span>キャンバスに下絵を表示</span>
                <input
                  type="checkbox"
                  checked={showTrace}
                  onChange={(e) => setShowTrace(e.target.checked)}
                  className="accent-emerald-600 cursor-pointer w-4 h-4"
                />
              </label>

              <div className="flex gap-1.5">
                <button
                  onClick={() => setTraceSource('font')}
                  className={`flex-1 py-1.5 px-2 text-xs font-bold border flex items-center justify-center gap-1 cursor-pointer ${
                    traceSource === 'font'
                      ? themeClasses.activeTool
                      : isLight
                      ? 'bg-white border-stone-300 text-stone-700 hover:bg-stone-100'
                      : 'bg-[#142018] border-stone-700 text-stone-300 hover:bg-[#1e2f24]'
                  }`}
                >
                  <Type className="w-3.5 h-3.5" />
                  <span>システム文字</span>
                </button>
                <button
                  onClick={() => {
                    setTraceSource('image');
                    if (!traceImageSrc) {
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`flex-1 py-1.5 px-2 text-xs font-bold border flex items-center justify-center gap-1 cursor-pointer ${
                    traceSource === 'image'
                      ? themeClasses.activeTool
                      : isLight
                      ? 'bg-white border-stone-300 text-stone-700 hover:bg-stone-100'
                      : 'bg-[#142018] border-stone-700 text-stone-300 hover:bg-[#1e2f24]'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>画像読込</span>
                </button>
              </div>

              {traceSource === 'font' ? (
                <div className="space-y-2 p-2 border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#142018]">
                  <div className="text-[11px] font-bold opacity-75">参照文字・書体:</div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={traceChar}
                      onChange={(e) => setTraceChar(e.target.value)}
                      placeholder="文字"
                      className="w-12 text-center font-bold text-sm py-1 border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900"
                    />
                    <select
                      value={traceFontFamily}
                      onChange={(e) => setTraceFontFamily(e.target.value)}
                      className="flex-1 text-xs py-1 px-1.5 border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900"
                    >
                      <option value="sans-serif">ゴシック体</option>
                      <option value="serif">明朝体</option>
                      <option value="monospace">等幅</option>
                      <option value="cursive">手書き風</option>
                    </select>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 p-2 border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#142018]">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold opacity-75">画像ファイル:</span>
                    <span className={`font-bold ${themeClasses.accentText}`}>
                      {traceImageSrc ? '読込済み' : '未選択'}
                    </span>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className={`flex-1 py-1.5 px-2 text-xs font-bold border flex items-center justify-center gap-1 cursor-pointer ${themeClasses.accentBtn} ${themeClasses.accentBorder}`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>画像選択</span>
                    </button>
                    {traceImageSrc && (
                      <button
                        onClick={() => {
                          clearTraceImage();
                          onShowToast('下絵画像をクリアしました', 'info');
                        }}
                        className="px-2 py-1.5 text-xs font-bold border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 cursor-pointer"
                      >
                        クリア
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="font-bold opacity-75">透明度:</span>
                  <span className={`font-mono font-bold ${themeClasses.accentText}`}>{traceOpacity}%</span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="100"
                  value={traceOpacity}
                  onChange={(e) => setTraceOpacity(parseInt(e.target.value, 10))}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
              </div>

              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="font-bold opacity-75">拡大率:</span>
                  <span className={`font-mono font-bold ${themeClasses.accentText}`}>{traceScale}%</span>
                </div>
                <input
                  type="range"
                  min="50"
                  max="150"
                  value={traceScale}
                  onChange={(e) => setTraceScale(parseInt(e.target.value, 10))}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
              </div>

              <div className="space-y-1.5 p-2 border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#142018] text-xs">
                <div className="flex justify-between">
                  <span className="font-bold opacity-75">位置調整 (X/Y):</span>
                  <span className="font-mono text-[11px]">
                    {traceOffsetX}, {traceOffsetY}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setTraceOffsetX((v) => v - 1)}
                      className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                      title="左へ"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setTraceOffsetX((v) => v + 1)}
                      className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                      title="右へ"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setTraceOffsetY((v) => v - 1)}
                      className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                      title="上へ"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setTraceOffsetY((v) => v + 1)}
                      className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                      title="下へ"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {(traceOffsetX !== 0 || traceOffsetY !== 0) && (
                    <button
                      onClick={() => {
                        setTraceOffsetX(0);
                        setTraceOffsetY(0);
                      }}
                      className="px-2 py-1 text-[11px] font-bold border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>戻す</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="font-bold opacity-75">抽出感度 (閾値):</span>
                  <span className={`font-mono font-bold ${themeClasses.accentText}`}>
                    {traceThreshold} / 255
                  </span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="245"
                  value={traceThreshold}
                  onChange={(e) => setTraceThreshold(parseInt(e.target.value, 10))}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
              </div>

              <button
                onClick={handleAutoBinarizeTrace}
                disabled={isCurrentGlyphLocked}
                className={`w-full py-2 px-3 font-black text-xs flex items-center justify-center gap-1.5 border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${themeClasses.accentBtn} ${themeClasses.accentBorder}`}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>下絵から自動ドット化</span>
              </button>
            </div>
          )}

          {/* MOBILE GLYPHS TAB */}
          {mobileTab === 'glyphs' && (
            <PixelGlyphDrawer
              displayedGlyphList={displayedGlyphList}
              currentUnicode={currentUnicode}
              glyphSearchQuery={glyphSearchQuery}
              setGlyphSearchQuery={setGlyphSearchQuery}
              activeCategory={activeCategory}
              setActiveCategory={setActiveCategory}
              onSelectGlyphItem={(u) => {
                handleSelectGlyphItem(u);
                setMobileTab('canvas');
              }}
              isLight={isLight}
              isMobile={true}
            />
          )}

          {/* MOBILE PRESETS TAB */}
          {mobileTab === 'presets' && (
            <PixelPresetsPanel
              preset={preset}
              onPresetSelect={handlePresetSelect}
              gridWidth={gridWidth}
              setGridWidth={setGridWidth}
              gridHeight={gridHeight}
              setGridHeight={setGridHeight}
              onRequestGridSizeChange={requestGridSizeChange}
              sizeResetNonce={sizeResetNonce}
              loadGlyphPixelGrid={loadGlyphPixelGrid}
              currentUnicode={currentUnicode}
              dotShape={dotShape}
              setDotShape={setDotShape}
              autoSaveGlyph={autoSaveGlyph}
              grid={grid}
              isLight={isLight}
              isMobile={true}
              onReturnToCanvas={() => setMobileTab('canvas')}
              showTrace={showTrace}
              setShowTrace={setShowTrace}
              traceSource={traceSource}
              setTraceSource={setTraceSource}
              traceChar={traceChar}
              setTraceChar={setTraceChar}
              traceFontFamily={traceFontFamily}
              setTraceFontFamily={setTraceFontFamily}
              traceImageSrc={traceImageSrc}
              setTraceImageSrc={setTraceImageSrc}
              onClearTraceImage={clearTraceImage}
              traceOpacity={traceOpacity}
              setTraceOpacity={setTraceOpacity}
              traceScale={traceScale}
              setTraceScale={setTraceScale}
              traceOffsetX={traceOffsetX}
              setTraceOffsetX={setTraceOffsetX}
              traceOffsetY={traceOffsetY}
              setTraceOffsetY={setTraceOffsetY}
              traceThreshold={traceThreshold}
              setTraceThreshold={setTraceThreshold}
              handleAutoBinarizeTrace={handleAutoBinarizeTrace}
              fileInputRef={fileInputRef}
              traceImageRef={traceImageRef}
              showGridLines={showGridLines}
              setShowGridLines={setShowGridLines}
              showSubdivisions={showSubdivisions}
              setShowSubdivisions={setShowSubdivisions}
              symmetryH={symmetryH}
              setSymmetryH={setSymmetryH}
              symmetryV={symmetryV}
              setSymmetryV={setSymmetryV}
              onShowToast={onShowToast}
            />
          )}

          {/* MOBILE EXPORT TAB */}
          {mobileTab === 'export' && (
            <PixelExportPanel
              previewText={previewText}
              setPreviewText={setPreviewText}
              handleExportFontFile={handleExportFontFile}
              exportFormat={exportFormat}
              setExportFormat={setExportFormat}
              isExporting={isExportingFont}
              exportProgress={exportProgress}
              onCancelExport={handleCancelExport}
              onOpenFullExportModal={onOpenExportModal ? handleOpenFullExportModal : undefined}
              handleExportSpritesheet={handleExportSpritesheet}
              handleExportCHeader={handleExportCHeader}
              handleExportSinglePng={handleExportSinglePng}
              currentGlyph={currentGlyph}
              project={project}
              grid={grid}
              currentUnicode={currentUnicode}
              dotShape={dotShape}
              gridWidth={gridWidth}
              gridHeight={gridHeight}
              totalDrawnPixelGlyphs={totalDrawnPixelGlyphs}
              activePixelCount={activePixelCount}
              isLight={isLight}
              isMobile={true}
              pngScale={pngScale}
              onPngScaleChange={setPngScale}
            />
          )}

          {/* DESKTOP RIGHT PANEL */}
          <PixelExportPanel
            previewText={previewText}
            setPreviewText={setPreviewText}
            handleExportFontFile={handleExportFontFile}
            exportFormat={exportFormat}
            setExportFormat={setExportFormat}
            isExporting={isExportingFont}
            exportProgress={exportProgress}
            onCancelExport={handleCancelExport}
            onOpenFullExportModal={onOpenExportModal ? handleOpenFullExportModal : undefined}
            handleExportSpritesheet={handleExportSpritesheet}
            handleExportCHeader={handleExportCHeader}
            handleExportSinglePng={handleExportSinglePng}
            currentGlyph={currentGlyph}
            project={project}
            grid={grid}
            currentUnicode={currentUnicode}
            dotShape={dotShape}
            gridWidth={gridWidth}
            gridHeight={gridHeight}
            totalDrawnPixelGlyphs={totalDrawnPixelGlyphs}
            activePixelCount={activePixelCount}
            isLight={isLight}
            isMobile={false}
          />
        </div>

        {/* MOBILE BOTTOM NAVIGATION BAR */}
        <div
          className={`flex md:hidden items-center justify-around h-14 shrink-0 border-t z-30 ${themeClasses.headerBg} ${themeClasses.border}`}
          style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 2px)' }}
        >
          {[
            { id: 'canvas' as const, label: '描画', icon: Pencil },
            { id: 'glyphs' as const, label: '文字一覧', icon: BookOpen, badge: `${totalDrawnPixelGlyphs}` },
            { id: 'presets' as const, label: '規格・下絵', icon: Grid },
            { id: 'export' as const, label: '出力・テスト', icon: Gamepad2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = mobileTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMobileTab(tab.id)}
                className={`flex-1 min-h-[44px] flex flex-col items-center justify-center py-1 transition-colors relative cursor-pointer ${
                  isActive
                    ? `${themeClasses.accentText} font-extrabold`
                    : `${themeClasses.textMuted} hover:opacity-90`
                }`}
              >
                <div className="relative">
                  <Icon className="w-4 h-4" />
                  {tab.badge && parseInt(tab.badge, 10) > 0 && (
                    <span className={`absolute -top-1.5 -right-3 text-[8.5px] font-mono px-1 rounded-full font-bold leading-tight ${themeClasses.accentBtn}`}>
                      {tab.badge}
                    </span>
                  )}
                </div>
                <span className="text-[10px] mt-0.5 tracking-tight">{tab.label}</span>
                {isActive && <div className="w-6 h-0.5 bg-emerald-600 dark:bg-emerald-400 rounded-full mt-0.5" />}
              </button>
            );
          })}
        </div>
      </div>
      {pendingGridSizeChange && (
        <ConfirmDialog
          title="グリッドサイズの変更"
          message={`グリッドサイズを ${pendingGridSizeChange.width}×${pendingGridSizeChange.height} に変更しますか？変更前の内容は Undo 履歴に残ります。`}
          confirmLabel="変更する"
          theme={theme}
          onConfirm={confirmGridSizeChange}
          onCancel={cancelGridSizeChange}
        />
      )}
    </div>
  );
};

export default PixelFontStudioModal;
