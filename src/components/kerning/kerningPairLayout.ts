import type { FontProject, GlyphData, PathContour } from '../../types';
import { getContoursBoundingBox } from '../../utils/path';
import { resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import { parseKerningPairKey } from '../../utils/font/validation';
import { codePairKey } from '../../utils/kerningPairs';
import {
  formatKerningPairKey,
  formatPairKeyDisplay,
  safeCharFromCode,
} from './kerningModalHelpers';

export interface RegisteredPairEntry {
  pairKey: string;
  baseVal?: number;
  effectiveVal: number;
  isCustomOnly: boolean;
  isOverriddenByCustom: boolean;
  classVal?: number;
}

export interface PairGlyphsInfo {
  leftGlyph: GlyphData | null;
  rightGlyph: GlyphData | null;
  leftContours: PathContour[];
  rightContours: PathContour[];
}

export function buildRegisteredPairEntries(params: {
  kerningPairs: Record<string, number>;
  openTypeEnabled: boolean;
  customKerningPairs?: NonNullable<FontProject['openTypeFeatures']>['customKerningPairs'];
  customKerningAmountByCodePair: Map<string, number>;
  classKerningByCodePair: Map<string, number>;
}): RegisteredPairEntry[] {
  const {
    kerningPairs,
    openTypeEnabled,
    customKerningPairs,
    customKerningAmountByCodePair,
    classKerningByCodePair,
  } = params;
  const seenCodePairs = new Set<string>();
  const list: RegisteredPairEntry[] = [];

  for (const [pairKey, rawVal] of Object.entries(kerningPairs)) {
    const { left, right } = parseKerningPairKey(pairKey);
    if (left !== null && right !== null) {
      const cpKey = codePairKey(left, right);
      seenCodePairs.add(cpKey);
      const customVal = customKerningAmountByCodePair.get(cpKey);
      const classVal = classKerningByCodePair.get(cpKey);
      const isOverriddenByCustom = customVal !== undefined && customVal !== rawVal;
      list.push({
        pairKey,
        baseVal: rawVal,
        effectiveVal: customVal !== undefined ? customVal : rawVal,
        isCustomOnly: false,
        isOverriddenByCustom,
        ...(classVal !== undefined ? { classVal } : {}),
      });
    } else {
      list.push({
        pairKey,
        baseVal: rawVal,
        effectiveVal: rawVal,
        isCustomOnly: false,
        isOverriddenByCustom: false,
      });
    }
  }

  if (openTypeEnabled) {
    for (const cp of customKerningPairs || []) {
      if (!cp.enabled || !Number.isFinite(cp.amount)) continue;
      const cpKey = codePairKey(cp.firstUnicode, cp.secondUnicode);
      if (seenCodePairs.has(cpKey)) continue;
      seenCodePairs.add(cpKey);
      const lc = safeCharFromCode(cp.firstUnicode);
      const rc = safeCharFromCode(cp.secondUnicode);
      if (!lc || !rc) continue;
      const classVal = classKerningByCodePair.get(cpKey);
      list.push({
        pairKey: formatKerningPairKey(lc, rc),
        effectiveVal: cp.amount,
        isCustomOnly: true,
        isOverriddenByCustom: false,
        ...(classVal !== undefined ? { classVal } : {}),
      });
    }
  }
  return list;
}

export function filterRegisteredPairEntries(
  registeredPairEntries: RegisteredPairEntry[],
  pairSearchQuery: string
): RegisteredPairEntry[] {
  const q = pairSearchQuery.trim().toLowerCase();
  if (!q) return registeredPairEntries;
  const normalizedHex = q.replace(/^u\+/i, '');
  return registeredPairEntries.filter(({ pairKey }) => {
    const display = formatPairKeyDisplay(pairKey).toLowerCase();
    const { left, right } = parseKerningPairKey(pairKey);
    const leftHex = left ? left.toString(16).toLowerCase() : '';
    const rightHex = right ? right.toString(16).toLowerCase() : '';
    return (
      display.includes(q) ||
      pairKey.toLowerCase().includes(q) ||
      leftHex.includes(normalizedHex) ||
      rightHex.includes(normalizedHex)
    );
  });
}

export function computePairComparisonLayout(
  pairGlyphs: PairGlyphsInfo,
  upm: number,
  currentPairValue: number
) {
  const leftAdvance =
    pairGlyphs.leftGlyph?.advanceWidth && pairGlyphs.leftGlyph.advanceWidth > 0
      ? pairGlyphs.leftGlyph.advanceWidth
      : upm;
  const rightAdvance =
    pairGlyphs.rightGlyph?.advanceWidth && pairGlyphs.rightGlyph.advanceWidth > 0
      ? pairGlyphs.rightGlyph.advanceWidth
      : upm;
  const rightBaseX = leftAdvance;
  const rightKernX = leftAdvance + currentPairValue;

  let minX = 0;
  let minY = 0;
  let maxX = Math.max(leftAdvance + rightAdvance, rightKernX + rightAdvance, upm * 2);
  let maxY = upm;

  if (pairGlyphs.leftContours.length > 0) {
    const lb = getContoursBoundingBox(pairGlyphs.leftContours);
    minX = Math.min(minX, lb.minX);
    minY = Math.min(minY, lb.minY);
    maxX = Math.max(maxX, lb.maxX);
    maxY = Math.max(maxY, lb.maxY);
  }
  if (pairGlyphs.rightContours.length > 0) {
    const rb = getContoursBoundingBox(pairGlyphs.rightContours);
    const minShift = Math.min(rightBaseX, rightKernX);
    const maxShift = Math.max(rightBaseX, rightKernX);
    minX = Math.min(minX, rb.minX + minShift);
    minY = Math.min(minY, rb.minY);
    maxX = Math.max(maxX, rb.maxX + maxShift);
    maxY = Math.max(maxY, rb.maxY);
  }

  const padX = Math.round(upm * 0.06);
  const padY = Math.round(upm * 0.06);
  const vbX = Math.floor(minX - padX);
  const vbY = Math.floor(minY - padY);
  const vbWidth = Math.max(upm, Math.ceil(maxX - minX + padX * 2));
  const vbHeight = Math.max(upm, Math.ceil(maxY - minY + padY * 2));

  return {
    leftAdvance,
    rightBaseX,
    rightKernX,
    vbX,
    vbY,
    vbWidth,
    vbHeight,
    viewBox: `${vbX} ${vbY} ${vbWidth} ${vbHeight}`,
  };
}

export function computeSampleTextLayout(params: {
  sampleText: string;
  project: FontProject;
  upm: number;
  emScale: number;
  effectiveKerningByCodePair: Map<string, number>;
}) {
  const { sampleText, project, upm, emScale, effectiveKerningByCodePair } = params;
  const chars = Array.from(sampleText);
  let cursorX = Math.round(50 * emScale);
  const items = chars.map((ch, idx) => {
    const code = ch.codePointAt(0);
    const glyph = code ? project.glyphs[code] : null;
    const contours = glyph
      ? resolveGlyphContoursForTools(glyph, project.metadata, project.pixelFontSettings)
      : [];
    const defaultAdv = code && code <= 255 ? Math.round(upm * 0.55) : upm;
    const currentAdvance =
      glyph?.advanceWidth && glyph.advanceWidth > 0 ? glyph.advanceWidth : defaultAdv;

    let kernOffset = 0;
    if (idx < chars.length - 1 && code) {
      const nextCode = chars[idx + 1].codePointAt(0);
      if (nextCode) {
        kernOffset = effectiveKerningByCodePair.get(`${code}:${nextCode}`) ?? 0;
      }
    }

    const x = cursorX;
    cursorX += currentAdvance + kernOffset;
    return { ch, idx, glyph, contours, currentAdvance, x };
  });
  const totalWidth = Math.max(upm * 2, cursorX + Math.round(80 * emScale));
  return { items, totalWidth };
}
