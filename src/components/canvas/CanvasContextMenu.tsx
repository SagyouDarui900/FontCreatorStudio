import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FlipHorizontal,
  FlipVertical,
  RotateCw,
  Copy,
  Clipboard,
  Trash2,
  Sparkles,
  ArrowLeft,
  ArrowRight,
  Maximize2,
  Repeat,
  Binary,
  Layers,
  Lock,
  Activity,
  Plus,
  Check,
  Undo2,
  PenTool,
} from 'lucide-react';
import { ToolMode } from '../../types';
import { isLightTheme, getThemeClasses, ThemeMode } from '../../utils/theme';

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

export interface CanvasContextMenuProps {
  x: number;
  y: number;
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeMode;
  hasSelection: boolean;
  selectedContourCount: number;
  contourCount?: number;
  hasClipboard?: boolean;
  onCopySelected?: () => void;
  onPasteSelected?: () => void;
  onFlipH?: () => void;
  onFlipV?: () => void;
  onRotate?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  onRegisterRadical?: () => void;
  onConvertToQuadratic?: () => void;
  onConvertToCubic?: () => void;
  onReverseWinding?: () => void;
  onSelectPrevGlyph?: () => void;
  onSelectNextGlyph?: () => void;
  onSelectAllNodes?: () => void;
  toolMode?: ToolMode;
  selectedNodeCount?: number;
  onToggleNodeType?: () => void;
  onAddNode?: () => void;
  onDeleteSelectedNode?: () => void;
  onSimplifyPreview?: () => void;
  isGlyphLocked?: boolean;
  penInProgressNodeCount?: number;
  onFinishPenClosed?: () => void;
  onFinishPenStroke?: () => void;
  onUndoPenNode?: () => void;
  onResetPenContour?: () => void;
  onToggleActivePenLastNodeType?: () => void;
}

export const CanvasContextMenu: React.FC<CanvasContextMenuProps> = ({
  x,
  y,
  isOpen,
  onClose,
  theme,
  hasSelection,
  selectedContourCount,
  contourCount = 0,
  hasClipboard = false,
  onCopySelected,
  onPasteSelected,
  onFlipH,
  onFlipV,
  onRotate,
  onDuplicate,
  onDelete,
  onRegisterRadical,
  onConvertToQuadratic,
  onConvertToCubic,
  onReverseWinding,
  onSelectPrevGlyph,
  onSelectNextGlyph,
  onSelectAllNodes,
  toolMode: _toolMode,
  selectedNodeCount = 0,
  onToggleNodeType,
  onAddNode,
  onDeleteSelectedNode,
  onSimplifyPreview,
  isGlyphLocked = false,
  penInProgressNodeCount = 0,
  onFinishPenClosed,
  onFinishPenStroke,
  onUndoPenNode,
  onResetPenContour,
  onToggleActivePenLastNodeType,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const openedAtRef = useRef<number>(0);
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);

  useEffect(() => {
    if (!isOpen) return;
    openedAtRef.current = Date.now();

    const handlePointerDownOutside = (e: MouseEvent | TouchEvent | PointerEvent) => {
      if (Date.now() - openedAtRef.current < 80) return;
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (!menuRef.current) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
        const items = Array.from(
          menuRef.current.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
        );
        if (items.length === 0) return;
        e.preventDefault();
        const activeIdx = items.indexOf(document.activeElement as HTMLButtonElement);
        let nextIdx = 0;
        if (e.key === 'ArrowDown') {
          nextIdx = activeIdx >= 0 ? (activeIdx + 1) % items.length : 0;
        } else if (e.key === 'ArrowUp') {
          nextIdx = activeIdx >= 0 ? (activeIdx - 1 + items.length) % items.length : items.length - 1;
        } else if (e.key === 'Home') {
          nextIdx = 0;
        } else if (e.key === 'End') {
          nextIdx = items.length - 1;
        }
        items[nextIdx]?.focus();
      }
    };

    // Close on scroll or resize instead of leaving the menu at a stale
    // position. Scrolling inside the menu itself does not close it.
    const handleDismiss = (e: Event) => {
      if (e.type === 'scroll' && menuRef.current?.contains(e.target as Node)) {
        return;
      }
      onClose();
    };

    window.addEventListener('pointerdown', handlePointerDownOutside);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleDismiss, true);
    window.addEventListener('resize', handleDismiss);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDownOutside);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleDismiss, true);
      window.removeEventListener('resize', handleDismiss);
    };
  }, [isOpen, onClose]);

  const [pos, setPos] = useState<{ left: number; top: number }>({ left: x, top: y });
  // Bumped when the visual viewport moves or resizes (pinch-zoom, virtual
  // keyboard) so the clamped position is recomputed below.
  const [viewportVersion, setViewportVersion] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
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
  }, [isOpen]);

  useLayoutEffect(() => {
    if (!isOpen || !menuRef.current) return;
    const el = menuRef.current;
    const width = el.offsetWidth || 224;
    const height = el.offsetHeight || 380;
    const pad = 8;
    const { width: vpWidth, height: vpHeight, offsetLeft, offsetTop } = getVisualViewportBounds();
    const viewportRight = offsetLeft + vpWidth;
    const viewportBottom = offsetTop + vpHeight;
    const minLeft = offsetLeft + pad;
    const minTop = offsetTop + pad;
    const maxLeft = Math.max(minLeft, viewportRight - width - pad);
    const maxTop = Math.max(minTop, viewportBottom - height - pad);

    let nextLeft = x;
    if (nextLeft + width > viewportRight - pad) {
      nextLeft = Math.max(minLeft, x - width);
    }
    nextLeft = Math.max(minLeft, Math.min(nextLeft, maxLeft));

    let nextTop = y;
    if (nextTop + height > viewportBottom - pad) {
      if (y - height >= minTop) {
        nextTop = y - height;
      } else {
        nextTop = maxTop;
      }
    }
    nextTop = Math.max(minTop, Math.min(nextTop, maxTop));
    setPos({ left: nextLeft, top: nextTop });
  }, [isOpen, x, y, hasSelection, selectedContourCount, selectedNodeCount, contourCount, hasClipboard, penInProgressNodeCount, viewportVersion]);

  if (!isOpen || typeof document === 'undefined') return null;

  const isPenDrawingMenu = _toolMode === 'pen' && penInProgressNodeCount > 0;
  const hasFollowupActions = Boolean(
    (onSelectAllNodes && contourCount > 0) ||
      (hasClipboard && onPasteSelected) ||
      onSelectPrevGlyph ||
      onSelectNextGlyph
  );

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label="キャンバス操作"
      tabIndex={-1}
      data-allow-native-scroll="true"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      className={`fixed z-[55] w-56 max-w-[calc(100vw-16px)] max-h-[calc(100dvh-16px)] overflow-y-auto overscroll-contain touch-pan-y rounded-md border shadow-2xl p-1 flex flex-col gap-0.5 text-xs anim-pop select-none focus:outline-none ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary} ${
        isLight ? 'shadow-stone-400/30' : 'shadow-black/60'
      }`}
    >
      {/* Selection context label */}
      <div className={`px-2 py-1 text-[10px] font-bold tracking-wider uppercase border-b mb-1 flex items-center justify-between gap-2 ${themeClasses.textMuted} ${themeClasses.border}`}>
        <span className="flex items-center gap-1">
          <span>キャンバス操作</span>
          {isGlyphLocked && (
            <span className="inline-flex items-center gap-0.5 text-amber-500">
              <Lock className="w-2.5 h-2.5" />
              ロック中
            </span>
          )}
        </span>
        {(isPenDrawingMenu || hasSelection || selectedNodeCount > 0) && (
          <span className={`font-mono tabular-nums ${themeClasses.accentText}`}>
            {isPenDrawingMenu
              ? `描画中 ${penInProgressNodeCount}点`
              : selectedNodeCount > 0
                ? `${selectedNodeCount}頂点`
                : `${selectedContourCount}個選択中`}
          </span>
        )}
      </div>

      {isPenDrawingMenu && (
        <>
          <div className={`px-2 py-0.5 text-[10px] font-bold uppercase flex items-center gap-1 ${themeClasses.textMuted}`}>
            <PenTool className="w-3 h-3 text-sky-500" />
            <span>ペンパス操作</span>
          </div>
          {onFinishPenClosed && penInProgressNodeCount >= 3 && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onFinishPenClosed();
                onClose();
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left font-bold text-emerald-600 dark:text-emerald-400 transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : 'hover:bg-emerald-500/10 cursor-pointer'
              }`}
            >
              <div className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5" />
                <span>閉じて輪郭を確定</span>
              </div>
              <span className="font-mono text-[10px] opacity-60">⇧↵</span>
            </button>
          )}
          {onFinishPenStroke && penInProgressNodeCount >= 2 && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onFinishPenStroke();
                onClose();
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <div className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>開いた線として確定</span>
              </div>
              <span className="font-mono text-[10px] opacity-60">Enter</span>
            </button>
          )}
          {onToggleActivePenLastNodeType && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onToggleActivePenLastNodeType();
                onClose();
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <div className="flex items-center gap-2">
                <Activity className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>最後の頂点を角⇄曲線</span>
              </div>
              <span className="font-mono text-[10px] opacity-60">C</span>
            </button>
          )}
          {onUndoPenNode && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onUndoPenNode();
                onClose();
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left ${themeClasses.activeToolHover} cursor-pointer transition-colors`}
            >
              <div className="flex items-center gap-2">
                <Undo2 className="w-3.5 h-3.5 text-stone-500" />
                <span>直前の頂点を戻す</span>
              </div>
              <span className="font-mono text-[10px] opacity-60">⌫</span>
            </button>
          )}
          {onResetPenContour && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onResetPenContour();
                onClose();
              }}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2">
                <Trash2 className="w-3.5 h-3.5" />
                <span>描画中のパスを破棄</span>
              </div>
              <span className="font-mono text-[10px] opacity-60">Esc</span>
            </button>
          )}
          {(selectedNodeCount > 0 || hasSelection || hasFollowupActions) && (
            <div className={`my-1 border-t ${themeClasses.border}`} />
          )}
        </>
      )}

      {selectedNodeCount > 0 && (
        <>
          <div className={`px-2 py-0.5 text-[10px] font-bold uppercase ${themeClasses.textMuted}`}>
            頂点操作 ({selectedNodeCount}点)
          </div>
          {onToggleNodeType && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onToggleNodeType();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <Activity className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>角 ⇄ スムーズ切替</span>
            </button>
          )}
          {onAddNode && selectedContourCount === 1 && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onAddNode();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <Plus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>中間頂点を追加</span>
            </button>
          )}
          {onDeleteSelectedNode && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onDeleteSelectedNode();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-rose-600 dark:text-rose-400 transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : 'hover:bg-rose-500/10 cursor-pointer'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>選択頂点を削除</span>
            </button>
          )}
          {(hasSelection || hasFollowupActions) && (
            <div className={`my-1 border-t ${themeClasses.border}`} />
          )}
        </>
      )}

      {hasSelection ? (
        <>
          {onRegisterRadical && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onRegisterRadical();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left font-bold text-emerald-600 dark:text-emerald-400 transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : 'hover:bg-emerald-500/10 cursor-pointer'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>部首パーツに登録</span>
            </button>
          )}

          {onCopySelected && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCopySelected();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left ${themeClasses.activeToolHover} cursor-pointer transition-colors`}
            >
              <Copy className="w-3.5 h-3.5 text-stone-500" />
              <span>選択輪郭をコピー</span>
            </button>
          )}

          {onConvertToQuadratic && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onConvertToQuadratic();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <Binary className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>2次ベジェ化 (TTEdit互換)</span>
            </button>
          )}

          {onConvertToCubic && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onConvertToCubic();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>3次ベジェ化 (OTEdit互換)</span>
            </button>
          )}

          {onSimplifyPreview && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onSimplifyPreview();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>パスを単純化…</span>
            </button>
          )}

          {onDuplicate && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onDuplicate();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <Copy className="w-3.5 h-3.5 text-stone-500" />
              <span>選択輪郭を複製</span>
            </button>
          )}

          {onFlipH && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onFlipH();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <FlipHorizontal className="w-3.5 h-3.5 text-stone-500" />
              <span>左右反転 (水平)</span>
            </button>
          )}

          {onFlipV && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onFlipV();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <FlipVertical className="w-3.5 h-3.5 text-stone-500" />
              <span>上下反転 (垂直)</span>
            </button>
          )}

          {onRotate && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onRotate();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <RotateCw className="w-3.5 h-3.5 text-stone-500" />
              <span>90° 右回転</span>
            </button>
          )}

          {onReverseWinding && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onReverseWinding();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <Repeat className="w-3.5 h-3.5 text-stone-500" />
              <span>輪郭向き反転 (ワインディング)</span>
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onDelete();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-rose-600 dark:text-rose-400 transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : 'hover:bg-rose-500/10 cursor-pointer'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>選択輪郭を削除</span>
            </button>
          )}

          {hasFollowupActions && (
            <div className={`my-1 border-t ${themeClasses.border}`} />
          )}
        </>
      ) : null}

      {onSelectAllNodes && contourCount > 0 && (
        <button
              type="button"
              role="menuitem"
          onClick={() => {
            onSelectAllNodes();
            onClose();
          }}
          className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left ${themeClasses.activeToolHover} cursor-pointer transition-colors`}
        >
          <Maximize2 className="w-3.5 h-3.5 text-stone-500" />
          <span>すべてのノードを選択</span>
        </button>
      )}

      {hasClipboard && onPasteSelected && (
        <button
              type="button"
              role="menuitem"
          disabled={isGlyphLocked}
          onClick={() => {
            if (isGlyphLocked) return;
            onPasteSelected();
            onClose();
          }}
          className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
            isGlyphLocked
              ? 'opacity-45 cursor-not-allowed'
              : `${themeClasses.activeToolHover} cursor-pointer`
          }`}
        >
          <Clipboard className="w-3.5 h-3.5 text-emerald-600" />
          <span>コピーした輪郭を貼り付け</span>
        </button>
      )}

      {/* Glyph Navigation Items */}
      {(onSelectPrevGlyph || onSelectNextGlyph) && (
        <>
          <div className={`px-2 py-0.5 text-[10px] font-bold uppercase mt-0.5 ${themeClasses.textMuted}`}>
            文字送り
          </div>

          {onSelectPrevGlyph && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSelectPrevGlyph();
                onClose();
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left ${themeClasses.activeToolHover} cursor-pointer transition-colors`}
            >
              <div className="flex items-center gap-2">
                <ArrowLeft className="w-3.5 h-3.5 text-stone-500" />
                <span>前のグリフへ</span>
              </div>
              <span className="font-mono text-[10px] opacity-60">Alt+←</span>
            </button>
          )}

          {onSelectNextGlyph && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSelectNextGlyph();
                onClose();
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left ${themeClasses.activeToolHover} cursor-pointer transition-colors`}
            >
              <div className="flex items-center gap-2">
                <ArrowRight className="w-3.5 h-3.5 text-stone-500" />
                <span>次のグリフへ</span>
              </div>
              <span className="font-mono text-[10px] opacity-60">Alt+→</span>
            </button>
          )}
        </>
      )}
    </div>,
    document.body
  );
};
