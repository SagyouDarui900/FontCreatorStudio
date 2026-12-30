import * as opentype from 'opentype.js';
import type {
  FontProject,
  GlyphAnchorRole,
  PathContour,
} from '../../types';
import {
  rotateContours,
  transformContours,
  getContoursBoundingBox,
  normalizeGlyphContoursWinding,
  unionContours,
} from '../path';
import { pixelGridToContours, normalizePixelGrid } from '../pixelFontUtils';
import { isAsymmetricOrPunctuationGlyph } from './constants';
import { parseKerningPairKey } from './validation';
import { contoursToOpenTypePath } from './paths';
import { computeGlyphSafeScale } from './metrics';
import type { CmapFormat14Mapping } from './cmapTable';
import { transformGlyphAnchorToFontSpace } from './feaParser';
import {
  type CompileFontOptions,
  getOpenTypePathXBounds,
  getOpenTypePathYBounds,
  safeFromCodePoint,
  sanitizeNonFiniteContourHandles,
  sanitizePostScriptGlyphName,
  uniqueGlyphName,
} from './compilerHelpers';

export interface CompiledGlyphProgressInfo {
  percent: number;
  stage: string;
}

export interface VerticalDerivSpec {
  targetUnicode: number;
  sourceUnicode: number;
  action: 'rotate90' | 'shiftTopRight';
  targetName?: string;
}

export interface VertSubstPairEntry {
  srcUnicode: number;
  targetUnicode: number;
  action?: 'rotate90' | 'shiftTopRight';
  srcIndex?: number;
  vertIndex?: number;
}

export const VERTICAL_DERIVATIONS: VerticalDerivSpec[] = [
  { targetUnicode: 0xfe31, sourceUnicode: 0x30fc, action: 'rotate90' }, // 長音符 ー -> ︱
  { targetUnicode: 0xfe33, sourceUnicode: 0x2015, action: 'rotate90' }, // ダッシュ ― -> ︳
  { targetUnicode: 0xfe41, sourceUnicode: 0x300c, action: 'rotate90' }, // 鉤括弧 「 -> ﹁
  { targetUnicode: 0xfe42, sourceUnicode: 0x300d, action: 'rotate90' }, // 鉤括弧 」 -> ﹂
  { targetUnicode: 0xfe43, sourceUnicode: 0x300e, action: 'rotate90' }, // 二重鉤括弧 『 -> ﹃
  { targetUnicode: 0xfe44, sourceUnicode: 0x300f, action: 'rotate90' }, // 二重鉤括弧 』 -> ﹄
  { targetUnicode: 0xfe35, sourceUnicode: 0xff08, action: 'rotate90' }, // 丸括弧 （ -> ︵
  { targetUnicode: 0xfe36, sourceUnicode: 0xff09, action: 'rotate90' }, // 丸括弧 ） -> ︶
  { targetUnicode: 0xfe3b, sourceUnicode: 0x3010, action: 'rotate90' }, // 隅付き括弧 【 -> ︻
  { targetUnicode: 0xfe3c, sourceUnicode: 0x3011, action: 'rotate90' }, // 隅付き括弧 】 -> ︼
  { targetUnicode: 0xfe39, sourceUnicode: 0x3014, action: 'rotate90' }, // 亀甲括弧 〔 -> ︹
  { targetUnicode: 0xfe3a, sourceUnicode: 0x3015, action: 'rotate90' }, // 亀甲括弧 〕 -> ︺
  { targetUnicode: 0xfe3f, sourceUnicode: 0x3008, action: 'rotate90' }, // 山括弧 〈 -> ︿
  { targetUnicode: 0xfe40, sourceUnicode: 0x3009, action: 'rotate90' }, // 山括弧 〉 -> ﹀
  { targetUnicode: 0xfe3d, sourceUnicode: 0x300a, action: 'rotate90' }, // 二重山括弧 《 -> ︽
  { targetUnicode: 0xfe3e, sourceUnicode: 0x300b, action: 'rotate90' }, // 二重山括弧 》 -> ︾
  { targetUnicode: 0xfe11, sourceUnicode: 0x3001, action: 'shiftTopRight' }, // 読点 、 -> ︑
  { targetUnicode: 0xfe12, sourceUnicode: 0x3002, action: 'shiftTopRight' }, // 句点 。 -> ︒
  { targetUnicode: 0xfe19, sourceUnicode: 0x2026, action: 'rotate90' }, // 三点リーダー … -> ︙
  { targetUnicode: 0xfe4f, sourceUnicode: 0x301c, action: 'rotate90' }, // 波ダッシュ 〜 -> ﹏
  { targetUnicode: 0xfe37, sourceUnicode: 0xff5b, action: 'rotate90' }, // 全角波括弧 ｛ -> ︷
  { targetUnicode: 0xfe38, sourceUnicode: 0xff5d, action: 'rotate90' }, // 全角波括弧 ｝ -> ︸
  { targetUnicode: 0xfe37, sourceUnicode: 0x007b, action: 'rotate90' }, // 半角波括弧 { -> ︷
  { targetUnicode: 0xfe38, sourceUnicode: 0x007d, action: 'rotate90' }, // 半角波括弧 } -> ︸
  { targetUnicode: 0xfe30, sourceUnicode: 0x2025, action: 'rotate90' }, // 二点リーダー ‥ -> ︰
];

export function buildNotdefGlyph(upm: number): opentype.Glyph {
  const notdefPath = new opentype.Path();
  // Draw standard rectangular box with cross for .notdef. Dimensions are
  // proportional to unitsPerEm (0.5 x 0.7 em, 0.05 em margin, 0.6 em
  // advance) instead of fixed 1000-UPM values.
  const boxWidth = Math.round(upm * 0.5);
  const boxHeight = Math.round(upm * 0.7);
  const margin = Math.round(upm * 0.05);
  const notdefInset = Math.round(upm * 0.04);
  notdefPath.moveTo(margin, 0);
  notdefPath.lineTo(boxWidth - margin, 0);
  notdefPath.lineTo(boxWidth - margin, boxHeight);
  notdefPath.lineTo(margin, boxHeight);
  notdefPath.close();
  // inner cut
  notdefPath.moveTo(margin + notdefInset, notdefInset);
  notdefPath.lineTo(margin + notdefInset, boxHeight - notdefInset);
  notdefPath.lineTo(boxWidth - margin - notdefInset, boxHeight - notdefInset);
  notdefPath.lineTo(boxWidth - margin - notdefInset, notdefInset);
  notdefPath.close();

  return new opentype.Glyph({
    name: '.notdef',
    unicode: 0,
    advanceWidth: Math.round(upm * 0.6),
    path: notdefPath,
  });
}

export function mergeCustomKerningIntoMap(
  configuredKerning: Record<string, number>,
  customKerningPairs: NonNullable<FontProject['openTypeFeatures']>['customKerningPairs'] | undefined
): void {
  const existingKeysByCodePair = new Map<string, string[]>();
  for (const existingKey of Object.keys(configuredKerning)) {
    const parsed = parseKerningPairKey(existingKey);
    if (parsed.left !== null && parsed.right !== null) {
      const cpKey = `${parsed.left}:${parsed.right}`;
      const list = existingKeysByCodePair.get(cpKey) ?? [];
      list.push(existingKey);
      existingKeysByCodePair.set(cpKey, list);
    }
  }
  for (const pair of customKerningPairs || []) {
    if (!pair.enabled || !Number.isFinite(pair.amount)) continue;
    // Invalid Unicode values are rejected by validateFontProject before
    // compilation; skip them here as well so fromCodePoint never throws.
    const firstChar = safeFromCodePoint(pair.firstUnicode);
    const secondChar = safeFromCodePoint(pair.secondUnicode);
    if (firstChar === null || secondChar === null) continue;
    const cpKey = `${pair.firstUnicode}:${pair.secondUnicode}`;
    const priorKeys = existingKeysByCodePair.get(cpKey);
    if (priorKeys) {
      for (const pk of priorKeys) {
        delete configuredKerning[pk];
      }
    }
    const key =
      firstChar === ',' || secondChar === ','
        ? `U+${pair.firstUnicode.toString(16).toUpperCase().padStart(4, '0')},U+${pair.secondUnicode.toString(16).toUpperCase().padStart(4, '0')}`
        : `${firstChar},${secondChar}`;
    configuredKerning[key] = pair.amount;
    existingKeysByCodePair.set(cpKey, [key]);
  }
}

export interface CompilePrimaryGlyphsParams {
  project: FontProject;
  options?: CompileFontOptions;
  upm: number;
  safeAscender: number;
  safeDescender: number;
  baselineY: number;
  exportScaleFactor: number;
  glyphsList: opentype.Glyph[];
  addedUnicodes: Set<number>;
  usedGlyphNames: Set<string>;
  reportProgress?: (p: CompiledGlyphProgressInfo) => void;
}

export interface CompilePrimaryGlyphsResult {
  minUnicode: number;
  maxUnicode: number;
  totalAdvanceWidth: number;
  countedAdvanceGlyphs: number;
  compiledGlyphDataByUnicode: Map<number, { contours: PathContour[]; advWidth: number }>;
  vertAdvanceOverrideByUnicode: Map<number, number>;
  vertAdvanceOverrideByGlyphIndex: Map<number, number>;
  vertTsbOverrideByUnicode: Map<number, number>;
  vertTsbOverrideByGlyphIndex: Map<number, number>;
  vertOriginYOverrideByUnicode: Map<number, number>;
  vertOriginYOverrideByGlyphIndex: Map<number, number>;
  originalBboxByUnicode: Map<number, { minY: number; maxY: number }>;
  transformedAnchorsByUnicode: Map<
    number,
    Array<{ name: string; role: GlyphAnchorRole; x: number; y: number }>
  >;
}

export function compilePrimaryGlyphsAndSpaces({
  project,
  options,
  upm,
  safeAscender,
  safeDescender,
  baselineY,
  exportScaleFactor,
  glyphsList,
  addedUnicodes,
  usedGlyphNames,
  reportProgress,
}: CompilePrimaryGlyphsParams): CompilePrimaryGlyphsResult {
  let minUnicode = 0xffff;
  let maxUnicode = 0;
  let totalAdvanceWidth = 0;
  let countedAdvanceGlyphs = 0;

  const glyphEntries = Object.values(project.glyphs);
  const compiledGlyphDataByUnicode = new Map<number, { contours: PathContour[]; advWidth: number }>();
  const vertAdvanceOverrideByUnicode = new Map<number, number>();
  const vertAdvanceOverrideByGlyphIndex = new Map<number, number>();
  const vertTsbOverrideByUnicode = new Map<number, number>();
  const vertTsbOverrideByGlyphIndex = new Map<number, number>();
  const vertOriginYOverrideByUnicode = new Map<number, number>();
  const vertOriginYOverrideByGlyphIndex = new Map<number, number>();
  // Unscaled bounding box per glyph, recorded before the export scale
  // is applied: stored palt/vpal lists are scaled with each glyph's
  // own safeScale after this loop.
  const originalBboxByUnicode = new Map<number, { minY: number; maxY: number }>();
  const transformedAnchorsByUnicode = new Map<
    number,
    Array<{ name: string; role: GlyphAnchorRole; x: number; y: number }>
  >();
  const totalGlyphEntries = Math.max(1, glyphEntries.length);
  const progressStep = Math.max(1, Math.floor(totalGlyphEntries / 25));

  for (let glyphIdx = 0; glyphIdx < glyphEntries.length; glyphIdx++) {
    const g = glyphEntries[glyphIdx];
    if (glyphIdx % progressStep === 0) {
      const pct = 5 + Math.round((glyphIdx / totalGlyphEntries) * 55);
      reportProgress?.({ percent: pct, stage: `グリフをコンパイル中 (${glyphIdx}/${glyphEntries.length})` });
    }
    if (!g || typeof g.unicode !== 'number' || isNaN(g.unicode) || g.unicode <= 0 || g.unicode > 0x10ffff) continue;
    if (addedUnicodes.has(g.unicode)) continue;

    let glyphContours = g.contours || [];
    const advWidth = Math.round(
      Number.isFinite(g.advanceWidth) && (g.advanceWidth ?? 0) > 0
        ? (g.advanceWidth ?? 1000)
        : (g.unicode > 255 ? upm : Math.round(upm / 2))
    );

    if (glyphContours.length === 0 && g.pixelData?.data && g.pixelData.width && g.pixelData.height) {
      const pGrid = normalizePixelGrid(g.pixelData.data);
      if (pGrid.some((val) => val === 1)) {
        glyphContours = pixelGridToContours(
          pGrid,
          g.pixelData.width,
          g.pixelData.height,
          upm,
          safeAscender,
          safeDescender,
          advWidth,
          g.pixelData.shape || project.pixelFontSettings?.dotShape || 'square',
          project.pixelFontSettings?.mergeContours !== false
        );
      }
    }

    const shouldBalance = options?.balanceSideBearings !== false;
    const shouldMerge = options?.mergeOverlaps === true;

    glyphContours = sanitizeNonFiniteContourHandles(
      glyphContours.filter((c) => Boolean(c && c.nodes && c.nodes.length >= 2))
    );

    let origBboxForAnchor:
      | { width: number; height: number; centerX: number; minX: number; minY: number; maxX: number; maxY: number }
      | undefined;
    let scaledCenterXForAnchor: number | undefined;
    let safeScaleForAnchor = exportScaleFactor;

    if (glyphContours.length > 0) {
      const origBbox = getContoursBoundingBox(glyphContours);
      origBboxForAnchor = origBbox;
      originalBboxByUnicode.set(g.unicode, origBbox);
      if (origBbox.width > 0 && origBbox.height > 0) {
        if (Math.abs(exportScaleFactor - 1.0) > 0.001) {
          const isAsymmetric = isAsymmetricOrPunctuationGlyph(g.unicode, g.char);
          const anchorX = (shouldBalance && !isAsymmetric) ? origBbox.centerX : advWidth / 2;
          const anchorY = Math.round(upm * 0.45);
          const safeScale = computeGlyphSafeScale(origBbox, upm, exportScaleFactor);
          safeScaleForAnchor = safeScale;

          glyphContours = transformContours(glyphContours, (p) => ({
            x: Math.round(anchorX + (p.x - anchorX) * safeScale),
            y: Math.round(anchorY + (p.y - anchorY) * safeScale),
          }));
        }

        if (shouldBalance && !isAsymmetricOrPunctuationGlyph(g.unicode, g.char)) {
          const scaledBbox = getContoursBoundingBox(glyphContours);
          scaledCenterXForAnchor = scaledBbox.centerX;
          if (scaledBbox.width > 0) {
            const targetCenter = advWidth / 2;
            const dx = Math.round(targetCenter - scaledBbox.centerX);
            if (Math.abs(dx) > 0) {
              glyphContours = transformContours(glyphContours, (p) => ({
                x: p.x + dx,
                y: p.y,
              }));
            }
          }
        }
      }

      if (shouldMerge && glyphContours.length > 0 && !g.pixelData) {
        try {
          glyphContours = unionContours(glyphContours, 1.2, true);
        } catch (e) {
          console.warn('Auto unionContours fallback for unicode', g.unicode, e);
        }
      }

      if (options?.normalizeWinding !== false) {
        glyphContours = normalizeGlyphContoursWinding(glyphContours);
      }
    }

    if (Array.isArray(g.anchors) && g.anchors.length > 0) {
      const charForAnchor = g.char || safeFromCodePoint(g.unicode) || '';
      const mapped = g.anchors
        .filter((a) => a && a.name && Number.isFinite(a.x) && Number.isFinite(a.y))
        .map((a) => {
          const pt = transformGlyphAnchorToFontSpace(
            a,
            g.unicode,
            charForAnchor,
            origBboxForAnchor,
            scaledCenterXForAnchor,
            advWidth,
            upm,
            baselineY,
            exportScaleFactor,
            shouldBalance,
            safeScaleForAnchor
          );
          return {
            name: a.name.trim(),
            role: (a.role || 'base') as GlyphAnchorRole,
            x: pt.x,
            y: pt.y,
          };
        });
      if (mapped.length > 0) {
        transformedAnchorsByUnicode.set(g.unicode, mapped);
      }
    }

    compiledGlyphDataByUnicode.set(g.unicode, { contours: glyphContours, advWidth });
    if (typeof g.vertAdvanceHeight === 'number' && Number.isFinite(g.vertAdvanceHeight) && g.vertAdvanceHeight > 0) {
      vertAdvanceOverrideByUnicode.set(g.unicode, Math.round(g.vertAdvanceHeight));
    }
    if (typeof g.vertTopSideBearing === 'number' && Number.isFinite(g.vertTopSideBearing)) {
      vertTsbOverrideByUnicode.set(g.unicode, Math.round(g.vertTopSideBearing));
    }
    if (typeof g.vertOriginY === 'number' && Number.isFinite(g.vertOriginY)) {
      vertOriginYOverrideByUnicode.set(g.unicode, Math.round(g.vertOriginY));
    }

    const path = contoursToOpenTypePath(glyphContours, baselineY);
    const rawGlyphName =
      g.name ||
      (g.char ? `uni${g.unicode.toString(16).toUpperCase().padStart(4, '0')}` : `glyph${g.unicode}`);
    const glyphName = uniqueGlyphName(
      usedGlyphNames,
      sanitizePostScriptGlyphName(rawGlyphName, `glyph${g.unicode}`)
    );

    const glyph = new opentype.Glyph({
      name: glyphName,
      unicode: g.unicode,
      advanceWidth: advWidth,
      path: path,
    });

    glyphsList.push(glyph);
    addedUnicodes.add(g.unicode);

    if (g.unicode < minUnicode) minUnicode = g.unicode;
    if (g.unicode > maxUnicode) maxUnicode = g.unicode;
    totalAdvanceWidth += advWidth;
    countedAdvanceGlyphs += 1;
  }

  // Ensure ASCII Space (U+0020 / 32) exists with valid width
  if (!addedUnicodes.has(32)) {
    const spaceWidth = Math.round(upm / 2);
    const spaceGlyph = new opentype.Glyph({
      name: uniqueGlyphName(usedGlyphNames, 'space'),
      unicode: 32,
      advanceWidth: spaceWidth,
      path: new opentype.Path(),
    });
    glyphsList.push(spaceGlyph);
    addedUnicodes.add(32);
    minUnicode = Math.min(minUnicode, 32);
    maxUnicode = Math.max(maxUnicode, 32);
    totalAdvanceWidth += spaceWidth;
    countedAdvanceGlyphs += 1;
  }

  // Ensure Fullwidth Space (U+3000 / 12288 / 全角空白) exists with full em width
  if (!addedUnicodes.has(12288)) {
    const fullSpaceWidth = upm;
    const fullSpaceGlyph = new opentype.Glyph({
      name: uniqueGlyphName(usedGlyphNames, 'space.fullwidth'),
      unicode: 12288,
      advanceWidth: fullSpaceWidth,
      path: new opentype.Path(),
    });
    glyphsList.push(fullSpaceGlyph);
    addedUnicodes.add(12288);
    minUnicode = Math.min(minUnicode, 12288);
    maxUnicode = Math.max(maxUnicode, 12288);
    totalAdvanceWidth += fullSpaceWidth;
    countedAdvanceGlyphs += 1;
  }

  return {
    minUnicode,
    maxUnicode,
    totalAdvanceWidth,
    countedAdvanceGlyphs,
    compiledGlyphDataByUnicode,
    vertAdvanceOverrideByUnicode,
    vertAdvanceOverrideByGlyphIndex,
    vertTsbOverrideByUnicode,
    vertTsbOverrideByGlyphIndex,
    vertOriginYOverrideByUnicode,
    vertOriginYOverrideByGlyphIndex,
    originalBboxByUnicode,
    transformedAnchorsByUnicode,
  };
}

export interface CompileVerticalDerivedGlyphsParams {
  project: FontProject;
  options?: CompileFontOptions;
  upm: number;
  baselineY: number;
  verticalWritingEnabled: boolean;
  substitutions?: NonNullable<NonNullable<FontProject['openTypeFeatures']>['verticalWriting']>['substitutions'];
  compiledGlyphDataByUnicode: Map<number, { contours: PathContour[]; advWidth: number }>;
  glyphsList: opentype.Glyph[];
  addedUnicodes: Set<number>;
  usedGlyphNames: Set<string>;
  vertAdvanceOverrideByUnicode: Map<number, number>;
  vertAdvanceOverrideByGlyphIndex: Map<number, number>;
  maxUnicode: number;
  totalAdvanceWidth: number;
  countedAdvanceGlyphs: number;
}

export function compileVerticalDerivedGlyphs({
  project,
  options,
  upm,
  baselineY,
  verticalWritingEnabled,
  substitutions,
  compiledGlyphDataByUnicode,
  glyphsList,
  addedUnicodes,
  usedGlyphNames,
  vertAdvanceOverrideByUnicode,
  vertAdvanceOverrideByGlyphIndex,
  maxUnicode,
  totalAdvanceWidth,
  countedAdvanceGlyphs,
}: CompileVerticalDerivedGlyphsParams): {
  vertSubstPairs: VertSubstPairEntry[];
  vertVariantGlyphIndexBySubId: Map<string, number>;
  maxUnicode: number;
  totalAdvanceWidth: number;
  countedAdvanceGlyphs: number;
} {
  const vertSubstPairs: VertSubstPairEntry[] = [];
  const disabledVerticalSubstitutions = new Set(
    (substitutions || [])
      .filter((sub) => !sub.enabled)
      .map((sub) => `${sub.sourceUnicode}:${sub.vertUnicode}`)
  );
  const explicitVertInternalSourceUnicodes = new Set(
    (substitutions || [])
      .filter((sub) => sub.enabled && typeof sub.vertInternalGlyphId === 'string' && sub.vertInternalGlyphId.length > 0)
      .map((sub) => sub.sourceUnicode)
  );

  // Body vertical center matches the Japanese virtual body scaling anchor (0.45 em).
  const vertBodyCenterY = Math.round(upm * 0.45);

  for (const deriv of VERTICAL_DERIVATIONS) {
    if (explicitVertInternalSourceUnicodes.has(deriv.sourceUnicode)) {
      continue;
    }
    const substitutionKey = `${deriv.sourceUnicode}:${deriv.targetUnicode}`;
    const substitutionEnabled =
      verticalWritingEnabled && !disabledVerticalSubstitutions.has(substitutionKey);

    if (project.glyphs[deriv.sourceUnicode] && substitutionEnabled) {
      vertSubstPairs.push({
        srcUnicode: deriv.sourceUnicode,
        targetUnicode: deriv.targetUnicode,
        action: deriv.action,
      });
    }

    if (
      substitutionEnabled &&
      !addedUnicodes.has(deriv.targetUnicode) &&
      project.glyphs[deriv.sourceUnicode]
    ) {
      const compiledSrc = compiledGlyphDataByUnicode.get(deriv.sourceUnicode);
      if (compiledSrc && compiledSrc.contours.length > 0) {
        let derivedContours: PathContour[] = [];
        if (deriv.action === 'rotate90') {
          const srcCenterX = compiledSrc.advWidth / 2;
          derivedContours = rotateContours(
            compiledSrc.contours,
            90,
            srcCenterX,
            vertBodyCenterY
          );
          const dx = Math.round(upm / 2 - srcCenterX);
          if (dx !== 0) {
            derivedContours = transformContours(derivedContours, (p) => ({
              x: p.x + dx,
              y: p.y,
            }));
          }
        } else if (deriv.action === 'shiftTopRight') {
          const bbox = getContoursBoundingBox(compiledSrc.contours);
          const targetX = Math.round(upm * 0.75);
          const targetY = Math.round(upm * 0.25);
          const dx = targetX - bbox.centerX;
          const dy = targetY - bbox.centerY;
          derivedContours = transformContours(compiledSrc.contours, (p) => ({
            x: Math.round(p.x + dx),
            y: Math.round(p.y + dy),
          }));
        }

        if (options?.mergeOverlaps === true && derivedContours.length > 1) {
          try {
            derivedContours = unionContours(derivedContours);
          } catch (e) {
            console.warn('Auto unionContours fallback for vertical derivative', deriv.targetUnicode, e);
          }
        }
        if (options?.normalizeWinding !== false) {
          derivedContours = normalizeGlyphContoursWinding(derivedContours);
        }

        const path = contoursToOpenTypePath(derivedContours, baselineY);
        const vertGlyph = new opentype.Glyph({
          name: uniqueGlyphName(
            usedGlyphNames,
            `vert_${deriv.targetUnicode.toString(16).toUpperCase()}`
          ),
          unicode: deriv.targetUnicode,
          advanceWidth: upm,
          path: path,
        });
        glyphsList.push(vertGlyph);
        addedUnicodes.add(deriv.targetUnicode);
        maxUnicode = Math.max(maxUnicode, deriv.targetUnicode);
        totalAdvanceWidth += upm;
        countedAdvanceGlyphs += 1;
      }
    }
  }

  const vertVariantGlyphIndexBySubId = new Map<string, number>();
  if (verticalWritingEnabled) {
    for (const sub of substitutions || []) {
      if (!sub.enabled) continue;
      if (sub.vertInternalGlyphId) continue;
      if (
        typeof sub.vertAdvanceHeight === 'number' &&
        Number.isFinite(sub.vertAdvanceHeight) &&
        sub.vertAdvanceHeight > 0
      ) {
        vertAdvanceOverrideByUnicode.set(sub.vertUnicode, Math.round(sub.vertAdvanceHeight));
      }

      const hasExplicitOffset =
        (typeof sub.xOffset === 'number' && Number.isFinite(sub.xOffset) && sub.xOffset !== 0) ||
        (typeof sub.yOffset === 'number' && Number.isFinite(sub.yOffset) && sub.yOffset !== 0);
      const isSameUnicodeVariant = sub.sourceUnicode === sub.vertUnicode;
      if (!isSameUnicodeVariant && !hasExplicitOffset) continue;

      const compiledSrc = compiledGlyphDataByUnicode.get(sub.sourceUnicode);
      if (!compiledSrc || compiledSrc.contours.length === 0) continue;

      const dx =
        typeof sub.xOffset === 'number' && Number.isFinite(sub.xOffset)
          ? Math.round(sub.xOffset)
          : isSameUnicodeVariant
          ? Math.round(upm * 0.08)
          : 0;
      const dy =
        typeof sub.yOffset === 'number' && Number.isFinite(sub.yOffset)
          ? Math.round(sub.yOffset)
          : isSameUnicodeVariant
          ? -Math.round(upm * 0.08)
          : 0;
      if (dx === 0 && dy === 0) continue;

      let variantContours = transformContours(compiledSrc.contours, (p) => ({
        x: Math.round(p.x + dx),
        y: Math.round(p.y + dy),
      }));
      if (options?.normalizeWinding !== false) {
        variantContours = normalizeGlyphContoursWinding(variantContours);
      }

      const variantIndex = glyphsList.length;
      const hex = sub.sourceUnicode.toString(16).toUpperCase().padStart(4, '0');
      const variantGlyph = new opentype.Glyph({
        name: uniqueGlyphName(usedGlyphNames, `uni${hex}.vert`),
        advanceWidth: upm,
        path: contoursToOpenTypePath(variantContours, baselineY),
      });
      glyphsList.push(variantGlyph);
      vertVariantGlyphIndexBySubId.set(sub.id, variantIndex);
      if (
        typeof sub.vertAdvanceHeight === 'number' &&
        Number.isFinite(sub.vertAdvanceHeight) &&
        sub.vertAdvanceHeight > 0
      ) {
        vertAdvanceOverrideByGlyphIndex.set(variantIndex, Math.round(sub.vertAdvanceHeight));
      }
      totalAdvanceWidth += upm;
      countedAdvanceGlyphs += 1;
    }
  }

  return {
    vertSubstPairs,
    vertVariantGlyphIndexBySubId,
    maxUnicode,
    totalAdvanceWidth,
    countedAdvanceGlyphs,
  };
}

export interface CompileIvsAndInternalParams {
  project: FontProject;
  options?: CompileFontOptions;
  upm: number;
  safeAscender: number;
  safeDescender: number;
  baselineY: number;
  exportScaleFactor: number;
  verticalWritingEnabled: boolean;
  substitutions?: NonNullable<NonNullable<FontProject['openTypeFeatures']>['verticalWriting']>['substitutions'];
  glyphsList: opentype.Glyph[];
  usedGlyphNames: Set<string>;
  compileWarnings: string[];
  vertAdvanceOverrideByGlyphIndex: Map<number, number>;
  vertTsbOverrideByGlyphIndex: Map<number, number>;
  vertOriginYOverrideByGlyphIndex: Map<number, number>;
  totalAdvanceWidth: number;
  countedAdvanceGlyphs: number;
}

export function compileIvsAndInternalGlyphs({
  project,
  options,
  upm,
  safeAscender,
  safeDescender,
  baselineY,
  exportScaleFactor,
  verticalWritingEnabled,
  substitutions,
  glyphsList,
  usedGlyphNames,
  compileWarnings,
  vertAdvanceOverrideByGlyphIndex,
  vertTsbOverrideByGlyphIndex,
  vertOriginYOverrideByGlyphIndex,
  totalAdvanceWidth,
  countedAdvanceGlyphs,
}: CompileIvsAndInternalParams): {
  ivsCmapMappings: CmapFormat14Mapping[];
  internalGlyphIndexById: Map<string, number>;
  totalAdvanceWidth: number;
  countedAdvanceGlyphs: number;
} {
  const ivsCmapMappings: CmapFormat14Mapping[] = [];
  const ivsEntries = Object.values(project.ivsVariants || {});
  const seenIvsPairs = new Set<string>();
  for (const variant of ivsEntries) {
    if (
      !variant ||
      typeof variant.baseUnicode !== 'number' ||
      !Number.isInteger(variant.baseUnicode) ||
      variant.baseUnicode <= 0 ||
      variant.baseUnicode > 0x10ffff ||
      typeof variant.selectorCode !== 'number' ||
      !Number.isInteger(variant.selectorCode) ||
      variant.selectorCode <= 0 ||
      variant.selectorCode > 0x10ffff ||
      !variant.glyph
    ) {
      continue;
    }
    const pairKey = `${variant.baseUnicode}_${variant.selectorCode}`;
    if (seenIvsPairs.has(pairKey)) continue;
    seenIvsPairs.add(pairKey);

    const vg = variant.glyph;
    let glyphContours = vg.contours || [];
    const advWidth = Math.round(
      Number.isFinite(vg.advanceWidth) && (vg.advanceWidth ?? 0) > 0
        ? (vg.advanceWidth ?? upm)
        : (variant.baseUnicode > 255 ? upm : Math.round(upm / 2))
    );

    if (glyphContours.length === 0 && vg.pixelData?.data && vg.pixelData.width && vg.pixelData.height) {
      const pGrid = normalizePixelGrid(vg.pixelData.data);
      if (pGrid.some((val) => val === 1)) {
        glyphContours = pixelGridToContours(
          pGrid,
          vg.pixelData.width,
          vg.pixelData.height,
          upm,
          safeAscender,
          safeDescender,
          advWidth,
          vg.pixelData.shape || project.pixelFontSettings?.dotShape || 'square',
          project.pixelFontSettings?.mergeContours !== false
        );
      }
    }

    glyphContours = sanitizeNonFiniteContourHandles(
      glyphContours.filter((c) => Boolean(c && c.nodes && c.nodes.length >= 2))
    );
    const baseHex = variant.baseUnicode.toString(16).toUpperCase().padStart(4, '0');
    const selHex = variant.selectorCode.toString(16).toUpperCase().padStart(4, '0');
    if (glyphContours.length === 0) {
      const baseCharLabel = safeFromCodePoint(variant.baseUnicode) || `U+${baseHex}`;
      compileWarnings.push(
        `IVS異体字「${baseCharLabel}」(+U+${selHex}) に輪郭データがないため、cmap format 14 テーブルから除外しました。`
      );
      continue;
    }

    const shouldBalance = options?.balanceSideBearings !== false;
    const shouldMerge = options?.mergeOverlaps === true;
    const baseCharForCheck = vg.char || safeFromCodePoint(variant.baseUnicode) || '';
    const origBbox = getContoursBoundingBox(glyphContours);
    if (origBbox.width > 0 && origBbox.height > 0) {
      if (Math.abs(exportScaleFactor - 1.0) > 0.001) {
        const isAsymmetric = isAsymmetricOrPunctuationGlyph(variant.baseUnicode, baseCharForCheck);
        const anchorX = shouldBalance && !isAsymmetric ? origBbox.centerX : advWidth / 2;
        const anchorY = Math.round(upm * 0.45);
        const safeScale = computeGlyphSafeScale(origBbox, upm, exportScaleFactor);

        glyphContours = transformContours(glyphContours, (p) => ({
          x: Math.round(anchorX + (p.x - anchorX) * safeScale),
          y: Math.round(anchorY + (p.y - anchorY) * safeScale),
        }));
      }

      if (shouldBalance && !isAsymmetricOrPunctuationGlyph(variant.baseUnicode, baseCharForCheck)) {
        const scaledBbox = getContoursBoundingBox(glyphContours);
        if (scaledBbox.width > 0) {
          const dx = Math.round(advWidth / 2 - scaledBbox.centerX);
          if (Math.abs(dx) > 0) {
            glyphContours = transformContours(glyphContours, (p) => ({
              x: p.x + dx,
              y: p.y,
            }));
          }
        }
      }
    }

    if (shouldMerge && glyphContours.length > 0 && !vg.pixelData) {
      try {
        glyphContours = unionContours(glyphContours, 1.2, true);
      } catch (e) {
        console.warn('Auto unionContours fallback for IVS', pairKey, e);
      }
    }
    if (options?.normalizeWinding !== false) {
      glyphContours = normalizeGlyphContoursWinding(glyphContours);
    }

    const ivsGlyphIndex = glyphsList.length;
    const rawIvsName = vg.name || `uni${baseHex}.u${selHex}`;
    const ivsGlyphName = uniqueGlyphName(
      usedGlyphNames,
      sanitizePostScriptGlyphName(rawIvsName, `ivs_${baseHex}_${selHex}`)
    );

    const ivsGlyph = new opentype.Glyph({
      name: ivsGlyphName,
      advanceWidth: advWidth,
      path: contoursToOpenTypePath(glyphContours, baselineY),
    });
    glyphsList.push(ivsGlyph);
    if (typeof vg.vertAdvanceHeight === 'number' && Number.isFinite(vg.vertAdvanceHeight) && vg.vertAdvanceHeight > 0) {
      vertAdvanceOverrideByGlyphIndex.set(ivsGlyphIndex, Math.round(vg.vertAdvanceHeight));
    }
    if (typeof vg.vertTopSideBearing === 'number' && Number.isFinite(vg.vertTopSideBearing)) {
      vertTsbOverrideByGlyphIndex.set(ivsGlyphIndex, Math.round(vg.vertTopSideBearing));
    }
    if (typeof vg.vertOriginY === 'number' && Number.isFinite(vg.vertOriginY)) {
      vertOriginYOverrideByGlyphIndex.set(ivsGlyphIndex, Math.round(vg.vertOriginY));
    }
    ivsCmapMappings.push({
      baseUnicode: variant.baseUnicode,
      selectorCode: variant.selectorCode,
      glyphIndex: ivsGlyphIndex,
    });
    totalAdvanceWidth += advWidth;
    countedAdvanceGlyphs += 1;
  }

  // Compile unencoded internal glyphs referenced by GSUB vertical writing or ligature rules.
  const internalGlyphIndexById = new Map<string, number>();
  for (const [internalId, ig] of Object.entries(project.internalGlyphs || {})) {
    if (!internalId || !ig) continue;
    let igContours = ig.contours || [];
    const advWidth = Math.round(
      Number.isFinite(ig.advanceWidth) && (ig.advanceWidth ?? 0) > 0 ? (ig.advanceWidth ?? upm) : upm
    );
    if (igContours.length === 0 && ig.pixelData?.data && ig.pixelData.width && ig.pixelData.height) {
      const pGrid = normalizePixelGrid(ig.pixelData.data);
      if (pGrid.some((val) => val === 1)) {
        igContours = pixelGridToContours(
          pGrid,
          ig.pixelData.width,
          ig.pixelData.height,
          upm,
          safeAscender,
          safeDescender,
          advWidth,
          ig.pixelData.shape || project.pixelFontSettings?.dotShape || 'square',
          project.pixelFontSettings?.mergeContours !== false
        );
      }
    }
    igContours = sanitizeNonFiniteContourHandles(
      igContours.filter((c) => Boolean(c && c.nodes && c.nodes.length >= 2))
    );
    if (options?.mergeOverlaps === true && igContours.length > 0 && !ig.pixelData) {
      try {
        igContours = unionContours(igContours, 1.2, true);
      } catch (e) {
        console.warn('Auto unionContours fallback for internal glyph', internalId, e);
      }
    }
    if (options?.normalizeWinding !== false) {
      igContours = normalizeGlyphContoursWinding(igContours);
    }
    const internalGlyphIndex = glyphsList.length;
    const igName = uniqueGlyphName(
      usedGlyphNames,
      sanitizePostScriptGlyphName(ig.name || internalId, `internal_${internalGlyphIndex}`)
    );
    glyphsList.push(
      new opentype.Glyph({
        name: igName,
        advanceWidth: advWidth,
        path: contoursToOpenTypePath(igContours, baselineY),
      })
    );
    internalGlyphIndexById.set(internalId, internalGlyphIndex);
    if (typeof ig.vertAdvanceHeight === 'number' && Number.isFinite(ig.vertAdvanceHeight) && ig.vertAdvanceHeight > 0) {
      vertAdvanceOverrideByGlyphIndex.set(internalGlyphIndex, Math.round(ig.vertAdvanceHeight));
    }
    if (typeof ig.vertTopSideBearing === 'number' && Number.isFinite(ig.vertTopSideBearing)) {
      vertTsbOverrideByGlyphIndex.set(internalGlyphIndex, Math.round(ig.vertTopSideBearing));
    }
    if (typeof ig.vertOriginY === 'number' && Number.isFinite(ig.vertOriginY)) {
      vertOriginYOverrideByGlyphIndex.set(internalGlyphIndex, Math.round(ig.vertOriginY));
    }
    totalAdvanceWidth += advWidth;
    countedAdvanceGlyphs += 1;
  }

  if (verticalWritingEnabled) {
    for (const sub of substitutions || []) {
      if (!sub.enabled || !sub.vertInternalGlyphId) continue;
      const gIdx = internalGlyphIndexById.get(sub.vertInternalGlyphId);
      if (
        typeof gIdx === 'number' &&
        typeof sub.vertAdvanceHeight === 'number' &&
        Number.isFinite(sub.vertAdvanceHeight) &&
        sub.vertAdvanceHeight > 0
      ) {
        vertAdvanceOverrideByGlyphIndex.set(gIdx, Math.round(sub.vertAdvanceHeight));
      }
    }
  }

  return {
    ivsCmapMappings,
    internalGlyphIndexById,
    totalAdvanceWidth,
    countedAdvanceGlyphs,
  };
}

export function computeOutlineMetricsAndSetLsb(glyphsList: opentype.Glyph[]): {
  hheaAdvanceWidthMax: number;
  hheaMinLeftSideBearing: number;
  hheaMinRightSideBearing: number;
  hheaXMaxExtent: number;
  outlineYMax: number | null;
  outlineYMin: number | null;
} {
  let hheaAdvanceWidthMax = 0;
  let hheaMinLeftSideBearing = Number.POSITIVE_INFINITY;
  let hheaMinRightSideBearing = Number.POSITIVE_INFINITY;
  let hheaXMaxExtent = 0;
  let outlineYMax: number | null = null;
  let outlineYMin: number | null = null;

  for (const glyph of glyphsList) {
    const adv = glyph.advanceWidth;
    if (typeof adv === 'number' && Number.isFinite(adv) && adv > hheaAdvanceWidthMax) {
      hheaAdvanceWidthMax = adv;
    }
    const bounds = glyph.path ? getOpenTypePathXBounds(glyph.path) : null;
    const yBounds = glyph.path ? getOpenTypePathYBounds(glyph.path) : null;
    if (yBounds) {
      if (outlineYMax === null || yBounds.yMax > outlineYMax) outlineYMax = yBounds.yMax;
      if (outlineYMin === null || yBounds.yMin < outlineYMin) outlineYMin = yBounds.yMin;
    }
    (glyph as unknown as { leftSideBearing: number }).leftSideBearing = bounds ? bounds.xMin : 0;
    if (bounds && typeof adv === 'number' && Number.isFinite(adv)) {
      const lsb = bounds.xMin;
      const extent = bounds.xMax - bounds.xMin;
      if (lsb < hheaMinLeftSideBearing) hheaMinLeftSideBearing = lsb;
      const rsb = adv - lsb - extent;
      if (rsb < hheaMinRightSideBearing) hheaMinRightSideBearing = rsb;
      const xExtent = lsb + extent;
      if (xExtent > hheaXMaxExtent) hheaXMaxExtent = xExtent;
    }
  }
  if (hheaMinLeftSideBearing === Number.POSITIVE_INFINITY) hheaMinLeftSideBearing = 0;
  if (hheaMinRightSideBearing === Number.POSITIVE_INFINITY) hheaMinRightSideBearing = 0;

  return {
    hheaAdvanceWidthMax,
    hheaMinLeftSideBearing,
    hheaMinRightSideBearing,
    hheaXMaxExtent,
    outlineYMax,
    outlineYMin,
  };
}
