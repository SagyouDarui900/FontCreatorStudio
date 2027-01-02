import React from 'react';
import { Paintbrush, Layers, Minus, Plus } from 'lucide-react';
import { BrushStyle } from '../../types';
import { ThemeClasses, getThemeClasses } from '../../utils/theme';

const isPressureSensitivity = (value: string): value is 'high' | 'normal' | 'low' | 'off' =>
  ['high', 'normal', 'low', 'off'].includes(value);

/**
 * Brush styles selectable in the radical studio (M2). Every id is a
 * real BrushStyle: the list is typed without `as BrushStyle` casts, so
 * the type checker rejects a style that does not exist. The labels use
 * the same Japanese short names as the main canvas pen presets
 * (PEN_PRESETS in utils/path/pressure.ts); the button renders the first
 * space-separated token. The eight newer styles (mincho_nib,
 * reisho_chisel, g_pen, pixel_dot, bristle, reed, round_nib,
 * fine_brush) are selectable here, as on the main canvas. The former
 * entries 'mincho', 'gothic' and 'plain' do not exist in BrushStyle and
 * drew an identical uniform line, so they were removed.
 */
export const RADICAL_BRUSH_STYLE_OPTIONS: { id: BrushStyle; label: string }[] = [
  { id: 'brush', label: '毛筆 (Calligraphy)' },
  { id: 'mincho_nib', label: '明朝筆 (Mincho Nib)' },
  { id: 'marker', label: 'マーカー (Chisel)' },
  { id: 'sumi', label: '墨筆 (Sumi)' },
  { id: 'signpen', label: 'サインペン (Signpen)' },
  { id: 'marumoji', label: '丸文字 (Marumoji)' },
  { id: 'fountain', label: '万年筆 (Fountain)' },
  { id: 'reisho_chisel', label: '隷書筆 (Reisho)' },
  { id: 'g_pen', label: 'Gペン (G Pen)' },
  { id: 'pixel_dot', label: 'ピクセル筆 (Pixel)' },
  { id: 'bristle', label: '刷毛 (Bristle)' },
  { id: 'reed', label: '葦ペン (Reed)' },
  { id: 'round_nib', label: '丸ペン (Round Nib)' },
  { id: 'fine_brush', label: '面相筆 (Fine Brush)' },
];

export interface RadicalBrushSettingsGroupProps {
  isLight: boolean;
  themeClasses?: ThemeClasses;
  brushStyle: BrushStyle;
  setBrushStyle: (style: BrushStyle) => void;
  isAutoUnionMode: boolean;
  setIsAutoUnionMode: (mode: boolean) => void;
  brushWidth: number;
  setBrushWidth: React.Dispatch<React.SetStateAction<number>>;
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  setPressureSensitivity: (val: 'high' | 'normal' | 'low' | 'off') => void;
  isStraightMode: boolean;
  setIsStraightMode: (mode: boolean) => void;
}

export const RadicalBrushSettingsGroup: React.FC<RadicalBrushSettingsGroupProps> = ({
  isLight,
  themeClasses,
  brushStyle,
  setBrushStyle,
  isAutoUnionMode,
  setIsAutoUnionMode,
  brushWidth,
  setBrushWidth,
  pressureSensitivity,
  setPressureSensitivity,
  isStraightMode,
  setIsStraightMode,
}) => {
  const tc = themeClasses ?? getThemeClasses(isLight ? 'light' : 'dark');
  const toggleInactiveClass = `bg-[var(--fcs-surface-card)] ${tc.border} ${tc.textMuted}`;

  return (
 <div className="flex items-center space-x-2.5 sm:space-x-4 shrink-0 w-full justify-between">
 <div className="flex items-center space-x-2 shrink-0">
 <span className={`text-[11px] font-bold shrink-0 flex items-center space-x-1 ${tc.textMuted}`}>
 <Paintbrush className={`w-3.5 h-3.5 ${tc.accentText}`} />
 <span>筆スタイル:</span>
 </span>

 {/* Brush Style Selector Pills */}
 <div className={`flex items-center space-x-1 bg-[var(--fcs-surface-card)] p-0.5 rounded-lg border ${tc.border} overflow-x-auto`}>
 {RADICAL_BRUSH_STYLE_OPTIONS.map((b) => (
 <button
 key={b.id}
 onClick={() => setBrushStyle(b.id)}
 className={`shrink-0 px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
 brushStyle === b.id
 ? tc.activeTool
 : `${tc.textMuted} ${tc.activeToolHover}`
 }`}
 >
 {b.label.split(' ')[0]}
 </button>
 ))}
 </div>

 {/* Quick Auto-Union Switch for Brush */}
 <button
 onClick={() => setIsAutoUnionMode(!isAutoUnionMode)}
 className={`px-2 py-0.5 rounded text-[11px] font-bold border transition-colors flex items-center space-x-1 shrink-0 ${
 isAutoUnionMode ? tc.accentBadge : toggleInactiveClass
 }`}
 title="描画したストロークを既存の部首パーツに自動合成・合体します"
 >
 <Layers className={`w-3 h-3 ${tc.accentText}`} />
 <span>合体加筆: {isAutoUnionMode ? 'ON' : 'OFF'}</span>
 </button>
 </div>

 {/* Brush Width Stepper & Slider */}
              <div className={`flex items-center space-x-1.5 sm:space-x-2 shrink-0 px-2 py-0.5 rounded-lg bg-[var(--fcs-surface-card)] border ${tc.border}`}>
                <span className={`text-[11px] font-bold shrink-0 ${tc.textMuted}`}>
                  太さ:
                </span>
                <button
                  type="button"
                  onClick={() => setBrushWidth((w) => Math.max(2, w - (w > 20 ? 4 : 2)))}
                  disabled={brushWidth <= 2}
                  className={`w-5 h-5 rounded flex items-center justify-center font-bold bg-[var(--fcs-surface)] border ${tc.border} ${tc.textPrimary} ${tc.activeToolHover} disabled:opacity-30 transition-colors`}
                  title="線を細く (-2px / -4px)"
                >
                  <Minus className="w-2.5 h-2.5" />
                </button>
                <input
                  type="range"
                  min={2}
                  max={120}
                  step={2}
                  value={brushWidth}
                  onChange={(e) => setBrushWidth(Number(e.target.value))}
                  className="w-14 sm:w-20 accent-emerald-600 h-1.5 cursor-pointer touch-none"
                  title={`太さ: ${brushWidth}px`}
                />
                <button
                  type="button"
                  onClick={() => setBrushWidth((w) => Math.min(120, w + (w >= 20 ? 4 : 2)))}
                  disabled={brushWidth >= 120}
                  className={`w-5 h-5 rounded flex items-center justify-center font-bold bg-[var(--fcs-surface)] border ${tc.border} ${tc.textPrimary} ${tc.activeToolHover} disabled:opacity-30 transition-colors`}
                  title="線を太く (+2px / +4px)"
                >
                  <Plus className="w-2.5 h-2.5" />
                </button>
                <span className={`font-mono tabular-nums font-bold text-[11px] min-w-[34px] text-center ${tc.accentText}`}>
                  {brushWidth}px
                </span>

                {/* Quick Preset Selector Dropdown */}
                <select
                  value=""
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    if (!isNaN(val)) setBrushWidth(val);
                  }}
                  className={`text-[10px] font-mono font-bold px-1 py-0.5 rounded border ${tc.border} bg-[var(--fcs-surface)] ${tc.textPrimary} cursor-pointer outline-hidden`}
                  title="定型太さプリセット"
                >
                  <option value="" disabled hidden>プリセット</option>
                  <option value="8">8px (極細)</option>
                  <option value="16">16px (細)</option>
                  <option value="24">24px (中細)</option>
                  <option value="36">36px (標準)</option>
                  <option value="48">48px (太)</option>
                  <option value="64">64px (特太)</option>
                  <option value="80">80px (極太)</option>
                </select>
              </div>

              {/* Pressure Sensitivity & Straight Mode */}
 <div className="flex items-center space-x-1.5 shrink-0">
 <span className={`text-[11px] font-bold shrink-0 hidden xl:inline ${tc.textMuted}`}>
 筆圧:
 </span>
 <select
 value={pressureSensitivity}
 onChange={(e) => {
   if (isPressureSensitivity(e.target.value)) {
     setPressureSensitivity(e.target.value);
   }
 }}
 className={`text-[11px] font-semibold px-2 py-0.5 rounded border outline-hidden bg-[var(--fcs-surface-card)] ${tc.border} ${tc.textPrimary}`}
 title="ペンタブレットの筆圧または描画速度に応じた線の強弱シミュレーション"
 >
 <option value="high">感度: 高 (強弱強)</option>
 <option value="normal">感度: 標準 (自然)</option>
 <option value="low">感度: 低 (穏やか)</option>
 <option value="off">固定幅 (均一)</option>
 </select>

 {/* Straight Mode Toggle */}
 <button
 onClick={() => setIsStraightMode(!isStraightMode)}
 className={`px-2 py-0.5 rounded text-[11px] font-semibold border transition-colors ${
 isStraightMode ? tc.accentBadge : toggleInactiveClass
 }`}
 title="直線ストロークモード (Shiftキー併用可能)"
 >
 直線: {isStraightMode ? 'ON' : 'OFF'}
 </button>
 </div>
 </div>
  );
};
