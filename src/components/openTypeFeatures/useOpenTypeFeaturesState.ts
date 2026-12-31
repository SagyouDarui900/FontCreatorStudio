import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FontProject,
  OpenTypeFeaturesConfig,
} from '../../types';
import { buildDefaultOpenTypeFeaturesConfig } from './openTypePresets';
import { resolveBaselineY } from '../../utils/font/constants';
import { isGlyphCompleted } from '../../utils/glyphCompletion';
import { OpenTypeTab } from './types';
import { useIsTopModal } from '../modals/ModalStackFrame';
import { useOpenTypeRuleActions } from './useOpenTypeRuleActions';
import { useOpenTypeAnchorActions } from './useOpenTypeAnchorActions';

interface UseOpenTypeFeaturesStateParams {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  isOpen: boolean;
  onClose: () => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  commitProjectHistory?: () => void;
  commitHistory?: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onClearMetricsStale?: () => void;
  /** Fullscreen state (M-11): Escape exits fullscreen first instead of closing. */
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

export function useOpenTypeFeaturesState({
  project,
  setProject,
  isOpen,
  onClose,
  onShowToast,
  commitProjectHistory,
  commitHistory,
  commitBatchHistory,
  commitAtomicBatch,
  onClearMetricsStale,
  isFullscreen = false,
  onToggleFullscreen,
}: UseOpenTypeFeaturesStateParams) {
  const [activeTab, setActiveTab] = useState<OpenTypeTab>('vert');
  const [opticalSideBearingPercent, setOpticalSideBearingPercent] = useState<number>(
    project.openTypeFeatures?.palt?.opticalSideBearingPercent ?? 5
  );

  // Interactive Live Preview State
  const [previewText, setPreviewText] = useState(
    '「こんにちは、世界！」ーフォントテスト。\noffice & flight & staff'
  );
  const [previewWritingMode, setPreviewWritingMode] = useState<'vertical-rl' | 'horizontal-tb'>(
    'vertical-rl'
  );
  const [previewUsePalt, setPreviewUsePalt] = useState(true);

  // Resync optical margin percent whenever modal opens or project palt config changes
  useEffect(() => {
    if (!isOpen) return;
    setOpticalSideBearingPercent(project.openTypeFeatures?.palt?.opticalSideBearingPercent ?? 5);
  }, [isOpen, project.id, project.openTypeFeatures?.palt?.opticalSideBearingPercent]);

  const isTopModal = useIsTopModal();

  // Close on Escape (exits fullscreen first, like WeightInterpolationModal);
  // 'F' toggles fullscreen. Both mirror the Weight modal's key handling.
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isFullscreen) {
          onToggleFullscreen?.();
        } else {
          onClose();
        }
      } else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const activeTag = document.activeElement?.tagName.toLowerCase();
        if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return;
        e.preventDefault();
        onToggleFullscreen?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, onClose, isFullscreen, onToggleFullscreen]);

  const existingUnicodes = useMemo(() => {
    const completed = new Set<number>();
    for (const [key, glyph] of Object.entries(project.glyphs || {})) {
      if (isGlyphCompleted(glyph)) {
        completed.add(Number(key));
      }
    }
    return completed;
  }, [project.glyphs]);

  const mergeEffectiveFeatures = useCallback(
    (source: FontProject): OpenTypeFeaturesConfig => {
      const defaults = buildDefaultOpenTypeFeaturesConfig(
        source.metadata.unitsPerEm || 1000,
        resolveBaselineY(source.metadata.ascender, source.metadata.unitsPerEm || 1000)
      );
      const raw = source.openTypeFeatures;
      if (!raw) return defaults;
      return {
        ...defaults,
        ...raw,
        verticalWriting: {
          ...defaults.verticalWriting,
          ...(raw.verticalWriting || {}),
          substitutions:
            raw.verticalWriting?.substitutions ?? defaults.verticalWriting.substitutions,
        },
        ligatures: raw.ligatures ?? defaults.ligatures,
        contextualAlternates: raw.contextualAlternates ?? [],
        stylisticSets: raw.stylisticSets ?? [],
      };
    },
    []
  );

  const config: OpenTypeFeaturesConfig = useMemo(
    () => mergeEffectiveFeatures(project),
    [mergeEffectiveFeatures, project]
  );

  const updateFeatures = useCallback(
    (updater: (current: OpenTypeFeaturesConfig) => OpenTypeFeaturesConfig) => {
      // OpenType config is project-level data: register it in the
      // project history before applying so Ctrl+Z can restore it.
      commitProjectHistory?.();
      setProject((prev) => ({
        ...prev,
        openTypeFeatures: updater(mergeEffectiveFeatures(prev)),
        updatedAt: Date.now(),
      }));
    },
    [setProject, commitProjectHistory, mergeEffectiveFeatures]
  );

  const togglePreviewWritingMode = useCallback(() => {
    setPreviewWritingMode((prev) => (prev === 'vertical-rl' ? 'horizontal-tb' : 'vertical-rl'));
  }, []);

  const togglePreviewPalt = useCallback(() => {
    setPreviewUsePalt((prev) => !prev);
  }, []);

  const ruleActions = useOpenTypeRuleActions({
    project,
    setProject,
    config,
    existingUnicodes,
    opticalSideBearingPercent,
    mergeEffectiveFeatures,
    updateFeatures,
    onShowToast,
    commitProjectHistory,
    onClearMetricsStale,
  });

  const anchorActions = useOpenTypeAnchorActions({
    project,
    setProject,
    onShowToast,
    commitHistory,
    commitBatchHistory,
    commitAtomicBatch,
  });

  return {
    activeTab,
    setActiveTab,
    config,
    existingUnicodes,
    opticalSideBearingPercent,
    setOpticalSideBearingPercent,
    previewText,
    setPreviewText,
    previewWritingMode,
    togglePreviewWritingMode,
    previewUsePalt,
    togglePreviewPalt,
    ...ruleActions,
    ...anchorActions,
  };
}
