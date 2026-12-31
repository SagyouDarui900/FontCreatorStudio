import { PathContour, GlyphData, GlyphComponentRef, PixelFontProjectSettings } from '../types';
import { getContoursBoundingBox, normalizeGlyphContoursWinding } from './path/bounds';
import { isGlyphCompleted, resolveSourceContours, computeLsbFromContours } from './glyphCompletion';
import { buildGlyphComponentRef } from './componentRefs';
import {
  DAKUTEN_MAPPINGS,
  DakutenStyle,
  HandakutenStyle,
} from './dakutenMappings';
import {
  createDakutenContours,
  createHandakutenContours,
  cloneContours,
  translateContours,
  clampToEmBox,
  placeAccentNearParentTopRight,
} from './dakutenShapeBuilders';

export { resolveSourceContours };
export type { DakutenPairInfo, DakutenStyle, HandakutenStyle } from './dakutenMappings';
export { DAKUTEN_MAPPINGS };
export {
  createDakutenContours,
  createHandakutenContours,
  cloneContours,
};

/**
 * 生成先グリフから補助データを除く。contours を置き換えるときに古い
 * pixelData と vectorContoursBackup が残らないようにする。
 */
function withoutAuxData(existing: GlyphData | undefined): Omit<GlyphData, 'pixelData' | 'vectorContoursBackup'> {
  const rest = { ...(existing || {}) } as Partial<GlyphData>;
  delete rest.pixelData;
  delete rest.vectorContoursBackup;
  return rest as Omit<GlyphData, 'pixelData' | 'vectorContoursBackup'>;
}

interface SynthesizedDakutenResult {
  combined: PathContour[];
  accentContours: PathContour[];
  usedStandalone: boolean;
}

export function synthesizeDakutenContoursWithAccent(
  baseContours: PathContour[],
  isHandakuten: boolean,
  options?: {
    offsetX?: number;
    offsetY?: number;
    baseOffsetX?: number;
    scale?: number;
    dakuStyle?: DakutenStyle;
    handakuStyle?: HandakutenStyle;
    unitsPerEm?: number;
    standaloneAccentContours?: PathContour[];
  }
): SynthesizedDakutenResult {
  if (!baseContours || baseContours.length === 0) {
    return { combined: [], accentContours: [], usedStandalone: false };
  }
  const ox = options?.offsetX ?? 0;
  const oy = options?.offsetY ?? 0;
  const box = options?.baseOffsetX ?? 0;
  const scale = options?.scale ?? 1;
  const unitsPerEm = options?.unitsPerEm && options.unitsPerEm > 0 ? options.unitsPerEm : 1000;
  const emScale = unitsPerEm / 1000;

  const normalizedBase = translateContours(
    normalizeGlyphContoursWinding(cloneContours(baseContours)),
    box * emScale,
    0
  );
  const baseBbox = getContoursBoundingBox(normalizedBase);

  const scaleContoursAroundCenter = (contours: PathContour[], s: number): PathContour[] => {
    if (Math.abs(s - 1) <= 0.001 || contours.length === 0) return contours;
    const bbox = getContoursBoundingBox(contours);
    const cx = bbox.centerX;
    const cy = bbox.centerY;
    const round2 = (v: number): number => Math.round(v * 100) / 100;
    return contours.map((c) => ({
      ...c,
      nodes: c.nodes.map((n) => ({
        ...n,
        x: round2(cx + (n.x - cx) * s),
        y: round2(cy + (n.y - cy) * s),
        handleIn: n.handleIn
          ? { x: round2(cx + (n.handleIn.x - cx) * s), y: round2(cy + (n.handleIn.y - cy) * s) }
          : null,
        handleOut: n.handleOut
          ? { x: round2(cx + (n.handleOut.x - cx) * s), y: round2(cy + (n.handleOut.y - cy) * s) }
          : null,
      })),
    }));
  };

  const dakuStyle = options?.dakuStyle ?? 'standard';
  const handakuStyle = options?.handakuStyle ?? 'standard';
  const activeStyle = isHandakuten ? handakuStyle : dakuStyle;

  if (activeStyle === 'none') {
    return {
      combined: normalizedBase,
      accentContours: [],
      usedStandalone: false,
    };
  }

  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const standalone = options?.standaloneAccentContours;
  const usedStandalone = Boolean(standalone && standalone.length > 0);
  const accent =
    usedStandalone && standalone
      ? scaleContoursAroundCenter(normalizeGlyphContoursWinding(cloneContours(standalone)), safeScale)
      : isHandakuten
        ? createHandakutenContours(0, 0, handakuStyle, safeScale, unitsPerEm)
        : createDakutenContours(0, 0, dakuStyle, safeScale, unitsPerEm);

  const { contours: placedAccent, clampDx, clampDy } = placeAccentNearParentTopRight(
    accent,
    baseBbox,
    unitsPerEm
  );
  // Shift base by the placement clamp delta so baseOffsetX doesn't drift the accent away from its parent
  const alignedBase =
    box !== 0 && (Math.abs(clampDx) > 0.001 || Math.abs(clampDy) > 0.001)
      ? translateContours(normalizedBase, clampDx, clampDy)
      : normalizedBase;
  const offsetAccent = clampToEmBox(
    translateContours(placedAccent, ox * emScale, oy * emScale),
    unitsPerEm
  );

  return {
    combined: [...alignedBase, ...offsetAccent],
    accentContours: offsetAccent,
    usedStandalone,
  };
}

/**
 * 親文字の輪郭と濁点・半濁点を合成
 */
export function synthesizeDakutenContours(
  baseContours: PathContour[],
  isHandakuten: boolean,
  options?: {
    offsetX?: number;
    offsetY?: number;
    baseOffsetX?: number;
    scale?: number;
    dakuStyle?: DakutenStyle;
    handakuStyle?: HandakutenStyle;
    unitsPerEm?: number;
    /** プロジェクト内の standalone 濁点・半濁点グリフ（U+309B / U+309C）の輪郭。ある場合は手続き生成の代わりに使う。 */
    standaloneAccentContours?: PathContour[];
  }
): PathContour[] {
  return synthesizeDakutenContoursWithAccent(baseContours, isHandakuten, options).combined;
}

/**
 * 作成済みのすべての清音から濁音・半濁音を一括自動合成
 */
export function batchSynthesizeDakuten(
  glyphs: Record<number, GlyphData>,
  options?: {
    overwriteExisting?: boolean;
    scope?: 'all' | 'hiragana' | 'katakana';
    offsetX?: number;
    offsetY?: number;
    baseOffsetX?: number;
    scale?: number;
    dakuStyle?: DakutenStyle;
    handakuStyle?: HandakutenStyle;
    unitsPerEm?: number;
    ascender?: number;
    descender?: number;
    /** M16: project pixel-font settings; see kanaHelper. */
    pixelFontSettings?: PixelFontProjectSettings;
    /** When true and standalone U+309B/U+309C exists, record GlyphComponentRef on target glyphs. */
    linkComponentRef?: boolean;
  }
): {
  updatedGlyphs: Record<number, GlyphData>;
  generatedCount: number;
  linkedCount: number;
  details: { sourceChar: string; targetChar: string; isHandakuten: boolean }[];
} {
  const updatedGlyphs = { ...glyphs };
  let generatedCount = 0;
  let linkedCount = 0;
  const details: { sourceChar: string; targetChar: string; isHandakuten: boolean }[] = [];

  const overwrite = options?.overwriteExisting ?? false;
  const scope = options?.scope ?? 'all';
  const upm = options?.unitsPerEm && options.unitsPerEm > 0 ? options.unitsPerEm : 1000;
  const linkComponentRef = Boolean(options?.linkComponentRef);

  // standalone の濁点・半濁点グリフ（U+309B / U+309C）。輪郭または pixelData がある
  // 場合はその解決済み輪郭を濁点・半濁点の形状として使う。ない場合は手続き生成を使う。
  const standaloneDakuten = glyphs[0x309b];
  const standaloneHandakuten = glyphs[0x309c];
  const resolvedStandaloneDaku = standaloneDakuten
    ? resolveSourceContours(
        standaloneDakuten,
        upm,
        options?.ascender,
        options?.descender,
        options?.pixelFontSettings
      )
    : [];
  const resolvedStandaloneHandaku = standaloneHandakuten
    ? resolveSourceContours(
        standaloneHandakuten,
        upm,
        options?.ascender,
        options?.descender,
        options?.pixelFontSettings
      )
    : [];
  const standaloneDakutenContours =
    resolvedStandaloneDaku.length > 0 ? resolvedStandaloneDaku : undefined;
  const standaloneHandakutenContours =
    resolvedStandaloneHandaku.length > 0 ? resolvedStandaloneHandaku : undefined;

  const buildTarget = (
    sourceChar: string,
    sourceGlyph: GlyphData,
    sourceContours: PathContour[],
    targetChar: string,
    targetCode: number,
    isHandakuten: boolean
  ): void => {
    const existing = glyphs[targetCode];
    if (existing?.locked) return;
    if (isGlyphCompleted(existing) && !overwrite) return;
    const accentSourceContours = isHandakuten
      ? standaloneHandakutenContours
      : standaloneDakutenContours;
    const { combined, accentContours, usedStandalone } = synthesizeDakutenContoursWithAccent(
      sourceContours,
      isHandakuten,
      {
        ...options,
        standaloneAccentContours: accentSourceContours,
      }
    );
    // 合成後の輪郭の bounding box から lsb を再計算する（負のオーバーハングも保持）。
    const combinedBbox = getContoursBoundingBox(combined);
    const lsb = computeLsbFromContours(combined, 0);
    // advanceWidth は親文字の値を維持し、合成後の右端がそれを超える場合だけ
    // 右端座標 + 最小余白（最大 5% UPM）まで広げる。
    const baseAdvance = sourceGlyph.advanceWidth || existing?.advanceWidth || upm;
    const rightMargin = Math.max(0, Math.min(Math.max(0, lsb), Math.round(upm * 0.05)));
    const minRequiredAdvance = Math.round(combinedBbox.maxX + rightMargin);
    const advanceWidth = Math.max(baseAdvance, minRequiredAdvance);

    const accentSourceId = String(isHandakuten ? 0x309c : 0x309b);
    let nextComponentRefs: GlyphComponentRef[] | undefined;
    if (linkComponentRef && usedStandalone && accentSourceContours && accentContours.length > 0) {
      const ref = buildGlyphComponentRef(
        'glyph',
        accentSourceId,
        accentSourceContours,
        accentContours
      );
      const preserved = (existing?.componentRefs || []).filter(
        (r) => !(r.sourceType === 'glyph' && r.sourceId === accentSourceId)
      );
      nextComponentRefs = [...preserved, ref];
      linkedCount++;
    } else if (existing?.componentRefs) {
      // Replacing contours breaks old contourIds on manual overwrite without link mode
      nextComponentRefs = undefined;
    }

    updatedGlyphs[targetCode] = {
      ...withoutAuxData(existing),
      unicode: targetCode,
      char: targetChar,
      name: `uni${targetCode.toString(16).toUpperCase().padStart(4, '0')}`,
      advanceWidth,
      lsb,
      contours: combined,
      ...(nextComponentRefs ? { componentRefs: nextComponentRefs } : {}),
      modified: true,
    };
    if (!nextComponentRefs && 'componentRefs' in updatedGlyphs[targetCode]) {
      delete updatedGlyphs[targetCode].componentRefs;
    }
    generatedCount++;
    details.push({ sourceChar, targetChar, isHandakuten });
  };

  for (const [char, mapping] of Object.entries(DAKUTEN_MAPPINGS)) {
    if (mapping.type !== 'seion') continue;

    const sourceCode = char.codePointAt(0);
    if (!sourceCode) continue;

    const isHiragana = sourceCode >= 0x3041 && sourceCode <= 0x3096;
    const isKatakana = sourceCode >= 0x30a1 && sourceCode <= 0x30fa;

    if (scope === 'hiragana' && !isHiragana) continue;
    if (scope === 'katakana' && !isKatakana) continue;

    const sourceGlyph = glyphs[sourceCode];
    if (!sourceGlyph) continue;
    // contours が空でも pixelData がある親文字は対象に含める。
    const sourceContours = resolveSourceContours(
      sourceGlyph,
      upm,
      options?.ascender,
      options?.descender,
      options?.pixelFontSettings
    );
    if (sourceContours.length === 0) {
      // 親文字が未作成ならスキップ
      continue;
    }

    // 濁音
    if (mapping.daku) {
      const targetChar = mapping.daku;
      const targetCode = targetChar.codePointAt(0);
      if (targetCode) {
        buildTarget(char, sourceGlyph, sourceContours, targetChar, targetCode, false);
      }
    }

    // 半濁音
    if (mapping.handaku) {
      const targetChar = mapping.handaku;
      const targetCode = targetChar.codePointAt(0);
      if (targetCode) {
        buildTarget(char, sourceGlyph, sourceContours, targetChar, targetCode, true);
      }
    }
  }

  return { updatedGlyphs, generatedCount, linkedCount, details };
}
