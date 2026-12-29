import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_GRID_OPACITY, DEFAULT_GRID_SIZE } from '../../../utils/gridDefaults';
import {
  MAX_CUSTOM_GUIDELINES,
  clampCustomGuidePosition,
  isGridPurposePresetActive,
  stepGridSize,
} from '../../../utils/gridGuideHelpers';
import { generateId } from '../../../utils/path';
import { createPortal } from 'react-dom';
import {
  X,
  Square,
  Trash2,
  Maximize2,
  Minimize2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { CustomGuideline, GridSettings, JapaneseGuidePattern, VerticalGuidePattern } from '../../../types';
import { getThemeClasses, ThemeMode } from '../../../utils/theme';
import { requestConfirm } from '../../modals/ConfirmDialog';
import { useDialogFocusTrap } from '../../modals/ModalStackFrame';
import { GRID_PURPOSE_PRESETS } from '../../toolbar/toolbarConstants';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';

export const JAPANESE_GUIDE_OPTIONS: { id: JapaneseGuidePattern; label: string; sub: string }[] = [
  { id: 'none', label: 'なし', sub: '非表示' },
  { id: 'cross', label: '十字格', sub: '中心' },
  { id: 'tian', label: '田字格', sub: '4象限' },
  { id: 'jiugong', label: '九宮格', sub: '3×3分割' },
  { id: 'sixteen', label: '十六宮格', sub: '4×4分割' },
  { id: 'mi', label: '米字格', sub: '対角線' },
];

export const VERTICAL_GUIDE_OPTIONS: { id: VerticalGuidePattern; label: string; sub: string }[] = [
  { id: 'none', label: 'なし', sub: 'OFF' },
  { id: 'center', label: '左右中心', sub: '' },
  { id: 'thirds', label: '3分割', sub: '偏・中・旁' },
  { id: 'quarters', label: '4分割', sub: '1/4, 1/2, 3/4' },
  { id: 'eighths', label: '8分割', sub: '精密配置' },
];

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

  // M4: draft grid-size input, committed on blur/Enter like
  // DesktopGridMenuPopover (typing "25" must not clamp "2" to 5 mid-typing).
  const [draftGridSize, setDraftGridSize] = useState<string>(
    String(gridSettings.gridSize || DEFAULT_GRID_SIZE)
  );
  useEffect(() => {
    setDraftGridSize(String(gridSettings.gridSize || DEFAULT_GRID_SIZE));
  }, [gridSettings.gridSize]);
  const commitDraftGridSize = () => {
    const parsed = parseInt(draftGridSize, 10);
    if (isNaN(parsed)) {
      setDraftGridSize(String(gridSettings.gridSize || DEFAULT_GRID_SIZE));
      return;
    }
    const clamped = Math.max(5, Math.min(250, parsed));
    setDraftGridSize(String(clamped));
    onChangeGridSettings?.((prev) => ({ ...prev, gridSize: clamped }));
  };

  // L2: numeric custom-guide entry.
  const [newGuideOrientation, setNewGuideOrientation] = useState<'h' | 'v'>('h');
  const [newGuidePosition, setNewGuidePosition] = useState<string>('');
  const handleAddNumericGuide = () => {
    const parsed = parseInt(newGuidePosition, 10);
    if (isNaN(parsed)) {
      showCanvasToast('ガイドの位置を数値で入力してください');
      return;
    }
    if (customGuidelines.length >= MAX_CUSTOM_GUIDELINES) {
      showCanvasToast(`カスタムガイド線は最大${MAX_CUSTOM_GUIDELINES}本までです`);
      return;
    }
    const position = clampCustomGuidePosition(parsed, upm);
    const newGuide: CustomGuideline = {
      id: generateId(),
      type: newGuideOrientation,
      position,
    };
    setCustomGuidelines([...customGuidelines, newGuide]);
    setNewGuidePosition('');
    showCanvasToast(
      newGuideOrientation === 'h'
        ? `水平ガイド線を追加しました (Y: ${position})`
        : `垂直ガイド線を追加しました (X: ${position})`
    );
  };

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

          {/* Square Grid & Snapping with Intuitive Slider */}
          <div
            className={`p-3 rounded-xl border transition-colors ${
              gridSettings.showGrid
                ? isLight
                  ? 'bg-emerald-50/70 border-emerald-300'
                  : 'bg-emerald-950/30 border-emerald-800/80'
                : isLight
                ? 'bg-stone-50/80 border-stone-200'
                : 'bg-stone-900/40 border-stone-800'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <button
                type="button"
                onClick={() => toggleSection('grid')}
                aria-expanded={openSections.grid}
                className="sm:hidden flex-1 flex items-center justify-between text-left font-bold text-stone-800 dark:text-stone-100 text-[12.5px] py-0.5"
              >
                <span>方眼グリッド & 吸着</span>
                {openSections.grid ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
              </button>
              <div className="hidden sm:flex font-bold text-stone-800 dark:text-stone-100 items-center gap-1.5 text-[12.5px]">
                <span>方眼グリッド & 吸着</span>
              </div>
              {/* Shortcut Info Badge */}
              <div
                className="hidden sm:flex items-center gap-1 text-[10px] text-stone-600 dark:text-stone-300 bg-white/80 dark:bg-stone-800/80 px-2 py-0.5 rounded-md border border-stone-200 dark:border-stone-700"
                title="キーボードショートカット: Gキーで表示切替"
              >
                <kbd className="font-mono font-bold bg-stone-200 dark:bg-stone-700 px-1 rounded text-[9px]">G</kbd>
                <span>表示切替</span>
              </div>
            </div>

            <div className={openSections.grid ? 'block' : 'hidden sm:block'}>

            {/* Toggles: Grid Line & Snap */}
            <div className="grid grid-cols-2 gap-2 mb-2.5">
              <button
                type="button"
                aria-pressed={Boolean(gridSettings.showGrid)}
                onClick={() =>
                  onChangeGridSettings?.((prev) => ({
                    ...prev,
                    showGrid: !prev.showGrid,
                  }))
                }
                className={`py-2 px-2.5 rounded-lg border font-bold flex items-center justify-between transition-colors ${
                  gridSettings.showGrid
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white dark:bg-stone-850 border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span>方眼線を表示</span>
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/20 font-mono font-bold">
                  {gridSettings.showGrid ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                aria-pressed={Boolean(gridSettings.snapToGrid)}
                onClick={() =>
                  onChangeGridSettings?.((prev) => ({
                    ...prev,
                    snapToGrid: !prev.snapToGrid,
                  }))
                }
                className={`py-2 px-2.5 rounded-lg border font-bold flex items-center justify-between transition-colors ${
                  gridSettings.snapToGrid
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white dark:bg-stone-850 border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span>グリッド吸着</span>
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/20 font-mono font-bold">
                  {gridSettings.snapToGrid ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>

            {/* L8: guide snap toggle (was missing from this modal). */}
            <button
              type="button"
              aria-pressed={gridSettings.snapToGuides === true}
              onClick={() =>
                onChangeGridSettings?.((prev) => ({
                  ...prev,
                  snapToGuides: prev.snapToGuides !== true,
                }))
              }
              className={`w-full py-2 px-2.5 rounded-lg border font-bold flex items-center justify-between transition-colors mb-2 ${
                gridSettings.snapToGuides === true
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white dark:bg-stone-850 border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300'
              }`}
              title="ルーラーから引いたガイド線などへの吸着。方眼への吸着を切ってもガイド線には吸着します"
            >
              <span>ガイド線に吸着</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/20 font-mono font-bold">
                {gridSettings.snapToGuides === true ? 'ON' : 'OFF'}
              </span>
            </button>

            {/* L20b: metrics / ruler display toggles (previously only in the
                header toolbar and the mobile sheet). */}
            <div className="grid grid-cols-2 gap-2 mb-2.5">
              <button
                type="button"
                aria-pressed={gridSettings.showMetrics !== false}
                onClick={() =>
                  onChangeGridSettings?.((prev) => ({
                    ...prev,
                    showMetrics: prev.showMetrics === false ? true : false,
                  }))
                }
                className={`py-2 px-2.5 rounded-lg border font-bold flex items-center justify-between transition-colors ${
                  gridSettings.showMetrics !== false
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white dark:bg-stone-850 border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300'
                }`}
              >
                <span>メトリクス表示</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/20 font-mono font-bold">
                  {gridSettings.showMetrics !== false ? 'ON' : 'OFF'}
                </span>
              </button>
              <button
                type="button"
                aria-pressed={gridSettings.showRulers !== false}
                onClick={() =>
                  onChangeGridSettings?.((prev) => ({
                    ...prev,
                    showRulers: prev.showRulers === false ? true : false,
                  }))
                }
                className={`py-2 px-2.5 rounded-lg border font-bold flex items-center justify-between transition-colors ${
                  gridSettings.showRulers !== false
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white dark:bg-stone-850 border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300'
                }`}
              >
                <span>目盛定規</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/20 font-mono font-bold">
                  {gridSettings.showRulers !== false ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>

            {/* Intuitive Grid Size Slider & Direct Input Controls */}
            <div className="space-y-2 p-2.5 rounded-lg bg-white/90 dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[11px] text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                  <span>グリッドサイズ (間隔)</span>
                  {!gridSettings.showGrid && (
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 font-normal">
                      (グリッドONで反映)
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeGridSettings?.((prev) => ({
                        ...prev,
                        gridSize: stepGridSize(prev.gridSize || DEFAULT_GRID_SIZE, 'down'),
                      }))
                    }
                    className="w-6 h-6 rounded flex items-center justify-center border border-stone-300 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-800 text-xs font-bold transition-colors select-none"
                    title="サイズ縮小 (-)"
                  >
                    -
                  </button>
                  <div className="flex items-center bg-stone-100 dark:bg-stone-800 rounded px-1.5 py-0.5 border border-stone-300 dark:border-stone-700">
                    <input
                      type="number"
                      min="5"
                      max="250"
                      value={draftGridSize}
                      onChange={(e) => {
                        setDraftGridSize(e.target.value);
                        const val = parseInt(e.target.value, 10);
                        if (!isNaN(val) && val >= 5 && val <= 250) {
                          onChangeGridSettings?.((prev) => ({
                            ...prev,
                            gridSize: val,
                          }));
                        }
                      }}
                      onBlur={commitDraftGridSize}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          commitDraftGridSize();
                          e.currentTarget.blur();
                        }
                      }}
                      className="w-14 sm:w-12 min-w-[3rem] bg-transparent text-center font-mono font-bold text-emerald-700 dark:text-emerald-300 text-xs focus:outline-hidden"
                    />
                    <span className="text-[10px] font-mono text-stone-500 font-bold">unit</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeGridSettings?.((prev) => ({
                        ...prev,
                        gridSize: stepGridSize(prev.gridSize || DEFAULT_GRID_SIZE, 'up'),
                      }))
                    }
                    className="w-6 h-6 rounded flex items-center justify-center border border-stone-300 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-800 text-xs font-bold transition-colors select-none"
                    title="サイズ拡大 (+)"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Range Slider */}
              <div className="flex items-center gap-2 pt-0.5">
                <span className="text-[10px] font-mono text-stone-400 font-bold">5 unit</span>
                <input
                  type="range"
                  min="5"
                  max="250"
                  step="5"
                  value={gridSettings.gridSize || DEFAULT_GRID_SIZE}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    onChangeGridSettings?.((prev) => ({
                      ...prev,
                      gridSize: val,
                    }));
                  }}
                  className="flex-1 h-2 bg-stone-200 dark:bg-stone-700 rounded-lg appearance-none cursor-pointer accent-emerald-600 focus:outline-hidden touch-pan-x"
                  title={`グリッドサイズ: ${gridSettings.gridSize || DEFAULT_GRID_SIZE} unit`}
                />
                <span className="text-[10px] font-mono text-stone-400 font-bold">250 unit</span>
              </div>

              {/* Quick Presets */}
              <div className="flex items-center gap-1 pt-1 overflow-x-auto no-scrollbar">
                <span className="text-[10px] text-stone-500 dark:text-stone-400 font-bold shrink-0 mr-0.5">プリセット:</span>
                {[
                  { label: '25 unit (細)', size: 25 },
                  { label: '50 unit (標準)', size: 50 },
                  { label: '100 unit', size: 100 },
                  { label: '128 unit (2進)', size: 128 },
                  { label: '250 unit (粗)', size: 250 },
                ].map((preset) => (
                  <button
                    key={preset.size}
                    type="button"
                    aria-pressed={(gridSettings.gridSize || DEFAULT_GRID_SIZE) === preset.size}
                    onClick={() =>
                      onChangeGridSettings?.((prev) => ({
                        ...prev,
                        gridSize: preset.size,
                      }))
                    }
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border transition-colors shrink-0 ${
                      (gridSettings.gridSize || DEFAULT_GRID_SIZE) === preset.size
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-stone-100 dark:bg-stone-800 border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Grid & Guide Lines Opacity / Darkness Slider */}
            <div className="pt-2 border-t border-stone-200/80 dark:border-stone-800/80">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold text-stone-600 dark:text-stone-300">
                  グリッド・ガイド線の濃さ (透明度)
                </span>
                <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  {gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY}%
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-stone-400 font-bold">10%</span>
                <input
                  type="range"
                  min="10"
                  max="100"
                  step="5"
                  value={gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    onChangeGridSettings?.((prev) => ({
                      ...prev,
                      gridOpacity: val,
                    }));
                  }}
                  className="flex-1 h-1.5 bg-stone-200 dark:bg-stone-700 rounded-lg appearance-none cursor-pointer accent-emerald-600 focus:outline-hidden touch-pan-x"
                />
                <span className="text-[10px] text-stone-400 font-bold">100%</span>
              </div>
              {/* Opacity Presets */}
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                {[
                  { label: '極薄 (15%)', val: 15 },
                  { label: '淡め (25%)', val: 25 },
                  { label: '標準 (30%)', val: 30 },
                  { label: 'くっきり (60%)', val: 60 },
                  { label: '濃いめ (85%)', val: 85 },
                ].map((p) => (
                  <button
                    key={p.val}
                    type="button"
                    aria-pressed={(gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY) === p.val}
                    onClick={() =>
                      onChangeGridSettings?.((prev) => ({
                        ...prev,
                        gridOpacity: p.val,
                      }))
                    }
                    className={`flex-1 min-w-fit px-2 py-1 rounded text-[10px] font-bold border whitespace-nowrap transition-colors ${
                      (gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY) === p.val
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-stone-100 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            </div>
          </div>

          {/* Japanese Guide Pattern */}
          <div>
            <button
              type="button"
              onClick={() => toggleSection('japanese')}
              aria-expanded={openSections.japanese}
              className="sm:hidden w-full flex items-center justify-between py-2 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 font-bold text-stone-700 dark:text-stone-200 mb-1.5"
            >
              <span>和文目安ガイド (書道・作字格)</span>
              {openSections.japanese ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
            </button>
            <div className="hidden sm:flex font-bold text-stone-500 dark:text-stone-400 mb-1.5 items-center justify-between">
              <span>和文目安ガイド (書道・作字格)</span>
              <span className="text-[10px] text-stone-400 font-normal">正方形フレーム内</span>
            </div>
            <div className={`${openSections.japanese ? 'grid' : 'hidden sm:grid'} grid-cols-3 sm:grid-cols-6 gap-1.5`}>
              {JAPANESE_GUIDE_OPTIONS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  aria-pressed={(gridSettings.japaneseGuide || 'cross') === g.id}
                  onClick={() =>
                    onChangeGridSettings?.((prev) => ({
                      ...prev,
                      japaneseGuide: g.id,
                    }))
                  }
                  className={`py-1.5 px-1 rounded-lg border text-center font-bold transition-colors ${
                    (gridSettings.japaneseGuide || 'cross') === g.id
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                  }`}
                  title={`${g.label} (${g.sub})`}
                >
                  <div className="text-xs">{g.label}</div>
                  <div className="text-[9px] opacity-75 font-normal">{g.sub}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Dedicated Vertical Guideline System (縦グリッド・縦分割線) */}
          <div>
            <button
              type="button"
              onClick={() => toggleSection('vertical')}
              aria-expanded={openSections.vertical}
              className="sm:hidden w-full flex items-center justify-between py-2 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 font-bold text-purple-700 dark:text-purple-400 mb-1.5"
            >
              <span>縦グリッド・縦分割ガイド</span>
              {openSections.vertical ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
            </button>
            <div className="hidden sm:flex font-bold text-stone-500 dark:text-stone-400 mb-1.5 items-center justify-between">
              <span className="text-purple-700 dark:text-purple-400">縦グリッド・縦分割ガイド</span>
              <span className="text-[10px] text-stone-400 font-normal">偏・旁・ステム配置</span>
            </div>
            <div className={`${openSections.vertical ? 'grid' : 'hidden sm:grid'} grid-cols-3 sm:grid-cols-5 gap-1.5`}>
              {VERTICAL_GUIDE_OPTIONS.map((vg) => (
                <button
                  key={vg.id}
                  type="button"
                  aria-pressed={(gridSettings.verticalGuide || 'none') === vg.id}
                  onClick={() =>
                    onChangeGridSettings?.((prev) => ({
                      ...prev,
                      verticalGuide: vg.id,
                    }))
                  }
                  className={`py-1.5 px-1 min-w-0 overflow-hidden rounded-lg border text-center font-bold transition-colors ${
                    (gridSettings.verticalGuide || 'none') === vg.id
                      ? 'bg-purple-600 text-white border-purple-600'
                      : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                  }`}
                  title={`縦ガイド: ${vg.label} (${vg.sub})`}
                >
                  <div className="text-xs truncate">{vg.label}</div>
                  <div className="text-[9px] opacity-75 font-normal truncate">
                    {vg.id === 'center' ? `X=${upm / 2}` : vg.sub}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Kanji / Kana Frames & Center Axis */}
          <div>
            <button
              type="button"
              onClick={() => toggleSection('frames')}
              aria-expanded={openSections.frames}
              className="sm:hidden w-full flex items-center justify-between py-2 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 font-bold text-stone-700 dark:text-stone-200 mb-1.5"
            >
              <span>字面枠・中心軸表示</span>
              {openSections.frames ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
            </button>
            <div className="hidden sm:block font-bold text-stone-500 dark:text-stone-400 mb-1.5">字面枠・中心軸表示</div>
            <div className={`${openSections.frames ? 'grid' : 'hidden sm:grid'} grid-cols-3 gap-1.5`}>
              <button
                type="button"
                aria-pressed={gridSettings.showBodyFrame !== false}
                onClick={() =>
                  onChangeGridSettings?.((prev) => ({
                    ...prev,
                    showBodyFrame: prev.showBodyFrame === false ? true : false,
                  }))
                }
                className={`p-1.5 rounded-lg border font-bold flex flex-col items-center justify-center text-center transition-colors ${
                  gridSettings.showBodyFrame !== false
                    ? 'bg-emerald-100 dark:bg-emerald-950 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                    : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-500'
                }`}
              >
                <span className="text-xs">漢字枠 ({kanjiPct}%)</span>
                <span className="font-mono text-[9px] mt-0.5 px-1 rounded bg-black/10 dark:bg-white/10">
                  {gridSettings.showBodyFrame !== false ? 'ON' : 'OFF'}
                </span>
              </button>
              <button
                type="button"
                aria-pressed={gridSettings.showKanaFrame !== false}
                onClick={() =>
                  onChangeGridSettings?.((prev) => ({
                    ...prev,
                    showKanaFrame: prev.showKanaFrame === false ? true : false,
                  }))
                }
                className={`p-1.5 rounded-lg border font-bold flex flex-col items-center justify-center text-center transition-colors ${
                  gridSettings.showKanaFrame !== false
                    ? 'bg-amber-100 dark:bg-amber-950 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                    : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-500'
                }`}
              >
                <span className="text-xs">仮名枠 ({kanaPct}%)</span>
                <span className="font-mono text-[9px] mt-0.5 px-1 rounded bg-black/10 dark:bg-white/10">
                  {gridSettings.showKanaFrame !== false ? 'ON' : 'OFF'}
                </span>
              </button>
              <button
                type="button"
                aria-pressed={!metricsOff && gridSettings.showVerticalCenter !== false}
                onClick={() =>
                  onChangeGridSettings?.((prev) => ({
                    ...prev,
                    showVerticalCenter: prev.showVerticalCenter === false ? true : false,
                  }))
                }
                disabled={metricsOff}
                className={`p-1.5 rounded-lg border font-bold flex flex-col items-center justify-center text-center transition-colors ${
                  metricsOff
                    ? 'bg-stone-100 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-400 opacity-60 cursor-not-allowed'
                    : gridSettings.showVerticalCenter !== false
                    ? 'bg-purple-100 dark:bg-purple-950 border-purple-300 dark:border-purple-700 text-purple-900 dark:text-purple-200'
                    : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-500'
                }`}
                title={
                  metricsOff
                    ? 'メトリクス表示がOFFのため無効です（左右中心線はメトリクスガイド内に描かれます）'
                    : `メトリクス左右中心線 (X=${upm / 2})`
                }
              >
                <span className="text-xs">左右中心線</span>
                <span className="font-mono text-[9px] mt-0.5 px-1 rounded bg-black/10 dark:bg-white/10">
                  {metricsOff ? '無効' : gridSettings.showVerticalCenter !== false ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
          </div>

          {/* Outline Mode vs Filled Mode Appearance */}
          <div>
            <button
              type="button"
              onClick={() => toggleSection('render')}
              aria-expanded={openSections.render}
              className="sm:hidden w-full flex items-center justify-between py-2 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 font-bold text-stone-700 dark:text-stone-200 mb-1.5"
            >
              <span>文字の描画表示モード</span>
              {openSections.render ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
            </button>
            <div className="hidden sm:flex font-bold text-stone-500 dark:text-stone-400 mb-1.5 items-center justify-between">
              <span>文字の描画表示モード</span>
              <span className="text-[10px] font-mono text-stone-400">Shift+O / Alt+O / Alt+W</span>
            </div>
            <div className={`${openSections.render ? 'grid' : 'hidden sm:grid'} grid-cols-2 gap-1.5`}>
              <button
                type="button"
                aria-pressed={!isOutlineMode}
                onClick={() => {
                  setOutlineOnly(false);
                  showCanvasToast('塗りつぶし表示モードに切り替えました');
                }}
                className={`p-2 rounded-lg border text-center font-bold transition-colors flex items-center justify-center gap-1.5 ${
                  !isOutlineMode
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                }`}
              >
                <div className="w-3 h-3 rounded-xs bg-current border border-current" />
                <span>塗りつぶし</span>
              </button>
              <button
                type="button"
                aria-pressed={isOutlineMode}
                onClick={() => {
                  setOutlineOnly(true);
                  showCanvasToast('輪郭表示モード（ワイヤーフレーム）を有効にしました');
                }}
                className={`p-2 rounded-lg border text-center font-bold transition-colors flex items-center justify-center gap-1.5 ${
                  isOutlineMode
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                }`}
              >
                <Square className="w-3.5 h-3.5 stroke-2 fill-none" />
                <span>輪郭のみ</span>
              </button>
            </div>
          </div>

          {/* Node Points Appearance */}
          <div>
            <button
              type="button"
              onClick={() => toggleSection('nodes')}
              aria-expanded={openSections.nodes}
              className="sm:hidden w-full flex items-center justify-between py-2 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 font-bold text-stone-700 dark:text-stone-200 mb-1.5"
            >
              <span>パス頂点（ノード）表示</span>
              {openSections.nodes ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
            </button>
            <div className="hidden sm:block font-bold text-stone-500 dark:text-stone-400 mb-1.5">パス頂点（ノード）表示</div>
            <div className={`${openSections.nodes ? 'grid' : 'hidden sm:grid'} grid-cols-3 gap-1.5`}>
              <button
                type="button"
                aria-pressed={showNodes && nodeStyle === 'clean'}
                onClick={() => {
                  setNodeStyle('clean');
                  setShowNodes(true);
                }}
                className={`p-2 rounded-lg border text-center font-bold transition-colors ${
                  showNodes && nodeStyle === 'clean'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                }`}
              >
                形状優先
              </button>
              <button
                type="button"
                aria-pressed={showNodes && nodeStyle === 'selected_only'}
                onClick={() => {
                  setNodeStyle('selected_only');
                  setShowNodes(true);
                }}
                className={`p-2 rounded-lg border text-center font-bold transition-colors ${
                  showNodes && nodeStyle === 'selected_only'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                }`}
              >
                選択のみ
              </button>
              <button
                type="button"
                aria-pressed={!showNodes}
                onClick={() => setShowNodes((prev) => !prev)}
                className={`p-2 rounded-lg border text-center font-bold transition-colors ${
                  !showNodes
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                }`}
              >
                {showNodes ? '全隠す' : '非表示中'}
              </button>
            </div>
          </div>

          {/* L2: add a custom guideline by number. Guides are persisted per
              project in localStorage (not included in project backup files);
              at most 100 in total. */}
          <div>
            <button
              type="button"
              onClick={() => toggleSection('custom')}
              aria-expanded={openSections.custom}
              className="sm:hidden w-full flex items-center justify-between py-2 px-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 font-bold text-stone-700 dark:text-stone-200 mb-1.5"
            >
              <span>ガイド線を数値で追加 ({customGuidelines.length}/{MAX_CUSTOM_GUIDELINES}本)</span>
              {openSections.custom ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
            </button>
            <div className="hidden sm:flex font-bold text-stone-500 dark:text-stone-400 mb-1.5 items-center justify-between">
              <span>ガイド線を数値で追加 ({customGuidelines.length}/{MAX_CUSTOM_GUIDELINES}本)</span>
              <span className="text-[10px] text-stone-400 font-normal">ローカル保存（バックアップ非対象）</span>
            </div>
            <div className={openSections.custom ? 'block' : 'hidden sm:block'}>
            <div className="flex items-center gap-1.5">
              <div className="grid grid-cols-2 gap-1 shrink-0">
                <button
                  type="button"
                  aria-pressed={newGuideOrientation === 'h'}
                  onClick={() => setNewGuideOrientation('h')}
                  className={`py-1.5 px-2 rounded-lg border text-xs font-bold transition-colors ${
                    newGuideOrientation === 'h'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                  }`}
                >
                  水平 (Y)
                </button>
                <button
                  type="button"
                  aria-pressed={newGuideOrientation === 'v'}
                  onClick={() => setNewGuideOrientation('v')}
                  className={`py-1.5 px-2 rounded-lg border text-xs font-bold transition-colors ${
                    newGuideOrientation === 'v'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300'
                  }`}
                >
                  垂直 (X)
                </button>
              </div>
              <div className="flex items-center bg-stone-100 dark:bg-stone-800 rounded-lg px-2 py-1 border border-stone-300 dark:border-stone-700 flex-1">
                <input
                  type="number"
                  value={newGuidePosition}
                  placeholder={newGuideOrientation === 'h' ? 'Y の位置' : 'X の位置'}
                  onChange={(e) => setNewGuidePosition(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddNumericGuide();
                  }}
                  className="w-full min-h-[30px] sm:min-h-0 bg-transparent text-center font-mono font-bold text-emerald-700 dark:text-emerald-300 text-xs focus:outline-hidden"
                  aria-label={newGuideOrientation === 'h' ? '水平ガイド線のY位置' : '垂直ガイド線のX位置'}
                />
                <span className="text-[10px] font-mono text-stone-500 font-bold shrink-0">unit</span>
              </div>
              <button
                type="button"
                onClick={handleAddNumericGuide}
                className="py-1.5 px-3 rounded-lg bg-emerald-600 text-white text-xs font-bold shrink-0 hover:bg-emerald-700 transition-colors"
              >
                追加
              </button>
            </div>
            <div className="text-[10px] text-stone-400 mt-1">
              位置は -300〜{upm + 300} unit の範囲に収められます。Enterでも追加できます。
            </div>
            </div>
          </div>

          {/* Custom Guidelines Lock & Clear if any exist */}
          {customGuidelines.length > 0 && (
            <div>
              <div className="font-bold text-stone-500 dark:text-stone-400 mb-1.5">カスタムガイド線 ({customGuidelines.length}本)</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={lockGuidelines}
                  onClick={() => {
                    const next = !lockGuidelines;
                    setLockGuidelines(next);
                    showCanvasToast(next ? 'ガイド線を固定しました' : 'ガイド線ロック解除');
                  }}
                  className={`p-2 rounded-lg border font-bold flex items-center justify-between ${
                    lockGuidelines
                      ? 'bg-stone-100 dark:bg-stone-900 border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                      : 'bg-amber-100 dark:bg-amber-950 border-amber-400 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <span>{lockGuidelines ? 'ガイド固定中' : '移動可能'}</span>
                  <span className="text-[10px]">{lockGuidelines ? '固定' : '解除'}</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    // M14: route through the shared handler so clearing
                    // asks for confirmation (guidelines have no Undo).
                    // Only close the modal when the clear happened.
                    let cleared: boolean;
                    if (handleClearAllGuidelines) {
                      cleared = await handleClearAllGuidelines();
                    } else {
                      cleared = await requestConfirm(
                        'カスタムガイド線をすべて消去しますか？この操作は取り消せません。'
                      );
                      if (cleared) {
                        setCustomGuidelines([]);
                        showCanvasToast('カスタムガイド線を消去しました');
                      }
                    }
                    if (cleared) {
                      onClose();
                    }
                  }}
                  className="p-2 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-bold flex items-center justify-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>ガイド全消去</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
});
