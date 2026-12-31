import React, { memo, useEffect, useRef } from 'react';
import { Lock } from 'lucide-react';
import { GlyphPreviewSvg } from '../GlyphPreviewSvg';
import { getThemeClasses } from '../../utils/theme';
import type { GlyphData, PixelDotShape } from '../../types';
import { formatKanjiReadingSummary } from '../../data/kanjiDictionary';
import { isGlyphWritten, type CharacterListItem } from './characterListData';
import {
  CHARACTER_LIST_CELL_MIN_WIDTH,
  type VirtualListSection,
} from './characterListVirtualLayout';

export type CharacterListThemeClasses = ReturnType<typeof getThemeClasses>;

export interface CharacterCellProps {
  item: CharacterListItem;
  glyph: GlyphData | undefined;
  unitsPerEm: number;
  pixelDotShape?: PixelDotShape;
  isSelected: boolean;
  onSelect: (code: number, char: string) => void;
  onContextMenu?: (e: React.MouseEvent, item: CharacterListItem) => void;
  themeClasses: CharacterListThemeClasses;
}

/**
 * One character in the specimen list. A written glyph shows its own
 * outlines (or pixel dots); an unwritten glyph shows the character itself in a faint
 * semi-transparent system font, so missing characters stay visible.
 */
export const CharacterCell = memo(
  ({ item, glyph, unitsPerEm, pixelDotShape, isSelected, onSelect, onContextMenu, themeClasses }: CharacterCellProps) => {
    const written = isGlyphWritten(glyph);
    const codeLabel = `U+${item.code.toString(16).toUpperCase().padStart(4, '0')}`;
    const readingSummary =
      item.code >= 0x3400 && !item.reading ? formatKanjiReadingSummary(item.char) : '';
    const nameSuffix = item.name ? ` ${item.name}` : readingSummary ? `（${readingSummary}）` : '';
    const hentaiganaCue =
      item.reading && item.jibo
        ? `${item.reading}・${item.jibo}`
        : item.reading || item.jibo || '';
    const longPressTimerRef = useRef<number | null>(null);
    const longPressTriggeredRef = useRef(false);
    const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);

    const clearLongPress = () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      touchStartPosRef.current = null;
    };

    useEffect(() => clearLongPress, []);

    return (
      <button
        type="button"
        onClick={() => {
          if (longPressTriggeredRef.current) {
            longPressTriggeredRef.current = false;
            return;
          }
          onSelect(item.code, item.char);
        }}
        onContextMenu={(e) => {
          if (onContextMenu) {
            e.stopPropagation();
            onContextMenu(e, item);
          }
        }}
        onTouchStart={(e) => {
          if (!onContextMenu || e.touches.length !== 1) return;
          const touch = e.touches[0];
          const el = e.currentTarget;
          const clientX = touch.clientX;
          const clientY = touch.clientY;
          longPressTriggeredRef.current = false;
          touchStartPosRef.current = { x: clientX, y: clientY };
          clearLongPress();
          longPressTimerRef.current = window.setTimeout(() => {
            longPressTriggeredRef.current = true;
            const syntheticEvent = {
              preventDefault: () => {},
              stopPropagation: () => {},
              clientX,
              clientY,
              currentTarget: el,
            } as unknown as React.MouseEvent;
            onContextMenu(syntheticEvent, item);
          }, 480);
        }}
        onTouchMove={(e) => {
          if (!touchStartPosRef.current || e.touches.length !== 1) return;
          const touch = e.touches[0];
          if (
            Math.abs(touch.clientX - touchStartPosRef.current.x) > 10 ||
            Math.abs(touch.clientY - touchStartPosRef.current.y) > 10
          ) {
            clearLongPress();
          }
        }}
        onTouchEnd={clearLongPress}
        onTouchCancel={clearLongPress}
        title={written ? `${item.char} ${codeLabel}${nameSuffix}` : `${item.char} ${codeLabel}${nameSuffix}（未作成）`}
        aria-label={written ? `${item.char} ${codeLabel}${nameSuffix}` : `${item.char} ${codeLabel}${nameSuffix} 未作成`}
        aria-pressed={isSelected}
        className={`relative w-full aspect-square min-w-0 rounded flex items-center justify-center cursor-pointer [contain:layout_style] border transition-colors overflow-hidden ${
          isSelected
            ? `${themeClasses.accentBadge} border-current`
            : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
        }`}
      >
        {glyph?.locked && (
          <Lock
            className="w-2.5 h-2.5 text-amber-500 absolute top-0.5 right-0.5 pointer-events-none"
            aria-hidden="true"
          />
        )}
        {written && glyph ? (
          <GlyphPreviewSvg
            contours={glyph.contours}
            pixelData={glyph.pixelData}
            pixelDotShape={pixelDotShape}
            unitsPerEm={unitsPerEm}
            className="w-full h-full p-[3px]"
          />
        ) : hentaiganaCue ? (
          <span className="flex flex-col items-center justify-center leading-none select-none w-full px-0.5 min-w-0">
            <span className="opacity-40 text-[18px] leading-none">{item.char}</span>
            <span className={`text-[10px] leading-tight mt-0.5 truncate max-w-full ${themeClasses.textMuted}`}>
              {hentaiganaCue}
            </span>
          </span>
        ) : (
          <span className="opacity-30 text-[20px] leading-none select-none">
            {item.char}
          </span>
        )}
      </button>
    );
  }
);

export function CharacterCells({
  chars,
  glyphs,
  unitsPerEm,
  pixelDotShape,
  selectedUnicode,
  onSelect,
  onContextMenu,
  themeClasses,
  minCellWidth = CHARACTER_LIST_CELL_MIN_WIDTH,
}: {
  chars: CharacterListItem[];
  glyphs: Record<number, GlyphData>;
  unitsPerEm: number;
  pixelDotShape?: PixelDotShape;
  selectedUnicode: number;
  onSelect: (code: number, char: string) => void;
  onContextMenu?: (e: React.MouseEvent, item: CharacterListItem) => void;
  themeClasses: CharacterListThemeClasses;
  minCellWidth?: number;
}) {
  return (
    <div
      className="grid gap-1 content-start"
      style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${minCellWidth}px, 1fr))` }}
    >
      {chars.map((item) => (
        <CharacterCell
          key={item.code}
          item={item}
          glyph={glyphs[item.code]}
          unitsPerEm={unitsPerEm}
          pixelDotShape={pixelDotShape}
          isSelected={selectedUnicode === item.code}
          onSelect={onSelect}
          onContextMenu={onContextMenu}
          themeClasses={themeClasses}
        />
      ))}
    </div>
  );
}

export function SectionHeader({
  section,
  themeClasses,
}: {
  section: VirtualListSection;
  themeClasses: CharacterListThemeClasses;
}) {
  const header = section.header;
  if (!header) return null;
  return (
    <div
      className={`flex items-center gap-1.5 px-1 h-7 text-xs ${themeClasses.textMuted}`}
    >
      <span className={`text-base font-bold leading-none ${themeClasses.textPrimary}`}>
        {header.char}
      </span>
      <span className="font-bold truncate">{header.name}</span>
      <span className="shrink-0 tabular-nums">
        {header.strokes}画・{header.count}字
      </span>
    </div>
  );
}
