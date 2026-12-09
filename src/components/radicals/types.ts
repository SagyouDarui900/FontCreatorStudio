import { PathContour, GlyphData, RadicalLinkSource } from '../../types';
import { ThemeMode } from '../../utils/theme';

export const CUSTOM_PARTS_STORAGE_KEY = 'font_editor_custom_parts_v1';

export type DrawerTab = 'preset' | 'extract' | 'kangxi' | 'shapes' | 'from_glyph' | 'custom';
export type RadicalsDensity = 'large' | 'medium' | 'compact';

export interface RadicalsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertRadical: (contours: PathContour[], linkSource?: RadicalLinkSource) => void;
  onBatchInsertRadical?: (contours: PathContour[], targetChars: string[]) => void;
  currentContours: PathContour[];
  selectedChar: string;
  allGlyphs: Record<number, GlyphData>;
  theme: ThemeMode;
  isOverlay?: boolean;
  dockSide?: 'left' | 'right';
  onOpenRadicalStudio?: () => void;
  /** Project ascender, used to resolve the baseline for placement and extraction. */
  ascender?: number;
  /** Project unitsPerEm, used with ascender to resolve the baseline. */
  unitsPerEm?: number;
}
