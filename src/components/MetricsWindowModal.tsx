import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignHorizontalSpaceAround,
  AlignVerticalSpaceAround,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Edit3,
  Eye,
  EyeOff,
  Keyboard,
  MoveHorizontal,
  SlidersHorizontal,
  ZoomIn,
} from 'lucide-react';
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
import { adjustContoursWeight, contoursToSvgPath, getContoursBoundingBox, transformContours } from '../utils/path';
import { createActiveInteractionToken } from '../utils/activeInteractionStore';
import { formatKerningPairKey } from './kerning/kerningModalHelpers';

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

type WritingMode = 'horizontal' | 'vertical';

interface CachedGlyphGeometry {
  metadata: FontProject['metadata'];
  pixelFontSettings: FontProject['pixelFontSettings'];
  contours: PathContour[];
  hasVector: boolean;
  svgPath: string;
  bbox: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
}

interface BaseStripGlyphVisual {
  index: number;
  char: string;
  unicode: number;
  glyph: GlyphData | undefined;
  contours: PathContour[];
  svgPath: string;
  bbox: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
  baseEffectiveLsb: number;
  baseAdvanceWidth: number;
  baseVertAdvance: number;
  baseKernWithPrev: number;
  prevChar: string;
  hasVector: boolean;
}

type MetricsDragPreview =
  | { kind: 'lsb'; unicode: number; value: number }
  | { kind: 'advance'; unicode: number; value: number }
  | { kind: 'vertAdvance'; unicode: number; value: number }
  | { kind: 'moveBody'; unicode: number; dx: number; dy: number }
  | { kind: 'kern'; pairKey: string; prevChar: string; currChar: string; value: number };

interface StripGlyphLayout {
  index: number;
  char: string;
  unicode: number;
  glyph: GlyphData | undefined;
  contours: PathContour[];
  svgPath: string;
  lsbShiftX: number;
  bbox: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
  effectiveLsb: number;
  advanceWidth: number;
  rsb: number;
  vertAdvance: number;
  kernWithPrev: number;
  xStart: number;
  yStart: number;
  hasVector: boolean;
}

const SAMPLE_PRESETS: Array<{ label: string; text: string }> = [
  { label: '基準比較', text: '永国あA' },
  { label: '漢字骨格', text: '永青木田' },
  { label: '和文かな', text: 'あいうえおかきくけこ' },
  { label: '欧文ペア', text: 'AVATAR To Wa' },
  { label: '約物組版', text: '「こんにちは」、世界。' },
  { label: 'カタカナ', text: 'フォントテスト' },
  { label: '数字', text: '0123456789' },
];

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
  const dragSessionRef = useRef<{
    kind: 'lsb' | 'advance' | 'kern' | 'vertAdvance' | 'moveBody';
    unicode: number;
    prevChar?: string;
    currChar?: string;
    startClientX: number;
    startClientY: number;
    startValue: number;
    latestValue: number;
    latestDx?: number;
    latestDy?: number;
    hasChanged: boolean;
  } | null>(null);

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
      setProject((prev) => {
        const existing = prev.glyphs?.[unicode];
        if (!existing || existing.locked || isPixelOnlyGlyph(existing)) return prev;
        const contours = existing.contours || [];
        let nextContours = contours;
        if (contours.length > 0) {
          const bbox = getContoursBoundingBox(contours);
          const dx = roundedLsb - Math.round(bbox.minX);
          if (dx !== 0) {
            nextContours = transformContours(contours, (p) => ({
              x: Math.round(p.x + dx),
              y: p.y,
            }));
          }
        }
        return {
          ...prev,
          glyphs: {
            ...prev.glyphs,
            [unicode]: {
              ...existing,
              lsb: roundedLsb,
              contours: nextContours,
              ...(nextContours !== existing.contours && existing.componentRefs
                ? { componentRefs: undefined }
                : {}),
              modified: true,
              updatedAt: Date.now(),
            },
          },
          updatedAt: Date.now(),
        };
      });
      onMetricsChanged?.();
    },
    [commitGlyphHistory, guardEditableGlyph, onMetricsChanged, onShowToast, setProject]
  );

  const applyGlyphAdvance = useCallback(
    (unicode: number, nextAdv: number, recordHistory: boolean) => {
      if (!guardEditableGlyph(unicode)) return;
      const clampedAdv = Math.max(50, Math.min(upm * 3, Math.round(nextAdv)));
      if (recordHistory) commitGlyphHistory(unicode);
      setProject((prev) => {
        const existing = prev.glyphs?.[unicode];
        if (!existing || existing.locked) return prev;
        return {
          ...prev,
          glyphs: {
            ...prev.glyphs,
            [unicode]: {
              ...existing,
              advanceWidth: clampedAdv,
              modified: true,
              updatedAt: Date.now(),
            },
          },
          updatedAt: Date.now(),
        };
      });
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
      setProject((prev) => {
        const existing = prev.glyphs?.[unicode];
        if (!existing || existing.locked || isPixelOnlyGlyph(existing) || !(existing.contours?.length)) return prev;
        const nextContours = transformContours(existing.contours, (p) => ({
          x: Math.round(p.x + rdx),
          y: Math.round(p.y + rdy),
        }));
        const nextBbox = getContoursBoundingBox(nextContours);
        return {
          ...prev,
          glyphs: {
            ...prev.glyphs,
            [unicode]: {
              ...existing,
              contours: nextContours,
              lsb: Number.isFinite(nextBbox.minX) ? Math.round(nextBbox.minX) : existing.lsb,
              ...(existing.componentRefs ? { componentRefs: undefined } : {}),
              modified: true,
              updatedAt: Date.now(),
            },
          },
          updatedAt: Date.now(),
        };
      });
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
      setProject((prev) => {
        const existing = prev.glyphs?.[unicode];
        if (!existing || existing.locked || isPixelOnlyGlyph(existing) || !(existing.contours?.length)) return prev;
        const bbox = getContoursBoundingBox(existing.contours);
        const cx = (bbox.minX + bbox.maxX) / 2;
        const cy = (bbox.minY + bbox.maxY) / 2;
        const nextContours = transformContours(existing.contours, (p) => ({
          x: Math.round(cx + (p.x - cx) * factor),
          y: Math.round(cy + (p.y - cy) * factor),
        }));
        const nextBbox = getContoursBoundingBox(nextContours);
        return {
          ...prev,
          glyphs: {
            ...prev.glyphs,
            [unicode]: {
              ...existing,
              contours: nextContours,
              lsb: Number.isFinite(nextBbox.minX) ? Math.round(nextBbox.minX) : existing.lsb,
              ...(existing.componentRefs ? { componentRefs: undefined } : {}),
              modified: true,
              updatedAt: Date.now(),
            },
          },
          updatedAt: Date.now(),
        };
      });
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
      setProject((prev) => {
        const existing = prev.glyphs?.[unicode];
        if (!existing || existing.locked || isPixelOnlyGlyph(existing) || !(existing.contours?.length)) return prev;
        const nextContours = adjustContoursWeight(existing.contours, delta);
        if (nextContours.length === 0) return prev;
        const nextBbox = getContoursBoundingBox(nextContours);
        return {
          ...prev,
          glyphs: {
            ...prev.glyphs,
            [unicode]: {
              ...existing,
              contours: nextContours,
              lsb: Number.isFinite(nextBbox.minX) ? Math.round(nextBbox.minX) : existing.lsb,
              ...(existing.componentRefs ? { componentRefs: undefined } : {}),
              modified: true,
              updatedAt: Date.now(),
            },
          },
          updatedAt: Date.now(),
        };
      });
      onMetricsChanged?.();
    },
    [commitGlyphHistory, guardEditableGlyph, onMetricsChanged, setProject]
  );

  const applyGlyphVertAdvance = useCallback(
    (unicode: number, nextVertAdv: number, recordHistory: boolean) => {
      if (!guardEditableGlyph(unicode)) return;
      const clampedAdv = Math.max(100, Math.min(upm * 3, Math.round(nextVertAdv)));
      if (recordHistory) commitGlyphHistory(unicode);
      setProject((prev) => {
        const existing = prev.glyphs?.[unicode];
        if (!existing || existing.locked) return prev;
        return {
          ...prev,
          glyphs: {
            ...prev.glyphs,
            [unicode]: {
              ...existing,
              vertAdvanceHeight: clampedAdv,
              modified: true,
              updatedAt: Date.now(),
            },
          },
          updatedAt: Date.now(),
        };
      });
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
        <div
          className={`p-3 rounded-xl border ${themeClasses.cardBg} ${themeClasses.border} flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-2.5 md:gap-3`}
        >
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0 md:min-w-[260px]">
            <div className="flex items-center gap-2 w-full md:w-auto md:flex-1">
              <input
                type="text"
                value={sampleText}
                onChange={(e) => setSampleText(e.target.value)}
                className={`px-3 py-1.5 rounded-lg border text-sm font-sans min-w-0 flex-1 md:min-w-[220px] md:max-w-md ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                placeholder="組版テスト文字列を入力..."
              />
              <button
                type="button"
                onClick={() => setIsMobileControlsOpen((v) => !v)}
                aria-expanded={isMobileControlsOpen}
                className={`md:hidden shrink-0 px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>詳細</span>
                {isMobileControlsOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            <div className={`${isMobileControlsOpen ? 'flex' : 'hidden md:flex'} flex-wrap items-center gap-1`}>
              {SAMPLE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setSampleText(preset.text);
                    setSelectedIndex(0);
                  }}
                  className={`px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${themeClasses.border} ${themeClasses.cardBg} ${themeClasses.textMuted} hover:border-emerald-500`}
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={handleLoadProjectSample}
                className={`px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${themeClasses.accentBorder} ${themeClasses.accentBadge}`}
                title="プロジェクト内の作字済み文字を読み込む"
              >
                作字済から読込
              </button>
            </div>
          </div>

          <div className={`${isMobileControlsOpen ? 'flex' : 'hidden md:flex'} flex-wrap items-center gap-2`}>
            {/* Writing Mode Toggle */}
            <div className={`inline-flex rounded-lg border overflow-hidden ${themeClasses.border}`}>
              <button
                type="button"
                onClick={() => setWritingMode('horizontal')}
                className={`px-2.5 py-1.5 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                  writingMode === 'horizontal'
                    ? themeClasses.accentBtn
                    : `${themeClasses.cardBg} ${themeClasses.textMuted}`
                }`}
              >
                <AlignHorizontalSpaceAround className="w-3.5 h-3.5" />
                <span>横組み</span>
              </button>
              <button
                type="button"
                onClick={() => setWritingMode('vertical')}
                className={`px-2.5 py-1.5 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                  writingMode === 'vertical'
                    ? themeClasses.accentBtn
                    : `${themeClasses.cardBg} ${themeClasses.textMuted}`
                }`}
              >
                <AlignVerticalSpaceAround className="w-3.5 h-3.5" />
                <span>縦組み</span>
              </button>
            </div>

            {/* Guides Toggle */}
            <button
              type="button"
              onClick={() => setShowGuides((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer ${
                showGuides
                  ? `${themeClasses.accentBadge} ${themeClasses.accentBorder}`
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`
              }`}
            >
              {showGuides ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>指標線</span>
            </button>

            {/* Scale slider */}
            <div className="flex items-center gap-1.5 px-2">
              <ZoomIn className={`w-3.5 h-3.5 ${themeClasses.textMuted}`} />
              <input
                type="range"
                min={56}
                max={160}
                step={4}
                value={displayPx}
                onChange={(e) => setDisplayPx(Number(e.target.value))}
                className="w-20 accent-emerald-500 cursor-pointer"
                aria-label="表示サイズ"
              />
              <span className="text-[11px] font-mono tabular-nums w-9 text-right">{displayPx}px</span>
            </div>
          </div>
        </div>

        {/* Live Vector Typesetting Strip */}
        <div
          className={`rounded-2xl border overflow-hidden ${themeClasses.border} ${
            isLight ? 'bg-white' : 'bg-stone-950'
          }`}
        >
          <div className="px-3 py-1.5 border-b border-stone-200/70 dark:border-stone-800 flex items-center justify-between text-[11px] font-mono">
            <span className={themeClasses.textMuted}>
              文字をクリックして選択 · 境界線を左右ドラッグして LSB / 送り幅 / カーニングを直接調整
            </span>
            {activeLayout && (
              <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                選択中: 「{activeLayout.char}」 U+
                {activeLayout.unicode.toString(16).toUpperCase().padStart(4, '0')} · LSB {activeLayout.effectiveLsb} · Adv{' '}
                {writingMode === 'vertical' ? activeLayout.vertAdvance : activeLayout.advanceWidth} · RSB{' '}
                {activeLayout.rsb}
                {activeLayout.index > 0 ? ` · Kern ${activeLayout.kernWithPrev}` : ''}
              </span>
            )}
          </div>

          <div
            className="overflow-auto p-3"
            style={{ maxHeight: writingMode === 'vertical' ? '380px' : '270px' }}
          >
            <svg
              ref={svgRef}
              width={svgWidthPx}
              height={svgHeightPx}
              viewBox={`0 0 ${stripTotalWidthFont} ${stripTotalHeightFont}`}
              className="block select-none"
            >
              {/* Horizontal Metrics Reference Lines */}
              {showGuides && writingMode === 'horizontal' && (
                <g transform={`translate(0, ${topOriginOffset})`}>
                  <line
                    x1={0}
                    y1={canvasMetrics.ascenderY}
                    x2={stripTotalWidthFont}
                    y2={canvasMetrics.ascenderY}
                    stroke={isLight ? '#cbd5e1' : '#334155'}
                    strokeDasharray="6 4"
                    strokeWidth={1 / scale}
                  />
                  <line
                    x1={0}
                    y1={canvasMetrics.capHeightY}
                    x2={stripTotalWidthFont}
                    y2={canvasMetrics.capHeightY}
                    stroke={isLight ? '#e2e8f0' : '#1e293b'}
                    strokeDasharray="4 4"
                    strokeWidth={1 / scale}
                  />
                  <line
                    x1={0}
                    y1={canvasMetrics.xHeightY}
                    x2={stripTotalWidthFont}
                    y2={canvasMetrics.xHeightY}
                    stroke={isLight ? '#e2e8f0' : '#1e293b'}
                    strokeDasharray="2 3"
                    strokeWidth={1 / scale}
                  />
                  <line
                    x1={0}
                    y1={canvasMetrics.baselineY}
                    x2={stripTotalWidthFont}
                    y2={canvasMetrics.baselineY}
                    stroke={isLight ? '#f87171' : '#ef4444'}
                    strokeOpacity={0.7}
                    strokeWidth={1.25 / scale}
                  />
                  <line
                    x1={0}
                    y1={canvasMetrics.descenderY}
                    x2={stripTotalWidthFont}
                    y2={canvasMetrics.descenderY}
                    stroke={isLight ? '#cbd5e1' : '#334155'}
                    strokeDasharray="6 4"
                    strokeWidth={1 / scale}
                  />
                </g>
              )}

              {/* Glyphs */}
              {layouts.map((item) => {
                const isSelected = item.index === selectedIndex;
                const gx = item.xStart;
                const gy = writingMode === 'horizontal' ? topOriginOffset : item.yStart;

                return (
                  <g
                    key={`${item.index}-${item.unicode}`}
                    transform={`translate(${gx}, ${gy})`}
                    onClick={() => setSelectedIndex(item.index)}
                    className="cursor-pointer"
                  >
                    {/* Active Glyph Highlight Box */}
                    <rect
                      x={0}
                      y={0}
                      width={writingMode === 'horizontal' ? item.advanceWidth : upm}
                      height={writingMode === 'horizontal' ? upm : item.vertAdvance}
                      fill={
                        isSelected
                          ? isLight
                            ? 'rgba(16, 185, 129, 0.06)'
                            : 'rgba(16, 185, 129, 0.09)'
                          : 'transparent'
                      }
                      stroke={
                        isSelected
                          ? '#10b981'
                          : showGuides
                            ? isLight
                              ? 'rgba(148, 163, 184, 0.25)'
                              : 'rgba(100, 116, 139, 0.25)'
                            : 'transparent'
                      }
                      strokeWidth={(isSelected ? 1.5 : 0.75) / scale}
                    />

                    {/* Glyph Outline or Placeholder (active glyph body is directly draggable for X/Y nudging) */}
                    {item.hasVector ? (() => {
                      const moveDx =
                        dragPreview?.kind === 'moveBody' && dragPreview.unicode === item.unicode
                          ? dragPreview.dx
                          : 0;
                      const moveDy =
                        dragPreview?.kind === 'moveBody' && dragPreview.unicode === item.unicode
                          ? dragPreview.dy
                          : 0;
                      const tx = item.lsbShiftX + moveDx;
                      const ty = moveDy;
                      const canDragBody =
                        isSelected && Boolean(item.glyph && !item.glyph.locked && !isPixelOnlyGlyph(item.glyph));
                      return (
                        <path
                          d={item.svgPath}
                          transform={tx !== 0 || ty !== 0 ? `translate(${tx}, ${ty})` : undefined}
                          data-testid={isSelected ? 'metrics-drag-body' : undefined}
                          className={canDragBody ? 'cursor-move' : undefined}
                          onPointerDown={
                            canDragBody
                              ? (e) => {
                                  e.stopPropagation();
                                  interactionTokenRef.current.setActive(true);
                                  dragSessionRef.current = {
                                    kind: 'moveBody',
                                    unicode: item.unicode,
                                    startClientX: e.clientX,
                                    startClientY: e.clientY,
                                    startValue: 0,
                                    latestValue: 0,
                                    latestDx: 0,
                                    latestDy: 0,
                                    hasChanged: false,
                                  };
                                }
                              : undefined
                          }
                          fill={
                            isSelected
                              ? isLight
                                ? '#0f172a'
                                : '#f8fafc'
                              : isLight
                                ? '#334155'
                                : '#cbd5e1'
                          }
                          fillRule="nonzero"
                        />
                      );
                    })() : (
                      <g opacity={0.45}>
                        <rect
                          x={Math.round((writingMode === 'horizontal' ? item.advanceWidth : upm) * 0.15)}
                          y={Math.round(upm * 0.15)}
                          width={Math.round((writingMode === 'horizontal' ? item.advanceWidth : upm) * 0.7)}
                          height={Math.round(upm * 0.7)}
                          fill="none"
                          stroke={isLight ? '#94a3b8' : '#475569'}
                          strokeDasharray={`${6 / scale} ${4 / scale}`}
                          strokeWidth={1 / scale}
                        />
                        <text
                          x={(writingMode === 'horizontal' ? item.advanceWidth : upm) / 2}
                          y={upm * 0.56}
                          textAnchor="middle"
                          fontSize={upm * 0.42}
                          fill={isLight ? '#94a3b8' : '#64748b'}
                        >
                          {item.char}
                        </text>
                      </g>
                    )}

                    {/* Interactive Drag Handles for Active Glyph */}
                    {isSelected && writingMode === 'horizontal' && (
                      <g>
                        {/* LSB Line & Drag Handle (only meaningful for unlocked vector glyphs) */}
                        {item.glyph && !item.glyph.locked && !isPixelOnlyGlyph(item.glyph) && (
                          <g
                            data-testid="metrics-drag-handle-lsb"
                            className="cursor-ew-resize"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              interactionTokenRef.current.setActive(true);
                              dragSessionRef.current = {
                                kind: 'lsb',
                                unicode: item.unicode,
                                startClientX: e.clientX,
                                startClientY: e.clientY,
                                startValue: item.effectiveLsb,
                                latestValue: item.effectiveLsb,
                                hasChanged: false,
                              };
                            }}
                          >
                            <line
                              x1={item.effectiveLsb}
                              y1={-24}
                              x2={item.effectiveLsb}
                              y2={upm + 24}
                              stroke="#0ea5e9"
                              strokeDasharray={`${4 / scale} ${3 / scale}`}
                              strokeWidth={1.5 / scale}
                            />
                            <rect
                              x={item.effectiveLsb - 14 / scale}
                              y={-28}
                              width={28 / scale}
                              height={18 / scale}
                              rx={3 / scale}
                              fill="#0ea5e9"
                            />
                            <text
                              x={item.effectiveLsb}
                              y={-28 + 12.5 / scale}
                              textAnchor="middle"
                              fontSize={10 / scale}
                              fontWeight="bold"
                              fill="#ffffff"
                            >
                              L
                            </text>
                          </g>
                        )}

                        {/* Advance Width Drag Handle */}
                        {item.glyph && !item.glyph.locked && (
                          <g
                            data-testid="metrics-drag-handle-advance"
                            className="cursor-ew-resize"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              interactionTokenRef.current.setActive(true);
                              dragSessionRef.current = {
                                kind: 'advance',
                                unicode: item.unicode,
                                startClientX: e.clientX,
                                startClientY: e.clientY,
                                startValue: item.advanceWidth,
                                latestValue: item.advanceWidth,
                                hasChanged: false,
                              };
                            }}
                          >
                            <line
                              x1={item.advanceWidth}
                              y1={-24}
                              x2={item.advanceWidth}
                              y2={upm + 24}
                              stroke="#10b981"
                              strokeWidth={2 / scale}
                            />
                            <rect
                              x={item.advanceWidth - 14 / scale}
                              y={upm + 8}
                              width={28 / scale}
                              height={18 / scale}
                              rx={3 / scale}
                              fill="#10b981"
                            />
                            <text
                              x={item.advanceWidth}
                              y={upm + 8 + 12.5 / scale}
                              textAnchor="middle"
                              fontSize={10 / scale}
                              fontWeight="bold"
                              fill="#ffffff"
                            >
                              W
                            </text>
                          </g>
                        )}

                        {/* Pair Kerning Handle on Left Boundary with Previous Char */}
                        {item.index > 0 && (
                          <g
                            data-testid="metrics-drag-handle-kern"
                            className="cursor-ew-resize"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              interactionTokenRef.current.setActive(true);
                              dragSessionRef.current = {
                                kind: 'kern',
                                unicode: item.unicode,
                                prevChar: layouts[item.index - 1].char,
                                currChar: item.char,
                                startClientX: e.clientX,
                                startClientY: e.clientY,
                                startValue: item.kernWithPrev,
                                latestValue: item.kernWithPrev,
                                hasChanged: false,
                              };
                            }}
                          >
                            <circle
                              cx={0}
                              cy={upm * 0.5}
                              r={9 / scale}
                              fill="#f59e0b"
                              stroke="#ffffff"
                              strokeWidth={1.5 / scale}
                            />
                            <text
                              x={0}
                              y={upm * 0.5 + 3.5 / scale}
                              textAnchor="middle"
                              fontSize={9 / scale}
                              fontWeight="bold"
                              fill="#ffffff"
                            >
                              K
                            </text>
                          </g>
                        )}
                      </g>
                    )}

                    {/* Vertical Advance Drag Handle */}
                    {isSelected && writingMode === 'vertical' && item.glyph && !item.glyph.locked && (
                      <g
                        data-testid="metrics-drag-handle-vert"
                        className="cursor-ns-resize"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          interactionTokenRef.current.setActive(true);
                          dragSessionRef.current = {
                            kind: 'vertAdvance',
                            unicode: item.unicode,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            startValue: item.vertAdvance,
                            latestValue: item.vertAdvance,
                            hasChanged: false,
                          };
                        }}
                      >
                        <line
                          x1={0}
                          y1={item.vertAdvance}
                          x2={upm}
                          y2={item.vertAdvance}
                          stroke="#10b981"
                          strokeWidth={2 / scale}
                        />
                        <rect
                          x={upm + 6}
                          y={item.vertAdvance - 9 / scale}
                          width={34 / scale}
                          height={18 / scale}
                          rx={3 / scale}
                          fill="#10b981"
                        />
                        <text
                          x={upm + 6 + 17 / scale}
                          y={item.vertAdvance + 3.5 / scale}
                          textAnchor="middle"
                          fontSize={10 / scale}
                          fontWeight="bold"
                          fill="#ffffff"
                        >
                          VH
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Inline Context Design Strip Controls for Active Glyph */}
        {activeLayout && activeLayout.glyph && !activeLayout.glyph.locked && !isPixelOnlyGlyph(activeLayout.glyph) && activeLayout.hasVector && (
          <div className={`px-3 py-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold whitespace-nowrap">
                並置調整「{activeLayout.char}」
              </span>
              <div className="flex items-center gap-1">
                <span className={`text-[11px] ${themeClasses.textMuted}`}>位置</span>
                <button
                  type="button"
                  onClick={() => applyGlyphTranslate(activeLayout.unicode, -10, 0, true)}
                  className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  title="左へ10単位移動"
                >
                  ←
                </button>
                <button
                  type="button"
                  onClick={() => applyGlyphTranslate(activeLayout.unicode, 10, 0, true)}
                  className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  title="右へ10単位移動"
                >
                  →
                </button>
                <button
                  type="button"
                  onClick={() => applyGlyphTranslate(activeLayout.unicode, 0, -10, true)}
                  className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  title="上へ10単位移動"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => applyGlyphTranslate(activeLayout.unicode, 0, 10, true)}
                  className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  title="下へ10単位移動"
                >
                  ↓
                </button>
              </div>
              <div className="flex items-center gap-1">
                <span className={`text-[11px] ${themeClasses.textMuted}`}>拡大縮小</span>
                <button
                  type="button"
                  onClick={() => applyGlyphScale(activeLayout.unicode, 0.96)}
                  className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  -4%
                </button>
                <button
                  type="button"
                  onClick={() => applyGlyphScale(activeLayout.unicode, 1.04)}
                  className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  +4%
                </button>
              </div>
              <div className="flex items-center gap-1">
                <span className={`text-[11px] ${themeClasses.textMuted}`}>太さ</span>
                <button
                  type="button"
                  onClick={() => applyGlyphWeightNudge(activeLayout.unicode, -Math.max(4, Math.round(upm * 0.008)))}
                  className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  細く
                </button>
                <button
                  type="button"
                  onClick={() => applyGlyphWeightNudge(activeLayout.unicode, Math.max(4, Math.round(upm * 0.008)))}
                  className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  太く
                </button>
              </div>
            </div>
            {onSelectGlyphForEdit && (
              <button
                type="button"
                onClick={() => {
                  onSelectGlyphForEdit(activeLayout.unicode);
                  onClose();
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${themeClasses.accentBtn}`}
              >
                <Edit3 className="w-3.5 h-3.5 shrink-0" />
                <span>キャンバスで編集</span>
              </button>
            )}
          </div>
        )}

        {/* Bottom Editable Numerical Metrics Table */}
        <div className={`rounded-xl border overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}>
          <div className="px-3 py-2 border-b border-stone-200/70 dark:border-stone-800 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold">
              <MoveHorizontal className="w-4 h-4 text-emerald-500" />
              <span>数値メトリクステーブル（{layouts.length} 文字）</span>
            </div>
            <span className={`text-[11px] font-mono ${themeClasses.textMuted}`}>
              L=LSB / W=送り幅 / K=ペアカーニング / VH=縦送り
            </span>
          </div>

          <div className="overflow-x-auto max-h-60">
            <table className="w-full text-xs font-mono tabular-nums border-collapse">
              <thead>
                <tr className={`border-b ${themeClasses.border} ${themeClasses.textMuted} text-left`}>
                  <th className="py-2 px-3">#</th>
                  <th className="py-2 px-3">文字</th>
                  <th className="py-2 px-3">コード</th>
                  <th className="py-2 px-3">LSB</th>
                  <th className="py-2 px-3">
                    {writingMode === 'vertical' ? '縦送り (VH)' : '送り幅 (Adv)'}
                  </th>
                  <th className="py-2 px-3">RSB</th>
                  <th className="py-2 px-3">ペアカーニング (前字と)</th>
                </tr>
              </thead>
              <tbody>
                {layouts.map((item) => {
                  const isRowActive = item.index === selectedIndex;
                  const missingGlyph = !item.glyph;
                  const isLockedGlyph = Boolean(item.glyph?.locked);
                  const glyphInputDisabled = missingGlyph || isLockedGlyph;
                  return (
                    <tr
                      key={`row-${item.index}-${item.unicode}`}
                      onClick={() => setSelectedIndex(item.index)}
                      className={`border-b last:border-b-0 ${themeClasses.border} cursor-pointer transition-colors ${
                        isRowActive
                          ? isLight
                            ? 'bg-emerald-50/70'
                            : 'bg-emerald-950/35'
                          : 'hover:bg-stone-500/5'
                      }`}
                    >
                      <td className={`py-1.5 px-3 ${themeClasses.textMuted}`}>{item.index + 1}</td>
                      <td className="py-1.5 px-3 font-sans font-bold text-sm">
                        {item.char}
                        {!item.hasVector && (
                          <span className="ml-1.5 text-[10px] font-mono text-amber-500">未作字</span>
                        )}
                        {isLockedGlyph && (
                          <span className="ml-1.5 text-[10px] font-mono text-rose-500">ロック</span>
                        )}
                      </td>
                      <td className={`py-1.5 px-3 ${themeClasses.textMuted}`}>
                        U+{item.unicode.toString(16).toUpperCase().padStart(4, '0')}
                      </td>
                      <td className="py-1.5 px-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="number"
                          disabled={glyphInputDisabled}
                          value={item.effectiveLsb}
                          onFocus={() => {
                            tableEditCommitKeyRef.current = null;
                          }}
                          onBlur={() => {
                            tableEditCommitKeyRef.current = null;
                          }}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (!Number.isFinite(val)) return;
                            const editKey = `lsb:${item.unicode}`;
                            const shouldRecord = tableEditCommitKeyRef.current !== editKey;
                            tableEditCommitKeyRef.current = editKey;
                            applyGlyphLsb(item.unicode, val, shouldRecord);
                          }}
                          className={`w-20 px-2 py-1 rounded border text-xs ${themeClasses.cardBg} ${themeClasses.border} disabled:opacity-40`}
                        />
                      </td>
                      <td className="py-1.5 px-3" onClick={(e) => e.stopPropagation()}>
                        {writingMode === 'vertical' ? (
                          <input
                            type="number"
                            disabled={glyphInputDisabled}
                            value={item.vertAdvance}
                            onFocus={() => {
                              tableEditCommitKeyRef.current = null;
                            }}
                            onBlur={() => {
                              tableEditCommitKeyRef.current = null;
                            }}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              if (!Number.isFinite(val)) return;
                              const editKey = `vadv:${item.unicode}`;
                              const shouldRecord = tableEditCommitKeyRef.current !== editKey;
                              tableEditCommitKeyRef.current = editKey;
                              applyGlyphVertAdvance(item.unicode, val, shouldRecord);
                            }}
                            className={`w-20 px-2 py-1 rounded border text-xs ${themeClasses.cardBg} ${themeClasses.border} disabled:opacity-40`}
                          />
                        ) : (
                          <input
                            type="number"
                            disabled={glyphInputDisabled}
                            value={item.advanceWidth}
                            onFocus={() => {
                              tableEditCommitKeyRef.current = null;
                            }}
                            onBlur={() => {
                              tableEditCommitKeyRef.current = null;
                            }}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              if (!Number.isFinite(val)) return;
                              const editKey = `adv:${item.unicode}`;
                              const shouldRecord = tableEditCommitKeyRef.current !== editKey;
                              tableEditCommitKeyRef.current = editKey;
                              applyGlyphAdvance(item.unicode, val, shouldRecord);
                            }}
                            className={`w-20 px-2 py-1 rounded border text-xs ${themeClasses.cardBg} ${themeClasses.border} disabled:opacity-40`}
                          />
                        )}
                      </td>
                      <td className="py-1.5 px-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="number"
                          disabled={glyphInputDisabled}
                          value={item.rsb}
                          onFocus={() => {
                            tableEditCommitKeyRef.current = null;
                          }}
                          onBlur={() => {
                            tableEditCommitKeyRef.current = null;
                          }}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (!Number.isFinite(val)) return;
                            const nextAdv = item.effectiveLsb + item.bbox.width + val;
                            const editKey = `rsb:${item.unicode}`;
                            const shouldRecord = tableEditCommitKeyRef.current !== editKey;
                            tableEditCommitKeyRef.current = editKey;
                            applyGlyphAdvance(item.unicode, nextAdv, shouldRecord);
                          }}
                          className={`w-20 px-2 py-1 rounded border text-xs ${themeClasses.cardBg} ${themeClasses.border} disabled:opacity-40`}
                        />
                      </td>
                      <td className="py-1.5 px-3" onClick={(e) => e.stopPropagation()}>
                        {item.index === 0 ? (
                          <span className={themeClasses.textMuted}>—</span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className={`text-[11px] ${themeClasses.textMuted}`}>
                              {layouts[item.index - 1].char}+{item.char}
                            </span>
                            <input
                              type="number"
                              value={item.kernWithPrev}
                              onFocus={() => {
                                tableEditCommitKeyRef.current = null;
                              }}
                              onBlur={() => {
                                tableEditCommitKeyRef.current = null;
                              }}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (!Number.isFinite(val)) return;
                                const editKey = `kern:${layouts[item.index - 1].unicode}:${item.unicode}`;
                                const shouldRecord = tableEditCommitKeyRef.current !== editKey;
                                tableEditCommitKeyRef.current = editKey;
                                applyPairKerning(
                                  layouts[item.index - 1].char,
                                  item.char,
                                  val,
                                  shouldRecord
                                );
                              }}
                              className={`w-20 px-2 py-1 rounded border text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
                            />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </ModalShell>
  );
};
