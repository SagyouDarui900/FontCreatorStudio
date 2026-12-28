import type React from 'react';
import type {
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
} from '../types';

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

/** Focused slice for active glyph/IVS selection and navigation state. */
export interface ProjectSelectionContextType {
  selectedUnicode: number;
  setSelectedUnicode: (unicode: number) => void;
  selectedChar: string;
  setSelectedChar: (char: string) => void;
  activeIvsKey: string | null;
  activeIvsVariant: IvsGlyphVariant | null;
  handleSelectIvsVariant: (ivsKey: string | null) => void;
  handleSelectGlyph: (unicode: number, char?: string) => void;
  handleSelectPrevGlyph: () => void;
  handleSelectNextGlyph: () => void;
  handleSelectPrevUncompletedGlyph: () => void;
  handleSelectNextUncompletedGlyph: () => void;
}

/** Focused slice for Undo / Redo state and history commit helpers. */
export interface ProjectHistoryContextType {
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
}

export interface ProjectContextType
  extends ProjectSelectionContextType,
    ProjectHistoryContextType {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  projectRef: React.MutableRefObject<FontProject>;
  currentGlyph: GlyphData;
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
  clipboardContours: PathContour[] | null;
  clipboardKind: 'glyph' | 'contours' | null;
  /** True when the clipboard holds anything (contours or pixel data). */
  hasClipboard: boolean;
  setClipboardContours: React.Dispatch<React.SetStateAction<PathContour[] | null>>;
  handleQuickSaveCurrentGlyph: () => void;
  /** Download the current glyph as a single-glyph JSON file (toolbar button). */
  handleExportCurrentGlyphJson: () => void;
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
