import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import type { FontProject, GlyphData, PathContour } from '../../types';
import { DEFAULT_UPM, resolveBaselineY, type MultiAxisConfigItem } from '../../utils/font';
import { isEffectivePixelFontProject, resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import { useIsTopModal } from '../modals/ModalStackFrame';
import type { WeightPreset, WeightPresetKey, WeightScope } from './weightPresets';
import type { ExternalMasterSlot } from './MultiAxisVariableTab';
import type { PendingNewWeightProject } from './weightApplyActions';

interface UseWeightInterpolationStateParams {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  selectedUnicode: number;
  activeIvsKey?: string | null;
  initialTab?: 'family' | 'master' | 'varfont';
}

export function useWeightInterpolationState({
  isOpen,
  onClose,
  project,
  selectedUnicode,
  activeIvsKey,
  initialTab,
}: UseWeightInterpolationStateParams) {
  const upm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : DEFAULT_UPM;
  const emScale = upm / 1000;
  const baselineY = resolveBaselineY(project.metadata?.ascender, upm);

  // Mode: 'family', 'master', or 'varfont'
  const [activeTab, setActiveTab] = useState<'family' | 'master' | 'varfont'>(initialTab ?? 'family');
  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);
  const [varFontAxes, setVarFontAxes] = useState<MultiAxisConfigItem[]>([
    { tag: 'wght', enabled: true, minValue: 300, defaultValue: 400, maxValue: 700, weightDelta: 65 },
    { tag: 'wdth', enabled: true, minValue: 75, defaultValue: 100, maxValue: 125 },
    { tag: 'slnt', enabled: false, minValue: -12, defaultValue: 0, maxValue: 0 },
    { tag: 'opsz', enabled: false, minValue: 8, defaultValue: 14, maxValue: 36 },
  ]);
  const [varMasterProjects, setVarMasterProjects] = useState<
    Partial<Record<ExternalMasterSlot, FontProject>>
  >({});
  const [isExportingMultiVf, setIsExportingMultiVf] = useState(false);

  // Family settings
  const [, setSelectedPreset] = useState<WeightPresetKey>('bold');
  const [weightDelta, setWeightDelta] = useState<number>(70);
  const [scope, setScope] = useState<WeightScope>('all');
  const [showOriginalOverlay, setShowOriginalOverlay] = useState<boolean>(true);
  const [previewSampleText, setPreviewSampleText] = useState<string>('永青木あいうABC123');
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const [zipProgress, setZipProgress] = useState<{
    current: number;
    total: number;
    label: string;
    percent: number;
    stage: string;
  } | null>(null);
  const isPixelProject = useMemo(() => isEffectivePixelFontProject(project), [project]);
  const [zipMergeOverlaps, setZipMergeOverlaps] = useState<boolean>(() => !isPixelProject);
  const [zipBalanceSideBearings, setZipBalanceSideBearings] = useState<boolean>(() => !isPixelProject);
  const [zipExportFormat, setZipExportFormat] = useState<'otf' | 'ttf'>('otf');
  const [adjustAdvanceWidth, setAdjustAdvanceWidth] = useState<boolean>(false);
  const [pendingNewProject, setPendingNewProject] = useState<PendingNewWeightProject | null>(null);
  const [previewUnicode, setPreviewUnicode] = useState<number>(selectedUnicode);
  const [useProportionalSampleWidth, setUseProportionalSampleWidth] = useState<boolean>(false);
  const [masterSearchQuery, setMasterSearchQuery] = useState<string>('');
  const [showAllMasterThumbs, setShowAllMasterThumbs] = useState<boolean>(false);
  const [thumbAssignTarget, setThumbAssignTarget] = useState<'A' | 'B'>('B');
  const [includePixelGlyphs, setIncludePixelGlyphs] = useState<boolean>(true);
  const [isExportingVariableFont, setIsExportingVariableFont] = useState(false);
  const abortZipRef = useRef<boolean>(false);
  const zipAbortControllerRef = useRef<AbortController | null>(null);
  const vfAbortControllerRef = useRef<AbortController | null>(null);

  // Fullscreen mode state
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const scaledWeightDelta = weightDelta * emScale;

  // Helper to resolve vector contours for any glyph (including pixelData-only glyphs)
  const resolveGlyphContours = useCallback(
    (g?: GlyphData | null): PathContour[] =>
      resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings),
    [project.metadata, project.pixelFontSettings]
  );

  const allGlyphs = useMemo(
    () => Object.values(project.glyphs || {}) as GlyphData[],
    [project.glyphs]
  );

  const nonEmptyGlyphs = useMemo(
    () => allGlyphs.filter((g) => g && resolveGlyphContours(g).length > 0),
    [allGlyphs, resolveGlyphContours]
  );

  const nonEmptyGlyphsRef = useRef<GlyphData[]>(nonEmptyGlyphs);
  nonEmptyGlyphsRef.current = nonEmptyGlyphs;

  // Master interpolation settings
  const [masterAUnicode, setMasterAUnicode] = useState<number>(selectedUnicode);
  const [masterBUnicode, setMasterBUnicode] = useState<number>(() => {
    const other = nonEmptyGlyphs.find((g) => g.unicode !== selectedUnicode);
    return other ? other.unicode : selectedUnicode;
  });
  const [interpFactor, setInterpFactor] = useState<number>(0.5); // 0.0 to 1.0

  const wasOpenRef = useRef<boolean>(false);
  const lastSelectedUnicodeRef = useRef<number>(selectedUnicode);
  const lastProjectIdRef = useRef<string>(project.id);

  useEffect(() => {
    const projectChanged = lastProjectIdRef.current !== project.id;
    if (projectChanged) {
      lastProjectIdRef.current = project.id;
      setVarMasterProjects({});
      setPendingNewProject(null);
    }
    if (!isOpen) {
      wasOpenRef.current = false;
      abortZipRef.current = true;
      zipAbortControllerRef.current?.abort();
      zipAbortControllerRef.current = null;
      vfAbortControllerRef.current?.abort();
      vfAbortControllerRef.current = null;
      setPendingNewProject(null);
      return;
    }
    const justOpened = !wasOpenRef.current;
    if (justOpened || projectChanged) {
      setZipMergeOverlaps(!isPixelProject);
      setZipBalanceSideBearings(!isPixelProject);
    }
    if (justOpened || projectChanged || lastSelectedUnicodeRef.current !== selectedUnicode) {
      setPreviewUnicode(selectedUnicode);
      setMasterAUnicode(selectedUnicode);
      const other = nonEmptyGlyphsRef.current.find((g) => g.unicode !== selectedUnicode);
      setMasterBUnicode(other ? other.unicode : selectedUnicode);
      lastSelectedUnicodeRef.current = selectedUnicode;
      wasOpenRef.current = true;
    }
  }, [isOpen, selectedUnicode, isPixelProject, project.id]);

  useEffect(() => {
    return () => {
      abortZipRef.current = true;
      zipAbortControllerRef.current?.abort();
      zipAbortControllerRef.current = null;
      vfAbortControllerRef.current?.abort();
      vfAbortControllerRef.current = null;
    };
  }, []);

  const isTopModal = useIsTopModal();

  // Keyboard shortcut listener: Escape and F
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if (e.key === 'Escape') {
        if (e.repeat) return;
        e.preventDefault();
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      } else if ((e.key === 'f' || e.key === 'F') && !isInput && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, isFullscreen, onClose]);

  // Active apply-target glyph (follows selectedUnicode, not preview chip switcher)
  const selectedGlyph = useMemo(() => {
    return project.glyphs[selectedUnicode] || null;
  }, [project.glyphs, selectedUnicode]);

  const activeIvsVariant = useMemo(
    () => (activeIvsKey && project.ivsVariants?.[activeIvsKey]) || null,
    [activeIvsKey, project.ivsVariants]
  );

  // Handle Preset Change
  const handlePresetSelect = (preset: WeightPreset) => {
    setSelectedPreset(preset.key);
    setWeightDelta(preset.delta);
  };

  return {
    upm,
    emScale,
    baselineY,
    activeTab,
    setActiveTab,
    varFontAxes,
    setVarFontAxes,
    varMasterProjects,
    setVarMasterProjects,
    isExportingMultiVf,
    setIsExportingMultiVf,
    setSelectedPreset,
    weightDelta,
    setWeightDelta,
    scope,
    setScope,
    showOriginalOverlay,
    setShowOriginalOverlay,
    previewSampleText,
    setPreviewSampleText,
    isExportingZip,
    setIsExportingZip,
    zipProgress,
    setZipProgress,
    isPixelProject,
    zipMergeOverlaps,
    setZipMergeOverlaps,
    zipBalanceSideBearings,
    setZipBalanceSideBearings,
    zipExportFormat,
    setZipExportFormat,
    adjustAdvanceWidth,
    setAdjustAdvanceWidth,
    pendingNewProject,
    setPendingNewProject,
    previewUnicode,
    setPreviewUnicode,
    useProportionalSampleWidth,
    setUseProportionalSampleWidth,
    masterSearchQuery,
    setMasterSearchQuery,
    showAllMasterThumbs,
    setShowAllMasterThumbs,
    thumbAssignTarget,
    setThumbAssignTarget,
    includePixelGlyphs,
    setIncludePixelGlyphs,
    isExportingVariableFont,
    setIsExportingVariableFont,
    abortZipRef,
    zipAbortControllerRef,
    vfAbortControllerRef,
    isFullscreen,
    setIsFullscreen,
    scaledWeightDelta,
    resolveGlyphContours,
    allGlyphs,
    nonEmptyGlyphs,
    masterAUnicode,
    setMasterAUnicode,
    masterBUnicode,
    setMasterBUnicode,
    interpFactor,
    setInterpFactor,
    selectedGlyph,
    activeIvsVariant,
    handlePresetSelect,
  };
}
