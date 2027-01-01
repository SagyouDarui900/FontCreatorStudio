import { FontProject } from '../../types';
import { sanitizeStoredTraceSettings } from '../traceSettings';
import { copySafeOwnProperties } from '../jsonSafety';
import { sanitizeGlyphColorLabel, sanitizeGlyphStatus } from '../glyphStatus';
import {
  DEFAULT_LINE_GAP,
  StoredValidationReport,
  createEmptyRemovedCounts,
  isValidUnicode,
} from './validationShared';
import {
  sanitizeComponentRefs,
  sanitizeGlyphAnchors,
  sanitizeOptionalInt,
  sanitizeOptionalPositiveInt,
  validateContourList,
} from './validationStoredHelpers';
import {
  sanitizeInternalGlyphsSection,
  sanitizeIvsVariantsSection,
  sanitizeKerningSection,
  sanitizeMastersSection,
} from './validationStoredSections';

/**
 * Validate and sanitize a stored FontProject loaded from LocalStorage or IndexedDB.
 * Returns the sanitized FontProject or null if corrupted.
 * The sanitized project keeps the FontProject shape; use
 * validateStoredFontProjectWithReport when the caller also needs the
 * counts of removed or replaced items and the warnings.
 */
export function validateStoredFontProject(data: unknown): FontProject | null {
  return validateStoredFontProjectWithReport(data)?.project ?? null;
}

/**
 * Validate and sanitize a stored FontProject, with a report of what was
 * removed or replaced during sanitization. Returns null if corrupted.
 */
export function validateStoredFontProjectWithReport(data: unknown): StoredValidationReport | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }

  const proj = data as Record<string, any>;

  // Metadata check
  if (!proj.metadata || typeof proj.metadata !== 'object' || Array.isArray(proj.metadata)) {
    return null;
  }
  const upm = proj.metadata.unitsPerEm;
  if (typeof upm !== 'number' || !Number.isFinite(upm) || upm <= 0) {
    return null;
  }
  // The UPM used for sanitization fallbacks, clamped to the same
  // 16..16384 range compileFont uses, so a stored project with an
  // out-of-range UPM gets fallbacks in the units the compiler writes.
  const sanitizedUpm = Math.max(16, Math.min(16384, Math.round(upm)));

  // Glyphs check
  if (!proj.glyphs || typeof proj.glyphs !== 'object' || Array.isArray(proj.glyphs)) {
    return null;
  }

  const removed = createEmptyRemovedCounts();
  const warnings: string[] = [];
  const removedGlyphLabels: string[] = [];
  // Label a dropped glyph for the notice: prefer the stored char, else the
  // key / unicode as U+XXXX, so the user can tell which glyph was lost.
  const glyphLabel = (raw: Record<string, any> | null, key: string): string => {
    if (raw && typeof raw.char === 'string' && raw.char) return raw.char;
    const code = raw && typeof raw.unicode === 'number' && Number.isFinite(raw.unicode)
      ? raw.unicode
      : Number(key);
    if (Number.isInteger(code) && code > 0) {
      return `U+${code.toString(16).toUpperCase()}`;
    }
    return key;
  };

  // Metadata: replace non-finite values with defaults and notify.
  // The defaults scale with the project's UPM, matching the compiler
  // and screen fallbacks (ascender 0.8, descender -0.2, capHeight 0.7,
  // xHeight 0.5 em), instead of the fixed 1000-UPM values. lineGap
  // keeps its fixed default of 100: the compiler falls back to 0, and
  // no UPM-proportional line-gap default exists elsewhere.
  const sanitizedMetadata: Record<string, unknown> = copySafeOwnProperties(
    proj.metadata as Record<string, unknown>
  );
  const metadataDefaults: Record<string, number> = {
    ascender: Math.round(sanitizedUpm * 0.8),
    descender: Math.round(sanitizedUpm * -0.2),
    capHeight: Math.round(sanitizedUpm * 0.7),
    xHeight: Math.round(sanitizedUpm * 0.5),
    lineGap: DEFAULT_LINE_GAP,
  };
  const metadataLabels: Record<string, string> = {
    ascender: 'アセンダ',
    descender: 'ディセンダ',
    capHeight: 'キャップハイト',
    xHeight: 'xハイト',
    lineGap: '行間',
  };
  for (const [key, fallback] of Object.entries(metadataDefaults)) {
    const value = sanitizedMetadata[key];
    if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value))) {
      warnings.push(`メタデータの${metadataLabels[key]}が無効だったため、既定値（${fallback}）に置き換えました。`);
      sanitizedMetadata[key] = fallback;
      removed.replacedMetadata++;
    }
  }
  // String fields: the defaults match createDefaultProject so a loaded
  // project does not silently get different values from a new project.
  // Replacements are warned about instead of happening silently.
  const stringFieldDefaults: Record<string, string> = {
    familyName: '手書きフォント',
    styleName: 'Regular',
    designer: '',
    copyright: '',
    version: 'Version 1.000',
  };
  const stringFieldLabels: Record<string, string> = {
    familyName: 'フォント名',
    styleName: 'スタイル名',
    designer: '作者名',
    copyright: '著作権表示',
    version: 'バージョン',
  };
  for (const [key, fallback] of Object.entries(stringFieldDefaults)) {
    if (typeof sanitizedMetadata[key] !== 'string') {
      warnings.push(
        `メタデータの${stringFieldLabels[key]}が無効だったため、既定値（${fallback || '（空）'}）に置き換えました。`
      );
      sanitizedMetadata[key] = fallback;
      removed.replacedMetadata++;
    }
  }

  // Kerning: drop entries whose value is not a finite number and notify.
  const { sanitizedKerning, sanitizedKerningGroups, sanitizedKerningClassPairs } =
    sanitizeKerningSection(proj, removed, warnings);

  const validatedGlyphs: Record<number, any> = {};
  const seenUnicodes = new Set<number>();

  for (const [key, rawGlyph] of Object.entries(proj.glyphs)) {
    const unicodeNum = Number(key);
    if (!Number.isInteger(unicodeNum) || unicodeNum <= 0) {
      removed.glyphs++;
      removedGlyphLabels.push(glyphLabel(rawGlyph as Record<string, any> | null, key));
      continue;
    }
    if (!rawGlyph || typeof rawGlyph !== 'object' || Array.isArray(rawGlyph)) {
      removed.glyphs++;
      removedGlyphLabels.push(glyphLabel(null, key));
      continue;
    }

    const g = rawGlyph as Record<string, any>;
    if (!isValidUnicode(g.unicode)) {
      removed.glyphs++;
      removedGlyphLabels.push(glyphLabel(g, key));
      continue;
    }
    if (unicodeNum !== g.unicode) {
      removed.glyphs++;
      removedGlyphLabels.push(glyphLabel(g, key));
      warnings.push(
        `格納キー（${key}）とUnicode値（${g.unicode}）が一致しないグリフデータを除外しました。`
      );
      continue;
    }
    if (seenUnicodes.has(g.unicode)) {
      removed.glyphs++;
      removedGlyphLabels.push(glyphLabel(g, key));
      warnings.push(
        `重複しているUnicode（U+${g.unicode.toString(16).toUpperCase()}）のグリフデータを除外しました。`
      );
      continue;
    }
    seenUnicodes.add(g.unicode);

    // AdvanceWidth & LSB
    const advValid = typeof g.advanceWidth === 'number' && Number.isFinite(g.advanceWidth) && g.advanceWidth > 0;
    const lsbValid = typeof g.lsb === 'number' && Number.isFinite(g.lsb);
    if (!advValid) removed.replacedAdvanceWidth++;
    if (!lsbValid) removed.replacedLsb++;
    const advWidth = advValid ? g.advanceWidth : sanitizedUpm;
    // The lsb fallback scales with the project UPM (0.05 em), as in
    // the compiler's .notdef margin, instead of the fixed 50 of a
    // 1000-UPM project.
    const lsb = lsbValid ? g.lsb : Math.round(sanitizedUpm * 0.05);

    // Contours check (shared with IVS variants, see validateContourList).
    const validContours = validateContourList(g.contours, removed);

    // PixelData check
    let validPixelData = undefined;
    if (g.pixelData && typeof g.pixelData === 'object' && !Array.isArray(g.pixelData)) {
      const p = g.pixelData;
      if (
        typeof p.width === 'number' &&
        Number.isInteger(p.width) &&
        p.width > 0 &&
        typeof p.height === 'number' &&
        Number.isInteger(p.height) &&
        p.height > 0 &&
        Array.isArray(p.data) &&
        p.data.length === p.width * p.height
      ) {
        validPixelData = {
          width: p.width,
          height: p.height,
          data: p.data.map((d: any) => (d ? 1 : 0)),
          shape: p.shape,
        };
      } else {
        removed.removedPixelData++;
      }
    }

    const validComponentRefs = sanitizeComponentRefs(g.componentRefs);
    const validAnchors = sanitizeGlyphAnchors(g.anchors);
    const validVertAdvanceHeight = sanitizeOptionalPositiveInt(g.vertAdvanceHeight);
    const validVertTopSideBearing = sanitizeOptionalInt(g.vertTopSideBearing);
    const validVertOriginY = sanitizeOptionalInt(g.vertOriginY);
    const validStatus = sanitizeGlyphStatus(g.status);
    const validColorLabel = sanitizeGlyphColorLabel(g.colorLabel);
    const validNotes = typeof g.notes === 'string' && g.notes.length > 0 ? g.notes.slice(0, 2000) : undefined;
    const validTags = Array.isArray(g.tags)
      ? Array.from(
          new Set(
            g.tags
              .filter((t: unknown): t is string => typeof t === 'string')
              .map((t) => t.trim().slice(0, 24))
              .filter((t) => t.length > 0)
          )
        ).slice(0, 20)
      : undefined;

    validatedGlyphs[unicodeNum] = {
      ...copySafeOwnProperties(g),
      unicode: g.unicode,
      char: typeof g.char === 'string' ? g.char : String.fromCodePoint(g.unicode),
      name: typeof g.name === 'string' ? g.name : `uni${g.unicode.toString(16).toUpperCase().padStart(4, '0')}`,
      advanceWidth: advWidth,
      lsb: lsb,
      contours: validContours,
      pixelData: validPixelData,
      ...(validComponentRefs ? { componentRefs: validComponentRefs } : {}),
      ...(validAnchors ? { anchors: validAnchors } : {}),
      ...(validVertAdvanceHeight !== undefined ? { vertAdvanceHeight: validVertAdvanceHeight } : {}),
      ...(validVertTopSideBearing !== undefined ? { vertTopSideBearing: validVertTopSideBearing } : {}),
      ...(validVertOriginY !== undefined ? { vertOriginY: validVertOriginY } : {}),
      ...(validStatus ? { status: validStatus } : {}),
      ...(validColorLabel ? { colorLabel: validColorLabel } : {}),
      ...(validNotes !== undefined ? { notes: validNotes } : {}),
      ...(validTags && validTags.length > 0 ? { tags: validTags } : {}),
    };
    if (!validComponentRefs && 'componentRefs' in validatedGlyphs[unicodeNum]) {
      delete validatedGlyphs[unicodeNum].componentRefs;
    }
    if (!validAnchors && 'anchors' in validatedGlyphs[unicodeNum]) {
      delete validatedGlyphs[unicodeNum].anchors;
    }
    if (validVertAdvanceHeight === undefined && 'vertAdvanceHeight' in validatedGlyphs[unicodeNum]) {
      delete validatedGlyphs[unicodeNum].vertAdvanceHeight;
    }
    if (validVertTopSideBearing === undefined && 'vertTopSideBearing' in validatedGlyphs[unicodeNum]) {
      delete validatedGlyphs[unicodeNum].vertTopSideBearing;
    }
    if (validVertOriginY === undefined && 'vertOriginY' in validatedGlyphs[unicodeNum]) {
      delete validatedGlyphs[unicodeNum].vertOriginY;
    }
    if (!validStatus && 'status' in validatedGlyphs[unicodeNum]) {
      delete validatedGlyphs[unicodeNum].status;
    }
    if (!validColorLabel && 'colorLabel' in validatedGlyphs[unicodeNum]) {
      delete validatedGlyphs[unicodeNum].colorLabel;
    }
    if (validNotes === undefined && 'notes' in validatedGlyphs[unicodeNum]) {
      delete validatedGlyphs[unicodeNum].notes;
    }
    if ((!validTags || validTags.length === 0) && 'tags' in validatedGlyphs[unicodeNum]) {
      delete validatedGlyphs[unicodeNum].tags;
    }
  }

  const sanitizedIvsVariants = sanitizeIvsVariantsSection(
    proj.ivsVariants,
    sanitizedUpm,
    removed,
    warnings
  );
  const sanitizedInternalGlyphs = sanitizeInternalGlyphsSection(
    proj.internalGlyphs,
    sanitizedUpm,
    removed
  );
  const sanitizedTraceSettings = sanitizeStoredTraceSettings(proj.traceSettings);
  const sanitizedMasters = sanitizeMastersSection(proj.masters, sanitizedUpm);

  const project = {
    ...copySafeOwnProperties(proj),
    metadata: sanitizedMetadata,
    glyphs: validatedGlyphs,
    ...(sanitizedIvsVariants !== undefined ? { ivsVariants: sanitizedIvsVariants } : {}),
    ...(sanitizedInternalGlyphs !== undefined ? { internalGlyphs: sanitizedInternalGlyphs } : {}),
    ...(sanitizedKerning !== undefined ? { kerning: sanitizedKerning } : {}),
    ...(sanitizedKerningGroups !== undefined ? { kerningGroups: sanitizedKerningGroups } : {}),
    ...(sanitizedKerningClassPairs !== undefined ? { kerningClassPairs: sanitizedKerningClassPairs } : {}),
    ...(sanitizedMasters !== undefined ? { masters: sanitizedMasters } : {}),
    // Trace settings: keep the image-free settings, drop any stored image
    // data URLs and sanitize the values.
    ...(sanitizedTraceSettings !== undefined ? { traceSettings: sanitizedTraceSettings } : {}),
  } as unknown as FontProject;

  return { project, removed, warnings, removedGlyphLabels };
}
