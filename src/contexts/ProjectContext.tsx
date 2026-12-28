import React, { createContext, useContext, useState, useCallback, useMemo, useRef, useEffect } from 'react';
import {
  FontProject,
  GlyphData,
  IvsGlyphVariant,
  PathContour,
  ToolMode,
  parseIvsVariantKey,
} from '../types';
import type {
  ContourUpdateOptions,
  ProjectContextType,
  ProjectHistoryContextType,
  ProjectSelectionContextType,
  PropagateComponentUpdatesSummary,
  VerticalMetricsPatch,
} from './projectContextTypes';
export type {
  ContourUpdateOptions,
  ProjectContextType,
  ProjectHistoryContextType,
  ProjectSelectionContextType,
  PropagateComponentUpdatesSummary,
  VerticalMetricsPatch,
};
import { useUndoRedo } from '../hooks/useUndoRedo';
import { useGlyphActions } from '../hooks/useGlyphActions';
import {
  getPrevGlyphNav,
  getNextGlyphNav,
  getPrevUncompletedGlyphNav,
  getNextUncompletedGlyphNav,
} from '../utils/navigationHelper';
import { useUserPreferences } from './UserPreferencesContext';
import { useProjectPropagation } from './useProjectPropagation';
import { useProjectGlyphMutations } from './useProjectGlyphMutations';
import { useProjectQuickSaveExport } from './useProjectQuickSaveExport';

const ProjectSelectionContext = createContext<ProjectSelectionContextType | null>(null);
const ProjectHistoryContext = createContext<ProjectHistoryContextType | null>(null);
const ProjectContext = createContext<ProjectContextType | null>(null);

interface ProjectProviderProps {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  projectRef: React.MutableRefObject<FontProject>;
  saveProjectToIndexedDbWhenIdle: (p: FontProject) => Promise<boolean>;
  showToast: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  setToolMode?: (mode: ToolMode) => void;
  restoreFailed?: boolean;
  children: React.ReactNode;
}

const EMPTY_CONTOURS: PathContour[] = [];
const NOOP_SET_TOOL_MODE = (_mode: ToolMode) => {};

export function ProjectProvider({
  project,
  setProject,
  projectRef,
  saveProjectToIndexedDbWhenIdle,
  showToast,
  setToolMode = NOOP_SET_TOOL_MODE,
  restoreFailed = false,
  children,
}: ProjectProviderProps) {
  const restoreFailedRef = useRef(restoreFailed);
  restoreFailedRef.current = restoreFailed;
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const notifyToast = useCallback(
    (text: string, type?: 'success' | 'info' | 'warning' | 'error') => {
      showToastRef.current(text, type);
    },
    []
  );
  const { preferences } = useUserPreferences();
  const [selectedUnicode, setSelectedUnicode] = useState<number>(12354); // 'あ' (U+3042)
  const [activeIvsKey, setActiveIvsKey] = useState<string | null>(null);

  const activeIvsVariant: IvsGlyphVariant | null = useMemo(() => {
    if (!activeIvsKey) return null;
    return project.ivsVariants?.[activeIvsKey] ?? null;
  }, [activeIvsKey, project.ivsVariants]);

  const effectiveActiveIvsKey = activeIvsVariant ? activeIvsKey : null;

  useEffect(() => {
    if (activeIvsKey && !project.ivsVariants?.[activeIvsKey]) {
      setActiveIvsKey(null);
    }
  }, [activeIvsKey, project.ivsVariants]);

  const selectedChar = useMemo(() => {
    if (activeIvsVariant?.glyph?.char) return activeIvsVariant.glyph.char;
    const fromGlyph = project.glyphs[selectedUnicode]?.char;
    if (fromGlyph) return fromGlyph;
    try {
      return selectedUnicode > 0 ? String.fromCodePoint(selectedUnicode) : '';
    } catch {
      return '';
    }
  }, [activeIvsVariant, project.glyphs, selectedUnicode]);

  const flushPendingGlyphPropagationRef = useRef<() => void>(() => {});
  const setSelectedChar = useCallback((char: string) => {
    const unicode = char.codePointAt(0);
    if (unicode === undefined) return;
    flushPendingGlyphPropagationRef.current();
    setActiveIvsKey(null);
    setSelectedUnicode(unicode);
  }, []);

  const currentGlyph: GlyphData = useMemo(() => {
    if (activeIvsVariant?.glyph) {
      return activeIvsVariant.glyph;
    }
    return (
      project.glyphs[selectedUnicode] || {
        unicode: selectedUnicode,
        char: selectedChar,
        name: `uni${selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}`,
        advanceWidth: project.metadata?.unitsPerEm || 1000,
        lsb: 50,
        contours: EMPTY_CONTOURS,
        modified: false,
      }
    );
  }, [activeIvsVariant, project.glyphs, project.metadata?.unitsPerEm, selectedUnicode, selectedChar]);

  const currentGlyphRef = useRef<GlyphData>(currentGlyph);
  currentGlyphRef.current = currentGlyph;

  const {
    undoStack,
    redoStack,
    setUndoStack,
    commitHistory,
    commitBatchHistory,
    commitAtomicBatch,
    commitProjectHistory,
    discardLastHistoryEntry,
    clearHistory,
    handleUndo,
    handleRedo,
    canUndo,
    canRedo,
  } = useUndoRedo({
    projectRef,
    currentGlyphRef,
    selectedUnicode,
    selectedChar,
    activeIvsKey: effectiveActiveIvsKey,
    setSelectedUnicode,
    setProject,
    maxHistoryGlyphs: preferences.maxHistoryGlyphs,
    maxHistoryBytes: preferences.maxHistoryBytesMb * 1024 * 1024,
    maxProjectHistoryEntries: preferences.maxProjectHistoryEntries,
    onShowToast: notifyToast,
  });

  const {
    propagateComponentUpdates,
    flushPendingGlyphPropagation,
    scheduleParentGlyphPropagation,
    clearPendingGlyphPropagation,
  } = useProjectPropagation({
    projectRef,
    setProject,
    effectiveActiveIvsKey,
    commitAtomicBatch,
    showToast: notifyToast,
  });
  flushPendingGlyphPropagationRef.current = flushPendingGlyphPropagation;

  const prevProjectIdRef = useRef(project.id);
  useEffect(() => {
    if (prevProjectIdRef.current !== project.id) {
      prevProjectIdRef.current = project.id;
      clearPendingGlyphPropagation();
      setActiveIvsKey(null);
      clearHistory();
    }
  }, [project.id, clearHistory, clearPendingGlyphPropagation]);

  const handleSelectGlyph = useCallback((unicode: number, _char?: string) => {
    flushPendingGlyphPropagation();
    setActiveIvsKey(null);
    setSelectedUnicode(unicode);
  }, [flushPendingGlyphPropagation]);

  const handleSelectIvsVariant = useCallback(
    (ivsKey: string | null) => {
      flushPendingGlyphPropagation();
      if (!ivsKey) {
        setActiveIvsKey(null);
        return;
      }
      const variant = projectRef.current.ivsVariants?.[ivsKey];
      const baseUnicode = variant?.baseUnicode ?? parseIvsVariantKey(ivsKey)?.baseUnicode;
      if (!baseUnicode) {
        setActiveIvsKey(null);
        return;
      }
      setSelectedUnicode(baseUnicode);
      setActiveIvsKey(ivsKey);
    },
    [projectRef, flushPendingGlyphPropagation]
  );

  const handleSelectPrevGlyph = useCallback(() => {
    const prev = getPrevGlyphNav(selectedUnicode);
    handleSelectGlyph(prev.unicode, prev.char);
  }, [selectedUnicode, handleSelectGlyph]);

  const handleSelectNextGlyph = useCallback(() => {
    const next = getNextGlyphNav(selectedUnicode);
    handleSelectGlyph(next.unicode, next.char);
  }, [selectedUnicode, handleSelectGlyph]);

  const handleSelectPrevUncompletedGlyph = useCallback(() => {
    const prev = getPrevUncompletedGlyphNav(selectedUnicode, projectRef.current.glyphs || {});
    if (prev) {
      handleSelectGlyph(prev.unicode, prev.char);
      notifyToast(`前の未作成文字「${prev.char}」へジャンプしました`, 'info');
    } else {
      notifyToast('前の未作成グリフはありません（すべて作図完了しています）', 'success');
    }
  }, [selectedUnicode, projectRef, handleSelectGlyph, notifyToast]);

  const handleSelectNextUncompletedGlyph = useCallback(() => {
    const next = getNextUncompletedGlyphNav(selectedUnicode, projectRef.current.glyphs || {});
    if (next) {
      handleSelectGlyph(next.unicode, next.char);
      notifyToast(`次の未作成文字「${next.char}」へジャンプしました`, 'info');
    } else {
      notifyToast('次の未作成グリフはありません（すべて作図完了！）', 'success');
    }
  }, [selectedUnicode, projectRef, handleSelectGlyph, notifyToast]);

  const {
    isGlyphLocked,
    handleToggleLockGlyph,
    handleUpdateContours,
    handleUpdateAdvanceWidth,
    handleUpdateLsb,
    handleUpdateContoursAndLsb,
    handleUpdateVerticalMetrics,
    handleUpdateAnchors,
    handleUpdateDraftLayers,
    handleUpdateGlyphMeta,
  } = useProjectGlyphMutations({
    project,
    setProject,
    projectRef,
    currentGlyphRef,
    selectedUnicode,
    selectedChar,
    effectiveActiveIvsKey,
    activeIvsVariant,
    commitHistory,
    scheduleParentGlyphPropagation,
    showToast: notifyToast,
  });

  const {
    handleQuickSaveCurrentGlyph,
    handleExportCurrentGlyphJson,
  } = useProjectQuickSaveExport({
    projectRef,
    selectedUnicode,
    selectedChar,
    effectiveActiveIvsKey,
    restoreFailedRef,
    saveProjectToIndexedDbWhenIdle,
    showToast: notifyToast,
  });

  const glyphActions = useGlyphActions({
    project,
    projectRef,
    setProject,
    selectedUnicode,
    selectedChar,
    setSelectedUnicode,
    setSelectedChar,
    onSelectGlyph: handleSelectGlyph,
    activeIvsKey: effectiveActiveIvsKey,
    activeIvsVariant,
    currentGlyph,
    currentGlyphRef,
    commitHistory,
    commitBatchHistory,
    setUndoStack,
    setToolMode,
    onShowToast: notifyToast,
    handleUpdateContours,
  });

  const prevProjectIdForClipboardRef = useRef(project.id);
  useEffect(() => {
    if (prevProjectIdForClipboardRef.current !== project.id) {
      prevProjectIdForClipboardRef.current = project.id;
      glyphActions.setClipboardContours(null);
    }
  }, [project.id, glyphActions]);

  const selectionValue = useMemo<ProjectSelectionContextType>(
    () => ({
      selectedUnicode,
      setSelectedUnicode,
      selectedChar,
      setSelectedChar,
      activeIvsKey: effectiveActiveIvsKey,
      activeIvsVariant,
      handleSelectIvsVariant,
      handleSelectGlyph,
      handleSelectPrevGlyph,
      handleSelectNextGlyph,
      handleSelectPrevUncompletedGlyph,
      handleSelectNextUncompletedGlyph,
    }),
    [
      selectedUnicode,
      setSelectedUnicode,
      selectedChar,
      setSelectedChar,
      effectiveActiveIvsKey,
      activeIvsVariant,
      handleSelectIvsVariant,
      handleSelectGlyph,
      handleSelectPrevGlyph,
      handleSelectNextGlyph,
      handleSelectPrevUncompletedGlyph,
      handleSelectNextUncompletedGlyph,
    ]
  );

  const historyValue = useMemo<ProjectHistoryContextType>(
    () => ({
      undoStack,
      redoStack,
      setUndoStack,
      canUndo,
      canRedo,
      handleUndo,
      handleRedo,
      commitHistory,
      commitBatchHistory,
      commitAtomicBatch,
      clearHistory,
      commitProjectHistory,
      discardLastHistoryEntry,
    }),
    [
      undoStack,
      redoStack,
      setUndoStack,
      canUndo,
      canRedo,
      handleUndo,
      handleRedo,
      commitHistory,
      commitBatchHistory,
      commitAtomicBatch,
      clearHistory,
      commitProjectHistory,
      discardLastHistoryEntry,
    ]
  );

  const value = useMemo<ProjectContextType>(
    () => ({
      project,
      setProject,
      projectRef,
      ...selectionValue,
      currentGlyph,
      handleUpdateContours,
      handleUpdateAdvanceWidth,
      handleUpdateLsb,
      handleUpdateContoursAndLsb,
      handleUpdateVerticalMetrics,
      handleUpdateAnchors,
      handleUpdateDraftLayers,
      handleUpdateGlyphMeta,
      handleToggleLockGlyph,
      isGlyphLocked,
      ...historyValue,
      clipboardContours: glyphActions.clipboardContours,
      clipboardKind: glyphActions.clipboardKind,
      hasClipboard: glyphActions.clipboard !== null,
      setClipboardContours: glyphActions.setClipboardContours,
      handleQuickSaveCurrentGlyph,
      handleExportCurrentGlyphJson,
      handleSimplifyCurrentGlyph: glyphActions.handleSimplifyCurrentGlyph,
      handleAutoSpaceCurrentGlyph: glyphActions.handleAutoSpaceCurrentGlyph,
      handleClearGlyph: glyphActions.handleClearGlyph,
      handleOptimizeGlyph: glyphActions.handleOptimizeGlyph,
      handleCopyGlyph: glyphActions.handleCopyGlyph,
      handlePasteGlyph: glyphActions.handlePasteGlyph,
      handleCopySelectedContours: glyphActions.handleCopySelectedContours,
      handlePasteClipboardContours: glyphActions.handlePasteClipboardContours,
      handleDuplicateAsSmallKana: glyphActions.handleDuplicateAsSmallKana,
      handleGenerateDakutenTarget: glyphActions.handleGenerateDakutenTarget,
      handleCopyFromChar: glyphActions.handleCopyFromChar,
      handleInsertRadical: glyphActions.handleInsertRadical,
      handleBatchInsertRadical: glyphActions.handleBatchInsertRadical,
      propagateComponentUpdates,
    }),
    [
      project,
      setProject,
      projectRef,
      selectionValue,
      currentGlyph,
      handleUpdateContours,
      handleUpdateAdvanceWidth,
      handleUpdateLsb,
      handleUpdateContoursAndLsb,
      handleUpdateVerticalMetrics,
      handleUpdateAnchors,
      handleUpdateDraftLayers,
      handleUpdateGlyphMeta,
      handleToggleLockGlyph,
      isGlyphLocked,
      historyValue,
      handleQuickSaveCurrentGlyph,
      handleExportCurrentGlyphJson,
      glyphActions,
      propagateComponentUpdates,
    ]
  );

  return (
    <ProjectSelectionContext.Provider value={selectionValue}>
      <ProjectHistoryContext.Provider value={historyValue}>
        <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>
      </ProjectHistoryContext.Provider>
    </ProjectSelectionContext.Provider>
  );
}

/** Subscribe only to active glyph / IVS selection and navigation handlers. */
export function useProjectSelection(): ProjectSelectionContextType {
  const ctx = useContext(ProjectSelectionContext);
  if (!ctx) {
    throw new Error('useProjectSelection must be used within a ProjectProvider');
  }
  return ctx;
}

/** Subscribe only to Undo / Redo state and history commit helpers. */
export function useProjectHistory(): ProjectHistoryContextType {
  const ctx = useContext(ProjectHistoryContext);
  if (!ctx) {
    throw new Error('useProjectHistory must be used within a ProjectProvider');
  }
  return ctx;
}

export function useProjectContext() {
  const ctx = useContext(ProjectContext);
  if (!ctx) {
    throw new Error('useProjectContext must be used within a ProjectProvider');
  }
  return ctx;
}
