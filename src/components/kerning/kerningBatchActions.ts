import type { FontProject } from '../../types';
import {
  KERNING_PRESET_GROUPS,
  calculateAutoKernOffset,
} from '../../utils/metricsHelper';
import { isGlyphCompleted } from '../../utils/glyphCompletion';
import { parseKerningPairKey } from '../../utils/font/validation';
import { codePairKey } from '../../utils/kerningPairs';
import { findPairKeyInMap, formatKerningPairKey, stripMatchingKerningPairKeys } from './kerningModalHelpers';

export interface ComputeAutoKernResult {
  status: 'insufficient_glyphs' | 'no_changes' | 'ok';
  autoKernedCount: number;
  skippedExistingCount: number;
  kerningPatch: Record<string, number>;
  removedAliasKeys?: string[];
  writtenValues: Map<string, number>;
}

/**
 * Pure computation for FontForge-style AutoKern across preset and existing pairs.
 */
export function computeAutoKernAllPairs(params: {
  project: FontProject;
  autoKernTargetGap: number;
  autoKernMinDelta: number;
  autoKernOverwrite: boolean;
  upm: number;
  pixelOptions: {
    ascender?: number;
    descender?: number;
    pixelFontSettings?: FontProject['pixelFontSettings'];
  };
  customKerningAmountByCodePair: Map<string, number>;
  classKerningByCodePair: Map<string, number>;
}): ComputeAutoKernResult {
  const {
    project,
    autoKernTargetGap,
    autoKernMinDelta,
    autoKernOverwrite,
    upm,
    pixelOptions,
    customKerningAmountByCodePair,
    classKerningByCodePair,
  } = params;

  const glyphEntries = Object.values(project.glyphs || {}).filter((g) => isGlyphCompleted(g));
  if (glyphEntries.length < 2) {
    return {
      status: 'insufficient_glyphs',
      autoKernedCount: 0,
      skippedExistingCount: 0,
      kerningPatch: {},
      writtenValues: new Map(),
    };
  }

  const nextKerning = { ...(project.kerning || {}) };
  const candidateMap = new Map<string, { leftCode: number; rightCode: number; preferredKey: string }>();

  for (const group of KERNING_PRESET_GROUPS) {
    for (const p of group.pairs) {
      const leftCode = p.left.codePointAt(0);
      const rightCode = p.right.codePointAt(0);
      if (!leftCode || !rightCode) continue;
      const existingKey = findPairKeyInMap(nextKerning, leftCode, rightCode);
      candidateMap.set(`${leftCode}:${rightCode}`, {
        leftCode,
        rightCode,
        preferredKey: existingKey || formatKerningPairKey(p.left, p.right),
      });
    }
  }

  for (const existingKey of Object.keys(nextKerning)) {
    const { left, right } = parseKerningPairKey(existingKey);
    if (left && right && !candidateMap.has(`${left}:${right}`)) {
      candidateMap.set(`${left}:${right}`, {
        leftCode: left,
        rightCode: right,
        preferredKey: existingKey,
      });
    }
  }

  let autoKernedCount = 0;
  let skippedExistingCount = 0;
  const writtenValues = new Map<string, number>();

  for (const cand of candidateMap.values()) {
    const cpKey = codePairKey(cand.leftCode, cand.rightCode);
    const hasBase = findPairKeyInMap(nextKerning, cand.leftCode, cand.rightCode) !== null;
    const hasCustom = customKerningAmountByCodePair.has(cpKey);
    const hasClass = classKerningByCodePair.has(cpKey);
    const alreadyRegistered = hasBase || hasCustom || hasClass;
    if (alreadyRegistered && !autoKernOverwrite) {
      skippedExistingCount++;
      continue;
    }

    const leftGlyph = project.glyphs[cand.leftCode];
    const rightGlyph = project.glyphs[cand.rightCode];
    if (!isGlyphCompleted(leftGlyph) || !isGlyphCompleted(rightGlyph)) continue;

    const rawOffset = calculateAutoKernOffset(
      leftGlyph,
      rightGlyph,
      autoKernTargetGap,
      upm,
      pixelOptions
    );
    const offset = Math.abs(rawOffset) < autoKernMinDelta ? 0 : rawOffset;
    const prevVal = hasCustom
      ? customKerningAmountByCodePair.get(cpKey)
      : hasBase
        ? nextKerning[cand.preferredKey]
        : hasClass
          ? classKerningByCodePair.get(cpKey)
          : undefined;
    if (offset !== 0 || (autoKernOverwrite && prevVal !== undefined && prevVal !== 0)) {
      stripMatchingKerningPairKeys(nextKerning, cand.leftCode, cand.rightCode);
      nextKerning[cand.preferredKey] = offset;
      writtenValues.set(cpKey, offset);
      autoKernedCount++;
    }
  }

  if (autoKernedCount === 0) {
    return {
      status: 'no_changes',
      autoKernedCount: 0,
      skippedExistingCount,
      kerningPatch: {},
      writtenValues,
    };
  }

  const kerningPatch: Record<string, number> = {};
  for (const [key, value] of Object.entries(nextKerning)) {
    if (project.kerning?.[key] !== value) {
      kerningPatch[key] = value;
    }
  }
  const removedAliasKeys: string[] = [];
  for (const existingKey of Object.keys(project.kerning || {})) {
    if (!Object.prototype.hasOwnProperty.call(nextKerning, existingKey)) {
      removedAliasKeys.push(existingKey);
    }
  }

  return {
    status: 'ok',
    autoKernedCount,
    skippedExistingCount,
    kerningPatch,
    removedAliasKeys,
    writtenValues,
  };
}
