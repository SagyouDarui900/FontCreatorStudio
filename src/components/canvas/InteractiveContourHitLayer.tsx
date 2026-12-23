import React, { useMemo, useRef } from 'react';
import { PathContour, Point, ToolMode } from '../../types';
import { contoursToSvgPath, insertNodeOnContourAtPoint } from '../../utils/path';
import { getLiveViewport, liveInvZoomCalc } from './viewportStore';

const SELECTED_STROKE_STYLE: React.CSSProperties = {
  strokeWidth: `max(2px, ${liveInvZoomCalc(2.5)})`,
};

const HIT_STROKE_STYLE: React.CSSProperties = {
  strokeWidth: `max(20px, ${liveInvZoomCalc(22)})`,
};

export interface InteractiveContourHitLayerProps {
  contours: PathContour[];
  contoursRef?: React.MutableRefObject<PathContour[]>;
  selectedContourIds: string[];
  contourSvgMap: Map<string, string>;
  selectionColor: string;
  toolMode: ToolMode;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  setSelectedContourId: (id: string | null) => void;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedHandleType: (type: 'node' | 'handleIn' | 'handleOut' | null) => void;
  nodeDragSessionRef: React.MutableRefObject<any>;
  handleInsertNodeOnContour?: (e: React.PointerEvent, contour: PathContour) => boolean;
  onCommitHistory?: () => void;
  showCanvasToast: (msg: string, sub?: string) => void;
  handleTransformPointerDown: (e: React.PointerEvent, action: 'move', contourIds: string[]) => boolean | void;
  onSetToolMode?: (mode: ToolMode) => void;
  isGlyphLocked?: boolean;
  registerChildPointerDown?: (e: React.PointerEvent) => boolean;
  onTryNodePointerDown?: (pos: Point, e: React.PointerEvent) => boolean;
  onTryNodeDoubleClick?: (pos: Point, e: React.MouseEvent) => boolean;
}

interface ContourHitItemProps {
  contour: PathContour;
  pathD: string;
  isSelected: boolean;
  selectionColor: string;
  interactionMode: 'select' | 'node' | 'none';
  onPointerDownRef: React.MutableRefObject<(e: React.PointerEvent, contour: PathContour) => void>;
  onDoubleClickRef: React.MutableRefObject<(e: React.MouseEvent, contour: PathContour) => void>;
}

const ContourHitItem: React.FC<ContourHitItemProps> = React.memo(
  ({
    contour,
    pathD,
    isSelected,
    selectionColor,
    interactionMode,
    onPointerDownRef,
    onDoubleClickRef,
  }) => {
    if (!isSelected && interactionMode === 'none') {
      return null;
    }

    return (
      <>
        {isSelected && (
          <path
            d={pathD}
            fill="none"
            stroke={selectionColor}
            style={SELECTED_STROKE_STYLE}
            strokeDasharray="6 4"
            pointerEvents="none"
          />
        )}
        {interactionMode !== 'none' && (
          <path
            d={pathD}
            fill="transparent"
            stroke="transparent"
            style={HIT_STROKE_STYLE}
            className="cursor-pointer"
            pointerEvents={interactionMode === 'select' ? 'stroke fill' : 'stroke'}
            onPointerDown={(e) => onPointerDownRef.current(e, contour)}
            onDoubleClick={(e) => onDoubleClickRef.current(e, contour)}
          />
        )}
      </>
    );
  }
);

export const InteractiveContourHitLayer: React.FC<InteractiveContourHitLayerProps> = React.memo(({
  contours,
  contoursRef,
  selectedContourIds,
  contourSvgMap,
  selectionColor,
  toolMode,
  screenToCanvas,
  onChangeContours,
  setSelectedContourId,
  setSelectedContourIds,
  setSelectedNodeId,
  setSelectedHandleType,
  nodeDragSessionRef,
  handleInsertNodeOnContour,
  onCommitHistory,
  showCanvasToast,
  handleTransformPointerDown,
  onSetToolMode,
  isGlyphLocked = false,
  registerChildPointerDown,
  onTryNodePointerDown,
  onTryNodeDoubleClick,
}) => {
  const interactionMode: 'select' | 'node' | 'none' =
    toolMode === 'select' ? 'select' : toolMode === 'node' ? 'node' : 'none';

  const selectedContourIdSet = useMemo(
    () => (selectedContourIds.length > 0 ? new Set(selectedContourIds) : null),
    [selectedContourIds]
  );

  const onPointerDownRef = useRef<(e: React.PointerEvent, contour: PathContour) => void>(() => {});
  onPointerDownRef.current = (e: React.PointerEvent, contour: PathContour) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (toolMode === 'node') {
      if (onTryNodePointerDown) {
        if (registerChildPointerDown?.(e) === false) return;
        const hitPos = screenToCanvas(e.clientX, e.clientY);
        if (onTryNodePointerDown(hitPos, e)) {
          e.stopPropagation();
          return;
        }
      }
      if (handleInsertNodeOnContour) {
        handleInsertNodeOnContour(e, contour);
        return;
      }
      if (registerChildPointerDown?.(e) === false) return;
      e.stopPropagation();
      if (isGlyphLocked) {
        setSelectedContourId(contour.id);
        setSelectedContourIds([contour.id]);
        showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
        return;
      }
      const clickPos = screenToCanvas(e.clientX, e.clientY);
      const liveContours = contoursRef?.current || contours;
      const liveContour = liveContours.find((c) => c.id === contour.id) || contour;
      const eventZoom = getLiveViewport()?.zoom ?? 1;
      const insertResult = insertNodeOnContourAtPoint(
        liveContour,
        clickPos,
        16 / (eventZoom > 0 ? eventZoom : 1)
      );
      if (insertResult) {
        const newContours = liveContours.map((c) => (c.id === contour.id ? insertResult.updatedContour : c));
        onCommitHistory?.();
        if (contoursRef) {
          contoursRef.current = newContours;
        }
        onChangeContours(newContours, { skipHistory: true });
        setSelectedContourId(contour.id);
        setSelectedContourIds([contour.id]);
        setSelectedNodeId(insertResult.newNodeId);
        setSelectedHandleType('node');
        const insertedNode = insertResult.updatedContour.nodes.find((n) => n.id === insertResult.newNodeId);
        if (insertedNode) {
          nodeDragSessionRef.current = {
            contourId: contour.id,
            nodeId: insertResult.newNodeId,
            selectedNodeIds: [insertResult.newNodeId],
            handleType: 'node',
            startPos: clickPos,
            initialNode: { ...insertedNode },
            initialContour: { ...insertResult.updatedContour },
            hasCommittedHistory: true,
          };
          try {
            const el = e.currentTarget as Element;
            (el.closest?.('svg') || el).setPointerCapture?.(e.pointerId);
          } catch {
            // Ignored
          }
        }
        showCanvasToast('頂点を追加しました', 'ドラッグして位置を調整できます');
        return;
      }
      setSelectedContourId(contour.id);
      setSelectedContourIds([contour.id]);
      return;
    }
    if (toolMode === 'select') {
      if (onTryNodePointerDown) {
        if (registerChildPointerDown?.(e) === false) return;
        const hitPos = screenToCanvas(e.clientX, e.clientY);
        if (onTryNodePointerDown(hitPos, e)) {
          e.stopPropagation();
          return;
        }
      }
      if (e.shiftKey) {
        if (registerChildPointerDown?.(e) === false) return;
        e.stopPropagation();
        const nextIds = selectedContourIds.includes(contour.id)
          ? selectedContourIds.filter((id) => id !== contour.id)
          : [...selectedContourIds, contour.id];
        setSelectedContourIds(nextIds);
        setSelectedContourId(nextIds[0] ?? null);
        setSelectedNodeId(null);
        setSelectedHandleType(null);
        return;
      }
      const nextIds =
        selectedContourIds.includes(contour.id) && selectedContourIds.length > 1
          ? selectedContourIds
          : [contour.id];
      if (isGlyphLocked) {
        if (registerChildPointerDown?.(e) === false) return;
        e.stopPropagation();
      } else {
        const started = handleTransformPointerDown(e, 'move', nextIds);
        if (started === false) return;
      }
      setSelectedContourIds(nextIds);
      setSelectedContourId(contour.id);
      setSelectedNodeId(null);
      setSelectedHandleType(null);
    }
  };

  const onDoubleClickRef = useRef<(e: React.MouseEvent, contour: PathContour) => void>(() => {});
  onDoubleClickRef.current = (e: React.MouseEvent, contour: PathContour) => {
    if (e.button !== 0) return;
    if (toolMode === 'node') {
      if (onTryNodeDoubleClick) {
        const clickPos = screenToCanvas(e.clientX, e.clientY);
        if (onTryNodeDoubleClick(clickPos, e)) {
          e.stopPropagation();
        }
      }
      return;
    }
    if (toolMode !== 'select') return;
    e.stopPropagation();
    if (onSetToolMode) {
      onSetToolMode('node');
    }
    setSelectedContourId(contour.id);
    setSelectedContourIds([contour.id]);
    setSelectedNodeId(null);
    setSelectedHandleType(null);
    showCanvasToast('ノード編集モードに切り替えました', 'アンカーポイントとハンドルを直接編集できます');
  };

  if (interactionMode === 'none' && !selectedContourIdSet) {
    return null;
  }

  // Keep the hit stroke width a constant screen size during pinch/wheel
  // zoom with the --fcs-live-inv-zoom CSS variable (written directly to
  // the <svg> by useLiveZoomCssVars) instead of subscribing through
  // useLiveViewportZoom. This layer maps over every contour on each render,
  // so removing the per-frame re-render during zoom is the largest single
  // saving in the gesture path. The node-insert threshold below reads the
  // zoom from the store at event time instead.
  return (
    <>
      {contours.map((contour) => {
        const isSelected = selectedContourIdSet ? selectedContourIdSet.has(contour.id) : false;
        if (!isSelected && interactionMode === 'none') {
          return null;
        }
        const pathD = contourSvgMap.get(contour.id) || contoursToSvgPath([contour]);
        return (
          <ContourHitItem
            key={`contour-hit-${contour.id}`}
            contour={contour}
            pathD={pathD}
            isSelected={isSelected}
            selectionColor={selectionColor}
            interactionMode={interactionMode}
            onPointerDownRef={onPointerDownRef}
            onDoubleClickRef={onDoubleClickRef}
          />
        );
      })}
    </>
  );
});
