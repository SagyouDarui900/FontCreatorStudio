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
import { normalizePixelDataValues, isPixelDataLengthValid } from '../pixelFontUtils';
import { getContoursBoundingBox, hasContourIntersections } from '../path';
import { clampUnitsPerEm } from './metrics';
import { copySafeOwnProperties, isDangerousObjectKey } from '../jsonSafety';
import { sanitizeGlyphColorLabel, sanitizeGlyphStatus } from '../glyphStatus';

/** 検証や復元で除外・置き換えた件数。 */
export interface RemovedValidationCounts {
  glyphs: number;
  nodes: number;
  contours: number;
  replacedAdvanceWidth: number;
  replacedLsb: number;
  removedPixelData: number;
  replacedMetadata: number;
  droppedKerning: number;
}

export function createEmptyRemovedCounts(): RemovedValidationCounts {
  return {
    glyphs: 0,
    nodes: 0,
    contours: 0,
    replacedAdvanceWidth: 0,
    replacedLsb: 0,
    removedPixelData: 0,
    replacedMetadata: 0,
    droppedKerning: 0,
  };
}

export interface FontValidationResult {
  valid: boolean;
  glyphCount: number;
  warnings: string[];
  errors: string[];
  removed: RemovedValidationCounts;
}

const DEFAULT_LINE_GAP = 100;

function isValidUnicode(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= 0x10ffff
  );
}

/**
 * カーニングペアのキーから左右の Unicode 値を取り出す。キーの形式は
 * `"char1,char2"`（1文字ずつ）、`"U+XXXX,0xXXXX"`（16進数）、
 * `"44,65"`（10進数コードポイント）のいずれか。カンマ区切りでない
 * 場合は2文字の並びとして読む。
 *
 * 10進数形式の判定：区切りで分けた各辺が1文字でなければならないため、
 * 2文字以上の数字だけのトークンは1文字にはならず、10進数コードポイント
 * として読む。1桁の数字（例："4"）は文字 `4` として読む。
 * 左字・右字が `,` 自体の場合（キー `,,X` や `A,,`）は、区切りと文字の
 * カンマを区別できないため無効とし、null を返す。呼び出し側は警告を
 * 出してそのペアを除外する。
 */
export function parseKerningPairKey(pairKey: string): { left: number | null; right: number | null } {
  const parseToken = (token: string | undefined): number | null => {
    if (!token) return null;
    if (token.startsWith('U+') || token.startsWith('0x')) {
      const code = parseInt(token.replace(/^U\+|^0x/, ''), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? code : null;
    }
    if (/^\d+$/.test(token) && token.length > 1) {
      const code = parseInt(token, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? code : null;
    }
    const code = token.codePointAt(0);
    return code === undefined ? null : code;
  };
  if (pairKey.includes(',')) {
    const parts = pairKey.split(',');
    // Exactly one separator comma: `,,X` or `A,,` split into 3 parts,
    // so the comma character itself cannot be told apart from the
    // separator and the key is rejected as invalid.
    if (parts.length !== 2) return { left: null, right: null };
    return { left: parseToken(parts[0]), right: parseToken(parts[1]) };
  }
  const underscoreMatch = /^(\d+)_(\d+)$/.exec(pairKey);
  if (underscoreMatch) {
    const left = parseInt(underscoreMatch[1], 10);
    const right = parseInt(underscoreMatch[2], 10);
    if (
      Number.isInteger(left) && left > 0 && left <= 0x10ffff &&
      Number.isInteger(right) && right > 0 && right <= 0x10ffff
    ) {
      return { left, right };
    }
    return { left: null, right: null };
  }
  const chars = [...pairKey];
  if (chars.length === 2) {
    return { left: parseToken(chars[0]), right: parseToken(chars[1]) };
  }
  return { left: null, right: null };
}

function checkMetadata(
  metadata: FontProject['metadata'] | undefined,
  warnings: string[]
): void {
  if (!metadata) return;
  const fields: { key: 'ascender' | 'descender' | 'capHeight' | 'xHeight' | 'lineGap'; label: string }[] = [
    { key: 'ascender', label: 'アセンダ' },
    { key: 'descender', label: 'ディセンダ' },
    { key: 'capHeight', label: 'キャップハイト' },
    { key: 'xHeight', label: 'xハイト' },
    { key: 'lineGap', label: '行間' },
  ];
  for (const { key, label } of fields) {
    const value = (metadata as unknown as Record<string, unknown>)[key];
    if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value))) {
      warnings.push(`メタデータの${label}が無効な値です。書き出し時に代替値が使われます。`);
    }
  }
  const asc = metadata.ascender;
  const desc = metadata.descender;
  const cap = metadata.capHeight;
  const xh = metadata.xHeight;
  const gap = metadata.lineGap;
  if (typeof asc === 'number' && Number.isFinite(asc) && asc <= 0) {
    warnings.push('メタデータのアセンダが 0 以下です。');
  }
  if (typeof desc === 'number' && Number.isFinite(desc) && desc >= 0) {
    warnings.push('メタデータのディセンダが 0 以上です。');
  }
  if (
    typeof asc === 'number' &&
    Number.isFinite(asc) &&
    typeof desc === 'number' &&
    Number.isFinite(desc) &&
    asc <= desc
  ) {
    warnings.push('メタデータのアセンダがディセンダ以下です。');
  }
  if (
    typeof cap === 'number' &&
    Number.isFinite(cap) &&
    typeof asc === 'number' &&
    Number.isFinite(asc) &&
    cap > asc
  ) {
    warnings.push('メタデータのキャップハイトがアセンダより大きいです。');
  }
  if (
    typeof xh === 'number' &&
    Number.isFinite(xh) &&
    typeof cap === 'number' &&
    Number.isFinite(cap) &&
    xh > cap
  ) {
    warnings.push('メタデータのxハイトがキャップハイトより大きいです。');
  }
  if (typeof gap === 'number' && Number.isFinite(gap) && gap < 0) {
    warnings.push('メタデータの行間が負の値です。');
  }
  const upm = metadata.unitsPerEm;
  if (typeof upm !== 'number' || !Number.isFinite(upm) || upm < 16 || upm > 16384) {
    warnings.push('メタデータの UPM (unitsPerEm) が範囲外のため、書き出し時に補正されます。');
  }
  if (
    metadata.usWeightClass !== undefined &&
    (typeof metadata.usWeightClass !== 'number' ||
      !Number.isFinite(metadata.usWeightClass) ||
      metadata.usWeightClass < 1 ||
      metadata.usWeightClass > 1000)
  ) {
    warnings.push('メタデータのウェイトクラス (usWeightClass) が範囲外（1〜1000）のため、書き出し時に補正されます。');
  }
  if (
    metadata.usWidthClass !== undefined &&
    (typeof metadata.usWidthClass !== 'number' ||
      !Number.isFinite(metadata.usWidthClass) ||
      metadata.usWidthClass < 1 ||
      metadata.usWidthClass > 9)
  ) {
    warnings.push('メタデータの幅クラス (usWidthClass) が範囲外（1〜9）のため、書き出し時に補正されます。');
  }
  if (
    (metadata.winAscent !== undefined &&
      (typeof metadata.winAscent !== 'number' || !Number.isFinite(metadata.winAscent) || metadata.winAscent < 0)) ||
    (metadata.winDescent !== undefined &&
      (typeof metadata.winDescent !== 'number' || !Number.isFinite(metadata.winDescent) || metadata.winDescent < 0))
  ) {
    warnings.push('メタデータの Win Ascent / Win Descent が負または無効な値のため、書き出し時に補正されます。');
  }
  if (typeof metadata.vendorId === 'string' && /[^\x20-\x7e]/.test(metadata.vendorId)) {
    warnings.push('メタデータのベンダーID (vendorId) に非ASCII文字が含まれているため、書き出し時に置換されます。');
  }
}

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

  // Kerning: project.kerning entries (char-pair keys -> offset)
  for (const [pairKey, value] of Object.entries(project.kerning || {})) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      warnings.push(`カーニング「${pairKey}」の値が無効なため、書き出し時に除外されます。`);
      continue;
    }
    const { left, right } = parseKerningPairKey(pairKey);
    if (left === null || right === null) {
      warnings.push(`カーニング「${pairKey}」の文字指定が無効なため、書き出し時に除外されます。`);
      continue;
    }
    if (!existingUnicodes.has(left) || !existingUnicodes.has(right)) {
      warnings.push(`カーニング「${pairKey}」の対象グリフが存在しないため、書き出し時に除外されます。`);
    }
  }

  // Kerning: custom kerning pairs in OpenType features
  for (const pair of project.openTypeFeatures?.customKerningPairs || []) {
    if (!pair.enabled) continue;
    const unicodeLabel = (value: unknown): string =>
      typeof value === 'number' && Number.isFinite(value)
        ? `U+${value.toString(16).toUpperCase()}`
        : String(value);
    const label = `カーニングペア（${unicodeLabel(pair.firstUnicode)} / ${unicodeLabel(pair.secondUnicode)}）`;
    if (!isValidUnicode(pair.firstUnicode) || !isValidUnicode(pair.secondUnicode)) {
      errors.push(`${label}のUnicode値が無効です（0x1〜0x10FFFFの範囲で指定してください）。`);
      continue;
    }
    if (typeof pair.amount !== 'number' || !Number.isFinite(pair.amount)) {
      warnings.push(`${label}のカーニング値が無効なため、書き出し時に除外されます。`);
    }
    if (!existingUnicodes.has(pair.firstUnicode) || !existingUnicodes.has(pair.secondUnicode)) {
      warnings.push(`${label}の対象グリフが存在しないため、書き出し時に除外されます。`);
    }
  }

  // Class kerning groups & rules
  const groupIds = new Set<string>();
  for (const group of project.kerningGroups || []) {
    if (!group || typeof group.id !== 'string' || !group.id) continue;
    groupIds.add(group.id);
    if (!Array.isArray(group.glyphUnicodes) || group.glyphUnicodes.length === 0) {
      warnings.push(`クラスカーニンググループ「${group.name || group.id}」に文字が登録されていません。`);
    }
  }
  for (const rule of project.kerningClassPairs || []) {
    if (!rule || !rule.enabled) continue;
    if (!groupIds.has(rule.leftGroupId) || !groupIds.has(rule.rightGroupId)) {
      warnings.push(`クラスカーニングルール（${rule.id}）の参照グループが見つからないため、書き出し時に除外されます。`);
    } else if (typeof rule.amount !== 'number' || !Number.isFinite(rule.amount)) {
      warnings.push(`クラスカーニングルール（${rule.id}）の値が無効なため、書き出し時に除外されます。`);
    }
  }

  // OpenType Vertical Writing & Ligatures
  if (project.openTypeFeatures && project.openTypeFeatures.enabled !== false) {
    const vw = project.openTypeFeatures.verticalWriting;
    if (vw && vw.enabled !== false) {
      if (
        typeof vw.defaultVertAdvance !== 'number' ||
        !Number.isFinite(vw.defaultVertAdvance) ||
        vw.defaultVertAdvance <= 0
      ) {
        warnings.push('縦書き設定のデフォルト縦送り幅 (defaultVertAdvance) が無効なため、書き出し時にUPM値が使われます。');
      }
      if (typeof vw.vertOriginY !== 'number' || !Number.isFinite(vw.vertOriginY)) {
        warnings.push('縦書き設定の縦書きY原点 (vertOriginY) が無効なため、書き出し時にアセンダ値が使われます。');
      }
      for (const sub of vw.substitutions || []) {
        if (!sub.enabled) continue;
        const hasValidInternal =
          typeof sub.vertInternalGlyphId === 'string' &&
          sub.vertInternalGlyphId.length > 0 &&
          Boolean(project.internalGlyphs?.[sub.vertInternalGlyphId]);
        if (!isValidUnicode(sub.sourceUnicode) || (!hasValidInternal && !isValidUnicode(sub.vertUnicode))) {
          errors.push(`縦書き置換ルール（${sub.id}）のUnicode値が無効です（0x1〜0x10FFFFの範囲で指定してください）。`);
        }
      }
    }

    for (const lig of project.openTypeFeatures.ligatures || []) {
      if (!lig.enabled) continue;
      const ligLabel = lig.name || lig.inputChars.join('');
      const hasInternalId = typeof lig.substituteInternalGlyphId === 'string' && lig.substituteInternalGlyphId.length > 0;
      const hasValidInternal = hasInternalId && Boolean(project.internalGlyphs?.[lig.substituteInternalGlyphId!]);
      if (!hasInternalId && !isValidUnicode(lig.substituteUnicode)) {
        errors.push(`合字「${ligLabel}」の変換先Unicode値が無効です（0x1〜0x10FFFFの範囲で指定してください）。`);
        continue;
      }
      if (!Array.isArray(lig.inputChars) || lig.inputChars.length < 2) {
        warnings.push(`合字「${ligLabel}」の入力文字が2文字未満のため、書き出し時に除外されます。`);
        continue;
      }
      const missingInputs = lig.inputChars.filter((ch) => {
        const code = ch.codePointAt(0);
        return code === undefined || !existingUnicodes.has(code);
      });
      const missingTarget = hasInternalId ? !hasValidInternal : !existingUnicodes.has(lig.substituteUnicode);
      if (missingInputs.length > 0 || missingTarget) {
        const targetCodeStr = hasInternalId
          ? `内部グリフ(${lig.substituteInternalGlyphId})`
          : `U+${lig.substituteUnicode.toString(16).toUpperCase()}`;
        warnings.push(
          `合字「${ligLabel}」の対象グリフ（${
            missingTarget ? `${targetCodeStr}未作成` : ''
          }${missingTarget && missingInputs.length > 0 ? '・' : ''}${
            missingInputs.length > 0 ? `入力「${missingInputs.join('')}」未作成` : ''
          }）が不足しているため、書き出し時に登録されません。`
        );
      }
    }

    for (const caltRule of project.openTypeFeatures.contextualAlternates || []) {
      if (!caltRule.enabled) continue;
      const targetCp = caltRule.targetChar.codePointAt(0);
      const hasAltInternal =
        typeof caltRule.alternateInternalGlyphId === 'string' &&
        Boolean(project.internalGlyphs?.[caltRule.alternateInternalGlyphId]);
      const hasAltUnicode = isValidUnicode(caltRule.alternateUnicode) && existingUnicodes.has(caltRule.alternateUnicode);
      if (targetCp === undefined || !existingUnicodes.has(targetCp) || (!hasAltInternal && !hasAltUnicode)) {
        warnings.push(
          `文脈依存置換 calt「${caltRule.name || caltRule.targetChar}」の対象または代替グリフが不足しているため、書き出し時に除外される場合があります。`
        );
      }
    }

    for (const ssRule of project.openTypeFeatures.stylisticSets || []) {
      if (!ssRule.enabled) continue;
      const hasSubInternal =
        typeof ssRule.substituteInternalGlyphId === 'string' &&
        Boolean(project.internalGlyphs?.[ssRule.substituteInternalGlyphId]);
      const hasSubUnicode =
        isValidUnicode(ssRule.substituteUnicode) && existingUnicodes.has(ssRule.substituteUnicode);
      if (!isValidUnicode(ssRule.sourceUnicode) || !existingUnicodes.has(ssRule.sourceUnicode) || (!hasSubInternal && !hasSubUnicode)) {
        warnings.push(
          `スタイルセット ${ssRule.tag}「${ssRule.name || ssRule.id}」の対象または置換先グリフが不足しているため、書き出し時に登録されません。`
        );
      }
    }
  }

  // IVS / UVS Variation Sequences validation
  const seenIvsPairs = new Set<string>();
  for (const [ivsKey, variant] of Object.entries(project.ivsVariants || {})) {
    if (!variant || typeof variant !== 'object') {
      errors.push(`IVS異体字（${ivsKey}）のデータが無効です。`);
      continue;
    }
    if (!isValidUnicode(variant.baseUnicode) || !isValidUnicode(variant.selectorCode)) {
      errors.push(`IVS異体字（${ivsKey}）の基底Unicodeまたはセレクタ値が範囲外です。`);
      continue;
    }
    const baseHex = variant.baseUnicode.toString(16).toUpperCase().padStart(4, '0');
    const selHex = variant.selectorCode.toString(16).toUpperCase().padStart(4, '0');
    const pairKey = `${variant.baseUnicode}_${variant.selectorCode}`;
    if (seenIvsPairs.has(pairKey)) {
      warnings.push(`IVS異体字（U+${baseHex} + U+${selHex}）が重複しているため、後続の定義が除外されます。`);
    }
    seenIvsPairs.add(pairKey);

    let baseChar = `U+${baseHex}`;
    try {
      baseChar = String.fromCodePoint(variant.baseUnicode);
    } catch {}
    const ivsLabel = `IVS異体字「${baseChar}」(+U+${selHex})`;

    if (!existingUnicodes.has(variant.baseUnicode)) {
      warnings.push(`${ivsLabel} の基底文字（U+${baseHex}）がまだ作成されていません。`);
    }

    const vg = variant.glyph;
    if (!vg || typeof vg !== 'object') {
      errors.push(`${ivsLabel} のグリフデータがありません。`);
      continue;
    }
    if (vg.contours) {
      for (const c of vg.contours) {
        if (!c.nodes || c.nodes.length === 0) {
          errors.push(`${ivsLabel} に頂点が無い空の輪郭があります。`);
          removed.contours++;
          continue;
        }
        if (c.nodes.length === 1) {
          errors.push(`${ivsLabel} に頂点が1つだけの孤立輪郭があります。`);
          removed.contours++;
        }
        for (const n of c.nodes) {
          if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) {
            errors.push(`${ivsLabel} に無効な数値座標を持つ頂点があります。`);
            removed.nodes++;
            break;
          }
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    glyphCount,
    warnings,
    errors,
    removed,
  };
}

export interface StoredValidationReport {
  project: FontProject;
  removed: RemovedValidationCounts;
  warnings: string[];
  /** Labels (char or U+XXXX) of the glyphs dropped during sanitization, in file order. */
  removedGlyphLabels: string[];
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

export interface PreExportOutlineAuditResult {
  format: 'otf' | 'ttf';
  totalGlyphs: number;
  blockingErrors: string[];
  warnings: string[];
  stats: {
    emptyGlyphs: number;
    openContourGlyphs: number;
    zeroAreaGlyphs: number;
    excessiveNodeGlyphs: number;
    selfIntersectingGlyphs: number;
    outOfEmBoundsGlyphs: number;
    int16OverflowGlyphs: number;
  };
}

/**
 * Fast pre-export outline quality audit for ExportModal & batch exporters.
 * Surfaces blocking TrueType/OpenType hazards and geometric warnings without
 * blocking valid artistic outlines or duplicating full validation warnings.
 */
export function auditPreExportOutlines(
  project: FontProject,
  format: 'otf' | 'ttf' = 'otf',
  scaleFactor = 1.0
): PreExportOutlineAuditResult {
  const upm = clampUnitsPerEm(project.metadata?.unitsPerEm);
  const effectiveScale =
    typeof scaleFactor === 'number' && Number.isFinite(scaleFactor) && scaleFactor > 0
      ? scaleFactor
      : 1.0;
  const glyphList = Object.values(project.glyphs || {});
  const stats = {
    emptyGlyphs: 0,
    openContourGlyphs: 0,
    zeroAreaGlyphs: 0,
    excessiveNodeGlyphs: 0,
    selfIntersectingGlyphs: 0,
    outOfEmBoundsGlyphs: 0,
    int16OverflowGlyphs: 0,
  };
  const blockingErrors: string[] = [];
  const warnings: string[] = [];

  if (format === 'ttf' && glyphList.length > 65000) {
    blockingErrors.push(`グリフ数（${glyphList.length}件）がTrueType (.ttf) の上限（65,535件）に近いか超過しています。`);
  }

  const formatSample = (chars: string[]): string =>
    chars.length > 0 ? `（例: ${chars.slice(0, 5).join('・')}${chars.length > 5 ? ' ほか' : ''}）` : '';

  const openSamples: string[] = [];
  const zeroAreaSamples: string[] = [];
  const excessiveSamples: string[] = [];
  const intersectSamples: string[] = [];
  const outBoundsSamples: string[] = [];
  const overflowSamples: string[] = [];
  let nonFiniteCount = 0;

  for (const g of glyphList) {
    if (!g) continue;
    const label = g.char || `U+${g.unicode.toString(16).toUpperCase()}`;
    const hasPixel =
      !!g.pixelData?.data && Array.isArray(g.pixelData.data) && g.pixelData.data.some((d) => d !== 0);
    const contours = g.contours || [];

    if (contours.length === 0) {
      if (!hasPixel && g.unicode !== 32 && g.unicode !== 0x3000) {
        stats.emptyGlyphs++;
      }
      continue;
    }

    let hasOpen = false;
    let hasZeroArea = false;
    let totalNodes = 0;
    let hasNonFinite = false;

    for (const c of contours) {
      const nodes = c.nodes || [];
      totalNodes += nodes.length;
      if (c.closed === false) hasOpen = true;
      if (nodes.length < 3) {
        hasZeroArea = true;
      } else if (nodes.every((n) => n.x === nodes[0].x && n.y === nodes[0].y)) {
        hasZeroArea = true;
      }
      for (const n of nodes) {
        if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) {
          hasNonFinite = true;
          break;
        }
        if (n.handleIn && (!Number.isFinite(n.handleIn.x) || !Number.isFinite(n.handleIn.y))) {
          hasNonFinite = true;
          break;
        }
        if (n.handleOut && (!Number.isFinite(n.handleOut.x) || !Number.isFinite(n.handleOut.y))) {
          hasNonFinite = true;
          break;
        }
      }
    }

    if (hasNonFinite) {
      nonFiniteCount++;
      continue;
    }

    if (hasOpen) {
      stats.openContourGlyphs++;
      if (openSamples.length < 6) openSamples.push(label);
    }
    if (hasZeroArea) {
      stats.zeroAreaGlyphs++;
      if (zeroAreaSamples.length < 6) zeroAreaSamples.push(label);
    }
    if (totalNodes > 350) {
      stats.excessiveNodeGlyphs++;
      if (excessiveSamples.length < 6) excessiveSamples.push(label);
    }

    const bbox = getContoursBoundingBox(contours);
    if (bbox.width <= 0.1 && bbox.height <= 0.1 && !hasZeroArea) {
      stats.zeroAreaGlyphs++;
      if (zeroAreaSamples.length < 6) zeroAreaSamples.push(label);
    }

    const scaledMinX = bbox.centerX + (bbox.minX - bbox.centerX) * effectiveScale;
    const scaledMaxX = bbox.centerX + (bbox.maxX - bbox.centerX) * effectiveScale;
    const anchorY = Math.round(upm * 0.45);
    const scaledMinY = anchorY + (bbox.minY - anchorY) * effectiveScale;
    const scaledMaxY = anchorY + (bbox.maxY - anchorY) * effectiveScale;

    if (
      scaledMinX < -upm * 0.35 ||
      scaledMaxX > upm * 1.35 ||
      scaledMinY < -upm * 0.35 ||
      scaledMaxY > upm * 1.35
    ) {
      stats.outOfEmBoundsGlyphs++;
      if (outBoundsSamples.length < 6) outBoundsSamples.push(label);
    }

    if (
      scaledMinX < -32768 ||
      scaledMaxX > 32767 ||
      scaledMinY < -32768 ||
      scaledMaxY > 32767
    ) {
      stats.int16OverflowGlyphs++;
      if (overflowSamples.length < 6) overflowSamples.push(label);
    }

    if (hasContourIntersections(contours)) {
      stats.selfIntersectingGlyphs++;
      if (intersectSamples.length < 6) intersectSamples.push(label);
    }
  }

  if (nonFiniteCount > 0) {
    blockingErrors.push(`不正な数値座標 (NaN/Infinity) を含むグリフが ${nonFiniteCount} 件あります。「品質チェック」で修復してください。`);
  }
  if (format === 'ttf' && stats.int16OverflowGlyphs > 0) {
    blockingErrors.push(
      `TrueType (.ttf) の16ビット座標上限 (-32768〜32767) を超えるグリフが ${stats.int16OverflowGlyphs} 件あります${formatSample(overflowSamples)}。`
    );
  }

  if (stats.selfIntersectingGlyphs > 0) {
    warnings.push(
      `パスの自己交差・重なりが ${stats.selfIntersectingGlyphs} 件見つかりました${formatSample(intersectSamples)}。書き出し時の「重なり自動結合」または品質チェックを推奨します。`
    );
  }
  if (stats.openContourGlyphs > 0) {
    warnings.push(
      `閉じていない開いた輪郭を含むグリフが ${stats.openContourGlyphs} 件あります${formatSample(openSamples)}。`
    );
  }
  if (stats.zeroAreaGlyphs > 0) {
    warnings.push(
      `面積がゼロまたは2頂点以下の輪郭を含むグリフが ${stats.zeroAreaGlyphs} 件あります${formatSample(zeroAreaSamples)}。`
    );
  }
  if (stats.excessiveNodeGlyphs > 0) {
    warnings.push(
      `ノード数が多い（350点超）グリフが ${stats.excessiveNodeGlyphs} 件あります${formatSample(excessiveSamples)}。`
    );
  }
  if (stats.outOfEmBoundsGlyphs > 0) {
    warnings.push(
      `Emボックスを大きくはみ出しているグリフが ${stats.outOfEmBoundsGlyphs} 件あります${formatSample(outBoundsSamples)}。環境により上下がクリップされる場合があります。`
    );
  }

  return {
    format,
    totalGlyphs: glyphList.length,
    blockingErrors,
    warnings,
    stats,
  };
}
