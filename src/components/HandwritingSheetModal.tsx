import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  X,
  Printer,
  Download,
  Upload,
  Check,
  ScanLine,
  Lock,
  Sparkles,
  FileImage,
  AlertCircle,
  RotateCw,
  Crosshair,
  Maximize2,
  Minimize2,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
} from 'lucide-react';
import { FontProject, GlyphData } from '../types';
import { ThemeMode, getThemeClasses } from '../utils/theme';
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
  mapQuadPoint,
  normalizeSheetChars,
  renderHandwritingSheetCanvas,
  rotateCanvas90Clockwise,
  sliceAndVectorizeSheet,
  splitCharsIntoPages,
} from '../utils/handwritingSheet';
import { contoursToSvgPath } from '../utils/path';
import { resolveBaselineY } from '../utils/font/constants';
import { useIsTopModal } from './modals/ModalStackFrame';

interface HandwritingSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  theme: ThemeMode;
  onShowToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

type WizardStep = 'export' | 'scan' | 'review';
type QuadCornerKey = keyof SheetQuad;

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

export const HandwritingSheetModal: React.FC<HandwritingSheetModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  commitAtomicBatch,
  theme,
  onShowToast,
}) => {
  const themeClasses = getThemeClasses(theme);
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
  const [gridPreset, setGridPreset] = useState<'4x5' | '5x6' | '6x7'>('5x6');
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
  const [importMode, setImportMode] = useState<'addOnly' | 'overwrite'>('addOnly');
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
  const activePageChars = pages[safePageIdx] ?? [];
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
      const html = buildPrintableHandwritingHtmlSafe(dataUrls, sheetTitle);
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeSheetFilename(sheetTitle)}_print.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onShowToast(`印刷用HTML（全${pages.length}ページ）を保存しました。ブラウザで開いて印刷できます`, 'success');
    } catch {
      onShowToast('印刷用HTMLの生成に失敗しました。ページ数を減らして再度お試しください', 'error');
    } finally {
      setIsExportingHtml(false);
    }
  };

  const MAX_SCAN_FILE_BYTES = 20 * 1024 * 1024;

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

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="手書き原稿シート出力・一括取込"
      className={`fixed inset-0 z-[60] flex items-center justify-center ${
        isFullscreen ? 'p-0 bg-black/85' : 'p-0 sm:p-4 bg-black/75'
      } anim-fade`}
    >
      <div
        className={`flex flex-col overflow-hidden ${
          isFullscreen
            ? 'w-screen h-[100dvh] rounded-none border-0 shadow-none'
            : 'w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] sm:max-w-5xl rounded-none sm:rounded-2xl border-0 sm:border shadow-2xl'
        } ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
      >
        {/* Header */}
        <div className={`px-4 sm:px-5 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold flex items-center gap-2">
              <ScanLine className={`w-4 h-4 shrink-0 ${themeClasses.accentText}`} />
              <span className="truncate">手書き原稿シート出力・スキャン一括取込</span>
            </h2>
            <p className={`text-[11px] mt-0.5 truncate ${themeClasses.textMuted}`}>
              A4原稿を印刷してペンで記入し、スキャン・撮影画像から自動で一括切り出し＆ベクター化
            </p>
          </div>
          <div className="flex items-center space-x-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              className={`hidden sm:flex p-1.5 px-2.5 rounded-lg border text-xs font-semibold items-center space-x-1.5 cursor-pointer whitespace-nowrap ${
                isFullscreen
                  ? themeClasses.activeTool
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
              }`}
              title={isFullscreen ? '通常表示に戻す (F または Esc)' : '全画面表示に拡大 (F)'}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>通常</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>全画面</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`p-1.5 rounded-lg cursor-pointer ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              aria-label="閉じる"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Stepper */}
        <div className={`px-4 sm:px-5 py-2 border-b flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0 ${themeClasses.cardBg} ${themeClasses.border}`}>
          {(
            [
              ['export', '1. 原稿シート出力'],
              ['scan', '2. スキャン読込・枠調整'],
              ['review', '3. 確認・一括登録'],
            ] as const
          ).map(([id, label]) => {
            const disabled = id === 'review' && slicedCells.length === 0;
            return (
              <button
                key={id}
                type="button"
                disabled={disabled}
                onClick={() => setStep(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  step === id
                    ? themeClasses.accentBtn
                    : `${themeClasses.subtoolbarBg} ${themeClasses.textMuted}`
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
          {step === 'export' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 space-y-3">
                <label className="block space-y-1">
                  <span className={`text-xs font-bold ${themeClasses.textMuted}`}>シートタイトル</span>
                  <input
                    type="text"
                    value={sheetTitle}
                    onChange={(e) => setSheetTitle(e.target.value)}
                    className={`w-full px-3 py-1.5 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                  />
                </label>

                <div className="space-y-1">
                  <span className={`text-xs font-bold ${themeClasses.textMuted}`}>文字セットプリセット</span>
                  <div className="flex flex-wrap gap-1">
                    {HANDWRITING_SHEET_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectPreset(p.id)}
                        className={`px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer ${
                          selectedPresetId === p.id
                            ? themeClasses.accentBtn
                            : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block space-y-1">
                  <span className={`text-xs font-bold flex items-center justify-between ${themeClasses.textMuted}`}>
                    <span>対象文字（編集可・重複自動除外）</span>
                    <span className="font-mono tabular-nums">{chars.length}字 / 全{Math.max(1, pages.length)}枚</span>
                  </span>
                  <textarea
                    rows={4}
                    value={customChars}
                    onChange={(e) => {
                      setSelectedPresetId('custom');
                      setCustomChars(e.target.value);
                      setSelectedPageIdx(0);
                    }}
                    className={`w-full px-3 py-2 rounded-lg border text-xs leading-relaxed ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                  />
                </label>

                <div className={`p-2.5 rounded-xl border space-y-2 ${themeClasses.cardBg} ${themeClasses.border}`}>
                  <div className="space-y-1">
                    <span className={`text-[11px] font-bold block ${themeClasses.textMuted}`}>シート密度（1枚の文字数）</span>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: '4x5', label: '4×5 (20字・大)' },
                          { id: '5x6', label: '5×6 (30字・標準)' },
                          { id: '6x7', label: '6×7 (42字・省紙)' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setGridPreset(opt.id);
                            setSelectedPageIdx(0);
                          }}
                          className={`py-1 px-1.5 rounded-md border text-[10.5px] font-bold cursor-pointer ${
                            gridPreset === opt.id
                              ? themeClasses.accentBtn
                              : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                    <div className="space-y-1">
                      <span className={`text-[11px] font-bold block ${themeClasses.textMuted}`}>マス補助線</span>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'cross', label: '十字' },
                            { id: 'jiugong', label: '九宮格' },
                            { id: 'none', label: '外枠のみ' },
                          ] as const
                        ).map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => setGuidePattern(g.id)}
                            className={`py-1 px-1.5 rounded-md border text-[10.5px] font-bold cursor-pointer ${
                              guidePattern === g.id
                                ? themeClasses.accentBtn
                                : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`
                            }`}
                          >
                            {g.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="flex items-center gap-2 pt-3 sm:pt-4 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={showTraceChar}
                        onChange={(e) => setShowTraceChar(e.target.checked)}
                        className="w-4 h-4 accent-emerald-600 rounded shrink-0"
                      />
                      <span className="text-[11px] font-semibold">薄い水色のなぞり下絵を印刷</span>
                    </label>
                  </div>
                </div>

                {pages.length > 1 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={`text-[11px] font-semibold ${themeClasses.textMuted}`}>ページ:</span>
                    {pages.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setSelectedPageIdx(idx)}
                        className={`px-2.5 py-1 rounded-md border text-xs font-bold tabular-nums cursor-pointer ${
                          safePageIdx === idx
                            ? themeClasses.accentBtn
                            : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                        }`}
                      >
                        {idx + 1}枚目
                      </button>
                    ))}
                  </div>
                )}

                <div className="pt-1 space-y-2">
                  <button
                    type="button"
                    disabled={pages.length === 0 || isExportingHtml}
                    onClick={() => {
                      void handleDownloadPrintableHtml();
                    }}
                    className={`w-full py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${themeClasses.accentBtn}`}
                  >
                    <Printer className="w-4 h-4 shrink-0" />
                    <span>
                      {isExportingHtml
                        ? '印刷用HTMLを生成中...'
                        : `印刷用A4 HTMLを保存（全${Math.max(1, pages.length)}枚）`}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!previewSheetUrl}
                    onClick={handleDownloadCurrentPng}
                    className={`w-full py-2 px-3 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>現在のページをPNGで保存</span>
                  </button>
                  <button
                    type="button"
                    disabled={activePageChars.length === 0}
                    onClick={() => setStep('scan')}
                    className={`w-full py-2 px-3 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.accentText}`}
                  >
                    <Upload className="w-4 h-4 shrink-0" />
                    <span>記入済み画像を取り込む →</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7 flex flex-col items-center">
                {previewSheetUrl ? (
                  <div className={`w-full ${isFullscreen ? 'max-w-2xl' : 'max-w-md'} rounded-xl border border-stone-300 dark:border-stone-700 overflow-hidden bg-white shadow-sm`}>
                    <img
                      src={previewSheetUrl}
                      alt={`手書き原稿シート プレビュー ${safePageIdx + 1}枚目`}
                      className="w-full h-auto block"
                    />
                  </div>
                ) : (
                  <div className={`p-10 text-center text-xs ${themeClasses.textMuted}`}>
                    対象文字を入力してください。
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 'scan' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 space-y-3">
                <div className={`rounded-xl border p-3 space-y-2 text-xs ${themeClasses.cardBg} ${themeClasses.border}`}>
                  <div className="font-bold">対象ページ（割り当て文字）</div>
                  {pages.length > 1 && (
                    <div className="flex items-center gap-1 flex-wrap">
                      {pages.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setSelectedPageIdx(idx)}
                          className={`px-2 py-0.5 rounded border text-[11px] font-bold tabular-nums cursor-pointer ${
                            safePageIdx === idx
                              ? themeClasses.accentBtn
                              : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                          }`}
                        >
                          {idx + 1}枚目
                        </button>
                      ))}
                    </div>
                  )}
                  <div className={`text-[11px] leading-relaxed break-all ${themeClasses.textMuted}`}>
                    {activePageChars.join(' ')}
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleLoadScanFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`w-full py-2.5 px-3 rounded-xl border-2 border-dashed text-xs font-bold flex items-center justify-center gap-2 cursor-pointer ${themeClasses.border} ${themeClasses.subtoolbarBg} ${themeClasses.activeToolHover}`}
                >
                  <FileImage className="w-4 h-4 shrink-0" />
                  <span>{scanCanvas ? '別のスキャン・写真を選択' : 'スキャン・写真画像を選択 (PNG/JPG)'}</span>
                </button>

                {scanCanvas && (
                  <div className="space-y-3 pt-1">
                    <div className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                      markerManuallyAdjusted
                        ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                        : markerDetected
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                    }`}>
                      <span className="flex items-center gap-1.5 min-w-0">
                        {markerDetected || markerManuallyAdjusted ? (
                          <Check className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="truncate">
                          {markerManuallyAdjusted
                            ? '四隅の枠を手動調整済み'
                            : markerDetected
                            ? '四隅の基準マーカーを検出済み'
                            : 'マーカー未検出（右図の四隅ハンドルで調整可）'}
                        </span>
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsMobileScanControlsOpen((v) => !v)}
                      aria-expanded={isMobileScanControlsOpen}
                      className={`lg:hidden w-full py-2 px-3 rounded-lg border text-xs font-bold flex items-center justify-between cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
                    >
                      <span className="flex items-center gap-1.5">
                        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                        <span>調整メニュー（回転・しきい値 {threshold}・余白 {cropInsetPct}%）</span>
                      </span>
                      {isMobileScanControlsOpen ? (
                        <ChevronUp className="w-4 h-4 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 shrink-0" />
                      )}
                    </button>

                    <div className={`${isMobileScanControlsOpen ? 'space-y-3' : 'hidden lg:block lg:space-y-3'}`}>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={handleRedetectMarkers}
                          className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                        >
                          <Crosshair className="w-3.5 h-3.5 shrink-0" />
                          <span>マーカー再検出</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleRotateScan}
                          className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                        >
                          <RotateCw className="w-3.5 h-3.5 shrink-0" />
                          <span>90°回転</span>
                        </button>
                      </div>

                      <label className="block space-y-1 text-xs">
                        <span className="flex justify-between font-semibold">
                          <span>二値化しきい値（線の濃さ）</span>
                          <span className="font-mono tabular-nums">{threshold}</span>
                        </span>
                        <input
                          type="range"
                          min={60}
                          max={220}
                          value={threshold}
                          onChange={(e) => setThreshold(Number(e.target.value))}
                          className="w-full accent-emerald-600"
                        />
                      </label>

                      <label className="block space-y-1 text-xs">
                        <span className="flex justify-between font-semibold">
                          <span>輪郭なめらかさ</span>
                          <span className="font-mono tabular-nums">{smoothing.toFixed(1)}</span>
                        </span>
                        <input
                          type="range"
                          min={0.5}
                          max={4.5}
                          step={0.1}
                          value={smoothing}
                          onChange={(e) => setSmoothing(Number(e.target.value))}
                          className="w-full accent-emerald-600"
                        />
                      </label>

                      <label className="block space-y-1 text-xs">
                        <span className="flex justify-between font-semibold">
                          <span>枠線内側トリミング余白</span>
                          <span className="font-mono tabular-nums">{cropInsetPct}%</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={12}
                          value={cropInsetPct}
                          onChange={(e) => setCropInsetPct(Number(e.target.value))}
                          className="w-full accent-emerald-600"
                        />
                      </label>

                      <label className="block space-y-1 text-xs">
                        <span className="flex justify-between font-semibold">
                          <span>コントラスト補正</span>
                          <span className="font-mono tabular-nums">{contrast.toFixed(1)}x</span>
                        </span>
                        <input
                          type="range"
                          min={0.5}
                          max={2.5}
                          step={0.1}
                          value={contrast}
                          onChange={(e) => setContrast(Number(e.target.value))}
                          className="w-full accent-emerald-600"
                        />
                      </label>

                      <label className="block space-y-1 text-xs">
                        <span className="flex justify-between font-semibold">
                          <span>微小ノイズ除去 (最小点数)</span>
                          <span className="font-mono tabular-nums">{minArea}点</span>
                        </span>
                        <input
                          type="range"
                          min={2}
                          max={40}
                          step={2}
                          value={minArea}
                          onChange={(e) => setMinArea(Number(e.target.value))}
                          className="w-full accent-emerald-600"
                        />
                      </label>
                    </div>

                    <button
                      type="button"
                      disabled={isProcessing || activePageChars.length === 0}
                      onClick={handleRunSlice}
                      className={`w-full py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${themeClasses.accentBtn}`}
                    >
                      <Sparkles className="w-4 h-4 shrink-0" />
                      <span>
                        {isProcessing
                          ? sliceProgress
                            ? `切り出し中... (${sliceProgress.done}/${sliceProgress.total})`
                            : '切り出し・ベクター化中...'
                          : '全マスを切り出してベクター化'}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <div className="lg:col-span-7 flex flex-col items-center justify-center gap-2">
                {scanPreviewUrl && markerQuad && scanCanvas ? (
                  <>
                    <div className={`relative w-full ${isFullscreen ? 'max-w-3xl' : 'max-w-md'} rounded-xl border border-stone-300 dark:border-stone-700 overflow-hidden bg-stone-100 dark:bg-stone-900 select-none`}>
                      <img src={scanPreviewUrl} alt="スキャン画像プレビュー" className="w-full h-auto block pointer-events-none" />
                      <svg
                        ref={scanSvgRef}
                        viewBox={`0 0 ${scanCanvas.width} ${scanCanvas.height}`}
                        className="absolute inset-0 w-full h-full touch-none"
                      >
                        {/* Active cell overlay boxes so alignment is visibly verifiable */}
                        {sheetLayout.cells.map((cell) => {
                          if (!activePageChars[cell.index]) return null;
                          const c1 = mapQuadPoint(markerQuad, cell.nx, cell.ny);
                          const c2 = mapQuadPoint(markerQuad, cell.nx + cell.nw, cell.ny);
                          const c3 = mapQuadPoint(markerQuad, cell.nx + cell.nw, cell.ny + cell.nh);
                          const c4 = mapQuadPoint(markerQuad, cell.nx, cell.ny + cell.nh);
                          return (
                            <polygon
                              key={cell.index}
                              points={`${c1.x},${c1.y} ${c2.x},${c2.y} ${c3.x},${c3.y} ${c4.x},${c4.y}`}
                              fill="rgba(16, 185, 129, 0.06)"
                              stroke="#10b981"
                              strokeOpacity={0.55}
                              strokeWidth={Math.max(1.5, scanCanvas.width * 0.002)}
                              className="pointer-events-none"
                            />
                          );
                        })}

                        <polygon
                          points={`${markerQuad.tl.x},${markerQuad.tl.y} ${markerQuad.tr.x},${markerQuad.tr.y} ${markerQuad.br.x},${markerQuad.br.y} ${markerQuad.bl.x},${markerQuad.bl.y}`}
                          fill="none"
                          stroke="#10b981"
                          strokeWidth={Math.max(3, scanCanvas.width * 0.0045)}
                          strokeDasharray="12 8"
                          className="pointer-events-none"
                        />

                        {(
                          [
                            ['tl', '左上'],
                            ['tr', '右上'],
                            ['br', '右下'],
                            ['bl', '左下'],
                          ] as const
                        ).map(([key, label]) => {
                          const pt = markerQuad[key];
                          const rVis = Math.max(12, scanCanvas.width * 0.015);
                          const rHit = Math.max(32, scanCanvas.width * 0.042);
                          return (
                            <g
                              key={key}
                              role="slider"
                              aria-label={`${label}マーカー位置調整`}
                              aria-valuetext={`${Math.round(pt.x)}, ${Math.round(pt.y)}`}
                              onPointerDown={(e) => handleCornerPointerDown(key, e)}
                              onPointerMove={handleCornerPointerMove}
                              onPointerUp={handleCornerPointerUp}
                              onPointerCancel={handleCornerPointerUp}
                              className="cursor-grab active:cursor-grabbing"
                            >
                              <circle cx={pt.x} cy={pt.y} r={rHit} fill="transparent" />
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={rVis}
                                fill="#10b981"
                                fillOpacity={0.88}
                                stroke="#ffffff"
                                strokeWidth={Math.max(2.5, scanCanvas.width * 0.004)}
                              />
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                    <p className={`text-[11px] text-center ${themeClasses.textMuted}`}>
                      四隅の丸ハンドルをドラッグすると、黒四角の中心と各マス枠を手動調整できます
                    </p>
                  </>
                ) : (
                  <div className={`p-12 rounded-xl border border-dashed text-center text-xs ${themeClasses.border} ${themeClasses.textMuted}`}>
                    左のボタンからスキャンまたは撮影した原稿画像を読み込んでください。
                  </div>
                )}
              </div>
            </div>
          )}

          {step === 'review' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold">取込方法:</span>
                  <button
                    type="button"
                    onClick={() => setImportMode('addOnly')}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-bold cursor-pointer ${
                      importMode === 'addOnly'
                        ? themeClasses.accentBtn
                        : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                    }`}
                  >
                    空文字のみ追加（安全）
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode('overwrite')}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-bold cursor-pointer ${
                      importMode === 'overwrite'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                    }`}
                  >
                    既存を上書き（ロック保護）
                  </button>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setStep('scan')}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-bold cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                  >
                    ← しきい値調整に戻る
                  </button>
                  <button
                    type="button"
                    disabled={selectedIndices.size === 0}
                    onClick={handleApplyImport}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${themeClasses.accentBtn}`}
                  >
                    <Check className="w-4 h-4 shrink-0" />
                    <span className="tabular-nums">選択した {selectedIndices.size}字を一括登録</span>
                  </button>
                </div>
              </div>

              <div
                className={`grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 ${
                  isFullscreen ? 'lg:grid-cols-8 xl:grid-cols-10' : ''
                } gap-2`}
              >
                {slicedCells.map((cell) => {
                  const locked = Boolean(project.glyphs?.[cell.unicode]?.locked);
                  const exists = (project.glyphs?.[cell.unicode]?.contours?.length ?? 0) > 0;
                  const checked = selectedIndices.has(cell.index);
                  const d = cell.contours.length > 0 ? contoursToSvgPath(cell.contours) : '';
                  return (
                    <button
                      key={cell.index}
                      type="button"
                      disabled={cell.isEmpty || locked}
                      onClick={() => handleToggleCell(cell.index)}
                      className={`p-2 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        checked
                          ? `${themeClasses.accentBadge} border-emerald-500`
                          : `${themeClasses.cardBg} ${themeClasses.border}`
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-bold">{cell.char}</span>
                        {locked ? (
                          <Lock className="w-3 h-3 text-amber-600" />
                        ) : exists ? (
                          <span className="text-[9px] font-bold text-amber-700 dark:text-amber-300">既存</span>
                        ) : checked ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : null}
                      </div>
                      <div className="aspect-square rounded border border-stone-200 dark:border-stone-700 bg-white flex items-center justify-center overflow-hidden">
                        {d ? (
                          <svg viewBox={`0 0 ${upm} ${upm}`} className="w-full h-full text-stone-900">
                            <line
                              x1={0}
                              y1={baselineY}
                              x2={upm}
                              y2={baselineY}
                              stroke="#93c5fd"
                              strokeWidth={Math.max(4, upm * 0.005)}
                              strokeDasharray={`${Math.round(upm * 0.025)} ${Math.round(upm * 0.025)}`}
                            />
                            <path d={d} fill="currentColor" fillRule="nonzero" />
                          </svg>
                        ) : (
                          <span className="text-[10px] text-stone-400">空</span>
                        )}
                      </div>
                      <div className={`text-[9.5px] font-mono tabular-nums mt-1 ${themeClasses.textMuted}`}>
                        {cell.isEmpty ? '検出なし' : `頂点 ${cell.nodeCount}`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// Re-use pure HTML builder from utility module
const buildPrintableHandwritingHtmlSafe = buildPrintableSheetHtml;
