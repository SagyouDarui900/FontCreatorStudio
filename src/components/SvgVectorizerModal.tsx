import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  FileCode,
  Image as ImageIcon,
} from 'lucide-react';
import { PathContour } from '../types';
import { downloadBlob } from '../utils/download';
import { parseSvgStringToContours, SvgFitMode } from '../utils/svgParser';
import { vectorizeImage, VectorizeFitMapping } from '../utils/imageVectorizer';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalShell } from './modals/ModalShell';
import {
  SVG_TEXT_MAX_BYTES,
  VECTOR_IMAGE_MAX_BYTES,
  decodeSvgFile,
} from './svgVectorizer/svgVectorizerHelpers';
import { VectorizerTabContent } from './svgVectorizer/VectorizerTabContent';
import { SvgImportTabContent } from './svgVectorizer/SvgImportTabContent';

interface SvgVectorizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyContours: (contours: PathContour[], append: boolean) => void;
  selectedChar: string;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  /** Project unitsPerEm for the vectorized contours and SVG viewBox (default: 1000). */
  unitsPerEm?: number;
}

export const SvgVectorizerModal: React.FC<SvgVectorizerModalProps> = ({
  isOpen,
  onClose,
  onApplyContours,
  selectedChar,
  theme,
  onShowToast,
  unitsPerEm,
}) => {
  // EM square size for vectorized contours and the preview viewBox.
  // Invalid values fall back to 1000 so the previous behaviour is unchanged.
  const resolvedUnitsPerEm =
    Number.isFinite(unitsPerEm) && (unitsPerEm as number) > 0 ? (unitsPerEm as number) : 1000;
  const [activeTab, setActiveTab] = useState<'vectorizer' | 'svg_import'>('vectorizer');
  // navigator.clipboard.read is unavailable in some browsers (e.g. older
  // Safari / non-secure contexts). The paste button is disabled there
  // instead of failing only after being pressed.
  const isClipboardReadSupported =
    typeof navigator !== 'undefined' && typeof navigator.clipboard?.read === 'function';
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);

  // SVG Direct Import states
  const svgFileInputRef = useRef<HTMLInputElement>(null);
  const [svgText, setSvgText] = useState<string>('');
  const [svgParsedContours, setSvgParsedContours] = useState<PathContour[]>([]);
  const [svgParseError, setSvgParseError] = useState<string | null>(null);
  const [svgWarnings, setSvgWarnings] = useState<string[]>([]);
  const [svgFileWarning, setSvgFileWarning] = useState<string | null>(null);
  const [isSvgParsing, setIsSvgParsing] = useState<boolean>(false);
  const [fitToEm, setFitToEm] = useState<boolean>(true);
  const [fitMode, setFitMode] = useState<SvgFitMode>('center');

  // Image Vectorizer states
  const imgFileInputRef = useRef<HTMLInputElement>(null);
  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [vectorContours, setVectorContours] = useState<PathContour[]>([]);
  const [vectorFitMapping, setVectorFitMapping] = useState<VectorizeFitMapping | null>(null);
  const [generatedSvgString, setGeneratedSvgString] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isVectorizePending, setIsVectorizePending] = useState<boolean>(false);
  const [showOriginalOverlay, setShowOriginalOverlay] = useState<boolean>(true);
  // True when the latest vectorization finished with zero contours.
  const [vectorizeEmpty, setVectorizeEmpty] = useState<boolean>(false);
  // Latest vectorization request id. Results from older requests are
  // discarded so a slow earlier run cannot overwrite a newer one.
  const vectorizeRequestIdRef = useRef(0);

  // Vectorizer parameters
  const [threshold, setThreshold] = useState<number>(128);
  const [smoothing, setSmoothing] = useState<number>(2.5);
  const [contrast, setContrast] = useState<number>(1.1);
  const [brightness, setBrightness] = useState<number>(0);
  const [fitMargin, setFitMargin] = useState<number>(80);
  const [invert, setInvert] = useState<boolean>(false);
  const [minArea, setMinArea] = useState<number>(8);

  // Fullscreen mode state
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const isTopModal = useIsTopModal();

  // Keyboard shortcut listener: Escape and F
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      } else if ((e.key === 'f' || e.key === 'F') && !isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, isFullscreen, onClose]);

  // Debounced auto-vectorization
  const runVectorize = useCallback(async () => {
    if (!rawImageSrc) return;
    const requestId = ++vectorizeRequestIdRef.current;
    setIsProcessing(true);
    setVectorizeEmpty(false);
    try {
      const result = await vectorizeImage(rawImageSrc, {
        threshold,
        smoothing,
        contrast,
        brightness,
        invert,
        minArea,
        fitMargin,
        unitsPerEm: resolvedUnitsPerEm,
      });
      // Discard results from an older request that finished after a newer one started.
      if (requestId !== vectorizeRequestIdRef.current) return;
      setVectorContours(result.contours);
      setVectorFitMapping(result.fitMapping ?? null);
      setGeneratedSvgString(result.svgString);
      setVectorizeEmpty(result.contours.length === 0);
    } catch (err: any) {
      if (requestId !== vectorizeRequestIdRef.current) return;
      console.error('Vectorization error:', err);
      setVectorContours([]);
      setVectorFitMapping(null);
      setGeneratedSvgString('');
      setVectorizeEmpty(false);
      onShowToast?.('ベクター化に失敗しました。画像を確認して再度お試しください', 'error');
    } finally {
      if (requestId === vectorizeRequestIdRef.current) {
        setIsProcessing(false);
        setIsVectorizePending(false);
      }
    }
  }, [rawImageSrc, threshold, smoothing, contrast, brightness, invert, minArea, fitMargin, resolvedUnitsPerEm, onShowToast]);

  useEffect(() => {
    if (isOpen && activeTab === 'vectorizer' && rawImageSrc) {
      setIsVectorizePending(true);
      const timer = setTimeout(runVectorize, 100);
      return () => clearTimeout(timer);
    }
    setIsVectorizePending(false);
  }, [isOpen, activeTab, rawImageSrc, runVectorize]);

  // Parse SVG text with the current fit settings. Called from the debounced
  // effect below, so toggling the fit checkbox or fit mode always re-parses
  // with the new values instead of the stale state.
  const parseSvgText = useCallback((text: string, fit: boolean, mode: SvgFitMode) => {
    if (!text.trim()) {
      setSvgParsedContours([]);
      setSvgParseError(null);
      setSvgWarnings([]);
      setIsSvgParsing(false);
      return;
    }
    if (new TextEncoder().encode(text).length > SVG_TEXT_MAX_BYTES) {
      setSvgParseError('SVGテキストが 1MB を超えているため解析しませんでした。');
      setSvgParsedContours([]);
      setSvgWarnings([]);
      setIsSvgParsing(false);
      return;
    }
    try {
      const res = parseSvgStringToContours(text, fit, { fitMode: mode, unitsPerEm: resolvedUnitsPerEm });
      if (res.contours.length === 0) {
        setSvgParseError('ベクターパス（path / rect / polygon等）が見つかりませんでした。');
        setSvgParsedContours([]);
      } else {
        setSvgParsedContours(res.contours);
        setSvgParseError(null);
      }
      setSvgWarnings(res.warnings);
    } catch (e: any) {
      setSvgParseError(e.message || 'SVGの解析に失敗しました。');
      setSvgParsedContours([]);
      setSvgWarnings([]);
    } finally {
      setIsSvgParsing(false);
    }
  }, [resolvedUnitsPerEm]);

  // Debounced SVG parsing (300ms) so every keystroke does not re-parse.
  useEffect(() => {
    if (!isOpen || activeTab !== 'svg_import') {
      setIsSvgParsing(false);
      return;
    }
    if (!svgText.trim()) {
      parseSvgText(svgText, fitToEm, fitMode);
      return;
    }
    setIsSvgParsing(true);
    const timer = setTimeout(() => parseSvgText(svgText, fitToEm, fitMode), 300);
    return () => clearTimeout(timer);
  }, [svgText, fitToEm, fitMode, isOpen, activeTab, parseSvgText]);

  if (!isOpen) return null;

  // Handle SVG text parsing
  const handleSvgTextChange = (text: string) => {
    setSvgText(text);
    setSvgFileWarning(null);
  };

  const handleSvgFileUpload = (file: File) => {
    if (file.size > SVG_TEXT_MAX_BYTES) {
      setSvgParseError('SVGファイルが 1MB を超えているため読み込みませんでした。');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const buffer = e.target?.result as ArrayBuffer | null;
      if (!buffer) return;
      const decoded = decodeSvgFile(buffer);
      setSvgText(decoded.text);
      setSvgFileWarning(decoded.warning);
    };
    reader.onerror = () => {
      setSvgParseError('SVGファイルの読み込みに失敗しました。');
    };
    reader.readAsArrayBuffer(file);
  };

  const handleImageFileUpload = (file: File) => {
    if (file.size > VECTOR_IMAGE_MAX_BYTES) {
      onShowToast?.('画像ファイルが大きすぎます（最大 20MB まで）', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      if (!dataUrl) {
        onShowToast?.('画像ファイルの読み込みに失敗しました。', 'error');
        return;
      }
      setRawImageSrc(dataUrl);
    };
    reader.onerror = () => {
      onShowToast?.('画像ファイルの読み込みに失敗しました。', 'error');
    };
    reader.readAsDataURL(file);
  };

  // Paste image from clipboard
  const handlePasteClipboard = async () => {
    try {
      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        for (const type of item.types) {
          if (type.startsWith('image/')) {
            const blob = await item.getType(type);
            handleImageFileUpload(blob as File);
            return;
          }
          if (type === 'text/plain') {
            const blob = await item.getType(type);
            const text = await blob.text();
            if (text.includes('<svg') || text.includes('d="M')) {
              setActiveTab('svg_import');
              handleSvgTextChange(text);
              return;
            }
          }
        }
      }
      if (onShowToast) {
        onShowToast('クリップボードに画像またはSVGデータが見つかりませんでした。', 'warning');
      }
    } catch {
      if (onShowToast) {
        onShowToast('クリップボードの読み取りが拒否されたか、非対応です。ファイル選択から読み込んでください。', 'warning');
      }
    }
  };

  // Download generated SVG
  const handleDownloadSvg = () => {
    if (!generatedSvgString) return;
    downloadBlob(
      new Blob([generatedSvgString], { type: 'image/svg+xml;charset=utf-8' }),
      `glyph_${selectedChar || 'vector'}.svg`
    );
  };

  return (
    <ModalShell
      title="SVGインポート & 画像ベクター化"
      subtitle="手書きスキャン画像からの自動ベクター変換・SVGパスの直接取り込み"
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="5xl"
      isFullscreen={isFullscreen}
      onToggleFullscreen={() => setIsFullscreen(!isFullscreen)}
      onClose={onClose}
      ariaLabel="SVGインポート & 画像ベクター化スタジオ"
    >
      <div className="space-y-3">
        {/* Tab Selection */}
        <div
          className={`grid grid-cols-2 p-2 gap-1.5 border-b text-xs font-semibold shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        >
          <button
            type="button"
            onClick={() => setActiveTab('vectorizer')}
            className={`py-2 px-2.5 sm:px-3 rounded-xl border flex items-center justify-center space-x-1.5 sm:space-x-2 transition-colors cursor-pointer ${
              activeTab === 'vectorizer'
                ? `${themeClasses.cardBg} ${themeClasses.accentBorder} ${themeClasses.accentText} font-bold`
                : `border-transparent ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            <ImageIcon className={`w-4 h-4 shrink-0 ${activeTab === 'vectorizer' ? themeClasses.accentText : ''}`} />
            <span className="truncate max-sm:hidden">手書き画像 → SVG変換</span>
            <span className="hidden max-sm:inline">画像 → SVG</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('svg_import')}
            className={`py-2 px-2.5 sm:px-3 rounded-xl border flex items-center justify-center space-x-1.5 sm:space-x-2 transition-colors cursor-pointer ${
              activeTab === 'svg_import'
                ? `${themeClasses.cardBg} ${themeClasses.accentBorder} ${themeClasses.accentText} font-bold`
                : `border-transparent ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            <FileCode className={`w-4 h-4 shrink-0 ${activeTab === 'svg_import' ? themeClasses.accentText : ''}`} />
            <span className="truncate max-sm:hidden">SVGファイル / コード読込</span>
            <span className="hidden max-sm:inline">SVG読込</span>
          </button>
        </div>

        {/* CONTENT 1: IMAGE VECTORIZER */}
        {activeTab === 'vectorizer' && (
          <VectorizerTabContent
            theme={theme}
            isLight={isLight}
            themeClasses={themeClasses}
            selectedChar={selectedChar}
            resolvedUnitsPerEm={resolvedUnitsPerEm}
            imgFileInputRef={imgFileInputRef}
            isClipboardReadSupported={isClipboardReadSupported}
            rawImageSrc={rawImageSrc}
            vectorContours={vectorContours}
            vectorFitMapping={vectorFitMapping}
            generatedSvgString={generatedSvgString}
            isProcessing={isProcessing}
            isVectorizePending={isVectorizePending}
            showOriginalOverlay={showOriginalOverlay}
            setShowOriginalOverlay={setShowOriginalOverlay}
            vectorizeEmpty={vectorizeEmpty}
            threshold={threshold}
            setThreshold={setThreshold}
            smoothing={smoothing}
            setSmoothing={setSmoothing}
            contrast={contrast}
            setContrast={setContrast}
            brightness={brightness}
            setBrightness={setBrightness}
            fitMargin={fitMargin}
            setFitMargin={setFitMargin}
            invert={invert}
            setInvert={setInvert}
            minArea={minArea}
            setMinArea={setMinArea}
            onImageFileUpload={handleImageFileUpload}
            onPasteClipboard={handlePasteClipboard}
            onDownloadSvg={handleDownloadSvg}
            onApplyContours={onApplyContours}
            onClose={onClose}
          />
        )}

        {/* CONTENT 2: DIRECT SVG IMPORT */}
        {activeTab === 'svg_import' && (
          <SvgImportTabContent
            theme={theme}
            isLight={isLight}
            themeClasses={themeClasses}
            resolvedUnitsPerEm={resolvedUnitsPerEm}
            svgFileInputRef={svgFileInputRef}
            isClipboardReadSupported={isClipboardReadSupported}
            svgText={svgText}
            svgParsedContours={svgParsedContours}
            svgParseError={svgParseError}
            svgWarnings={svgWarnings}
            svgFileWarning={svgFileWarning}
            isSvgParsing={isSvgParsing}
            fitToEm={fitToEm}
            setFitToEm={setFitToEm}
            fitMode={fitMode}
            setFitMode={setFitMode}
            onSvgTextChange={handleSvgTextChange}
            onSvgFileUpload={handleSvgFileUpload}
            onPasteClipboard={handlePasteClipboard}
            onApplyContours={onApplyContours}
            onClose={onClose}
          />
        )}
      </div>
    </ModalShell>
  );
};
