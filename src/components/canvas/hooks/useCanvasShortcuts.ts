import { useEffect, useRef } from 'react';
import { GridSettings, PathContour, Point, RulerMeasurement, ShortcutActionId, ToolMode } from '../../../types';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
import { getShortcutComboMap, keyboardEventToCombo, matchesShortcutCombo } from '../../../utils/userPreferences';

export interface UseCanvasShortcutsProps {
  isAnyModalOpen: boolean;
  toolMode: ToolMode;
  activePenContour: PathContour | null;
  selectedContourIds: string[];
  selectedNodeId: string | null;
  selectedNodeIds?: string[];
  selectedContourId: string | null;
  rulerMeasurement: RulerMeasurement | null;
  gridSettings: GridSettings;
  onChangeGridSettings?: React.Dispatch<React.SetStateAction<GridSettings>>;
  resetView: (mode?: 'fit' | '100%' | 'width') => void;
  handleZoomStep: (factor: number) => void;
  onToggleZenMode?: () => void;
  handleResetTracePosition: () => void;
  handleResetPenContour: () => void;
  handleUndoPenNode: () => void;
  handleFinishPenContour: (closed: boolean) => void;
  handleDeleteSelectedNode: () => void;
  handleDeleteSelected: () => void;
  handleToggleNodeType?: (contourId?: string, nodeId?: string) => void;
  handleToggleActivePenLastNodeType?: () => void;
  handleSmoothStrokeSelected: () => void;
  handleDrawRulerAsStroke: () => void;
  onSelectPrevGlyph?: () => void;
  onSelectNextGlyph?: () => void;
  setShowNodes: React.Dispatch<React.SetStateAction<boolean>>;
  setOutlineOnly: React.Dispatch<React.SetStateAction<boolean>>;
  setEraserSize: React.Dispatch<React.SetStateAction<number>>;
  brushWidth: number;
  onChangeBrushWidth?: (w: number) => void;
  // Preferred brush-size adjuster (handleAdjustBrushSize from useToolState).
  // When provided, brush grow/shrink call it instead of onChangeBrushWidth so the
  // change is saved to the sticky brush config.
  onAdjustBrushSize?: (delta: number) => void;
  setRulerMeasurement: (val: RulerMeasurement | null) => void;
  setSelectedContourIds: (ids: string[]) => void;
  setSelectedNodeId: (id: string | null) => void;
  setIsSpacePressed: (pressed: boolean) => void;
  showCanvasToast: (msg: string, sub?: string) => void;
  onNudgeSelection?: (dx: number, dy: number) => void;
  isGlyphLocked?: boolean;
  // L14: Escape cancels in-progress drags before falling through to
  // clearing the selection.
  marqueeSelection?: { start: Point; current: Point } | null;
  setMarqueeSelection?: (val: { start: Point; current: Point } | null) => void;
  // Returns true when a node drag was actually cancelled.
  handleCancelNodeDrag?: () => boolean | void;
  cancelTransformSession?: () => void;
  isTransformActive?: boolean;
  isShapeDragging?: boolean;
  handleCancelShapeCreation?: () => void;
  draggingGuidelineId?: string | null;
  cancelGuidelineDrag?: () => void;
  draggingMetric?: 'lsb' | 'rsb' | null;
  handleCancelMetricsDrag?: () => void;
  handleCancelEraser?: () => boolean | void;
  setSelectedHandleType?: (t: 'node' | 'handleIn' | 'handleOut' | null) => void;
}

export function useCanvasShortcuts(props: UseCanvasShortcutsProps) {
  const propsRef = useRef<UseCanvasShortcutsProps>(props);
  propsRef.current = props;

  // Arrow-key nudge steps, custom shortcuts, zoom step factor, and eraser step
  // come from user preferences. Kept in a ref like propsRef so the window keydown
  // listener (registered once) always reads the latest values without re-registering.
  const { preferences } = useUserPreferences();
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      const {
        isAnyModalOpen,
        toolMode,
        activePenContour,
        selectedContourIds,
        selectedNodeId,
        selectedNodeIds,
        rulerMeasurement,
        gridSettings,
        onChangeGridSettings,
        resetView,
        handleZoomStep,
        handleResetTracePosition,
        handleResetPenContour,
        handleUndoPenNode,
        handleFinishPenContour,
        handleDeleteSelectedNode,
        handleDeleteSelected,
        handleToggleNodeType,
        handleToggleActivePenLastNodeType,
        handleSmoothStrokeSelected,
        handleDrawRulerAsStroke,
        onSelectPrevGlyph,
        onSelectNextGlyph,
        setShowNodes,
        setOutlineOnly,
        setEraserSize,
        brushWidth,
        onChangeBrushWidth,
        onAdjustBrushSize,
        setRulerMeasurement,
        setSelectedContourIds,
        setSelectedNodeId,
        setSelectedHandleType,
        setIsSpacePressed,
        showCanvasToast,
        onNudgeSelection,
        isGlyphLocked = false,
        marqueeSelection,
        setMarqueeSelection,
        handleCancelNodeDrag,
        cancelTransformSession,
        isTransformActive,
        isShapeDragging,
        handleCancelShapeCreation,
        draggingGuidelineId,
        cancelGuidelineDrag,
        draggingMetric,
        handleCancelMetricsDrag,
        handleCancelEraser,
      } = propsRef.current;

      const activeEl = document.activeElement;
      const isInputActive =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          (activeEl as HTMLElement).isContentEditable);
      if (isInputActive || isAnyModalOpen) return;

      const prefs = prefsRef.current;
      const zoomFactor = prefs.zoomStepFactor || 1.25;
      // One keydown costs one event-combo computation and one combo-map
      // lookup per action: previously every matchesShortcutAction call
      // re-ran keyboardEventToCombo and a linear meta find (up to 25
      // calls here, plus 14 in useAppShortcuts for the same event).
      const eventCombo = keyboardEventToCombo(e);
      const combos = getShortcutComboMap(prefs);
      const matches = (actionId: ShortcutActionId) =>
        matchesShortcutCombo(e, eventCombo, combos.get(actionId) ?? '');
      const isDefaultConfirm = combos.get('confirm_action') === 'enter';

      // In-progress Pen Drawing Shortcuts
      if (toolMode === 'pen' && activePenContour) {
        if (matches('undo')) {
          e.preventDefault();
          e.stopImmediatePropagation();
          handleUndoPenNode();
          return;
        }
        if (matches('redo')) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }

        if (matches('delete_selected')) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          handleUndoPenNode();
          return;
        }

        if (matches('cancel_action')) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          handleResetPenContour();
          return;
        }

        if (
          matches('confirm_action') ||
          (isDefaultConfirm && e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey)
        ) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          if (isGlyphLocked) {
            showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
            return;
          }
          if (e.shiftKey && activePenContour.nodes.length >= 3) {
            handleFinishPenContour(true);
          } else {
            handleFinishPenContour(false);
          }
          return;
        }
      }

      // Illustrator-style Arrow Key Nudging for selected nodes and contours
      if (
        !(toolMode === 'pen' && activePenContour) &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        if (selectedNodeId || (selectedNodeIds && selectedNodeIds.length > 0) || selectedContourIds.length > 0) {
          e.preventDefault();
          // Stop the separate window keydown listener in useAppShortcuts so that
          // Alt+Arrow only nudges the selection instead of also changing glyphs.
          e.stopImmediatePropagation();
          if (isGlyphLocked) {
            showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
            return;
          }
          const step = e.shiftKey
            ? prefs.nudgeShiftStep
            : e.altKey
              ? prefs.nudgeAltStep
              : prefs.nudgeStep;
          let dx = 0;
          let dy = 0;
          if (e.key === 'ArrowLeft') dx = -step;
          if (e.key === 'ArrowRight') dx = step;
          if (e.key === 'ArrowUp') dy = -step;
          if (e.key === 'ArrowDown') dy = step;

          onNudgeSelection?.(dx, dy);
          return;
        }
      }

      // Trace Reset shortcut in trace_adjust mode
      // stopImmediatePropagation() keeps the app-level tool switch (R -> rect)
      // in useAppShortcuts from running as well.
      if (
        toolMode === 'trace_adjust' &&
        (e.key === 'r' || e.key === 'R') &&
        !e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.repeat
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        handleResetTracePosition();
        return;
      }

      // Toggle Grid
      if (
        matches('toggle_grid') &&
        !e.repeat &&
        !(toolMode === 'pen' && activePenContour)
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (onChangeGridSettings) {
          onChangeGridSettings((prev) => {
            const next = !prev.showGrid;
            showCanvasToast(next ? 'グリッド表示: ON' : 'グリッド表示: OFF');
            return { ...prev, showGrid: next };
          });
        }
        return;
      }

      // Spacebar (or custom pan_hold) panning key trigger
      const isDefaultPanHold = combos.get('pan_hold') === 'space';
      if (
        matches('pan_hold') ||
        (isDefaultPanHold && (e.code === 'Space' || e.key === ' ') && !e.ctrlKey && !e.metaKey && !e.altKey)
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) {
          setIsSpacePressed(true);
        }
        return;
      }

      // View & Zoom Navigation shortcuts
      if (!e.repeat && matches('zoom_fit')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        resetView('fit');
        showCanvasToast('画面にフィット (Fit to Screen)');
        return;
      }
      if (!e.repeat && matches('zoom_100')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        resetView('100%');
        showCanvasToast('等倍表示 (100%)');
        return;
      }
      if (!e.repeat && matches('zoom_width')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        resetView('width');
        showCanvasToast('幅いっぱいに拡大 (Fit Width)');
        return;
      }
      if (matches('zoom_in')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        handleZoomStep(zoomFactor);
        return;
      }
      if (matches('zoom_out')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        handleZoomStep(1 / zoomFactor);
        return;
      }

      // Brush size shrink/grow (brush tool only)
      if (toolMode === 'brush') {
        const isShrink = matches('brush_shrink');
        const isGrow = !isShrink && matches('brush_grow');
        if (isShrink || isGrow) {
          e.preventDefault();
          e.stopImmediatePropagation();
          const delta = isGrow ? 4 : -4;
          if (onAdjustBrushSize) {
            onAdjustBrushSize(delta);
          } else if (onChangeBrushWidth) {
            onChangeBrushWidth(Math.max(4, Math.min(150, brushWidth + delta)));
          }
          return;
        }
      }

      // Eraser size shrink/grow (eraser tool only)
      if (toolMode === 'eraser') {
        const isShrink = matches('eraser_shrink');
        const isGrow = !isShrink && matches('eraser_grow');
        if (isShrink || isGrow) {
          e.preventDefault();
          e.stopImmediatePropagation();
          const baseStep = prefs.eraserSizeStep || 4;
          setEraserSize((prev) => {
            const delta =
              baseStep === 4
                ? isGrow
                  ? prev >= 60
                    ? 10
                    : 4
                  : prev > 60
                  ? -10
                  : -4
                : isGrow
                ? baseStep
                : -baseStep;
            return Math.max(4, Math.min(160, prev + delta));
          });
          return;
        }
      }

      // Tool Operation Shortcuts
      if (matches('cancel_action')) {
        if (isShapeDragging && handleCancelShapeCreation) {
          e.preventDefault();
          e.stopImmediatePropagation();
          handleCancelShapeCreation();
        } else if (draggingGuidelineId && cancelGuidelineDrag) {
          e.preventDefault();
          e.stopImmediatePropagation();
          cancelGuidelineDrag();
        } else if (draggingMetric && handleCancelMetricsDrag) {
          e.preventDefault();
          e.stopImmediatePropagation();
          handleCancelMetricsDrag();
        } else if (rulerMeasurement) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setRulerMeasurement(null);
        } else if (marqueeSelection) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setMarqueeSelection?.(null);
        } else if (handleCancelEraser?.()) {
          e.preventDefault();
          e.stopImmediatePropagation();
        } else if (handleCancelNodeDrag?.()) {
          e.preventDefault();
          e.stopImmediatePropagation();
        } else if (isTransformActive) {
          e.preventDefault();
          e.stopImmediatePropagation();
          cancelTransformSession?.();
        } else if (selectedContourIds.length > 0) {
          setSelectedContourIds([]);
          setSelectedNodeId(null);
          setSelectedHandleType?.(null);
        }
      } else if (matches('delete_selected')) {
        if (toolMode === 'ruler' && rulerMeasurement) {
          e.preventDefault();
          e.stopImmediatePropagation();
          setRulerMeasurement(null);
        } else if (isGlyphLocked) {
          e.preventDefault();
          e.stopImmediatePropagation();
          showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
        } else if (selectedNodeId || (selectedNodeIds && selectedNodeIds.length > 0)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          handleDeleteSelectedNode();
        } else if (selectedContourIds.length > 0) {
          e.preventDefault();
          e.stopImmediatePropagation();
          handleDeleteSelected();
        }
      } else if (!e.repeat && matches('toggle_crosshair')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (onChangeGridSettings) {
          const next = !gridSettings.showCursorCrosshair;
          onChangeGridSettings((prev) => ({
            ...prev,
            showCursorCrosshair: next,
          }));
          showCanvasToast(
            next ? '照準ポインター・十字線: ON' : '照準ポインター・十字線: OFF',
            next ? '高視認性照準リング＆十字線ガイドを表示' : 'OS標準の軽量カーソルのみ表示'
          );
        }
      } else if (!e.repeat && matches('toggle_nodes')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setShowNodes((prev) => !prev);
      } else if (!e.repeat && matches('toggle_outline')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setOutlineOnly((prev) => {
          const next = !prev;
          showCanvasToast(
            next
              ? '輪郭表示モードを有効にしました（パスの重なりや形状を透過確認）'
              : '塗りつぶし表示モードに戻しました'
          );
          return next;
        });
      } else if (!e.repeat && matches('toggle_node_type')) {
        if (toolMode === 'pen' && activePenContour) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (handleToggleActivePenLastNodeType) {
            handleToggleActivePenLastNodeType();
          }
        } else if (selectedNodeId || (selectedNodeIds && selectedNodeIds.length > 0)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (isGlyphLocked) {
            showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
            return;
          }
          handleToggleNodeType?.();
        }
      } else if (!e.repeat && matches('smooth_stroke')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (isGlyphLocked) {
          showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
          return;
        }
        handleSmoothStrokeSelected();
      } else if (
        !e.repeat &&
        (matches('confirm_action') ||
          (isDefaultConfirm && e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey))
      ) {
        if (toolMode === 'ruler' && rulerMeasurement) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (isGlyphLocked) {
            showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
            return;
          }
          handleDrawRulerAsStroke();
          return;
        }
        const isInteractiveButtonFocused = Boolean(
          activeEl instanceof HTMLElement &&
            activeEl.closest('button, a[href], [role="button"], [role="menuitem"], [role="tab"]')
        );
        if (isInteractiveButtonFocused) {
          return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.shiftKey) {
          onSelectPrevGlyph?.();
        } else {
          onSelectNextGlyph?.();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const panCombo = getShortcutComboMap(prefsRef.current).get('pan_hold') || 'space';
      const parts = panCombo.split('+');
      const panKey = parts[parts.length - 1];
      const releasedKey = e.key === ' ' ? 'space' : e.key.toLowerCase();
      const isDefaultSpace = panCombo === 'space' && (e.code === 'Space' || e.key === ' ');
      const isPanKeyReleased = panKey && releasedKey === panKey;
      const isPanModifierReleased =
        (panKey === 'alt' && e.key === 'Alt') ||
        (panKey === 'shift' && e.key === 'Shift') ||
        (panKey === 'ctrl' && (e.key === 'Control' || e.key === 'Meta'));
      if (isDefaultSpace || isPanKeyReleased || isPanModifierReleased) {
        propsRef.current.setIsSpacePressed(false);
      }
    };

    const handleWindowBlur = () => {
      propsRef.current.setIsSpacePressed(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, []);
}
