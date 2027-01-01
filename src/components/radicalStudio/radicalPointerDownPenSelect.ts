import type React from 'react';
import type { BezierNode, CustomPart, PathContour, Point } from '../../types';
import { getPenCloseThreshold, PEN_CLOSE_MIN_NODES } from '../canvas/penMouseStore';
import {
  generateId,
  getContoursBoundingBox,
  isPointNearContour,
} from '../../utils/path';
import { cloneContours } from '../../utils/customParts';
import type { RadicalPointerDownContext } from './radicalCanvasPointerDown';

export function handleRadicalPenPointerDown(
  ctx: RadicalPointerDownContext,
  e: React.PointerEvent<SVGSVGElement>,
  pos: Point
): void {
  const {
    zoom,
    snapToGuides,
    activePenContourRef,
    setActivePenContour,
    selectedNodeIdRef,
    setSelectedNodeId,
    isPenDraggingHandleRef,
    setIsPenDraggingHandle,
    penDragSessionRef,
    dragStartPointRef,
    setPenMousePos,
    setIsPenNearFirstNode,
    notify,
  } = ctx;

  const currentPenContour = activePenContourRef.current;
  const preContourSnapshot = currentPenContour ? { ...currentPenContour, nodes: [...currentPenContour.nodes] } : null;
  const safeZoom = Math.max(0.1, zoom);
  const snapDist = Math.max(7, Math.round(12 / safeZoom));
  let penPos = e.altKey ? pos : snapToGuides(pos, snapDist).point;

  if (e.shiftKey && currentPenContour && currentPenContour.nodes.length > 0) {
    const prevNode = currentPenContour.nodes[currentPenContour.nodes.length - 1];
    const dx = pos.x - prevNode.x;
    const dy = pos.y - prevNode.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0) {
      const angle = Math.atan2(dy, dx);
      const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
      penPos = {
        x: Number((prevNode.x + dist * Math.cos(snappedAngle)).toFixed(2)),
        y: Number((prevNode.y + dist * Math.sin(snappedAngle)).toFixed(2)),
      };
    }
  }

  if (!currentPenContour || currentPenContour.nodes.length === 0) {
    const newNode: BezierNode = {
      id: generateId(),
      x: penPos.x,
      y: penPos.y,
      handleIn: null,
      handleOut: null,
      type: 'corner',
    };
    const createdContour: PathContour = {
      id: generateId(),
      closed: false,
      nodes: [newNode],
    };
    activePenContourRef.current = createdContour;
    setActivePenContour(createdContour);
    selectedNodeIdRef.current = newNode.id;
    setSelectedNodeId(newNode.id);
    isPenDraggingHandleRef.current = true;
    setIsPenDraggingHandle(false);
    penDragSessionRef.current = {
      startPos: penPos,
      nodeId: newNode.id,
      isDraggingHandle: false,
      lockedHandleIn: null,
      preContourSnapshot,
    };
    dragStartPointRef.current = penPos;
    setPenMousePos(penPos);
  } else {
    const firstNode = currentPenContour.nodes[0];
    const closeThresh = getPenCloseThreshold(zoom, e.pointerType);
    const distToFirst = e.shiftKey
      ? Math.hypot(penPos.x - firstNode.x, penPos.y - firstNode.y)
      : Math.min(
          Math.hypot(penPos.x - firstNode.x, penPos.y - firstNode.y),
          Math.hypot(pos.x - firstNode.x, pos.y - firstNode.y)
        );

    if (distToFirst <= closeThresh && currentPenContour.nodes.length >= 2) {
      if (currentPenContour.nodes.length < PEN_CLOSE_MIN_NODES) {
        notify('パスを閉じるには3点以上が必要です', 'info');
        return;
      }
      const startAnchor = { x: firstNode.x, y: firstNode.y };
      selectedNodeIdRef.current = firstNode.id;
      setSelectedNodeId(firstNode.id);
      isPenDraggingHandleRef.current = true;
      setIsPenDraggingHandle(false);
      penDragSessionRef.current = {
        startPos: startAnchor,
        nodeId: firstNode.id,
        isDraggingHandle: false,
        isClosingPath: true,
        lockedHandleIn: firstNode.handleIn ?? null,
        originalStartNode: firstNode,
        preContourSnapshot,
      };
      dragStartPointRef.current = startAnchor;
      setPenMousePos(startAnchor);
      setIsPenNearFirstNode(true);
    } else {
      const lastNode = currentPenContour.nodes[currentPenContour.nodes.length - 1];
      const reEditThresh = (e.pointerType === 'touch' ? 18 : 12) / safeZoom;
      const directAnchorHitThresh = (e.pointerType === 'touch' ? 10 : 6) / safeZoom;
      const effectiveReEditThresh = lastNode.handleOut ? reEditThresh : directAnchorHitThresh;
      const distToLast = Math.min(
        Math.hypot(penPos.x - lastNode.x, penPos.y - lastNode.y),
        Math.hypot(pos.x - lastNode.x, pos.y - lastNode.y)
      );

      if (distToLast <= effectiveReEditThresh) {
        const lastAnchor = { x: lastNode.x, y: lastNode.y };
        selectedNodeIdRef.current = lastNode.id;
        setSelectedNodeId(lastNode.id);
        isPenDraggingHandleRef.current = true;
        setIsPenDraggingHandle(false);
        penDragSessionRef.current = {
          startPos: lastAnchor,
          nodeId: lastNode.id,
          isDraggingHandle: false,
          isReEditingLast: true,
          lockedHandleIn: lastNode.handleIn ?? null,
          hadHandleOutBeforeReEdit: Boolean(lastNode.handleOut),
          preContourSnapshot,
        };
        dragStartPointRef.current = lastAnchor;
        setPenMousePos(lastAnchor);
      } else {
        const newNode: BezierNode = {
          id: generateId(),
          x: penPos.x,
          y: penPos.y,
          handleIn: null,
          handleOut: null,
          type: 'corner',
        };
        const updatedPenContour: PathContour = {
          ...currentPenContour,
          nodes: [...currentPenContour.nodes, newNode],
        };
        activePenContourRef.current = updatedPenContour;
        setActivePenContour(updatedPenContour);
        selectedNodeIdRef.current = newNode.id;
        setSelectedNodeId(newNode.id);
        isPenDraggingHandleRef.current = true;
        setIsPenDraggingHandle(false);
        penDragSessionRef.current = {
          startPos: penPos,
          nodeId: newNode.id,
          isDraggingHandle: false,
          lockedHandleIn: null,
          preContourSnapshot,
        };
        dragStartPointRef.current = penPos;
        setPenMousePos(penPos);
      }
    }
  }
}

export function handleRadicalSelectPointerDown(
  ctx: RadicalPointerDownContext,
  e: React.PointerEvent<SVGSVGElement>,
  pos: Point,
  activePart: CustomPart
): void {
  const {
    isMoveAllPart,
    zoom,
    dragStartContoursRef,
    dragCurrentContoursRef,
    selectedHandleTypeRef,
    isDraggingContourRef,
    dragStartPointRef,
    selectedContourIdRef,
    setSelectedContourId,
    selectedNodeIdRef,
    setSelectedNodeId,
    isDraggingNodeRef,
  } = ctx;

  const initialContours = cloneContours(activePart.contours);
  dragStartContoursRef.current = initialContours;
  dragCurrentContoursRef.current = initialContours;
  if (isMoveAllPart) {
    selectedHandleTypeRef.current = null;
    isDraggingContourRef.current = true;
    dragStartPointRef.current = pos;
    return;
  }
  const safeZoom = Math.max(0.1, zoom);
  const hitRadius = (e.pointerType === 'touch' ? 24 : 16) / safeZoom;

  // 1. Check Handle Hits on all nodes of the selected contour (prioritizing selectedNodeId first)
  if (selectedContourIdRef.current) {
    const targetContour = activePart.contours.find((c) => c.id === selectedContourIdRef.current);
    if (targetContour) {
      const orderedNodes = selectedNodeIdRef.current
        ? [
            ...targetContour.nodes.filter((n) => n.id === selectedNodeIdRef.current),
            ...targetContour.nodes.filter((n) => n.id !== selectedNodeIdRef.current),
          ]
        : targetContour.nodes;
      for (const targetNode of orderedNodes) {
        if (targetNode.handleIn) {
          const dIn = Math.hypot(pos.x - targetNode.handleIn.x, pos.y - targetNode.handleIn.y);
          if (dIn < hitRadius) {
            selectedNodeIdRef.current = targetNode.id;
            setSelectedNodeId(targetNode.id);
            selectedHandleTypeRef.current = 'handleIn';
            isDraggingNodeRef.current = true;
            dragStartPointRef.current = pos;
            return;
          }
        }
        if (targetNode.handleOut) {
          const dOut = Math.hypot(pos.x - targetNode.handleOut.x, pos.y - targetNode.handleOut.y);
          if (dOut < hitRadius) {
            selectedNodeIdRef.current = targetNode.id;
            setSelectedNodeId(targetNode.id);
            selectedHandleTypeRef.current = 'handleOut';
            isDraggingNodeRef.current = true;
            dragStartPointRef.current = pos;
            return;
          }
        }
      }
    }
  }

  // 2. Check node hits
  let foundNode = false;
  for (const contour of activePart.contours) {
    for (const node of contour.nodes) {
      const distNode = Math.hypot(pos.x - node.x, pos.y - node.y);
      if (distNode < hitRadius) {
        selectedContourIdRef.current = contour.id;
        setSelectedContourId(contour.id);
        selectedNodeIdRef.current = node.id;
        setSelectedNodeId(node.id);
        selectedHandleTypeRef.current = 'node';
        isDraggingNodeRef.current = true;
        dragStartPointRef.current = pos;
        foundNode = true;
        break;
      }
    }
    if (foundNode) break;
  }

  // 3. Check contour hits (Proximity to stroke segments for accurate selection)
  if (!foundNode) {
    const contourHitThreshold = Math.max(16, 24 / zoom);
    let clickedContour = activePart.contours.find((contour) =>
      isPointNearContour(pos, contour, contourHitThreshold)
    );

    // Fallback: AABB check for filled interior of closed shapes
    if (!clickedContour) {
      clickedContour = activePart.contours.find((contour) => {
        const bbox = getContoursBoundingBox([contour]);
        return (
          pos.x >= bbox.minX &&
          pos.x <= bbox.maxX &&
          pos.y >= bbox.minY &&
          pos.y <= bbox.maxY
        );
      });
    }

    if (clickedContour) {
      selectedContourIdRef.current = clickedContour.id;
      setSelectedContourId(clickedContour.id);
      selectedNodeIdRef.current = null;
      setSelectedNodeId(null);
      isDraggingContourRef.current = true;
      dragStartPointRef.current = pos;
    } else {
      selectedContourIdRef.current = null;
      setSelectedContourId(null);
      selectedNodeIdRef.current = null;
      setSelectedNodeId(null);
    }
    selectedHandleTypeRef.current = null;
  }
}
