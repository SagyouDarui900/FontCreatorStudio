import { useEffect } from 'react';
import { PixelDrawTool } from '../types';

export interface UsePixelStudioKeyboardOptions {
  isOpen: boolean;
  isTopModal: boolean;
  hasPendingGridSizeChange: boolean;
  isFullscreen: boolean;
  setIsFullscreen: (updater: boolean | ((prev: boolean) => boolean)) => void;
  isDrawing: boolean;
  commitCurrentStroke: () => void;
  handleUndo: () => void;
  handleRedo: () => void;
  handleShift: (dx: number, dy: number) => void;
  setTool: (tool: PixelDrawTool) => void;
  onClose: () => void;
}

/**
 * Registers dedicated keyboard shortcuts for the Pixel Font Studio modal
 * while it is open and at the top of the modal stack.
 */
export function usePixelStudioKeyboard({
  isOpen,
  isTopModal,
  hasPendingGridSizeChange,
  isFullscreen,
  setIsFullscreen,
  isDrawing,
  commitCurrentStroke,
  handleUndo,
  handleRedo,
  handleShift,
  setTool,
  onClose,
}: UsePixelStudioKeyboardOptions): void {
  useEffect(() => {
    if (!isOpen || !isTopModal || hasPendingGridSizeChange) return;

    const handleStudioKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const activeEl = document.activeElement;
      const isInputActive =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          (activeEl as HTMLElement).isContentEditable);

      if (isInputActive) return;

      if (e.key === 'Escape') {
        if (e.repeat) return;
        e.preventDefault();
        e.stopPropagation();
        if (isDrawing) {
          commitCurrentStroke();
        }
        if (isFullscreen) {
          setIsFullscreen(false);
          return;
        }
        onClose();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        e.stopPropagation();
        handleRedo();
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'f' && !e.repeat) {
          e.preventDefault();
          e.stopPropagation();
          setIsFullscreen((prev) => !prev);
          return;
        } else if (key === 'b' || key === 'p') {
          e.preventDefault();
          e.stopPropagation();
          setTool('pencil');
        } else if (key === 'e') {
          e.preventDefault();
          e.stopPropagation();
          setTool('eraser');
        } else if (key === 'g') {
          e.preventDefault();
          e.stopPropagation();
          setTool('bucket');
        } else if (key === 'l') {
          e.preventDefault();
          e.stopPropagation();
          setTool('line');
        } else if (key === 'r') {
          e.preventDefault();
          e.stopPropagation();
          setTool('rect');
        } else if (key === 'c') {
          e.preventDefault();
          e.stopPropagation();
          setTool('circle');
        }
      }

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'ArrowUp') handleShift(0, -1);
        else if (e.key === 'ArrowDown') handleShift(0, 1);
        else if (e.key === 'ArrowLeft') handleShift(-1, 0);
        else if (e.key === 'ArrowRight') handleShift(1, 0);
        return;
      }
    };

    window.addEventListener('keydown', handleStudioKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleStudioKeyDown, true);
    };
  }, [
    isOpen,
    isTopModal,
    hasPendingGridSizeChange,
    isFullscreen,
    setIsFullscreen,
    handleUndo,
    handleRedo,
    onClose,
    handleShift,
    setTool,
    isDrawing,
    commitCurrentStroke,
  ]);
}
