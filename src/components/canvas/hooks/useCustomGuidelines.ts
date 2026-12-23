import React, { useState, useCallback, useRef } from 'react';
import { CustomGuideline, GridSettings, Point, SnapMetrics, ToolMode } from '../../../types';
import { MAX_CUSTOM_GUIDELINES } from '../../../utils/customGuidelinesStore';
import { getSnapThreshold } from '../../../utils/snap';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
import { requestConfirm } from '../../modals/ConfirmDialog';

interface UseCustomGuidelinesOptions {
  upm: number;
  toolMode: ToolMode;
  isShapeTool: boolean;
  showCanvasToast: (message: string, subText?: string) => void;
  /**
   * Controlled mode (H1): when the caller owns the guideline list
   * (App holds it per project and persists it), pass the list and its
   * setter. When omitted, the hook keeps the list in local state.
   */
  customGuidelines?: CustomGuideline[];
  onCustomGuidelinesChange?: React.Dispatch<React.SetStateAction<CustomGuideline[]>>;
  /** Grid settings and snap metrics for the drag-end snap (M6/L17). */
  gridSettings?: GridSettings;
  snapMetrics?: SnapMetrics;
  /** Zoom for the snap threshold (delegates to shared getSnapThreshold). */
  zoom?: number;
}

const GUIDE_MIN = -300;

function clampGuideValue(value: number, upm: number): number {
  return Math.max(GUIDE_MIN, Math.min(upm + 300, value));
}

export function useCustomGuidelines({
  upm,
  toolMode,
  isShapeTool,
  showCanvasToast,
  customGuidelines: controlledGuidelines,
  onCustomGuidelinesChange,
  gridSettings,
  snapMetrics,
  zoom = 1,
}: UseCustomGuidelinesOptions) {
  const [internalGuidelines, setInternalGuidelines] = useState<CustomGuideline[]>([]);
  const isControlled =
    controlledGuidelines !== undefined && onCustomGuidelinesChange !== undefined;
  const customGuidelines = isControlled ? controlledGuidelines! : internalGuidelines;
  const baseSetCustomGuidelines = isControlled
    ? onCustomGuidelinesChange!
    : setInternalGuidelines;

  const guidelinesRef = useRef(customGuidelines);
  guidelinesRef.current = customGuidelines;
  const gridSettingsRef = useRef(gridSettings);
  gridSettingsRef.current = gridSettings;
  const snapMetricsRef = useRef(snapMetrics);
  snapMetricsRef.current = snapMetrics;
  const { preferences } = useUserPreferences();
  const snapThresholdPxRef = useRef(preferences.snapThresholdPx);
  snapThresholdPxRef.current = preferences.snapThresholdPx;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const [lockGuidelines, setLockGuidelines] = useState<boolean>(true);
  const [draggingGuidelineId, setDraggingGuidelineId] = useState<string | null>(null);
  const [isGuideEraserActive, setIsGuideEraserActive] = useState<boolean>(false);

  // L1: the list is capped at MAX_CUSTOM_GUIDELINES. Additions past the
  // cap are rejected with a toast instead of silently growing the list.
  // Shortening updates (delete / clear / drag) always pass through.
  const setCustomGuidelines = useCallback(
    (action: React.SetStateAction<CustomGuideline[]>) => {
      const prev = guidelinesRef.current;
      const next =
        typeof action === 'function'
          ? (action as (prev: CustomGuideline[]) => CustomGuideline[])(prev)
          : action;
      if (next.length > MAX_CUSTOM_GUIDELINES) {
        showCanvasToast(
          `ガイド線は最大${MAX_CUSTOM_GUIDELINES}本までです`,
          'これ以上追加できません'
        );
        return;
      }
      baseSetCustomGuidelines(next);
    },
    [baseSetCustomGuidelines, showCanvasToast]
  );

  // H9: deleting a guideline cannot be undone (guidelines are outside
  // glyph history), so confirm first.
  const handleDeleteGuideline = useCallback(
    async (guideId: string) => {
      if (!(await requestConfirm('ガイド線を削除しますか？この操作は取り消せません。'))) {
        return;
      }
      setCustomGuidelines((prev) => prev.filter((g) => g.id !== guideId));
      showCanvasToast('ガイド線を削除しました');
    },
    [setCustomGuidelines, showCanvasToast]
  );

  // M14: clearing all guidelines cannot be undone either. Returns true
  // when the guidelines were actually cleared, so callers that also close
  // a modal (GuidesAndGridModal) can skip closing on cancel.
  const handleClearAllGuidelines = useCallback(async () => {
    if (customGuidelines.length === 0) return false;
    if (
      !(await requestConfirm(
        `カスタムガイド線を ${customGuidelines.length} 本すべて消去しますか？この操作は取り消せません。`
      ))
    ) {
      return false;
    }
    setCustomGuidelines([]);
    showCanvasToast('すべてのカスタムガイド線を消去しました');
    return true;
  }, [customGuidelines.length, setCustomGuidelines, showCanvasToast]);

  const handlePointerDownGuide = useCallback(
    (e: React.PointerEvent, guideId: string) => {
      if (
        lockGuidelines ||
        toolMode === 'brush' ||
        toolMode === 'pen' ||
        toolMode === 'eraser' ||
        toolMode === 'fill' ||
        isShapeTool
      ) {
        return;
      }
      e.stopPropagation();
      try {
        const target = e.currentTarget as Element | null;
        const captureTarget = target?.closest?.('svg') || target;
        captureTarget?.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable (e.g. synthetic events/tests)
      }
      // M5/M7: anchor the drag delta here so the first move after grab
      // does not jump by a stale delta.
      lastGuidelineDragIdRef.current = guideId;
      lastGuidelineDragPosRef.current = null;
      setDraggingGuidelineId(guideId);
    },
    [lockGuidelines, toolMode, isShapeTool]
  );

  const handleDoubleClickGuide = useCallback(
    (e: React.MouseEvent, guideId: string) => {
      if (
        lockGuidelines ||
        toolMode === 'brush' ||
        toolMode === 'pen' ||
        toolMode === 'eraser' ||
        toolMode === 'fill' ||
        isShapeTool
      ) {
        return;
      }
      e.stopPropagation();
      handleDeleteGuideline(guideId);
    },
    [lockGuidelines, toolMode, isShapeTool, handleDeleteGuideline]
  );

  // Last pointer position of the active guideline drag, for the delta
  // movement (M5 for diagonal, M7 for horizontal/vertical).
  const lastGuidelineDragPosRef = useRef<Point | null>(null);
  const lastGuidelineDragIdRef = useRef<string | null>(null);

  const updateDraggingGuideline = useCallback(
    (pos: Point): boolean => {
      if (!draggingGuidelineId) return false;
      // First move of a drag only anchors the delta; moving here would
      // snap the guide to the pointer.
      if (lastGuidelineDragIdRef.current !== draggingGuidelineId) {
        lastGuidelineDragIdRef.current = draggingGuidelineId;
        lastGuidelineDragPosRef.current = pos;
        return true;
      }
      const prevPos = lastGuidelineDragPosRef.current ?? pos;
      const dx = pos.x - prevPos.x;
      const dy = pos.y - prevPos.y;
      lastGuidelineDragPosRef.current = pos;
      // No movement (e.g. the anchoring first move): skip the state
      // update so controlled callers do not get a no-op change.
      if (dx === 0 && dy === 0) return true;
      const max = upm + 300;
      setCustomGuidelines((prev) =>
        prev.map((g) => {
          if (g.id !== draggingGuidelineId) return g;
          if (g.type === 'diagonal') {
            // M5: diagonal guides are drawn from p1/p2/angle, not from
            // position, so updating position alone never moved them.
            // Translate p1/p2 by the pointer delta instead, keeping the
            // angle. L4: the delta is clamped so BOTH p1 and p2 stay in
            // the drawable span (clamping p1 alone let p2 leave it).
            const p1 = g.p1 ?? { x: upm / 2, y: upm / 2 };
            const p2 = g.p2 ?? { x: p1.x + 1, y: p1.y };
            const cdx = Math.max(
              GUIDE_MIN - Math.min(p1.x, p2.x),
              Math.min(max - Math.max(p1.x, p2.x), dx)
            );
            const cdy = Math.max(
              GUIDE_MIN - Math.min(p1.y, p2.y),
              Math.min(max - Math.max(p1.y, p2.y), dy)
            );
            return {
              ...g,
              p1: { x: p1.x + cdx, y: p1.y + cdy },
              p2: { x: p2.x + cdx, y: p2.y + cdy },
            };
          }
          // M7: horizontal/vertical guides move by the pointer delta,
          // like diagonal guides, instead of jumping to the absolute
          // pointer position. No snapping or rounding during the drag
          // (M6/L17): that happens once, in finishDraggingGuideline.
          return {
            ...g,
            position:
              g.type === 'v'
                ? clampGuideValue(g.position + dx, upm)
                : clampGuideValue(g.position + dy, upm),
          };
        })
      );
      return true;
    },
    [draggingGuidelineId, upm, setCustomGuidelines]
  );

  // M6/L17: snap + round a dragged guide once, at drag end. During the
  // drag the guide follows the pointer delta exactly, so this is the only
  // place the position is quantized. Grid lines need snapToGrid, metric
  // lines and other guides need snapToGuides; with both off the position
  // is only rounded and clamped.
  const finishDraggingGuideline = useCallback((): boolean => {
    const id = draggingGuidelineId;
    if (!id) return false;
    const guides = guidelinesRef.current;
    const target = guides.find((g) => g.id === id);
    lastGuidelineDragIdRef.current = null;
    lastGuidelineDragPosRef.current = null;
    setDraggingGuidelineId(null);
    if (!target) return false;
    const settings = gridSettingsRef.current;
    const metrics = snapMetricsRef.current;
    const threshold = getSnapThreshold(zoomRef.current, snapThresholdPxRef.current);
    const snapToGrid = settings?.snapToGrid === true && settings?.showGrid === true;
    const snapToGuides = settings?.snapToGuides === true;
    const showMetrics = settings?.showMetrics !== false;
    const gridSize =
      settings?.gridSize && settings.gridSize > 1 ? settings.gridSize : 0;

    const nearestIn = (value: number, candidates: number[]): number | null => {
      let best: number | null = null;
      let bestDiff = threshold;
      for (const c of candidates) {
        if (!Number.isFinite(c)) continue;
        const diff = Math.abs(value - c);
        if (diff <= bestDiff) {
          bestDiff = diff;
          best = c;
        }
      }
      return best;
    };
    const gridCandidates = (): number[] => {
      if (!snapToGrid || gridSize <= 0) return [];
      const center = upm / 2;
      const out: number[] = [];
      const kMin = Math.ceil((GUIDE_MIN - center) / gridSize);
      const kMax = Math.floor((upm + 300 - center) / gridSize);
      for (let k = kMin; k <= kMax; k++) out.push(center + k * gridSize);
      return out;
    };
    const metricCandidatesY = (): number[] => {
      if (!snapToGuides || !showMetrics || !metrics) return [];
      return [
        metrics.baseline,
        metrics.ascender,
        metrics.capHeight,
        metrics.xHeight,
        metrics.descender,
        0,
        upm,
        upm / 2,
      ];
    };
    const metricCandidatesX = (): number[] => {
      if (!snapToGuides || !showMetrics || !metrics) return [];
      return [metrics.lsb, metrics.advanceWidth, 0, upm, upm / 2];
    };

    if (target.type === 'diagonal') {
      const p1 = target.p1 ?? { x: upm / 2, y: upm / 2 };
      const p2 = target.p2 ?? { x: p1.x + 1, y: p1.y };
      const snappedX =
        nearestIn(p1.x, [
          ...gridCandidates(),
          ...metricCandidatesX(),
          ...guides
            .filter((g) => g.id !== id && g.type === 'v')
            .map((g) => g.position),
        ]) ?? p1.x;
      const snappedY =
        nearestIn(p1.y, [
          ...gridCandidates(),
          ...metricCandidatesY(),
          ...guides
            .filter((g) => g.id !== id && g.type === 'h')
            .map((g) => g.position),
        ]) ?? p1.y;
      const moveX = Math.round(snappedX) - p1.x;
      const moveY = Math.round(snappedY) - p1.y;
      // Clamp the translation so both endpoints stay in the span.
      const cdx = Math.max(
        GUIDE_MIN - Math.min(p1.x, p2.x),
        Math.min(upm + 300 - Math.max(p1.x, p2.x), moveX)
      );
      const cdy = Math.max(
        GUIDE_MIN - Math.min(p1.y, p2.y),
        Math.min(upm + 300 - Math.max(p1.y, p2.y), moveY)
      );
      const nextP1 = { x: Math.round(p1.x + cdx), y: Math.round(p1.y + cdy) };
      const nextP2 = { x: Math.round(p2.x + cdx), y: Math.round(p2.y + cdy) };
      const angle =
        Math.round(
          ((Math.atan2(nextP2.y - nextP1.y, nextP2.x - nextP1.x) * 180) / Math.PI) * 10
        ) / 10;
      setCustomGuidelines((prev) =>
        prev.map((g) =>
          g.id === id ? { ...g, p1: nextP1, p2: nextP2, angle } : g
        )
      );
      return true;
    }

    const isVertical = target.type === 'v';
    const value = target.position;
    const candidates = isVertical
      ? [
          ...gridCandidates(),
          ...metricCandidatesX(),
          ...guides
            .filter((g) => g.id !== id && g.type === 'v')
            .map((g) => g.position),
        ]
      : [
          ...gridCandidates(),
          ...metricCandidatesY(),
          ...guides
            .filter((g) => g.id !== id && g.type === 'h')
            .map((g) => g.position),
        ];
    const snapped = nearestIn(value, candidates);
    const nextPosition = clampGuideValue(
      snapped !== null ? Math.round(snapped) : Math.round(value),
      upm
    );
    setCustomGuidelines((prev) =>
      prev.map((g) => (g.id === id ? { ...g, position: nextPosition } : g))
    );
    return true;
  }, [draggingGuidelineId, upm, setCustomGuidelines]);

  const cancelDraggingGuideline = useCallback(() => {
    lastGuidelineDragIdRef.current = null;
    lastGuidelineDragPosRef.current = null;
    setDraggingGuidelineId(null);
  }, []);

  return {
    customGuidelines,
    setCustomGuidelines,
    lockGuidelines,
    setLockGuidelines,
    draggingGuidelineId,
    setDraggingGuidelineId,
    isGuideEraserActive,
    setIsGuideEraserActive,
    handleDeleteGuideline,
    handleClearAllGuidelines,
    handlePointerDownGuide,
    handleDoubleClickGuide,
    updateDraggingGuideline,
    finishDraggingGuideline,
    cancelDraggingGuideline,
  };
}
