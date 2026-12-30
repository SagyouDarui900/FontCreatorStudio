import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { Sliders, X, ChevronRight, Paintbrush } from 'lucide-react';
import { BrushStyle, ToolMode, UserPenPreset, ThemeClasses } from '../../types';
import { PEN_PRESETS } from '../../utils/path';
import { getBrushMenuDisplayWidth } from '../../utils/presetData';
import { PRESSURE_MODES, isCustomPenPreset } from './toolbarConstants';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';
import { useCloseOnDesktopViewport } from '../canvas/overlays/useCloseOnDesktopViewport';

export interface MobileBrushMenuSheetProps {
  isOpen: boolean;
  onClose: () => void;
  sheetRef: React.RefObject<HTMLDivElement | null>;
  themeClasses: ThemeClasses;
  isLight: boolean;
  onOpenPenPresetsModal?: () => void;
  customPresets: UserPenPreset[];
  activePenPreset: any;
  onApplyPreset?: (preset: UserPenPreset) => void;
  setToolMode: (mode: ToolMode) => void;
  PEN_ICONS: Record<string, any>;
  brushStyle: BrushStyle;
  setBrushStyle?: (style: BrushStyle) => void;
  brushWidth: number;
  setBrushWidth: (w: number) => void;
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  onChangePressureSensitivity?: (s: 'high' | 'normal' | 'low' | 'off') => void;
  smoothingIntensity?: number;
  onChangeSmoothingIntensity?: (val: number) => void;
  stabilizerStrength?: number;
  onChangeStabilizerStrength?: (val: number) => void;
}

export const MobileBrushMenuSheet: React.FC<MobileBrushMenuSheetProps> = React.memo(({
  isOpen,
  onClose,
  sheetRef,
  themeClasses,
  isLight,
  onOpenPenPresetsModal,
  customPresets,
  activePenPreset,
  onApplyPreset,
  setToolMode,
  PEN_ICONS,
  brushStyle,
  setBrushStyle,
  brushWidth,
  setBrushWidth,
  pressureSensitivity,
  onChangePressureSensitivity,
  smoothingIntensity,
  onChangeSmoothingIntensity,
  stabilizerStrength = 0,
  onChangeStabilizerStrength,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocusTrap(dialogRef, isOpen, onClose);
  useCloseOnDesktopViewport(isOpen, onClose);

  if (!isOpen || typeof document === 'undefined') return null;

  const isCustomPen = Boolean(
    isCustomPenPreset(activePenPreset) || !PEN_PRESETS.some((p) => p.id === brushStyle)
  );

  return createPortal(
 <div className="sm:hidden fixed inset-0 z-50 flex flex-col justify-end" ref={sheetRef}>
 <div
 className="fixed inset-0 bg-black/60 anim-fade"
 onClick={() => onClose()}
 />
 <div
 ref={dialogRef}
 role="dialog"
 aria-modal="true"
 aria-label="手書きペンの種類と設定"
 data-allow-native-scroll="true"
 className={`relative z-10 w-full rounded-t-2xl p-4 pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] pb-[calc(1rem+env(safe-area-inset-bottom,0px))] border-t shadow-2xl max-h-[82dvh] flex flex-col overflow-hidden anim-slide-up ${themeClasses.cardBg}`}
 >
 <div className="flex items-center justify-between pb-2 border-b border-stone-200 dark:border-stone-800 mb-2 shrink-0">
 <span className="font-bold text-sm text-emerald-800 dark:text-emerald-300">
 手書きペンの種類 (全{PEN_PRESETS.length + customPresets.length}種)
 </span>
 <div className="flex items-center space-x-1">
 {onOpenPenPresetsModal && (
 <button
 type="button"
 onClick={() => {
 onClose();
 onOpenPenPresetsModal();
 }}
 className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center space-x-1 cursor-pointer"
 >
 <Sliders className="w-3 h-3" />
 <span>作成</span>
 </button>
 )}
 <button
 type="button"
 onClick={() => onClose()}
 aria-label="閉じる"
 className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-stone-400 hover:text-stone-600 dark:hover:text-stone-200"
 >
 <X className="w-5 h-5" />
 </button>
 </div>
 </div>

 {/* Custom Pen Studio Button on Mobile */}
 {onOpenPenPresetsModal && (
 <button
 onClick={() => {
 onClose();
 onOpenPenPresetsModal();
 }}
 className={`w-full mb-2.5 p-2.5 rounded-xl text-xs font-bold border flex items-center justify-between shrink-0 text-left cursor-pointer ${
 isLight
 ? 'bg-stone-100 hover:bg-stone-200/80 border-stone-300 text-stone-900 '
 : 'bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)] border-[var(--fcs-border-strong)] text-stone-100 '
 }`}
 >
 <div className="flex items-center space-x-2.5 min-w-0 flex-1 mr-2">
 <div
 className={`p-1.5 rounded-lg shrink-0 ${
 isLight ? 'bg-stone-200 text-stone-700' : 'bg-[var(--fcs-surface-hover)] text-emerald-300'
 }`}
 >
 <Sliders className="w-4 h-4" />
 </div>
 <div className="min-w-0 flex-1">
 <div className="font-bold text-xs text-stone-900 dark:text-stone-100 truncate">
 カスタムペン作成・設定
 </div>
 <div className="text-[10px] font-normal text-stone-500 dark:text-stone-400 jp-wrap leading-tight">
 入り抜き・筆先形状・角度・手ブレ補正を編集
 </div>
 </div>
 </div>
 <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
 </button>
 )}

 <div className="space-y-1.5 overflow-y-auto overscroll-contain touch-pan-y pr-1 flex-1 min-h-0 pb-2">
 {/* Custom User Pens in Mobile Sheet */}
 {customPresets.length > 0 && (
 <div className="mb-2.5 pb-2 border-b border-stone-200/80 dark:border-[var(--fcs-border)]">
 <div className="px-1.5 pb-1 text-[10px] font-bold text-emerald-800 dark:text-emerald-400 uppercase tracking-wider flex items-center justify-between">
 <span>自作カスタムペン ({customPresets.length})</span>
 <span className="text-[9px] font-normal opacity-70">マイプリセット</span>
 </div>
 <div className="space-y-1.5">
 {customPresets.map((preset) => {
 const PIcon = PEN_ICONS[preset.brushStyle] || Paintbrush;
 const isSelected = activePenPreset?.id === preset.id;
 return (
 <button
 key={preset.id}
 onClick={(e) => {
 e.stopPropagation();
 onApplyPreset?.(preset);
 setToolMode('brush');
 onClose();
 }}
 className={`w-full text-left p-2.5 rounded-xl flex items-center space-x-3 cursor-pointer ${
 isSelected
 ? isLight
 ? 'bg-emerald-100/90 text-emerald-950 font-bold border border-emerald-300'
 : 'bg-emerald-950/80 text-emerald-200 font-bold border border-emerald-700'
 : isLight
 ? 'hover:bg-emerald-50 text-stone-700'
 : 'hover:bg-[var(--fcs-surface-hover)] text-emerald-300'
 }`}
 >
 <div
 className={`p-2 rounded-lg shrink-0 ${
 isSelected
 ? isLight
 ? 'bg-emerald-700 text-white'
 : 'bg-emerald-500 text-stone-950'
 : isLight
 ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-300'
 : 'bg-[var(--fcs-surface-card)] text-emerald-400'
 }`}
 >
 <PIcon className="w-5 h-5" />
 </div>
 <div className="flex-1 min-w-0">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold truncate">{preset.name}</span>
 <span className="text-[10px] font-mono opacity-70 shrink-0 ml-1">
 太さ {preset.brushWidth}px
 </span>
 </div>
 <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed truncate">
 筆圧: {preset.pressureSensitivity} · 補正: {preset.smoothingIntensity ?? 50}%
 </p>
 </div>
 </button>
 );
 })}
 </div>
 </div>
 )}

 {/* Standard Built-in Pens in Mobile Sheet */}
 {customPresets.length > 0 && (
 <div className="px-1.5 pt-0.5 pb-1 text-[10px] font-bold text-stone-400 dark:text-stone-500 uppercase tracking-wider">
 標準ペン
 </div>
 )}
 {PEN_PRESETS.map((preset) => {
 const PIcon = PEN_ICONS[preset.id] || Paintbrush;
 const isSelected = (!isCustomPen && brushStyle === preset.id) || activePenPreset?.id === preset.id;
 return (
 <button
 key={preset.id}
 onClick={(e) => {
 e.stopPropagation();
 // Do not overwrite the width with the preset default: setBrushStyle
 // (handleChangeBrushStyle) restores the width saved for the style.
 setBrushStyle?.(preset.id);
 setToolMode('brush');
 onClose();
 }}
 className={`w-full text-left p-2.5 rounded-xl flex items-center space-x-3 cursor-pointer ${
 isSelected
 ? isLight
 ? 'bg-emerald-100/90 text-emerald-950 font-bold border border-emerald-300'
 : 'bg-emerald-950/80 text-emerald-200 font-bold border border-emerald-700'
 : isLight
 ? 'hover:bg-emerald-50 text-stone-700'
 : 'hover:bg-[var(--fcs-surface-hover)] text-emerald-300'
 }`}
 >
 <div
 className={`p-2 rounded-lg shrink-0 ${
 isSelected
 ? isLight
 ? 'bg-emerald-700 text-white'
 : 'bg-emerald-500 text-stone-950'
 : isLight
 ? 'bg-stone-100 text-stone-600'
 : 'bg-[var(--fcs-surface-card)] text-emerald-400'
 }`}
 >
 <PIcon className="w-5 h-5" />
 </div>
 <div className="flex-1 min-w-0">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold">{preset.name}</span>
 <span className="text-[10px] font-mono opacity-70">太さ {getBrushMenuDisplayWidth(preset.id)}px</span>
 </div>
 <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed line-clamp-2">
 {preset.description}
 </p>
 </div>
 </button>
 );
 })}
 </div>

 {/* Mobile Brush Width Control */}
 <div className="pt-2.5 mt-2 border-t border-stone-200 dark:border-stone-800 shrink-0">
 <div className="flex items-center justify-between text-xs mb-1 font-bold">
 <span>線の太さ (Brush Width)</span>
 <span className="font-mono text-emerald-600 dark:text-emerald-400">
 {brushWidth} px
 </span>
 </div>
 <input
 type="range"
 min={4}
 max={150}
 value={brushWidth}
 onChange={(e) => setBrushWidth(parseInt(e.target.value, 10))}
 className="w-full accent-emerald-600 dark:accent-emerald-400 cursor-pointer h-2 bg-stone-200 dark:bg-[var(--fcs-surface-active)] rounded-lg touch-pan-x"
 />
 <div className="grid grid-cols-6 gap-1 mt-1.5">
 {[8, 16, 28, 48, 80, 120].map((w) => (
 <button
 key={w}
 type="button"
 onClick={() => setBrushWidth(w)}
 className={`py-1 rounded text-[10px] font-bold border transition-colors text-center ${
 brushWidth === w
 ? isLight
 ? 'bg-emerald-700 text-white border-emerald-700'
 : 'bg-emerald-500 text-stone-950 border-emerald-500'
 : isLight
 ? 'bg-stone-100 hover:bg-stone-200 text-stone-700 border-stone-200'
 : 'bg-[var(--fcs-surface)] hover:bg-[var(--fcs-surface-hover)] text-emerald-200/80 border-[var(--fcs-border-strong)]'
 }`}
 >
 {w}
 </button>
 ))}
 </div>
 </div>

 {/* Mobile Pressure Sensitivity & Smoothing Controls */}
 {onChangePressureSensitivity && (
 <div className="pt-2.5 mt-2 border-t border-stone-200 dark:border-stone-800 shrink-0">
 <div className="flex items-center justify-between text-xs mb-1.5 font-bold">
 <span>筆圧感度 (Apple Pencil / ペン)</span>
 <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
 {pressureSensitivity === 'high'
 ? '高'
 : pressureSensitivity === 'normal'
 ? '標準'
 : pressureSensitivity === 'low'
 ? '低'
 : 'OFF'}
 </span>
 </div>
 <div className="grid grid-cols-4 gap-1.5">
 {PRESSURE_MODES.map((mode) => (
 <button
 key={mode.id}
 type="button"
 onClick={() => onChangePressureSensitivity(mode.id)}
 className={`py-1.5 px-1 rounded-lg text-center cursor-pointer border ${
 (pressureSensitivity || 'normal') === mode.id
 ? isLight
 ? 'bg-emerald-700 text-white border-emerald-700'
 : 'bg-emerald-500 text-stone-950 border-emerald-500'
 : isLight
 ? 'bg-stone-100 hover:bg-stone-200 text-stone-700 border-stone-200'
 : 'bg-[var(--fcs-surface)] hover:bg-[var(--fcs-surface-hover)] text-emerald-200/80 border-[var(--fcs-border-strong)]'
 }`}
 >
 <div className="text-[11px] font-bold leading-none">{mode.label}</div>
 <div className="text-[9px] opacity-75 leading-none mt-0.5">{mode.desc}</div>
 </button>
 ))}
 </div>
 </div>
 )}
 <div className="pt-2.5 mt-2 border-t border-stone-200 dark:border-stone-800 shrink-0">
 <div className="flex items-center justify-between text-xs mb-1 font-bold">
 <span>手ブレ補正強度 (Smoothing)</span>
 <span className="font-mono text-emerald-600 dark:text-emerald-400">
 {smoothingIntensity === 0
 ? 'OFF (0%)'
 : `${smoothingIntensity}%`}
 </span>
 </div>
 <div className="flex items-center space-x-2 my-1">
 <span className="text-[10px] opacity-60">OFF</span>
 <input
 type="range"
 min="0"
 max="100"
 step="5"
 value={smoothingIntensity ?? 0}
 onChange={(e) => onChangeSmoothingIntensity?.(Number(e.target.value))}
 className="flex-1 accent-emerald-600 dark:accent-emerald-400 cursor-pointer h-2 bg-stone-200 dark:bg-[var(--fcs-surface-active)] rounded-lg"
 />
 <span className="text-[10px] opacity-60">100%</span>
 </div>
 <div className="grid grid-cols-5 gap-1.5 mt-1.5">
 {[
 { val: 0, label: 'OFF' },
 { val: 25, label: '弱' },
 { val: 50, label: '標準' },
 { val: 75, label: '強' },
 { val: 100, label: '最大' },
 ].map((preset) => (
 <button
 key={preset.val}
 onClick={() => onChangeSmoothingIntensity?.(preset.val)}
 className={`py-1.5 px-1 rounded-lg text-xs font-bold text-center cursor-pointer ${
 smoothingIntensity === preset.val
 ? isLight
 ? 'bg-emerald-700 text-white '
 : 'bg-emerald-500 text-stone-950 '
 : isLight
 ? 'bg-stone-100 hover:bg-stone-200 text-stone-700'
 : 'bg-[var(--fcs-surface)] hover:bg-[var(--fcs-surface-hover)] text-emerald-200/80'
 }`}
 >
 {preset.label}
 </button>
 ))}
 </div>
 </div>
 {onChangeStabilizerStrength && (
 <div className="pt-2.5 mt-2 border-t border-stone-200 dark:border-stone-800 shrink-0">
 <div className="flex items-center justify-between text-xs mb-1 font-bold">
 <span>ひも引き手ぶれ補正 (Lazy Brush)</span>
 <span className="font-mono text-amber-600 dark:text-amber-400">
 {stabilizerStrength === 0 ? 'OFF (0%)' : `${stabilizerStrength}%`}
 </span>
 </div>
 <div className="flex items-center space-x-2 my-1">
 <span className="text-[10px] opacity-60">OFF</span>
 <input
 type="range"
 min="0"
 max="100"
 step="5"
 value={stabilizerStrength}
 onChange={(e) => onChangeStabilizerStrength(Number(e.target.value))}
 className="flex-1 accent-amber-600 dark:accent-amber-400 cursor-pointer h-2 bg-stone-200 dark:bg-[var(--fcs-surface-active)] rounded-lg"
 />
 <span className="text-[10px] opacity-60">100%</span>
 </div>
 <div className="grid grid-cols-4 gap-1.5 mt-1.5">
 {[
 { val: 0, label: 'OFF' },
 { val: 25, label: '弱' },
 { val: 50, label: '中' },
 { val: 80, label: '強' },
 ].map((preset) => (
 <button
 key={preset.val}
 type="button"
 onClick={() => onChangeStabilizerStrength(preset.val)}
 className={`py-1.5 px-1 rounded-lg text-xs font-bold text-center cursor-pointer ${
 stabilizerStrength === preset.val
 ? isLight
 ? 'bg-amber-600 text-white '
 : 'bg-amber-500 text-stone-950 '
 : isLight
 ? 'bg-stone-100 hover:bg-stone-200 text-stone-700'
 : 'bg-[var(--fcs-surface)] hover:bg-[var(--fcs-surface-hover)] text-emerald-200/80'
 }`}
 >
 {preset.label}
 </button>
 ))}
 </div>
 </div>
 )}
 </div>
 </div>,
    document.body
  );
});

MobileBrushMenuSheet.displayName = 'MobileBrushMenuSheet';
