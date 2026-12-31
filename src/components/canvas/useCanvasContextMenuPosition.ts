import { useEffect, useLayoutEffect, useRef, useState } from 'react';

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

export interface UseCanvasContextMenuPositionOptions {
  x: number;
  y: number;
  isOpen: boolean;
  onClose: () => void;
  hasSelection: boolean;
  selectedContourCount: number;
  selectedNodeCount: number;
  contourCount: number;
  hasClipboard: boolean;
  penInProgressNodeCount: number;
}

export function useCanvasContextMenuPosition({
  x,
  y,
  isOpen,
  onClose,
  hasSelection,
  selectedContourCount,
  selectedNodeCount,
  contourCount,
  hasClipboard,
  penInProgressNodeCount,
}: UseCanvasContextMenuPositionOptions) {
  const menuRef = useRef<HTMLDivElement>(null);
  const openedAtRef = useRef<number>(0);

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
  }, [
    isOpen,
    x,
    y,
    hasSelection,
    selectedContourCount,
    selectedNodeCount,
    contourCount,
    hasClipboard,
    penInProgressNodeCount,
    viewportVersion,
  ]);

  return { menuRef, pos };
}
