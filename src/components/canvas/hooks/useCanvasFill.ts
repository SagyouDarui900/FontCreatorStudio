import React, { useState, useCallback } from 'react';
import { PathContour, Point } from '../../../types';
import {
  fillEnclosedRegionAtPoint,
  FillRegionMode,
} from '../../../utils/path';

export interface UseCanvasFillOptions {
  contours: PathContour[];
  contoursRef?: React.MutableRefObject<PathContour[]>;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  showCanvasToast: (message: string, subText?: string) => void;
}

export function useCanvasFill({
  contours,
  contoursRef,
  onChangeContours,
  onCommitHistory,
  showCanvasToast,
}: UseCanvasFillOptions) {
  const [fillMode, setFillMode] = useState<FillRegionMode>('merge');

  const handleFillPointerDown = useCallback(
    (pos: Point, e?: React.PointerEvent<SVGSVGElement>): boolean => {
      if (e && e.pointerType === 'mouse' && e.button !== 0) {
        return false;
      }

      const currentContours = contoursRef?.current || contours;
      const result = fillEnclosedRegionAtPoint(currentContours, pos, { mode: fillMode });

      if (!result.ok) {
        if (result.reason === 'already_filled') {
          showCanvasToast('すでに塗りつぶされている領域です');
        } else if (result.reason === 'degenerate') {
          showCanvasToast('領域を輪郭化できませんでした', '別の位置をクリックしてください');
        } else {
          showCanvasToast(
            '閉じた領域が見つかりません',
            '線や輪郭で厳密に囲まれた白い領域をクリックしてください'
          );
        }
        return true;
      }

      onCommitHistory?.();
      if (contoursRef) {
        contoursRef.current = result.contours;
      }
      onChangeContours(result.contours, { skipHistory: true });

      if (result.method === 'existing_hole') {
        showCanvasToast(
          fillMode === 'merge'
            ? '穴（中抜き）を塗りつぶして結合しました'
            : '穴（中抜き）に新しい塗り輪郭を追加しました'
        );
      } else {
        showCanvasToast(
          fillMode === 'merge'
            ? '閉鎖領域を塗りつぶして結合しました'
            : '閉鎖領域から新しい輪郭を作成しました'
        );
      }

      return true;
    },
    [contours, contoursRef, fillMode, onChangeContours, onCommitHistory, showCanvasToast]
  );

  return {
    fillMode,
    setFillMode,
    handleFillPointerDown,
  };
}
