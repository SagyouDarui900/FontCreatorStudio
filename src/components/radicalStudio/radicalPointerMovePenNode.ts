import type React from 'react';
import type { Point } from '../../types';
import { getPenCloseThreshold, PEN_CLOSE_MIN_NODES } from '../canvas/penMouseStore';
import { transformContours } from '../../utils/path';
import type { RadicalPointerMoveContext } from './radicalCanvasPointerMove';

/**
 * Updates pen cursor preview and first-node closing detection while hovering in pen mode.
 */
export function handleRadicalPenHoverMove(
  ctx: RadicalPointerMoveContext,
  e: React.PointerEvent<SVGSVGElement>,
  rawPos: Point,
  pos: Point
): void {
  const {
    toolMode,
    zoom,
    activeSnapLines,
    setActiveSnapLines,
    penMousePos,
    setPenMousePos,
    setIsPenNearFirstNode,
    activePenContourRef,
    penDragSessionRef,
    isPenDraggingHandleRef,
  } = ctx;

  if (toolMode !== 'pen') return;

  const currentPenContour = activePenContourRef.current;
  const session = penDragSessionRef.current;
  let previewPos = e.altKey ? rawPos : pos;
  if (!isPenDraggingHandleRef.current) {
    if (e.shiftKey && currentPenContour && currentPenContour.nodes.length > 0) {
      const prevNode = currentPenContour.nodes[currentPenContour.nodes.length - 1];
      const dx = rawPos.x - prevNode.x;
      const dy = rawPos.y - prevNode.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0) {
        const angle = Math.atan2(dy, dx);
        const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
        previewPos = {
          x: Number((prevNode.x + dist * Math.cos(snappedAngle)).toFixed(2)),
          y: Number((prevNode.y + dist * Math.sin(snappedAngle)).toFixed(2)),
        };
      }
      if (activeSnapLines.x !== null || activeSnapLines.y !== null) {
        setActiveSnapLines({ x: null, y: null });
      }
    }
    let isNearFirst = Boolean(session?.isClosingPath);
    if (currentPenContour && currentPenContour.nodes.length >= PEN_CLOSE_MIN_NODES) {
      const firstNode = currentPenContour.nodes[0];
      const closeThresh = getPenCloseThreshold(zoom, e.pointerType);
      const distToFirst = e.shiftKey
        ? Math.hypot(previewPos.x - firstNode.x, previewPos.y - firstNode.y)
        : Math.min(
            Math.hypot(rawPos.x - firstNode.x, rawPos.y - firstNode.y),
            Math.hypot(previewPos.x - firstNode.x, previewPos.y - firstNode.y)
          );
      if (distToFirst <= closeThresh) {
        previewPos = { x: firstNode.x, y: firstNode.y };
        isNearFirst = true;
      }
    }
    setIsPenNearFirstNode(isNearFirst);
    if (!penMousePos || Math.hypot(penMousePos.x - previewPos.x, penMousePos.y - previewPos.y) > 0.5) {
      setPenMousePos(previewPos);
    }
  }
}

/**
 * Handles active pen Bezier handle dragging during pointer move.
 * Returns true when toolMode === 'pen' so caller returns early as before.
 */
export function handleRadicalPenHandleDragMove(
  ctx: RadicalPointerMoveContext,
  e: React.PointerEvent<SVGSVGElement>,
  rawPos: Point
): boolean {
  const {
    toolMode,
    zoom,
    setIsPenNearFirstNode,
    setIsPenDraggingHandle,
    setActivePenContour,
    activePenContourRef,
    penDragSessionRef,
    isPenDraggingHandleRef,
  } = ctx;

  if (toolMode !== 'pen') return false;

  const currentPenContour = activePenContourRef.current;
  const session = penDragSessionRef.current;
  if (session?.isClosingPath) {
    setIsPenNearFirstNode(true);
  }

  if (isPenDraggingHandleRef.current && session && currentPenContour) {
    let dx = rawPos.x - session.startPos.x;
    let dy = rawPos.y - session.startPos.y;
    const dist = Math.hypot(dx, dy);
    const retractThreshold = 3 / Math.max(0.1, zoom);
    if (dist > retractThreshold) {
      session.isDraggingHandle = true;
      session.isHandleCollapsed = false;
      setIsPenDraggingHandle(true);
      if (e.altKey) {
        session.hasBrokenHandleSymmetry = true;
      }
      if (e.shiftKey) {
        const angle = Math.atan2(dy, dx);
        const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
        dx = dist * Math.cos(snappedAngle);
        dy = dist * Math.sin(snappedAngle);
      }
      const handleOut: Point = {
        x: Number((session.startPos.x + dx).toFixed(2)),
        y: Number((session.startPos.y + dy).toFixed(2)),
      };
      const oppositeHandle: Point = {
        x: Number((session.startPos.x - dx).toFixed(2)),
        y: Number((session.startPos.y - dy).toFixed(2)),
      };
      const isAlt = e.altKey;
      const updatedNodes = currentPenContour.nodes.map((node) => {
        if (node.id !== session.nodeId) return node;
        if (session.isClosingPath) {
          const keepExistingOut = isAlt && session.originalStartNode;
          return {
            ...node,
            type: isAlt ? ('corner' as const) : ('smooth' as const),
            handleIn: oppositeHandle,
            handleOut: keepExistingOut ? (session.originalStartNode!.handleOut ?? null) : handleOut,
          };
        }
        if (session.isReEditingLast) {
          return {
            ...node,
            type: 'corner' as const,
            handleOut,
            handleIn: session.lockedHandleIn ?? null,
          };
        }
        if (!isAlt && !session.hasBrokenHandleSymmetry) {
          session.lockedHandleIn = oppositeHandle;
        }
        const isCornerType = isAlt || Boolean(session.hasBrokenHandleSymmetry);
        return {
          ...node,
          type: isCornerType ? ('corner' as const) : ('smooth' as const),
          handleOut,
          handleIn: isCornerType ? (session.lockedHandleIn ?? null) : oppositeHandle,
        };
      });
      const updatedPenContour = {
        ...currentPenContour,
        nodes: updatedNodes,
      };
      activePenContourRef.current = updatedPenContour;
      setActivePenContour(updatedPenContour);
    } else if (session.isDraggingHandle) {
      session.isHandleCollapsed = true;
      setIsPenDraggingHandle(false);
      const updatedNodes = currentPenContour.nodes.map((node) => {
        if (node.id !== session.nodeId) return node;
        if (session.isClosingPath && session.originalStartNode) {
          return { ...session.originalStartNode };
        }
        if (session.isReEditingLast) {
          return {
            ...node,
            type: 'corner' as const,
            handleOut: null,
            handleIn: session.lockedHandleIn ?? null,
          };
        }
        return {
          ...node,
          type: 'corner' as const,
          handleOut: null,
          handleIn: session.hasBrokenHandleSymmetry ? (session.lockedHandleIn ?? null) : null,
        };
      });
      const updatedPenContour = {
        ...currentPenContour,
        nodes: updatedNodes,
      };
      activePenContourRef.current = updatedPenContour;
      setActivePenContour(updatedPenContour);
    }
  }
  return true;
}

/**
 * Handles dragging a single node/Bezier handle or a full contour/part in Select mode.
 * Returns true if a node or contour drag was active and handled.
 */
export function handleRadicalNodeAndContourDragMove(
  ctx: RadicalPointerMoveContext,
  e: React.PointerEvent<SVGSVGElement>,
  rawPos: Point,
  pos: Point
): boolean {
  const {
    activePart,
    isMoveAllPart,
    setParts,
    isDraggingNodeRef,
    isDraggingContourRef,
    selectedHandleTypeRef,
    selectedNodeIdRef,
    selectedContourIdRef,
    dragStartPointRef,
    dragStartContoursRef,
    dragCurrentContoursRef,
  } = ctx;

  // Dragging handle or node in Select mode
  if (isDraggingNodeRef.current && selectedNodeIdRef.current && selectedContourIdRef.current && activePart) {
    const roundTenth = (v: number) => Math.round(v * 10) / 10;
    const targetContourId = selectedContourIdRef.current;
    const targetNodeId = selectedNodeIdRef.current;
    const handleType = selectedHandleTypeRef.current;
    const movePos = e.altKey ? rawPos : pos;
    const totalDx = movePos.x - dragStartPointRef.current.x;
    const totalDy = movePos.y - dragStartPointRef.current.y;
    const roundedHandlePos = { x: roundTenth(rawPos.x), y: roundTenth(rawPos.y) };

    const sourceContours = dragStartContoursRef.current || activePart.contours;
    const updated = sourceContours.map((contour) => {
      if (contour.id !== targetContourId) return contour;
      return {
        ...contour,
        spiroMeta: undefined,
        nodes: contour.nodes.map((node) => {
          if (node.id !== targetNodeId) return node;

          if (handleType === 'handleIn') {
            let nextHandleIn = roundedHandlePos;
            if (e.shiftKey) {
              const sdx = nextHandleIn.x - node.x;
              const sdy = nextHandleIn.y - node.y;
              const dist = Math.hypot(sdx, sdy);
              if (dist > 0.01) {
                const snapAngle = Math.round(Math.atan2(sdy, sdx) / (Math.PI / 4)) * (Math.PI / 4);
                nextHandleIn = {
                  x: roundTenth(node.x + Math.cos(snapAngle) * dist),
                  y: roundTenth(node.y + Math.sin(snapAngle) * dist),
                };
              }
            }
            if (e.altKey) {
              return { ...node, type: 'corner' as const, handleIn: nextHandleIn };
            }
            let nextHandleOut = node.handleOut;
            if ((node.type === 'smooth' || node.type === 'symmetric') && node.handleOut) {
              const hdx = nextHandleIn.x - node.x;
              const hdy = nextHandleIn.y - node.y;
              const lenIn = Math.hypot(hdx, hdy);
              if (lenIn > 0.01) {
                const lenOut =
                  node.type === 'symmetric'
                    ? lenIn
                    : Math.hypot(node.handleOut.x - node.x, node.handleOut.y - node.y);
                const angleOut = Math.atan2(hdy, hdx) + Math.PI;
                nextHandleOut = {
                  x: roundTenth(node.x + Math.cos(angleOut) * lenOut),
                  y: roundTenth(node.y + Math.sin(angleOut) * lenOut),
                };
              }
            }
            return { ...node, handleIn: nextHandleIn, handleOut: nextHandleOut };
          }

          if (handleType === 'handleOut') {
            let nextHandleOut = roundedHandlePos;
            if (e.shiftKey) {
              const sdx = nextHandleOut.x - node.x;
              const sdy = nextHandleOut.y - node.y;
              const dist = Math.hypot(sdx, sdy);
              if (dist > 0.01) {
                const snapAngle = Math.round(Math.atan2(sdy, sdx) / (Math.PI / 4)) * (Math.PI / 4);
                nextHandleOut = {
                  x: roundTenth(node.x + Math.cos(snapAngle) * dist),
                  y: roundTenth(node.y + Math.sin(snapAngle) * dist),
                };
              }
            }
            if (e.altKey) {
              return { ...node, type: 'corner' as const, handleOut: nextHandleOut };
            }
            let nextHandleIn = node.handleIn;
            if ((node.type === 'smooth' || node.type === 'symmetric') && node.handleIn) {
              const hdx = nextHandleOut.x - node.x;
              const hdy = nextHandleOut.y - node.y;
              const lenOut = Math.hypot(hdx, hdy);
              if (lenOut > 0.01) {
                const lenIn =
                  node.type === 'symmetric'
                    ? lenOut
                    : Math.hypot(node.handleIn.x - node.x, node.handleIn.y - node.y);
                const angleIn = Math.atan2(hdy, hdx) + Math.PI;
                nextHandleIn = {
                  x: roundTenth(node.x + Math.cos(angleIn) * lenIn),
                  y: roundTenth(node.y + Math.sin(angleIn) * lenIn),
                };
              }
            }
            return { ...node, handleIn: nextHandleIn, handleOut: nextHandleOut };
          }

          // Dragging node anchor point itself from initial drag-start geometry
          return {
            ...node,
            x: roundTenth(node.x + totalDx),
            y: roundTenth(node.y + totalDy),
            handleIn: node.handleIn
              ? { x: roundTenth(node.handleIn.x + totalDx), y: roundTenth(node.handleIn.y + totalDy) }
              : null,
            handleOut: node.handleOut
              ? { x: roundTenth(node.handleOut.x + totalDx), y: roundTenth(node.handleOut.y + totalDy) }
              : null,
          };
        }),
      };
    });

    dragCurrentContoursRef.current = updated;
    setParts((prev) =>
      prev.map((p) => (p.id === activePart.id ? { ...p, contours: updated } : p))
    );
    return true;
  }

  // Dragging whole selected contour
  if (isDraggingContourRef.current && activePart && (selectedContourIdRef.current || isMoveAllPart)) {
    const dx = pos.x - dragStartPointRef.current.x;
    const dy = pos.y - dragStartPointRef.current.y;
    const targetContourId = selectedContourIdRef.current;

    const sourceContours = dragCurrentContoursRef.current || activePart.contours;
    const updated = sourceContours.map((contour) => {
      if (!isMoveAllPart && contour.id !== targetContourId) return contour;
      return transformContours([contour], (p) => ({ x: p.x + dx, y: p.y + dy }))[0];
    });

    dragCurrentContoursRef.current = updated;
    dragStartPointRef.current = pos;
    setParts((prev) =>
      prev.map((p) => (p.id === activePart.id ? { ...p, contours: updated } : p))
    );
    return true;
  }

  return false;
}
