import React, { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { Lock, MoreHorizontal, StickyNote } from 'lucide-react';
import { GlyphData, PixelDotShape } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { hasFilledPixelData, isGlyphCompleted } from '../../utils/glyphCompletion';
import { getGlyphColorLabelMeta, getGlyphStatusMeta } from '../../utils/glyphStatus';
import { groupContoursForRendering, getSafeGlyphViewBox } from '../../utils/path';
import { DAKUTEN_MAPPINGS } from '../../utils/dakutenHelper';
import { KANA_PAIRS } from '../../data/unicodeTables';
import { GridDensity, ContextMenuItem } from './types';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import { GlyphPreviewSvg } from '../GlyphPreviewSvg';

interface GlyphGridCardProps {
  item: ContextMenuItem;
  isSelected: boolean;
  glyphData?: GlyphData;
  isLight: boolean;
  themeClasses?: ThemeClasses;
  density: GridDensity;
  unitsPerEm?: number;
  pixelDotShape?: PixelDotShape;
  onSelectGlyph: (code: number, char: string) => void;
  onContextMenu: (e: React.MouseEvent, item: ContextMenuItem) => void;
}

export const GlyphGridCard = memo(
  ({
    item,
    isSelected,
    glyphData,
    isLight,
    themeClasses,
    density,
    unitsPerEm = 1000,
    pixelDotShape,
    onSelectGlyph,
    onContextMenu,
  }: GlyphGridCardProps) => {
    const strokeCount = glyphData?.contours?.length || 0;
    const hasContours = strokeCount > 0;
    const hasPixel = hasFilledPixelData(glyphData);
    // Same definition as the character list tab and the JIS progress:
    // see src/utils/glyphCompletion.ts.
    const isCompleted = isGlyphCompleted(glyphData);
    const renderGroups = useMemo(() => {
      if (!hasContours || !glyphData?.contours) return [];
      return groupContoursForRendering(glyphData.contours);
    }, [hasContours, glyphData?.contours]);

    const safeViewBox = useMemo(
      () => getSafeGlyphViewBox(glyphData?.contours, unitsPerEm),
      [glyphData?.contours, unitsPerEm]
    );

    const pair = KANA_PAIRS[item.char];
    const dakutenInfo = DAKUTEN_MAPPINGS[item.char];
    const statusMeta = getGlyphStatusMeta(glyphData?.status);
    const colorLabelMeta = getGlyphColorLabelMeta(glyphData?.colorLabel);
    const hasNotes = Boolean(glyphData?.notes && glyphData.notes.trim().length > 0);

    // Explicit card height and font sizing to prevent CSS Grid row track collapse and overlapping
    const cardDimensionClass =
      density === 'large'
        ? 'h-[92px] min-h-[92px]'
        : density === 'medium'
        ? 'h-[76px] min-h-[76px]'
        : 'h-[62px] min-h-[62px]';

    const fallbackFontSize =
      density === 'large'
        ? 'text-3xl'
        : density === 'medium'
        ? 'text-2xl'
        : 'text-lg';

    const { preferences } = useUserPreferences();

    const longPressTimerRef = useRef<number | null>(null);
    const longPressTriggeredRef = useRef(false);
    const longPressOpenedAtRef = useRef(0);
    const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);

    const clearLongPress = useCallback(() => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      touchStartPosRef.current = null;
    }, []);

    useEffect(() => clearLongPress, [clearLongPress]);

    const handleTouchStart = useCallback(
      (e: React.TouchEvent<HTMLDivElement>) => {
        if (e.touches.length !== 1) return;
        const targetEl = e.target as HTMLElement;
        if (targetEl.closest('button')) return;
        const touch = e.touches[0];
        const cardEl = e.currentTarget;
        const clientX = touch.clientX;
        const clientY = touch.clientY;
        longPressTriggeredRef.current = false;
        touchStartPosRef.current = { x: clientX, y: clientY };
        clearLongPress();
        longPressTimerRef.current = window.setTimeout(() => {
          longPressTriggeredRef.current = true;
          longPressOpenedAtRef.current = Date.now();
          const syntheticEvent = {
            preventDefault: () => {},
            stopPropagation: () => {},
            clientX,
            clientY,
            currentTarget: cardEl,
          } as unknown as React.MouseEvent;
          onContextMenu(syntheticEvent, item);
        }, preferences.longPressDelayMs ?? 480);
      },
      [clearLongPress, item, onContextMenu, preferences.longPressDelayMs]
    );

    const handleTouchMove = useCallback(
      (e: React.TouchEvent<HTMLDivElement>) => {
        if (!touchStartPosRef.current || e.touches.length !== 1) return;
        const touch = e.touches[0];
        const dx = Math.abs(touch.clientX - touchStartPosRef.current.x);
        const dy = Math.abs(touch.clientY - touchStartPosRef.current.y);
        if (dx > 10 || dy > 10) {
          clearLongPress();
        }
      },
      [clearLongPress]
    );

    return (
      <div
        role="button"
        tabIndex={0}
        aria-pressed={isSelected}
        onClick={(e) => {
          if (longPressTriggeredRef.current) {
            longPressTriggeredRef.current = false;
            return;
          }
          if (e.detail > 0) {
            e.currentTarget.blur();
          }
          onSelectGlyph(item.code, item.char);
        }}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectGlyph(item.code, item.char);
          }
        }}
        onContextMenu={(e) => {
          e.stopPropagation();
          if (longPressOpenedAtRef.current > 0 && Date.now() - longPressOpenedAtRef.current < 1000) {
            e.preventDefault();
            longPressOpenedAtRef.current = 0;
            return;
          }
          longPressOpenedAtRef.current = 0;
          onContextMenu(e, item);
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={clearLongPress}
        onTouchCancel={clearLongPress}
        title={`「${item.char}」 U+${item.code.toString(16).toUpperCase().padStart(4, '0')} (${item.code})${
          hasContours ? ` · 作成済 (${strokeCount}画)` : hasPixel ? ' · 作成済 (ドット)' : ' · 未作成'
        }${statusMeta ? ` · ${statusMeta.label}` : ''}${colorLabelMeta ? ` · ラベル:${colorLabelMeta.label}` : ''}${
          hasNotes ? ` · メモ: ${glyphData?.notes?.trim()}` : ''
        } - 右クリック・長押しでメニュー`}
        className={`group relative flex flex-col items-center justify-between p-1 rounded-lg border w-full ${cardDimensionClass} cursor-pointer [contain:layout_style] transition-colors duration-150 select-none overflow-hidden focus:outline-hidden focus-visible:ring-2 focus-visible:ring-emerald-500 ${
          isSelected
            ? isLight
              ? `${themeClasses?.cardBg || 'bg-white'} ${themeClasses?.accentBorder || 'border-emerald-600'} ring-2 ring-offset-1 ring-emerald-600/40 z-10 shadow-sm`
              : `${themeClasses?.cardBg || 'bg-[#18231c]'} ${themeClasses?.accentBorder || 'border-emerald-400'} ring-2 ring-offset-1 ring-offset-stone-900 ring-emerald-500/40 z-10 shadow-sm`
            : isCompleted
            ? isLight
              ? `${themeClasses?.cardBg || 'bg-white'} ${themeClasses?.border || 'border-stone-200'} ${themeClasses?.textPrimary || 'text-stone-900'} hover:border-emerald-400`
              : `${themeClasses?.cardBg || 'bg-[#18231c]'} ${themeClasses?.border || 'border-[#223026]'} ${themeClasses?.textPrimary || 'text-stone-100'} hover:border-emerald-400`
            : isLight
            ? `${themeClasses?.appBg || 'bg-stone-50/70'} ${themeClasses?.border || 'border-stone-200/80'} ${themeClasses?.textMuted || 'text-stone-400'} opacity-75 hover:opacity-100 hover:border-emerald-300`
            : `bg-stone-900/30 ${themeClasses?.border || 'border-[#1a251e]'} ${themeClasses?.textMuted || 'text-stone-500'} opacity-75 hover:opacity-100 hover:bg-[#18231c] hover:border-emerald-500/40`
        }`}
      >
        {colorLabelMeta && (
          <div
            className={`absolute top-0 inset-x-0 h-[3px] pointer-events-none z-20 ${colorLabelMeta.swatchClass}`}
            aria-hidden="true"
          />
        )}
        {/* Subtle Manuscript Guide Crosshairs */}
        <div className="absolute inset-0 pointer-events-none opacity-10">
          <div className="absolute left-1/2 top-0 bottom-0 w-px border-r border-dashed border-current" />
          <div className="absolute top-1/2 left-0 right-0 h-px border-b border-dashed border-current" />
        </div>

        {/* Top Header: Character label + Unicode Hex code + Status indicator */}
        <div className="w-full flex items-center justify-between px-1 pt-0.5 z-10 leading-none shrink-0 gap-0.5">
          <div className="flex items-baseline gap-1 min-w-0 truncate">
            {density !== 'compact' && item.code !== 0x3000 && item.code !== 0x0020 && (
              <span
                className={`font-sans text-[11px] font-bold leading-none shrink-0 ${
                  isSelected
                    ? themeClasses?.accentText || (isLight ? 'text-emerald-900' : 'text-emerald-300')
                    : isCompleted
                    ? themeClasses?.textPrimary || (isLight ? 'text-stone-900' : 'text-stone-100')
                    : themeClasses?.textMuted || (isLight ? 'text-stone-500' : 'text-stone-400')
                }`}
              >
                {item.char}
              </span>
            )}
            <span
              className={`font-mono text-[8.5px] tracking-tight truncate ${
                isSelected
                  ? `${themeClasses?.accentText || (isLight ? 'text-emerald-800' : 'text-emerald-300')} opacity-85 font-semibold`
                  : isCompleted
                  ? `${themeClasses?.textMuted || (isLight ? 'text-stone-500' : 'text-stone-400')} font-medium`
                  : `${themeClasses?.textMuted || (isLight ? 'text-stone-400' : 'text-stone-600')} opacity-80`
              }`}
            >
              {item.code.toString(16).toUpperCase().padStart(4, '0')}
            </span>
          </div>

          {/* Status Indicator */}
          <div className="flex items-center space-x-0.5 shrink-0">
            {hasNotes && (
              <span title={`メモ: ${glyphData?.notes?.trim()}`}>
                <StickyNote className="w-2.5 h-2.5 text-sky-700 dark:text-sky-400 shrink-0" />
              </span>
            )}
            {glyphData?.locked && (
              <span title="編集ロック中">
                <Lock className="w-2.5 h-2.5 text-amber-700 dark:text-amber-400 shrink-0" />
              </span>
            )}
            {statusMeta && statusMeta.id !== 'todo' && (
              <span
                className={`text-[8px] font-bold leading-none px-0.5 rounded ${statusMeta.textClass}`}
                title={`進捗: ${statusMeta.label}`}
              >
                {statusMeta.shortLabel}
              </span>
            )}
            {isCompleted ? (
              <span
                className={`inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                  isSelected
                    ? 'bg-current ' + (themeClasses?.accentText || (isLight ? 'text-emerald-600' : 'text-emerald-400'))
                    : isLight ? 'bg-emerald-600' : 'bg-emerald-400'
                }`}
                title={hasContours ? `作成済 (${strokeCount}画)` : '作成済 (ドット)'}
              />
            ) : (
              <span className="inline-block w-1 h-1 rounded-full bg-stone-300 dark:bg-stone-700 opacity-30 shrink-0" />
            )}
          </div>
        </div>

        {/* Single Center Character Display */}
        <div className="flex-1 flex items-center justify-center w-full min-h-0 min-w-0 overflow-hidden relative z-10 p-0.5 pointer-events-none">
          {hasContours && renderGroups.length > 0 ? (
            <svg
              viewBox={safeViewBox}
              preserveAspectRatio="xMidYMid meet"
              className="w-full h-full max-w-[88%] max-h-[88%] object-contain"
            >
              {renderGroups.map((group) => (
                <path
                  key={group.id}
                  d={group.d}
                  fill={
                    isSelected
                      ? themeClasses?.selectionStroke || (isLight ? '#065f46' : '#34d399')
                      : isLight
                      ? '#1f2937'
                      : '#ecfdf5'
                  }
                  stroke={
                    isSelected
                      ? isLight
                        ? '#047857'
                        : '#6ee7b7'
                      : isLight
                      ? '#374151'
                      : '#a7f3d0'
                  }
                  strokeWidth={1}
                  fillRule={group.fillRule}
                />
              ))}
            </svg>
          ) : hasPixel && glyphData?.pixelData ? (
            <GlyphPreviewSvg
              contours={undefined}
              pixelData={glyphData.pixelData}
              pixelDotShape={pixelDotShape}
              fill={
                isSelected
                  ? themeClasses?.selectionStroke || (isLight ? '#065f46' : '#34d399')
                  : isLight
                  ? '#1f2937'
                  : '#ecfdf5'
              }
              className="w-full h-full max-w-[88%] max-h-[88%] object-contain"
            />
          ) : item.code === 0x3000 ? (
            <div
              className={`text-[8px] sm:text-[9px] font-bold px-1 py-0.5 rounded border border-dashed text-center leading-tight whitespace-nowrap ${
                isSelected
                  ? isLight
                    ? 'bg-amber-200 border-amber-500 text-amber-950'
                    : 'bg-amber-900 border-amber-400 text-amber-100'
                  : isLight
                  ? `bg-amber-50 border-amber-300 text-amber-800 ${isCompleted ? '' : 'opacity-65'}`
                  : `bg-amber-950/60 border-amber-700 text-amber-300 ${isCompleted ? '' : 'opacity-65'}`
              }`}
            >
              全角空白
            </div>
          ) : item.code === 0x0020 ? (
            <div
              className={`text-[8px] sm:text-[9px] font-bold px-1 py-0.5 rounded border border-dashed text-center leading-tight whitespace-nowrap ${
                isSelected
                  ? isLight
                    ? 'bg-sky-200 border-sky-500 text-sky-950'
                    : 'bg-sky-900 border-sky-400 text-sky-100'
                  : isLight
                  ? `bg-sky-50 border-sky-300 text-sky-800 ${isCompleted ? '' : 'opacity-65'}`
                  : `bg-sky-950/60 border-sky-700 text-sky-300 ${isCompleted ? '' : 'opacity-65'}`
              }`}
            >
              半角空白
            </div>
          ) : (
            <span
              className={`${fallbackFontSize} font-normal leading-none select-none transition-opacity truncate ${
                isSelected
                  ? isLight
                    ? 'text-emerald-900 font-medium opacity-60'
                    : 'text-emerald-200 font-medium opacity-60'
                  : isCompleted
                  ? ''
                  : 'opacity-35'
              }`}
            >
              {item.char}
            </span>
          )}
        </div>

        {/* Bottom Bar: Mini badge if applicable */}
        <div className="w-full flex items-center justify-between px-1 pb-0.5 z-10 leading-none shrink-0 h-2.5">
          {hasContours ? (
            <span className={`text-[8px] font-mono font-bold opacity-85 ${themeClasses?.accentText || (isLight ? 'text-emerald-700' : 'text-emerald-400')}`}>
              {strokeCount}画
            </span>
          ) : hasPixel ? (
            <span className={`text-[7.5px] font-bold opacity-85 ${themeClasses?.accentText || (isLight ? 'text-emerald-700' : 'text-emerald-400')}`}>
              ドット
            </span>
          ) : dakutenInfo && dakutenInfo.type === 'seion' && dakutenInfo.daku ? (
            <span className={`text-[7px] font-semibold opacity-70 ${isLight ? 'text-amber-700' : 'text-amber-400'}`}>
              濁
            </span>
          ) : pair ? (
            <span className={`text-[7px] font-semibold opacity-70 ${isLight ? 'text-indigo-600' : 'text-indigo-400'}`}>
              小
            </span>
          ) : (
            <span />
          )}

          {/* Context menu button (visible on touch/mobile, hover-revealed on desktop) */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onContextMenu(e, item);
            }}
            title="メニューを開く"
            aria-label={`「${item.char}」のメニューを開く`}
            className="opacity-85 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100 min-w-[26px] min-h-[26px] -mr-1 -mb-1 sm:min-w-0 sm:min-h-0 sm:m-0 flex items-center justify-center p-0.5 rounded hover:bg-stone-300/40 dark:hover:bg-stone-700/40 text-stone-500 dark:text-stone-400 transition-opacity cursor-pointer"
          >
            <MoreHorizontal className="w-3 h-3 sm:w-2.5 sm:h-2.5" />
          </button>
        </div>
      </div>
    );
  },
  (prevProps, nextProps) => {
    return (
      prevProps.item.code === nextProps.item.code &&
      prevProps.item.char === nextProps.item.char &&
      prevProps.item.name === nextProps.item.name &&
      prevProps.isSelected === nextProps.isSelected &&
      prevProps.isLight === nextProps.isLight &&
      prevProps.density === nextProps.density &&
      prevProps.unitsPerEm === nextProps.unitsPerEm &&
      prevProps.pixelDotShape === nextProps.pixelDotShape &&
      prevProps.themeClasses === nextProps.themeClasses &&
      prevProps.glyphData === nextProps.glyphData &&
      prevProps.glyphData?.locked === nextProps.glyphData?.locked &&
      prevProps.glyphData?.status === nextProps.glyphData?.status &&
      prevProps.glyphData?.colorLabel === nextProps.glyphData?.colorLabel &&
      prevProps.glyphData?.notes === nextProps.glyphData?.notes &&
      prevProps.glyphData?.pixelData === nextProps.glyphData?.pixelData &&
      prevProps.glyphData?.contours?.length === nextProps.glyphData?.contours?.length &&
      prevProps.onSelectGlyph === nextProps.onSelectGlyph &&
      prevProps.onContextMenu === nextProps.onContextMenu
    );
  }
);
