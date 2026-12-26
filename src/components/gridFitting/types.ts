import React from 'react';
import { FontProject } from '../../types';
import { ThemeMode } from '../../utils/theme';

export interface GridFittingModalProps {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  isOpen: boolean;
  onClose: () => void;
  selectedUnicode?: number;
  isLight: boolean;
  theme?: ThemeMode;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  /** Commit history for one glyph (target unicode) before applying. */
  commitHistory?: (targetUnicode?: number) => void;
  /** Commit history for multiple glyphs in a single batch before applying. */
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  /** Atomic batched history commit across multiple glyphs with shared batchId. */
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  /** Commit project-level config history before modifying hint settings. */
  commitProjectHistory?: () => void;
  /** Persisted UI settings within session. */
  persistedState?: GridFittingPersistedState;
  onPersistedStateChange?: (state: GridFittingPersistedState) => void;
  /** Notify parent that metrics/palt derived data may be stale. */
  onMetricsChanged?: (reason: string) => void;
}

export interface StemInfo {
  id: string;
  type: 'v' | 'h';
  pos: number;
  width: number;
  alignedPos?: number;
  shiftDelta?: number;
}

export interface GridFittingConfig {
  snapStrength: number;
  snapTolerance?: number;
  minStemWidthPx: number;
  snapVertical: boolean;
  snapHorizontal: boolean;
  snapMetrics: boolean;
  adjustHandles: boolean;
}

export type RenderingMode = 'grayscale' | 'mono' | 'subpixel_lcd';
export type GridFittingTab = 'preview' | 'stems' | 'settings';
export type MobilePreviewDisplay = 'raster' | 'vector' | 'both';
export type GridFittingPresetType = 'retro' | 'web_ui' | 'soft';
export type GridFittingStatusFilter = 'all' | 'modified' | 'unmodified' | 'pixelOnly';
export type GridFittingScriptFilter = 'all' | 'hiragana' | 'katakana' | 'kanji' | 'latin';

export interface GridFittingPersistedState {
  selectedPpem: number;
  renderingMode: RenderingMode;
  showStemOverlay: boolean;
  mobilePreviewDisplay: MobilePreviewDisplay;
  enablePreview: boolean;
  searchQuery: string;
  showAllGlyphs: boolean;
  statusFilter: GridFittingStatusFilter;
  scriptFilter?: GridFittingScriptFilter;
  config: GridFittingConfig;
}
