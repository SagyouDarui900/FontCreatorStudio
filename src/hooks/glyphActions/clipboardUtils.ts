import React from 'react';
import {
  FontProject,
  GlyphComponentRef,
  GlyphData,
  IvsGlyphVariant,
  PathContour,
  PixelGlyphData,
  ToolMode,
} from '../../types';
import { generateId } from '../../utils/path';
import { duplicateSpiroMeta } from '../../utils/path/stroke_modules/spiro';

/** What a clipboard entry holds, and how it must be pasted. */
export interface GlyphClipboard {
  /** 'glyph': a whole-glyph copy, pasted by replacing the target glyph (with its metrics and pixel data). 'contours': selected contours only, pasted by appending to the target glyph. */
  kind: 'glyph' | 'contours';
  /** Project the copy came from. Pasting into another project is refused. */
  sourceProjectId: string;
  contours: PathContour[];
  /** Whole-glyph copies only. */
  advanceWidth?: number;
  lsb?: number;
  pixelData?: PixelGlyphData;
  vectorContoursBackup?: PathContour[];
  notes?: string;
}

/** Whether a clipboard entry carries filled pixel data (a pixel-only glyph copy has no contours). */
export function hasCopiedPixelData(entry: GlyphClipboard): boolean {
  return Boolean(entry.pixelData?.data?.some((d) => d !== 0));
}

export function clonePixelData(pixelData: PixelGlyphData): PixelGlyphData {
  return {
    ...pixelData,
    data: Array.isArray(pixelData.data) ? pixelData.data.slice() : [],
  };
}

/** Give pasted contours fresh contour and node ids so pasted outlines never share ids with the source or with an earlier paste. */
export function regenerateContourIds(contours: PathContour[]): PathContour[] {
  return contours.map((c) => {
    const newNodes = c.nodes.map((n) => ({
      ...n,
      id: generateId(),
      handleIn: n.handleIn ? { ...n.handleIn } : null,
      handleOut: n.handleOut ? { ...n.handleOut } : null,
    }));
    return {
      ...c,
      id: generateId(),
      nodes: newNodes,
      spiroMeta: c.spiroMeta?.enabled
        ? duplicateSpiroMeta(c.spiroMeta, newNodes, 0, 0)
        : undefined,
    };
  });
}

export interface UseGlyphActionsOptions {
  project: FontProject;
  projectRef?: React.MutableRefObject<FontProject>;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  selectedUnicode: number;
  selectedChar: string;
  setSelectedUnicode: (unicode: number) => void;
  setSelectedChar: (char: string) => void;
  onSelectGlyph?: (unicode: number, char?: string) => void;
  activeIvsKey?: string | null;
  activeIvsVariant?: IvsGlyphVariant | null;
  currentGlyph: GlyphData;
  currentGlyphRef: React.MutableRefObject<GlyphData>;
  commitHistory: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  setUndoStack: React.Dispatch<React.SetStateAction<GlyphData[]>>;
  setToolMode: (mode: ToolMode) => void;
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  handleUpdateContours: (
    newContours: PathContour[],
    options?: {
      skipHistory?: boolean;
      preserveComponentRefs?: boolean;
      componentRefs?: GlyphComponentRef[];
    }
  ) => void;
}
