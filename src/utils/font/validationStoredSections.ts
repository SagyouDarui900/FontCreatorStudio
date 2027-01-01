import {
  FontProject,
  GlyphData,
  IvsGlyphVariant,
  KerningClassPair,
  KerningGroup,
  formatIvsVariantKey,
} from '../../types';
import { copySafeOwnProperties, isDangerousObjectKey } from '../jsonSafety';
import { sanitizeGlyphColorLabel, sanitizeGlyphStatus } from '../glyphStatus';
import {
  RemovedValidationCounts,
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

export function sanitizeKerningSection(
  proj: Record<string, any>,
  removed: RemovedValidationCounts,
  warnings: string[]
): {
  sanitizedKerning?: Record<string, number>;
  sanitizedKerningGroups?: KerningGroup[];
  sanitizedKerningClassPairs?: KerningClassPair[];
} {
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

  return { sanitizedKerning, sanitizedKerningGroups, sanitizedKerningClassPairs };
}

export function sanitizeIvsVariantsSection(
  rawIvsVariants: unknown,
  sanitizedUpm: number,
  removed: RemovedValidationCounts,
  warnings: string[]
): Record<string, IvsGlyphVariant> | undefined {
  if (!rawIvsVariants || typeof rawIvsVariants !== 'object' || Array.isArray(rawIvsVariants)) {
    return undefined;
  }
  const sanitizedIvsVariants: Record<string, IvsGlyphVariant> = {};
  let droppedIvs = 0;
  for (const [, rawVariant] of Object.entries(rawIvsVariants)) {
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
  return sanitizedIvsVariants;
}

export function sanitizeInternalGlyphsSection(
  rawInternalGlyphs: unknown,
  sanitizedUpm: number,
  removed: RemovedValidationCounts
): Record<string, any> | undefined {
  if (!rawInternalGlyphs || typeof rawInternalGlyphs !== 'object' || Array.isArray(rawInternalGlyphs)) {
    return undefined;
  }
  const sanitizedInternalGlyphs: Record<string, any> = {};
  for (const [internalId, rawInternal] of Object.entries(rawInternalGlyphs)) {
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
  return sanitizedInternalGlyphs;
}

export function sanitizeMastersSection(
  rawMasters: unknown,
  sanitizedUpm: number
): FontProject['masters'] | undefined {
  if (!Array.isArray(rawMasters) || rawMasters.length === 0) {
    return undefined;
  }
  const validMasters: NonNullable<FontProject['masters']> = [];
  for (let mi = 0; mi < rawMasters.length; mi++) {
    const m = rawMasters[mi];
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
  return validMasters.length > 0 ? validMasters : undefined;
}
