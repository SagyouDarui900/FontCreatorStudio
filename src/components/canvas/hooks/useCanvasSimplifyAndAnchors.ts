import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DraftLayer, GlyphAnchor, PathContour, SpiroPointType } from '../../../types';
import { previewSimplifyContours } from '../../../utils/path/stroke';
import { generateId, getContoursBoundingBox } from '../../../utils/path';

export interface UseCanvasSimplifyAndAnchorsOptions {
  selectedUnicode: number;
  activeIvsKey?: string | null;
  contours: PathContour[];
  selectedContourIds: string[];
  selectedNodeId: string | null;
  selectedNodeIds: string[];
  anchors?: GlyphAnchor[];
  upm: number;
  isGlyphLocked: boolean;
  onCommitHistory?: () => void;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onChangeDraftLayers?: (layers: DraftLayer[]) => void;
  onChangeAnchors?: (anchors: GlyphAnchor[]) => void;
  showCanvasToast: (message: string, subText?: string) => void;
}

/**
 * Manages the simplify preview workflow, draft layers drawer visibility,
 * anchor overlay visibility + quick-add, and active Spiro point type lookup.
 */
export function useCanvasSimplifyAndAnchors({
  selectedUnicode,
  activeIvsKey,
  contours,
  selectedContourIds,
  selectedNodeId,
  selectedNodeIds,
  anchors,
  upm,
  isGlyphLocked,
  onCommitHistory,
  onChangeContours,
  onChangeDraftLayers,
  onChangeAnchors,
  showCanvasToast,
}: UseCanvasSimplifyAndAnchorsOptions) {
  const [showDraftLayersDrawer, setShowDraftLayersDrawer] = useState(false);
  const [showAnchors, setShowAnchors] = useState<boolean>(() => Boolean(anchors && anchors.length > 0));
  const anchorsManualOverrideRef = useRef<boolean | null>(null);
  const [simplifyPreviewState, setSimplifyPreviewState] = useState<{
    open: boolean;
    tolerance: number;
    targetIds: string[];
  }>({ open: false, tolerance: 4, targetIds: [] });

  useEffect(() => {
    setSimplifyPreviewState((prev) => (prev.open ? { open: false, tolerance: 4, targetIds: [] } : prev));
  }, [selectedUnicode, activeIvsKey]);

  useEffect(() => {
    if (anchorsManualOverrideRef.current === null && anchors && anchors.length > 0) {
      setShowAnchors(true);
    }
  }, [selectedUnicode, activeIvsKey, anchors]);

  const simplifySummary = useMemo(() => {
    if (!simplifyPreviewState.open) return null;
    return previewSimplifyContours(
      contours,
      simplifyPreviewState.targetIds,
      simplifyPreviewState.tolerance
    );
  }, [simplifyPreviewState, contours]);

  const handleOpenSimplifyPreview = useCallback(() => {
    if (isGlyphLocked) {
      showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
      return;
    }
    if (contours.length === 0) {
      showCanvasToast('単純化する輪郭がありません');
      return;
    }
    setSimplifyPreviewState({
      open: true,
      tolerance: 4,
      targetIds: selectedContourIds.length > 0 ? [...selectedContourIds] : [],
    });
  }, [isGlyphLocked, contours.length, selectedContourIds, showCanvasToast]);

  const handleApplySimplifyPreview = useCallback(() => {
    if (!simplifySummary || isGlyphLocked) return;
    const { contours: nextContours, originalNodeCount, simplifiedNodeCount } = simplifySummary;
    if (simplifiedNodeCount < originalNodeCount) {
      onCommitHistory?.();
      onChangeContours(nextContours, { skipHistory: true });
      showCanvasToast(`パスを単純化しました (${originalNodeCount}点 → ${simplifiedNodeCount}点)`);
    } else {
      showCanvasToast('ノード削減はありませんでした');
    }
    setSimplifyPreviewState({ open: false, tolerance: 4, targetIds: [] });
  }, [simplifySummary, isGlyphLocked, onCommitHistory, onChangeContours, showCanvasToast]);

  const handleCancelSimplifyPreview = useCallback(() => {
    setSimplifyPreviewState({ open: false, tolerance: 4, targetIds: [] });
  }, []);

  const handleDraftDrawerChangeLayers = useCallback(
    (layers: DraftLayer[]) => {
      onChangeDraftLayers?.(layers);
    },
    [onChangeDraftLayers]
  );

  const handleDraftDrawerChangeMainContours = useCallback(
    (nextContours: PathContour[]) => {
      onCommitHistory?.();
      onChangeContours(nextContours, { skipHistory: true });
    },
    [onCommitHistory, onChangeContours]
  );

  const selectedSpiroPointType: SpiroPointType | null = useMemo(() => {
    const activeNodeId = selectedNodeIds[0] || selectedNodeId;
    if (!activeNodeId) return null;
    for (const c of contours) {
      if (!c.spiroMeta?.enabled || c.spiroMeta.points.length !== c.nodes.length) continue;
      const idx = c.nodes.findIndex((n) => n.id === activeNodeId);
      if (idx !== -1) {
        return c.spiroMeta.points[idx]?.type ?? null;
      }
    }
    return null;
  }, [contours, selectedNodeIds, selectedNodeId]);

  const handleQuickAddAnchor = useCallback(() => {
    if (isGlyphLocked || !onChangeAnchors) {
      showCanvasToast('編集ロック中です');
      return;
    }
    const existing = anchors || [];
    const bbox = getContoursBoundingBox(contours);
    const isCombiningOrMark =
      (selectedUnicode >= 0x0300 && selectedUnicode <= 0x036f) ||
      selectedUnicode === 0x3099 ||
      selectedUnicode === 0x309a ||
      selectedUnicode === 0x309b ||
      selectedUnicode === 0x309c;
    const isDakutenMark =
      selectedUnicode === 0x3099 ||
      selectedUnicode === 0x309a ||
      selectedUnicode === 0x309b ||
      selectedUnicode === 0x309c;
    const defaultName = isDakutenMark
      ? 'dakuten'
      : existing.some((a) => a.name === 'top')
      ? `anchor${existing.length + 1}`
      : 'top';
    const nextAnchor: GlyphAnchor = {
      id: generateId(),
      name: defaultName,
      role: isDakutenMark ? 'dakuten' : isCombiningOrMark ? 'mark' : 'base',
      x: bbox.width > 0 ? Math.round((bbox.minX + bbox.maxX) / 2) : Math.round(upm * 0.5),
      y: bbox.height > 0 ? Math.round(Math.max(40, bbox.minY - 20)) : Math.round(upm * 0.25),
    };
    onChangeAnchors([...existing, nextAnchor]);
    setShowAnchors(true);
    showCanvasToast(`アンカー「${nextAnchor.name}」を追加しました（ドラッグで位置調整）`);
  }, [anchors, contours, isGlyphLocked, onChangeAnchors, selectedUnicode, showCanvasToast, upm]);

  const handleToggleDraftLayersDrawer = useCallback(() => {
    setShowDraftLayersDrawer((v) => !v);
  }, []);
  const handleCloseDraftLayersDrawer = useCallback(() => {
    setShowDraftLayersDrawer(false);
  }, []);
  const handleToggleAnchors = useCallback(() => {
    setShowAnchors((v) => {
      const next = !v;
      anchorsManualOverrideRef.current = next;
      return next;
    });
  }, []);
  const handleChangeSimplifyTolerance = useCallback((tolerance: number) => {
    setSimplifyPreviewState((prev) => ({ ...prev, tolerance }));
  }, []);

  return {
    showDraftLayersDrawer,
    showAnchors,
    simplifyPreviewState,
    simplifySummary,
    selectedSpiroPointType,
    handleOpenSimplifyPreview,
    handleApplySimplifyPreview,
    handleCancelSimplifyPreview,
    handleDraftDrawerChangeLayers,
    handleDraftDrawerChangeMainContours,
    handleQuickAddAnchor,
    handleToggleDraftLayersDrawer,
    handleCloseDraftLayersDrawer,
    handleToggleAnchors,
    handleChangeSimplifyTolerance,
  };
}
