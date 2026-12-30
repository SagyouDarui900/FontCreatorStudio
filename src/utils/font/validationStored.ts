import {
  FontProject,
  GlyphAnchor,
  GlyphAnchorRole,
  GlyphComponentRef,
  GlyphData,
  IvsGlyphVariant,
  KerningClassPair,
  KerningGroup,
  PathContour,
  formatIvsVariantKey,
} from '../../types';
import { sanitizeStoredTraceSettings } from '../traceSettings';
import { copySafeOwnProperties, isDangerousObjectKey } from '../jsonSafety';
import { sanitizeGlyphColorLabel, sanitizeGlyphStatus } from '../glyphStatus';
import {
  DEFAULT_LINE_GAP,
  RemovedValidationCounts,
  StoredValidationReport,
  createEmptyRemovedCounts,
  isValidUnicode,
} from './validationShared';

/**
 * Validate and sanitize a stored FontProject loaded from LocalStorage or IndexedDB.
 * Returns the sanitized FontProject or null if corrupted.
 * The sanitized project keeps the FontProject shape; use
 * validateStoredFontProjectWithReport when the caller also needs the
 * counts of removed or replaced items and the warnings.
 */

/**
 * Validate one contour list the same way for base glyphs and IVS variant
 * glyphs (M7): drop non-object contours, non-object / non-finite nodes and
 * contours left with fewer than 2 nodes, counting each removal in
 * `removed` so the restore report matches the base-glyph counts.
 */
function validateContourList(rawContours: unknown, removed: RemovedValidationCounts): PathContour[] {
  const list = Array.isArray(rawContours) ? rawContours : [];
  const validContours: PathContour[] = [];
  for (let ci = 0; ci < list.length; ci++) {
    const c = list[ci];
    if (!c || typeof c !== 'object' || Array.isArray(c)) {
      removed.contours++;
      continue;
    }
    const rawNodes = Array.isArray((c as Record<string, unknown>).nodes)
      ? (c as Record<string, any>).nodes
      : [];
    const validNodes = [];
    for (let ni = 0; ni < rawNodes.length; ni++) {
      const n = rawNodes[ni];
      if (!n || typeof n !== 'object' || Array.isArray(n)) {
        removed.nodes++;
        continue;
      }
      if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) {
        removed.nodes++;
        continue;
      }
      const handleIn =
        n.handleIn && typeof n.handleIn === 'object' && Number.isFinite(n.handleIn.x) && Number.isFinite(n.handleIn.y)
          ? { x: n.handleIn.x, y: n.handleIn.y }
          : null;
      const handleOut =
        n.handleOut && typeof n.handleOut === 'object' && Number.isFinite(n.handleOut.x) && Number.isFinite(n.handleOut.y)
          ? { x: n.handleOut.x, y: n.handleOut.y }
          : null;
      validNodes.push({
        id: typeof n.id === 'string' ? n.id : `node_${ci}_${ni}`,
        x: n.x,
        y: n.y,
        type: (n.type === 'smooth' || n.type === 'symmetric' ? n.type : 'corner') as 'corner' | 'smooth' | 'symmetric',
        handleIn,
        handleOut,
      });
    }
    if (validNodes.length < 2) {
      removed.contours++;
      continue;
    }
    validContours.push({
      id: typeof (c as Record<string, unknown>).id === 'string' ? (c as Record<string, any>).id : `contour_${ci}`,
      nodes: validNodes,
      closed: Boolean((c as Record<string, unknown>).closed),
    });
  }
  return validContours;
}

function sanitizeComponentRefs(rawRefs: unknown): GlyphComponentRef[] | undefined {
  if (!Array.isArray(rawRefs) || rawRefs.length === 0) return undefined;
  const normalized: GlyphComponentRef[] = [];
  for (let i = 0; i < rawRefs.length; i++) {
    const r = rawRefs[i];
    if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
    const raw = r as Record<string, unknown>;
    if (raw.sourceType !== 'customPart' && raw.sourceType !== 'glyph') continue;
    if (typeof raw.sourceId !== 'string' || raw.sourceId.length === 0) continue;
    if (!Array.isArray(raw.contourIds)) continue;
    const contourIds = raw.contourIds.filter(
      (cid): cid is string => typeof cid === 'string' && cid.length > 0
    );
    if (contourIds.length === 0) continue;
    const offsetRaw = raw.offset as Record<string, unknown> | undefined;
    const scaleRaw = raw.scale as Record<string, unknown> | undefined;
    if (
      !offsetRaw ||
      typeof offsetRaw !== 'object' ||
      !Number.isFinite(offsetRaw.x) ||
      !Number.isFinite(offsetRaw.y) ||
      !scaleRaw ||
      typeof scaleRaw !== 'object' ||
      !Number.isFinite(scaleRaw.x) ||
      !Number.isFinite(scaleRaw.y)
    ) {
      continue;
    }
    const id = typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : `comp_ref_${i}`;
    normalized.push({
      id,
      sourceType: raw.sourceType,
      sourceId: raw.sourceId,
      contourIds,
      offset: { x: offsetRaw.x as number, y: offsetRaw.y as number },
      scale: { x: scaleRaw.x as number, y: scaleRaw.y as number },
      ...(typeof raw.rotationDeg === 'number' && Number.isFinite(raw.rotationDeg)
        ? { rotationDeg: raw.rotationDeg }
        : {}),
    });
  }
  return normalized.length > 0 ? normalized : undefined;
}

const VALID_ANCHOR_ROLES: ReadonlySet<GlyphAnchorRole> = new Set([
  'base',
  'mark',
  'dakuten',
  'handakuten',
  'accent',
]);

function sanitizeGlyphAnchors(rawAnchors: unknown): GlyphAnchor[] | undefined {
  if (!Array.isArray(rawAnchors) || rawAnchors.length === 0) return undefined;
  const out: GlyphAnchor[] = [];
  for (let i = 0; i < rawAnchors.length; i++) {
    const a = rawAnchors[i];
    if (!a || typeof a !== 'object' || Array.isArray(a)) continue;
    const raw = a as Record<string, unknown>;
    if (typeof raw.x !== 'number' || !Number.isFinite(raw.x)) continue;
    if (typeof raw.y !== 'number' || !Number.isFinite(raw.y)) continue;
    const id = typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : `anchor_${i}`;
    const name = typeof raw.name === 'string' && raw.name.trim().length > 0 ? raw.name.trim() : `anchor_${i + 1}`;
    const role =
      typeof raw.role === 'string' && VALID_ANCHOR_ROLES.has(raw.role as GlyphAnchorRole)
        ? (raw.role as GlyphAnchorRole)
        : undefined;
    out.push({
      id,
      name,
      x: Math.round(raw.x),
      y: Math.round(raw.y),
      ...(role ? { role } : {}),
    });
  }
  return out.length > 0 ? out : undefined;
}

function sanitizeOptionalPositiveInt(val: unknown): number | undefined {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? Math.round(val) : undefined;
}

function sanitizeOptionalInt(val: unknown): number | undefined {
  return typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : undefined;
}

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
  let sanitizedKerning: Record<string, number> | undefined;
  if (proj.kerning && typeof proj.kerning === 'object' && !Array.isArray(proj.kerning)) {
    sanitizedKerning = {};
    let droppedKerning = 0;
    for (const [pairKey, value] of Object.entries(proj.kerning)) {
      if (isDangerousObjectKey(pairKey)) {
        droppedKerning++;
        continue;
      }
      if (typeof value === 'number' && Number.isFinite(value)) {
        Object.defineProperty(sanitizedKerning, pairKey, {
          value,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      } else {
        droppedKerning++;
      }
    }
    if (droppedKerning > 0) {
      warnings.push(`無効なカーニング値を ${droppedKerning}件除外しました。`);
      removed.droppedKerning += droppedKerning;
    }
  }

  let sanitizedKerningGroups: KerningGroup[] | undefined;
  if (Array.isArray(proj.kerningGroups)) {
    sanitizedKerningGroups = [];
    for (const g of proj.kerningGroups) {
      if (!g || typeof g !== 'object' || Array.isArray(g)) continue;
      if (typeof g.id !== 'string' || !g.id) continue;
      const side = g.side === 'right' ? 'right' : g.side === 'left' ? 'left' : null;
      if (!side) continue;
      const unicodes = Array.isArray(g.glyphUnicodes)
        ? Array.from(new Set((g.glyphUnicodes as unknown[]).filter((u): u is number => isValidUnicode(u))))
        : [];
      sanitizedKerningGroups.push({
        id: g.id,
        name: typeof g.name === 'string' && g.name ? g.name : g.id,
        side,
        glyphUnicodes: unicodes,
      });
    }
  }

  let sanitizedKerningClassPairs: KerningClassPair[] | undefined;
  if (Array.isArray(proj.kerningClassPairs)) {
    sanitizedKerningClassPairs = [];
    for (const r of proj.kerningClassPairs) {
      if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
      if (
        typeof r.id !== 'string' ||
        !r.id ||
        typeof r.leftGroupId !== 'string' ||
        !r.leftGroupId ||
        typeof r.rightGroupId !== 'string' ||
        !r.rightGroupId ||
        typeof r.amount !== 'number' ||
        !Number.isFinite(r.amount)
      ) {
        continue;
      }
      sanitizedKerningClassPairs.push({
        id: r.id,
        leftGroupId: r.leftGroupId,
        rightGroupId: r.rightGroupId,
        amount: Math.round(r.amount),
        enabled: r.enabled !== false,
      });
    }
  }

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

  // IVS variants sanitization
  let sanitizedIvsVariants: Record<string, IvsGlyphVariant> | undefined;
  if (proj.ivsVariants && typeof proj.ivsVariants === 'object' && !Array.isArray(proj.ivsVariants)) {
    sanitizedIvsVariants = {};
    let droppedIvs = 0;
    for (const [, rawVariant] of Object.entries(proj.ivsVariants)) {
      if (!rawVariant || typeof rawVariant !== 'object' || Array.isArray(rawVariant)) {
        droppedIvs++;
        continue;
      }
      const v = rawVariant as Record<string, any>;
      if (!isValidUnicode(v.baseUnicode) || !isValidUnicode(v.selectorCode)) {
        droppedIvs++;
        continue;
      }
      const g = v.glyph as Record<string, any> | undefined;
      if (!g || typeof g !== 'object' || Array.isArray(g)) {
        droppedIvs++;
        continue;
      }
      const advValid = typeof g.advanceWidth === 'number' && Number.isFinite(g.advanceWidth) && g.advanceWidth > 0;
      const lsbValid = typeof g.lsb === 'number' && Number.isFinite(g.lsb);
      const validContours = validateContourList(g.contours, removed);
      let validPixelData = undefined;
      if (g.pixelData && typeof g.pixelData === 'object' && !Array.isArray(g.pixelData)) {
        const p = g.pixelData;
        if (
          typeof p.width === 'number' && Number.isInteger(p.width) && p.width > 0 &&
          typeof p.height === 'number' && Number.isInteger(p.height) && p.height > 0 &&
          Array.isArray(p.data) && p.data.length === p.width * p.height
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
      const normalizedKey = formatIvsVariantKey(v.baseUnicode, v.selectorCode);
      const baseHex = v.baseUnicode.toString(16).toUpperCase().padStart(4, '0');
      const selHex = v.selectorCode.toString(16).toUpperCase().padStart(4, '0');
      const validIvsComponentRefs = sanitizeComponentRefs(g.componentRefs);
      const validIvsAnchors = sanitizeGlyphAnchors(g.anchors);
      const validIvsVertAdv = sanitizeOptionalPositiveInt(g.vertAdvanceHeight);
      const validIvsVertTsb = sanitizeOptionalInt(g.vertTopSideBearing);
      const validIvsVertOrigY = sanitizeOptionalInt(g.vertOriginY);
      const validIvsStatus = sanitizeGlyphStatus(g.status);
      const validIvsColorLabel = sanitizeGlyphColorLabel(g.colorLabel);
      const validIvsTags = Array.isArray(g.tags)
        ? Array.from(
            new Set(
              g.tags
                .filter((t: unknown): t is string => typeof t === 'string')
                .map((t) => t.trim().slice(0, 24))
                .filter((t) => t.length > 0)
            )
          ).slice(0, 20)
        : undefined;

      sanitizedIvsVariants[normalizedKey] = {
        id: normalizedKey,
        baseUnicode: v.baseUnicode,
        selectorCode: v.selectorCode,
        ...(typeof v.collection === 'string' && v.collection ? { collection: v.collection } : {}),
        ...(typeof v.note === 'string' && v.note ? { note: v.note } : {}),
        ...(typeof v.updatedAt === 'number' && Number.isFinite(v.updatedAt) ? { updatedAt: v.updatedAt } : {}),
        glyph: {
          unicode: v.baseUnicode,
          char: typeof g.char === 'string' ? g.char : String.fromCodePoint(v.baseUnicode),
          name: typeof g.name === 'string' ? g.name : `uni${baseHex}.u${selHex}`,
          advanceWidth: advValid ? g.advanceWidth : sanitizedUpm,
          lsb: lsbValid ? g.lsb : Math.round(sanitizedUpm * 0.05),
          contours: validContours,
          // M7: an IVS glyph keeps the same fields as a base glyph.
          // notes and vectorContoursBackup used to be dropped on every
          // restore; the backup goes through the same contour validation.
          ...(typeof g.notes === 'string' ? { notes: g.notes } : {}),
          ...(Array.isArray(g.vectorContoursBackup)
            ? { vectorContoursBackup: validateContourList(g.vectorContoursBackup, removed) }
            : {}),
          ...(validPixelData ? { pixelData: validPixelData } : {}),
          ...(validIvsComponentRefs ? { componentRefs: validIvsComponentRefs } : {}),
          ...(validIvsAnchors ? { anchors: validIvsAnchors } : {}),
          ...(validIvsVertAdv !== undefined ? { vertAdvanceHeight: validIvsVertAdv } : {}),
          ...(validIvsVertTsb !== undefined ? { vertTopSideBearing: validIvsVertTsb } : {}),
          ...(validIvsVertOrigY !== undefined ? { vertOriginY: validIvsVertOrigY } : {}),
          ...(validIvsStatus ? { status: validIvsStatus } : {}),
          ...(validIvsColorLabel ? { colorLabel: validIvsColorLabel } : {}),
          ...(validIvsTags && validIvsTags.length > 0 ? { tags: validIvsTags } : {}),
          modified: g.modified !== undefined ? Boolean(g.modified) : validContours.length > 0,
          ...(typeof g.locked === 'boolean' ? { locked: g.locked } : {}),
        },
      };
    }
    if (droppedIvs > 0) {
      warnings.push(`無効なIVS異体字データを ${droppedIvs}件除外しました。`);
    }
  }

  let sanitizedInternalGlyphs: Record<string, any> | undefined;
  if (proj.internalGlyphs && typeof proj.internalGlyphs === 'object' && !Array.isArray(proj.internalGlyphs)) {
    sanitizedInternalGlyphs = {};
    for (const [internalId, rawInternal] of Object.entries(proj.internalGlyphs)) {
      if (
        !internalId ||
        isDangerousObjectKey(internalId) ||
        !rawInternal ||
        typeof rawInternal !== 'object' ||
        Array.isArray(rawInternal)
      ) {
        continue;
      }
      const g = rawInternal as Record<string, any>;
      const advValid = typeof g.advanceWidth === 'number' && Number.isFinite(g.advanceWidth) && g.advanceWidth > 0;
      const lsbValid = typeof g.lsb === 'number' && Number.isFinite(g.lsb);
      const validContours = validateContourList(g.contours, removed);
      Object.defineProperty(sanitizedInternalGlyphs, internalId, {
        value: {
          ...copySafeOwnProperties(g),
          unicode: typeof g.unicode === 'number' && Number.isFinite(g.unicode) ? g.unicode : 0,
          char: typeof g.char === 'string' ? g.char : '',
          name: typeof g.name === 'string' && g.name ? g.name : internalId,
          advanceWidth: advValid ? g.advanceWidth : sanitizedUpm,
          lsb: lsbValid ? g.lsb : Math.round(sanitizedUpm * 0.05),
          contours: validContours,
        },
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }

  const sanitizedTraceSettings = sanitizeStoredTraceSettings(proj.traceSettings);

  let sanitizedMasters: FontProject['masters'] | undefined;
  if (Array.isArray(proj.masters) && proj.masters.length > 0) {
    const validMasters: NonNullable<FontProject['masters']> = [];
    for (let mi = 0; mi < proj.masters.length; mi++) {
      const m = proj.masters[mi];
      if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
      const raw = m as Record<string, unknown>;
      const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `master_${mi}`;
      const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : `マスター ${mi + 1}`;
      const rawMGlyphs = raw.glyphs && typeof raw.glyphs === 'object' && !Array.isArray(raw.glyphs)
        ? (raw.glyphs as Record<string, unknown>)
        : {};
      const mGlyphs: Record<number, GlyphData> = {};
      const dummyRemoved = createEmptyRemovedCounts();
      for (const [gk, gv] of Object.entries(rawMGlyphs)) {
        const u = Number(gk);
        if (!Number.isFinite(u) || u < 0 || !gv || typeof gv !== 'object' || Array.isArray(gv)) continue;
        const gObj = gv as Record<string, unknown>;
        const contours = validateContourList(gObj.contours, dummyRemoved);
        mGlyphs[u] = {
          unicode: u,
          char: typeof gObj.char === 'string' ? gObj.char : '',
          name: typeof gObj.name === 'string' && gObj.name ? gObj.name : `uni${u.toString(16).toUpperCase().padStart(4, '0')}`,
          advanceWidth: typeof gObj.advanceWidth === 'number' && Number.isFinite(gObj.advanceWidth) ? gObj.advanceWidth : sanitizedUpm,
          lsb: typeof gObj.lsb === 'number' && Number.isFinite(gObj.lsb) ? gObj.lsb : Math.round(sanitizedUpm * 0.05),
          modified: Boolean(gObj.modified),
          contours,
        };
      }
      const axisTag =
        raw.axisTag === 'wght' || raw.axisTag === 'wdth' || raw.axisTag === 'slnt' || raw.axisTag === 'opsz'
          ? raw.axisTag
          : undefined;
      const axisValue = typeof raw.axisValue === 'number' && Number.isFinite(raw.axisValue) ? raw.axisValue : undefined;
      validMasters.push({
        id,
        name,
        ...(axisTag ? { axisTag } : {}),
        ...(axisValue !== undefined ? { axisValue } : {}),
        glyphs: mGlyphs,
        updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
      });
    }
    if (validMasters.length > 0) sanitizedMasters = validMasters;
  }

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
