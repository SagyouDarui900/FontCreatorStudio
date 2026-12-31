import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isGridPurposePresetActive } from '../../../utils/gridGuideHelpers';
import { createPortal } from 'react-dom';
import { X, Maximize2, Minimize2, ChevronDown, ChevronUp } from 'lucide-react';
import { CustomGuideline, GridSettings } from '../../../types';
import { getThemeClasses, ThemeMode } from '../../../utils/theme';
import { useDialogFocusTrap } from '../../modals/ModalStackFrame';
import { GRID_PURPOSE_PRESETS } from '../../toolbar/toolbarConstants';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
import { GuideGridControlsSection } from './guidesAndGrid/GuideGridControlsSection';
import {
  GuidePatternsAndDisplaySections,
  JAPANESE_GUIDE_OPTIONS,
  VERTICAL_GUIDE_OPTIONS,
} from './guidesAndGrid/GuidePatternsAndDisplaySections';
import { CustomGuidelinesSection } from './guidesAndGrid/CustomGuidelinesSection';

export { JAPANESE_GUIDE_OPTIONS, VERTICAL_GUIDE_OPTIONS };

interface GuidesAndGridModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme?: ThemeMode;
  isLight: boolean;
  gridSettings: GridSettings;
  onChangeGridSettings?: React.Dispatch<React.SetStateAction<GridSettings>>;
  upm?: number;
  isOutlineMode: boolean;
  setOutlineOnly: (val: boolean) => void;
  nodeStyle: 'full' | 'clean' | 'selected_only';
  setNodeStyle: React.Dispatch<React.SetStateAction<'full' | 'clean' | 'selected_only'>> | ((val: 'full' | 'clean' | 'selected_only') => void);
  showNodes: boolean;
  setShowNodes: React.Dispatch<React.SetStateAction<boolean>>;
  customGuidelines: CustomGuideline[];
  setCustomGuidelines: React.Dispatch<React.SetStateAction<CustomGuideline[]>> | ((val: CustomGuideline[]) => void);
  // M14: shared clear-all handler (asks for confirmation; guidelines
  // have no Undo). Returns true when the clear actually happened.
  handleClearAllGuidelines?: () => boolean | Promise<boolean>;
  lockGuidelines: boolean;
  setLockGuidelines: (val: boolean) => void;
  showCanvasToast: (msg: string) => void;
}

export const GuidesAndGridModal: React.FC<GuidesAndGridModalProps> = React.memo(({
  isOpen,
  onClose,
  theme,
  isLight,
  gridSettings,
  onChangeGridSettings,
  upm = 1000,
  isOutlineMode,
  setOutlineOnly,
  nodeStyle,
  setNodeStyle,
  showNodes,
  setShowNodes,
  customGuidelines,
  setCustomGuidelines,
  handleClearAllGuidelines,
  lockGuidelines,
  setLockGuidelines,
  showCanvasToast,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [openSections, setOpenSections] = useState<
    Record<'purpose' | 'grid' | 'japanese' | 'vertical' | 'frames' | 'render' | 'nodes' | 'custom', boolean>
  >({
    purpose: true,
    grid: true,
    japanese: false,
    vertical: false,
    frames: false,
    render: false,
    nodes: false,
    custom: false,
  });
  const toggleSection = (
    id: 'purpose' | 'grid' | 'japanese' | 'vertical' | 'frames' | 'render' | 'nodes' | 'custom'
  ) => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  useEffect(() => {
    if (!isOpen) {
      setIsFullscreen(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const handleEscapeOrClose = useCallback(() => {
    if (isFullscreen) {
      setIsFullscreen(false);
      return;
    }
    onClose();
  }, [isFullscreen, onClose]);

  useDialogFocusTrap(dialogRef, isOpen, handleEscapeOrClose);
  const themeClasses = getThemeClasses(theme || (isLight ? 'light' : 'dark'));
  const { preferences } = useUserPreferences();
  const kanjiPct = Math.round(preferences.kanjiFrameRatio * 100);
  const kanaPct = Math.round(preferences.kanaFrameRatio * 100);

  // L20b: the center axis is drawn by MetricsGuidesLayer, so it does
  // nothing while metrics are off.
  const metricsOff = gridSettings.showMetrics === false;

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`fixed inset-0 z-[60] flex flex-col justify-end sm:justify-center sm:items-center ${
        isFullscreen ? 'p-0' : 'p-0 sm:p-4'
      }`}
    >
      <div aria-hidden="true" className="fixed inset-0 bg-black/75" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="ガイド枠・方眼グリッド設定"
        data-allow-native-scroll="true"
        className={`relative z-10 flex flex-col overflow-hidden ${
          isFullscreen
            ? 'w-screen max-w-full h-[100dvh] max-h-none rounded-none border-0 shadow-none pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)]'
            : 'w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border-t sm:border max-h-[85dvh] max-sm:pl-[env(safe-area-inset-left,0px)] max-sm:pr-[env(safe-area-inset-right,0px)] max-sm:pb-[env(safe-area-inset-bottom,0px)]'
        } ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
      >
        <div
          className={`flex items-center justify-between px-4 sm:px-5 ${
            isFullscreen ? 'pt-[calc(1rem+env(safe-area-inset-top,0px))]' : 'pt-4 sm:pt-5'
          } pb-3 border-b border-stone-200 dark:border-stone-800 shrink-0`}
        >
          <div className="font-bold text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <span>ガイド枠・方眼グリッド設定</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setIsFullscreen((prev) => !prev)}
              aria-label={isFullscreen ? '全画面表示を解除' : '全画面表示'}
              title={isFullscreen ? '全画面表示を解除 (F / Esc)' : '全画面表示 (F)'}
              className="hidden sm:flex items-center justify-center p-1 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 hover:text-stone-700 dark:hover:text-stone-300 transition-colors cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-1 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 hover:text-stone-700 dark:hover:text-stone-300 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          className={`flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 sm:p-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-5 text-xs ${
            isFullscreen ? 'grid grid-cols-1 md:grid-cols-2 gap-4 content-start' : 'space-y-3.5'
          }`}
        >
          {/* Purpose Presets */}
          <div>
            <button
              type="button"
              onClick={() => toggleSection('purpose')}
              aria-expanded={openSections.purpose}
              className="sm:hidden w-full flex items-center justify-between py-2 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 font-bold text-stone-700 dark:text-stone-200 mb-1.5"
            >
              <span>用途プリセット (ワンクリック構成)</span>
              {openSections.purpose ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
            </button>
            <div className="hidden sm:flex font-bold text-stone-500 dark:text-stone-400 mb-1.5 items-center justify-between">
              <span>用途プリセット (ワンクリック構成)</span>
              <span className="text-[10px] font-normal text-stone-400">作字用途に合わせて一括切替</span>
            </div>
            <div className={`${openSections.purpose ? 'grid' : 'hidden sm:grid'} grid-cols-2 sm:grid-cols-4 gap-1.5`}>
              {GRID_PURPOSE_PRESETS.map((preset) => {
                const active = isGridPurposePresetActive(gridSettings, preset.settings);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChangeGridSettings?.((prev) => ({
                        ...prev,
                        ...preset.settings,
                      }))
                    }
                    className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                    }`}
                  >
                    <div className="font-bold text-[11px] leading-tight">{preset.label}</div>
                    <div className={`text-[9.5px] mt-0.5 truncate ${active ? 'text-emerald-100' : 'text-stone-400'}`}>
                      {preset.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <GuideGridControlsSection
            isLight={isLight}
            isOpen={openSections.grid}
            onToggle={() => toggleSection('grid')}
            gridSettings={gridSettings}
            onChangeGridSettings={onChangeGridSettings}
          />

          <GuidePatternsAndDisplaySections
            openSections={openSections}
            onToggleSection={toggleSection}
            gridSettings={gridSettings}
            onChangeGridSettings={onChangeGridSettings}
            upm={upm}
            kanjiPct={kanjiPct}
            kanaPct={kanaPct}
            metricsOff={metricsOff}
            isOutlineMode={isOutlineMode}
            setOutlineOnly={setOutlineOnly}
            nodeStyle={nodeStyle}
            setNodeStyle={setNodeStyle}
            showNodes={showNodes}
            setShowNodes={setShowNodes}
            showCanvasToast={showCanvasToast}
          />

          <CustomGuidelinesSection
            isOpen={openSections.custom}
            onToggle={() => toggleSection('custom')}
            upm={upm}
            customGuidelines={customGuidelines}
            setCustomGuidelines={setCustomGuidelines}
            handleClearAllGuidelines={handleClearAllGuidelines}
            lockGuidelines={lockGuidelines}
            setLockGuidelines={setLockGuidelines}
            showCanvasToast={showCanvasToast}
            onClose={onClose}
          />
        </div>
      </div>
    </div>,
    document.body
  );
});
