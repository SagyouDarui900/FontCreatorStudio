import React, { createContext, useContext, useState, useCallback, useMemo, useRef, useEffect } from 'react';
import {
  DraftLayer,
  FontProject,
  GlyphAnchor,
  GlyphColorLabel,
  GlyphComponentRef,
  GlyphData,
  GlyphStatus,
  IvsGlyphVariant,
  PathContour,
  RadicalLinkSource,
  ToolMode,
  parseIvsVariantKey,
} from '../types';
import { useUndoRedo } from '../hooks/useUndoRedo';
import { useGlyphActions } from '../hooks/useGlyphActions';
import {
  estimateProjectStorageBytes,
  LOCAL_STORAGE_SAFE_JSON_BYTES,
  withProjectDirtyHint,
} from '../hooks/useProjectStorage';
import {
  COMPONENT_SOURCE_UPDATED_EVENT,
  ComponentSourceUpdatedDetail,
  detachModifiedComponentRefs,
  findDependentGlyphSummary,
  propagateComponentRefUpdates,
} from '../utils/componentRefs';
import {
  getPrevGlyphNav,
  getNextGlyphNav,
  getPrevUncompletedGlyphNav,
  getNextUncompletedGlyphNav,
} from '../utils/navigationHelper';
import { countFilledPixelGlyphs } from '../utils/glyphCompletion';
import {
  setLastAutoSaveTimestamp,
  exportGlyphJsonFile,
  LOCAL_STORAGE_PROJECT_KEY,
} from '../utils/storageManager';
import { useUserPreferences } from './UserPreferencesContext';

const LOCAL_STORAGE_KEY = LOCAL_STORAGE_PROJECT_KEY;

export interface ContourUpdateOptions {
  skipHistory?: boolean;
  preserveComponentRefs?: boolean;
  componentRefs?: GlyphComponentRef[];
}

export interface VerticalMetricsPatch {
  vertAdvanceHeight?: number;
  vertTopSideBearing?: number;
  vertOriginY?: number;
}

export interface PropagateComponentUpdatesSummary {
  updatedCount: number;
  lockedSkippedCount: number;
}

export interface ProjectContextType {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  projectRef: React.MutableRefObject<FontProject>;
  selectedUnicode: number;
  setSelectedUnicode: (unicode: number) => void;
  selectedChar: string;
  setSelectedChar: (char: string) => void;
  activeIvsKey: string | null;
  activeIvsVariant: IvsGlyphVariant | null;
  handleSelectIvsVariant: (ivsKey: string | null) => void;
  currentGlyph: GlyphData;
  handleSelectGlyph: (unicode: number, char?: string) => void;
  handleSelectPrevGlyph: () => void;
  handleSelectNextGlyph: () => void;
  handleSelectPrevUncompletedGlyph: () => void;
  handleSelectNextUncompletedGlyph: () => void;
  handleUpdateContours: (newContours: PathContour[], options?: ContourUpdateOptions) => void;
  handleUpdateAdvanceWidth: (val: number, options?: { skipHistory?: boolean }) => void;
  handleUpdateLsb: (val: number, options?: { skipHistory?: boolean }) => void;
  /** Update contours and lsb together in one setProject (and one history commit). */
  handleUpdateContoursAndLsb: (
    newContours: PathContour[],
    newLsb: number,
    options?: ContourUpdateOptions
  ) => void;
  handleUpdateVerticalMetrics: (
    patch: VerticalMetricsPatch,
    options?: { skipHistory?: boolean }
  ) => void;
  handleUpdateAnchors: (
    anchors: GlyphAnchor[],
    options?: { skipHistory?: boolean }
  ) => void;
  handleUpdateDraftLayers: (
    draftLayers: DraftLayer[],
    options?: { skipHistory?: boolean }
  ) => void;
  handleUpdateGlyphMeta: (
    patch: { status?: GlyphStatus; colorLabel?: GlyphColorLabel | null; notes?: string; tags?: string[] },
    options?: { skipHistory?: boolean }
  ) => void;
  handleToggleLockGlyph: () => void;
  isGlyphLocked: boolean;
  undoStack: GlyphData[];
  redoStack: GlyphData[];
  setUndoStack: React.Dispatch<React.SetStateAction<GlyphData[]>>;
  canUndo: boolean;
  canRedo: boolean;
  handleUndo: () => void;
  handleRedo: () => void;
  commitHistory: (targetUnicode?: number) => void;
  commitBatchHistory: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitAtomicBatch: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  commitProjectHistory: () => void;
  discardLastHistoryEntry: (expectedContours?: PathContour[], targetUnicode?: number) => boolean;
  clearHistory: () => void;
  clipboardContours: PathContour[] | null;
  clipboardKind: 'glyph' | 'contours' | null;
  /** True when the clipboard holds anything (contours or pixel data). */
  hasClipboard: boolean;
  setClipboardContours: React.Dispatch<React.SetStateAction<PathContour[] | null>>;
  handleQuickSaveCurrentGlyph: () => void;
  /** Download the current glyph as a single-glyph JSON file (toolbar button). */
  handleExportCurrentGlyphJson: () => void;

  // Glyph actions
  handleSimplifyCurrentGlyph: (level?: 'mild' | 'normal' | 'strong') => void;
  handleAutoSpaceCurrentGlyph: (preset?: any, options?: { marginScale?: number }) => void;
  handleClearGlyph: (unicode: number) => void;
  handleOptimizeGlyph: (unicode: number) => void;
  handleCopyGlyph: (unicode: number) => void;
  handlePasteGlyph: (unicode: number) => void;
  handleCopySelectedContours: (contourIds: string[]) => void;
  handlePasteClipboardContours: () => void;
  handleDuplicateAsSmallKana: (sourceUnicode: number) => void;
  handleGenerateDakutenTarget: (targetChar: string, isHandakuten?: boolean, sourceChar?: string) => void;
  handleCopyFromChar: (sourceChar: string) => void;
  handleInsertRadical: (radicalContours: PathContour[], linkSource?: RadicalLinkSource) => void;
  handleBatchInsertRadical: (radicalContours: PathContour[], targetChars: string[]) => void;
  propagateComponentUpdates: (
    sourceType: 'customPart' | 'glyph',
    sourceId: string,
    updatedSourceContours: PathContour[],
    sourceLabel?: string
  ) => PropagateComponentUpdatesSummary;
}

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

  // selectedChar is derived from selectedUnicode (see the useMemo above),
  // so selecting a char means selecting its code point. This mirrors
  // handleSelectGlyph: pending parent glyph propagation is flushed via ref
  // and the IVS variant selection is cleared, because the char belongs to
  // the base glyph.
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
  // Keep the ref in sync during render, not in an effect: a setProject
  // followed by a history read in the same tick used to see the
  // pre-change glyph from this ref. This mirrors the onShowToastRef
  // assignment in useUndoRedo: a plain idempotent assignment that runs
  // on every render.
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
    onShowToast: showToast,
  });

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
  flushPendingGlyphPropagationRef.current = flushPendingGlyphPropagation;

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
      showToast(`前の未作成文字「${prev.char}」へジャンプしました`, 'info');
    } else {
      showToast('前の未作成グリフはありません（すべて作図完了しています）', 'success');
    }
  }, [selectedUnicode, projectRef, handleSelectGlyph, showToast]);

  const handleSelectNextUncompletedGlyph = useCallback(() => {
    const next = getNextUncompletedGlyphNav(selectedUnicode, projectRef.current.glyphs || {});
    if (next) {
      handleSelectGlyph(next.unicode, next.char);
      showToast(`次の未作成文字「${next.char}」へジャンプしました`, 'info');
    } else {
      showToast('次の未作成グリフはありません（すべて作図完了！）', 'success');
    }
  }, [selectedUnicode, projectRef, handleSelectGlyph, showToast]);

  const isGlyphLocked = effectiveActiveIvsKey
    ? Boolean(activeIvsVariant?.glyph?.locked)
    : Boolean(project.glyphs[selectedUnicode]?.locked);

  const handleToggleLockGlyph = useCallback(() => {
    const nextLocked = !isGlyphLocked;
    if (effectiveActiveIvsKey) {
      withProjectDirtyHint({ ivsKeys: [effectiveActiveIvsKey] }, () => {
        setProject((prev) => {
          const variant = prev.ivsVariants?.[effectiveActiveIvsKey];
          if (!variant) return prev;
          return {
            ...prev,
            ivsVariants: {
              ...prev.ivsVariants,
              [effectiveActiveIvsKey]: {
                ...variant,
                glyph: {
                  ...variant.glyph,
                  locked: nextLocked,
                },
                updatedAt: Date.now(),
              },
            },
            updatedAt: Date.now(),
          };
        });
      });
      showToast(
        nextLocked
          ? `IVS異体字「${selectedChar}」を編集ロックしました`
          : `IVS異体字「${selectedChar}」の編集ロックを解除しました`,
        nextLocked ? 'warning' : 'info'
      );
      return;
    }

    withProjectDirtyHint({ unicodes: [selectedUnicode] }, () => {
      setProject((prev) => {
        const existing = prev.glyphs[selectedUnicode] || {
          unicode: selectedUnicode,
          char: selectedChar,
          name: `uni${selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}`,
          advanceWidth: prev.metadata?.unitsPerEm || 1000,
          lsb: 50,
          contours: [],
        };
        return {
          ...prev,
          glyphs: {
            ...prev.glyphs,
            [selectedUnicode]: {
              ...existing,
              locked: nextLocked,
            },
          },
          updatedAt: Date.now(),
        };
      });
    });
    showToast(
      nextLocked
        ? `文字「${selectedChar}」を編集ロックしました（誤操作・意図しない変更を防止）`
        : `文字「${selectedChar}」の編集ロックを解除しました`,
      nextLocked ? 'warning' : 'info'
    );
  }, [effectiveActiveIvsKey, isGlyphLocked, selectedUnicode, selectedChar, setProject, showToast]);

  const checkIsLockedAndNotify = useCallback((): boolean => {
    const locked = effectiveActiveIvsKey
      ? Boolean(projectRef.current.ivsVariants?.[effectiveActiveIvsKey]?.glyph?.locked)
      : Boolean(projectRef.current.glyphs[selectedUnicode]?.locked);
    if (locked) {
      showToast(
        `文字「${selectedChar}」は編集ロックされています。ヘッダーの鍵アイコンで解除してください。`,
        'warning'
      );
      return true;
    }
    return false;
  }, [effectiveActiveIvsKey, selectedUnicode, selectedChar, showToast, projectRef]);

  const updateCurrentGlyphField = useCallback(
    <K extends 'contours' | 'advanceWidth' | 'lsb'>(
      field: K,
      value: GlyphData[K],
      options?: ContourUpdateOptions
    ) => {
      if (checkIsLockedAndNotify()) return;
      if (!options?.skipHistory) {
        commitHistory();
      }

      const resolveNextRefs = (prevGlyph: GlyphData): GlyphComponentRef[] | undefined => {
        if (field !== 'contours') return prevGlyph.componentRefs;
        if (options?.componentRefs !== undefined) {
          return options.componentRefs.length > 0 ? options.componentRefs : undefined;
        }
        if (options?.preserveComponentRefs) {
          return prevGlyph.componentRefs;
        }
        if (prevGlyph.componentRefs && prevGlyph.componentRefs.length > 0) {
          return detachModifiedComponentRefs(
            prevGlyph.contours || [],
            (value as PathContour[]) || [],
            prevGlyph.componentRefs
          ).componentRefs;
        }
        return prevGlyph.componentRefs;
      };

      const applyGlyphPatch = (target: GlyphData, nextRefs: GlyphComponentRef[] | undefined): GlyphData => {
        const next: GlyphData = {
          ...target,
          [field]: value,
          modified: true,
        };
        if (field === 'contours') {
          if (nextRefs && nextRefs.length > 0) {
            next.componentRefs = nextRefs;
          } else {
            delete next.componentRefs;
          }
          delete next.pixelData;
          delete next.vectorContoursBackup;
        }
        return next;
      };

      if (effectiveActiveIvsKey) {
        const currentVariant = projectRef.current.ivsVariants?.[effectiveActiveIvsKey];
        if (!currentVariant) return;
        const latest =
          currentGlyphRef.current.name === currentVariant.glyph.name &&
          currentGlyphRef.current.unicode === currentVariant.baseUnicode
            ? currentGlyphRef.current
            : currentVariant.glyph;
        const nextRefs = resolveNextRefs(latest);
        if (latest[field] !== value || nextRefs !== latest.componentRefs) {
          currentGlyphRef.current = applyGlyphPatch(latest, nextRefs);
        }
        withProjectDirtyHint({ ivsKeys: [effectiveActiveIvsKey] }, () => {
          setProject((prev) => {
            const existingVariant = prev.ivsVariants?.[effectiveActiveIvsKey];
            if (!existingVariant) return prev;
            const variantNextRefs = resolveNextRefs(existingVariant.glyph);
            const clearsStalePixel =
              field === 'contours' &&
              (Boolean(existingVariant.glyph.pixelData) || Boolean(existingVariant.glyph.vectorContoursBackup));
            if (
              existingVariant.glyph[field] === value &&
              variantNextRefs === existingVariant.glyph.componentRefs &&
              !clearsStalePixel
            ) {
              return prev;
            }
            const nextPixelSettings =
              clearsStalePixel &&
              prev.pixelFontSettings?.isPixelFontProject &&
              countFilledPixelGlyphs(prev, { ivsKey: effectiveActiveIvsKey }) === 0
                ? { ...prev.pixelFontSettings, isPixelFontProject: false }
                : prev.pixelFontSettings;
            return {
              ...prev,
              ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
              ivsVariants: {
                ...prev.ivsVariants,
                [effectiveActiveIvsKey]: {
                  ...existingVariant,
                  glyph: applyGlyphPatch(existingVariant.glyph, variantNextRefs),
                  updatedAt: Date.now(),
                },
              },
              updatedAt: Date.now(),
            };
          });
        });
        return;
      }

      const latest =
        currentGlyphRef.current.unicode === selectedUnicode
          ? currentGlyphRef.current
          : projectRef.current.glyphs[selectedUnicode] || currentGlyphRef.current;
      const nextRefs = resolveNextRefs(latest);
      if (latest[field] !== value || nextRefs !== latest.componentRefs) {
        currentGlyphRef.current = applyGlyphPatch(latest, nextRefs);
      }
      withProjectDirtyHint({ unicodes: [selectedUnicode] }, () => {
        setProject((prev) => {
          const existing = prev.glyphs[selectedUnicode] || {
            unicode: selectedUnicode,
            char: selectedChar,
            name: `uni${selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}`,
            advanceWidth: prev.metadata?.unitsPerEm || 1000,
            lsb: 50,
            contours: [],
            modified: false,
          };
          const glyphNextRefs = resolveNextRefs(existing);
          const clearsStalePixel =
            field === 'contours' &&
            (Boolean(existing.pixelData) || Boolean(existing.vectorContoursBackup));
          if (
            existing[field] === value &&
            glyphNextRefs === existing.componentRefs &&
            !clearsStalePixel
          ) return prev;
          const nextPixelSettings =
            clearsStalePixel &&
            prev.pixelFontSettings?.isPixelFontProject &&
            countFilledPixelGlyphs(prev, { unicode: selectedUnicode }) === 0
              ? { ...prev.pixelFontSettings, isPixelFontProject: false }
              : prev.pixelFontSettings;
          return {
            ...prev,
            ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
            glyphs: {
              ...prev.glyphs,
              [selectedUnicode]: applyGlyphPatch(existing, glyphNextRefs),
            },
            updatedAt: Date.now(),
          };
        });
      });

      if (field === 'contours' && !options?.preserveComponentRefs) {
        scheduleParentGlyphPropagation(selectedUnicode, selectedChar);
      }
    },
    [
      effectiveActiveIvsKey,
      checkIsLockedAndNotify,
      projectRef,
      selectedUnicode,
      selectedChar,
      commitHistory,
      setProject,
      scheduleParentGlyphPropagation,
    ]
  );

  const handleUpdateContours = useCallback(
    (newContours: PathContour[], options?: ContourUpdateOptions) =>
      updateCurrentGlyphField('contours', newContours, options),
    [updateCurrentGlyphField]
  );

  const handleUpdateAdvanceWidth = useCallback(
    (val: number, options?: { skipHistory?: boolean }) =>
      updateCurrentGlyphField('advanceWidth', val, options),
    [updateCurrentGlyphField]
  );

  const handleUpdateLsb = useCallback(
    (val: number, options?: { skipHistory?: boolean }) =>
      updateCurrentGlyphField('lsb', val, options),
    [updateCurrentGlyphField]
  );

  const patchCurrentGlyphWithFields = useCallback(
    (patchFn: (prevGlyph: GlyphData) => GlyphData, options?: { skipHistory?: boolean }) => {
      if (checkIsLockedAndNotify()) return;
      if (!options?.skipHistory) {
        commitHistory();
      }
      if (effectiveActiveIvsKey) {
        const currentVariant = projectRef.current.ivsVariants?.[effectiveActiveIvsKey];
        if (!currentVariant) return;
        const latest =
          currentGlyphRef.current.name === currentVariant.glyph.name &&
          currentGlyphRef.current.unicode === currentVariant.baseUnicode
            ? currentGlyphRef.current
            : currentVariant.glyph;
        currentGlyphRef.current = patchFn(latest);
        withProjectDirtyHint({ ivsKeys: [effectiveActiveIvsKey] }, () => {
          setProject((prev) => {
            const existingVariant = prev.ivsVariants?.[effectiveActiveIvsKey];
            if (!existingVariant) return prev;
            return {
              ...prev,
              ivsVariants: {
                ...prev.ivsVariants,
                [effectiveActiveIvsKey]: {
                  ...existingVariant,
                  glyph: patchFn(existingVariant.glyph),
                  updatedAt: Date.now(),
                },
              },
              updatedAt: Date.now(),
            };
          });
        });
        return;
      }

      const latest =
        currentGlyphRef.current.unicode === selectedUnicode
          ? currentGlyphRef.current
          : projectRef.current.glyphs[selectedUnicode] || currentGlyphRef.current;
      currentGlyphRef.current = patchFn(latest);
      withProjectDirtyHint({ unicodes: [selectedUnicode] }, () => {
        setProject((prev) => {
          const existing = prev.glyphs[selectedUnicode] || {
            unicode: selectedUnicode,
            char: selectedChar,
            name: `uni${selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}`,
            advanceWidth: prev.metadata?.unitsPerEm || 1000,
            lsb: 50,
            contours: [],
            modified: false,
          };
          return {
            ...prev,
            glyphs: {
              ...prev.glyphs,
              [selectedUnicode]: patchFn(existing),
            },
            updatedAt: Date.now(),
          };
        });
      });
    },
    [checkIsLockedAndNotify, commitHistory, effectiveActiveIvsKey, projectRef, selectedUnicode, selectedChar, setProject]
  );

  const handleUpdateVerticalMetrics = useCallback(
    (patch: VerticalMetricsPatch, options?: { skipHistory?: boolean }) => {
      patchCurrentGlyphWithFields((prevGlyph) => {
        const next: GlyphData = { ...prevGlyph, modified: true };
        if ('vertAdvanceHeight' in patch) {
          if (typeof patch.vertAdvanceHeight === 'number' && Number.isFinite(patch.vertAdvanceHeight) && patch.vertAdvanceHeight > 0) {
            next.vertAdvanceHeight = Math.round(patch.vertAdvanceHeight);
          } else {
            delete next.vertAdvanceHeight;
          }
        }
        if ('vertTopSideBearing' in patch) {
          if (typeof patch.vertTopSideBearing === 'number' && Number.isFinite(patch.vertTopSideBearing)) {
            next.vertTopSideBearing = Math.round(patch.vertTopSideBearing);
          } else {
            delete next.vertTopSideBearing;
          }
        }
        if ('vertOriginY' in patch) {
          if (typeof patch.vertOriginY === 'number' && Number.isFinite(patch.vertOriginY)) {
            next.vertOriginY = Math.round(patch.vertOriginY);
          } else {
            delete next.vertOriginY;
          }
        }
        return next;
      }, options);
    },
    [patchCurrentGlyphWithFields]
  );

  const handleUpdateAnchors = useCallback(
    (anchors: GlyphAnchor[], options?: { skipHistory?: boolean }) => {
      patchCurrentGlyphWithFields((prevGlyph) => {
        const next: GlyphData = { ...prevGlyph, modified: true };
        if (anchors.length > 0) {
          next.anchors = anchors;
        } else {
          delete next.anchors;
        }
        return next;
      }, options);
    },
    [patchCurrentGlyphWithFields]
  );

  const handleUpdateDraftLayers = useCallback(
    (draftLayers: DraftLayer[], options?: { skipHistory?: boolean }) => {
      patchCurrentGlyphWithFields((prevGlyph) => {
        const next: GlyphData = { ...prevGlyph, modified: true };
        if (draftLayers.length > 0) {
          next.draftLayers = draftLayers;
        } else {
          delete next.draftLayers;
        }
        return next;
      }, options);
    },
    [patchCurrentGlyphWithFields]
  );

  const handleUpdateGlyphMeta = useCallback(
    (
      patch: { status?: GlyphStatus; colorLabel?: GlyphColorLabel | null; notes?: string; tags?: string[] },
      options?: { skipHistory?: boolean }
    ) => {
      patchCurrentGlyphWithFields((prevGlyph) => {
        const next: GlyphData = { ...prevGlyph, modified: true };
        if ('status' in patch) {
          if (patch.status) {
            next.status = patch.status;
          } else {
            delete next.status;
          }
        }
        if ('colorLabel' in patch) {
          if (patch.colorLabel) {
            next.colorLabel = patch.colorLabel;
          } else {
            delete next.colorLabel;
          }
        }
        if ('notes' in patch) {
          const trimmed = typeof patch.notes === 'string' ? patch.notes.slice(0, 2000) : '';
          if (trimmed.length > 0) {
            next.notes = trimmed;
          } else {
            delete next.notes;
          }
        }
        if ('tags' in patch) {
          const cleaned = Array.isArray(patch.tags)
            ? Array.from(
                new Set(
                  patch.tags
                    .map((t) => (typeof t === 'string' ? t.trim().slice(0, 24) : ''))
                    .filter((t) => t.length > 0)
                )
              ).slice(0, 20)
            : [];
          if (cleaned.length > 0) {
            next.tags = cleaned;
          } else {
            delete next.tags;
          }
        }
        return next;
      }, options);
    },
    [patchCurrentGlyphWithFields]
  );

  // Low3 remainder: update contours and lsb in a single setProject (and a
  // single history commit) instead of two updateCurrentGlyphField calls.
  // Callers that change both at once (MetricsPanel transforms + lsb sync)
  // use this; contours-only or lsb-only updates keep the single-field path.
  const handleUpdateContoursAndLsb = useCallback(
    (newContours: PathContour[], newLsb: number, options?: ContourUpdateOptions) => {
      if (checkIsLockedAndNotify()) return;
      if (!options?.skipHistory) {
        commitHistory();
      }

      const resolveNextRefs = (prevGlyph: GlyphData): GlyphComponentRef[] | undefined => {
        if (options?.componentRefs !== undefined) {
          return options.componentRefs.length > 0 ? options.componentRefs : undefined;
        }
        if (options?.preserveComponentRefs) {
          return prevGlyph.componentRefs;
        }
        if (prevGlyph.componentRefs && prevGlyph.componentRefs.length > 0) {
          return detachModifiedComponentRefs(
            prevGlyph.contours || [],
            newContours || [],
            prevGlyph.componentRefs
          ).componentRefs;
        }
        return prevGlyph.componentRefs;
      };

      const applyPatch = (target: GlyphData, nextRefs: GlyphComponentRef[] | undefined): GlyphData => {
        const next: GlyphData = {
          ...target,
          contours: newContours,
          lsb: newLsb,
          modified: true,
        };
        if (nextRefs && nextRefs.length > 0) {
          next.componentRefs = nextRefs;
        } else {
          delete next.componentRefs;
        }
        delete next.pixelData;
        delete next.vectorContoursBackup;
        return next;
      };

      if (effectiveActiveIvsKey) {
        const currentVariant = projectRef.current.ivsVariants?.[effectiveActiveIvsKey];
        if (!currentVariant) return;
        const latest =
          currentGlyphRef.current.name === currentVariant.glyph.name &&
          currentGlyphRef.current.unicode === currentVariant.baseUnicode
            ? currentGlyphRef.current
            : currentVariant.glyph;
        const nextRefs = resolveNextRefs(latest);
        if (
          latest.contours !== newContours ||
          latest.lsb !== newLsb ||
          nextRefs !== latest.componentRefs
        ) {
          currentGlyphRef.current = applyPatch(latest, nextRefs);
        }
        withProjectDirtyHint({ ivsKeys: [effectiveActiveIvsKey] }, () => {
          setProject((prev) => {
            const existingVariant = prev.ivsVariants?.[effectiveActiveIvsKey];
            if (!existingVariant) return prev;
            const variantNextRefs = resolveNextRefs(existingVariant.glyph);
            const clearsStalePixel =
              Boolean(existingVariant.glyph.pixelData) || Boolean(existingVariant.glyph.vectorContoursBackup);
            if (
              existingVariant.glyph.contours === newContours &&
              existingVariant.glyph.lsb === newLsb &&
              variantNextRefs === existingVariant.glyph.componentRefs &&
              !clearsStalePixel
            ) {
              return prev;
            }
            const nextPixelSettings =
              clearsStalePixel &&
              prev.pixelFontSettings?.isPixelFontProject &&
              countFilledPixelGlyphs(prev, { ivsKey: effectiveActiveIvsKey }) === 0
                ? { ...prev.pixelFontSettings, isPixelFontProject: false }
                : prev.pixelFontSettings;
            return {
              ...prev,
              ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
              ivsVariants: {
                ...prev.ivsVariants,
                [effectiveActiveIvsKey]: {
                  ...existingVariant,
                  glyph: applyPatch(existingVariant.glyph, variantNextRefs),
                  updatedAt: Date.now(),
                },
              },
              updatedAt: Date.now(),
            };
          });
        });
        return;
      }

      const latest =
        currentGlyphRef.current.unicode === selectedUnicode
          ? currentGlyphRef.current
          : projectRef.current.glyphs[selectedUnicode] || currentGlyphRef.current;
      const nextRefs = resolveNextRefs(latest);
      if (
        latest.contours !== newContours ||
        latest.lsb !== newLsb ||
        nextRefs !== latest.componentRefs
      ) {
        currentGlyphRef.current = applyPatch(latest, nextRefs);
      }
      withProjectDirtyHint({ unicodes: [selectedUnicode] }, () => {
        setProject((prev) => {
          const existing = prev.glyphs[selectedUnicode] || {
            unicode: selectedUnicode,
            char: selectedChar,
            name: `uni${selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}`,
            advanceWidth: prev.metadata?.unitsPerEm || 1000,
            lsb: 50,
            contours: [],
            modified: false,
          };
          const glyphNextRefs = resolveNextRefs(existing);
          const clearsStalePixel =
            Boolean(existing.pixelData) || Boolean(existing.vectorContoursBackup);
          if (
            existing.contours === newContours &&
            existing.lsb === newLsb &&
            glyphNextRefs === existing.componentRefs &&
            !clearsStalePixel
          ) {
            return prev;
          }
          const nextPixelSettings =
            clearsStalePixel &&
            prev.pixelFontSettings?.isPixelFontProject &&
            countFilledPixelGlyphs(prev, { unicode: selectedUnicode }) === 0
              ? { ...prev.pixelFontSettings, isPixelFontProject: false }
              : prev.pixelFontSettings;
          return {
            ...prev,
            ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
            glyphs: {
              ...prev.glyphs,
              [selectedUnicode]: applyPatch(existing, glyphNextRefs),
            },
            updatedAt: Date.now(),
          };
        });
      });

      if (!options?.preserveComponentRefs) {
        scheduleParentGlyphPropagation(selectedUnicode, selectedChar);
      }
    },
    [
      effectiveActiveIvsKey,
      checkIsLockedAndNotify,
      projectRef,
      selectedUnicode,
      selectedChar,
      commitHistory,
      setProject,
      scheduleParentGlyphPropagation,
    ]
  );

  // Ctrl+S quick save: persist the project to the browser only
  // (LocalStorage + IndexedDB, the same destinations as auto-save).
  // It no longer downloads a single-glyph JSON file; that download is
  // available separately via handleExportCurrentGlyphJson.
  const handleQuickSaveCurrentGlyph = useCallback(() => {
    if (restoreFailedRef.current) {
      showToast(
        '保存データの復元に失敗しているため、上書きを防ぐために保存を停止しています。上部の警告から復元または破棄を選択してください。',
        'warning'
      );
      return;
    }
    void (async () => {
      const targetProject = projectRef.current;
      const estimatedBytes = estimateProjectStorageBytes(targetProject);
      const isOversized = estimatedBytes > LOCAL_STORAGE_SAFE_JSON_BYTES;

      let localSaved = false;
      if (!isOversized) {
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(targetProject));
          setLastAutoSaveTimestamp(Date.now());
          localSaved = true;
        } catch (e) {
          console.warn('Immediate project save failed:', e);
        }
      }

      const indexedDbSaved = await saveProjectToIndexedDbWhenIdle(targetProject);

      if (indexedDbSaved && (localSaved || isOversized)) {
        if (isOversized) {
          setLastAutoSaveTimestamp(Date.now());
          showToast(`文字「${selectedChar}」の変更をIndexedDBに永続化しました（大容量のためLocalStorage上限回避）`, 'success');
        } else {
          showToast(`文字「${selectedChar}」の変更をブラウザに即時永続化しました`, 'success');
        }
      } else if (localSaved || indexedDbSaved) {
        showToast(
          localSaved
            ? `文字「${selectedChar}」の変更はLocalStorageに保存しましたが、IndexedDBへの保存は確認できていません。編集内容は保持されています。`
            : `文字「${selectedChar}」の変更はIndexedDBに保存しましたが、LocalStorageへの保存は確認できていません。編集内容は保持されています。`,
          'warning'
        );
      } else {
        showToast(
          `文字「${selectedChar}」の変更をブラウザに保存できませんでした。編集内容は保持されています。`,
          'error'
        );
      }
    })();
  }, [selectedChar, showToast, saveProjectToIndexedDbWhenIdle, projectRef]);

  // Single-glyph JSON download, kept as a separate operation (toolbar
  // button) after Ctrl+S stopped downloading. It only writes the file;
  // browser persistence is done by the quick save / auto-save.
  const handleExportCurrentGlyphJson = useCallback(() => {
    const g =
      (effectiveActiveIvsKey
        ? projectRef.current.ivsVariants?.[effectiveActiveIvsKey]?.glyph
        : projectRef.current.glyphs?.[selectedUnicode]) || {
        unicode: selectedUnicode,
        char: selectedChar,
        advanceWidth: projectRef.current.metadata?.unitsPerEm || 1000,
        contours: [],
        strokes: [],
        anchors: [],
      };

    const ivsSelector = effectiveActiveIvsKey
      ? parseIvsVariantKey(effectiveActiveIvsKey)?.selectorCode ?? null
      : null;
    const labelSuffix =
      ivsSelector !== null
        ? `_U+${ivsSelector.toString(16).toUpperCase().padStart(4, '0')}`
        : '';

    const res = exportGlyphJsonFile(
      g,
      selectedUnicode,
      `${selectedChar}${labelSuffix}`,
      projectRef.current.metadata?.familyName || projectRef.current.name || '手書きフォント',
      projectRef.current.metadata?.version || '1.0'
    );

    if (res.success) {
      const ivsNote =
        ivsSelector !== null
          ? ` + U+${ivsSelector.toString(16).toUpperCase().padStart(4, '0')}`
          : '';
      showToast(
        `文字「${selectedChar}」(U+${selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}${ivsNote}) のJSONファイル『${res.filename}』をダウンロードしました`,
        'success'
      );
    } else {
      showToast(`文字「${selectedChar}」のJSONファイルのダウンロードに失敗しました`, 'error');
    }
  }, [selectedUnicode, selectedChar, effectiveActiveIvsKey, showToast, projectRef]);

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
    onShowToast: showToast,
    handleUpdateContours,
  });

  // A copy belongs to the project it was copied from. When the project
  // is replaced (new / loaded / imported), drop the clipboard so a stale
  // copy from the previous project cannot be pasted into the new one.
  // The paste handlers also refuse a copy whose source project id
  // differs from the current project.
  const prevProjectIdForClipboardRef = useRef(project.id);
  useEffect(() => {
    if (prevProjectIdForClipboardRef.current !== project.id) {
      prevProjectIdForClipboardRef.current = project.id;
      glyphActions.setClipboardContours(null);
    }
  }, [project.id, glyphActions]);

  const value = useMemo<ProjectContextType>(
    () => ({
      project,
      setProject,
      projectRef,
      selectedUnicode,
      setSelectedUnicode,
      selectedChar,
      setSelectedChar,
      activeIvsKey: effectiveActiveIvsKey,
      activeIvsVariant,
      handleSelectIvsVariant,
      currentGlyph,
      handleSelectGlyph,
      handleSelectPrevGlyph,
      handleSelectNextGlyph,
      handleSelectPrevUncompletedGlyph,
      handleSelectNextUncompletedGlyph,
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
      selectedUnicode,
      selectedChar,
      effectiveActiveIvsKey,
      activeIvsVariant,
      handleSelectIvsVariant,
      currentGlyph,
      handleSelectGlyph,
      handleSelectPrevGlyph,
      handleSelectNextGlyph,
      handleSelectPrevUncompletedGlyph,
      handleSelectNextUncompletedGlyph,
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
      handleQuickSaveCurrentGlyph,
      handleExportCurrentGlyphJson,
      glyphActions,
      propagateComponentUpdates,
    ]
  );

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProjectContext() {
  const ctx = useContext(ProjectContext);
  if (!ctx) {
    throw new Error('useProjectContext must be used within a ProjectProvider');
  }
  return ctx;
}
