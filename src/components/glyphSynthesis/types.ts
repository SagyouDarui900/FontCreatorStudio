import React from 'react';
import { FontProject } from '../../types';
import type { DakutenStyle, HandakutenStyle } from '../../utils/dakutenHelper';
import { ThemeMode } from '../../utils/theme';

export type SynthesisTab = 'dakuten' | 'smallKana' | 'missingWizard';
export type KanaScope = 'all' | 'hiragana' | 'katakana';

export interface GlyphSynthesisPersistedState {
  activeTab: SynthesisTab;
  dakuScope: KanaScope;
  dakuStyle: DakutenStyle;
  handakuStyle: HandakutenStyle;
  dakuOffsetX: number;
  dakuOffsetY: number;
  dakuBaseOffsetX?: number;
  dakuScale: number;
  dakuOverwrite: boolean;
  dakuLinkComponentRef?: boolean;
  smallScope: KanaScope;
  smallScale: number;
  smallPlacement: 'bottom-left' | 'center' | 'bottom-center' | 'baseline';
  smallOffsetX: number;
  smallOffsetY: number;
  smallWeightBoost: number;
  smallOverwrite: boolean;
  smallShrinkAdvanceWidth?: boolean;
}

export interface DakutenPreviewMeta {
  overflowsUpm: boolean;
  advanceWidened: boolean;
  baseAdvance: number;
  previewAdvance: number;
  lsb: number;
  maxX: number;
}

export interface SmallKanaPreviewMeta {
  overflowsUpm: boolean;
  maxX: number;
  maxY: number;
  baseAdvance: number;
  previewAdvance: number;
  advanceShrunk: boolean;
}

export interface GlyphSynthesisModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject?: React.Dispatch<React.SetStateAction<FontProject>>;
  onUpdateProject?: (updater: (prev: FontProject) => FontProject) => void;
  commitHistory?: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  commitProjectHistory?: () => void;
  persistedState?: Partial<GlyphSynthesisPersistedState>;
  onPersistedStateChange?: (next: GlyphSynthesisPersistedState) => void;
  onMetricsChanged?: (reason: string) => void;
  showToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onShowToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  theme: ThemeMode;
}

export interface DakutenSourceItem {
  char: string;
  code: number;
  daku?: string;
  handaku?: string;
  hasContours: boolean;
}

export interface SmallKanaSourceItem {
  char: string;
  code: number;
  smallChar: string;
  smallUnicode: number;
  hasContours: boolean;
}
