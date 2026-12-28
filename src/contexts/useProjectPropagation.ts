import React, { useCallback, useEffect, useRef } from 'react';
import type { FontProject, PathContour } from '../types';
import type { PropagateComponentUpdatesSummary } from './projectContextTypes';
import {
  COMPONENT_SOURCE_UPDATED_EVENT,
  ComponentSourceUpdatedDetail,
  findDependentGlyphSummary,
  propagateComponentRefUpdates,
} from '../utils/componentRefs';

interface UseProjectPropagationOptions {
  projectRef: React.MutableRefObject<FontProject>;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  effectiveActiveIvsKey: string | null;
  commitAtomicBatch: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  showToast: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export function useProjectPropagation({
  projectRef,
  setProject,
  effectiveActiveIvsKey,
  commitAtomicBatch,
  showToast,
}: UseProjectPropagationOptions) {
  const pendingGlyphPropagateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingGlyphPropagateRef = useRef<{ unicode: number; char: string } | null>(null);

  const clearPendingGlyphPropagation = useCallback(() => {
    if (pendingGlyphPropagateTimerRef.current !== null) {
      clearTimeout(pendingGlyphPropagateTimerRef.current);
      pendingGlyphPropagateTimerRef.current = null;
    }
    pendingGlyphPropagateRef.current = null;
  }, []);

  const propagateComponentUpdates = useCallback(
    (
      sourceType: 'customPart' | 'glyph',
      sourceId: string,
      updatedSourceContours: PathContour[],
      sourceLabel?: string
    ): PropagateComponentUpdatesSummary => {
      if (!updatedSourceContours || updatedSourceContours.length === 0) {
        return { updatedCount: 0, lockedSkippedCount: 0 };
      }
      const snapshot = projectRef.current;
      const summary = findDependentGlyphSummary(snapshot, sourceType, sourceId);
      if (summary.total === 0) {
        return { updatedCount: 0, lockedSkippedCount: 0 };
      }
      const label =
        sourceLabel ||
        (sourceType === 'glyph'
          ? snapshot.glyphs?.[Number(sourceId)]?.char || `U+${Number(sourceId).toString(16).toUpperCase()}`
          : '部品パーツ');

      if (summary.unlocked === 0) {
        if (summary.locked > 0) {
          showToast(
            `「${label}」を参照中の ${summary.locked} 文字は編集ロック中のため追従更新をスキップしました`,
            'warning'
          );
        }
        return { updatedCount: 0, lockedSkippedCount: summary.locked };
      }

      commitAtomicBatch(summary.unlockedUnicodes, summary.unlockedIvsKeys, {
        label: 'component-ref-propagate',
      });

      const previewRes = propagateComponentRefUpdates(
        snapshot,
        sourceType,
        sourceId,
        updatedSourceContours
      );
      setProject((prev) => {
        const res = propagateComponentRefUpdates(prev, sourceType, sourceId, updatedSourceContours);
        return res.updatedProject;
      });

      const updatedCount = previewRes.changedUnicodes.length + previewRes.changedIvsKeys.length;
      if (updatedCount > 0) {
        const lockNote =
          previewRes.lockedSkippedCount > 0
            ? `（ロック中 ${previewRes.lockedSkippedCount} 字を保護）`
            : '';
        showToast(
          `「${label}」の変更を参照中の ${updatedCount} 文字へ一括追従更新しました${lockNote}`,
          'success'
        );
      }
      return { updatedCount, lockedSkippedCount: previewRes.lockedSkippedCount };
    },
    [projectRef, commitAtomicBatch, setProject, showToast]
  );

  const flushPendingGlyphPropagation = useCallback(() => {
    const pending = pendingGlyphPropagateRef.current;
    clearPendingGlyphPropagation();
    if (!pending) return;
    const g = projectRef.current.glyphs?.[pending.unicode];
    if (!g?.contours || g.contours.length === 0) return;
    propagateComponentUpdates('glyph', String(pending.unicode), g.contours, g.char || pending.char);
  }, [clearPendingGlyphPropagation, projectRef, propagateComponentUpdates]);

  const scheduleParentGlyphPropagation = useCallback(
    (unicode: number, charLabel: string) => {
      if (effectiveActiveIvsKey) return;
      const summary = findDependentGlyphSummary(projectRef.current, 'glyph', String(unicode));
      if (summary.total === 0) return;

      if (pendingGlyphPropagateTimerRef.current !== null) {
        clearTimeout(pendingGlyphPropagateTimerRef.current);
      }
      pendingGlyphPropagateRef.current = { unicode, char: charLabel };
      pendingGlyphPropagateTimerRef.current = setTimeout(() => {
        pendingGlyphPropagateTimerRef.current = null;
        const target = pendingGlyphPropagateRef.current;
        pendingGlyphPropagateRef.current = null;
        if (!target) return;
        const g = projectRef.current.glyphs?.[target.unicode];
        if (!g?.contours || g.contours.length === 0) return;
        propagateComponentUpdates('glyph', String(target.unicode), g.contours, g.char || target.char);
      }, 450);
    },
    [effectiveActiveIvsKey, projectRef, propagateComponentUpdates]
  );

  useEffect(() => {
    const handleSourceUpdate = (e: Event) => {
      const detail = (e as CustomEvent<ComponentSourceUpdatedDetail>).detail;
      if (!detail || !detail.sourceId || !Array.isArray(detail.contours) || detail.contours.length === 0) {
        return;
      }
      propagateComponentUpdates(detail.sourceType, detail.sourceId, detail.contours, detail.name);
    };
    window.addEventListener(COMPONENT_SOURCE_UPDATED_EVENT, handleSourceUpdate);
    return () => {
      window.removeEventListener(COMPONENT_SOURCE_UPDATED_EVENT, handleSourceUpdate);
    };
  }, [propagateComponentUpdates]);

  useEffect(() => clearPendingGlyphPropagation, [clearPendingGlyphPropagation]);

  return {
    propagateComponentUpdates,
    flushPendingGlyphPropagation,
    scheduleParentGlyphPropagation,
    clearPendingGlyphPropagation,
  };
}
