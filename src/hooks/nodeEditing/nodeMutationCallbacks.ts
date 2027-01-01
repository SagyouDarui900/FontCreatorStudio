import React from 'react';
import { PathContour } from '../../types';
import { toggleNodeTypesInContours } from './toggleNodeType';
import {
  addNodeNextToSelectedInContours,
  cycleSpiroPointTypeInContours,
  deleteSelectedNodesInContours,
  nudgeSelectedNodesInContours,
} from './nodeTransformActions';

interface CommonMutationParams {
  isGlyphLocked: boolean;
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  onCommitHistory?: () => void;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  showCanvasToast: (message: string, subText?: string) => void;
}

export function toggleNodeTypeAction(
  params: CommonMutationParams & {
    nodeId?: string;
    selectedNodeIds: string[];
    selectedNodeId: string | null;
  }
): void {
  const { isGlyphLocked, contours, contoursRef, nodeId, selectedNodeIds, selectedNodeId, onCommitHistory, onChangeContours, showCanvasToast } = params;
  if (isGlyphLocked) {
    showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
    return;
  }
  const targetIds =
    nodeId && selectedNodeIds.length > 1 && selectedNodeIds.includes(nodeId)
      ? selectedNodeIds
      : nodeId
      ? [nodeId]
      : selectedNodeIds.length > 0
      ? selectedNodeIds
      : selectedNodeId
      ? [selectedNodeId]
      : [];
  if (targetIds.length === 0) return;

  const { updated, count, primaryIsCorner } = toggleNodeTypesInContours(
    contoursRef.current || contours,
    targetIds
  );

  if (count === 0) return;
  onCommitHistory?.();
  contoursRef.current = updated;
  onChangeContours(updated, { skipHistory: true });
  if (primaryIsCorner) {
    showCanvasToast('頂点をスムーズに変換', `${count} 個の頂点`);
  } else {
    showCanvasToast('頂点をコーナーに変換', `${count} 個の頂点`);
  }
}

export function cycleSpiroPointTypeAction(
  params: CommonMutationParams & {
    contourId?: string;
    nodeId?: string;
    selectedNodeIds: string[];
    selectedNodeId: string | null;
  }
): void {
  const { isGlyphLocked, contours, contoursRef, contourId, nodeId, selectedNodeIds, selectedNodeId, onCommitHistory, onChangeContours, showCanvasToast } = params;
  if (isGlyphLocked) {
    showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
    return;
  }
  const targetIds =
    nodeId && selectedNodeIds.length > 1 && selectedNodeIds.includes(nodeId)
      ? selectedNodeIds
      : nodeId
      ? [nodeId]
      : selectedNodeIds.length > 0
      ? selectedNodeIds
      : selectedNodeId
      ? [selectedNodeId]
      : [];
  if (targetIds.length === 0) return;

  const liveContours = contoursRef.current || contours;
  const { updated, changed, touchedCount, lastLabel } = cycleSpiroPointTypeInContours(
    liveContours,
    targetIds,
    contourId
  );

  if (!changed) return;
  onCommitHistory?.();
  contoursRef.current = updated;
  onChangeContours(updated, { skipHistory: true });
  showCanvasToast(
    touchedCount > 1
      ? `Spiro拘束点 ${touchedCount}点を切替（末尾: ${lastLabel}）`
      : `Spiro拘束点を「${lastLabel}」に切替`
  );
}

export function addNodeToSelectedAction(
  params: CommonMutationParams & {
    selectedNodeId: string | null;
    selectedContourId: string | null;
    setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
    setSelectedNodeIds: React.Dispatch<React.SetStateAction<string[]>>;
    setSelectedHandleType: React.Dispatch<React.SetStateAction<'node' | 'handleIn' | 'handleOut' | null>>;
  }
): void {
  const {
    isGlyphLocked,
    contours,
    contoursRef,
    selectedNodeId,
    selectedContourId,
    onCommitHistory,
    onChangeContours,
    setSelectedContourIds,
    setSelectedNodeIds,
    setSelectedHandleType,
    showCanvasToast,
  } = params;
  if (isGlyphLocked) {
    showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
    return;
  }
  const liveContours = contoursRef.current || contours;
  const result = addNodeNextToSelectedInContours(
    liveContours,
    selectedNodeId,
    selectedContourId
  );
  if (result.status === 'open_end') {
    showCanvasToast('末端の頂点には追加できません', '開いたパスの端には次の区間がありません');
    return;
  }
  if (result.status !== 'ok') return;

  onCommitHistory?.();
  contoursRef.current = result.nextContours;
  onChangeContours(result.nextContours, { skipHistory: true });
  setSelectedContourIds([result.contourId]);
  setSelectedNodeIds([result.newNodeId]);
  setSelectedHandleType('node');
  showCanvasToast('中間頂点を追加しました', 'ドラッグまたは矢印キーで位置を調整できます');
}

export function deleteSelectedNodeAction(
  params: CommonMutationParams & {
    selectedNodeIds: string[];
    selectedNodeId: string | null;
    setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
    setSelectedNodeIds: React.Dispatch<React.SetStateAction<string[]>>;
    setSelectedHandleType: React.Dispatch<React.SetStateAction<'node' | 'handleIn' | 'handleOut' | null>>;
  }
): void {
  const {
    isGlyphLocked,
    contours,
    contoursRef,
    selectedNodeIds,
    selectedNodeId,
    onCommitHistory,
    onChangeContours,
    setSelectedContourIds,
    setSelectedNodeIds,
    setSelectedHandleType,
    showCanvasToast,
  } = params;
  if (isGlyphLocked) {
    showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
    return;
  }
  const targetIds = selectedNodeIds.length > 0 ? selectedNodeIds : (selectedNodeId ? [selectedNodeId] : []);
  if (targetIds.length === 0) return;

  const liveContours = contoursRef.current || contours;
  const { updated, anyContourCollapsed } = deleteSelectedNodesInContours(liveContours, targetIds);

  if (anyContourCollapsed && updated.length < liveContours.length) {
    const deletedContours = liveContours.length - updated.length;
    const survivingIds = new Set(updated.map((c) => c.id));
    onCommitHistory?.();
    contoursRef.current = updated;
    onChangeContours(updated, { skipHistory: true });
    setSelectedContourIds((prev) => prev.filter((id) => survivingIds.has(id)));
    setSelectedNodeIds([]);
    setSelectedHandleType(null);
    showCanvasToast(
      deletedContours === 1 ? 'パスを削除しました' : `${deletedContours}個のパスを削除しました`
    );
    return;
  }

  onCommitHistory?.();
  contoursRef.current = updated;
  onChangeContours(updated, { skipHistory: true });
  setSelectedNodeIds([]);
  setSelectedHandleType(null);
  showCanvasToast('選択した頂点を削除しました', `${targetIds.length} 個`);
}

export function nudgeSelectedNodeAction(
  params: CommonMutationParams & {
    dx: number;
    dy: number;
    selectedNodeIds: string[];
    selectedNodeId: string | null;
    selectedHandleType: 'node' | 'handleIn' | 'handleOut' | null;
    lastNudgeTimeRef: React.MutableRefObject<number>;
    lastNudgeTargetKeyRef: React.MutableRefObject<string>;
  }
): boolean {
  const {
    isGlyphLocked,
    contours,
    contoursRef,
    dx,
    dy,
    selectedNodeIds,
    selectedNodeId,
    selectedHandleType,
    lastNudgeTimeRef,
    lastNudgeTargetKeyRef,
    onCommitHistory,
    onChangeContours,
    showCanvasToast,
  } = params;
  if (isGlyphLocked) {
    showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
    return false;
  }
  const targetIds = selectedNodeIds.length > 0 ? selectedNodeIds : (selectedNodeId ? [selectedNodeId] : []);
  if (targetIds.length === 0 && !selectedHandleType) return false;

  const liveContours = contoursRef.current || contours;
  const { updated, changed } = nudgeSelectedNodesInContours(
    liveContours,
    targetIds,
    selectedHandleType,
    dx,
    dy
  );

  if (changed) {
    // B9: consecutive nudges of the same selection within 500 ms share
    // one history entry. Only the first nudge commits history before
    // updating contours with skipHistory; later nudges in the burst
    // move only with skipHistory and no extra commit.
    const now = Date.now();
    const targetKey = `${[...targetIds].sort().join(',')}|${selectedHandleType ?? 'none'}`;
    const isContinuation =
      now - lastNudgeTimeRef.current <= 500 && lastNudgeTargetKeyRef.current === targetKey;
    lastNudgeTimeRef.current = now;
    lastNudgeTargetKeyRef.current = targetKey;
    if (!isContinuation) {
      onCommitHistory?.();
    }
    contoursRef.current = updated;
    onChangeContours(updated, { skipHistory: true });
    return true;
  }
  return false;
}
