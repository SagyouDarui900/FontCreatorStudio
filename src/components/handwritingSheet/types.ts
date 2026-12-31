import React from 'react';
import { FontProject } from '../../types';
import { SheetQuad } from '../../utils/handwritingSheet';
import { ThemeMode } from '../../utils/theme';

export interface HandwritingSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  theme: ThemeMode;
  onShowToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

export type WizardStep = 'export' | 'scan' | 'review';
export type QuadCornerKey = keyof SheetQuad;
export type GridPresetId = '4x5' | '5x6' | '6x7';
export type ImportMode = 'addOnly' | 'overwrite';
