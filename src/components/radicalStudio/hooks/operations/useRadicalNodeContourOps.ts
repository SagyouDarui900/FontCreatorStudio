import React from 'react';
import { CustomPart, PathContour } from '../../../../types';
import {
  flipMultipleContoursH,
  flipMultipleContoursV,
  generateId,
  smoothStrokeContour,
} from '../../../../utils/path';

export interface UseRadicalNodeContourOpsProps {
  activePart: CustomPart | null;
  selectedContourId: string | null;
  setSelectedContourId: (id: string | null) => void;
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  commitPartChange: (contours: PathContour[]) => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
}

export function useRadicalNodeContourOps({
  activePart,
  selectedContourId,
  setSelectedContourId,
  selectedNodeId,
  setSelectedNodeId,
  commitPartChange,
  notify,
  activeBrushPathRef,
}: UseRadicalNodeContourOpsProps) {
  const getSelectedNodeType = (): 'smooth' | 'corner' | null => {
    if (!activePart || !selectedContourId || !selectedNodeId) return null;
    const c = activePart.contours.find((item) => item.id === selectedContourId);
    const n = c?.nodes.find((item) => item.id === selectedNodeId);
    return n ? (n.type === 'smooth' || n.type === 'symmetric' ? 'smooth' : 'corner') : 'corner';
  };

  const getContourNodeCount = (): number => {
    if (!activePart || !selectedContourId) return 0;
    const c = activePart.contours.find((item) => item.id === selectedContourId);
    return c?.nodes.length || 0;
  };

  const handleDeleteSelectedNode = () => {
    if (!activePart || !selectedNodeId || !selectedContourId) return;
    const updatedContours: PathContour[] = [];
    for (const contour of activePart.contours) {
      if (contour.id !== selectedContourId) {
        updatedContours.push(contour);
        continue;
      }
      const remainingNodes = contour.nodes.filter((n) => n.id !== selectedNodeId);
      const minNodes = contour.closed ? 3 : 2;
      if (remainingNodes.length >= minNodes) {
        updatedContours.push({
          ...contour,
          nodes: remainingNodes,
          spiroMeta: undefined,
        });
      }
    }
    commitPartChange(updatedContours);
    setSelectedNodeId(null);
    notify('ノードを削除しました', 'info');
  };

  const handleToggleSelectedNodeType = () => {
    if (!activePart || !selectedNodeId || !selectedContourId) return;
    const updatedContours = activePart.contours.map((contour) => {
      if (contour.id !== selectedContourId) return contour;
      return {
        ...contour,
        spiroMeta: undefined,
        nodes: contour.nodes.map((node, idx, arr) => {
          if (node.id !== selectedNodeId) return node;
          if (node.type === 'smooth' || node.type === 'symmetric') {
            return {
              ...node,
              type: 'corner' as const,
              handleIn: null,
              handleOut: null,
            };
          } else {
            const handleLength = 40;
            const prevNode = idx > 0 ? arr[idx - 1] : contour.closed ? arr[arr.length - 1] : null;
            const nextNode = idx < arr.length - 1 ? arr[idx + 1] : contour.closed ? arr[0] : null;
            let dx = 1;
            let dy = 0;
            if (prevNode && nextNode && prevNode.id !== node.id && nextNode.id !== node.id) {
              dx = nextNode.x - prevNode.x;
              dy = nextNode.y - prevNode.y;
            } else if (nextNode && nextNode.id !== node.id) {
              dx = nextNode.x - node.x;
              dy = nextNode.y - node.y;
            } else if (prevNode && prevNode.id !== node.id) {
              dx = node.x - prevNode.x;
              dy = node.y - prevNode.y;
            }
            const len = Math.hypot(dx, dy);
            const ux = len > 0.001 ? dx / len : 1;
            const uy = len > 0.001 ? dy / len : 0;
            return {
              ...node,
              type: 'smooth' as const,
              handleIn: {
                x: Math.round((node.x - ux * handleLength) * 100) / 100,
                y: Math.round((node.y - uy * handleLength) * 100) / 100,
              },
              handleOut: {
                x: Math.round((node.x + ux * handleLength) * 100) / 100,
                y: Math.round((node.y + uy * handleLength) * 100) / 100,
              },
            };
          }
        }),
      };
    });
    commitPartChange(updatedContours);
    notify('ノードの種類を切り替えました', 'info');
  };

  const handleDeleteSelectedContour = () => {
    if (!activePart || !selectedContourId) return;
    const updated = activePart.contours.filter((c) => c.id !== selectedContourId);
    if (updated.length === 0 && activeBrushPathRef.current) {
      activeBrushPathRef.current.setAttribute('d', '');
    }
    commitPartChange(updated);
    setSelectedContourId(null);
    setSelectedNodeId(null);
    notify('輪郭パスを削除しました', 'info');
  };

  const handleDuplicateSelectedContour = () => {
    if (!activePart || !selectedContourId) return;
    const target = activePart.contours.find((c) => c.id === selectedContourId);
    if (!target) return;
    const offset = 24;
    const newId = generateId();
    const cloned: PathContour = {
      id: newId,
      closed: target.closed,
      nodes: target.nodes.map((n) => ({
        id: generateId(),
        x: n.x + offset,
        y: n.y + offset,
        type: n.type,
        handleIn: n.handleIn ? { x: n.handleIn.x + offset, y: n.handleIn.y + offset } : null,
        handleOut: n.handleOut ? { x: n.handleOut.x + offset, y: n.handleOut.y + offset } : null,
      })),
    };
    commitPartChange([...activePart.contours, cloned]);
    setSelectedContourId(newId);
    setSelectedNodeId(null);
    notify('輪郭パスを複製しました', 'success');
  };

  const handleFlipSelectedContour = (dir: 'h' | 'v') => {
    if (!activePart || !selectedContourId) return;
    const target = activePart.contours.find((c) => c.id === selectedContourId);
    if (!target) return;
    const flipped = dir === 'h' ? flipMultipleContoursH([target]) : flipMultipleContoursV([target]);
    const updated = activePart.contours.map((c) => (c.id === selectedContourId ? { ...flipped[0], id: c.id } : c));
    commitPartChange(updated);
    notify(`輪郭パスを${dir === 'h' ? '左右' : '上下'}反転しました`, 'info');
  };

  const handleSmoothSelectedContour = () => {
    if (!activePart || !selectedContourId) return;
    const target = activePart.contours.find((c) => c.id === selectedContourId);
    if (!target) return;
    const smoothedResult = smoothStrokeContour(target, { level: 'standard', preserveCorners: true });
    const updated = activePart.contours.map((c) => (c.id === selectedContourId ? smoothedResult.contour : c));
    commitPartChange(updated);
    notify('パスを平滑化（滑らか化）しました', 'success');
  };

  return {
    getSelectedNodeType,
    getContourNodeCount,
    handleDeleteSelectedNode,
    handleToggleSelectedNodeType,
    handleDeleteSelectedContour,
    handleDuplicateSelectedContour,
    handleFlipSelectedContour,
    handleSmoothSelectedContour,
  };
}
