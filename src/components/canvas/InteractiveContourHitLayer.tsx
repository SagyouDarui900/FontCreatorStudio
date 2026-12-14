import React from 'react';
import { PathContour, Point, ToolMode } from '../../types';
import { contoursToSvgPath, insertNodeOnContourAtPoint } from '../../utils/path';
import { getLiveViewport, liveInvZoomCalc } from './viewportStore';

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
}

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
}) => {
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
        const isSelected = selectedContourIds.includes(contour.id);
        const pathD = contourSvgMap.get(contour.id) || contoursToSvgPath([contour]);
        return (
          <React.Fragment key={`contour-hit-${contour.id}`}>
            {isSelected && (
              <path
                d={pathD}
                fill="none"
                stroke={selectionColor}
                style={{ strokeWidth: `max(2px, ${liveInvZoomCalc(2.5)})` }}
                strokeDasharray="6 4"
                pointerEvents="none"
              />
            )}
            <path
              d={pathD}
              fill="transparent"
              stroke="transparent"
              style={{ strokeWidth: `max(20px, ${liveInvZoomCalc(22)})` }}
              className={toolMode === 'select' || toolMode === 'node' ? 'cursor-pointer' : 'pointer-events-none'}
              pointerEvents={toolMode === 'select' ? 'stroke fill' : toolMode === 'node' ? 'stroke' : 'none'}
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                if (toolMode === 'node') {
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
              }}
              onDoubleClick={(e) => {
                if (toolMode !== 'select' || e.button !== 0) return;
                e.stopPropagation();
                if (onSetToolMode) {
                  onSetToolMode('node');
                }
                setSelectedContourId(contour.id);
                setSelectedContourIds([contour.id]);
                setSelectedNodeId(null);
                setSelectedHandleType(null);
                showCanvasToast('ノード編集モードに切り替えました', 'アンカーポイントとハンドルを直接編集できます');
              }}
            />
          </React.Fragment>
        );
      })}
    </>
  );
});
