import React from 'react';
import { FontProject } from '../../types';
import { ResolvedThemeMode, ThemeMode } from '../../utils/theme';

export interface HeaderProps {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onProjectReplaced?: () => void;
  /** Commit history for one glyph (used when a font import overwrites glyphs). */
  commitHistory?: (targetUnicode?: number) => void;
  /** Commit an atomic multi-glyph/project undo step (preferred for batch font imports). */
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  /** Commit project-level config history (used when a font import overwrites metadata). */
  commitProjectHistory?: () => void;
  /** Called when an empty project imports a font with a different UPM so guides/grid scale to match. */
  onUpmScaled?: (oldUpm: number, newUpm: number) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenTestModal: () => void;
  onOpenFontInfoModal: () => void;
  onOpenTraceModal: () => void;
  onOpenSvgModal: () => void;
  onOpenBatchNormalizeModal: () => void;
  onOpenQualityModal?: () => void;
  onOpenGlyphSynthesisModal?: () => void;
  onOpenKerningModal?: () => void;
  onOpenWeightInterpolationModal?: () => void;
  onOpenGlyphCompareModal?: () => void;
  onOpenRadicalStudio: () => void;
  onOpenPixelStudio?: () => void;
  onOpenOpenTypeFeaturesModal?: () => void;
  onOpenMojikumiStudio?: () => void;
  onOpenGridFittingModal?: () => void;
  onOpenStorageManagerModal?: () => void;
  onOpenExportModal?: () => void;
  // App passes ExportModal's new-project request through this registration:
  // Header owns the new-project confirmation dialog (useProjectFileIO), so
  // it registers a function that opens the dialog. App calls it after
  // closing the export modal.
  onRegisterRequestNewProject?: (requestNewProject: () => void) => void;
  onToggleRadicals: () => void;
  showRadicals: boolean;
  onToggleGridDrawer: () => void;
  showGridDrawer: boolean;
  onToggleMetricsDrawer?: () => void;
  showMetricsDrawer?: boolean;
  showSubToolbar?: boolean;
  onToggleSubToolbar?: () => void;
  onToggleZenMode?: () => void;
  isZenMode?: boolean;
  onApplyHandwritingPreset?: () => void;
  onOpenShortcutsModal?: () => void;
  onOpenPenPresetsModal?: () => void;
  selectedChar: string;
  selectedUnicode: number;
  isGlyphLocked?: boolean;
  onToggleLockGlyph?: () => void;
  theme: ThemeMode;
  resolvedTheme?: ResolvedThemeMode;
  onToggleTheme: () => void;
  onChangeTheme?: (mode: ThemeMode) => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}
