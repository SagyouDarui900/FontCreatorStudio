import React, { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Sliders,
  X,
  Download,
  SlidersHorizontal,
  Grid,
  Shapes,
  Layers,
  FileCode,
  Wand2,
  Scaling,
  Blend,
  ArrowLeftRight,
  Ruler,
  Magnet,
  Braces,
  AlignJustify,
  Languages,
  ShieldCheck,
  Eye,
  PenTool,
  Upload,
  FolderOpen,
  Save,
  Scale,
  HardDrive,
  BookOpen,
  Palette,
  FilePlus,
  BarChart3,
  ArrowRight,
  Maximize,
  Minimize,
  Settings,
  ScanLine,
  Contrast,
  Merge,
} from 'lucide-react';
import { ThemeMode, getThemePreset, getThemeClasses } from '../../utils/theme';
import { useModalContext, useExternalModalPresence } from '../../contexts/ModalContext';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { PWAInstallButton } from '../PWAInstallButton';
import { ToolMenuCard } from '../modals/ToolMenuCard';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';

interface ToolsMenuDropdownProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  menuRef: React.RefObject<HTMLDivElement | null>;
  panelRef?: React.RefObject<HTMLDivElement | null>;
  isLight: boolean;
  theme: ThemeMode;
  onOpenExportModal?: () => void;
  showMetricsDrawer?: boolean;
  onToggleMetricsDrawer?: () => void;
  showRadicals?: boolean;
  onToggleRadicals?: () => void;
  onOpenPixelStudio?: () => void;
  onOpenRadicalStudio: () => void;
  onOpenPenPresetsModal?: () => void;
  onOpenTraceModal: () => void;
  onOpenSvgModal: () => void;
  onOpenGlyphSynthesisModal?: () => void;
  onOpenBatchNormalizeModal: () => void;
  onOpenWeightInterpolationModal?: () => void;
  onOpenKerningModal?: () => void;
  onOpenQualityModal?: () => void;
  onOpenGlyphCompareModal?: () => void;
  onOpenOpenTypeFeaturesModal?: () => void;
  onOpenMojikumiStudio?: () => void;
  onOpenGridFittingModal?: () => void;
  onTriggerImportTtf: () => void;
  onTriggerLoadProjectJson: () => void;
  onSaveProjectJson: () => void;
  localSyncSupported?: boolean;
  linkedLocalFileName?: string | null;
  localFileAutoSync?: boolean;
  onToggleLocalFileAutoSync?: () => void;
  onOpenLinkedLocalFile?: () => void;
  onSaveToLocalFile?: (saveAs?: boolean) => void;
  onUnlinkLocalFile?: () => void;
  onOpenFontInfoModal: () => void;
  onOpenStorageManagerModal?: () => void;
  onOpenShortcutsModal?: () => void;
  onOpenThemeMenu: () => void;
  onStartNewProject: () => void;
  isFullscreen?: boolean;
  isZenMode?: boolean;
  onToggleFullscreen?: () => void;
  onToggleZenMode?: () => void;
}

export const ToolsMenuDropdown: React.FC<ToolsMenuDropdownProps> = ({
  isOpen,
  onToggleOpen,
  onClose,
  menuRef,
  panelRef,
  isLight,
  theme,
  onOpenExportModal,
  showMetricsDrawer,
  onToggleMetricsDrawer,
  showRadicals,
  onToggleRadicals,
  onOpenPixelStudio,
  onOpenRadicalStudio,
  onOpenPenPresetsModal,
  onOpenTraceModal,
  onOpenSvgModal,
  onOpenGlyphSynthesisModal,
  onOpenBatchNormalizeModal,
  onOpenWeightInterpolationModal,
  onOpenKerningModal,
  onOpenQualityModal,
  onOpenGlyphCompareModal,
  onOpenOpenTypeFeaturesModal,
  onOpenMojikumiStudio,
  onOpenGridFittingModal,
  onTriggerImportTtf,
  onTriggerLoadProjectJson,
  onSaveProjectJson,
  localSyncSupported = false,
  linkedLocalFileName = null,
  localFileAutoSync = false,
  onToggleLocalFileAutoSync,
  onOpenLinkedLocalFile,
  onSaveToLocalFile,
  onUnlinkLocalFile,
  onOpenFontInfoModal,
  onOpenStorageManagerModal,
  onOpenShortcutsModal,
  onOpenThemeMenu,
  onStartNewProject,
  isFullscreen = false,
  isZenMode = false,
  onToggleFullscreen,
  onToggleZenMode,
}) => {
  const { openModal } = useModalContext();
  const { preferences } = useUserPreferences();
  const isSimpleUi = preferences.uiComplexity === 'simple';
  const isDetailedUi = preferences.uiComplexity === 'detailed';
  const { isInstalled } = usePWAInstall();
  const themeClasses = getThemeClasses(theme);
  const localPanelRef = useRef<HTMLDivElement | null>(null);
  const triggerButtonRef = useRef<HTMLButtonElement | null>(null);

  useExternalModalPresence(isOpen);
  useDialogFocusTrap(localPanelRef, isOpen, onClose, {
    fallbackReturnFocusRef: triggerButtonRef,
  });

  const setCombinedPanelRef = useCallback(
    (node: HTMLDivElement | null) => {
      localPanelRef.current = node;
      if (panelRef) {
        panelRef.current = node;
      }
    },
    [panelRef]
  );

  useEffect(() => {
    return () => {
      if (panelRef) {
        panelRef.current = null;
      }
    };
  }, [panelRef]);

  const smallItemClass = `text-left px-2.5 py-2 min-h-[44px] sm:min-h-0 rounded-xl border flex items-center gap-2 h-full cursor-pointer transition-colors ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`;

  const section1TwoColCount =
    (!isSimpleUi && onOpenPixelStudio ? 1 : 0) +
    1 +
    (onOpenPenPresetsModal ? 1 : 0) +
    1;
  const section2CardCount =
    (onOpenGlyphSynthesisModal ? 1 : 0) +
    1 +
    (!isSimpleUi && onOpenWeightInterpolationModal ? 1 : 0) +
    (onOpenKerningModal ? 1 : 0) +
    1 +
    (onOpenQualityModal ? 1 : 0) +
    (onOpenGlyphCompareModal ? 1 : 0) +
    (!isSimpleUi && onOpenOpenTypeFeaturesModal ? 1 : 0) +
    (!isSimpleUi && onOpenMojikumiStudio ? 1 : 0) +
    (!isSimpleUi && onOpenGridFittingModal ? 1 : 0) +
    1 +
    (!isSimpleUi ? 1 : 0) +
    1 +
    (!isSimpleUi ? 1 : 0);

  return (
    <div className="relative shrink-0" ref={menuRef}>
      <button
        ref={triggerButtonRef}
        type="button"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label="機能メニュー"
        className={`px-1.5 min-[375px]:px-2 h-8 sm:h-7 rounded-md text-xs font-bold flex items-center gap-0.5 min-[375px]:gap-1 border shrink-0 cursor-pointer ${
          isOpen
            ? themeClasses.activeTool
            : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
        }`}
        title="機能メニュー"
      >
        <Sliders className={`w-3.5 h-3.5 shrink-0 ${isOpen ? 'text-current' : themeClasses.accentText}`} />
        <span className="font-bold leading-none">機能</span>
        <span
          className={`text-[9px] opacity-70 leading-none ${
            isOpen ? 'rotate-180' : ''
          }`}
        >
          ▾
        </span>
      </button>

      {isOpen && typeof document !== 'undefined' && createPortal(
        <>
          {/* Click-away backdrop rendered at root stacking context above drawers */}
          <div
            aria-hidden="true"
            className="fixed inset-0 z-50 bg-black/75"
            onClick={onClose}
          />
          <div
            ref={setCombinedPanelRef}
            role="dialog"
            aria-modal="true"
            aria-label="機能メニュー"
            tabIndex={-1}
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            style={{
              maxHeight: 'calc(100dvh - 56px - env(safe-area-inset-top, 0px))',
              paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))',
            }}
            className={`fixed right-[max(0.25rem,env(safe-area-inset-right,0px))] sm:right-[max(0.75rem,env(safe-area-inset-right,0px))] top-[calc(2.65rem+env(safe-area-inset-top,0px))] w-[calc(100vw-8px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px))] sm:w-[500px] md:w-[560px] max-w-[calc(100vw-16px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px))] overflow-y-auto overscroll-contain custom-scrollbar rounded-xl border p-3 sm:p-3.5 z-[51] flex flex-col gap-2.5 shadow-xl ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
          >
            {/* Menu Header */}
            <div className={`flex items-center justify-between px-0.5 pb-2 border-b ${themeClasses.border}`}>
              <div className="flex items-center space-x-2">
                <div className={`w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-bold ${themeClasses.accentBtn}`}>
                  <Sliders className="w-3.5 h-3.5" />
                </div>
                <span className="text-xs font-bold tracking-tight">機能メニュー</span>
                {isDetailedUi && (
                  <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${themeClasses.accentBadge}`}>
                    詳細表示モード
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  triggerButtonRef.current?.focus({ preventScroll: true });
                }}
                aria-label="閉じる"
                className={`min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg flex items-center justify-center cursor-pointer ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
                title="閉じる"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Primary Action: Font Export Banner */}
            <button
              onClick={() => {
                onClose();
                onOpenExportModal?.();
              }}
              className={`w-full text-left p-2.5 rounded-xl border flex items-center justify-between cursor-pointer group ${themeClasses.accentBadge} ${themeClasses.activeToolHover}`}
            >
              <div className="flex items-center space-x-2.5 min-w-0 flex-1 mr-2">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${themeClasses.accentBtn}`}>
                  <Download className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold truncate" title="フォントを出力 (OTF / TTF / WOFF2 / ZIP)">フォントを出力 (OTF / TTF / WOFF2 / ZIP)</div>
                  <div className="text-[10.5px] opacity-80 jp-wrap leading-tight">
                    インストール用・ダウンロード用フォントファイルの書き出し
                  </div>
                </div>
              </div>
              <span className={`text-xs font-bold pr-1 shrink-0 inline-flex items-center gap-1 ${themeClasses.accentText}`}>
                <span>出力</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </span>
            </button>

            {/* Mobile & Tablet Drawer Triggers (< lg) */}
            {(onToggleMetricsDrawer || onToggleRadicals) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 lg:hidden">
                {onToggleMetricsDrawer && (
                  <button
                    onClick={() => {
                      onToggleMetricsDrawer();
                      onClose();
                    }}
                    className={`w-full p-2 rounded-xl border text-left flex items-center justify-between cursor-pointer ${
                      showMetricsDrawer
                        ? themeClasses.activeTool
                        : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
                    }`}
                  >
                    <div className="flex items-center space-x-2 min-w-0 flex-1 mr-2">
                      <SlidersHorizontal
                        className={`w-4 h-4 shrink-0 ${
                          showMetricsDrawer ? 'text-current' : themeClasses.accentText
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold truncate" title="メトリクスパネル">メトリクスパネル</div>
                        <div
                          className={`text-[11px] jp-wrap leading-tight ${
                            showMetricsDrawer ? 'text-current opacity-90' : themeClasses.textMuted
                          }`}
                        >
                          {showMetricsDrawer ? '表示中 (タップで閉じる)' : '文字枠・送り幅の調整'}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold shrink-0 inline-flex items-center gap-1 ${
                        showMetricsDrawer ? 'text-current' : themeClasses.accentText
                      }`}
                    >
                      {showMetricsDrawer ? (
                        '閉じる'
                      ) : (
                        <>
                          <span>開く</span>
                          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                        </>
                      )}
                    </span>
                  </button>
                )}
                {onToggleRadicals && (
                  <button
                    onClick={() => {
                      onToggleRadicals();
                      onClose();
                    }}
                    className={`w-full p-2 rounded-xl border text-left flex items-center justify-between cursor-pointer ${
                      showRadicals
                        ? themeClasses.activeTool
                        : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
                    }`}
                  >
                    <div className="flex items-center space-x-2 min-w-0 flex-1 mr-2">
                      <Layers
                        className={`w-4 h-4 shrink-0 ${
                          showRadicals ? 'text-current' : themeClasses.accentText
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold truncate" title="部首パレット">部首パレット</div>
                        <div
                          className={`text-[11px] jp-wrap leading-tight ${
                            showRadicals ? 'text-current opacity-90' : themeClasses.textMuted
                          }`}
                        >
                          {showRadicals ? '表示中 (タップで閉じる)' : '康熙214部首・パーツ挿入'}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold shrink-0 inline-flex items-center gap-1 ${
                        showRadicals ? 'text-current' : themeClasses.accentText
                      }`}
                    >
                      {showRadicals ? (
                        '閉じる'
                      ) : (
                        <>
                          <span>開く</span>
                          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                        </>
                      )}
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Section 1: 作字・編集ツール */}
            <div>
              <div className={`px-0.5 pb-1.5 text-[11px] font-bold tracking-wider ${themeClasses.textMuted}`}>
                作字・編集ツール
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {/* Pixel Font */}
                {!isSimpleUi && onOpenPixelStudio && (
                  <ToolMenuCard
                    icon={<Grid className="w-4 h-4" />}
                    title="ピクセルフォント"
                    description="ドット絵形式の作字・グリッド編集"
                    onClick={() => {
                      onOpenPixelStudio();
                      onClose();
                    }}
                    theme={theme}
                    themeClasses={themeClasses}
                  />
                )}

                {/* Radical / Parts Studio */}
                <ToolMenuCard
                  icon={<Shapes className="w-4 h-4" />}
                  title="部首スタジオ"
                  description="カスタム部首・パーツの作成・編集"
                  onClick={() => {
                    onOpenRadicalStudio();
                    onClose();
                  }}
                  theme={theme}
                  themeClasses={themeClasses}
                />

                {/* Custom Pen Creation */}
                {onOpenPenPresetsModal && (
                  <ToolMenuCard
                    icon={<PenTool className="w-4 h-4" />}
                    title="カスタムペン"
                    description="筆先形状・入り抜き・筆圧設定"
                    onClick={() => {
                      onOpenPenPresetsModal();
                      onClose();
                    }}
                    theme={theme}
                    themeClasses={themeClasses}
                  />
                )}

                {/* Image / Photo Trace */}
                <ToolMenuCard
                  icon={<Layers className="w-4 h-4" />}
                  title="下絵トレース"
                  description="手書きノートや画像からの輪郭抽出"
                  onClick={() => {
                    onOpenTraceModal();
                    onClose();
                  }}
                  span={section1TwoColCount % 2 === 1 ? 2 : 1}
                  theme={theme}
                  themeClasses={themeClasses}
                />

                {/* SVG Vectorizer Import */}
                <ToolMenuCard
                  icon={<FileCode className="w-4 h-4" />}
                  title="SVGインポート & 画像ベクター化"
                  description="SVGパス取り込み・画像のベクター変換"
                  onClick={() => {
                    onOpenSvgModal();
                    onClose();
                  }}
                  span={2}
                  theme={theme}
                  themeClasses={themeClasses}
                />

                {/* Handwriting Sheet Export & Batch Scan Import */}
                <ToolMenuCard
                  icon={<ScanLine className="w-4 h-4" />}
                  title="手書きシート出力 & 一括取込"
                  description="A4原稿を印刷しスキャンから一括切り出し"
                  onClick={() => {
                    openModal('handwritingSheet');
                    onClose();
                  }}
                  span={2}
                  theme={theme}
                  themeClasses={themeClasses}
                />
              </div>
            </div>

            {/* Section 2: 自動化・フォント調整 */}
            <div className={`pt-2 border-t ${themeClasses.border}`}>
              <div className={`px-0.5 pb-1.5 text-[11px] font-bold tracking-wider ${themeClasses.textMuted}`}>
                自動化・フォント調整
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {/* 1. 自動化・一括生成 (theme accent / emerald) */}
                {onOpenGlyphSynthesisModal && (
                  <ToolMenuCard
                    icon={<Wand2 className="w-4 h-4" />}
                    title="濁点・小書き合成"
                    description="清音から濁音・促音・拗音を一括生成"
                    onClick={() => {
                      onOpenGlyphSynthesisModal();
                      onClose();
                    }}
                    accent="emerald"
                    theme={theme}
                    themeClasses={themeClasses}
                  />
                )}

                <ToolMenuCard
                  icon={<Scaling className="w-4 h-4" />}
                  title="サイズ・太さ統一"
                  description="字面枠や線の太さの一括正規化"
                  onClick={() => {
                    onOpenBatchNormalizeModal();
                    onClose();
                  }}
                  accent="emerald"
                  theme={theme}
                  themeClasses={themeClasses}
                />

                {!isSimpleUi && onOpenWeightInterpolationModal && (
                  <ToolMenuCard
                    icon={<Blend className="w-4 h-4" />}
                    title="ウェイト補間 & ファミリー生成"
                    description="太さの異なるファミリー書体を生成"
                    onClick={() => {
                      onOpenWeightInterpolationModal();
                      onClose();
                    }}
                    accent="emerald"
                    theme={theme}
                    themeClasses={themeClasses}
                  />
                )}

                {!isSimpleUi && (
                  <ToolMenuCard
                    icon={<Merge className="w-4 h-4" />}
                    title="合成フォント作成"
                    description="外部フォントから不足文字範囲を補完・統合"
                    onClick={() => {
                      openModal('fontMerge');
                      onClose();
                    }}
                    accent="emerald"
                    theme={theme}
                    themeClasses={themeClasses}
                  />
                )}

                {/* 2. 余白・座標・整列 (sky) */}
                {onOpenKerningModal && (
                  <ToolMenuCard
                    icon={<ArrowLeftRight className="w-4 h-4" />}
                    title="カーニング & 余白調整"
                    description="文字ペアの間隔・余白設定"
                    onClick={() => {
                      onOpenKerningModal();
                      onClose();
                    }}
                    accent="sky"
                    theme={theme}
                    themeClasses={themeClasses}
                  />
                )}

                <ToolMenuCard
                  icon={<Ruler className="w-4 h-4" />}
                  title="ライブメトリクス調整"
                  description="組版プレビューしながら余白を調整"
                  onClick={() => {
                    openModal('metricsWindow');
                    onClose();
                  }}
                  accent="sky"
                  theme={theme}
                  themeClasses={themeClasses}
                />

                {!isSimpleUi && onOpenGridFittingModal && (
                  <ToolMenuCard
                    icon={<Magnet className="w-4 h-4" />}
                    title="グリッド整列 & ヒンティング"
                    description="低解像度向けの自動ヒンティング"
                    onClick={() => {
                      onOpenGridFittingModal();
                      onClose();
                    }}
                    accent="sky"
                    theme={theme}
                    themeClasses={themeClasses}
                  />
                )}

                {/* 3. 高度組版・文字仕様 (violet) */}
                {!isSimpleUi && onOpenOpenTypeFeaturesModal && (
                  <ToolMenuCard
                    icon={<Braces className="w-4 h-4" />}
                    title={isDetailedUi ? '縦書き・合字 (OpenType) [詳細]' : '縦書き・合字 (OpenType)'}
                    description="縦書き字形・合字のOpenType設定"
                    onClick={() => {
                      onOpenOpenTypeFeaturesModal();
                      onClose();
                    }}
                    accent="violet"
                    theme={theme}
                    themeClasses={themeClasses}
                  />
                )}

                {!isSimpleUi && onOpenMojikumiStudio && (
                  <ToolMenuCard
                    icon={<AlignJustify className="w-4 h-4" />}
                    title={isDetailedUi ? '文字組み・組版スタジオ [詳細]' : '文字組み・組版スタジオ'}
                    description="ベタ/ツメ/アケ比較・アキ量・禁則"
                    onClick={() => {
                      onOpenMojikumiStudio();
                      onClose();
                    }}
                    accent="violet"
                    theme={theme}
                    themeClasses={themeClasses}
                  />
                )}

                {!isSimpleUi && (
                  <ToolMenuCard
                    icon={<Languages className="w-4 h-4" />}
                    title={isDetailedUi ? 'IVS 異体字管理 [拡張]' : 'IVS 異体字管理'}
                    description="辻・葛・辺などの異体字セレクタ"
                    onClick={() => {
                      openModal('ivsManager');
                      onClose();
                    }}
                    accent="violet"
                    theme={theme}
                    themeClasses={themeClasses}
                  />
                )}

                {/* 4. 検証・比較・進捗 (amber) */}
                {onOpenQualityModal && (
                  <ToolMenuCard
                    icon={<ShieldCheck className="w-4 h-4" />}
                    title="品質チェック・診断"
                    description="重複ノード・極点・パス交差の検査"
                    onClick={() => {
                      onOpenQualityModal();
                      onClose();
                    }}
                    accent="amber"
                    theme={theme}
                    themeClasses={themeClasses}
                  />
                )}

                {onOpenGlyphCompareModal && (
                  <ToolMenuCard
                    icon={<Eye className="w-4 h-4" />}
                    title="グリフ比較"
                    description="複数文字の重ね合わせバランス確認"
                    onClick={() => {
                      onOpenGlyphCompareModal();
                      onClose();
                    }}
                    accent="amber"
                    theme={theme}
                    themeClasses={themeClasses}
                  />
                )}

                <ToolMenuCard
                  icon={<Contrast className="w-4 h-4" />}
                  title="黒みバランス診断"
                  description="文字種ごとの濃淡・太さの偏りを検出補正"
                  onClick={() => {
                    openModal('inkDensity');
                    onClose();
                  }}
                  accent="amber"
                  theme={theme}
                  themeClasses={themeClasses}
                />

                <ToolMenuCard
                  icon={<BarChart3 className="w-4 h-4" />}
                  title="JIS規格・制作進捗"
                  description="常用・JIS漢字の作字進捗を確認"
                  onClick={() => {
                    openModal('jisProgress');
                    onClose();
                  }}
                  span={section2CardCount % 2 === 1 ? 2 : 1}
                  accent="amber"
                  theme={theme}
                  themeClasses={themeClasses}
                />
              </div>
            </div>

            {/* Section 3: ファイル・設定 */}
            <div className={`pt-2 border-t ${themeClasses.border}`}>
              <div className={`px-0.5 pb-1.5 text-[11px] font-bold tracking-wider ${themeClasses.textMuted}`}>
                ファイル・設定
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onTriggerImportTtf();
                    onClose();
                  }}
                  className={smallItemClass}
                >
                  <Upload className={`w-3.5 h-3.5 shrink-0 ${themeClasses.textMuted}`} />
                  <span className="text-xs font-medium truncate" title="フォント読込 (.ttf/.otf/.woff/.woff2/.ttc)">フォント読込 (.ttf/.otf/.woff/.woff2/.ttc)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onTriggerLoadProjectJson();
                    onClose();
                  }}
                  className={smallItemClass}
                >
                  <FolderOpen className={`w-3.5 h-3.5 shrink-0 ${themeClasses.textMuted}`} />
                  <span className="text-xs font-medium truncate" title="セーブ読込 (.fontproj.json)">セーブ読込 (.fontproj.json)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSaveProjectJson();
                    onClose();
                  }}
                  className={smallItemClass}
                >
                  <Save className={`w-3.5 h-3.5 shrink-0 ${themeClasses.textMuted}`} />
                  <span className="text-xs font-medium truncate" title="セーブ保存 (.fontproj.json)">セーブ保存 (.fontproj.json)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onOpenFontInfoModal();
                    onClose();
                  }}
                  className={smallItemClass}
                >
                  <Scale className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                  <span className="text-xs font-medium truncate" title="フォント情報・設定">フォント情報・設定</span>
                </button>

                {localSyncSupported && onSaveToLocalFile && (
                  <div className={`sm:col-span-2 p-2.5 rounded-xl border space-y-1.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold truncate">
                        {linkedLocalFileName
                          ? `ローカル連携中: ${linkedLocalFileName}`
                          : 'ローカル直接保存（上書き同期）'}
                      </span>
                      {linkedLocalFileName && onUnlinkLocalFile && (
                        <button
                          type="button"
                          onClick={onUnlinkLocalFile}
                          className="text-[10.5px] font-bold text-rose-500 hover:underline shrink-0 cursor-pointer"
                        >
                          連携解除
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {onOpenLinkedLocalFile && (
                        <button
                          type="button"
                          onClick={() => {
                            void onOpenLinkedLocalFile();
                            onClose();
                          }}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                        >
                          連携して開く
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          void onSaveToLocalFile(false);
                          onClose();
                        }}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${themeClasses.accentBadge}`}
                      >
                        {linkedLocalFileName ? 'ローカルへ上書き保存' : '保存先を指定して連携'}
                      </button>
                      {linkedLocalFileName && (
                        <button
                          type="button"
                          onClick={() => {
                            void onSaveToLocalFile(true);
                            onClose();
                          }}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                        >
                          別名で保存
                        </button>
                      )}
                      {linkedLocalFileName && onToggleLocalFileAutoSync && (
                        <label className="flex items-center gap-1 text-[11px] cursor-pointer select-none ml-auto">
                          <input
                            type="checkbox"
                            checked={localFileAutoSync}
                            onChange={onToggleLocalFileAutoSync}
                            className="rounded accent-emerald-600 w-3.5 h-3.5"
                          />
                          <span>自動同期</span>
                        </label>
                      )}
                    </div>
                  </div>
                )}

                {onOpenStorageManagerModal && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenStorageManagerModal();
                      onClose();
                    }}
                    className={`${smallItemClass} sm:col-span-2`}
                  >
                    <HardDrive className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-medium truncate" title="保存・バックアップ管理">保存・バックアップ管理</div>
                      <div className={`text-[11px] truncate ${themeClasses.textMuted}`} title="ストレージ容量・履歴スナップショット">
                        ストレージ容量・履歴スナップショット
                      </div>
                    </div>
                  </button>
                )}

                {onOpenShortcutsModal && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenShortcutsModal();
                      onClose();
                    }}
                    className={`${smallItemClass} sm:col-span-2`}
                  >
                    <BookOpen className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                    <span className="text-xs font-medium truncate" title="操作ガイド・ショートカット">操作ガイド・ショートカット</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    openModal('preferences');
                    onClose();
                  }}
                  className={`${smallItemClass} sm:col-span-2`}
                >
                  <Settings className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium truncate" title="環境設定・カスタマイズ">環境設定・カスタマイズ</div>
                    <div className={`text-[11px] truncate ${themeClasses.textMuted}`}>
                      UI配置・キー割当・アンカーサイズ・マイセット
                    </div>
                  </div>
                </button>

                {/* Theme switcher option for mobile & accessibility */}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenThemeMenu();
                  }}
                  className={`${smallItemClass} sm:col-span-2`}
                >
                  <Palette className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium truncate" title="カラーテーマ・目の保護">カラーテーマ・目の保護</div>
                    <div className={`text-[11px] truncate ${themeClasses.textMuted}`} title={`現在のテーマ: ${getThemePreset(theme).name}`}>
                      現在のテーマ: {getThemePreset(theme).name}
                    </div>
                  </div>
                </button>
                {/* PWA install entry (the header install button is hidden below xl) */}
                {!isInstalled && (
                  <div className="sm:col-span-2">
                    <PWAInstallButton
                      isLight={isLight}
                      theme={theme}
                      variant="menuRow"
                      onAfterTrigger={onClose}
                    />
                  </div>
                )}
                {(onToggleFullscreen || (isZenMode && onToggleZenMode)) && (() => {
                  const canExitNativeFullscreen = Boolean(isFullscreen && onToggleFullscreen);
                  const canExitZenMode = Boolean(!isFullscreen && isZenMode && onToggleZenMode);
                  const showMinimizeIcon = canExitNativeFullscreen || canExitZenMode;
                  const label = canExitNativeFullscreen
                    ? '全画面表示を解除 (Esc)'
                    : canExitZenMode
                    ? '全面表示を解除 (F)'
                    : '全画面表示に切り替え';

                  return (
                    <button
                      type="button"
                      onClick={() => {
                        if (canExitNativeFullscreen) {
                          onToggleFullscreen?.();
                        } else if (canExitZenMode) {
                          onToggleZenMode?.();
                        } else {
                          onToggleFullscreen?.();
                        }
                        onClose();
                      }}
                      className={`${smallItemClass} sm:col-span-2`}
                    >
                      {showMinimizeIcon ? (
                        <Minimize className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                      ) : (
                        <Maximize className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                      )}
                      <span className="text-xs font-medium truncate" title={label}>
                        {label}
                      </span>
                    </button>
                  );
                })()}
              </div>
            </div>

            {/* Reset / New Project */}
            <div className={`pt-2 border-t ${themeClasses.border}`}>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartNewProject();
                }}
                className={`w-full min-h-[44px] sm:min-h-0 text-left px-2.5 py-1.5 text-xs rounded-xl flex items-center space-x-2 font-medium cursor-pointer transition-colors ${
                  isLight
                    ? 'hover:bg-rose-50 text-rose-600'
                    : 'hover:bg-rose-950/40 text-rose-400'
                }`}
              >
                <FilePlus className="w-3.5 h-3.5 shrink-0" />
                <span>新規プロジェクト作成</span>
              </button>
            </div>
          </div>
        </>,
        document.body
      )}
    </div>
  );
};
