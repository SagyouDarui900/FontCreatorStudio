import React, { useRef, useState, useEffect } from 'react';
import {
  Image as ImageIcon,
  Type,
  Eye,
} from 'lucide-react';
import { TraceSettings } from '../types';
import { ThemeMode, getThemeClasses } from '../utils/theme';
import { BundledFontsModal } from './BundledFontsModal';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalFooter } from './modals/ModalFooter';
import { ModalShell } from './modals/ModalShell';
import { SliderRow } from './modals/SliderRow';
import { TRACE_DEFAULT_OPACITY } from './canvas/traceOptions';
import { TraceImageSection } from './trace/TraceImageSection';
import { TraceFontSection } from './trace/TraceFontSection';

const MAX_TRACE_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_TRACE_IMAGE_DIM = 2048;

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
            <TraceImageSection
              theme={theme}
              themeClasses={themeClasses}
              traceSettings={traceSettings}
              setTraceSettings={setTraceSettings}
              activeChar={activeChar}
              applyMode={applyMode}
              setApplyMode={setApplyMode}
              hasCharImage={hasCharImage}
              currentImageSrc={currentImageSrc}
              isClipboardReadSupported={isClipboardReadSupported}
              fileInputRef={fileInputRef}
              cameraInputRef={cameraInputRef}
              handleFileInputChange={handleFileInputChange}
              handlePasteClipboardImage={handlePasteClipboardImage}
              handleDeleteImage={handleDeleteImage}
              handleResetPosition={handleResetPosition}
              roundedOffsetX={roundedOffsetX}
              roundedOffsetY={roundedOffsetY}
              imageOffsetXMin={imageOffsetXMin}
              imageOffsetXMax={imageOffsetXMax}
              imageOffsetYMin={imageOffsetYMin}
              imageOffsetYMax={imageOffsetYMax}
            />
          ) : (
            /* SYSTEM FONT TRACE CONFIGURATION */
            <TraceFontSection
              theme={theme}
              themeClasses={themeClasses}
              traceSettings={traceSettings}
              setTraceSettings={setTraceSettings}
              onClearTraceTextOverride={onClearTraceTextOverride}
              activeChar={activeChar}
              textDraft={textDraft}
              setTextDraft={setTextDraft}
              isComposingTextRef={isComposingTextRef}
              onOpenLicenseModal={() => setIsLicenseModalOpen(true)}
              handleResetPosition={handleResetPosition}
              roundedOffsetX={roundedOffsetX}
              roundedOffsetY={roundedOffsetY}
              charOffsetXMin={charOffsetXMin}
              charOffsetXMax={charOffsetXMax}
              charOffsetYMin={charOffsetYMin}
              charOffsetYMax={charOffsetYMax}
            />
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
