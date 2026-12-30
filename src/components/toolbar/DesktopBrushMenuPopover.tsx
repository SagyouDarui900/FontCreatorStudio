import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Paintbrush,
  Sliders,
  X,
  Plus,
  Grid,
  Sparkles,
  Check,
} from 'lucide-react';
import {
  ToolMode,
  BrushStyle,
  UserPenPreset,
  GlyphData,
} from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { PEN_PRESETS } from '../../utils/path';
import { getBrushMenuDisplayWidth } from '../../utils/presetData';
import { analyzeProjectWritingStyle, ExtractedFontStyleProfile } from '../../utils/font/styleProfiler';
import { PEN_ICONS, PRESSURE_MODES, isCustomPenPreset } from './toolbarConstants';

export interface DesktopBrushMenuPopoverProps {
  isOpen: boolean;
  anchorTop: number;
  anchorLeft?: number;
  anchorRight?: number;
  onClose: () => void;
  brushStyle: BrushStyle;
  setBrushStyle?: (style: BrushStyle) => void;
  brushWidth: number;
  setBrushWidth: (width: number) => void;
  setToolMode: (mode: ToolMode) => void;
  pressureSensitivity?: 'high' | 'normal' | 'low' | 'off';
  onChangePressureSensitivity?: (val: 'high' | 'normal' | 'low' | 'off') => void;
  smoothingIntensity?: number;
  onChangeSmoothingIntensity?: (val: number) => void;
  stabilizerStrength?: number;
  onChangeStabilizerStrength?: (val: number) => void;
  activePenPreset?: UserPenPreset;
  customPresets: UserPenPreset[];
  onApplyPreset?: (preset: UserPenPreset) => void;
  onOpenPenPresetsModal?: () => void;
  onOpenPixelStudio?: () => void;
  projectGlyphs?: Record<number, GlyphData>;
  onGetProjectGlyphs?: () => Record<number, GlyphData>;
  unitsPerEm?: number;
  onApplyExtractedStyle?: (profile: ExtractedFontStyleProfile) => void;
  themeClasses: ThemeClasses;
  isLight: boolean;
  popoverRef?: React.RefObject<HTMLDivElement | null>;
}

export const DesktopBrushMenuPopover: React.FC<DesktopBrushMenuPopoverProps> = React.memo(({
  isOpen,
  anchorTop,
  anchorLeft,
  anchorRight,
  onClose,
  brushStyle,
  setBrushStyle,
  setBrushWidth: _setBrushWidth,
  setToolMode,
  pressureSensitivity = 'normal',
  onChangePressureSensitivity,
  smoothingIntensity = 50,
  onChangeSmoothingIntensity,
  stabilizerStrength = 0,
  onChangeStabilizerStrength,
  activePenPreset,
  customPresets,
  onApplyPreset,
  onOpenPenPresetsModal,
  onOpenPixelStudio,
  projectGlyphs,
  onGetProjectGlyphs,
  unitsPerEm = 1000,
  onApplyExtractedStyle,
  themeClasses,
  isLight,
  popoverRef,
}) => {
  const [extractedProfile, setExtractedProfile] = useState<ExtractedFontStyleProfile | null>(null);
  if (!isOpen || typeof document === 'undefined') return null;

  const isCustomPen = Boolean(
    isCustomPenPreset(activePenPreset) || !PEN_PRESETS.some((p) => p.id === brushStyle)
  );

  return createPortal(
    <div
      ref={popoverRef}
      style={{
        top: `${anchorTop}px`,
        ...(anchorLeft !== undefined ? { left: `${anchorLeft}px` } : {}),
        ...(anchorRight !== undefined ? { right: `${anchorRight}px` } : {}),
        maxHeight: `min(calc(100dvh - 16px), calc(100dvh - ${anchorTop}px - 16px))`,
      }}
      className={`fixed inset-x-3 max-w-sm mx-auto sm:inset-x-auto sm:bottom-auto sm:fixed ${
        anchorLeft === undefined && anchorRight === undefined ? 'sm:left-14 md:left-16' : ''
      } sm:w-80 z-50 p-2.5 pb-6 rounded-xl border shadow-2xl overflow-y-auto overscroll-contain touch-pan-y ${themeClasses.cardBg}`}
    >
      <div className={`px-2 py-1 text-[11px] font-bold border-b mb-1.5 flex items-center justify-between ${themeClasses.border}`}>
        <div className="flex items-center space-x-1.5">
          <span className={isLight ? 'text-emerald-800' : 'text-emerald-400'}>手書きペンの種類</span>
          {isCustomPen && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white font-bold text-[9px]">
              カスタムペン
            </span>
          )}
        </div>
        <div className="flex items-center space-x-1.5">
          {onOpenPenPresetsModal && (
            <button
              onClick={() => {
                onClose();
                onOpenPenPresetsModal();
              }}
              className="px-2 py-1 rounded-lg text-[10px] font-bold flex items-center space-x-1 bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              title="ペン作成・ブラシカスタマイズを開く"
            >
              <Sliders className="w-3 h-3" />
              <span>ペン作成・編集</span>
            </button>
          )}
          <button
            onClick={onClose}
            className="min-w-[36px] min-h-[36px] p-1 rounded-md flex items-center justify-center hover:bg-stone-200 dark:hover:bg-[var(--fcs-surface-hover)] opacity-70 hover:opacity-100 cursor-pointer"
            title="閉じる"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="space-y-1 max-h-[min(340px,42dvh)] overflow-y-auto overscroll-contain touch-pan-y pr-1">
        {/* Custom User Pens */}
        {customPresets.length > 0 && (
          <div className="mb-2 pb-2 border-b border-stone-200/80 dark:border-[var(--fcs-border)]">
            <div className="px-1.5 pb-1 text-[10px] font-bold text-emerald-800 dark:text-emerald-400 uppercase tracking-wider flex items-center justify-between">
              <span>自作カスタムペン ({customPresets.length})</span>
              <span className="text-[9px] font-normal opacity-70">マイプリセット</span>
            </div>
            <div className="space-y-1">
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
                    className={`w-full text-left p-2 rounded-xl flex items-start space-x-2.5 cursor-pointer ${
                      isSelected
                        ? `${themeClasses.activeTool} font-bold border`
                        : themeClasses.activeToolHover
                    }`}
                  >
                    <div
                      className={`p-1.5 rounded-lg mt-0.5 ${
                        isSelected
                          ? isLight
                            ? 'bg-emerald-700 text-white'
                            : 'bg-emerald-500 text-stone-950'
                          : isLight
                          ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-300'
                          : 'bg-[var(--fcs-surface-card)] text-emerald-400'
                      }`}
                    >
                      <PIcon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold truncate">{preset.name}</span>
                        <span className="text-[10px] font-mono opacity-70 shrink-0 ml-1">
                          太さ {preset.brushWidth}px
                        </span>
                      </div>
                      <p className="text-[10.5px] leading-relaxed opacity-75 mt-0.5 font-normal truncate">
                        筆圧: {preset.pressureSensitivity} · スムーズ: {preset.smoothingIntensity ?? 50}%
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Built-in Standard Pens */}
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
                // Do not overwrite the width with the preset default:
                // setBrushStyle (handleChangeBrushStyle) restores the
                // width saved for the selected style.
                setBrushStyle?.(preset.id);
                setToolMode('brush');
                onClose();
              }}
              className={`w-full text-left p-2 rounded-xl flex items-start space-x-2.5 cursor-pointer ${
                isSelected
                  ? `${themeClasses.activeTool} font-bold border`
                  : themeClasses.activeToolHover
              }`}
            >
              <div
                className={`p-1.5 rounded-lg mt-0.5 ${
                  isSelected
                    ? isLight
                      ? 'bg-emerald-700 text-white'
                      : 'bg-emerald-500 text-stone-950'
                    : isLight
                    ? 'bg-stone-100 text-stone-600'
                    : 'bg-[var(--fcs-surface-card)] text-emerald-400'
                }`}
              >
                <PIcon className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">{preset.name}</span>
                  <span className="text-[10px] font-mono opacity-70">太さ {getBrushMenuDisplayWidth(preset.id)}px</span>
                </div>
                <p className="text-[10.5px] leading-relaxed opacity-75 mt-0.5 font-normal">
                  {preset.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Dedicated Pixel Font Studio Launcher */}
      {onOpenPixelStudio && (
        <button
          onClick={() => {
            onClose();
            onOpenPixelStudio();
          }}
          className={`w-full mt-1.5 py-2 px-2.5 rounded-xl text-xs font-bold border flex items-center justify-center space-x-1.5 cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.activeToolHover}`}
          title="グリッド上でドットを配置し、ピクセルフォントを作字します"
        >
          <Grid className={`w-3.5 h-3.5 ${themeClasses.accentText}`} />
          <span>ピクセルフォント作成</span>
        </button>
      )}

      {/* Add Custom Brush / Preset Trigger */}
      {onOpenPenPresetsModal && (
        <button
          onClick={() => {
            onClose();
            onOpenPenPresetsModal();
          }}
          className={`w-full mt-2 py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 cursor-pointer ${themeClasses.accentBtn}`}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>カスタムブラシを作成・編集</span>
        </button>
      )}

      {/* Project Style Profiler Trigger */}
      {(projectGlyphs || onGetProjectGlyphs) && (
        <div className="mt-2 pt-2 border-t border-stone-200 dark:border-[var(--fcs-border)] px-1 space-y-1.5">
          <button
            type="button"
            onClick={() => {
              const glyphs = onGetProjectGlyphs ? onGetProjectGlyphs() : projectGlyphs;
              if (!glyphs) return;
              const profile = analyzeProjectWritingStyle(glyphs, unitsPerEm);
              setExtractedProfile(profile);
            }}
            className={`w-full py-1.5 px-2 rounded-lg text-[11px] font-bold border flex items-center justify-center gap-1.5 cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          >
            <Sparkles className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
            <span>作字済みから標準スタイルを抽出</span>
          </button>
          {extractedProfile && (
            <div className={`p-2 rounded-lg border text-[10.5px] space-y-1 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
              <div className="font-mono tabular-nums">
                線幅 約{extractedProfile.avgStrokeWidthPx}px · 全体字面 {extractedProfile.overallFaceRatioPct}%
                {extractedProfile.kanaFaceRatioPct !== null ? ` · かな ${extractedProfile.kanaFaceRatioPct}%` : ''}
              </div>
              {onApplyExtractedStyle && (
                <button
                  type="button"
                  onClick={() => {
                    onApplyExtractedStyle(extractedProfile);
                    onClose();
                  }}
                  className={`w-full py-1 px-2 rounded-md text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer ${themeClasses.accentBtn}`}
                >
                  <Check className="w-3 h-3 shrink-0" />
                  <span>ペン太さ・ガイド枠に反映</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Apple Pencil & Stylus Pressure Sensitivity Settings */}
      <div className="mt-2 pt-2 border-t border-stone-200 dark:border-[var(--fcs-border)] px-1">
        <div className="flex items-center justify-between text-[11px] mb-1.5 font-bold">
          <span className="flex items-center space-x-1">
            <span>筆圧感度 (Apple Pencil / ペン)</span>
          </span>
          <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
            {pressureSensitivity === 'high'
              ? '高'
              : pressureSensitivity === 'normal'
              ? '標準'
              : pressureSensitivity === 'low'
              ? '低'
              : 'OFF'}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {PRESSURE_MODES.map((mode) => (
            <button
              key={mode.id}
              onClick={() => onChangePressureSensitivity?.(mode.id)}
              className={`py-1 px-1 rounded-lg text-center border cursor-pointer ${
                (pressureSensitivity || 'normal') === mode.id
                  ? `${themeClasses.activeTool} font-bold`
                  : `${themeClasses.subtoolbarBg} ${themeClasses.activeToolHover}`
              }`}
            >
              <div className="text-[10.5px] font-bold leading-none">{mode.label}</div>
              <div className="text-[8px] opacity-70 leading-none mt-0.5">{mode.desc}</div>
            </button>
          ))}
        </div>
        <p className="text-[9.5px] opacity-70 mt-1.5 leading-relaxed">
          スタイラスペンの筆圧・速度の入力に対応しています。
        </p>
      </div>

      {/* Real-time Hand-jitter & Stroke Smoothing Intensity */}
      <div className="mt-2 pt-2 border-t border-stone-200 dark:border-[var(--fcs-border)] px-1">
        <div className="flex items-center justify-between text-[11px] mb-1 font-bold">
          <span className="flex items-center space-x-1">
            <span>手ブレ補正強度 (Smoothing)</span>
          </span>
          <span className="text-[10.5px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
            {smoothingIntensity === 0
              ? 'OFF (0%)'
              : smoothingIntensity <= 25
              ? `${smoothingIntensity}% (弱)`
              : smoothingIntensity <= 60
              ? `${smoothingIntensity}% (標準)`
              : smoothingIntensity <= 85
              ? `${smoothingIntensity}% (強)`
              : `${smoothingIntensity}% (最大)`}
          </span>
        </div>
        <div className="flex items-center space-x-2 my-1">
          <span className="text-[9px] opacity-60">OFF</span>
          <input
            type="range"
            min="0"
            max="100"
            step="5"
            value={smoothingIntensity ?? 0}
            onChange={(e) => onChangeSmoothingIntensity?.(Number(e.target.value))}
            className="flex-1 accent-emerald-600 dark:accent-emerald-400 cursor-pointer h-1.5 bg-stone-200 dark:bg-[var(--fcs-surface-active)] rounded-lg"
          />
          <span className="text-[9px] opacity-60">100%</span>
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
              onClick={() => onChangeSmoothingIntensity?.(preset.val)}
              className={`py-1 px-0.5 rounded text-[9.5px] font-bold text-center border cursor-pointer ${
                smoothingIntensity === preset.val
                  ? themeClasses.activeTool
                  : `${themeClasses.subtoolbarBg} ${themeClasses.activeToolHover}`
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <p className="text-[9.5px] opacity-70 mt-1.5 leading-relaxed">
          文字を書く際の細かな手の震えやガタつきをリアルタイムに抑制し、滑らかな筆跡を形成します。
        </p>
      </div>

      {/* Pulled-String (Lazy-String) Real-Time Stabilizer */}
      {onChangeStabilizerStrength && (
        <div className="mt-2 pt-2 border-t border-stone-200 dark:border-[var(--fcs-border)] px-1">
          <div className="flex items-center justify-between text-[11px] mb-1 font-bold">
            <span>ひも引き手ぶれ補正 (Lazy Brush)</span>
            <span className="text-[10.5px] font-mono font-bold text-amber-600 dark:text-amber-400">
              {stabilizerStrength === 0
                ? 'OFF (0%)'
                : `${stabilizerStrength}%`}
            </span>
          </div>
          <div className="flex items-center space-x-2 my-1">
            <span className="text-[9px] opacity-60">OFF</span>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={stabilizerStrength}
              onChange={(e) => onChangeStabilizerStrength(Number(e.target.value))}
              className="flex-1 accent-amber-600 dark:accent-amber-400 cursor-pointer h-1.5 bg-stone-200 dark:bg-[var(--fcs-surface-active)] rounded-lg"
            />
            <span className="text-[9px] opacity-60">100%</span>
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
                className={`py-1 px-0.5 rounded text-[9.5px] font-bold text-center border cursor-pointer ${
                  stabilizerStrength === preset.val
                    ? themeClasses.activeTool
                    : `${themeClasses.subtoolbarBg} ${themeClasses.activeToolHover}`
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <p className="text-[9.5px] opacity-70 mt-1.5 leading-relaxed">
            ペン先に仮想の「ひも」をつけて描画し、緩やかな曲線やはらいのブレを抑えます。
          </p>
        </div>
      )}
    </div>,
    document.body
  );
});

DesktopBrushMenuPopover.displayName = 'DesktopBrushMenuPopover';
