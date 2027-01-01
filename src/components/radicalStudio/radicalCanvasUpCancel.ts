import type React from 'react';
import type { StrokePoint } from '../../types';
import {
  blendStrokePressure,
  calibrateStylusPressure,
  getBrushEventTimeStamp,
} from '../../utils/brush';
import { PEN_CLOSE_MIN_NODES } from '../canvas/penMouseStore';
import {
  isShapeToolMode,
  normalizeGlyphContoursWinding,
  subtractEraserStrokeFromContours,
  unionContours,
} from '../../utils/path';
import { areContoursEqual } from './radicalCanvasHelpers';
import {
  type RadicalPointerUpCancelContext,
  runRadicalPointerCancel,
} from './radicalCanvasCancel';

export type { RadicalPointerUpCancelContext };
export { runRadicalPointerCancel };

/**
 * Handles pointer up on the Radical Studio canvas, committing completed eraser,
 * select-drag, pen, brush, or shape actions.
 */
export function runRadicalPointerUp(
  ctx: RadicalPointerUpCancelContext,
  e: React.PointerEvent<SVGSVGElement>
): void {
  const {
    activePart,
    toolMode,
    eraserMode,
    eraserRadius,
    isEraserStraightMode,
    isAutoUnionMode,
    zoom,
    activeTouchesRef,
    touchPinchInitialDistRef,
    isPanningRef,
    setIsPanning,
    isDraggingNodeRef,
    isDraggingContourRef,
    selectedHandleTypeRef,
    setActiveSnapLines,
    isErasingRef,
    eraserStartPosRef,
    eraserStraightSessionRef,
    eraserStrokePointsRef,
    eraserInitialContoursRef,
    eraserCurrentContoursRef,
    activeEraserSvgDRef,
    activeEraserPathRef,
    activeEraserGuideRef,
    dragStartContoursRef,
    dragCurrentContoursRef,
    activePenContourRef,
    setActivePenContour,
    isPenDraggingHandleRef,
    setIsPenDraggingHandle,
    penDragSessionRef,
    isDrawingStrokeRef,
    isPenDrawingRef,
    brushStrokePointsRef,
    brushFreehandPointsRef,
    wasBrushStraightModeRef,
    brushStrokePointerIdRef,
    shapeStartPointRef,
    shapeCurrentPointRef,
    setShapeStartPoint,
    setShapeCurrentPoint,
    setShapeDragModifiers,
    selectedContourIdRef,
    setSelectedContourId,
    setParts,
    setUndoStack,
    setRedoStack,
    commitPartChange,
    notify,
    flushPanZoomCommit,
    finalizeClosedPartPenContour,
    noteBrushTapContactSize,
    getActiveBrushConfig,
    getCanvasCoordsFromClient,
    finalizeRadicalBrushStroke,
    getShapeContours,
    onPointerCancel,
  } = ctx;

  // Pointer cancellation must discard the in-progress gesture instead of
  // committing a shape, eraser stroke, or drag as if it completed normally.
  if (e.type === 'pointercancel') {
    onPointerCancel(e);
    return;
  }

  if (e.pointerType === 'pen') {
    isPenDrawingRef.current = false;
  }
  if (e.pointerType === 'touch') {
    activeTouchesRef.current.delete(e.pointerId);
    if (activeTouchesRef.current.size < 2) {
      touchPinchInitialDistRef.current = null;
    }
  }

  flushPanZoomCommit();
  isPanningRef.current = false;
  setIsPanning(false);
  isDraggingNodeRef.current = false;
  isDraggingContourRef.current = false;
  selectedHandleTypeRef.current = null;
  setActiveSnapLines({ x: null, y: null });
  try {
    (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
  } catch {
    // Ignore pointer capture release rejection
  }

  // Finalize Eraser Tool
  if (isErasingRef.current && toolMode === 'eraser') {
    const usedStraight = eraserStraightSessionRef.current || isEraserStraightMode;
    isErasingRef.current = false;
    eraserStartPosRef.current = null;
    eraserStraightSessionRef.current = false;
    activeEraserSvgDRef.current = '';
    if (activeEraserPathRef.current) {
      activeEraserPathRef.current.setAttribute('d', '');
      activeEraserPathRef.current.setAttribute('stroke-linecap', isEraserStraightMode ? 'butt' : 'round');
      activeEraserPathRef.current.setAttribute('stroke-linejoin', isEraserStraightMode ? 'miter' : 'round');
    }
    if (activeEraserGuideRef.current) {
      activeEraserGuideRef.current.setAttribute('d', '');
    }

    if (eraserMode === 'cut' && eraserStrokePointsRef.current.length > 0 && activePart) {
      const rawPts = eraserStrokePointsRef.current;
      eraserStrokePointsRef.current = [];
      const hasDragSegment =
        rawPts.length >= 2 &&
        Math.hypot(rawPts[rawPts.length - 1].x - rawPts[0].x, rawPts[rawPts.length - 1].y - rawPts[0].y) >= 1;
      const pts =
        rawPts.length === 1
          ? [rawPts[0], { x: rawPts[0].x + 0.1, y: rawPts[0].y + 0.1 }]
          : usedStraight && hasDragSegment && rawPts.length > 2
            ? [rawPts[0], rawPts[rawPts.length - 1]]
            : rawPts;
      const capStyle = usedStraight && hasDragSegment ? 'butt' : 'round';
      const updated = subtractEraserStrokeFromContours(activePart.contours, pts, eraserRadius, capStyle);
      if (updated !== activePart.contours) {
        commitPartChange(updated);
        notify(usedStraight && hasDragSegment ? '直線でパスを切断・削り取りました' : 'パスを削り・分割しました', 'info');
      }
    } else {
      eraserStrokePointsRef.current = [];
      const initialContours = eraserInitialContoursRef.current;
      const currentContours = eraserCurrentContoursRef.current;
      if (initialContours && currentContours && !areContoursEqual(initialContours, currentContours)) {
        setUndoStack((prev) => [...prev.slice(-25), initialContours]);
        setRedoStack([]);
        setParts((prevParts) =>
          prevParts.map((p) =>
            p.id === activePart?.id
              ? { ...p, contours: currentContours, updatedAt: Date.now() }
              : p
          )
        );
      }
    }
    eraserInitialContoursRef.current = null;
    eraserCurrentContoursRef.current = null;
    return;
  }

  // Record undo state if a node or contour drag occurred in select mode
  if (dragStartContoursRef.current && dragCurrentContoursRef.current && activePart) {
    const startContours = dragStartContoursRef.current;
    const finalContours = dragCurrentContoursRef.current;
    if (!areContoursEqual(startContours, finalContours)) {
      setUndoStack((prev) => [...prev.slice(-25), startContours]);
      setRedoStack([]);
      setParts((prevParts) =>
        prevParts.map((p) =>
          p.id === activePart.id
            ? { ...p, contours: finalContours, updatedAt: Date.now() }
            : p
        )
      );
    }
    dragStartContoursRef.current = null;
    dragCurrentContoursRef.current = null;
  }

  // Finalize Pen dragging
  if (toolMode === 'pen') {
    const session = penDragSessionRef.current;
    const currentPenContour = activePenContourRef.current;
    isPenDraggingHandleRef.current = false;
    setIsPenDraggingHandle(false);
    penDragSessionRef.current = null;
    if (session && currentPenContour && activePart) {
      const didDragHandle = Boolean(session.isDraggingHandle && !session.isHandleCollapsed);
      if (session.isClosingPath && currentPenContour.nodes.length < PEN_CLOSE_MIN_NODES) {
        notify('パスを閉じるには3点以上が必要です', 'info');
      } else if (session.isClosingPath && currentPenContour.nodes.length >= PEN_CLOSE_MIN_NODES) {
        const nodes = [...currentPenContour.nodes];
        if (!didDragHandle && session.originalStartNode) {
          nodes[0] = { ...session.originalStartNode };
        } else if (didDragHandle && e.altKey && nodes[0]) {
          nodes[0] = { ...nodes[0], type: 'corner' };
        }
        finalizeClosedPartPenContour(
          { ...currentPenContour, nodes },
          didDragHandle,
          'パスを閉じました'
        );
      } else if (session.isReEditingLast && !didDragHandle && session.hadHandleOutBeforeReEdit) {
        const updatedNodes = currentPenContour.nodes.map((node) =>
          node.id === session.nodeId
            ? { ...node, type: 'corner' as const, handleOut: null }
            : node
        );
        const updatedContour = { ...currentPenContour, nodes: updatedNodes };
        activePenContourRef.current = updatedContour;
        setActivePenContour(updatedContour);
        notify('次セグメントを直線（角）に切替', 'info');
      } else if (session.isReEditingLast && didDragHandle) {
        const updatedNodes = currentPenContour.nodes.map((node) =>
          node.id === session.nodeId
            ? { ...node, type: 'corner' as const }
            : node
        );
        const updatedContour = { ...currentPenContour, nodes: updatedNodes };
        activePenContourRef.current = updatedContour;
        setActivePenContour(updatedContour);
      } else if (didDragHandle && (e.altKey || session.hasBrokenHandleSymmetry)) {
        const updatedNodes = currentPenContour.nodes.map((node) =>
          node.id === session.nodeId
            ? { ...node, type: 'corner' as const }
            : node
        );
        const updatedContour = { ...currentPenContour, nodes: updatedNodes };
        activePenContourRef.current = updatedContour;
        setActivePenContour(updatedContour);
      }
    }
    return;
  }

  if (!activePart) return;

  // Finalize Brush
  if (isDrawingStrokeRef.current && toolMode === 'brush') {
    const strokePointerId = brushStrokePointerIdRef.current;
    if (strokePointerId !== null && typeof e.pointerId === 'number' && e.pointerId !== strokePointerId) {
      return;
    }
    if (
      !wasBrushStraightModeRef.current &&
      typeof e.clientX === 'number' &&
      Number.isFinite(e.clientX) &&
      typeof e.clientY === 'number' &&
      Number.isFinite(e.clientY)
    ) {
      noteBrushTapContactSize(e.width, e.height);
      const activePressureSensitivity = getActiveBrushConfig().pressureSensitivity;
      const lastPt = brushStrokePointsRef.current[brushStrokePointsRef.current.length - 1];
      let finalPos = getCanvasCoordsFromClient(e.clientX, e.clientY);
      const evTime = getBrushEventTimeStamp(e.timeStamp);
      const pointerType = e.pointerType;
      if ((pointerType === 'mouse' || pointerType === 'touch') && lastPt) {
        finalPos = {
          x: finalPos.x * 0.75 + lastPt.x * 0.25,
          y: finalPos.y * 0.75 + lastPt.y * 0.25,
        };
      }
      if (lastPt) {
        const dx = finalPos.x - lastPt.x;
        const dy = finalPos.y - lastPt.y;
        const minSampleDist = 1.5 / (zoom || 1);
        let p = lastPt.pressure ?? 0.5;
        if (activePressureSensitivity === 'off') {
          p = 0.5;
        } else if (pointerType === 'pen') {
          const rawPres = calibrateStylusPressure(typeof e.pressure === 'number' ? e.pressure : 0);
          p = blendStrokePressure(pointerType, activePressureSensitivity, rawPres, lastPt.pressure);
        }
        if (dx * dx + dy * dy < minSampleDist * minSampleDist) {
          if (pointerType === 'pen' && activePressureSensitivity !== 'off' && Math.abs(p - (lastPt.pressure ?? 0.5)) >= 0.03) {
            lastPt.pressure = p;
            lastPt.time = evTime;
          }
        } else {
          const ptItem: StrokePoint = { x: finalPos.x, y: finalPos.y, pressure: p, time: evTime, pointerType };
          brushStrokePointsRef.current.push(ptItem);
          brushFreehandPointsRef.current.push(ptItem);
        }
      }
    }
    finalizeRadicalBrushStroke(true);
    return;
  }

  // Finalize Shape
  const startPt = shapeStartPointRef.current;
  const currPt = shapeCurrentPointRef.current;
  if (isShapeToolMode(toolMode) && startPt && currPt) {
    const dist = Math.hypot(
      currPt.x - startPt.x,
      currPt.y - startPt.y
    );
    const isClickCreate = dist < 10 / (zoom || 1);
    const p1 = isClickCreate
      ? toolMode === 'line'
        ? { x: startPt.x - 120, y: startPt.y }
        : { x: startPt.x - 120, y: startPt.y - 120 }
      : startPt;
    const p2 = isClickCreate
      ? toolMode === 'line'
        ? { x: startPt.x + 120, y: startPt.y }
        : { x: startPt.x + 120, y: startPt.y + 120 }
      : currPt;

    const newShapeContours = getShapeContours(toolMode, p1, p2, {
      shiftKey: Boolean(e.shiftKey),
      altKey: Boolean(e.altKey),
      ignoreCenterMode: isClickCreate,
    });
    if (isAutoUnionMode && activePart.contours.length > 0) {
      try {
        const unioned = unionContours([...activePart.contours, ...newShapeContours]);
        if (unioned && unioned.length > 0) {
          commitPartChange(normalizeGlyphContoursWinding(unioned));
        } else {
          commitPartChange([...activePart.contours, ...newShapeContours]);
        }
      } catch {
        commitPartChange([...activePart.contours, ...newShapeContours]);
      }
    } else {
      commitPartChange([...activePart.contours, ...newShapeContours]);
    }
    const nextSelectedId = newShapeContours[0]?.id || null;
    selectedContourIdRef.current = nextSelectedId;
    setSelectedContourId(nextSelectedId);
    shapeStartPointRef.current = null;
    shapeCurrentPointRef.current = null;
    setShapeStartPoint(null);
    setShapeCurrentPoint(null);
    setShapeDragModifiers({ shiftKey: false, altKey: false });
    setActiveSnapLines({ x: null, y: null });
  }
}
