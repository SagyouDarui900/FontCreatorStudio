import { FontProject, PathContour } from '../../../types';
import { PixelDotShape } from '../types';
import { rasterizeGlyphToPixelGrid } from '../../../utils/pixelFontUtils';
import { countFilledPixelGlyphs } from '../../../utils/glyphCompletion';

export interface SavedGridSnapshot {
  unicode: number;
  width: number;
  height: number;
  grid: Uint8Array;
}

export function hasPixelSettingsChanged(params: {
  project: FontProject;
  targetGrid?: Uint8Array;
  targetU: number;
  ivsKey: string | null;
  selectedUnicode: number;
  width: number;
  height: number;
  dotShape: PixelDotShape;
  mergeContours: boolean;
}): boolean {
  const prev = params.project.pixelFontSettings;
  const hasFilledPixels = params.targetGrid ? params.targetGrid.some((v) => v !== 0) : false;
  const effectiveIvsKey =
    params.ivsKey &&
    params.targetU === params.selectedUnicode &&
    params.project.ivsVariants?.[params.ivsKey]
      ? params.ivsKey
      : null;
  const nextIsPixel = hasFilledPixels
    ? true
    : Boolean(prev?.isPixelFontProject) &&
      countFilledPixelGlyphs(params.project, { unicode: params.targetU, ivsKey: effectiveIvsKey }) > 0;
  const nextWidth = prev?.defaultWidth ?? params.width;
  const nextHeight = prev?.defaultHeight ?? params.height;
  return (
    !prev ||
    prev.isPixelFontProject !== nextIsPixel ||
    prev.defaultWidth !== nextWidth ||
    prev.defaultHeight !== nextHeight ||
    (prev.dotShape ?? 'square') !== params.dotShape ||
    (prev.mergeContours ?? true) !== params.mergeContours
  );
}

export function isPixelGridBufferDirty(
  saved: SavedGridSnapshot | null | undefined,
  cur: Uint8Array,
  currentUnicode: number,
  gridWidth: number,
  gridHeight: number
): boolean {
  if (
    !saved ||
    saved.unicode !== currentUnicode ||
    saved.width !== gridWidth ||
    saved.height !== gridHeight ||
    saved.grid.length !== cur.length
  ) {
    return false;
  }
  for (let i = 0; i < cur.length; i++) {
    if (cur[i] !== saved.grid[i]) return true;
  }
  return false;
}

export function prepareVectorContourRestore(params: {
  proj: FontProject;
  currentUnicode: number;
  ivsKey: string | null;
  selectedUnicode: number;
  gridWidth: number;
  gridHeight: number;
}): {
  backup: PathContour[];
  rasterized: Uint8Array;
  clearsProjectPixelFlag: boolean;
} | null {
  const { proj, currentUnicode, ivsKey, selectedUnicode, gridWidth, gridHeight } = params;
  const ivsVariant =
    ivsKey && currentUnicode === selectedUnicode
      ? proj.ivsVariants?.[ivsKey]
      : undefined;
  const g = ivsVariant ? ivsVariant.glyph : proj.glyphs[currentUnicode];
  const backup = g?.vectorContoursBackup;
  if (!backup || backup.length === 0) return null;

  const upm = proj.metadata.unitsPerEm || 1000;
  const asc = proj.metadata.ascender ?? 800;
  const desc = proj.metadata.descender ?? -200;
  const rasterized = rasterizeGlyphToPixelGrid(
    { ...g, contours: backup },
    gridWidth,
    gridHeight,
    upm,
    asc,
    desc
  );
  const effectiveIvsKeyForCheck = ivsVariant && ivsKey ? ivsKey : null;
  const clearsProjectPixelFlag =
    Boolean(proj.pixelFontSettings?.isPixelFontProject) &&
    countFilledPixelGlyphs(proj, { unicode: currentUnicode, ivsKey: effectiveIvsKeyForCheck }) === 0;

  return { backup, rasterized, clearsProjectPixelFlag };
}

export function appendPixelHistorySnapshot(
  prevHist: Uint8Array[],
  prevIdx: number,
  nextGrid: Uint8Array,
  maxEntries: number = 40
): { newHistory: Uint8Array[]; nextIdx: number } {
  const newHistory: Uint8Array[] = prevHist.slice(0, prevIdx + 1).map((h) => new Uint8Array(h));
  newHistory.push(new Uint8Array(nextGrid));
  if (newHistory.length > maxEntries) newHistory.shift();
  return { newHistory, nextIdx: newHistory.length - 1 };
}
