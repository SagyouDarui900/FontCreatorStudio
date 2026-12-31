import React from 'react';
import { CustomPart, PathContour, RadicalPlacement } from '../../../../types';
import {
  flipMultipleContoursH,
  flipMultipleContoursV,
  flipSingleContourH,
  flipSingleContourV,
  getContoursBoundingBox,
  normalizeGlyphContoursWinding,
  rotateSingleContour,
  scaleContours,
  scaleSingleContour,
  simplifyGlyphContours,
  slantContours,
  slantSingleContour,
  transformContours,
  transformContoursForPlacement,
  unionContours,
} from '../../../../utils/path';

export interface UseRadicalTransformOpsProps {
  activePart: CustomPart | null;
  selectedContourId: string | null;
  setSelectedContourId: (id: string | null) => void;
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  commitPartChange: (contours: PathContour[]) => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  setActivePenContour: (contour: PathContour | null) => void;
  studioBaselineY: number;
}

export function useRadicalTransformOps({
  activePart,
  selectedContourId,
  setSelectedContourId,
  selectedNodeId,
  setSelectedNodeId,
  commitPartChange,
  notify,
  activeBrushPathRef,
  setActivePenContour,
  studioBaselineY,
}: UseRadicalTransformOpsProps) {
  const handleSlantPart = (angleDeg: number) => {
    if (!activePart) return;
    if (selectedContourId) {
      const updated = activePart.contours.map((c) =>
        c.id === selectedContourId ? slantSingleContour(c, angleDeg) : c
      );
      commitPartChange(updated);
    } else {
      const updated = slantContours(activePart.contours, angleDeg);
      commitPartChange(updated);
    }
  };

  const handleRotatePart = (angleDeg: number) => {
    if (!activePart || activePart.contours.length === 0) return;
    if (selectedContourId) {
      const updated = activePart.contours.map((c) =>
        c.id === selectedContourId ? rotateSingleContour(c, angleDeg) : c
      );
      commitPartChange(updated);
    } else {
      const bbox = getContoursBoundingBox(activePart.contours);
      const cx = bbox.width > 0 ? bbox.centerX : 500;
      const cy = bbox.height > 0 ? bbox.centerY : 500;
      const updated = activePart.contours.map((c) => rotateSingleContour(c, angleDeg, cx, cy));
      commitPartChange(updated);
    }
  };

  const handleFlipHPart = () => {
    if (!activePart) return;
    if (selectedContourId) {
      const updated = activePart.contours.map((c) =>
        c.id === selectedContourId ? flipSingleContourH(c) : c
      );
      commitPartChange(updated);
    } else {
      const updated = flipMultipleContoursH(activePart.contours);
      commitPartChange(updated);
    }
  };

  const handleFlipVPart = () => {
    if (!activePart) return;
    if (selectedContourId) {
      const updated = activePart.contours.map((c) =>
        c.id === selectedContourId ? flipSingleContourV(c) : c
      );
      commitPartChange(updated);
    } else {
      const updated = flipMultipleContoursV(activePart.contours);
      commitPartChange(updated);
    }
  };

  const handleScalePart = (factor: number) => {
    if (!activePart) return;
    if (selectedContourId) {
      const updated = activePart.contours.map((c) =>
        c.id === selectedContourId ? scaleSingleContour(c, factor, factor) : c
      );
      commitPartChange(updated);
    } else {
      const updated = scaleContours(activePart.contours, factor, factor);
      commitPartChange(updated);
    }
  };

  const handleFitToPlacement = (place: RadicalPlacement) => {
    if (!activePart) return;
    const positioned = transformContoursForPlacement(activePart.contours, place, activePart.category, { baselineY: studioBaselineY, unitsPerEm: 1000 });
    commitPartChange(positioned);
    notify(`配置を「${place}」基準に自動フィットしました`, 'info');
  };

  const handleUnionPart = () => {
    if (!activePart || !activePart.contours || activePart.contours.length <= 0) {
      notify('合体する輪郭がありません', 'warning');
      return;
    }
    try {
      const merged = unionContours(activePart.contours);
      commitPartChange(merged);
      notify('重なり合うストロークを合体し、交差の白抜けを防止しました', 'success');
    } catch {
      notify('合体処理に失敗しました', 'error');
    }
  };

  const handleNormalizeWinding = () => {
    if (!activePart || !activePart.contours || activePart.contours.length === 0) return;
    try {
      const normalized = normalizeGlyphContoursWinding(activePart.contours);
      commitPartChange(normalized);
      notify('輪郭の向き（Winding）をTrueType規格に統一しました', 'success');
    } catch {
      notify('輪郭処理に失敗しました', 'error');
    }
  };

  const handleSimplifyPart = () => {
    if (!activePart || !activePart.contours || activePart.contours.length === 0) return;
    try {
      const result = simplifyGlyphContours(activePart.contours, { tolerance: 2.0 });
      commitPartChange(result.contours);
      notify(`パスの単純化を実行しました（${result.reducedCount}頂点削減）`, 'success');
    } catch {
      notify('パスの単純化に失敗しました', 'error');
    }
  };

  const handleCenterPartInCanvas = () => {
    if (!activePart || !activePart.contours || activePart.contours.length === 0) return;
    const bbox = getContoursBoundingBox(activePart.contours);
    if (bbox.width <= 0 || bbox.height <= 0) return;
    const dx = 500 - bbox.centerX;
    const dy = 500 - bbox.centerY;
    const centered = transformContours(activePart.contours, (p) => ({
      x: p.x + dx,
      y: p.y + dy,
    }));
    commitPartChange(centered);
    notify('パーツをキャンバス中央に配置しました', 'info');
  };

  const handleClearCanvas = () => {
    if (!activePart) return;
    if (activeBrushPathRef.current) {
      activeBrushPathRef.current.setAttribute('d', '');
    }
    setActivePenContour(null);
    setSelectedContourId(null);
    setSelectedNodeId(null);
    commitPartChange([]);
    notify('輪郭を全消去しました', 'info');
  };

  const handleNudgePart = (dx: number, dy: number) => {
    if (!activePart || !activePart.contours || activePart.contours.length === 0) return;
    const roundTenth = (v: number) => Math.round(v * 10) / 10;
    const nudged =
      selectedContourId && selectedNodeId
        ? activePart.contours.map((c) => {
            if (c.id !== selectedContourId) return c;
            return {
              ...c,
              spiroMeta: undefined,
              nodes: c.nodes.map((n) => {
                if (n.id !== selectedNodeId) return n;
                return {
                  ...n,
                  x: roundTenth(n.x + dx),
                  y: roundTenth(n.y + dy),
                  handleIn: n.handleIn
                    ? { x: roundTenth(n.handleIn.x + dx), y: roundTenth(n.handleIn.y + dy) }
                    : null,
                  handleOut: n.handleOut
                    ? { x: roundTenth(n.handleOut.x + dx), y: roundTenth(n.handleOut.y + dy) }
                    : null,
                };
              }),
            };
          })
        : selectedContourId
        ? activePart.contours.map((c) =>
            c.id === selectedContourId
              ? transformContours([c], (p) => ({ x: p.x + dx, y: p.y + dy }))[0]
              : c
          )
        : transformContours(activePart.contours, (p) => ({
            x: p.x + dx,
            y: p.y + dy,
          }));
    commitPartChange(nudged);
  };

  return {
    handleSlantPart,
    handleRotatePart,
    handleFlipHPart,
    handleFlipVPart,
    handleScalePart,
    handleFitToPlacement,
    handleUnionPart,
    handleNormalizeWinding,
    handleSimplifyPart,
    handleCenterPartInCanvas,
    handleClearCanvas,
    handleNudgePart,
  };
}
