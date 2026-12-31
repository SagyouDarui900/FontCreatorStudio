import { useEffect, useRef } from 'react';
import type { CustomPart, PathContour, ToolMode } from '../../../types';

export interface UseRadicalStudioShortcutsParams {
  isOpen: boolean;
  activePenContour: PathContour | null;
  isShapeDragging: boolean;
  cancelShapeCreation: () => void;
  selectedNodeId: string | null;
  selectedContourId: string | null;
  handleUndo: () => void;
  handleRedo: () => void;
  handleUndoPartPenNode: () => void;
  handleResetPartPenContour: () => void;
  handleFinishPartPenContour: (closed?: boolean) => void;
  handleDeleteSelectedNode: () => void;
  handleDeleteSelectedContour: () => void;
  handleClearCanvas: () => void;
  flushSaveParts: (immediate?: boolean) => Promise<void>;
  handleNudgePart: (dx: number, dy: number) => void;
  setIsMoveAllPart: (val: boolean) => void;
  isMoveAllPart: boolean;
  handleCloseStudio: () => void;
  setIsSpacePressed: (val: boolean) => void;
  setToolMode: (mode: ToolMode) => void;
  setSelectedContourId: (id: string | null) => void;
  setSelectedNodeId: (id: string | null) => void;
  notify: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  pendingDeletePart: CustomPart | null;
  cancelDeletePart: () => void;
  showPenShortcutsHelp: boolean;
  showExtractModal: boolean;
  isLicenseModalOpen: boolean;
  isFullscreen: boolean;
  setIsFullscreen: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useRadicalStudioShortcuts(params: UseRadicalStudioShortcutsParams): void {
  const { isOpen } = params;
  const shortcutsRef = useRef(params);
  shortcutsRef.current = params;

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const {
        activePenContour: penContour,
        isShapeDragging,
        cancelShapeCreation: cancelShape,
        selectedNodeId: nodeId,
        selectedContourId: contourId,
        handleUndo: undo,
        handleRedo: redo,
        handleUndoPartPenNode: undoPenNode,
        handleResetPartPenContour: resetPenContour,
        handleFinishPartPenContour: finishPenContour,
        handleDeleteSelectedNode: deleteSelectedNode,
        handleDeleteSelectedContour: deleteSelectedContour,
        handleClearCanvas: clearCanvas,
        flushSaveParts: savePartsNow,
        handleNudgePart: nudgePart,
        setIsMoveAllPart: setMoveAllPart,
        isMoveAllPart: moveAllPart,
        handleCloseStudio: closeStudio,
        setIsSpacePressed: setSpacePressed,
        setToolMode: changeToolMode,
        setSelectedContourId: selectContourId,
        setSelectedNodeId: selectNodeId,
        notify: showNotice,
        pendingDeletePart: pendingDelete,
        cancelDeletePart: cancelPendingDelete,
        showPenShortcutsHelp: penHelpOpen,
        showExtractModal: extractModalOpen,
        isLicenseModalOpen: licenseModalOpen,
        isFullscreen: fullscreen,
        setIsFullscreen: setFullscreen,
      } = shortcutsRef.current;

      if (penHelpOpen || extractModalOpen || licenseModalOpen) return;

      const target = e.target as HTMLElement;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      // Undo / Redo
      const isZ = e.code === 'KeyZ' || e.key === 'z' || e.key === 'Z';
      const isY = e.code === 'KeyY' || e.key === 'y' || e.key === 'Y';
      if ((e.ctrlKey || e.metaKey) && !e.altKey && isZ) {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else if (penContour && penContour.nodes.length > 0) {
          undoPenNode();
        } else {
          undo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && isY) {
        e.preventDefault();
        redo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyA' || e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        setMoveAllPart(true);
        selectContourId(null);
        selectNodeId(null);
        showNotice('部首の全ストロークを選択しました（全体移動可能）', 'info');
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyS' || e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        void savePartsNow(true).then(() => {
          showNotice('カスタムパーツを保存しました', 'success');
        });
        return;
      }

      if (e.code === 'Space' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        let dx = 0;
        let dy = 0;
        if (e.key === 'ArrowLeft') dx = -step;
        if (e.key === 'ArrowRight') dx = step;
        if (e.key === 'ArrowUp') dy = -step;
        if (e.key === 'ArrowDown') dy = step;

        nudgePart(dx, dy);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.code === 'KeyV' || e.key === 'v' || e.key === 'V') {
          e.preventDefault();
          changeToolMode('select');
        } else if (e.code === 'KeyP' || e.key === 'p' || e.key === 'P') {
          e.preventDefault();
          changeToolMode('pen');
        } else if (e.code === 'KeyB' || e.key === 'b' || e.key === 'B') {
          e.preventDefault();
          changeToolMode('brush');
        } else if (e.code === 'KeyE' || e.key === 'e' || e.key === 'E') {
          e.preventDefault();
          changeToolMode('eraser');
        } else if (e.code === 'KeyH' || e.key === 'h' || e.key === 'H') {
          e.preventDefault();
          changeToolMode('hand');
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          if (penContour) {
            undoPenNode();
          } else if (nodeId) {
            deleteSelectedNode();
          } else if (contourId) {
            deleteSelectedContour();
          } else if (moveAllPart) {
            clearCanvas();
            setMoveAllPart(false);
          }
        } else if (e.key === 'Enter') {
          if (penContour) {
            e.preventDefault();
            if (penContour.nodes.length >= 3) {
              finishPenContour(true);
            } else if (penContour.nodes.length === 2) {
              showNotice('パスを閉じるには3点以上が必要です（開いた線は「線で確定」を使用してください）', 'info');
            }
          }
        } else if (e.code === 'KeyF' || e.key === 'f' || e.key === 'F') {
          if (!e.repeat) {
            e.preventDefault();
            setFullscreen((prev) => !prev);
          }
        } else if (e.key === 'Escape') {
          e.preventDefault();
          if (pendingDelete) {
            cancelPendingDelete();
          } else if (isShapeDragging) {
            cancelShape();
          } else if (penContour) {
            resetPenContour();
          } else if (nodeId || contourId || moveAllPart) {
            selectNodeId(null);
            selectContourId(null);
            setMoveAllPart(false);
          } else if (fullscreen) {
            setFullscreen(false);
          } else {
            closeStudio();
          }
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        shortcutsRef.current.setIsSpacePressed(false);
      }
    };

    const handleWindowBlur = () => {
      shortcutsRef.current.setIsSpacePressed(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [isOpen]);
}
