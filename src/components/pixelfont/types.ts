import React from 'react';
import { FontProject, PixelDotShape } from '../../types';
import { ThemeMode } from '../../utils/theme';

export type PixelGridPreset = '4x4' | '5x7' | '8x8' | '12x12' | '16x16' | '24x24' | '32x32' | '64x64' | '128x128' | 'custom';
export type PixelDrawTool =
  | 'pencil'
  | 'eraser'
  | 'bucket'
  | 'line'
  | 'rect'
  | 'rect_filled'
  | 'circle'
  | 'circle_filled'
  | 'triangle'
  | 'triangle_filled'
  | 'diamond'
  | 'diamond_filled';
export type { PixelDotShape };
export type BrushStampShape = 'square' | 'round';

export interface PixelFontStudioModalProps {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  isOpen: boolean;
  onClose: () => void;
  isLight: boolean;
  theme?: ThemeMode;
  selectedUnicode: number;
  activeIvsKey?: string | null;
  onSelectGlyph?: (unicode: number) => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  /** Commit history for one glyph (target unicode) before pixel edits. */
  commitHistory?: (targetUnicode?: number) => void;
  /** Commit project-level config history before pixel font settings change. */
  commitProjectHistory?: () => void;
  /** Open the unified ExportModal for advanced options, preview, and subsetting. */
  onOpenExportModal?: () => void;
}
