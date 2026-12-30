import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Keyboard } from 'lucide-react';
import { FontProject, GlyphData, PathContour } from '../types';
import { ThemeMode, getThemeClasses, isLightTheme } from '../utils/theme';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import { useIsTopModal } from './modals/ModalStackFrame';
import { resolveCanvasMetrics } from '../utils/font/constants';
import { parseKerningPairKey } from '../utils/font/validation';
import { isGlyphCompleted, isPixelOnlyGlyph, resolveGlyphContoursForTools } from '../utils/glyphCompletion';
import {
  buildEffectiveKerningByCodePair,
  codePairKey,
  expandClassKerningToCodePairMap,
} from '../utils/kerningPairs';
import { contoursToSvgPath, getContoursBoundingBox } from '../utils/path';
import { createActiveInteractionToken } from '../utils/activeInteractionStore';
import { formatKerningPairKey } from './kerning/kerningModalHelpers';
import {
  MetricsNumericalTable,
  type StripGlyphLayout,
} from './metricsWindow/MetricsNumericalTable';
import { MetricsTopControlsBar } from './metricsWindow/MetricsTopControlsBar';
import { MetricsTypesettingStrip } from './metricsWindow/MetricsTypesettingStrip';
import { MetricsInlineContextToolbar } from './metricsWindow/MetricsInlineContextToolbar';
import type {
  BaseStripGlyphVisual,
  CachedGlyphGeometry,
  MetricsDragPreview,
  MetricsDragSession,
  WritingMode,
} from './metricsWindow/types';
import {
  updateProjectGlyphAdvance,
  updateProjectGlyphLsb,
  updateProjectGlyphScale,
  updateProjectGlyphTranslate,
  updateProjectGlyphVertAdvance,
  updateProjectGlyphWeightNudge,
} from './metricsWindow/glyphMetricsUpdaters';

interface MetricsWindowModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  theme: ThemeMode;
  onShowToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onCommitHistory?: () => void;
  onCommitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onCommitProjectHistory?: () => void;
  onMetricsChanged?: () => void;
  onSelectGlyphForEdit?: (unicode: number) => void;
}



export const MetricsWindowModal: React.FC<MetricsWindowModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  theme,
  onShowToast,
  onCommitHistory,
  onCommitAtomicBatch,
  onCommitProjectHistory,
  onMetricsChanged,
  onSelectGlyphForEdit,
}) => {
  const themeClasses = getThemeClasses(theme);
  const isLight = isLightTheme(theme);
  const isTopModal = useIsTopModal();

  const [sampleText, setSampleText] = useState('あいうえお AVATAR');
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [writingMode, setWritingMode] = useState<WritingMode>('horizontal');
  const [displayPx, setDisplayPx] = useState<number>(96);
  const [showGuides, setShowGuides] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isMobileControlsOpen, setIsMobileControlsOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) setIsFullscreen(false);
  }, [isOpen]);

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
  }, [isOpen, isTopModal, isFullscreen]);

  const [dragPreview, setDragPreview] = useState<MetricsDragPreview | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const projectRef = useRef<FontProject>(project);
  projectRef.current = project;
  const glyphGeometryCacheRef = useRef<WeakMap<GlyphData, CachedGlyphGeometry>>(new WeakMap());
  const dragRafIdRef = useRef<number | null>(null);
  const pendingDragPreviewRef = useRef<MetricsDragPreview | null>(null);
  const interactionTokenRef = useRef(createActiveInteractionToken());
  const tableEditCommitKeyRef = useRef<string | null>(null);
  const dragSessionRef = useRef<MetricsDragSession | null>(null);

  const canvasMetrics = useMemo(
    () => resolveCanvasMetrics(project.metadata, project.metadata?.unitsPerEm || 1000),
    [project.metadata]
  );
  const upm = canvasMetrics.upm;
  const scale = displayPx / upm;

  const kerningLookup = useMemo(
    () =>
      buildEffectiveKerningByCodePair(
        project.kerning,
        project.openTypeFeatures?.customKerningPairs,
        project.openTypeFeatures?.enabled !== false,
        project.kerningGroups,
        project.kerningClassPairs
      ),
    [
      project.kerning,
      project.openTypeFeatures?.customKerningPairs,
      project.openTypeFeatures?.enabled,
      project.kerningGroups,
      project.kerningClassPairs,
    ]
  );

  const sampleChars = useMemo(() => {
    const arr = Array.from(sampleText);
    return arr.length > 0 ? arr : ['あ'];
  }, [sampleText]);

  useEffect(() => {
    if (selectedIndex >= sampleChars.length) {
      setSelectedIndex(Math.max(0, sampleChars.length - 1));
    }
  }, [sampleChars.length, selectedIndex]);

  const baseGlyphVisuals: BaseStripGlyphVisual[] = useMemo(() => {
    const defaultVertAdv =
      project.openTypeFeatures?.verticalWriting?.defaultVertAdvance || upm;
    const cache = glyphGeometryCacheRef.current;
    const result: BaseStripGlyphVisual[] = [];

    for (let i = 0; i < sampleChars.length; i++) {
      const char = sampleChars[i];
      const unicode = char.codePointAt(0) ?? 0x3042;
      const glyph = project.glyphs?.[unicode];

      let contours: PathContour[] = [];
      let hasVector = false;
      let svgPath = '';
      let bbox: CachedGlyphGeometry['bbox'];

      if (glyph) {
        const cached = cache.get(glyph);
        if (
          cached &&
          cached.metadata === project.metadata &&
          cached.pixelFontSettings === project.pixelFontSettings
        ) {
          contours = cached.contours;
          hasVector = cached.hasVector;
          svgPath = cached.svgPath;
          bbox = cached.bbox;
        } else {
          contours = resolveGlyphContoursForTools(glyph, project.metadata, project.pixelFontSettings);
          hasVector = contours.length > 0;
          svgPath = hasVector ? contoursToSvgPath(contours) : '';
          bbox = hasVector
            ? getContoursBoundingBox(contours)
            : { minX: glyph.lsb ?? 50, minY: 0, maxX: glyph.lsb ?? 50, maxY: 0, width: 0, height: 0 };
          cache.set(glyph, {
            metadata: project.metadata,
            pixelFontSettings: project.pixelFontSettings,
            contours,
            hasVector,
            svgPath,
            bbox,
          });
        }
      } else {
        bbox = { minX: 50, minY: 0, maxX: 50, maxY: 0, width: 0, height: 0 };
      }

      const defaultAdv = unicode > 255 ? upm : Math.round(upm * 0.55);
      const baseAdvanceWidth =
        glyph && typeof glyph.advanceWidth === 'number' && Number.isFinite(glyph.advanceWidth)
          ? Math.round(glyph.advanceWidth)
          : defaultAdv;
      const baseEffectiveLsb = hasVector
        ? Math.round(bbox.minX)
        : Math.round(glyph?.lsb ?? Math.round(upm * 0.05));
      const baseVertAdvance =
        glyph &&
        typeof glyph.vertAdvanceHeight === 'number' &&
        Number.isFinite(glyph.vertAdvanceHeight) &&
        glyph.vertAdvanceHeight > 0
          ? Math.round(glyph.vertAdvanceHeight)
          : defaultVertAdv;

      const prevChar = i > 0 ? sampleChars[i - 1] : '';
      const prevUnicode = i > 0 ? (prevChar.codePointAt(0) ?? 0) : 0;
      const baseKernWithPrev =
        i > 0 && prevUnicode > 0 ? Math.round(kerningLookup.get(codePairKey(prevUnicode, unicode)) ?? 0) : 0;

      result.push({
        index: i,
        char,
        unicode,
        glyph,
        contours,
        svgPath,
        bbox,
        baseEffectiveLsb,
        baseAdvanceWidth,
        baseVertAdvance,
        baseKernWithPrev,
        prevChar,
        hasVector,
      });
    }

    return result;
  }, [
    sampleChars,
    project.glyphs,
    project.metadata,
    project.pixelFontSettings,
    project.openTypeFeatures?.verticalWriting?.defaultVertAdvance,
    upm,
    kerningLookup,
  ]);

  const layouts: StripGlyphLayout[] = useMemo(() => {
    let cursorX = 80;
    let cursorY = 60;
    const result: StripGlyphLayout[] = [];

    for (let i = 0; i < baseGlyphVisuals.length; i++) {
      const base = baseGlyphVisuals[i];
      const effectiveLsb =
        dragPreview?.kind === 'lsb' && dragPreview.unicode === base.unicode
          ? dragPreview.value
          : base.baseEffectiveLsb;
      const advanceWidth =
        dragPreview?.kind === 'advance' && dragPreview.unicode === base.unicode
          ? dragPreview.value
          : base.baseAdvanceWidth;
      const vertAdvance =
        dragPreview?.kind === 'vertAdvance' && dragPreview.unicode === base.unicode
          ? dragPreview.value
          : base.baseVertAdvance;
      const kernWithPrev =
        i > 0 &&
        dragPreview?.kind === 'kern' &&
        dragPreview.pairKey === formatKerningPairKey(base.prevChar, base.char)
          ? dragPreview.value
          : base.baseKernWithPrev;

      const lsbShiftX = base.hasVector ? effectiveLsb - base.baseEffectiveLsb : 0;
      const rsb = Math.round(advanceWidth - (effectiveLsb + base.bbox.width));

      if (writingMode === 'horizontal') {
        const xStart = cursorX + kernWithPrev;
        result.push({
          index: base.index,
          char: base.char,
          unicode: base.unicode,
          glyph: base.glyph,
          contours: base.contours,
          svgPath: base.svgPath,
          lsbShiftX,
          bbox: base.bbox,
          effectiveLsb,
          advanceWidth,
          rsb,
          vertAdvance,
          kernWithPrev,
          xStart,
          yStart: 0,
          hasVector: base.hasVector,
        });
        cursorX = xStart + advanceWidth;
      } else {
        result.push({
          index: base.index,
          char: base.char,
          unicode: base.unicode,
          glyph: base.glyph,
          contours: base.contours,
          svgPath: base.svgPath,
          lsbShiftX,
          bbox: base.bbox,
          effectiveLsb,
          advanceWidth,
          rsb,
          vertAdvance,
          kernWithPrev,
          xStart: 80,
          yStart: cursorY,
          hasVector: base.hasVector,
        });
        cursorY += vertAdvance;
      }
    }

    return result;
  }, [baseGlyphVisuals, dragPreview, writingMode]);

  const activeLayout = layouts[selectedIndex] ?? layouts[0];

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

    const handlePointerUp = () => finishDrag(true);
    const handlePointerCancel = () => finishDrag(false);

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
  }, [applyGlyphAdvance, applyGlyphLsb, applyGlyphTranslate, applyGlyphVertAdvance, applyPairKerning, isOpen, scale, upm]);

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
    writingMode,
  ]);

  const handleLoadProjectSample = () => {
    const chars = Object.values(project.glyphs || {})
      .filter((g) => g && isGlyphCompleted(g))
      .sort((a, b) => a.unicode - b.unicode)
      .slice(0, 14)
      .map((g) => g.char || String.fromCodePoint(g.unicode))
      .join('');
    if (!chars) {
      onShowToast?.('作字済みのグリフがまだありません', 'info');
      return;
    }
    setSampleText(chars);
    setSelectedIndex(0);
  };

  if (!isOpen) return null;

  const stripTotalWidthFont =
    writingMode === 'horizontal'
      ? Math.max(
          upm * 1.5,
          (layouts[layouts.length - 1]?.xStart ?? 0) +
            (layouts[layouts.length - 1]?.advanceWidth ?? upm) +
            140
        )
      : upm + 240;

  const stripTotalHeightFont =
    writingMode === 'horizontal'
      ? Math.max(upm, canvasMetrics.descenderY - Math.min(0, canvasMetrics.ascenderY)) + 160
      : Math.max(
          upm * 1.5,
          (layouts[layouts.length - 1]?.yStart ?? 0) +
            (layouts[layouts.length - 1]?.vertAdvance ?? upm) +
            120
        );

  const svgWidthPx = Math.max(520, Math.round(stripTotalWidthFont * scale));
  const svgHeightPx = Math.max(160, Math.round(stripTotalHeightFont * scale));
  const topOriginOffset = Math.max(40, -Math.min(0, canvasMetrics.ascenderY) + 40);

  return (
    <ModalShell
      title="ライブメトリクス・カーニング調整"
      subtitle="実ベクター輪郭の組版プレビューとドラッグによるサイドベアリング・送り幅・ペア調整"
      icon={<ArrowLeftRight className="w-4 h-4 sm:w-5 sm:h-5" />}
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="7xl"
      isFullscreen={isFullscreen}
      onToggleFullscreen={() => setIsFullscreen((v) => !v)}
      onClose={onClose}
      footer={
        <ModalFooter
          primaryLabel="閉じる"
          onPrimary={onClose}
          theme={theme}
          themeClasses={themeClasses}
          leftInfo={
            <div className={`hidden md:flex items-center gap-2 text-[11px] font-mono ${themeClasses.textMuted}`}>
              <Keyboard className="w-3.5 h-3.5 shrink-0" />
              <span>
                ←/→ 文字選択 · Alt+←/→ 送り幅(±1) · Alt+↑/↓ LSB(±1) · Ctrl+←/→ カーニング(±1) · Shift併用(±10)
              </span>
            </div>
          }
        />
      }
    >
      <div className="space-y-4">
        {/* Top Controls Bar */}
        <MetricsTopControlsBar
          sampleText={sampleText}
          setSampleText={setSampleText}
          setSelectedIndex={setSelectedIndex}
          isMobileControlsOpen={isMobileControlsOpen}
          setIsMobileControlsOpen={setIsMobileControlsOpen}
          handleLoadProjectSample={handleLoadProjectSample}
          writingMode={writingMode}
          setWritingMode={setWritingMode}
          showGuides={showGuides}
          setShowGuides={setShowGuides}
          displayPx={displayPx}
          setDisplayPx={setDisplayPx}
          themeClasses={themeClasses}
        />

        {/* Live Vector Typesetting Strip */}
        <MetricsTypesettingStrip
          svgRef={svgRef}
          svgWidthPx={svgWidthPx}
          svgHeightPx={svgHeightPx}
          stripTotalWidthFont={stripTotalWidthFont}
          stripTotalHeightFont={stripTotalHeightFont}
          topOriginOffset={topOriginOffset}
          scale={scale}
          upm={upm}
          canvasMetrics={canvasMetrics}
          writingMode={writingMode}
          showGuides={showGuides}
          isLight={isLight}
          themeClasses={themeClasses}
          layouts={layouts}
          activeLayout={activeLayout}
          selectedIndex={selectedIndex}
          setSelectedIndex={setSelectedIndex}
          dragPreview={dragPreview}
          interactionTokenRef={interactionTokenRef}
          dragSessionRef={dragSessionRef}
        />

        {/* Inline Context Design Strip Controls for Active Glyph */}
        {activeLayout && activeLayout.glyph && !activeLayout.glyph.locked && !isPixelOnlyGlyph(activeLayout.glyph) && activeLayout.hasVector && (
          <MetricsInlineContextToolbar
            activeLayout={activeLayout}
            upm={upm}
            themeClasses={themeClasses}
            applyGlyphTranslate={applyGlyphTranslate}
            applyGlyphScale={applyGlyphScale}
            applyGlyphWeightNudge={applyGlyphWeightNudge}
            onSelectGlyphForEdit={onSelectGlyphForEdit}
            onClose={onClose}
          />
        )}

        {/* Bottom Editable Numerical Metrics Table */}
        <MetricsNumericalTable
          layouts={layouts}
          writingMode={writingMode}
          selectedIndex={selectedIndex}
          setSelectedIndex={setSelectedIndex}
          isLight={isLight}
          themeClasses={themeClasses}
          tableEditCommitKeyRef={tableEditCommitKeyRef}
          applyGlyphLsb={applyGlyphLsb}
          applyGlyphAdvance={applyGlyphAdvance}
          applyGlyphVertAdvance={applyGlyphVertAdvance}
          applyPairKerning={applyPairKerning}
        />
      </div>
    </ModalShell>
  );
};
