import React from 'react';
import { FontProject } from '../../types';
import { ThemeMode } from '../../utils/theme';

export interface OpenTypeFeaturesModalProps {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  isOpen: boolean;
  onClose: () => void;
  isLight: boolean;
  theme?: ThemeMode;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  /** Commit project-level config history before feature changes. */
  commitProjectHistory?: () => void;
  /** Commit glyph-level history before updating anchors on a single glyph. */
  commitHistory?: (targetUnicode?: number) => void;
  /** Commit batched glyph history before auto-suggesting anchors across glyphs. */
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  /** Atomic batched history commit across multiple glyphs with shared batchId. */
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  /**
   * The export scale factor the ExportModal writes with (1.0 for raw,
   * 1.35 for standard_jp, the custom value otherwise). The palt/vpal
   * panel displays the values scaled by this factor, so the shown
   * tightening matches the GPOS values of the written font.
   */
  exportScaleFactor?: number;
  /** Jump directly to the Kerning adjustment modal from GPOS/palt panels. */
  onOpenKerning?: () => void;
  /** True when batch/grid edits invalidated stored kerning/palt metrics. */
  metricsStaleNotice?: boolean;
  /** Clears metricsStaleNotice after recalculating palt/vpal. */
  onClearMetricsStale?: () => void;
}

export type OpenTypeTab = 'vert' | 'liga' | 'gpos' | 'palt' | 'anchors' | 'fea' | 'preview';

export const isOpenTypeTab = (value: string): value is OpenTypeTab =>
  value === 'vert' ||
  value === 'liga' ||
  value === 'gpos' ||
  value === 'palt' ||
  value === 'anchors' ||
  value === 'fea' ||
  value === 'preview';

export interface VertPresetInfo {
  name: string;
  char: string;
  sourceUnicode: number;
  vertUnicode: number;
  vertChar: string;
}

export interface LigaturePresetInfo {
  id: string;
  name: string;
  type: 'liga' | 'dlig' | 'rlig';
  inputChars: string[];
  substituteUnicode: number;
}
