import React, { useEffect, useRef, useState } from 'react';
import { DEFAULT_GRID_OPACITY, DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import { isGridPurposePresetActive, stepGridSize } from '../../utils/gridGuideHelpers';
import { createPortal } from 'react-dom';
import { X, Grid, Eye, Save, Download, Ruler, Crosshair, Contrast, Layers, SlidersHorizontal } from 'lucide-react';
import { GridSettings, ThemeClasses } from '../../types';
import { VERTICAL_GUIDES, JAPANESE_GUIDES } from '../ToolBar';
import { GRID_PURPOSE_PRESETS } from './toolbarConstants';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import { useCloseOnDesktopViewport } from '../canvas/overlays/useCloseOnDesktopViewport';

export interface MobileGridMenuSheetProps {
  isOpen: boolean;
  onClose: () => void;
  sheetRef: React.RefObject<HTMLDivElement | null>;
  themeClasses: ThemeClasses;
  isLight: boolean;
  gridSettings: GridSettings;
  setGridSettings: React.Dispatch<React.SetStateAction<GridSettings>>;
  onOpenTraceModal?: () => void;
  onOpenPixelStudio?: () => void;
  onQuickSaveGlyph?: () => void;
  onOpenExportModal?: () => void;
  upm?: number;
}

export const MobileGridMenuSheet: React.FC<MobileGridMenuSheetProps> = React.memo(({
  isOpen,
  onClose,
  sheetRef,
  themeClasses,
  isLight,
  gridSettings,
  setGridSettings,
  onOpenTraceModal,
  onOpenPixelStudio: _onOpenPixelStudio,
  onQuickSaveGlyph,
  onOpenExportModal,
  upm = 1000,
}) => {
  const { preferences } = useUserPreferences();
  const resolvedUpm = upm || 1000;
  const kanjiPct = Math.round(preferences.kanjiFrameRatio * 100);
  const kanaPct = Math.round(preferences.kanaFrameRatio * 100);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocusTrap(dialogRef, isOpen, onClose);
  useCloseOnDesktopViewport(isOpen, onClose);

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
    setGridSettings((prev) => ({ ...prev, gridSize: clamped }));
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
 <div className="sm:hidden fixed inset-0 z-50 flex flex-col justify-end" ref={sheetRef}>
 <div
 className="fixed inset-0 bg-black/60"
 onClick={() => onClose()}
 />
 <div
 ref={dialogRef}
 role="dialog"
 aria-modal="true"
 aria-label="方眼グリッド・ガイド設定"
 data-allow-native-scroll="true"
 className={`relative z-10 w-full rounded-t-2xl p-4 pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] border-t max-h-[85dvh] flex flex-col pb-[calc(1rem+env(safe-area-inset-bottom,0px))] overflow-hidden ${themeClasses.cardBg}`}
 >
 {/* Header */}
 <div className="flex items-center justify-between pb-2.5 border-b border-stone-200 dark:border-stone-800 mb-2.5 shrink-0">
 <div className="flex items-center space-x-2">
 <Grid className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
 <span className="font-extrabold text-sm text-emerald-800 dark:text-emerald-300">方眼グリッド・ガイド設定</span>
 </div>
 <button
 type="button"
 onClick={() => onClose()}
 className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 bg-stone-100 dark:bg-[var(--fcs-surface-active)]"
 title="閉じる"
 aria-label="閉じる"
 >
 <X className="w-5 h-5" />
 </button>
 </div>

 {/* Scrollable Body Container - Ensures all buttons and sliders are easily reachable */}
 <div className="overflow-y-auto overscroll-contain pr-1 flex-1 min-h-0 space-y-3 pb-2 touch-pan-y">

 {/* Purpose Presets */}
 <div className="shrink-0">
 <div className="text-[11px] font-bold text-stone-500 dark:text-stone-400 mb-1.5">
 用途プリセット (ワンクリック切替)
 </div>
 <div className="grid grid-cols-2 gap-1.5">
 {GRID_PURPOSE_PRESETS.map((preset) => {
 const active = isGridPurposePresetActive(gridSettings, preset.settings);
 return (
 <button
 key={preset.id}
 type="button"
 aria-pressed={active}
 onClick={() =>
 setGridSettings((prev) => ({
 ...prev,
 ...preset.settings,
 }))
 }
 className={`p-2 rounded-xl border text-left transition-colors ${
 active
 ? 'bg-emerald-600 text-white border-emerald-600'
 : isLight
 ? 'bg-stone-50 border-stone-200 text-stone-700'
 : 'bg-stone-900 border-stone-800 text-stone-300'
 }`}
 >
 <div className="text-xs font-bold">{preset.label}</div>
 <div className={`text-[10px] truncate ${active ? 'text-emerald-100' : 'text-stone-400'}`}>
 {preset.desc}
 </div>
 </button>
 );
 })}
 </div>
 </div>

 {/* Grid ON/OFF and Snap Toggles */}
 <div className="grid grid-cols-2 gap-2 mb-3 shrink-0">
 <button
 type="button"
 aria-pressed={Boolean(gridSettings.showGrid)}
 onClick={() => setGridSettings((s) => ({ ...s, showGrid: !s.showGrid }))}
 className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between ${
 gridSettings.showGrid
 ? 'bg-emerald-600 text-white border-emerald-600'
 : isLight
 ? 'bg-stone-50 border-stone-200 text-stone-600'
 : 'bg-stone-900 border-stone-800 text-stone-400'
 }`}
 >
 <span>方眼グリッド</span>
 <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-black/10 dark:bg-white/10">
 {gridSettings.showGrid ? 'ON' : 'OFF'}
 </span>
 </button>
 <button
 type="button"
 aria-pressed={Boolean(gridSettings.snapToGrid)}
 onClick={() => setGridSettings((s) => ({ ...s, snapToGrid: !s.snapToGrid }))}
 className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between ${
 gridSettings.snapToGrid
 ? 'bg-emerald-600 text-white border-emerald-600'
 : isLight
 ? 'bg-stone-50 border-stone-200 text-stone-600'
 : 'bg-stone-900 border-stone-800 text-stone-400'
 }`}
 >
 <span>吸着 (Snap)</span>
 <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-black/10 dark:bg-white/10">
 {gridSettings.snapToGrid ? 'ON' : 'OFF'}
 </span>
 </button>
 </div>

 {/* Guide snap: guides keep snapping even when grid snap is off.
     Previously this was only in the status bar / aux menu, which
     toggled grid and guide snap together. */}
 <button
 type="button"
 aria-pressed={gridSettings.snapToGuides === true}
 onClick={() =>
 setGridSettings((s) => ({ ...s, snapToGuides: !s.snapToGuides }))
 }
 className={`w-full p-3 rounded-xl border text-xs font-bold flex items-center justify-between mb-3 shrink-0 ${
 gridSettings.snapToGuides === true
 ? 'bg-emerald-600 text-white border-emerald-600'
 : isLight
 ? 'bg-stone-50 border-stone-200 text-stone-600'
 : 'bg-stone-900 border-stone-800 text-stone-400'
 }`}
 >
 <span>ガイド線に吸着</span>
 <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-black/10 dark:bg-white/10">
 {gridSettings.snapToGuides === true ? 'ON' : 'OFF'}
 </span>
 </button>

 {/* Grid Size Adjustment */}
 <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 space-y-3 mb-3 shrink-0">
 <div className="flex items-center justify-between">
 <span className="font-bold text-xs text-stone-700 dark:text-stone-300">
 グリッドサイズ
 </span>
 <div className="flex items-center gap-1.5">
 <button
 type="button"
 onClick={() =>
 setGridSettings((prev) => ({
 ...prev,
 gridSize: stepGridSize(prev.gridSize || DEFAULT_GRID_SIZE, 'down'),
 }))
 }
 className="w-8 h-8 rounded-lg flex items-center justify-center border border-stone-300 dark:border-stone-700 active:bg-stone-200 dark:active:bg-stone-800 text-base font-bold select-none"
 >
 -
 </button>
 <div className="flex items-center bg-white dark:bg-stone-800 rounded-lg px-2.5 py-1 border border-stone-300 dark:border-stone-700">
 <input
 type="number"
 min="5"
 max="250"
 value={draftGridSize}
 onChange={(e) => {
 const next = e.target.value;
 setDraftGridSize(next);
 const val = parseInt(next, 10);
 if (!isNaN(val) && val >= 5 && val <= 250) {
 setGridSettings((prev) => ({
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
 className="w-14 text-center font-mono font-bold text-emerald-700 dark:text-emerald-300 text-base sm:text-sm bg-transparent focus:outline-hidden"
 />
 <span className="text-xs font-mono text-stone-500 font-bold">unit</span>
 </div>
 <button
 type="button"
 onClick={() =>
 setGridSettings((prev) => ({
 ...prev,
 gridSize: stepGridSize(prev.gridSize || DEFAULT_GRID_SIZE, 'up'),
 }))
 }
 className="w-8 h-8 rounded-lg flex items-center justify-center border border-stone-300 dark:border-stone-700 active:bg-stone-200 dark:active:bg-stone-800 text-base font-bold select-none"
 >
 +
 </button>
 </div>
 </div>

 {/* Range Slider */}
 <div className="flex items-center gap-2 pt-1">
 <span className="text-xs font-mono text-stone-400 font-bold">5</span>
 <input
 type="range"
 min="5"
 max="250"
 step="5"
 value={gridSettings.gridSize || DEFAULT_GRID_SIZE}
 onChange={(e) => {
 const val = parseInt(e.target.value, 10);
 setGridSettings((prev) => ({
 ...prev,
 gridSize: val,
 }));
 }}
 className="flex-1 h-2 bg-stone-200 dark:bg-stone-700 rounded-lg appearance-none cursor-pointer accent-emerald-600 focus:outline-hidden"
 />
 <span className="text-xs font-mono text-stone-400 font-bold">250</span>
 </div>

 {/* Quick Presets */}
 <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 pt-1">
 {[25, 50, 100, 128, 250].map((size) => (
 <button
 key={size}
 type="button"
 aria-pressed={(gridSettings.gridSize || DEFAULT_GRID_SIZE) === size}
 onClick={() =>
 setGridSettings((prev) => ({
 ...prev,
 gridSize: size,
 }))
 }
 className={`py-1.5 px-1 min-w-0 truncate whitespace-nowrap rounded-lg text-xs font-mono font-bold border ${
 (gridSettings.gridSize || DEFAULT_GRID_SIZE) === size
 ? 'bg-emerald-600 text-white border-emerald-600'
 : isLight
 ? 'bg-white border-stone-200 text-stone-700 hover:bg-stone-100'
 : 'bg-stone-800 border-stone-700 text-stone-300 hover:bg-stone-700'
 }`}
 >
 {size} unit
 </button>
 ))}
 </div>

 {/* Mobile Grid Opacity (濃さ・透明度) */}
 <div className="pt-2 mt-1 border-t border-stone-200 dark:border-stone-800">
 <div className="flex items-center justify-between mb-1">
 <span className="text-xs font-bold text-stone-600 dark:text-stone-300">
 グリッド線の濃さ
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
 setGridSettings((prev) => ({
 ...prev,
 gridOpacity: val,
 }));
 }}
 className="flex-1 h-2 bg-stone-200 dark:bg-stone-700 rounded-lg appearance-none cursor-pointer accent-emerald-600 focus:outline-hidden"
 />
 <span className="text-[10px] text-stone-400 font-bold">100%</span>
 </div>
 <div className="grid grid-cols-4 gap-1 pt-1.5">
 {[
 { label: '極薄', val: 15 },
 { label: '淡め', val: 25 },
 { label: '標準', val: 30 },
 { label: 'くっきり', val: 60 },
 ].map((p) => (
 <button
 key={p.val}
 type="button"
 aria-pressed={(gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY) === p.val}
 onClick={() =>
 setGridSettings((prev) => ({
 ...prev,
 gridOpacity: p.val,
 }))
 }
 className={`py-1 rounded-lg text-xs font-bold border ${
 (gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY) === p.val
 ? 'bg-emerald-600 text-white border-emerald-600 '
 : isLight
 ? 'bg-white border-stone-200 text-stone-600 hover:bg-stone-100'
 : 'bg-stone-800 border-stone-700 text-stone-300 hover:bg-stone-700'
 }`}
 >
 {p.label}
 </button>
 ))}
 </div>
 </div>
 </div>

 {/* Mobile Vertical Guides Section */}
 <div className="space-y-1.5 mb-2.5 p-2 rounded-xl bg-purple-50/60 dark:bg-purple-950/20 border border-purple-200/80 dark:border-purple-900/40 shrink-0">
 <div className="flex items-center justify-between">
 <span className="font-bold text-xs text-purple-900 dark:text-purple-300">
 縦グリッド・縦分割ガイド
 </span>
 <span className="text-[10px] text-purple-700 dark:text-purple-400 font-medium">偏・旁・ステム</span>
 </div>
 <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
 {VERTICAL_GUIDES.map((vg) => (
 <button
 key={vg.id}
 type="button"
 aria-pressed={(gridSettings.verticalGuide || 'none') === vg.id}
 onClick={() =>
 setGridSettings((prev) => ({
 ...prev,
 verticalGuide: vg.id,
 }))
 }
 className={`py-1.5 px-1 min-w-0 truncate whitespace-nowrap rounded text-[11px] font-bold border ${
 (gridSettings.verticalGuide || 'none') === vg.id
 ? 'bg-purple-600 text-white border-purple-600 '
 : isLight
 ? 'bg-white border-purple-200 text-stone-700 hover:bg-purple-50'
 : 'bg-stone-800 border-purple-900/50 text-stone-300 hover:bg-purple-900/30'
 }`}
 >
 {vg.label}
 </button>
 ))}
 </div>
 </div>

 {/* Mobile Japanese Guide Pattern Section */}
 <div className="space-y-1.5 mb-2.5 p-2 rounded-xl bg-stone-50/80 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 shrink-0">
 <div className="flex items-center justify-between">
 <span className="font-bold text-xs text-stone-700 dark:text-stone-300">
 和文目安ガイド (作字格)
 </span>
 </div>
 <div className="grid grid-cols-3 gap-1">
 {JAPANESE_GUIDES.map((g) => (
 <button
 key={g.id}
 type="button"
 aria-pressed={(gridSettings.japaneseGuide || 'cross') === g.id}
 onClick={() =>
 setGridSettings((prev) => ({
 ...prev,
 japaneseGuide: g.id,
 }))
 }
 className={`py-1 rounded text-[11px] font-bold border ${
 (gridSettings.japaneseGuide || 'cross') === g.id
 ? 'bg-emerald-600 text-white border-emerald-600 '
 : isLight
 ? 'bg-white border-stone-200 text-stone-700 hover:bg-stone-100'
 : 'bg-stone-800 border-stone-700 text-stone-300 hover:bg-stone-700'
 }`}
 >
 {g.label}
 </button>
 ))}
 </div>
 </div>

 {/* Guidelines & Auxiliary Displays */}
 <div className="grid grid-cols-3 gap-1.5 mb-3 shrink-0">
 <button
 type="button"
 aria-pressed={gridSettings.showMetrics !== false}
 onClick={() =>
 setGridSettings((s) => ({
 ...s,
 showMetrics: s.showMetrics === false ? true : false,
 }))
 }
 className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 ${
 gridSettings.showMetrics !== false
 ? 'bg-emerald-600 text-white border-emerald-600'
 : isLight
 ? 'bg-stone-50 border-stone-200 text-stone-600'
 : 'bg-stone-900 border-stone-800 text-stone-400'
 }`}
 >
 <Eye className="w-4 h-4" />
 <span>基準線・枠</span>
 </button>

 <button
 type="button"
 aria-pressed={gridSettings.showRulers !== false}
 onClick={() => setGridSettings((s) => ({ ...s, showRulers: !s.showRulers }))}
 className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 ${
 gridSettings.showRulers !== false
 ? 'bg-emerald-600 text-white border-emerald-600'
 : isLight
 ? 'bg-stone-50 border-stone-200 text-stone-600'
 : 'bg-stone-900 border-stone-800 text-stone-400'
 }`}
 >
 <Ruler className="w-4 h-4" />
 <span>目盛定規</span>
 </button>

 <button
 type="button"
 aria-pressed={Boolean(gridSettings.showCursorCrosshair)}
 onClick={() =>
 setGridSettings((s) => {
  const next = !s.showCursorCrosshair;
  return { ...s, showCursorCrosshair: next };
 })
 }
 className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 ${
 gridSettings.showCursorCrosshair
 ? 'bg-emerald-600 text-white border-emerald-600'
 : isLight
 ? 'bg-stone-50 border-stone-200 text-stone-600'
 : 'bg-stone-900 border-stone-800 text-stone-400'
 }`}
 >
 <Crosshair className="w-4 h-4" />
 <span>照準ポインター</span>
 </button>

 <button
 type="button"
 aria-pressed={gridSettings.highContrastCursor !== false}
 onClick={() =>
 setGridSettings((s) => ({
  ...s,
  highContrastCursor: s.highContrastCursor === false,
 }))
 }
 className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 ${
 gridSettings.highContrastCursor !== false
 ? 'bg-emerald-600 text-white border-emerald-600'
 : isLight
 ? 'bg-stone-50 border-stone-200 text-stone-600'
 : 'bg-stone-900 border-stone-800 text-stone-400'
 }`}
 >
 <Contrast className="w-4 h-4" />
 <span>高コントラストカーソル</span>
 </button>
 </div>

 {/* L8: frame / center-axis toggles (previously only reachable via the
     preset buttons or the modal). The center axis is drawn inside the
     metrics layer, so it is disabled while metrics are off (L20b). */}
 <div className="grid grid-cols-3 gap-1.5 mb-3 shrink-0">
 <button
 type="button"
 aria-pressed={gridSettings.showBodyFrame !== false}
 onClick={() =>
 setGridSettings((s) => ({
 ...s,
 showBodyFrame: s.showBodyFrame === false ? true : false,
 }))
 }
 className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 ${
 gridSettings.showBodyFrame !== false
 ? 'bg-emerald-600 text-white border-emerald-600'
 : isLight
 ? 'bg-stone-50 border-stone-200 text-stone-600'
 : 'bg-stone-900 border-stone-800 text-stone-400'
 }`}
 >
 <span>漢字枠 ({kanjiPct}%)</span>
 <span className="text-[10px] font-mono">{gridSettings.showBodyFrame !== false ? 'ON' : 'OFF'}</span>
 </button>
 <button
 type="button"
 aria-pressed={gridSettings.showKanaFrame !== false}
 onClick={() =>
 setGridSettings((s) => ({
 ...s,
 showKanaFrame: s.showKanaFrame === false ? true : false,
 }))
 }
 className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 ${
 gridSettings.showKanaFrame !== false
 ? 'bg-emerald-600 text-white border-emerald-600'
 : isLight
 ? 'bg-stone-50 border-stone-200 text-stone-600'
 : 'bg-stone-900 border-stone-800 text-stone-400'
 }`}
 >
 <span>仮名枠 ({kanaPct}%)</span>
 <span className="text-[10px] font-mono">{gridSettings.showKanaFrame !== false ? 'ON' : 'OFF'}</span>
 </button>
 <button
 type="button"
 aria-pressed={gridSettings.showMetrics !== false && gridSettings.showVerticalCenter !== false}
 disabled={gridSettings.showMetrics === false}
 onClick={() =>
 setGridSettings((s) => ({
 ...s,
 showVerticalCenter: s.showVerticalCenter === false ? true : false,
 }))
 }
 className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 ${
 gridSettings.showMetrics === false
 ? 'bg-stone-100 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-400 opacity-60'
 : gridSettings.showVerticalCenter !== false
 ? 'bg-emerald-600 text-white border-emerald-600'
 : isLight
 ? 'bg-stone-50 border-stone-200 text-stone-600'
 : 'bg-stone-900 border-stone-800 text-stone-400'
 }`}
 title={
 gridSettings.showMetrics === false
 ? 'メトリクス表示がOFFのため無効です'
 : `左右中心線 (X=${resolvedUpm / 2})`
 }
 >
 <span>中心線</span>
 <span className="text-[10px] font-mono">
 {gridSettings.showMetrics === false
 ? '無効'
 : gridSettings.showVerticalCenter !== false
 ? 'ON'
 : 'OFF'}
 </span>
 </button>
 </div>

 {/* Quick Actions Footer (Trace & Save & Details) */}
 <div className="grid grid-cols-2 gap-2 shrink-0">
 <button
 type="button"
 onClick={() => {
 onClose();
 window.dispatchEvent(new CustomEvent('fontcreator:open-guides-sheet'));
 }}
 className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 col-span-2 cursor-pointer ${
 isLight
 ? 'bg-stone-100 hover:bg-stone-200 text-stone-800 border-stone-300'
 : 'bg-stone-800/90 hover:bg-stone-800 text-emerald-200 border-stone-700'
 }`}
 >
 <SlidersHorizontal className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
 <span>頂点表示・カスタムガイド詳細</span>
 </button>
 {onOpenTraceModal && (
 <button
 type="button"
 onClick={() => {
 onClose();
 onOpenTraceModal();
 }}
 className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
 isLight
 ? 'bg-stone-100 hover:bg-stone-200 text-stone-800 border-stone-300'
 : 'bg-stone-800/90 hover:bg-stone-800 text-emerald-200 border-stone-700'
 }`}
 >
 <Layers className="w-4 h-4" />
 <span>下絵写真トレース</span>
 </button>
 )}

 {onQuickSaveGlyph && (
 <button
 type="button"
 onClick={() => {
 onClose();
 onQuickSaveGlyph();
 }}
 className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
 >
 <Save className="w-4 h-4" />
 <span>文字をJSONダウンロード</span>
 </button>
 )}

 {onOpenExportModal && (
 <button
 type="button"
 onClick={() => {
 onClose();
 onOpenExportModal();
 }}
 className="p-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 col-span-2 cursor-pointer"
 >
 <Download className="w-4 h-4" />
 <span>フォントを出力 (OTF / TTF / WOFF2 / ZIP)</span>
 </button>
 )}
 </div>

 {/* Bottom Quick Close Button */}
 <button
 type="button"
 onClick={() => onClose()}
 className="w-full py-2.5 bg-stone-200 dark:bg-stone-800 hover:bg-stone-300 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 rounded-xl text-xs font-bold text-center"
 >
 設定を閉じて作図へ
 </button>
 </div>
 </div>
 </div>,
    document.body
  );
});

MobileGridMenuSheet.displayName = 'MobileGridMenuSheet';
