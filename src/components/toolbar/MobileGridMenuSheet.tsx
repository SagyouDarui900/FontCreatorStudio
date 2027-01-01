import React, { useEffect, useRef, useState } from 'react';
import { DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import { isGridPurposePresetActive } from '../../utils/gridGuideHelpers';
import { createPortal } from 'react-dom';
import { X, Grid, Save, Download, Layers, SlidersHorizontal } from 'lucide-react';
import { GridSettings, ThemeClasses } from '../../types';
import { GRID_PURPOSE_PRESETS } from './toolbarConstants';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import { useCloseOnDesktopViewport } from '../canvas/overlays/useCloseOnDesktopViewport';
import { MobileGridSizeSection } from './MobileGridSizeSection';
import { MobileGridGuidesSection } from './MobileGridGuidesSection';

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
 <MobileGridSizeSection
 gridSettings={gridSettings}
 setGridSettings={setGridSettings}
 isLight={isLight}
 draftGridSize={draftGridSize}
 setDraftGridSize={setDraftGridSize}
 commitDraftGridSize={commitDraftGridSize}
 />

 {/* Guides & Auxiliary Displays */}
 <MobileGridGuidesSection
 gridSettings={gridSettings}
 setGridSettings={setGridSettings}
 isLight={isLight}
 kanjiPct={kanjiPct}
 kanaPct={kanaPct}
 resolvedUpm={resolvedUpm}
 />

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
