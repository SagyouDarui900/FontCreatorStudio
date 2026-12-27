import React, { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Copy, Clipboard, Wand2, ArrowRightLeft, Trash2, Lock, Spline } from 'lucide-react';
import { FontProject } from '../../types';
import { ThemeMode, getThemeClasses } from '../../utils/theme';
import { DAKUTEN_MAPPINGS } from '../../utils/dakutenHelper';
import { KANA_PAIRS } from '../../data/unicodeTables';
import { hasFilledPixelData } from '../../utils/glyphCompletion';
import { ContextMenuState } from './types';

/**
 * Clamp bounds in client coordinates. With pinch-zoom or a visible virtual
 * keyboard, the visual viewport is smaller than the layout viewport, so
 * `window.innerWidth` / `innerHeight` alone would let the menu overflow the
 * visible area. Falls back to the layout viewport where `visualViewport`
 * is unavailable.
 */
function getVisualViewportBounds(): {
  width: number;
  height: number;
  offsetLeft: number;
  offsetTop: number;
} {
  const vv = typeof window !== 'undefined' ? window.visualViewport : undefined;
  return {
    width: vv?.width || window.innerWidth,
    height: vv?.height || window.innerHeight,
    offsetLeft: vv?.offsetLeft ?? 0,
    offsetTop: vv?.offsetTop ?? 0,
  };
}

interface GlyphGridContextMenuProps {
  contextMenu: ContextMenuState | null;
  onClose: () => void;
  isLight: boolean;
  theme?: ThemeMode;
  project: FontProject;
  hasClipboard?: boolean;
  contextMenuRef: React.RefObject<HTMLDivElement | null>;
  onSelectGlyph: (code: number, char: string) => void;
  onCopyGlyph: (code: number) => void;
  onPasteGlyph: (code: number) => void;
  onClearGlyph: (code: number) => void;
  onOptimizeGlyph?: (code: number) => void;
  onGenerateDakutenTarget?: (targetChar: string, isHandakuten: boolean, sourceChar?: string) => void;
  onDuplicateAsSmallKana?: (code: number) => void;
}

export const GlyphGridContextMenu: React.FC<GlyphGridContextMenuProps> = ({
  contextMenu,
  onClose,
  isLight,
  theme,
  project,
  hasClipboard,
  contextMenuRef,
  onSelectGlyph,
  onCopyGlyph,
  onPasteGlyph,
  onClearGlyph,
  onOptimizeGlyph,
  onGenerateDakutenTarget,
  onDuplicateAsSmallKana,
}) => {
  const [pos, setPos] = useState<{ left: number; top: number }>(() => ({
    left: contextMenu ? contextMenu.x : 8,
    top: contextMenu ? contextMenu.y : 8,
  }));
  // Bumped when the visual viewport moves or resizes (pinch-zoom, virtual
  // keyboard) so the clamped position is recomputed below.
  const [viewportVersion, setViewportVersion] = useState(0);

  useEffect(() => {
    if (!contextMenu) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const handleViewportChange = () => {
      setViewportVersion((v) => v + 1);
    };
    vv.addEventListener('resize', handleViewportChange);
    vv.addEventListener('scroll', handleViewportChange);
    return () => {
      vv.removeEventListener('resize', handleViewportChange);
      vv.removeEventListener('scroll', handleViewportChange);
    };
  }, [contextMenu]);

  useLayoutEffect(() => {
    if (!contextMenu || !contextMenuRef.current) return;
    const el = contextMenuRef.current;
    const width = el.offsetWidth || 208;
    const height = el.offsetHeight || 260;
    const pad = 8;
    const { width: vpWidth, height: vpHeight, offsetLeft, offsetTop } = getVisualViewportBounds();
    const viewportRight = offsetLeft + vpWidth;
    const viewportBottom = offsetTop + vpHeight;
    const minLeft = offsetLeft + pad;
    const minTop = offsetTop + pad;
    const maxLeft = Math.max(minLeft, viewportRight - width - pad);
    const maxTop = Math.max(minTop, viewportBottom - height - pad);

    const nextLeft = Math.min(Math.max(minLeft, contextMenu.x), maxLeft);
    let nextTop = contextMenu.y;
    if (nextTop + height > viewportBottom - pad) {
      if (contextMenu.anchorTop !== undefined && contextMenu.anchorTop - height >= minTop) {
        nextTop = contextMenu.anchorTop - height;
      } else {
        nextTop = maxTop;
      }
    }
    nextTop = Math.max(minTop, Math.min(nextTop, maxTop));
    setPos({ left: nextLeft, top: nextTop });
  }, [contextMenu, hasClipboard, contextMenuRef, viewportVersion]);

  if (!contextMenu || typeof document === 'undefined') return null;

  const { item } = contextMenu;
  const glyph = project.glyphs[item.code];
  const hasContours = Boolean(glyph?.contours?.length);
  const hasPixel = hasFilledPixelData(glyph);
  const hasArtwork = hasContours || hasPixel;
  const isLocked = Boolean(glyph?.locked);
  const resolvedTheme: ThemeMode = theme ?? (isLight ? 'light' : 'dark');
  const themeClasses = getThemeClasses(resolvedTheme);

  return createPortal(
    <div
      ref={contextMenuRef}
      style={{ top: pos.top, left: pos.left }}
      onContextMenu={(e) => e.preventDefault()}
      className={`fixed z-[60] w-52 max-w-[calc(100vw-16px)] max-h-[calc(100dvh-16px)] overflow-y-auto overscroll-contain touch-pan-y p-1.5 rounded-md border shadow-xl anim-pop ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
    >
      <div className={`px-2 py-1 border-b text-[11px] font-bold flex items-center justify-between mb-1 ${themeClasses.border} ${themeClasses.accentText}`}>
        <span className="flex items-center gap-1 min-w-0 truncate">
          <span>
            「{item.char}」 U+{item.code.toString(16).toUpperCase().padStart(4, '0')}
          </span>
          {isLocked && (
            <span title="編集ロック中">
              <Lock className="w-3 h-3 text-amber-500 shrink-0" />
            </span>
          )}
        </span>
        <button
          onClick={onClose}
          className={`cursor-pointer shrink-0 ${themeClasses.textMuted}`}
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      <div className="flex flex-col space-y-0.5 text-xs">
        <button
          onClick={() => {
            onSelectGlyph(item.code, item.char);
            onClose();
          }}
          className={`w-full text-left px-2 py-1 rounded font-medium transition-colors cursor-pointer ${themeClasses.activeToolHover}`}
        >
          この文字を編集
        </button>

        {/* Copy */}
        {hasArtwork ? (
          <button
            onClick={() => {
              onCopyGlyph(item.code);
              onClose();
            }}
            className={`w-full text-left px-2 py-1 rounded flex items-center gap-1.5 font-medium transition-colors cursor-pointer ${themeClasses.activeToolHover}`}
          >
            <Copy className={`w-3.5 h-3.5 ${themeClasses.accentText}`} />
            <span>形をコピー</span>
          </button>
        ) : null}

        {/* Paste */}
        {hasClipboard && (
          <button
            disabled={isLocked}
            onClick={() => {
              onPasteGlyph(item.code);
              onClose();
            }}
            title={isLocked ? '編集ロック中のため貼り付けできません' : 'コピーした字形をこの文字に貼り付け'}
            className={`w-full text-left px-2 py-1 rounded flex items-center gap-1.5 font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none disabled:cursor-not-allowed ${themeClasses.accentText} ${themeClasses.activeToolHover}`}
          >
            <Clipboard className={`w-3.5 h-3.5 ${themeClasses.accentText}`} />
            <span>{isLocked ? '貼り付け (ロック中)' : 'コピーした形を貼り付け'}</span>
          </button>
        )}

        {/* Dakuten generator */}
        {(() => {
          const dakuInfo = DAKUTEN_MAPPINGS[item.char];
          if (hasContours && dakuInfo?.type === 'seion' && onGenerateDakutenTarget) {
            const dakuCode = dakuInfo.daku?.codePointAt(0);
            const isDakuLocked = dakuCode !== undefined && Boolean(project.glyphs[dakuCode]?.locked);
            const handakuCode = dakuInfo.handaku?.codePointAt(0);
            const isHandakuLocked = handakuCode !== undefined && Boolean(project.glyphs[handakuCode]?.locked);
            return (
              <>
                {dakuInfo.daku && (
                  <button
                    disabled={isDakuLocked}
                    onClick={() => {
                      if (isDakuLocked) return;
                      onGenerateDakutenTarget(dakuInfo.daku!, false, item.char);
                      onClose();
                    }}
                    title={isDakuLocked ? `生成先「${dakuInfo.daku}」は編集ロック中です` : undefined}
                    className={`w-full text-left px-2 py-1 rounded flex items-center gap-1.5 font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none disabled:cursor-not-allowed ${themeClasses.activeToolHover} ${themeClasses.textPrimary}`}
                  >
                    <Wand2 className={`w-3.5 h-3.5 ${themeClasses.textMuted}`} />
                    <span>濁音「{dakuInfo.daku}」を生成{isDakuLocked ? ' (ロック中)' : ''}</span>
                  </button>
                )}
                {dakuInfo.handaku && (
                  <button
                    disabled={isHandakuLocked}
                    onClick={() => {
                      if (isHandakuLocked) return;
                      onGenerateDakutenTarget(dakuInfo.handaku!, true, item.char);
                      onClose();
                    }}
                    title={isHandakuLocked ? `生成先「${dakuInfo.handaku}」は編集ロック中です` : undefined}
                    className={`w-full text-left px-2 py-1 rounded flex items-center gap-1.5 font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none disabled:cursor-not-allowed ${themeClasses.activeToolHover} ${themeClasses.textPrimary}`}
                  >
                    <Wand2 className={`w-3.5 h-3.5 ${themeClasses.textMuted}`} />
                    <span>半濁音「{dakuInfo.handaku}」を生成{isHandakuLocked ? ' (ロック中)' : ''}</span>
                  </button>
                )}
              </>
            );
          }
          return null;
        })()}

        {/* Kana pair small duplicate */}
        {(() => {
          const pair = KANA_PAIRS[item.char];
          if (hasContours && pair && onDuplicateAsSmallKana) {
            const isSmallLocked = Boolean(project.glyphs[pair.smallUnicode]?.locked);
            return (
              <button
                disabled={isSmallLocked}
                onClick={() => {
                  if (isSmallLocked) return;
                  onDuplicateAsSmallKana(item.code);
                  onClose();
                }}
                title={isSmallLocked ? `生成先「${pair.smallChar}」は編集ロック中です` : undefined}
                className="w-full text-left px-2 py-1 rounded hover:bg-indigo-100 dark:hover:bg-indigo-950/60 flex items-center gap-1.5 font-medium text-indigo-900 dark:text-indigo-200 transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none disabled:cursor-not-allowed"
              >
                <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-600" />
                <span>小文字「{pair.smallChar}」へ縮小複製{isSmallLocked ? ' (ロック中)' : ''}</span>
              </button>
            );
          }
          return null;
        })()}

        {/* Optimize */}
        {hasContours && onOptimizeGlyph ? (
          <button
            disabled={isLocked}
            onClick={() => {
              onOptimizeGlyph(item.code);
              onClose();
            }}
            title={isLocked ? '編集ロック中のため最適化できません' : 'この文字のパスを最適化'}
            className={`w-full text-left px-2 py-1 rounded flex items-center gap-1.5 font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none disabled:cursor-not-allowed ${themeClasses.accentText} ${themeClasses.activeToolHover}`}
          >
            <Spline className={`w-3.5 h-3.5 ${themeClasses.accentText}`} />
            <span>{isLocked ? 'パス最適化 (ロック中)' : 'パス最適化'}</span>
          </button>
        ) : null}

        {/* Clear */}
        {hasArtwork ? (
          <button
            disabled={isLocked}
            onClick={() => {
              onClearGlyph(item.code);
              onClose();
            }}
            title={
              isLocked
                ? '編集ロック中のため消去できません'
                : hasContours
                ? 'この文字のパスを消去'
                : 'この文字のドットを消去'
            }
            className="w-full text-left px-2 py-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950/60 flex items-center gap-1.5 font-medium text-rose-600 dark:text-rose-400 transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none disabled:cursor-not-allowed"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>
              {hasContours
                ? isLocked
                  ? 'パスを消去 (ロック中)'
                  : 'パスを消去'
                : isLocked
                ? 'ドットを消去 (ロック中)'
                : 'ドットを消去'}
            </span>
          </button>
        ) : null}
      </div>
    </div>,
    document.body
  );
};
