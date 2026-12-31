import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GlyphData } from '../../types';
import {
  DEFAULT_SHEET_COLS,
  DEFAULT_SHEET_ROWS,
  HANDWRITING_SHEET_PRESETS,
  HandwritingGuidePattern,
  SheetQuad,
  SlicedHandwritingCell,
  buildPrintableSheetHtml,
  computeHandwritingSheetLayout,
  detectCornerMarkers,
  normalizeSheetChars,
  renderHandwritingSheetCanvas,
  rotateCanvas90Clockwise,
  sliceAndVectorizeSheet,
  splitCharsIntoPages,
} from '../../utils/handwritingSheet';
import { resolveBaselineY } from '../../utils/font/constants';
import { downloadBlob } from '../../utils/download';
import { useIsTopModal } from '../modals/ModalStackFrame';
import {
  GridPresetId,
  HandwritingSheetModalProps,
  ImportMode,
  QuadCornerKey,
  WizardStep,
} from './types';

const MAX_SCAN_FILE_BYTES = 20 * 1024 * 1024;

function sanitizeSheetFilename(raw: string): string {
  const cleaned = raw.trim().replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || '手書きフォント_原稿シート';
}

function downloadDataUrl(dataUrl: string, filename: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function useHandwritingSheetState({
  isOpen,
  onClose,
  project,
  setProject,
  commitAtomicBatch,
  onShowToast,
}: Omit<HandwritingSheetModalProps, 'theme'>) {
  const isTopModal = useIsTopModal();
  const upm = project.metadata?.unitsPerEm || 1000;
  const baselineY = resolveBaselineY(project.metadata?.ascender, upm);

  const [step, setStep] = useState<WizardStep>('export');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('hiragana_basic');
  const [customChars, setCustomChars] = useState<string>(HANDWRITING_SHEET_PRESETS[0].chars);
  const [sheetTitle, setSheetTitle] = useState<string>(
    `${project.metadata?.familyName || '手書きフォント'} 原稿シート`
  );
  const [selectedPageIdx, setSelectedPageIdx] = useState<number>(0);
  const [gridPreset, setGridPreset] = useState<GridPresetId>('5x6');
  const [guidePattern, setGuidePattern] = useState<HandwritingGuidePattern>('cross');
  const [showTraceChar, setShowTraceChar] = useState<boolean>(false);

  // Scan step state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scanSvgRef = useRef<SVGSVGElement>(null);
  const dragCornerRef = useRef<QuadCornerKey | null>(null);
  const [scanCanvas, setScanCanvas] = useState<HTMLCanvasElement | null>(null);
  const [scanPreviewUrl, setScanPreviewUrl] = useState<string | null>(null);
  const [markerQuad, setMarkerQuad] = useState<SheetQuad | null>(null);
  const [markerDetected, setMarkerDetected] = useState<boolean>(false);
  const [markerManuallyAdjusted, setMarkerManuallyAdjusted] = useState<boolean>(false);
  const [threshold, setThreshold] = useState<number>(160);
  const [contrast, setContrast] = useState<number>(1.0);
  const [minArea, setMinArea] = useState<number>(10);
  const [smoothing, setSmoothing] = useState<number>(1.8);
  const [cropInsetPct, setCropInsetPct] = useState<number>(4);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [sliceProgress, setSliceProgress] = useState<{ done: number; total: number } | null>(null);
  const [isExportingHtml, setIsExportingHtml] = useState<boolean>(false);

  // Review step state
  const [slicedCells, setSlicedCells] = useState<SlicedHandwritingCell[]>([]);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [importMode, setImportMode] = useState<ImportMode>('addOnly');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isMobileScanControlsOpen, setIsMobileScanControlsOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) setIsFullscreen(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const target = document.activeElement as HTMLElement | null;
      const tag = target?.tagName.toLowerCase();
      const isInput =
        tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target?.isContentEditable);
      if (e.key === 'Escape') {
        if (e.repeat) return;
        e.preventDefault();
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      } else if (
        (e.key === 'f' || e.key === 'F') &&
        !isInput &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isTopModal, isFullscreen, onClose]);

  const { cols: sheetCols, rows: sheetRows } = useMemo(() => {
    if (gridPreset === '4x5') return { cols: 4, rows: 5 };
    if (gridPreset === '6x7') return { cols: 6, rows: 7 };
    return { cols: DEFAULT_SHEET_COLS, rows: DEFAULT_SHEET_ROWS };
  }, [gridPreset]);
  const cellsPerSheet = sheetCols * sheetRows;

  const chars = useMemo(() => normalizeSheetChars(customChars), [customChars]);
  const pages = useMemo(() => splitCharsIntoPages(chars, cellsPerSheet), [chars, cellsPerSheet]);
  const safePageIdx = Math.min(selectedPageIdx, Math.max(0, pages.length - 1));
  const activePageChars = useMemo(() => pages[safePageIdx] ?? [], [pages, safePageIdx]);
  const activePageCharsKey = activePageChars.join('');
  const sheetLayout = useMemo(
    () => computeHandwritingSheetLayout(sheetCols, sheetRows),
    [sheetCols, sheetRows]
  );

  // Clear stale sliced cells when active page or target character list changes
  useEffect(() => {
    setSlicedCells([]);
    setSelectedIndices(new Set());
  }, [activePageCharsKey]);

  const previewSheetUrl = useMemo(() => {
    if (!isOpen || step !== 'export' || activePageChars.length === 0) return null;
    if (typeof document === 'undefined') return null;
    const canvas = renderHandwritingSheetCanvas(activePageChars, {
      title: sheetTitle,
      pageIndex: safePageIdx,
      totalPages: pages.length,
      cols: sheetCols,
      rows: sheetRows,
      guidePattern,
      showTraceChar,
    });
    return canvas.toDataURL('image/png');
  }, [isOpen, step, activePageChars, sheetTitle, safePageIdx, pages.length, sheetCols, sheetRows, guidePattern, showTraceChar]);

  const handleSelectPreset = (id: string) => {
    setSelectedPresetId(id);
    const preset = HANDWRITING_SHEET_PRESETS.find((p) => p.id === id);
    if (preset) {
      setCustomChars(preset.chars);
      setSelectedPageIdx(0);
    }
  };

  const handleDownloadCurrentPng = () => {
    if (!previewSheetUrl) return;
    downloadDataUrl(previewSheetUrl, `${sanitizeSheetFilename(sheetTitle)}_p${safePageIdx + 1}.png`);
    onShowToast(`シート (${safePageIdx + 1}/${pages.length}) のPNGを保存しました`, 'success');
  };

  const handleDownloadPrintableHtml = async () => {
    if (pages.length === 0 || isExportingHtml) return;
    setIsExportingHtml(true);
    try {
      const dataUrls: string[] = [];
      for (let idx = 0; idx < pages.length; idx++) {
        // Yield between pages so multi-page canvas rendering keeps the UI responsive.
        if (idx > 0) {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
        dataUrls.push(
          renderHandwritingSheetCanvas(pages[idx], {
            title: sheetTitle,
            pageIndex: idx,
            totalPages: pages.length,
            cols: sheetCols,
            rows: sheetRows,
            guidePattern,
            showTraceChar,
          }).toDataURL('image/png')
        );
      }
      const html = buildPrintableSheetHtml(dataUrls, sheetTitle);
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      downloadBlob(blob, `${sanitizeSheetFilename(sheetTitle)}_print.html`);
      onShowToast(`印刷用HTML（全${pages.length}ページ）を保存しました。ブラウザで開いて印刷できます`, 'success');
    } catch {
      onShowToast('印刷用HTMLの生成に失敗しました。ページ数を減らして再度お試しください', 'error');
    } finally {
      setIsExportingHtml(false);
    }
  };

  const handleLoadScanFile = (file: File) => {
    if (file.size > MAX_SCAN_FILE_BYTES) {
      onShowToast('画像ファイルが大きすぎます（最大 20MB まで）', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      onShowToast('画像ファイルの読み込みに失敗しました', 'error');
    };
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // Limit max edge to 2000px for smooth browser processing
        const maxEdge = 2000;
        const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
        const cw = Math.max(100, Math.round(img.width * scale));
        const ch = Math.max(100, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          onShowToast('画像の解析コンテキストを作成できませんでした', 'error');
          return;
        }
        ctx.drawImage(img, 0, 0, cw, ch);
        const imgData = ctx.getImageData(0, 0, cw, ch);
        const detected = detectCornerMarkers(imgData);
        setScanCanvas(canvas);
        setScanPreviewUrl(canvas.toDataURL('image/jpeg', 0.86));
        setMarkerQuad(detected.quad);
        setMarkerDetected(detected.detected);
        setMarkerManuallyAdjusted(false);
        setSlicedCells([]);
        setSelectedIndices(new Set());
        onShowToast(
          detected.detected
            ? '四隅の黒マーカーを自動検出しました'
            : '四隅のマーカーが見つからなかったため既定枠を使用します（四隅をドラッグして調整できます）',
          detected.detected ? 'success' : 'warning'
        );
      };
      img.onerror = () => {
        onShowToast('画像の読み込みに失敗しました', 'error');
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      } else {
        onShowToast('画像データを読み取れませんでした', 'error');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRotateScan = () => {
    if (!scanCanvas) return;
    const rotated = rotateCanvas90Clockwise(scanCanvas);
    const ctx = rotated.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const imgData = ctx.getImageData(0, 0, rotated.width, rotated.height);
    const detected = detectCornerMarkers(imgData);
    setScanCanvas(rotated);
    setScanPreviewUrl(rotated.toDataURL('image/jpeg', 0.86));
    setMarkerQuad(detected.quad);
    setMarkerDetected(detected.detected);
    setMarkerManuallyAdjusted(false);
    setSlicedCells([]);
    setSelectedIndices(new Set());
  };

  const handleRedetectMarkers = () => {
    if (!scanCanvas) return;
    const ctx = scanCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const imgData = ctx.getImageData(0, 0, scanCanvas.width, scanCanvas.height);
    const detected = detectCornerMarkers(imgData);
    setMarkerQuad(detected.quad);
    setMarkerDetected(detected.detected);
    setMarkerManuallyAdjusted(false);
    setSlicedCells([]);
    setSelectedIndices(new Set());
    onShowToast(
      detected.detected
        ? '四隅のマーカーを再検出しました'
        : 'マーカーが見つかりませんでした。四隅ハンドルをドラッグして調整してください',
      detected.detected ? 'success' : 'warning'
    );
  };

  const updateQuadCornerFromClientPos = (corner: QuadCornerKey, clientX: number, clientY: number) => {
    if (!scanSvgRef.current || !scanCanvas) return;
    const rect = scanSvgRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(0, Math.min(scanCanvas.width, ((clientX - rect.left) / rect.width) * scanCanvas.width));
    const y = Math.max(0, Math.min(scanCanvas.height, ((clientY - rect.top) / rect.height) * scanCanvas.height));
    setMarkerQuad((prev) => (prev ? { ...prev, [corner]: { x, y } } : prev));
    setMarkerManuallyAdjusted(true);
  };

  const handleCornerPointerDown = (corner: QuadCornerKey, e: React.PointerEvent<SVGGElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragCornerRef.current = corner;
    setSlicedCells((prev) => (prev.length > 0 ? [] : prev));
    setSelectedIndices((prev) => (prev.size > 0 ? new Set() : prev));
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported in environment
    }
    updateQuadCornerFromClientPos(corner, e.clientX, e.clientY);
  };

  const handleCornerPointerMove = (e: React.PointerEvent<SVGGElement>) => {
    if (!dragCornerRef.current) return;
    e.preventDefault();
    updateQuadCornerFromClientPos(dragCornerRef.current, e.clientX, e.clientY);
  };

  const handleCornerPointerUp = (e: React.PointerEvent<SVGGElement>) => {
    if (!dragCornerRef.current) return;
    dragCornerRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  const handleRunSlice = async () => {
    if (!scanCanvas || !markerQuad || activePageChars.length === 0) return;
    setIsProcessing(true);
    setSliceProgress({ done: 0, total: activePageChars.length });
    try {
      const cells = await sliceAndVectorizeSheet(scanCanvas, markerQuad, activePageChars, {
        cols: sheetCols,
        rows: sheetRows,
        threshold,
        contrast,
        minArea,
        smoothness: smoothing,
        unitsPerEm: upm,
        ascender: project.metadata?.ascender,
        cropInsetPct: cropInsetPct / 100,
        onProgress: (done, total) => setSliceProgress({ done, total }),
      });
      setSlicedCells(cells);
      const nonEmpty = new Set<number>();
      for (const c of cells) {
        if (!c.isEmpty && !project.glyphs?.[c.unicode]?.locked) {
          nonEmpty.add(c.index);
        }
      }
      setSelectedIndices(nonEmpty);
      setStep('review');
      onShowToast(`${cells.filter((c) => !c.isEmpty).length}文字のインクを切り出してベクター化しました`, 'success');
    } catch {
      onShowToast('シートの切り出し処理に失敗しました', 'error');
    } finally {
      setIsProcessing(false);
      setSliceProgress(null);
    }
  };

  const handleToggleCell = (index: number) => {
    setSelectedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const handleApplyImport = () => {
    const candidates = slicedCells.filter(
      (c) => selectedIndices.has(c.index) && !c.isEmpty && c.contours.length > 0
    );
    if (candidates.length === 0) {
      onShowToast('取り込む文字が選択されていません', 'warning');
      return;
    }

    const targetsToModify: SlicedHandwritingCell[] = [];
    let skippedLocked = 0;
    let skippedExisting = 0;

    for (const cell of candidates) {
      const existing = project.glyphs?.[cell.unicode];
      if (existing?.locked) {
        skippedLocked++;
        continue;
      }
      if (importMode === 'addOnly' && (existing?.contours?.length ?? 0) > 0) {
        skippedExisting++;
        continue;
      }
      targetsToModify.push(cell);
    }

    if (targetsToModify.length === 0) {
      onShowToast('登録対象がありません（ロック中または既存文字をスキップ）', 'warning');
      return;
    }

    commitAtomicBatch?.(
      targetsToModify.map((c) => c.unicode),
      [],
      { label: '手書きシート一括取込' }
    );

    const now = Date.now();
    setProject((prev) => {
      const nextGlyphs = { ...(prev.glyphs || {}) };
      for (const cell of targetsToModify) {
        const existing = nextGlyphs[cell.unicode];
        const nextGlyph: GlyphData = {
          ...(existing ?? {
            unicode: cell.unicode,
            char: cell.char,
            name: `uni${cell.unicode.toString(16).toUpperCase().padStart(4, '0')}`,
            contours: [],
            advanceWidth: upm,
            lsb: 50,
            modified: true,
          }),
          unicode: cell.unicode,
          char: cell.char,
          contours: cell.contours,
          modified: true,
          status: existing?.status === 'done' ? 'done' : 'draft',
          updatedAt: now,
        };
        nextGlyphs[cell.unicode] = nextGlyph;
      }
      return {
        ...prev,
        glyphs: nextGlyphs,
        updatedAt: now,
      };
    });

    const notes: string[] = [`${targetsToModify.length}字を登録しました`];
    if (skippedLocked > 0) notes.push(`ロック${skippedLocked}字スキップ`);
    if (skippedExisting > 0) notes.push(`既存${skippedExisting}字スキップ`);
    onShowToast(notes.join('（') + (notes.length > 1 ? '）' : ''), 'success');
    onClose();
  };

  return {
    upm,
    baselineY,
    step,
    setStep,
    selectedPresetId,
    setSelectedPresetId,
    customChars,
    setCustomChars,
    sheetTitle,
    setSheetTitle,
    setSelectedPageIdx,
    gridPreset,
    setGridPreset,
    guidePattern,
    setGuidePattern,
    showTraceChar,
    setShowTraceChar,
    fileInputRef,
    scanSvgRef,
    scanCanvas,
    scanPreviewUrl,
    markerQuad,
    markerDetected,
    markerManuallyAdjusted,
    threshold,
    setThreshold,
    contrast,
    setContrast,
    minArea,
    setMinArea,
    smoothing,
    setSmoothing,
    cropInsetPct,
    setCropInsetPct,
    isProcessing,
    sliceProgress,
    isExportingHtml,
    slicedCells,
    selectedIndices,
    importMode,
    setImportMode,
    isFullscreen,
    setIsFullscreen,
    isMobileScanControlsOpen,
    setIsMobileScanControlsOpen,
    chars,
    pages,
    safePageIdx,
    activePageChars,
    sheetLayout,
    previewSheetUrl,
    handleSelectPreset,
    handleDownloadCurrentPng,
    handleDownloadPrintableHtml,
    handleLoadScanFile,
    handleRotateScan,
    handleRedetectMarkers,
    handleCornerPointerDown,
    handleCornerPointerMove,
    handleCornerPointerUp,
    handleRunSlice,
    handleToggleCell,
    handleApplyImport,
  };
}
