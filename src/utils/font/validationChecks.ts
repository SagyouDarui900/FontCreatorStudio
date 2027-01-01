import { FontProject } from '../../types';
import {
  isValidUnicode,
  parseKerningPairKey,
  type RemovedValidationCounts,
} from './validationShared';

export function checkMetadata(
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

export function validateKerningAndOpenType(
  project: FontProject,
  existingUnicodes: Set<number>,
  warnings: string[],
  errors: string[]
): void {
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
}

export function validateIvsVariants(
  project: FontProject,
  existingUnicodes: Set<number>,
  warnings: string[],
  errors: string[],
  removed: RemovedValidationCounts
): void {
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
}
