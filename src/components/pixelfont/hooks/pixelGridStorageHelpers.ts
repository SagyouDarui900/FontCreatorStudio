import { FontProject, GlyphData, PathContour, PixelGlyphData } from '../../../types';
import { PixelDotShape } from '../types';
import {
  isPixelDataLengthValid,
  normalizePixelGrid,
  pixelGridToContours,
  rasterizeGlyphToPixelGrid,
  resamplePixelGrid,
} from '../../../utils/pixelFontUtils';
import { countFilledPixelGlyphs } from '../../../utils/glyphCompletion';
import { safeCodePointChar } from './pixelGridTransforms';

export function buildUpdatedPixelGlyphProject(
  prev: FontProject,
  params: {
    targetGrid: Uint8Array;
    uCode: number;
    w: number;
    h: number;
    shape: PixelDotShape;
    merge: boolean;
    ivsKey: string | null;
    selectedUnicode: number;
    hasFilledPixels: boolean;
  }
): FontProject {
  const {
    targetGrid,
    uCode,
    w,
    h,
    shape,
    merge,
    ivsKey,
    selectedUnicode,
    hasFilledPixels,
  } = params;
  const upm = prev.metadata.unitsPerEm || 1000;
  const ascender = prev.metadata.ascender ?? 800;
  const descender = prev.metadata.descender ?? -200;
  const prevIvsVariant =
    ivsKey && uCode === selectedUnicode ? prev.ivsVariants?.[ivsKey] : undefined;
  if (prevIvsVariant?.glyph.locked) return prev;
  if (!prevIvsVariant && prev.glyphs[uCode]?.locked) return prev;
  const existing = prevIvsVariant ? prevIvsVariant.glyph : prev.glyphs[uCode];
  const fallbackChar = safeCodePointChar(uCode > 0 ? uCode : 65, 'A');
  const g: GlyphData = existing || {
    unicode: uCode,
    char: fallbackChar,
    name: `uni${(uCode || 65).toString(16).toUpperCase().padStart(4, '0')}`,
    advanceWidth: upm,
    lsb: 50,
    contours: [],
  };

  const contours = pixelGridToContours(
    targetGrid,
    w,
    h,
    upm,
    ascender,
    descender,
    g.advanceWidth || upm,
    shape,
    merge
  );

  const vectorContoursBackup =
    g.vectorContoursBackup || (g.pixelData ? undefined : g.contours && g.contours.length > 0 ? g.contours : undefined);

  const pixelData: PixelGlyphData = {
    width: w,
    height: h,
    data: Array.from(targetGrid),
    shape,
  };

  // The project-wide default grid size is not updated here: drawing
  // one glyph at a different size must not change the default for
  // every other glyph. Defaults change only on explicit preset or
  // size operations (handlePresetSelect / requestGridSizeChange).
  // Keep the existing defaults when present; fall back to the
  // current size only when the project has no settings yet.
  const prevSettings = prev.pixelFontSettings;
  const updatedGlyph: GlyphData = {
    ...g,
    unicode: uCode,
    char: g.char || fallbackChar,
    contours,
    vectorContoursBackup,
    pixelData,
    modified: true,
  };
  const effectiveIvsKey = prevIvsVariant && ivsKey ? ivsKey : null;
  const nextIsPixel = hasFilledPixels
    ? true
    : Boolean(prevSettings?.isPixelFontProject) &&
      countFilledPixelGlyphs(prev, { unicode: uCode, ivsKey: effectiveIvsKey }) > 0;
  const nextSettings = {
    isPixelFontProject: nextIsPixel,
    defaultWidth: prevSettings?.defaultWidth ?? w,
    defaultHeight: prevSettings?.defaultHeight ?? h,
    dotShape: shape,
    mergeContours: merge,
    ...(prevSettings?.proportionalSpacing !== undefined
      ? { proportionalSpacing: prevSettings.proportionalSpacing }
      : {}),
  };
  if (prevIvsVariant && ivsKey) {
    return {
      ...prev,
      pixelFontSettings: nextSettings,
      ivsVariants: {
        ...prev.ivsVariants,
        [ivsKey]: {
          ...prevIvsVariant,
          glyph: updatedGlyph,
          updatedAt: Date.now(),
        },
      },
      updatedAt: Date.now(),
    };
  }
  return {
    ...prev,
    pixelFontSettings: nextSettings,
    glyphs: {
      ...prev.glyphs,
      [uCode]: updatedGlyph,
    },
    updatedAt: Date.now(),
  };
}

export function loadGlyphPixelGridData(params: {
  proj: FontProject;
  uCode: number;
  w: number;
  h: number;
  ivsKey: string | null;
  selectedUnicode: number;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}): Uint8Array {
  const { proj, uCode, w, h, ivsKey, selectedUnicode, onShowToast } = params;
  const ivsVariant =
    ivsKey && uCode === selectedUnicode ? proj.ivsVariants?.[ivsKey] : undefined;
  const g = ivsVariant ? ivsVariant.glyph : proj.glyphs[uCode];
  let loadedGrid = new Uint8Array(w * h);

  if (g && g.pixelData && g.pixelData.data && g.pixelData.data.length > 0) {
    if (!isPixelDataLengthValid(g.pixelData)) {
      // Refuse the broken pixelData instead of silently showing a blank
      // grid: fall back to the vector contours when they exist.
      onShowToast(
        `文字「${g.char || `U+${uCode.toString(16).toUpperCase()}`}」のピクセルデータが破損しています（長さが幅×高さと一致しません）。ピクセルデータの読み込みを中止しました。`,
        'error'
      );
      if (g.contours && g.contours.length > 0) {
        loadedGrid = new Uint8Array(
          rasterizeGlyphToPixelGrid(
            g,
            w,
            h,
            proj.metadata.unitsPerEm || 1000,
            proj.metadata.ascender ?? 800,
            proj.metadata.descender ?? -200
          )
        );
      }
    } else {
      // Normalize values to 0/1 on load so every path agrees on filled.
      const normalized = normalizePixelGrid(g.pixelData.data);
      if (g.pixelData.data.length === w * h && g.pixelData.width === w && g.pixelData.height === h) {
        loadedGrid = normalized;
      } else if (
        g.pixelData.width &&
        g.pixelData.height &&
        g.pixelData.data.length === g.pixelData.width * g.pixelData.height
      ) {
        // Display-only resample: opening a glyph at another size must
        // not overwrite the stored pixelData.
        loadedGrid = new Uint8Array(resamplePixelGrid(normalized, g.pixelData.width, g.pixelData.height, w, h));
      } else if (g.pixelData.data.length === w * h) {
        loadedGrid = normalized;
      }
    }
  } else if (g && g.contours && g.contours.length > 0) {
    loadedGrid = new Uint8Array(
      rasterizeGlyphToPixelGrid(
        g,
        w,
        h,
        proj.metadata.unitsPerEm || 1000,
        proj.metadata.ascender ?? 800,
        proj.metadata.descender ?? -200
      )
    );
  }

  return loadedGrid;
}

export function buildRestoredVectorProject(
  prev: FontProject,
  params: {
    currentUnicode: number;
    ivsKey: string | null;
    selectedUnicode: number;
    backup: PathContour[];
  }
): FontProject {
  const { currentUnicode, ivsKey, selectedUnicode, backup } = params;
  const prevIvsVariant =
    ivsKey && currentUnicode === selectedUnicode ? prev.ivsVariants?.[ivsKey] : undefined;
  const effIvsKey = prevIvsVariant && ivsKey ? ivsKey : null;
  const nextPixelSettings =
    prev.pixelFontSettings?.isPixelFontProject &&
    countFilledPixelGlyphs(prev, { unicode: currentUnicode, ivsKey: effIvsKey }) === 0
      ? { ...prev.pixelFontSettings, isPixelFontProject: false }
      : prev.pixelFontSettings;
  if (prevIvsVariant && ivsKey) {
    if (prevIvsVariant.glyph.locked) return prev;
    const { pixelData: _removed, ...rest } = prevIvsVariant.glyph;
    return {
      ...prev,
      ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
      ivsVariants: {
        ...prev.ivsVariants,
        [ivsKey]: {
          ...prevIvsVariant,
          glyph: { ...rest, contours: backup, modified: true },
          updatedAt: Date.now(),
        },
      },
      updatedAt: Date.now(),
    };
  }
  const existing = prev.glyphs[currentUnicode];
  if (!existing || existing.locked) return prev;
  const { pixelData: _removed, ...rest } = existing;
  return {
    ...prev,
    ...(nextPixelSettings !== prev.pixelFontSettings ? { pixelFontSettings: nextPixelSettings } : {}),
    glyphs: {
      ...prev.glyphs,
      [currentUnicode]: { ...rest, contours: backup, modified: true },
    },
    updatedAt: Date.now(),
  };
}
