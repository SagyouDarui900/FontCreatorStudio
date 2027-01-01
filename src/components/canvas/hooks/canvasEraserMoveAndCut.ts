import React from 'react';
import { PathContour, Point } from '../../../types';
import { snapToStraightAngle, subtractEraserStrokeFromContours } from '../../../utils/path';

export interface FilterSurvivingEraserSelectionParams {
  survivingContours: PathContour[];
  selectedContourIdsRef: React.MutableRefObject<string[] | undefined>;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedNodeIds?: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
}

export function filterSurvivingEraserSelection({
  survivingContours,
  selectedContourIdsRef,
  setSelectedContourIds,
  setSelectedContourId,
  setSelectedNodeIds,
  setSelectedNodeId,
}: FilterSurvivingEraserSelectionParams): void {
  const validContourIds = new Set(survivingContours.map((c) => c.id));
  setSelectedContourIds((prev) => {
    const next = prev.filter((id) => validContourIds.has(id));
    return next.length === prev.length ? prev : next;
  });
  const currentSelectedIds = selectedContourIdsRef.current;
  const survivingIds = currentSelectedIds
    ? currentSelectedIds.filter((id) => validContourIds.has(id))
    : null;
  if (survivingIds === null || survivingIds.length <= 1) {
    const fallbackId = survivingIds?.[0] ?? null;
    setSelectedContourId((prev) => (prev && validContourIds.has(prev) ? prev : fallbackId));
  }
  if (setSelectedNodeIds) {
    const validNodeIds = new Set<string>();
    for (const c of survivingContours) {
      for (const n of c.nodes) {
        validNodeIds.add(n.id);
      }
    }
    setSelectedNodeIds((prev) => {
      const next = prev.filter((id) => validNodeIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  } else {
    setSelectedNodeId((prev) => {
      if (!prev) return null;
      return survivingContours.some((c) => c.nodes.some((n) => n.id === prev)) ? prev : null;
    });
  }
}

export interface UpdateCutMoveStrokeParams {
  pos: Point;
  prevPos: Point;
  shiftHeld: boolean;
  eraserStraightMode: boolean;
  eraserStraightSessionRef: React.MutableRefObject<boolean>;
  setIsEraserStraightDrag: (value: boolean) => void;
  lastRawCutPosRef: React.MutableRefObject<Point | null>;
  lastErasePosRef: React.MutableRefObject<Point | null>;
  eraserStartPosRef: React.MutableRefObject<Point | null>;
  eraserStrokePointsRef: React.MutableRefObject<Point[]>;
  activeEraserFreehandDRef: React.MutableRefObject<string>;
  activeEraserGuideNeedsClearRef: React.MutableRefObject<boolean>;
  activeEraserSvgDRef: React.MutableRefObject<string>;
  scheduleCutPreviewDom: (d: string, guideD: string | null) => void;
}

export function updateCutMoveStroke({
  pos,
  prevPos,
  shiftHeld,
  eraserStraightMode,
  eraserStraightSessionRef,
  setIsEraserStraightDrag,
  lastRawCutPosRef,
  lastErasePosRef,
  eraserStartPosRef,
  eraserStrokePointsRef,
  activeEraserFreehandDRef,
  activeEraserGuideNeedsClearRef,
  activeEraserSvgDRef,
  scheduleCutPreviewDom,
}: UpdateCutMoveStrokeParams): void {
  lastRawCutPosRef.current = pos;
  const isStraight = eraserStraightMode || shiftHeld;
  // Keep the preview state in step with the session ref, but only
  // re-render when the drag actually switches straight/freehand.
  if (eraserStraightSessionRef.current !== isStraight) {
    setIsEraserStraightDrag(isStraight);
  }
  eraserStraightSessionRef.current = isStraight;

  if (isStraight) {
    const startPos =
      eraserStartPosRef.current || eraserStrokePointsRef.current[0] || prevPos;
    const endPos = shiftHeld
      ? (() => {
          const snapped = snapToStraightAngle(startPos.x, startPos.y, pos.x, pos.y);
          return { x: snapped.x, y: snapped.y };
        })()
      : pos;

    lastErasePosRef.current = endPos;
    eraserStrokePointsRef.current = [startPos, endPos];
    activeEraserFreehandDRef.current = '';
    activeEraserGuideNeedsClearRef.current = true;
    const d = `M ${startPos.x} ${startPos.y} L ${endPos.x} ${endPos.y}`;
    activeEraserSvgDRef.current = d;
    scheduleCutPreviewDom(d, d);
  } else {
    const pts = eraserStrokePointsRef.current;
    const prevAdded = pts[pts.length - 1];
    if (prevAdded && Math.hypot(pos.x - prevAdded.x, pos.y - prevAdded.y) < 0.5) {
      return;
    }
    lastErasePosRef.current = pos;
    pts.push(pos);
    if (!activeEraserFreehandDRef.current) {
      let rebuilt = `M ${pts[0].x} ${pts[0].y}`;
      for (let i = 1; i < pts.length; i++) {
        rebuilt += ` L ${pts[i].x} ${pts[i].y}`;
      }
      activeEraserFreehandDRef.current = rebuilt;
    } else {
      activeEraserFreehandDRef.current += ` L ${pos.x} ${pos.y}`;
    }
    const d = activeEraserFreehandDRef.current;
    activeEraserSvgDRef.current = d;
    let guideD: string | null = null;
    if (activeEraserGuideNeedsClearRef.current) {
      activeEraserGuideNeedsClearRef.current = false;
      guideD = '';
    }
    scheduleCutPreviewDom(d, guideD);
  }
}

export interface CommitCutStrokeOnUpParams {
  rawPts: Point[];
  eraserSize: number;
  usedStraight: boolean;
  contoursRef: React.MutableRefObject<PathContour[]>;
  onCommitHistory?: () => void;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  filterSurvivingSelection: (survivingContours: PathContour[]) => void;
  showCanvasToast: (message: string, subText?: string) => void;
}

export function commitCutStrokeOnUp({
  rawPts,
  eraserSize,
  usedStraight,
  contoursRef,
  onCommitHistory,
  onChangeContours,
  filterSurvivingSelection,
  showCanvasToast,
}: CommitCutStrokeOnUpParams): void {
  const eraseRadius = Math.max(2, eraserSize / 2);
  const hasDragSegment =
    rawPts.length >= 2 &&
    Math.hypot(
      rawPts[rawPts.length - 1].x - rawPts[0].x,
      rawPts[rawPts.length - 1].y - rawPts[0].y
    ) >= 1;
  // M3: a 'butt' cap only applies to a 2-point stroke (see
  // vectorBoolean.ts: a flat cut rect is built only for exactly 2
  // points; 3+ points fall back to round capsules). A straight cut can
  // still hold 3+ points when the toggle was switched on mid-drag, so
  // collapse such a stroke to [start, end] before cutting.
  const pts =
    rawPts.length === 1
      ? [rawPts[0], { x: rawPts[0].x + 0.1, y: rawPts[0].y + 0.1 }]
      : usedStraight && hasDragSegment && rawPts.length > 2
        ? [rawPts[0], rawPts[rawPts.length - 1]]
        : rawPts;
  const capStyle = usedStraight && hasDragSegment ? 'butt' : 'round';
  const currentContours = contoursRef.current || [];
  const updated = subtractEraserStrokeFromContours(currentContours, pts, eraseRadius, capStyle);
  if (updated !== currentContours) {
    onCommitHistory?.();
    contoursRef.current = updated;
    onChangeContours(updated, { skipHistory: true });
    // M12: a cut re-ids split contours, so filter the selection
    // against the surviving ids like the stroke/node modes do.
    // Otherwise the selection keeps pointing at ids that no longer
    // exist and transform handles / Delete stop working.
    filterSurvivingSelection(updated);
    showCanvasToast(usedStraight && hasDragSegment ? '直線でパスを切断・削り取りました' : 'パスを削り・分割しました');
  }
}
