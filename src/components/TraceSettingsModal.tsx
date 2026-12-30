import React, { useRef, useState, useEffect } from 'react';
import {
  Image as ImageIcon,
  Type,
  Upload,
  Camera,
  RotateCw,
  RefreshCw,
  Eye,
  ClipboardPaste,
} from 'lucide-react';
import { TraceSettings } from '../types';
import { ThemeMode, getThemeClasses } from '../utils/theme';
import { BundledFontsModal } from './BundledFontsModal';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalAlert } from './modals/ModalAlert';
import { ModalFooter } from './modals/ModalFooter';
import { ModalShell } from './modals/ModalShell';
import { SliderRow } from './modals/SliderRow';
import {
  TRACE_DEFAULT_OPACITY,
  TRACE_FONT_OPTIONS,
  TRACE_SCALE_MAX,
  TRACE_SCALE_MIN,
  normalizeTraceRotation,
} from './canvas/traceOptions';

const MAX_TRACE_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_TRACE_IMAGE_DIM = 2048;

function firstCodePoint(value: string): string {
  return Array.from(value)[0] ?? '';
}

interface TraceSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  traceSettings: TraceSettings;
  setTraceSettings: React.Dispatch<React.SetStateAction<TraceSettings>>;
  onClearTraceTextOverride?: () => void;
  activeChar: string;
  selectedUnicode: number;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const TraceSettingsModal: React.FC<TraceSettingsModalProps> = ({
  isOpen,
  onClose,
  traceSettings,
  setTraceSettings,
  onClearTraceTextOverride,
  activeChar,
  selectedUnicode,
  theme,
  onShowToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const imageLoadRequestIdRef = useRef<number>(0);
  const [applyMode, setApplyMode] = useState<'char' | 'global'>(() =>
    traceSettings.charImages?.[selectedUnicode] ? 'char' : 'global',
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isLicenseModalOpen, setIsLicenseModalOpen] = useState<boolean>(false);
  const [textDraft, setTextDraft] = useState<string>(traceSettings.text || '');
  const isComposingTextRef = useRef<boolean>(false);

  const themeClasses = getThemeClasses(theme);

  // navigator.clipboard.read is unavailable in some browsers (e.g. older
  // Safari / non-secure contexts). The paste button is disabled there
  // instead of failing only after being pressed.
  const isClipboardReadSupported =
    typeof navigator !== 'undefined' && typeof navigator.clipboard?.read === 'function';

  const isTopModal = useIsTopModal();

  // Keyboard shortcut listener: Escape and F
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isLicenseModalOpen || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if (e.key === 'Escape') {
        if (e.repeat) return;
        e.preventDefault();
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      } else if ((e.key === 'f' || e.key === 'F') && !isInput && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, isFullscreen, isLicenseModalOpen, onClose]);

  // Decide the apply scope from the current state each time the modal opens:
  // a per-character image for the selected character means 'char', otherwise 'global'.
  const applyModeContextRef = useRef({ charImages: traceSettings.charImages, selectedUnicode });
  applyModeContextRef.current = { charImages: traceSettings.charImages, selectedUnicode };

  useEffect(() => {
    if (isOpen) {
      const { charImages, selectedUnicode: unicode } = applyModeContextRef.current;
      setApplyMode(charImages?.[unicode] ? 'char' : 'global');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isComposingTextRef.current) {
      setTextDraft(traceSettings.text || '');
    }
  }, [traceSettings.text, isOpen]);

  // Invalidate any in-flight image decode when closing, switching glyphs, or unmounting.
  useEffect(() => {
    if (!isOpen) {
      imageLoadRequestIdRef.current += 1;
    }
    return () => {
      imageLoadRequestIdRef.current += 1;
    };
  }, [isOpen, selectedUnicode]);

  // Current active image source (either per-char or global)
  const hasCharImage = Boolean(traceSettings.charImages?.[selectedUnicode]);
  const currentImageSrc =
    traceSettings.charImages?.[selectedUnicode] || traceSettings.imageSrc;

  // Dynamic offset slider bounds so out-of-range canvas drags never pin the slider.
  const roundedOffsetX = Math.round(traceSettings.offsetX ?? 0);
  const roundedOffsetY = Math.round(traceSettings.offsetY ?? 0);
  const imageOffsetXMin = Math.min(-800, roundedOffsetX);
  const imageOffsetXMax = Math.max(800, roundedOffsetX);
  const imageOffsetYMin = Math.min(-800, roundedOffsetY);
  const imageOffsetYMax = Math.max(800, roundedOffsetY);
  const charOffsetXMin = Math.min(-400, roundedOffsetX);
  const charOffsetXMax = Math.max(400, roundedOffsetX);
  const charOffsetYMin = Math.min(-400, roundedOffsetY);
  const charOffsetYMax = Math.max(400, roundedOffsetY);

  if (!isOpen) return null;

  const applyUploadedDataUrl = (
    dataUrl: string,
    targetUnicode: number,
    targetApplyMode: 'char' | 'global',
  ) => {
    if (targetApplyMode === 'char') {
      setTraceSettings((prev) => ({
        ...prev,
        enabled: true,
        type: 'image',
        charImages: {
          ...(prev.charImages || {}),
          [targetUnicode]: dataUrl,
        },
      }));
    } else {
      setTraceSettings((prev) => ({
        ...prev,
        enabled: true,
        type: 'image',
        imageSrc: dataUrl,
      }));
    }
  };

  const handleImageUpload = (file: File) => {
    if (file.size > MAX_TRACE_IMAGE_BYTES) {
      onShowToast?.('画像ファイルが大きすぎます（最大 20MB まで）', 'warning');
      return;
    }
    const requestId = ++imageLoadRequestIdRef.current;
    const targetUnicode = selectedUnicode;
    const targetApplyMode = applyMode;
    const reader = new FileReader();
    reader.onload = (event) => {
      if (requestId !== imageLoadRequestIdRef.current) return;
      const dataUrl = event.target?.result as string;
      if (!dataUrl) {
        onShowToast?.('下絵画像の読み込みに失敗しました。ファイルを確認して再度お試しください。', 'error');
        return;
      }
      const img = new Image();
      img.onload = () => {
        if (requestId !== imageLoadRequestIdRef.current) return;
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (w <= 0 || h <= 0) {
          onShowToast?.('画像サイズを取得できませんでした。別の画像をお試しください。', 'error');
          return;
        }
        if (w > MAX_TRACE_IMAGE_DIM || h > MAX_TRACE_IMAGE_DIM) {
          const ratio = Math.min(MAX_TRACE_IMAGE_DIM / w, MAX_TRACE_IMAGE_DIM / h);
          const targetW = Math.max(1, Math.round(w * ratio));
          const targetH = Math.max(1, Math.round(h * ratio));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, targetW, targetH);
            const mime =
              file.type === 'image/jpeg' || file.type === 'image/webp'
                ? file.type
                : 'image/png';
            const resizedUrl = canvas.toDataURL(mime, 0.92);
            applyUploadedDataUrl(resizedUrl, targetUnicode, targetApplyMode);
            onShowToast?.(`大きな画像を ${targetW}×${targetH}px に最適化して読み込みました`, 'info');
            return;
          }
        }
        applyUploadedDataUrl(dataUrl, targetUnicode, targetApplyMode);
      };
      img.onerror = () => {
        if (requestId !== imageLoadRequestIdRef.current) return;
        onShowToast?.('画像ファイルをデコードできませんでした。対応形式（PNG / JPEG / WebP）をご確認ください。', 'error');
      };
      img.src = dataUrl;
    };
    reader.onerror = () => {
      if (requestId !== imageLoadRequestIdRef.current) return;
      if (onShowToast) {
        onShowToast('下絵画像の読み込みに失敗しました。ファイルを確認して再度お試しください。', 'error');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleImageUpload(file);
    e.target.value = '';
  };

  const handlePasteClipboardImage = async () => {
    try {
      const clipboardItems = await navigator.clipboard.read();
      for (const item of clipboardItems) {
        for (const type of item.types) {
          if (type.startsWith('image/')) {
            const blob = await item.getType(type);
            handleImageUpload(blob as File);
            return;
          }
        }
      }
      if (onShowToast) {
        onShowToast('クリップボードに画像が見つかりませんでした。スクリーンショット等をコピーしてから再度お試しください。', 'warning');
      }
    } catch (err) {
      console.warn('Clipboard read failed:', err);
      if (onShowToast) {
        onShowToast('クリップボードの読み取り権限がないか、ブラウザでサポートされていません。「画像を読み込む」ボタンから画像ファイルを選択してください。', 'warning');
      }
    }
  };

  // Delete the image currently displayed: the per-character image when one
  // exists for the selected character, otherwise the global image.
  const handleDeleteImage = () => {
    if (traceSettings.charImages?.[selectedUnicode]) {
      setTraceSettings((s) => {
        const copy = { ...(s.charImages || {}) };
        delete copy[selectedUnicode];
        return { ...s, charImages: copy };
      });
    } else {
      setTraceSettings((s) => ({ ...s, imageSrc: undefined }));
    }
  };

  const handleResetPosition = () => {
    setTraceSettings((prev) => ({
      ...prev,
      offsetX: 0,
      offsetY: 0,
      rotation: 0,
    }));
    if (onShowToast) {
      onShowToast('下絵の位置・回転をリセットしました (X:0, Y:0, 0°)', 'info');
    }
  };

  return (
    <>
      <ModalShell
        title="下絵トレース"
        theme={theme}
        themeClasses={themeClasses}
        maxWidth="4xl"
        isFullscreen={isFullscreen}
        onToggleFullscreen={() => setIsFullscreen(!isFullscreen)}
        onClose={onClose}
        ariaLabel="下絵トレース"
        footer={
          <ModalFooter
            primaryLabel="完了"
            onPrimary={onClose}
            leftInfo={
              <span className={`text-[11px] ${themeClasses.textMuted}`}>
                ※キャンバス上で「下絵移動」モードでも直接ドラッグ移動できます
              </span>
            }
            theme={theme}
            themeClasses={themeClasses}
          />
        }
      >
        {/* Content */}
        <div className="space-y-3">
          {/* Top Bar: Enable Toggle + Source Type Selector */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
            <label
              className={`lg:col-span-5 flex items-center justify-between p-2.5 rounded-xl border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
            >
              <div className="flex items-center space-x-2">
                <Eye className={`w-4 h-4 ${themeClasses.accentText}`} />
                <span className={`font-semibold ${themeClasses.textPrimary}`}>
                  下絵ガイドを表示する
                </span>
              </div>
              <input
                type="checkbox"
                checked={Boolean(traceSettings?.enabled)}
                onChange={(e) => setTraceSettings((s) => ({ ...s, enabled: e.target.checked }))}
                className="w-4 h-4 accent-[var(--fcs-selection-color)] rounded-sm"
              />
            </label>

            {/* Source Type Selector */}
            <div className="lg:col-span-7 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTraceSettings((s) => ({ ...s, type: 'image' }))}
                className={`p-2 sm:py-2 rounded-xl border flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 min-w-0 transition-colors cursor-pointer ${
                  traceSettings.type === 'image'
                    ? themeClasses.activeTool
                    : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                }`}
              >
                <ImageIcon className="w-4 h-4 shrink-0" />
                <span className="text-xs font-semibold truncate text-center">写真・下絵画像</span>
              </button>

              <button
                type="button"
                onClick={() => setTraceSettings((s) => ({ ...s, type: 'char' }))}
                className={`p-2 sm:py-2 rounded-xl border flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 min-w-0 transition-colors cursor-pointer ${
                  traceSettings.type === 'char'
                    ? themeClasses.activeTool
                    : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                }`}
              >
                <Type className="w-4 h-4 shrink-0" />
                <span className="text-xs font-semibold truncate text-center">標準フォント下絵</span>
              </button>
            </div>
          </div>

          {/* IMAGE TRACE CONFIGURATION */}
          {traceSettings.type === 'image' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
              {/* Left Col: Upload, Scope & Specs */}
              <div
                className={`lg:col-span-5 p-3 rounded-xl border space-y-2.5 ${themeClasses.cardBg} ${themeClasses.border}`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFileInputChange}
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={handleFileInputChange}
                />

                {/* Image scope: this character only, or all characters */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setApplyMode('char')}
                    className={`py-2 px-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                      applyMode === 'char'
                        ? themeClasses.activeTool
                        : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                    }`}
                    title="読み込んだ画像を現在選択中の文字だけに適用します"
                  >
                    この文字「{activeChar}」だけに適用
                  </button>
                  <button
                    type="button"
                    onClick={() => setApplyMode('global')}
                    className={`py-2 px-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                      applyMode === 'global'
                        ? themeClasses.activeTool
                        : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                    }`}
                    title="読み込んだ画像をすべての文字に適用します"
                  >
                    全体に適用
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`py-2 px-2.5 rounded-lg border flex items-center justify-center space-x-1.5 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    <Upload className={`w-3.5 h-3.5 ${themeClasses.accentText}`} />
                    <span className="font-semibold text-[11px]">画像ファイル読込</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className={`py-2 px-2.5 rounded-lg border flex items-center justify-center space-x-1.5 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    <Camera className={`w-3.5 h-3.5 ${themeClasses.accentText}`} />
                    <span className="font-semibold text-[11px]">カメラで看板撮影</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePasteClipboardImage}
                    disabled={!isClipboardReadSupported}
                    title={isClipboardReadSupported ? undefined : 'お使いのブラウザはクリップボードの読み取りに非対応です'}
                    className={`py-2 px-2.5 rounded-lg border flex items-center justify-center space-x-1.5 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover} disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    <ClipboardPaste className={`w-3.5 h-3.5 ${themeClasses.accentText}`} />
                    <span className="font-semibold text-[11px]">クリップボード貼付</span>
                  </button>
                  {!isClipboardReadSupported && (
                    <span className={`text-[11px] ${themeClasses.textMuted}`}>
                      お使いのブラウザはクリップボードの読み取りに非対応のため、貼り付けは使えません
                    </span>
                  )}
                </div>

                {applyMode === 'global' && hasCharImage && (
                  <div className={`text-[11px] leading-snug rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}>
                    <span>
                      この文字「{activeChar}」には専用画像があるため、全体に適用してもこの文字の表示は変わりません。
                    </span>
                    <button
                      type="button"
                      onClick={() => setApplyMode('char')}
                      className={`shrink-0 underline font-semibold cursor-pointer ${themeClasses.accentText}`}
                    >
                      この文字に切替
                    </button>
                  </div>
                )}

                {currentImageSrc && (
                  <div className={`flex items-center justify-between gap-2 pt-1.5 border-t text-[11px] font-medium ${themeClasses.border} ${themeClasses.accentText}`}>
                    <span className="flex items-center space-x-1 min-w-0 truncate">
                      <span>
                        {hasCharImage
                          ? `画像を読み込みました（この文字「${activeChar}」専用）`
                          : '画像を読み込みました（全体共通）'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={handleDeleteImage}
                      className="text-rose-600 hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      {hasCharImage ? 'この文字の画像を削除' : '全体の画像を削除'}
                    </button>
                  </div>
                )}

                <p className={`text-[11px] leading-snug ${themeClasses.textMuted}`}>
                  下絵画像はプロジェクトに保存されません。リロードやバックアップ復元で消えます。
                </p>

                {/* Recommended Image Specification Guide */}
                <ModalAlert tone="info" title="推奨画像仕様（フォント下絵・トレース用）" theme={theme}>
                  <ul className="space-y-0.5">
                    <li>・<strong>推奨サイズ:</strong> 1000 × 1000 px 〜 2048 × 2048 px （1:1 正方形 / FontForge規格適合）</li>
                    <li>・<strong>背景・輪郭:</strong> 白背景に濃い黒文字（高コントラストなモノクロ）</li>
                    <li>・<strong>余白:</strong> 周囲に10〜15%の適度な余白</li>
                  </ul>
                </ModalAlert>
              </div>

              {/* Right Col: Photo Positioning & Adjustments */}
              <div
                className={`lg:col-span-7 p-3 rounded-xl border space-y-2.5 ${themeClasses.cardBg} ${themeClasses.border}`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-1.5 font-semibold">
                    <span className={themeClasses.textPrimary}>
                      写真の位置・サイズ・補正調整
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetPosition}
                    className={`min-h-[44px] px-3 py-2 rounded-lg border flex items-center space-x-1 text-[11px] transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>位置リセット</span>
                  </button>
                </div>

                {/* Sliders: Scale & Position */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <SliderRow
                      label="拡大・縮小倍率"
                      value={Math.round((traceSettings.scale ?? 1) * 100)}
                      min={Math.round(TRACE_SCALE_MIN * 100)}
                      max={Math.round(TRACE_SCALE_MAX * 100)}
                      step={5}
                      unit="%"
                      showNumberInput
                      onChange={(v) => setTraceSettings((s) => ({ ...s, scale: v / 100 }))}
                      theme={theme}
                      themeClasses={themeClasses}
                    />
                    {/* Quick Fit Presets */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className={`text-[10px] shrink-0 ${themeClasses.textMuted}`}>推奨サイズ:</span>
                      <button
                        type="button"
                        onClick={() => setTraceSettings((s) => ({ ...s, scale: 0.78 }))}
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold transition-colors cursor-pointer ${
                          Math.abs((traceSettings.scale ?? 1) - 0.78) < 0.02
                            ? themeClasses.accentBtn
                            : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                        }`}
                      >
                        仮名 78%
                      </button>
                      <button
                        type="button"
                        onClick={() => setTraceSettings((s) => ({ ...s, scale: 0.85 }))}
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold transition-colors cursor-pointer ${
                          Math.abs((traceSettings.scale ?? 1) - 0.85) < 0.02
                            ? themeClasses.accentBtn
                            : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                        }`}
                      >
                        漢字 85%
                      </button>
                      <button
                        type="button"
                        onClick={() => setTraceSettings((s) => ({ ...s, scale: 1.0 }))}
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold transition-colors cursor-pointer ${
                          Math.abs((traceSettings.scale ?? 1) - 1.0) < 0.02
                            ? themeClasses.accentBtn
                            : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                        }`}
                      >
                        100%
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <SliderRow
                      label="回転角度"
                      value={normalizeTraceRotation(traceSettings.rotation ?? 0)}
                      min={-180}
                      max={180}
                      step={1}
                      unit="°"
                      showNumberInput
                      onChange={(v) => setTraceSettings((s) => ({ ...s, rotation: normalizeTraceRotation(v) }))}
                      theme={theme}
                      themeClasses={themeClasses}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <SliderRow
                      label="X位置 (左右移動)"
                      value={roundedOffsetX}
                      min={imageOffsetXMin}
                      max={imageOffsetXMax}
                      step={5}
                      unit="px"
                      showNumberInput
                      onChange={(v) => setTraceSettings((s) => ({ ...s, offsetX: v }))}
                      theme={theme}
                      themeClasses={themeClasses}
                    />
                  </div>

                  <div className="space-y-1">
                    <SliderRow
                      label="Y位置 (上下移動)"
                      value={roundedOffsetY}
                      min={imageOffsetYMin}
                      max={imageOffsetYMax}
                      step={5}
                      unit="px"
                      showNumberInput
                      onChange={(v) => setTraceSettings((s) => ({ ...s, offsetY: v }))}
                      theme={theme}
                      themeClasses={themeClasses}
                    />
                  </div>
                </div>

                {/* Photo Enhancements: Contrast, Grayscale, Invert */}
                <div className={`pt-2 border-t grid grid-cols-1 lg:grid-cols-4 gap-2 ${themeClasses.border}`}>
                  <label className="flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(traceSettings.grayscale)}
                      onChange={(e) => setTraceSettings((s) => ({ ...s, grayscale: e.target.checked }))}
                      className="w-3.5 h-3.5 accent-[var(--fcs-selection-color)] rounded-sm"
                    />
                    <span className="text-[11px]">白黒化 (Monochrome)</span>
                  </label>

                  <label className="flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(traceSettings.invert)}
                      onChange={(e) => setTraceSettings((s) => ({ ...s, invert: e.target.checked }))}
                      className="w-3.5 h-3.5 accent-[var(--fcs-selection-color)] rounded-sm"
                    />
                    <span className="text-[11px]">ネガ反転 (白黒逆転)</span>
                  </label>

                  <label className="flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(traceSettings.flipH)}
                      onChange={(e) => setTraceSettings((s) => ({ ...s, flipH: e.target.checked }))}
                      className="w-3.5 h-3.5 accent-[var(--fcs-selection-color)] rounded-sm"
                    />
                    <span className="text-[11px]">左右反転</span>
                  </label>

                  <label className="flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(traceSettings.flipV)}
                      onChange={(e) => setTraceSettings((s) => ({ ...s, flipV: e.target.checked }))}
                      className="w-3.5 h-3.5 accent-[var(--fcs-selection-color)] rounded-sm"
                    />
                    <span className="text-[11px]">上下反転</span>
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      setTraceSettings((s) => ({
                        ...s,
                        rotation: normalizeTraceRotation((s.rotation || 0) + 90),
                      }))
                    }
                    className={`min-h-[44px] py-1 px-2 rounded-lg border text-[11px] font-semibold flex items-center justify-center space-x-1 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    <RotateCw className="w-3 h-3" />
                    <span>90°回転</span>
                  </button>
                </div>

                {/* Contrast Slider */}
                <div className="space-y-1">
                  <SliderRow
                    label="コントラスト強調 (看板の文字輪郭をくっきり化)"
                    value={Math.round((traceSettings.contrast || 1) * 100)}
                    min={50}
                    max={300}
                    step={10}
                    unit="%"
                    showNumberInput
                    onChange={(v) => setTraceSettings((s) => ({ ...s, contrast: v / 100 }))}
                    theme={theme}
                    themeClasses={themeClasses}
                  />
                </div>

                {/* Brightness Slider */}
                <div className="space-y-1">
                  <SliderRow
                    label="明るさ"
                    value={Math.round((traceSettings.brightness ?? 1) * 100)}
                    min={50}
                    max={200}
                    step={10}
                    unit="%"
                    showNumberInput
                    onChange={(v) => setTraceSettings((s) => ({ ...s, brightness: v / 100 }))}
                    theme={theme}
                    themeClasses={themeClasses}
                  />
                </div>
              </div>
            </div>
          ) : (
            /* SYSTEM FONT TRACE CONFIGURATION */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
              <div
                className={`lg:col-span-5 space-y-3 p-3 rounded-xl border ${themeClasses.cardBg} ${themeClasses.border}`}
              >
                <div className="flex flex-col space-y-1">
                  <label className={themeClasses.textMuted}>
                    表示文字 (空白時は選択文字「{activeChar || 'あ'}」を表示)
                  </label>
                  <input
                    type="text"
                    value={textDraft}
                    placeholder={activeChar || 'あ'}
                    onCompositionStart={() => {
                      isComposingTextRef.current = true;
                    }}
                    onCompositionEnd={(e) => {
                      isComposingTextRef.current = false;
                      const ch = firstCodePoint(e.currentTarget.value);
                      setTextDraft(ch);
                      onClearTraceTextOverride?.();
                      setTraceSettings((s) => ({ ...s, text: ch }));
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (isComposingTextRef.current) {
                        setTextDraft(val);
                        return;
                      }
                      const ch = firstCodePoint(val);
                      setTextDraft(ch);
                      onClearTraceTextOverride?.();
                      setTraceSettings((s) => ({ ...s, text: ch }));
                    }}
                    className={`border rounded-lg p-2 focus:outline-none ${themeClasses.appBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                  />
                </div>

                <div className="flex flex-col space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className={`font-semibold ${themeClasses.textMuted}`}>
                      下絵フォント書体
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsLicenseModalOpen(true)}
                      className={`inline-flex items-center gap-1 text-[11px] font-medium hover:underline cursor-pointer ${themeClasses.accentText}`}
                    >
                      <span>フォントとライセンス一覧</span>
                    </button>
                  </div>
                  <select
                    value={traceSettings.fontFamily ?? "'Noto Sans JP', sans-serif"}
                    onChange={(e) => setTraceSettings((s) => ({ ...s, fontFamily: e.target.value }))}
                    className={`border rounded-lg p-2 focus:outline-none ${themeClasses.appBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                  >
                    {TRACE_FONT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Position & Scale Controls for Font Trace */}
              <div className={`lg:col-span-7 p-3 rounded-xl border space-y-2.5 ${themeClasses.cardBg} ${themeClasses.border}`}>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-xs flex items-center space-x-1">
                    <span>お手本文字の位置・サイズ調整</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleResetPosition}
                    className={`min-h-[44px] px-3 py-2 rounded-lg border flex items-center space-x-1 text-[11px] transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>位置リセット</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
                  <div className="space-y-0.5">
                    <SliderRow
                      label="倍率"
                      value={Math.round((traceSettings.scale ?? 1) * 100)}
                      min={Math.round(TRACE_SCALE_MIN * 100)}
                      max={Math.round(TRACE_SCALE_MAX * 100)}
                      step={5}
                      unit="%"
                      showNumberInput
                      onChange={(v) => setTraceSettings((s) => ({ ...s, scale: v / 100 }))}
                      theme={theme}
                      themeClasses={themeClasses}
                    />
                    {/* Quick Fit Presets */}
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      <button
                        type="button"
                        onClick={() => setTraceSettings((s) => ({ ...s, scale: 0.9 }))}
                        className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold transition-colors cursor-pointer ${
                          Math.abs((traceSettings.scale ?? 1) - 0.9) < 0.02
                            ? themeClasses.accentBtn
                            : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                        }`}
                        title="余白を広めに取る控えめサイズ (90%)"
                      >
                        90%
                      </button>
                      <button
                        type="button"
                        onClick={() => setTraceSettings((s) => ({ ...s, scale: 1.0 }))}
                        className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold transition-colors cursor-pointer ${
                          Math.abs((traceSettings.scale ?? 1) - 1.0) < 0.02
                            ? themeClasses.accentBtn
                            : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                        }`}
                        title="字面枠（かな78%・漢字85%）にそのまま適合する標準倍率"
                      >
                        標準100%
                      </button>
                      <button
                        type="button"
                        onClick={() => setTraceSettings((s) => ({ ...s, scale: 1.1 }))}
                        className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold transition-colors cursor-pointer ${
                          Math.abs((traceSettings.scale ?? 1) - 1.1) < 0.02
                            ? themeClasses.accentBtn
                            : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                        }`}
                        title="存在感のある大きめサイズ (110%)"
                      >
                        110%
                      </button>
                    </div>
                  </div>

                  <div className="space-y-0.5">
                    <SliderRow
                      label="X移動"
                      value={roundedOffsetX}
                      min={charOffsetXMin}
                      max={charOffsetXMax}
                      step={5}
                      unit="px"
                      showNumberInput
                      onChange={(v) => setTraceSettings((s) => ({ ...s, offsetX: v }))}
                      theme={theme}
                      themeClasses={themeClasses}
                    />
                  </div>

                  <div className="space-y-0.5">
                    <SliderRow
                      label="Y移動"
                      value={roundedOffsetY}
                      min={charOffsetYMin}
                      max={charOffsetYMax}
                      step={5}
                      unit="px"
                      showNumberInput
                      onChange={(v) => setTraceSettings((s) => ({ ...s, offsetY: v }))}
                      theme={theme}
                      themeClasses={themeClasses}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                  <div className="space-y-0.5">
                    <SliderRow
                      label="回転角度"
                      value={normalizeTraceRotation(traceSettings.rotation ?? 0)}
                      min={-180}
                      max={180}
                      step={1}
                      unit="°"
                      showNumberInput
                      onChange={(v) => setTraceSettings((s) => ({ ...s, rotation: normalizeTraceRotation(v) }))}
                      theme={theme}
                      themeClasses={themeClasses}
                    />
                  </div>

                  <div className="space-y-0.5">
                    <SliderRow
                      label="フォントサイズ"
                      value={traceSettings.fontSize ?? 1000}
                      min={200}
                      max={2000}
                      step={10}
                      showNumberInput
                      onChange={(v) => setTraceSettings((s) => ({ ...s, fontSize: v }))}
                      theme={theme}
                      themeClasses={themeClasses}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Opacity & Tint Color */}
          <div
            className={`p-3 rounded-xl border space-y-2.5 ${themeClasses.cardBg} ${themeClasses.border}`}
          >
            <SliderRow
              label="下絵の透明度 (不透明度)"
              value={Math.round((traceSettings.opacity ?? TRACE_DEFAULT_OPACITY) * 100)}
              min={5}
              max={100}
              step={5}
              unit="%"
              showNumberInput
              onChange={(v) => setTraceSettings((s) => ({ ...s, opacity: v / 100 }))}
              theme={theme}
              themeClasses={themeClasses}
            />
            <div className={`flex flex-wrap items-center justify-between gap-2 pt-1 border-t ${themeClasses.border}`}>
              <span className={`text-[11px] font-semibold ${themeClasses.textMuted}`}>
                ガイド着色 (視認性カラーフィルター)
              </span>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'none', label: '標準', swatch: 'bg-stone-400' },
                    { id: 'blue', label: '青', swatch: 'bg-sky-500' },
                    { id: 'red', label: '赤', swatch: 'bg-rose-500' },
                    { id: 'green', label: '緑', swatch: 'bg-emerald-500' },
                  ] as const
                ).map((opt) => {
                  const active = (traceSettings.tintColor ?? 'none') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTraceSettings((s) => ({ ...s, tintColor: opt.id }))}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        active
                          ? themeClasses.accentBtn
                          : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`
                      }`}
                    >
                      <span className={`w-2.5 h-2.5 rounded-full ${opt.swatch} shrink-0`} />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

      </ModalShell>

      <BundledFontsModal
        isOpen={isLicenseModalOpen}
        onClose={() => setIsLicenseModalOpen(false)}
        theme={theme}
      />
    </>
  );
};
