import React, { useState, useMemo, useEffect } from 'react';
import { Lock } from 'lucide-react';
import { PathContour, ThemeClasses } from '../../types';
import { getContoursBoundingBox } from '../../utils/path';
import {
  alignContours,
  distributeContours,
  setContoursExactDimensions,
  AlignDirection,
  DistributeDirection,
} from '../../utils/geometry/alignment';
import { expandContoursOffset } from '../../utils/geometry/offset';
import { PrecisionNodeSection } from './PrecisionNodeSection';
import { PrecisionGeometrySections } from './PrecisionGeometrySections';

export interface PrecisionInspectorProps {
  contours: PathContour[];
  selectedContourIds: string[];
  selectedNodeId: string | null;
  selectedHandleType: 'node' | 'handleIn' | 'handleOut' | null;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory: () => void;
  unitsPerEm?: number;
  advanceWidth?: number;
  showToast?: (title: string, desc?: string) => void;
  isLight: boolean;
  themeClasses: ThemeClasses;
  isGlyphLocked?: boolean;
}

export const PrecisionInspector: React.FC<PrecisionInspectorProps> = ({
  contours,
  selectedContourIds,
  selectedNodeId,
  selectedHandleType,
  onChangeContours,
  onCommitHistory,
  unitsPerEm = 1000,
  advanceWidth = 1000,
  showToast,
  isLight,
  isGlyphLocked = false,
}) => {
  const [keepAspect, setKeepAspect] = useState<boolean>(true);
  const [offsetStrokeWidth, setOffsetStrokeWidth] = useState<number>(40);
  const [offsetCapStyle, setOffsetCapStyle] = useState<'round' | 'butt' | 'square'>('round');

  // Locked state: sections stay dimmed (opacity-65) but controls are disabled
  // individually instead of blocking pointer events on the whole section, so
  // the reason for being unavailable remains visible via the title tooltip.
  const lockReason = '編集ロック中です。ヘッダーの鍵アイコンで解除できます';
  const lockedTitle = (action: string) =>
    isGlyphLocked ? `${lockReason}（${action}はできません）` : action;

  // Selected contours
  const selectedContours = useMemo(
    () => contours.filter((c) => selectedContourIds.includes(c.id)),
    [contours, selectedContourIds]
  );

  // Active selected node & parent contour
  const { activeNode, activeParentContour } = useMemo(() => {
    if (!selectedNodeId) return { activeNode: null, activeParentContour: null };
    for (const c of contours) {
      const node = c.nodes.find((n) => n.id === selectedNodeId);
      if (node) return { activeNode: node, activeParentContour: c };
    }
    return { activeNode: null, activeParentContour: null };
  }, [contours, selectedNodeId]);

  // Bounding box of selection
  const selBBox = useMemo(() => {
    if (selectedContours.length === 0) return null;
    return getContoursBoundingBox(selectedContours);
  }, [selectedContours]);

  // Draft input states to prevent premature clamping / 1px crush on live keystrokes
  const [nodeXDraft, setNodeXDraft] = useState<string>('');
  const [nodeYDraft, setNodeYDraft] = useState<string>('');
  const [widthDraft, setWidthDraft] = useState<string>('');
  const [heightDraft, setHeightDraft] = useState<string>('');

  const activeNodeRoundedX = activeNode ? Math.round(activeNode.x) : null;
  const activeNodeRoundedY = activeNode ? Math.round(activeNode.y) : null;

  useEffect(() => {
    setNodeXDraft(activeNodeRoundedX !== null ? String(activeNodeRoundedX) : '');
    setNodeYDraft(activeNodeRoundedY !== null ? String(activeNodeRoundedY) : '');
  }, [activeNode?.id, activeNodeRoundedX, activeNodeRoundedY]);

  const selWidthRounded = selBBox ? Math.round(selBBox.width) : null;
  const selHeightRounded = selBBox ? Math.round(selBBox.height) : null;
  const selectedContourIdsKey = selectedContourIds.join(',');

  useEffect(() => {
    setWidthDraft(selWidthRounded !== null ? String(selWidthRounded) : '');
    setHeightDraft(selHeightRounded !== null ? String(selHeightRounded) : '');
  }, [selWidthRounded, selHeightRounded, selectedContourIdsKey]);

  // Update a single node property
  const handleUpdateNodeProp = (key: 'x' | 'y' | 'type', value: any) => {
    if (isGlyphLocked) {
      showToast?.('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
      return;
    }
    if (!activeParentContour || !activeNode) return;
    if (key === 'x' || key === 'y') {
      const numVal = Math.round(Number(value));
      if (!Number.isFinite(numVal) || numVal === Math.round(activeNode[key])) return;
    } else if (activeNode.type === value) {
      return;
    }

    onCommitHistory();
    const updated = contours.map((c) => {
      if (c.id !== activeParentContour.id) return c;
      return {
        ...c,
        nodes: c.nodes.map((n) => {
          if (n.id !== activeNode.id) return n;
          if (key === 'x' || key === 'y') {
            const numVal = Math.round(Number(value));
            const delta = numVal - n[key];
            return {
              ...n,
              [key]: numVal,
              handleIn: n.handleIn ? { ...n.handleIn, [key]: Math.round(n.handleIn[key] + delta) } : null,
              handleOut: n.handleOut ? { ...n.handleOut, [key]: Math.round(n.handleOut[key] + delta) } : null,
            };
          }
          if (key === 'type' && value === 'smooth' && n.handleIn && n.handleOut) {
            const dxIn = n.handleIn.x - n.x;
            const dyIn = n.handleIn.y - n.y;
            const dxOut = n.handleOut.x - n.x;
            const dyOut = n.handleOut.y - n.y;
            const lenIn = Math.hypot(dxIn, dyIn);
            const lenOut = Math.hypot(dxOut, dyOut);
            if (lenIn > 0.01 && lenOut > 0.01) {
              // Align along the chord between handleIn and handleOut so both become collinear
              const chordX = n.handleOut.x - n.handleIn.x;
              const chordY = n.handleOut.y - n.handleIn.y;
              const chordLen = Math.hypot(chordX, chordY);
              const angle =
                chordLen > 0.01 ? Math.atan2(chordY, chordX) : Math.atan2(dyOut, dxOut);
              return {
                ...n,
                type: 'smooth' as const,
                handleIn: {
                  x: Math.round(n.x - Math.cos(angle) * lenIn),
                  y: Math.round(n.y - Math.sin(angle) * lenIn),
                },
                handleOut: {
                  x: Math.round(n.x + Math.cos(angle) * lenOut),
                  y: Math.round(n.y + Math.sin(angle) * lenOut),
                },
              };
            }
          }
          return { ...n, [key]: value };
        }),
      };
    });
    onChangeContours(updated, { skipHistory: true });
  };

  const commitNodeCoordDraft = (axis: 'x' | 'y') => {
    if (!activeNode) return;
    const raw = (axis === 'x' ? nodeXDraft : nodeYDraft).trim();
    const currentRounded = Math.round(activeNode[axis]);
    if (!raw || raw === '-') {
      if (axis === 'x') setNodeXDraft(String(currentRounded));
      else setNodeYDraft(String(currentRounded));
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      if (axis === 'x') setNodeXDraft(String(currentRounded));
      else setNodeYDraft(String(currentRounded));
      return;
    }
    const rounded = Math.round(parsed);
    if (axis === 'x') setNodeXDraft(String(rounded));
    else setNodeYDraft(String(rounded));
    if (rounded !== currentRounded) {
      handleUpdateNodeProp(axis, rounded);
    }
  };

  // Align actions
  const handleAlign = (direction: AlignDirection) => {
    if (isGlyphLocked) {
      showToast?.('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
      return;
    }
    if (selectedContourIds.length === 0) {
      showToast?.('整列するパスを選択してください');
      return;
    }
    onCommitHistory();
    const updated = alignContours(contours, selectedContourIds, direction, {
      width: direction === 'emBoxCenterH' ? unitsPerEm : advanceWidth,
      height: unitsPerEm,
    });
    onChangeContours(updated, { skipHistory: true });
    showToast?.('パスを整列しました');
  };

  // Distribute actions
  const handleDistribute = (direction: DistributeDirection) => {
    if (isGlyphLocked) {
      showToast?.('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
      return;
    }
    if (selectedContourIds.length < 3) {
      showToast?.('等間隔分布には3つ以上のパスが必要です');
      return;
    }
    onCommitHistory();
    const updated = distributeContours(contours, selectedContourIds, direction);
    onChangeContours(updated, { skipHistory: true });
    showToast?.('パスを等間隔に分布しました');
  };

  // Exact Dimension Update (W / H)
  const handleSetExactDimension = (targetW: number, targetH: number) => {
    if (isGlyphLocked) {
      showToast?.('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
      return;
    }
    if (selectedContours.length === 0) return;
    const clampedW = Math.max(1, Math.round(targetW));
    const clampedH = Math.max(1, Math.round(targetH));
    const updated = setContoursExactDimensions(
      contours,
      selectedContourIds,
      clampedW,
      clampedH,
      false
    );
    const changed = updated.some((c, idx) => c !== contours[idx]);
    if (!changed) {
      showToast?.('サイズを変更できませんでした（退化した点または無効な輪郭です）');
      return;
    }
    onCommitHistory();
    onChangeContours(updated, { skipHistory: true });
    showToast?.(`サイズを W:${clampedW} H:${clampedH} に変更しました`);
  };

  const commitDimensionDraft = (axis: 'w' | 'h') => {
    if (!selBBox) return;
    const currentW = Math.max(1, Math.round(selBBox.width));
    const currentH = Math.max(1, Math.round(selBBox.height));
    const raw = (axis === 'w' ? widthDraft : heightDraft).trim();

    if (!raw) {
      setWidthDraft(String(currentW));
      setHeightDraft(String(currentH));
      return;
    }

    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setWidthDraft(String(currentW));
      setHeightDraft(String(currentH));
      return;
    }

    const clampedVal = Math.max(1, Math.round(parsed));
    if (axis === 'w') {
      if (clampedVal === currentW) {
        setWidthDraft(String(currentW));
        return;
      }
      const nextH =
        keepAspect && selBBox.width > 0
          ? Math.max(1, Math.round((clampedVal / selBBox.width) * selBBox.height))
          : currentH;
      setWidthDraft(String(clampedVal));
      setHeightDraft(String(nextH));
      handleSetExactDimension(clampedVal, nextH);
    } else {
      if (clampedVal === currentH) {
        setHeightDraft(String(currentH));
        return;
      }
      const nextW =
        keepAspect && selBBox.height > 0
          ? Math.max(1, Math.round((clampedVal / selBBox.height) * selBBox.width))
          : currentW;
      setHeightDraft(String(clampedVal));
      setWidthDraft(String(nextW));
      handleSetExactDimension(nextW, clampedVal);
    }
  };

  // Path Offset / Stroke-to-outline expansion
  const handleExpandOffset = () => {
    if (isGlyphLocked) {
      showToast?.('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
      return;
    }
    if (contours.length === 0 || selectedContourIds.length === 0) {
      showToast?.('展開するパスを選択してください');
      return;
    }
    const { updatedContours, newContourIds } = expandContoursOffset(contours, selectedContourIds, {
      strokeWidth: offsetStrokeWidth,
      capStyle: offsetCapStyle,
    });
    if (newContourIds.length === 0) {
      showToast?.('選択パスを展開できませんでした');
      return;
    }
    onCommitHistory();
    onChangeContours(updatedContours, { skipHistory: true });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('font_editor_select_contours', { detail: { ids: newContourIds } })
      );
    }
    showToast?.(`線幅 ${offsetStrokeWidth}px でアウトライン化しました`);
  };

  // Snap selected node coordinates to integer / whole number
  const handleRoundNodeCoords = () => {
    if (isGlyphLocked) {
      showToast?.('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
      return;
    }
    if (!activeParentContour || !activeNode) return;
    onCommitHistory();
    const updated = contours.map((c) => {
      if (c.id !== activeParentContour.id) return c;
      return {
        ...c,
        nodes: c.nodes.map((n) => {
          if (n.id !== activeNode.id) return n;
          return {
            ...n,
            x: Math.round(n.x),
            y: Math.round(n.y),
            handleIn: n.handleIn ? { x: Math.round(n.handleIn.x), y: Math.round(n.handleIn.y) } : null,
            handleOut: n.handleOut ? { x: Math.round(n.handleOut.x), y: Math.round(n.handleOut.y) } : null,
          };
        }),
      };
    });
    onChangeContours(updated, { skipHistory: true });
    showToast?.('座標を整数に丸めました');
  };

  return (
    <div className="space-y-3 text-xs select-none">
      {isGlyphLocked && (
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 text-[11px] font-semibold">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>編集ロック中（読み取り専用）</span>
        </div>
      )}

      {activeNode && (
        <PrecisionNodeSection
          activeNode={activeNode}
          selectedHandleType={selectedHandleType}
          isGlyphLocked={isGlyphLocked}
          isLight={isLight}
          lockReason={lockReason}
          lockedTitle={lockedTitle}
          nodeXDraft={nodeXDraft}
          nodeYDraft={nodeYDraft}
          setNodeXDraft={setNodeXDraft}
          setNodeYDraft={setNodeYDraft}
          commitNodeCoordDraft={commitNodeCoordDraft}
          handleRoundNodeCoords={handleRoundNodeCoords}
          handleUpdateNodeProp={handleUpdateNodeProp}
        />
      )}

      <PrecisionGeometrySections
        isGlyphLocked={isGlyphLocked}
        isLight={isLight}
        lockReason={lockReason}
        lockedTitle={lockedTitle}
        selectedContourCount={selectedContourIds.length}
        selBBox={selBBox}
        keepAspect={keepAspect}
        setKeepAspect={setKeepAspect}
        widthDraft={widthDraft}
        heightDraft={heightDraft}
        setWidthDraft={setWidthDraft}
        setHeightDraft={setHeightDraft}
        commitDimensionDraft={commitDimensionDraft}
        offsetStrokeWidth={offsetStrokeWidth}
        setOffsetStrokeWidth={setOffsetStrokeWidth}
        offsetCapStyle={offsetCapStyle}
        setOffsetCapStyle={setOffsetCapStyle}
        handleAlign={handleAlign}
        handleDistribute={handleDistribute}
        handleExpandOffset={handleExpandOffset}
      />
    </div>
  );
};
