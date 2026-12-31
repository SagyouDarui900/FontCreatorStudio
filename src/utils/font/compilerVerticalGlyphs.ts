import * as opentype from 'opentype.js';
import type { FontProject, PathContour } from '../../types';
import {
  rotateContours,
  transformContours,
  getContoursBoundingBox,
  normalizeGlyphContoursWinding,
  unionContours,
} from '../path';
import { contoursToOpenTypePath } from './paths';
import {
  type CompileFontOptions,
  uniqueGlyphName,
} from './compilerHelpers';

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
