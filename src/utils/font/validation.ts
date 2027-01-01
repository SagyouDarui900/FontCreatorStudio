import {
  FontProject,
  IvsGlyphVariant,
} from '../../types';
import { normalizePixelDataValues, isPixelDataLengthValid } from '../pixelFontUtils';
import {
  auditPreExportOutlines,
  type PreExportOutlineAuditResult,
} from './validationOutlineAudit';
import {
  createEmptyRemovedCounts,
  isValidUnicode,
  parseKerningPairKey,
  type FontValidationResult,
  type RemovedValidationCounts,
  type StoredValidationReport,
} from './validationShared';
import {
  validateStoredFontProject,
  validateStoredFontProjectWithReport,
} from './validationStored';
import {
  checkMetadata,
  validateIvsVariants,
  validateKerningAndOpenType,
} from './validationChecks';

export { auditPreExportOutlines, type PreExportOutlineAuditResult };
export {
  createEmptyRemovedCounts,
  parseKerningPairKey,
  type FontValidationResult,
  type RemovedValidationCounts,
  type StoredValidationReport,
};
export { validateStoredFontProject, validateStoredFontProjectWithReport };


/**
 * Validate a font project before export to detect issues early
 */
export function validateFontProject(project: FontProject): FontValidationResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  const removed = createEmptyRemovedCounts();
  const glyphEntries = Object.entries(project.glyphs || {});
  const glyphs = glyphEntries.map(([, g]) => g);
  const glyphCount = glyphs.length;

  if (glyphCount === 0) {
    warnings.push('作成されたグリフがまだありません。空白フォントとして出力されます。');
  }

  // Metadata is read without `?.` throughout compilation, so a project
  // without it would fail later with a TypeError. Stop here with a
  // clear error instead.
  if (!project.metadata || typeof project.metadata !== 'object') {
    errors.push('メタデータがありません。フォント情報（フォント名・UPMなど）を設定してください。');
    return {
      valid: false,
      glyphCount,
      warnings,
      errors,
      removed,
    };
  }

  checkMetadata(project.metadata, warnings);

  const seenUnicodes = new Set<number>();
  const existingUnicodes = new Set<number>();
  for (const g of glyphs) {
    if (g && typeof g.unicode === 'number' && Number.isFinite(g.unicode)) {
      existingUnicodes.add(g.unicode);
    }
  }

  for (const [key, g] of glyphEntries) {
    if (!g || typeof g.unicode !== 'number' || isNaN(g.unicode)) {
      errors.push(`無効なUnicode値を持つグリフが存在します`);
      removed.glyphs++;
      continue;
    }
    const unicodeLabel = `U+${g.unicode.toString(16).toUpperCase()}`;
    if (!isValidUnicode(g.unicode)) {
      errors.push(
        `文字「${g.char || unicodeLabel}」のUnicode値が範囲外です（0x1〜0x10FFFFの範囲で指定してください）。`
      );
      removed.glyphs++;
      continue;
    }
    const keyUnicode = Number(key);
    if (Number.isFinite(keyUnicode) && keyUnicode !== g.unicode) {
      errors.push(
        `文字「${g.char || `U+${g.unicode.toString(16).toUpperCase()}`}」の格納キー（${key}）とUnicode値（${g.unicode}）が一致しません。`
      );
      removed.glyphs++;
      continue;
    }
    if (seenUnicodes.has(g.unicode)) {
      errors.push(`Unicode値 U+${g.unicode.toString(16).toUpperCase()} が重複しています。`);
      removed.glyphs++;
      continue;
    }
    seenUnicodes.add(g.unicode);

    const label = g.char || `U+${g.unicode.toString(16).toUpperCase()}`;

    if (typeof g.advanceWidth !== 'number' || !Number.isFinite(g.advanceWidth) || g.advanceWidth <= 0) {
      warnings.push(`文字「${label}」の送り幅が無効なため、書き出し時に代替値が使われます。`);
      removed.replacedAdvanceWidth++;
    }
    if (typeof g.lsb !== 'number' || !Number.isFinite(g.lsb)) {
      warnings.push(`文字「${label}」の左余白（LSB）が無効なため、書き出し時に代替値が使われます。`);
      removed.replacedLsb++;
    }

    const hasFilledPixelData =
      !!g.pixelData?.data &&
      Array.isArray(g.pixelData.data) &&
      g.pixelData.data.some((d) => d !== 0);
    if (!g.contours || g.contours.length === 0) {
      if (hasFilledPixelData) {
        warnings.push(`文字「${label}」はピクセルデータのみのグリフです。輪郭に変換して書き出します。`);
      } else {
        warnings.push(`文字「${label}」は輪郭がありません（空グリフとして書き出します）。`);
      }
    }

    if (g.pixelData) {
      const p = g.pixelData;
      const sizeValid =
        typeof p.width === 'number' &&
        Number.isInteger(p.width) &&
        p.width > 0 &&
        typeof p.height === 'number' &&
        Number.isInteger(p.height) &&
        p.height > 0;
      if (!sizeValid || !Array.isArray(p.data)) {
        errors.push(`文字「${label}」のピクセルデータが無効です。`);
        removed.removedPixelData++;
      } else if (p.data.length !== p.width * p.height) {
        errors.push(
          `文字「${label}」のピクセルデータの長さが幅×高さと一致しません（${p.data.length}件、期待値は${p.width * p.height}件）。`
        );
        removed.removedPixelData++;
      }
    }

    if (g.contours) {
      let glyphNodeCount = 0;
      let handleWarned = false;
      for (let ci = 0; ci < g.contours.length; ci++) {
        const c = g.contours[ci];
        if (!c.nodes || c.nodes.length === 0) {
          errors.push(`文字「${label}」に頂点が無い空の輪郭があります。`);
          removed.contours++;
          continue;
        }
        glyphNodeCount += c.nodes.length;
        if (c.nodes.length === 1) {
          errors.push(`文字「${label}」に頂点が1つだけの孤立輪郭があります。`);
          removed.contours++;
        } else if (c.nodes.length === 2) {
          // A 2-node contour has no enclosed area: an open one is a
          // degenerate path (fill area 0) and is not drawn, and a closed
          // one made of straight lines is the same. It is not a visible
          // line, because font outlines have no stroke.
          if (c.closed === true) {
            warnings.push(`文字「${label}」に頂点が2つだけの閉じた輪郭があります。直線だけでは囲む面積がなく、表示されません。`);
          } else {
            warnings.push(`文字「${label}」に頂点が2つだけの開いた輪郭があります。線としてではなく塗りつぶしの輪郭として書き出されるため面積がなく、表示されません。`);
          }
        }
        if (c.nodes.length >= 2 && c.nodes.every((n) => n.x === c.nodes[0].x && n.y === c.nodes[0].y)) {
          warnings.push(`文字「${label}」に全頂点が同一座標の輪郭があります。表示されないグリフとして書き出されます。`);
        }
        if (c.closed === false) {
          warnings.push(`文字「${label}」に閉じていない輪郭があります。`);
        }
        for (const n of c.nodes) {
          if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) {
            errors.push(`文字「${label}」に無効な数値座標を持つ頂点があります。`);
            removed.nodes++;
            break;
          }
          for (const handle of [n.handleIn, n.handleOut]) {
            if (
              !handleWarned &&
              handle &&
              typeof handle === 'object' &&
              (!Number.isFinite((handle as { x: unknown }).x) ||
                !Number.isFinite((handle as { y: unknown }).y))
            ) {
              warnings.push(`文字「${label}」に無効な数値を持つハンドルがあります。書き出し時に頂点座標で置き換えられます。`);
              handleWarned = true;
              break;
            }
          }
        }
      }
      if (glyphNodeCount > 350) {
        warnings.push(`文字「${label}」のノード数が過剰です（${glyphNodeCount}個）。描画負荷やファイル容量削減のため簡略化を推奨します。`);
      }
    }
  }

  // Pixel grid sizes differ per glyph: dots end up with different sizes
  // in the same em box. Warn instead of blocking the export.
  const pixelSizes = new Set<string>();
  for (const g of glyphs) {
    if (g.pixelData && typeof g.pixelData.width === 'number' && typeof g.pixelData.height === 'number') {
      pixelSizes.add(`${g.pixelData.width}x${g.pixelData.height}`);
    }
  }
  if (pixelSizes.size > 1) {
    warnings.push(
      `ピクセルグリフのグリッドサイズが混在しています（${[...pixelSizes].join('、')}）。ドットの寸法が文字ごとに異なります。`
    );
  }

  validateKerningAndOpenType(project, existingUnicodes, warnings, errors);
  validateIvsVariants(project, existingUnicodes, warnings, errors, removed);

  return {
    valid: errors.length === 0,
    glyphCount,
    warnings,
    errors,
    removed,
  };
}


/**
 * Remove broken pixelData (invalid size or data length mismatch) from a
 * copy of the project so one broken glyph does not stop the whole export.
 * Valid pixelData values are normalized to 0 or 1. Glyphs whose pixelData
 * is removed keep their vector contours, if any; otherwise they export
 * as empty glyphs. Returns the cleaned project and the labels of the
 * glyphs whose pixelData was removed.
 */
export function stripInvalidPixelData(project: FontProject): {
  project: FontProject;
  excluded: string[];
} {
  const excluded: string[] = [];
  let changed = false;
  const glyphs: Record<number, FontProject['glyphs'][number]> = {};
  for (const [key, g] of Object.entries(project.glyphs || {})) {
    const unicode = Number(key);
    if (!g || !g.pixelData) {
      glyphs[unicode] = g;
      continue;
    }
    const p = g.pixelData;
    if (!isPixelDataLengthValid(p)) {
      excluded.push(g.char || `U+${g.unicode.toString(16).toUpperCase()}`);
      changed = true;
      const { pixelData: _removed, ...rest } = g;
      glyphs[unicode] = { ...rest, contours: g.contours || [] };
      continue;
    }
    const normalized = normalizePixelDataValues(p.data);
    if (normalized.some((v, i) => v !== p.data[i])) {
      changed = true;
      glyphs[unicode] = { ...g, pixelData: { ...p, data: normalized } };
    } else {
      glyphs[unicode] = g;
    }
  }
  let nextIvsVariants: Record<string, IvsGlyphVariant> | undefined = project.ivsVariants;
  if (project.ivsVariants) {
    let ivsChanged = false;
    const cleanedIvs: Record<string, IvsGlyphVariant> = {};
    for (const [key, variant] of Object.entries(project.ivsVariants)) {
      if (!variant?.glyph?.pixelData) {
        cleanedIvs[key] = variant;
        continue;
      }
      const p = variant.glyph.pixelData;
      if (!isPixelDataLengthValid(p)) {
        excluded.push(`${variant.glyph.char || `U+${variant.baseUnicode.toString(16).toUpperCase()}`}(IVS)`);
        ivsChanged = true;
        const { pixelData: _removed, ...rest } = variant.glyph;
        cleanedIvs[key] = { ...variant, glyph: { ...rest, contours: variant.glyph.contours || [] } };
        continue;
      }
      const normalized = normalizePixelDataValues(p.data);
      if (normalized.some((v, i) => v !== p.data[i])) {
        ivsChanged = true;
        cleanedIvs[key] = {
          ...variant,
          glyph: { ...variant.glyph, pixelData: { ...p, data: normalized } },
        };
      } else {
        cleanedIvs[key] = variant;
      }
    }
    if (ivsChanged) {
      changed = true;
      nextIvsVariants = cleanedIvs;
    }
  }

  if (!changed && excluded.length === 0) return { project, excluded };
  return {
    project: {
      ...project,
      glyphs,
      ...(nextIvsVariants !== undefined ? { ivsVariants: nextIvsVariants } : {}),
    },
    excluded,
  };
}
