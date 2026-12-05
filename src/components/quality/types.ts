import React from 'react';
import { FontProject } from '../../types';
import { ThemeMode } from '../../utils/theme';
import { QualityIssueType } from '../../utils/quality';

export interface FontQualityModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onSelectGlyph?: (unicode: number) => void;
  onSelectIvsVariant?: (ivsKey: string | null) => void;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  commitHistory?: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onMetricsChanged?: (reason?: 'palt' | 'kerning' | 'advanceWidth') => void;
  onCompareGlyph?: (unicode: number, compareWithUnicode: number, ivsKey?: string) => void;
}

export type TabFilter = 'all' | QualityIssueType;
export type SeverityFilter = 'all' | 'error' | 'warning' | 'info';
export type MainQualityView = 'quality' | 'diagnostics';

export type {
  QualityIssue,
  FontQualityReport,
  QualityIssueType,
  QualitySeverity,
} from '../../utils/quality/types';

export type { EqualizationMode, EqualizationScope } from './panels/StrokeEqualizerPanel';
export type { OptimizationLevel, OptimizationScope } from './panels/NodeOptimizerPanel';
export type { ExtremaSensitivity, ExtremaScope } from './panels/ExtremaOptimizerPanel';
