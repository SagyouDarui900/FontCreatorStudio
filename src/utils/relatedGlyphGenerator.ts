import { FontProject, GlyphData, PixelFontProjectSettings } from '../types';
import { KANA_PAIRS } from '../data/unicodeTables';
import { DAKUTEN_MAPPINGS, batchSynthesizeDakuten, DakutenStyle, HandakutenStyle } from './dakutenHelper';
import { batchGenerateSmallKana } from './kanaHelper';
import type { SmallKanaOptions } from './pathUtils';
import { isGlyphCompleted } from './glyphCompletion';

export type MissingRelatedGlyphKind = 'dakuten' | 'handakuten' | 'smallKana';

export interface MissingRelatedGlyphCandidate {
  id: string;
  kind: MissingRelatedGlyphKind;
  sourceChar: string;
  sourceCode: number;
  targetChar: string;
  targetCode: number;
  script: 'hiragana' | 'katakana';
}

export interface MissingRelatedScanResult {
  candidates: MissingRelatedGlyphCandidate[];
  lockedSkippedCount: number;
}

function getScriptKind(code: number): 'hiragana' | 'katakana' {
  return code >= 0x30a0 && code <= 0x30ff ? 'katakana' : 'hiragana';
}

/**
 * Scan project glyphs using DAKUTEN_MAPPINGS and KANA_PAIRS to find related
 * characters whose source glyph is completed while target glyph is uncreated.
 */
export function scanMissingRelatedGlyphs(
  glyphs: Record<number, GlyphData>
): MissingRelatedScanResult {
  const candidates: MissingRelatedGlyphCandidate[] = [];
  const seenTargets = new Set<number>();
  let lockedSkippedCount = 0;

  // 1. Dakuten & Handakuten missing targets
  for (const [sourceChar, mapping] of Object.entries(DAKUTEN_MAPPINGS)) {
    if (mapping.type !== 'seion') continue;
    const sourceCode = sourceChar.codePointAt(0);
    if (!sourceCode) continue;
    if (!isGlyphCompleted(glyphs[sourceCode])) continue;

    const targets: Array<{ char: string; kind: 'dakuten' | 'handakuten' }> = [];
    if (mapping.daku) targets.push({ char: mapping.daku, kind: 'dakuten' });
    if (mapping.handaku) targets.push({ char: mapping.handaku, kind: 'handakuten' });

    for (const target of targets) {
      const targetCode = target.char.codePointAt(0);
      if (!targetCode || seenTargets.has(targetCode)) continue;
      const existing = glyphs[targetCode];
      if (isGlyphCompleted(existing)) continue;
      if (existing?.locked) {
        lockedSkippedCount++;
        continue;
      }
      seenTargets.add(targetCode);
      candidates.push({
        id: `${target.kind}:${targetCode}`,
        kind: target.kind,
        sourceChar,
        sourceCode,
        targetChar: target.char,
        targetCode,
        script: getScriptKind(targetCode),
      });
    }
  }

  // 2. Small Kana missing targets
  for (const [sourceChar, pair] of Object.entries(KANA_PAIRS)) {
    const sourceCode = sourceChar.codePointAt(0);
    if (!sourceCode) continue;
    if (!isGlyphCompleted(glyphs[sourceCode])) continue;

    const targetCode = pair.smallUnicode;
    if (seenTargets.has(targetCode)) continue;
    const existing = glyphs[targetCode];
    if (isGlyphCompleted(existing)) continue;
    if (existing?.locked) {
      lockedSkippedCount++;
      continue;
    }
    seenTargets.add(targetCode);
    candidates.push({
      id: `smallKana:${targetCode}`,
      kind: 'smallKana',
      sourceChar,
      sourceCode,
      targetChar: pair.smallChar,
      targetCode,
      script: getScriptKind(targetCode),
    });
  }

  return { candidates, lockedSkippedCount };
}

export interface GenerateSelectedRelatedOptions {
  dakuten?: {
    offsetX?: number;
    offsetY?: number;
    baseOffsetX?: number;
    scale?: number;
    dakuStyle?: DakutenStyle;
    handakuStyle?: HandakutenStyle;
    linkComponentRef?: boolean;
  };
  smallKana?: SmallKanaOptions & {
    shrinkAdvanceWidth?: boolean;
  };
  unitsPerEm?: number;
  ascender?: number;
  descender?: number;
  pixelFontSettings?: PixelFontProjectSettings;
}

/**
 * Generate only the selected uncreated related glyphs using the canonical
 * batch synthesis helpers so coordinates, UPM scaling, standalone marks,
 * LSB/advanceWidth, and pixel-data cleanup stay identical.
 */
export function generateSelectedRelatedGlyphs(
  projectGlyphs: Record<number, GlyphData>,
  selectedCandidates: MissingRelatedGlyphCandidate[],
  options?: GenerateSelectedRelatedOptions
): {
  updatedGlyphs: Record<number, GlyphData>;
  changedUnicodes: number[];
  generatedDetails: MissingRelatedGlyphCandidate[];
} {
  const selectedCodes = new Set(selectedCandidates.map((c) => c.targetCode));
  if (selectedCodes.size === 0) {
    return { updatedGlyphs: { ...projectGlyphs }, changedUnicodes: [], generatedDetails: [] };
  }

  const upm = options?.unitsPerEm && options.unitsPerEm > 0 ? options.unitsPerEm : 1000;

  const hasDakutenSelected = selectedCandidates.some(
    (c) => c.kind === 'dakuten' || c.kind === 'handakuten'
  );
  const hasSmallSelected = selectedCandidates.some((c) => c.kind === 'smallKana');

  const workingGlyphs: Record<number, GlyphData> = { ...projectGlyphs };
  const changedUnicodes: number[] = [];
  const generatedDetails: MissingRelatedGlyphCandidate[] = [];

  if (hasDakutenSelected) {
    const dakuResult = batchSynthesizeDakuten(projectGlyphs, {
      overwriteExisting: false,
      scope: 'all',
      offsetX: options?.dakuten?.offsetX,
      offsetY: options?.dakuten?.offsetY,
      baseOffsetX: options?.dakuten?.baseOffsetX,
      scale: options?.dakuten?.scale,
      dakuStyle: options?.dakuten?.dakuStyle,
      handakuStyle: options?.dakuten?.handakuStyle,
      linkComponentRef: options?.dakuten?.linkComponentRef,
      unitsPerEm: upm,
      ascender: options?.ascender,
      descender: options?.descender,
      pixelFontSettings: options?.pixelFontSettings,
    });
    for (const cand of selectedCandidates) {
      if (cand.kind !== 'dakuten' && cand.kind !== 'handakuten') continue;
      const generated = dakuResult.updatedGlyphs[cand.targetCode];
      if (generated && generated !== projectGlyphs[cand.targetCode]) {
        workingGlyphs[cand.targetCode] = generated;
        changedUnicodes.push(cand.targetCode);
        generatedDetails.push(cand);
      }
    }
  }

  if (hasSmallSelected) {
    const smallResult = batchGenerateSmallKana(projectGlyphs, {
      overwriteExisting: false,
      scope: 'all',
      scale: options?.smallKana?.scale,
      placement: options?.smallKana?.placement,
      offsetX: options?.smallKana?.offsetX,
      offsetY: options?.smallKana?.offsetY,
      weightDelta: options?.smallKana?.weightDelta,
      shrinkAdvanceWidth: options?.smallKana?.shrinkAdvanceWidth,
      unitsPerEm: upm,
      ascender: options?.ascender,
      descender: options?.descender,
      pixelFontSettings: options?.pixelFontSettings,
    });
    for (const cand of selectedCandidates) {
      if (cand.kind !== 'smallKana') continue;
      const generated = smallResult.updatedGlyphs[cand.targetCode];
      if (generated && generated !== projectGlyphs[cand.targetCode]) {
        workingGlyphs[cand.targetCode] = generated;
        changedUnicodes.push(cand.targetCode);
        generatedDetails.push(cand);
      }
    }
  }

  return {
    updatedGlyphs: workingGlyphs,
    changedUnicodes,
    generatedDetails,
  };
}

export function previewRelatedGlyphFromProject(
  project: FontProject,
  candidate: MissingRelatedGlyphCandidate,
  options?: GenerateSelectedRelatedOptions
): GlyphData | null {
  const { updatedGlyphs } = generateSelectedRelatedGlyphs(
    project.glyphs || {},
    [candidate],
    {
      unitsPerEm: project.metadata?.unitsPerEm,
      ascender: project.metadata?.ascender,
      descender: project.metadata?.descender,
      pixelFontSettings: project.pixelFontSettings,
      ...options,
    }
  );
  return updatedGlyphs[candidate.targetCode] || null;
}
