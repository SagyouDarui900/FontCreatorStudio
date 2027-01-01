import React, { useCallback } from 'react';
import { PathContour } from '../../../types';
import {
  slantSingleContour,
  rotateSingleContour,
  rotateMultipleContours,
  scaleSingleContour,
  scaleMultipleContours,
  flipSingleContourH,
  flipMultipleContoursH,
  flipSingleContourV,
  flipMultipleContoursV,
  duplicateContour,
  duplicateMultipleContours,
} from '../../../utils/path';
import { useContourBooleanOps } from './useContourBooleanOps';
import { useContourOptimizeOps } from './useContourOptimizeOps';

export type BezierHandleType = 'node' | 'handleIn' | 'handleOut';

export interface UseContourTransformsOptions {
  contours: PathContour[];
  contoursRef?: React.MutableRefObject<PathContour[]>;
  selectedContourIds: string[];
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<BezierHandleType | null>>;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  showCanvasToast: (title: string, desc?: string) => void;
  smoothStrength: 'light' | 'standard' | 'strong' | 'mild';
  smoothPreserveCorners: boolean;
  penStrokeWidth: number;
  penCapStyle: 'round' | 'butt' | 'square';
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  activeBrushSvgDRef: React.MutableRefObject<string>;
  activeEraserPathRef: React.RefObject<SVGPathElement | null>;
  activeEraserSvgDRef: React.MutableRefObject<string>;
  brushStrokePointsRef: React.MutableRefObject<any[]>;
  isGlyphLocked?: boolean;
}

export function useContourTransforms({
  contours,
  contoursRef,
  selectedContourIds,
  setSelectedContourIds,
  setSelectedContourId: _setSelectedContourId,
  setSelectedNodeId,
  setSelectedHandleType,
  onChangeContours,
  onCommitHistory,
  showCanvasToast,
  smoothStrength,
  smoothPreserveCorners,
  penStrokeWidth,
  penCapStyle,
  activeBrushPathRef,
  activeBrushSvgDRef,
  activeEraserPathRef,
  activeEraserSvgDRef,
  brushStrokePointsRef,
  isGlyphLocked = false,
}: UseContourTransformsOptions) {
  const blockIfLocked = useCallback(() => {
    if (!isGlyphLocked) return false;
    showCanvasToast('この文字は編集ロックされています', '解除してから編集してください');
    return true;
  }, [isGlyphLocked, showCanvasToast]);

  const commitContours = useCallback(
    (nextContours: PathContour[]) => {
      onCommitHistory?.();
      if (contoursRef) {
        contoursRef.current = nextContours;
      }
      onChangeContours(nextContours, onCommitHistory ? { skipHistory: true } : undefined);
    },
    [contoursRef, onChangeContours, onCommitHistory]
  );

  // Transform operations for active selection (single or batch)
  const handleSlantSelected = useCallback(
    (angleDeg: number) => {
      if (blockIfLocked()) return;
      if (selectedContourIds.length === 0) return;
      const liveContours = contoursRef?.current || contours;
      const updated = liveContours.map((c) =>
        selectedContourIds.includes(c.id) ? slantSingleContour(c, angleDeg) : c
      );
      commitContours(updated);
    },
    [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours]
  );

  const handleRotateSelected = useCallback(
    (angleDeg: number) => {
      if (blockIfLocked()) return;
      if (selectedContourIds.length === 0) return;
      const liveContours = contoursRef?.current || contours;
      if (selectedContourIds.length === 1) {
        const updated = liveContours.map((c) =>
          selectedContourIds.includes(c.id) ? rotateSingleContour(c, angleDeg) : c
        );
        commitContours(updated);
      } else {
        const selected = liveContours.filter((c) => selectedContourIds.includes(c.id));
        const rotated = rotateMultipleContours(selected, angleDeg);
        const rotatedMap = new Map(rotated.map((c) => [c.id, c]));
        commitContours(liveContours.map((c) => rotatedMap.get(c.id) || c));
      }
    },
    [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours]
  );

  const handleScaleSelected = useCallback(
    (factor: number) => {
      if (blockIfLocked()) return;
      if (selectedContourIds.length === 0) return;
      const liveContours = contoursRef?.current || contours;
      if (selectedContourIds.length === 1) {
        const updated = liveContours.map((c) =>
          selectedContourIds.includes(c.id) ? scaleSingleContour(c, factor, factor) : c
        );
        commitContours(updated);
      } else {
        const selected = liveContours.filter((c) => selectedContourIds.includes(c.id));
        const scaled = scaleMultipleContours(selected, factor, factor);
        const scaledMap = new Map(scaled.map((c) => [c.id, c]));
        commitContours(liveContours.map((c) => scaledMap.get(c.id) || c));
      }
    },
    [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours]
  );

  const handleFlipHSelected = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length === 0) return;
    const liveContours = contoursRef?.current || contours;
    if (selectedContourIds.length === 1) {
      const updated = liveContours.map((c) =>
        selectedContourIds.includes(c.id) ? flipSingleContourH(c) : c
      );
      commitContours(updated);
    } else {
      const selected = liveContours.filter((c) => selectedContourIds.includes(c.id));
      const flipped = flipMultipleContoursH(selected);
      const flippedMap = new Map(flipped.map((c) => [c.id, c]));
      commitContours(liveContours.map((c) => flippedMap.get(c.id) || c));
    }
  }, [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours]);

  const handleFlipVSelected = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length === 0) return;
    const liveContours = contoursRef?.current || contours;
    if (selectedContourIds.length === 1) {
      const updated = liveContours.map((c) =>
        selectedContourIds.includes(c.id) ? flipSingleContourV(c) : c
      );
      commitContours(updated);
    } else {
      const selected = liveContours.filter((c) => selectedContourIds.includes(c.id));
      const flipped = flipMultipleContoursV(selected);
      const flippedMap = new Map(flipped.map((c) => [c.id, c]));
      commitContours(liveContours.map((c) => flippedMap.get(c.id) || c));
    }
  }, [blockIfLocked, contours, contoursRef, selectedContourIds, commitContours]);

  const handleDuplicateSelected = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length === 0) return;
    const liveContours = contoursRef?.current || contours;
    if (selectedContourIds.length === 1) {
      const target = liveContours.find((c) => c.id === selectedContourIds[0]);
      if (!target) return;
      const dup = duplicateContour(target, 40, 40);
      commitContours([...liveContours, dup]);
      setSelectedContourIds([dup.id]);
      setSelectedNodeId(null);
      setSelectedHandleType(null);
    } else {
      const selected = liveContours.filter((c) => selectedContourIds.includes(c.id));
      const dups = duplicateMultipleContours(selected, 40, 40);
      commitContours([...liveContours, ...dups]);
      setSelectedContourIds(dups.map((d) => d.id));
      setSelectedNodeId(null);
      setSelectedHandleType(null);
    }
  }, [
    blockIfLocked,
    contours,
    contoursRef,
    selectedContourIds,
    commitContours,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
  ]);

  const handleDeleteSelected = useCallback(() => {
    if (blockIfLocked()) return;
    if (selectedContourIds.length === 0) return;
    const liveContours = contoursRef?.current || contours;
    const remaining = liveContours.filter((c) => !selectedContourIds.includes(c.id));
    if (remaining.length === 0) {
      if (activeBrushPathRef.current) {
        activeBrushPathRef.current.setAttribute('d', '');
      }
      activeBrushSvgDRef.current = '';
      if (activeEraserPathRef.current) {
        activeEraserPathRef.current.setAttribute('d', '');
      }
      activeEraserSvgDRef.current = '';
      brushStrokePointsRef.current = [];
    }
    commitContours(remaining);
    setSelectedContourIds([]);
    setSelectedNodeId(null);
    setSelectedHandleType(null);
  }, [
    blockIfLocked,
    contours,
    contoursRef,
    selectedContourIds,
    commitContours,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    activeBrushPathRef,
    activeBrushSvgDRef,
    activeEraserPathRef,
    activeEraserSvgDRef,
    brushStrokePointsRef,
  ]);

  const booleanOps = useContourBooleanOps({
    contours,
    contoursRef,
    selectedContourIds,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    blockIfLocked,
    commitContours,
    showCanvasToast,
  });

  const optimizeOps = useContourOptimizeOps({
    contours,
    contoursRef,
    selectedContourIds,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    blockIfLocked,
    commitContours,
    showCanvasToast,
    smoothStrength,
    smoothPreserveCorners,
    penStrokeWidth,
    penCapStyle,
  });

  return {
    handleSlantSelected,
    handleRotateSelected,
    handleScaleSelected,
    handleFlipHSelected,
    handleFlipVSelected,
    handleDuplicateSelected,
    handleDeleteSelected,
    ...booleanOps,
    ...optimizeOps,
  };
}
