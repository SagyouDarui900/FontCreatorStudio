import React, { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Sliders,
  X,
  Download,
  FilePlus,
  ArrowRight,
} from 'lucide-react';
import { ThemeMode, getThemeClasses } from '../../utils/theme';
import { useModalContext, useExternalModalPresence } from '../../contexts/ModalContext';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';
import { ToolsMenuMainSections } from './toolsMenu/ToolsMenuMainSections';
import { ToolsMenuFileSection } from './toolsMenu/ToolsMenuFileSection';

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

            <ToolsMenuMainSections
              theme={theme}
              themeClasses={themeClasses}
              isSimpleUi={isSimpleUi}
              isDetailedUi={isDetailedUi}
              onClose={onClose}
              openModal={openModal}
              showMetricsDrawer={showMetricsDrawer}
              onToggleMetricsDrawer={onToggleMetricsDrawer}
              showRadicals={showRadicals}
              onToggleRadicals={onToggleRadicals}
              onOpenPixelStudio={onOpenPixelStudio}
              onOpenRadicalStudio={onOpenRadicalStudio}
              onOpenPenPresetsModal={onOpenPenPresetsModal}
              onOpenTraceModal={onOpenTraceModal}
              onOpenSvgModal={onOpenSvgModal}
              onOpenGlyphSynthesisModal={onOpenGlyphSynthesisModal}
              onOpenBatchNormalizeModal={onOpenBatchNormalizeModal}
              onOpenWeightInterpolationModal={onOpenWeightInterpolationModal}
              onOpenKerningModal={onOpenKerningModal}
              onOpenQualityModal={onOpenQualityModal}
              onOpenGlyphCompareModal={onOpenGlyphCompareModal}
              onOpenOpenTypeFeaturesModal={onOpenOpenTypeFeaturesModal}
              onOpenMojikumiStudio={onOpenMojikumiStudio}
              onOpenGridFittingModal={onOpenGridFittingModal}
              section1TwoColCount={section1TwoColCount}
              section2CardCount={section2CardCount}
            />

            <ToolsMenuFileSection
              isLight={isLight}
              theme={theme}
              themeClasses={themeClasses}
              smallItemClass={smallItemClass}
              isInstalled={isInstalled}
              onClose={onClose}
              openModal={openModal}
              onTriggerImportTtf={onTriggerImportTtf}
              onTriggerLoadProjectJson={onTriggerLoadProjectJson}
              onSaveProjectJson={onSaveProjectJson}
              localSyncSupported={localSyncSupported}
              linkedLocalFileName={linkedLocalFileName}
              localFileAutoSync={localFileAutoSync}
              onToggleLocalFileAutoSync={onToggleLocalFileAutoSync}
              onOpenLinkedLocalFile={onOpenLinkedLocalFile}
              onSaveToLocalFile={onSaveToLocalFile}
              onUnlinkLocalFile={onUnlinkLocalFile}
              onOpenFontInfoModal={onOpenFontInfoModal}
              onOpenStorageManagerModal={onOpenStorageManagerModal}
              onOpenShortcutsModal={onOpenShortcutsModal}
              onOpenThemeMenu={onOpenThemeMenu}
              isFullscreen={isFullscreen}
              isZenMode={isZenMode}
              onToggleFullscreen={onToggleFullscreen}
              onToggleZenMode={onToggleZenMode}
            />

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
