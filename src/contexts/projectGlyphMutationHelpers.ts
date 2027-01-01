import type {
  DraftLayer,
  GlyphAnchor,
  GlyphColorLabel,
  GlyphComponentRef,
  GlyphData,
  GlyphStatus,
  PathContour,
} from '../types';
import type { ContourUpdateOptions, VerticalMetricsPatch } from './projectContextTypes';
import { detachModifiedComponentRefs } from '../utils/componentRefs';

export function createDefaultGlyphData(
  unicode: number,
  char: string,
  unitsPerEm: number | undefined,
  includeModifiedFalse = true
): GlyphData {
  const glyph: GlyphData = {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    advanceWidth: unitsPerEm || 1000,
    lsb: 50,
    contours: [],
  };
  if (includeModifiedFalse) {
    glyph.modified = false;
  }
  return glyph;
}

export function resolveNextComponentRefs(
  prevGlyph: GlyphData,
  nextContours: PathContour[],
  options?: ContourUpdateOptions
): GlyphComponentRef[] | undefined {
  if (options?.componentRefs !== undefined) {
    return options.componentRefs.length > 0 ? options.componentRefs : undefined;
  }
  if (options?.preserveComponentRefs) {
    return prevGlyph.componentRefs;
  }
  if (prevGlyph.componentRefs && prevGlyph.componentRefs.length > 0) {
    return detachModifiedComponentRefs(
      prevGlyph.contours || [],
      nextContours || [],
      prevGlyph.componentRefs
    ).componentRefs;
  }
  return prevGlyph.componentRefs;
}

export function applyGlyphFieldUpdate<K extends 'contours' | 'advanceWidth' | 'lsb'>(
  target: GlyphData,
  field: K,
  value: GlyphData[K],
  nextRefs: GlyphComponentRef[] | undefined
): GlyphData {
  const next: GlyphData = {
    ...target,
    [field]: value,
    modified: true,
  };
  if (field === 'contours') {
    if (nextRefs && nextRefs.length > 0) {
      next.componentRefs = nextRefs;
    } else {
      delete next.componentRefs;
    }
    delete next.pixelData;
    delete next.vectorContoursBackup;
  }
  return next;
}

export function applyGlyphContoursAndLsbUpdate(
  target: GlyphData,
  newContours: PathContour[],
  newLsb: number,
  nextRefs: GlyphComponentRef[] | undefined
): GlyphData {
  const next: GlyphData = {
    ...target,
    contours: newContours,
    lsb: newLsb,
    modified: true,
  };
  if (nextRefs && nextRefs.length > 0) {
    next.componentRefs = nextRefs;
  } else {
    delete next.componentRefs;
  }
  delete next.pixelData;
  delete next.vectorContoursBackup;
  return next;
}

export function applyVerticalMetricsPatch(
  prevGlyph: GlyphData,
  patch: VerticalMetricsPatch
): GlyphData {
  const next: GlyphData = { ...prevGlyph, modified: true };
  if ('vertAdvanceHeight' in patch) {
    if (typeof patch.vertAdvanceHeight === 'number' && Number.isFinite(patch.vertAdvanceHeight) && patch.vertAdvanceHeight > 0) {
      next.vertAdvanceHeight = Math.round(patch.vertAdvanceHeight);
    } else {
      delete next.vertAdvanceHeight;
    }
  }
  if ('vertTopSideBearing' in patch) {
    if (typeof patch.vertTopSideBearing === 'number' && Number.isFinite(patch.vertTopSideBearing)) {
      next.vertTopSideBearing = Math.round(patch.vertTopSideBearing);
    } else {
      delete next.vertTopSideBearing;
    }
  }
  if ('vertOriginY' in patch) {
    if (typeof patch.vertOriginY === 'number' && Number.isFinite(patch.vertOriginY)) {
      next.vertOriginY = Math.round(patch.vertOriginY);
    } else {
      delete next.vertOriginY;
    }
  }
  return next;
}

export function applyAnchorsPatch(prevGlyph: GlyphData, anchors: GlyphAnchor[]): GlyphData {
  const next: GlyphData = { ...prevGlyph, modified: true };
  if (anchors.length > 0) {
    next.anchors = anchors;
  } else {
    delete next.anchors;
  }
  return next;
}

export function applyDraftLayersPatch(prevGlyph: GlyphData, draftLayers: DraftLayer[]): GlyphData {
  const next: GlyphData = { ...prevGlyph, modified: true };
  if (draftLayers.length > 0) {
    next.draftLayers = draftLayers;
  } else {
    delete next.draftLayers;
  }
  return next;
}

export function applyGlyphMetaPatch(
  prevGlyph: GlyphData,
  patch: { status?: GlyphStatus; colorLabel?: GlyphColorLabel | null; notes?: string; tags?: string[] }
): GlyphData {
  const next: GlyphData = { ...prevGlyph, modified: true };
  if ('status' in patch) {
    if (patch.status) {
      next.status = patch.status;
    } else {
      delete next.status;
    }
  }
  if ('colorLabel' in patch) {
    if (patch.colorLabel) {
      next.colorLabel = patch.colorLabel;
    } else {
      delete next.colorLabel;
    }
  }
  if ('notes' in patch) {
    const trimmed = typeof patch.notes === 'string' ? patch.notes.slice(0, 2000) : '';
    if (trimmed.length > 0) {
      next.notes = trimmed;
    } else {
      delete next.notes;
    }
  }
  if ('tags' in patch) {
    const cleaned = Array.isArray(patch.tags)
      ? Array.from(
          new Set(
            patch.tags
              .map((t) => (typeof t === 'string' ? t.trim().slice(0, 24) : ''))
              .filter((t) => t.length > 0)
          )
        ).slice(0, 20)
      : [];
    if (cleaned.length > 0) {
      next.tags = cleaned;
    } else {
      delete next.tags;
    }
  }
  return next;
}
