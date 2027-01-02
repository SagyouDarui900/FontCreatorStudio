import React, { useCallback, useEffect, useRef } from 'react';
import { FontProject } from '../../types';
import { parseKerningPairKey } from '../../utils/font/validation';
import { isPixelOnlyGlyph } from '../../utils/glyphCompletion';
import { codePairKey, expandClassKerningToCodePairMap } from '../../utils/kerningPairs';
import { createActiveInteractionToken } from '../../utils/activeInteractionStore';
import { formatKerningPairKey } from '../kerning/kerningModalHelpers';
import type { StripGlyphLayout } from './MetricsNumericalTable';
import type { MetricsDragPreview, MetricsDragSession, WritingMode } from './types';
import {
  updateProjectGlyphAdvance,
  updateProjectGlyphLsb,
  updateProjectGlyphScale,
  updateProjectGlyphTranslate,
  updateProjectGlyphVertAdvance,
  updateProjectGlyphWeightNudge,
} from './glyphMetricsUpdaters';

interface UseMetricsInteractionsParams {
  isOpen: boolean;
  isTopModal: boolean;
  isFullscreen: boolean;
  setIsFullscreen: React.Dispatch<React.SetStateAction<boolean>>;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  upm: number;
  scale: number;
  layouts: StripGlyphLayout[];
  activeLayout: StripGlyphLayout | undefined;
  selectedIndex: number;
  setSelectedIndex: React.Dispatch<React.SetStateAction<number>>;
  writingMode: WritingMode;
  setDragPreview: React.Dispatch<React.SetStateAction<MetricsDragPreview | null>>;
  onShowToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onCommitHistory?: () => void;
  onCommitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onCommitProjectHistory?: () => void;
  onMetricsChanged?: () => void;
}

export function useMetricsInteractions({
  isOpen,
  isTopModal,
  isFullscreen,
  setIsFullscreen,
  project,
  setProject,
  upm,
  scale,
  layouts,
  activeLayout,
  selectedIndex,
  setSelectedIndex,
  writingMode,
  setDragPreview,
  onShowToast,
  onCommitHistory,
  onCommitAtomicBatch,
  onCommitProjectHistory,
  onMetricsChanged,
}: UseMetricsInteractionsParams) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const projectRef = useRef<FontProject>(project);
  projectRef.current = project;
  const dragRafIdRef = useRef<number | null>(null);
  const pendingDragPreviewRef = useRef<MetricsDragPreview | null>(null);
  const interactionTokenRef = useRef(createActiveInteractionToken());
  const tableEditCommitKeyRef = useRef<string | null>(null);
  const dragSessionRef = useRef<MetricsDragSession | null>(null);

  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleFsKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      const target = document.activeElement as HTMLElement | null;
      const tag = target?.tagName.toLowerCase();
      const isInput =
        tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target?.isContentEditable);
      if (e.key === 'Escape' && isFullscreen) {
        e.preventDefault();
        e.stopPropagation();
        setIsFullscreen(false);
      } else if (
        (e.key === 'f' || e.key === 'F') &&
        !isInput &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        setIsFullscreen((v) => !v);
      }
    };
    window.addEventListener('keydown', handleFsKey, { capture: true });
    return () => window.removeEventListener('keydown', handleFsKey, { capture: true });
  }, [isOpen, isTopModal, isFullscreen, setIsFullscreen]);

  const commitGlyphHistory = useCallback(
    (unicode: number) => {
      if (onCommitAtomicBatch) {
        onCommitAtomicBatch([unicode]);
      } else {
        onCommitHistory?.();
      }
    },
    [onCommitAtomicBatch, onCommitHistory]
  );

  const guardEditableGlyph = useCallback(
    (unicode: number): boolean => {
      const existing = projectRef.current.glyphs?.[unicode];
      if (!existing) return false;
      if (existing.locked) {
        onShowToast?.('このグリフは編集ロックされています', 'warning');
        return false;
      }
      return true;
    },
    [onShowToast]
  );

  const applyGlyphLsb = useCallback(
    (unicode: number, nextLsb: number, recordHistory: boolean) => {
      if (!guardEditableGlyph(unicode)) return;
      const target = projectRef.current.glyphs?.[unicode];
      if (!target) return;
      if (isPixelOnlyGlyph(target)) {
        onShowToast?.('ドット専用グリフの LSB ドラッグは未対応です', 'warning');
        return;
      }
      const roundedLsb = Math.round(nextLsb);
      if (recordHistory) commitGlyphHistory(unicode);
      setProject((prev) => updateProjectGlyphLsb(prev, unicode, roundedLsb));
      onMetricsChanged?.();
    },
    [commitGlyphHistory, guardEditableGlyph, onMetricsChanged, onShowToast, setProject]
  );

  const applyGlyphAdvance = useCallback(
    (unicode: number, nextAdv: number, recordHistory: boolean) => {
      if (!guardEditableGlyph(unicode)) return;
      const clampedAdv = Math.max(50, Math.min(upm * 3, Math.round(nextAdv)));
      if (recordHistory) commitGlyphHistory(unicode);
      setProject((prev) => updateProjectGlyphAdvance(prev, unicode, clampedAdv));
      onMetricsChanged?.();
    },
    [commitGlyphHistory, guardEditableGlyph, onMetricsChanged, setProject, upm]
  );

  const applyGlyphTranslate = useCallback(
    (unicode: number, dx: number, dy: number, recordHistory: boolean) => {
      if (dx === 0 && dy === 0) return;
      if (!guardEditableGlyph(unicode)) return;
      const target = projectRef.current.glyphs?.[unicode];
      if (!target || isPixelOnlyGlyph(target) || !(target.contours?.length)) return;
      const rdx = Math.round(dx);
      const rdy = Math.round(dy);
      if (rdx === 0 && rdy === 0) return;
      if (recordHistory) commitGlyphHistory(unicode);
      setProject((prev) => updateProjectGlyphTranslate(prev, unicode, rdx, rdy));
      onMetricsChanged?.();
    },
    [commitGlyphHistory, guardEditableGlyph, onMetricsChanged, setProject]
  );

  const applyGlyphScale = useCallback(
    (unicode: number, factor: number) => {
      if (!guardEditableGlyph(unicode)) return;
      const target = projectRef.current.glyphs?.[unicode];
      if (!target || isPixelOnlyGlyph(target) || !(target.contours?.length)) return;
      commitGlyphHistory(unicode);
      setProject((prev) => updateProjectGlyphScale(prev, unicode, factor));
      onMetricsChanged?.();
    },
    [commitGlyphHistory, guardEditableGlyph, onMetricsChanged, setProject]
  );

  const applyGlyphWeightNudge = useCallback(
    (unicode: number, delta: number) => {
      if (!guardEditableGlyph(unicode)) return;
      const target = projectRef.current.glyphs?.[unicode];
      if (!target || isPixelOnlyGlyph(target) || !(target.contours?.length)) return;
      commitGlyphHistory(unicode);
      setProject((prev) => updateProjectGlyphWeightNudge(prev, unicode, delta));
      onMetricsChanged?.();
    },
    [commitGlyphHistory, guardEditableGlyph, onMetricsChanged, setProject]
  );

  const applyGlyphVertAdvance = useCallback(
    (unicode: number, nextVertAdv: number, recordHistory: boolean) => {
      if (!guardEditableGlyph(unicode)) return;
      const clampedAdv = Math.max(100, Math.min(upm * 3, Math.round(nextVertAdv)));
      if (recordHistory) commitGlyphHistory(unicode);
      setProject((prev) => updateProjectGlyphVertAdvance(prev, unicode, clampedAdv));
      onMetricsChanged?.();
    },
    [commitGlyphHistory, guardEditableGlyph, onMetricsChanged, setProject, upm]
  );

  const applyPairKerning = useCallback(
    (leftChar: string, rightChar: string, nextVal: number, recordHistory: boolean) => {
      const rounded = Math.max(-Math.round(upm * 0.6), Math.min(Math.round(upm * 0.6), Math.round(nextVal)));
      if (recordHistory) onCommitProjectHistory?.();
      const leftU = leftChar.codePointAt(0);
      const rightU = rightChar.codePointAt(0);
      const defaultPairKey = formatKerningPairKey(leftChar, rightChar);
      setProject((prev) => {
        const nextKerning = { ...(prev.kerning || {}) };
        let canonicalKey = defaultPairKey;
        if (leftU !== undefined && rightU !== undefined) {
          for (const existingKey of Object.keys(nextKerning)) {
            const parsed = parseKerningPairKey(existingKey);
            if (parsed.left === leftU && parsed.right === rightU) {
              if (canonicalKey === defaultPairKey && existingKey !== defaultPairKey) {
                canonicalKey = existingKey;
              }
              delete nextKerning[existingKey];
            }
          }
        } else {
          delete nextKerning[defaultPairKey];
        }
        const hasClassOverride =
          leftU !== undefined &&
          rightU !== undefined &&
          expandClassKerningToCodePairMap(prev.kerningGroups, prev.kerningClassPairs).has(
            codePairKey(leftU, rightU)
          );
        if (rounded !== 0 || hasClassOverride) {
          nextKerning[canonicalKey] = rounded;
        }
        let nextOtf = prev.openTypeFeatures;
        if (nextOtf?.customKerningPairs && leftU !== undefined && rightU !== undefined) {
          nextOtf = {
            ...nextOtf,
            customKerningPairs: nextOtf.customKerningPairs.map((p) =>
              p.enabled && p.firstUnicode === leftU && p.secondUnicode === rightU
                ? { ...p, amount: rounded }
                : p
            ),
          };
        }
        return {
          ...prev,
          kerning: nextKerning,
          ...(nextOtf !== prev.openTypeFeatures ? { openTypeFeatures: nextOtf } : {}),
          updatedAt: Date.now(),
        };
      });
      onMetricsChanged?.();
    },
    [onCommitProjectHistory, onMetricsChanged, setProject, upm]
  );

  // Pointer drag handling for LSB / Advance / Kerning handles inside SVG strip (buffered locally via rAF, committed on release)
  useEffect(() => {
    if (!isOpen) {
      if (dragRafIdRef.current !== null) {
        cancelAnimationFrame(dragRafIdRef.current);
        dragRafIdRef.current = null;
      }
      pendingDragPreviewRef.current = null;
      dragSessionRef.current = null;
      setDragPreview(null);
      interactionTokenRef.current.setActive(false);
      return;
    }

    const interactionToken = interactionTokenRef.current;

    const handlePointerMove = (e: PointerEvent) => {
      const sess = dragSessionRef.current;
      if (!sess) return;
      if (sess.pointerId !== undefined && e.pointerId !== sess.pointerId) return;
      const dxFont = (e.clientX - sess.startClientX) / Math.max(0.02, scale);
      const dyFont = (e.clientY - sess.startClientY) / Math.max(0.02, scale);

      let nextPreview: MetricsDragPreview | null = null;
      if (sess.kind === 'lsb') {
        const value = Math.round(sess.startValue + dxFont);
        sess.latestValue = value;
        sess.hasChanged = sess.hasChanged || value !== sess.startValue;
        nextPreview = { kind: 'lsb', unicode: sess.unicode, value };
      } else if (sess.kind === 'advance') {
        const value = Math.max(50, Math.min(upm * 3, Math.round(sess.startValue + dxFont)));
        sess.latestValue = value;
        sess.hasChanged = sess.hasChanged || value !== sess.startValue;
        nextPreview = { kind: 'advance', unicode: sess.unicode, value };
      } else if (sess.kind === 'vertAdvance') {
        const value = Math.max(100, Math.min(upm * 3, Math.round(sess.startValue + dyFont)));
        sess.latestValue = value;
        sess.hasChanged = sess.hasChanged || value !== sess.startValue;
        nextPreview = { kind: 'vertAdvance', unicode: sess.unicode, value };
      } else if (sess.kind === 'moveBody') {
        const dx = Math.round(dxFont);
        const dy = Math.round(dyFont);
        sess.latestDx = dx;
        sess.latestDy = dy;
        sess.latestValue = dx !== 0 ? dx : dy;
        sess.hasChanged = sess.hasChanged || dx !== 0 || dy !== 0;
        nextPreview = { kind: 'moveBody', unicode: sess.unicode, dx, dy };
      } else if (sess.kind === 'kern' && sess.prevChar && sess.currChar) {
        const maxKern = Math.round(upm * 0.6);
        const value = Math.max(-maxKern, Math.min(maxKern, Math.round(sess.startValue + dxFont)));
        sess.latestValue = value;
        sess.hasChanged = sess.hasChanged || value !== sess.startValue;
        nextPreview = {
          kind: 'kern',
          pairKey: formatKerningPairKey(sess.prevChar, sess.currChar),
          prevChar: sess.prevChar,
          currChar: sess.currChar,
          value,
        };
      }

      if (!nextPreview) return;
      pendingDragPreviewRef.current = nextPreview;
      if (dragRafIdRef.current === null) {
        dragRafIdRef.current = requestAnimationFrame(() => {
          dragRafIdRef.current = null;
          const pending = pendingDragPreviewRef.current;
          if (pending && dragSessionRef.current) {
            setDragPreview(pending);
          }
        });
      }
    };

    const finishDrag = (commit: boolean) => {
      const sess = dragSessionRef.current;
      dragSessionRef.current = null;
      if (dragRafIdRef.current !== null) {
        cancelAnimationFrame(dragRafIdRef.current);
        dragRafIdRef.current = null;
      }
      pendingDragPreviewRef.current = null;
      setDragPreview(null);

      if (commit && sess && sess.hasChanged) {
        if (sess.kind === 'moveBody') {
          applyGlyphTranslate(sess.unicode, sess.latestDx ?? 0, sess.latestDy ?? 0, true);
        } else if (sess.latestValue !== sess.startValue) {
          if (sess.kind === 'lsb') {
            applyGlyphLsb(sess.unicode, sess.latestValue, true);
          } else if (sess.kind === 'advance') {
            applyGlyphAdvance(sess.unicode, sess.latestValue, true);
          } else if (sess.kind === 'vertAdvance') {
            applyGlyphVertAdvance(sess.unicode, sess.latestValue, true);
          } else if (sess.kind === 'kern' && sess.prevChar && sess.currChar) {
            applyPairKerning(sess.prevChar, sess.currChar, sess.latestValue, true);
          }
        }
      }

      interactionToken.setActive(false);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const sess = dragSessionRef.current;
      if (!sess) return;
      if (sess.pointerId !== undefined && e.pointerId !== sess.pointerId) return;
      finishDrag(true);
    };
    const handlePointerCancel = (e: PointerEvent) => {
      const sess = dragSessionRef.current;
      if (!sess) return;
      if (sess.pointerId !== undefined && e.pointerId !== sess.pointerId) return;
      finishDrag(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      if (dragRafIdRef.current !== null) {
        cancelAnimationFrame(dragRafIdRef.current);
        dragRafIdRef.current = null;
      }
      pendingDragPreviewRef.current = null;
      dragSessionRef.current = null;
      interactionToken.setActive(false);
    };
  }, [applyGlyphAdvance, applyGlyphLsb, applyGlyphTranslate, applyGlyphVertAdvance, applyPairKerning, isOpen, scale, setDragPreview, upm]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return;
      if (!activeLayout) return;

      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        if (e.ctrlKey || e.metaKey) {
          if (selectedIndex > 0) {
            e.preventDefault();
            const prevChar = layouts[selectedIndex - 1].char;
            const step = e.shiftKey ? 10 : 1;
            applyPairKerning(prevChar, activeLayout.char, activeLayout.kernWithPrev + dir * step, true);
          }
          return;
        }
        if (e.altKey) {
          e.preventDefault();
          const step = e.shiftKey ? 10 : 1;
          if (writingMode === 'vertical') {
            applyGlyphVertAdvance(activeLayout.unicode, activeLayout.vertAdvance + dir * step, true);
          } else {
            applyGlyphAdvance(activeLayout.unicode, activeLayout.advanceWidth + dir * step, true);
          }
          return;
        }
        e.preventDefault();
        setSelectedIndex((idx) => Math.max(0, Math.min(layouts.length - 1, idx + dir)));
      } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.altKey) {
        e.preventDefault();
        const dir = e.key === 'ArrowUp' ? 1 : -1;
        const step = e.shiftKey ? 10 : 1;
        applyGlyphLsb(activeLayout.unicode, activeLayout.effectiveLsb + dir * step, true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeLayout,
    applyGlyphAdvance,
    applyGlyphLsb,
    applyGlyphVertAdvance,
    applyPairKerning,
    isOpen,
    isTopModal,
    layouts,
    selectedIndex,
    setSelectedIndex,
    writingMode,
  ]);

  return {
    svgRef,
    interactionTokenRef,
    tableEditCommitKeyRef,
    dragSessionRef,
    applyGlyphLsb,
    applyGlyphAdvance,
    applyGlyphTranslate,
    applyGlyphScale,
    applyGlyphWeightNudge,
    applyGlyphVertAdvance,
    applyPairKerning,
  };
}
