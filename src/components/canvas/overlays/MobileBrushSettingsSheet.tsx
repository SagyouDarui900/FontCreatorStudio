import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Ruler, Sliders, ChevronRight } from 'lucide-react';
import { BrushStyle } from '../../../types';
import { getThemeClasses, ThemeMode } from '../../../utils/theme';
import { PEN_PRESETS } from '../../../utils/path';
import { useDialogFocusTrap } from '../../modals/ModalStackFrame';
import { useCloseOnDesktopViewport } from './useCloseOnDesktopViewport';

export interface MobileBrushSettingsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  theme?: ThemeMode;
  isLight: boolean;
  brushWidth: number;
  onChangeBrushWidth?: (w: number) => void;
  pressureSensitivity?: 'high' | 'normal' | 'low' | 'off';
  onChangePressureSensitivity?: (val: 'high' | 'normal' | 'low' | 'off') => void;
  smoothingIntensity?: number;
  onChangeSmoothingIntensity?: (val: number) => void;
  stabilizerStrength?: number;
  onChangeStabilizerStrength?: (val: number) => void;
  brushStraightMode: boolean;
  setBrushStraightMode: (val: boolean) => void;
  showCanvasToast: (msg: string, sub?: string) => void;
  brushStyle?: BrushStyle;
  onChangeBrushStyle?: (style: BrushStyle) => void;
  onOpenPenPresetsModal?: () => void;
}

export const MobileBrushSettingsSheet: React.FC<MobileBrushSettingsSheetProps> = React.memo(
  ({
    isOpen,
    onClose,
    theme,
    isLight,
    brushWidth,
    onChangeBrushWidth,
    pressureSensitivity = 'high',
    onChangePressureSensitivity,
    smoothingIntensity = 50,
    onChangeSmoothingIntensity,
    stabilizerStrength = 0,
    onChangeStabilizerStrength,
    brushStraightMode,
    setBrushStraightMode,
    showCanvasToast,
    brushStyle = 'brush',
    onChangeBrushStyle,
    onOpenPenPresetsModal,
  }) => {
    const dialogRef = useRef<HTMLDivElement>(null);
    useDialogFocusTrap(dialogRef, isOpen, onClose);
    useCloseOnDesktopViewport(isOpen, onClose);

    if (!isOpen || typeof document === 'undefined') return null;

    const themeClasses = getThemeClasses(theme || (isLight ? 'light' : 'dark'));

    return createPortal(
      <div className="sm:hidden fixed inset-0 z-50 flex flex-col justify-end">
        <div aria-hidden="true" className="fixed inset-0 bg-black/60 anim-fade" onClick={onClose} />
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="手書きペンの種類と太さ"
          data-allow-native-scroll="true"
          className={`relative z-10 w-full rounded-t-2xl border-t shadow-2xl max-h-[85dvh] flex flex-col overflow-hidden anim-slide-up ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
        >
          <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-stone-200 dark:border-stone-800 shrink-0">
            <div className="font-bold text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <span>手書きペンの種類と太さ</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">

          {/* Stroke Width Slider */}
          <div className="mb-4">
            <div className="flex items-center justify-between text-xs font-bold mb-1.5">
              <span className="text-stone-500 dark:text-stone-400">線の太さ (Stroke Width)</span>
              <span className="font-mono text-emerald-600 dark:text-emerald-400 text-sm">{brushWidth} px</span>
            </div>
            <input
              type="range"
              min={4}
              max={150}
              value={brushWidth}
              onChange={(e) => onChangeBrushWidth?.(parseInt(e.target.value, 10))}
              className="w-full accent-emerald-600 h-2 bg-stone-200 dark:bg-stone-800 rounded-lg appearance-none cursor-pointer touch-pan-x"
            />
            <div className="flex items-center justify-between mt-1.5">
              {[8, 16, 28, 48, 80, 120].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => onChangeBrushWidth?.(w)}
                  className={`px-2 py-0.5 rounded text-[11px] font-bold border transition-colors ${
                    brushWidth === w
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-stone-100 dark:bg-stone-900 border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                  }`}
                >
                  {w}px
                </button>
              ))}
            </div>
          </div>

          {/* Pressure Sensitivity Control */}
          <div className="mb-4">
            <div className="flex items-center justify-between text-xs font-bold mb-1.5">
              <span className="text-stone-500 dark:text-stone-400">筆圧感知 (Pressure Sensitivity)</span>
              <span
                className={`font-mono text-xs px-1.5 py-0.5 rounded font-bold ${
                  pressureSensitivity !== 'off'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                    : 'bg-stone-200 text-stone-600 dark:bg-stone-800 dark:text-stone-400'
                }`}
              >
                {pressureSensitivity !== 'off' ? '有効 (ON)' : '無効 (OFF)'}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[
                { id: 'off', label: 'OFF' },
                { id: 'low', label: '低' },
                { id: 'normal', label: '標準' },
                { id: 'high', label: '高' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangePressureSensitivity?.(item.id as 'high' | 'normal' | 'low' | 'off')}
                  className={`py-1.5 px-1 rounded-lg text-xs font-bold border transition-colors text-center ${
                    pressureSensitivity === item.id
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-stone-100 dark:bg-stone-900 border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Smoothing Intensity Control */}
          <div className="mb-4">
            <div className="flex items-center justify-between text-xs font-bold mb-1.5">
              <span className="text-stone-500 dark:text-stone-400">手ブレ補正強度 (Smoothing)</span>
              <span className="font-mono text-xs px-1.5 py-0.5 rounded font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                {smoothingIntensity === 0 ? 'OFF (0%)' : `${smoothingIntensity}%`}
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
                className="flex-1 h-2 bg-stone-200 dark:bg-stone-700 rounded-lg cursor-pointer accent-emerald-600 touch-pan-x"
              />
              <span className="text-[10px] opacity-60">100%</span>
            </div>
            <div className="grid grid-cols-5 gap-1 mt-1.5">
              {[
                { val: 0, label: 'OFF' },
                { val: 25, label: '弱' },
                { val: 50, label: '標準' },
                { val: 75, label: '強' },
                { val: 100, label: '最大' },
              ].map((preset) => (
                <button
                  key={preset.val}
                  type="button"
                  onClick={() => onChangeSmoothingIntensity?.(preset.val)}
                  className={`py-1 rounded text-[10px] font-bold border transition-colors text-center ${
                    smoothingIntensity === preset.val
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-stone-100 dark:bg-stone-900 border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Pulled-String (Lazy-String) Real-Time Stabilizer */}
          {onChangeStabilizerStrength && (
            <div className="mb-4">
              <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                <span className="text-stone-500 dark:text-stone-400">
                  ひも引き手ぶれ補正 (Lazy Brush)
                </span>
                <span className="font-mono text-xs px-1.5 py-0.5 rounded font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200">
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
                  className="flex-1 h-2 bg-stone-200 dark:bg-stone-700 rounded-lg cursor-pointer accent-amber-600 touch-pan-x"
                />
                <span className="text-[10px] opacity-60">100%</span>
              </div>
              <div className="grid grid-cols-4 gap-1 mt-1.5">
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
                    className={`py-1 rounded text-[10px] font-bold border transition-colors text-center ${
                      stabilizerStrength === preset.val
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-stone-100 dark:bg-stone-900 border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Straight Ruler Line Assist Toggle for Mobile */}
          <div className="mb-4">
            <div className="flex items-center justify-between text-xs font-bold mb-1.5">
              <span className="text-stone-500 dark:text-stone-400">定規直線モード (Straight Line)</span>
              <span
                className={`font-mono text-xs px-1.5 py-0.5 rounded font-bold ${
                  brushStraightMode
                    ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200'
                    : 'bg-stone-200 text-stone-600 dark:bg-stone-800 dark:text-stone-400'
                }`}
              >
                {brushStraightMode ? '有効 (ON)' : '無効 (OFF)'}
              </span>
            </div>
            <button
              type="button"
              aria-pressed={brushStraightMode}
              onClick={() => {
                const next = !brushStraightMode;
                setBrushStraightMode(next);
                showCanvasToast(
                  next
                    ? '定規直線モードをONにしました (ドラッグで水平・垂直・45度の直線を引けます)'
                    : '定規直線モードをOFFにしました'
                );
              }}
              className={`w-full py-2 px-3 rounded-lg text-xs font-bold border transition-colors flex items-center justify-center gap-2 ${
                brushStraightMode
                  ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                  : 'bg-stone-100 dark:bg-stone-900 border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300'
              }`}
            >
              <Ruler className="w-4 h-4" />
              <span>{brushStraightMode ? '定規直線モード: ON (手ブレなし直線)' : '定規直線モード: OFF (通常手書き)'}</span>
            </button>
          </div>

          {/* Pen Presets Grid */}
          <div>
            <div className="font-bold text-xs text-stone-500 dark:text-stone-400 mb-2">ペンの種類</div>
            <div className="grid grid-cols-2 gap-2">
              {PEN_PRESETS.map((preset) => {
                const isSelected = brushStyle === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      // Do not overwrite the width with the preset default:
                      // onChangeBrushStyle restores the width saved for the
                      // selected style, as the desktop brush menu does.
                      onChangeBrushStyle?.(preset.id);
                      onClose();
                    }}
                    className={`p-2.5 rounded-xl border text-left transition-colors ${
                      isSelected
                        ? isLight
                          ? 'bg-emerald-100/90 text-emerald-950 font-bold border-emerald-400 ring-1 ring-emerald-400'
                          : 'bg-emerald-950/80 text-emerald-200 font-bold border-emerald-600 ring-1 ring-emerald-600'
                        : isLight
                        ? 'bg-stone-50 hover:bg-emerald-50/50 border-stone-200 text-stone-700'
                        : 'bg-stone-900/60 hover:bg-[var(--fcs-surface-hover)] border-stone-800 text-emerald-300'
                    }`}
                  >
                    <div className="font-bold text-xs flex items-center justify-between gap-1">
                      <span className="min-w-0 truncate">{preset.name}</span>
                      {isSelected && <span className="shrink-0 text-[10px] text-emerald-600 dark:text-emerald-400">選択中</span>}
                    </div>
                    <div className="text-[10px] opacity-75 mt-0.5 truncate">{preset.description}</div>
                  </button>
                );
              })}
            </div>
            {onOpenPenPresetsModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPenPresetsModal();
                }}
                className={`mt-3 w-full p-2.5 rounded-xl border text-xs font-bold flex items-center justify-between cursor-pointer ${
                  isLight
                    ? 'bg-stone-100 hover:bg-stone-200/80 border-stone-300 text-stone-900'
                    : 'bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)] border-[var(--fcs-border-strong)] text-stone-100'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>カスタムペン作成・プリセット管理</span>
                </span>
                <ChevronRight className="w-4 h-4 text-stone-400" />
              </button>
            )}
          </div>
          </div>
        </div>
      </div>,
      document.body
    );
  }
);
