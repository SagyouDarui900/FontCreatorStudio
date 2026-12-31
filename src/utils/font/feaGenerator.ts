import { FontProject } from '../../types';
import { isAsymmetricOrPunctuationGlyph } from './constants';
import { buildEffectiveKerningByCodePair } from '../kerningPairs';
import { formatBareGlyphNameForFea } from './feaTypes';

export function generateFeaFromOpenTypeConfig(project: FontProject): string {
  const lines: string[] = [
    '# Adobe OpenType Feature File (.fea)',
    `# Project: ${project.metadata?.familyName || 'CustomFont'} (${project.metadata?.styleName || 'Regular'})`,
    '',
    'languagesystem DFLT dflt;',
    'languagesystem hani dflt;',
    'languagesystem kana dflt;',
    'languagesystem latn dflt;',
    '',
  ];

  const cfg = project.openTypeFeatures;
  const internalGlyphs = project.internalGlyphs || {};

  // Vertical Writing ('vert')
  if (cfg?.verticalWriting?.enabled) {
    const subs = (cfg.verticalWriting.substitutions || []).filter((s) => s.enabled);
    if (subs.length > 0) {
      lines.push('feature vert {');
      for (const s of subs) {
        const src = formatBareGlyphNameForFea(s.sourceUnicode);
        const dst = s.vertInternalGlyphId
          ? (internalGlyphs[s.vertInternalGlyphId]?.name || s.vertInternalGlyphId)
          : formatBareGlyphNameForFea(s.vertUnicode);
        lines.push(`  sub ${src} by ${dst}; # vert substitution`);
      }
      lines.push('} vert;', '');
    }
  }

  // Ligatures / Compositions ('liga', 'dlig', 'rlig', 'ccmp')
  const ligGroups = new Map<'liga' | 'dlig' | 'rlig' | 'ccmp', NonNullable<typeof cfg>['ligatures']>();
  for (const lig of cfg?.ligatures || []) {
    if (!lig.enabled || lig.inputChars.length < 2) continue;
    const list = ligGroups.get(lig.type) ?? [];
    list.push(lig);
    ligGroups.set(lig.type, list);
  }
  for (const [tag, list] of ligGroups.entries()) {
    lines.push(`feature ${tag} {`);
    for (const lig of list) {
      const inputs = lig.inputChars
        .map((ch) => formatBareGlyphNameForFea(ch.codePointAt(0) ?? 0x20))
        .join(' ');
      const dst = lig.substituteInternalGlyphId
        ? (internalGlyphs[lig.substituteInternalGlyphId]?.name || lig.substituteInternalGlyphId)
        : formatBareGlyphNameForFea(lig.substituteUnicode);
      lines.push(`  sub ${inputs} by ${dst}; # ${lig.name}`);
    }
    lines.push(`} ${tag};`, '');
  }

  // Stylistic sets ('ss01'..'ss20', 'hkna', 'vkna')
  const ssByTag = new Map<string, NonNullable<NonNullable<typeof cfg>['stylisticSets']>>();
  for (const ss of cfg?.stylisticSets || []) {
    if (!ss.enabled) continue;
    const list = ssByTag.get(ss.tag) ?? [];
    list.push(ss);
    ssByTag.set(ss.tag, list);
  }
  for (const [tag, list] of Array.from(ssByTag.entries()).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    lines.push(`feature ${tag} {`);
    for (const ss of list) {
      const src = formatBareGlyphNameForFea(ss.sourceUnicode);
      const dst = ss.substituteInternalGlyphId
        ? (internalGlyphs[ss.substituteInternalGlyphId]?.name || ss.substituteInternalGlyphId)
        : formatBareGlyphNameForFea(ss.substituteUnicode);
      lines.push(`  sub ${src} by ${dst}; # ${ss.name}`);
    }
    lines.push(`} ${tag};`, '');
  }

  // Proportional metrics ('palt' / 'pkna')
  if (cfg?.palt?.enabled && (cfg.palt.paltList || []).some((p) => p.enabled)) {
    const activePalt = cfg.palt.paltList.filter((p) => p.enabled);
    const paltNonKana = activePalt.filter(
      (p) => !(p.unicode >= 0x3041 && p.unicode <= 0x30ff)
    );
    const pknaKana = activePalt.filter(
      (p) => p.unicode >= 0x3041 && p.unicode <= 0x30ff
    );
    if (paltNonKana.length > 0) {
      lines.push('feature palt {');
      for (const p of paltNonKana.slice(0, 120)) {
        const delta = Math.round(p.proportionalAdvance - p.originalAdvance);
        if (delta !== 0) {
          lines.push(`  pos ${formatBareGlyphNameForFea(p.unicode)} <0 0 ${delta} 0>;`);
        }
      }
      lines.push('} palt;', '');
    }
    if (pknaKana.length > 0) {
      lines.push('feature pkna {');
      for (const p of pknaKana.slice(0, 120)) {
        const delta = Math.round(p.proportionalAdvance - p.originalAdvance);
        if (delta !== 0) {
          lines.push(`  pos ${formatBareGlyphNameForFea(p.unicode)} <0 0 ${delta} 0>;`);
        }
      }
      lines.push('} pkna;', '');
    }
  }

  // Kerning ('kern')
  const kernMap = buildEffectiveKerningByCodePair(
    project.kerning,
    cfg?.customKerningPairs,
    cfg?.enabled !== false,
    project.kerningGroups,
    project.kerningClassPairs
  );
  if (kernMap.size > 0) {
    lines.push('feature kern {');
    let written = 0;
    for (const [key, amount] of kernMap.entries()) {
      if (written >= 200) {
        lines.push(`  # ... 他 ${kernMap.size - written} 件のカーニングペア`);
        break;
      }
      const [lStr, rStr] = key.split(':');
      const l = Number(lStr);
      const r = Number(rStr);
      const val = Math.round(amount);
      if (Number.isInteger(l) && Number.isInteger(r) && val !== 0) {
        lines.push(
          `  pos ${formatBareGlyphNameForFea(l)} ${formatBareGlyphNameForFea(r)} ${val};`
        );
        written++;
      }
    }
    lines.push('} kern;', '');
  }

  // Mark positioning ('mark') from glyph anchors
  const upm = project.metadata?.unitsPerEm || 1000;
  const baselineY =
    typeof project.metadata?.ascender === 'number' && project.metadata.ascender > 0
      ? project.metadata.ascender
      : Math.round(upm * 0.8);
  const baseAnchorGlyphs = Object.values(project.glyphs || {}).filter((g) =>
    (g.anchors || []).some((a) => !a.role || a.role === 'base')
  );
  const markAnchorGlyphs = Object.values(project.glyphs || {}).filter((g) =>
    (g.anchors || []).some((a) => a.role && a.role !== 'base')
  );

  if (baseAnchorGlyphs.length > 0 && markAnchorGlyphs.length > 0) {
    lines.push('feature mark {');
    for (const mg of markAnchorGlyphs) {
      for (const ma of mg.anchors || []) {
        if (!ma.role || ma.role === 'base') continue;
        const fx = Math.round(ma.x);
        const fy = Math.round(baselineY - ma.y);
        lines.push(
          `  markClass ${formatBareGlyphNameForFea(mg.unicode)} <anchor ${fx} ${fy}> @MC_${ma.name};`
        );
      }
    }
    for (const bg of baseAnchorGlyphs) {
      for (const ba of bg.anchors || []) {
        if (ba.role && ba.role !== 'base') continue;
        const fx = Math.round(ba.x);
        const fy = Math.round(baselineY - ba.y);
        lines.push(
          `  pos base ${formatBareGlyphNameForFea(bg.unicode)} <anchor ${fx} ${fy}> mark @MC_${ba.name};`
        );
      }
    }
    lines.push('} mark;', '');
  }

  if (lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}

/**
 * Helper to compute transformed anchor coordinates in compiled font space
 * matching compilerCore.ts exportScaleFactor + optical centering + baselineY.
 */
export function transformGlyphAnchorToFontSpace(
  anchor: { x: number; y: number },
  glyphUnicode: number,
  glyphChar: string,
  origBbox: { width: number; height: number; centerX: number; minX: number; minY: number; maxX: number; maxY: number } | undefined,
  scaledBboxCenterX: number | undefined,
  advWidth: number,
  upm: number,
  baselineY: number,
  exportScaleFactor: number,
  shouldBalance: boolean,
  safeScale: number
): { x: number; y: number } {
  let ax = anchor.x;
  let ay = anchor.y;

  if (origBbox && origBbox.width > 0 && origBbox.height > 0) {
    if (Math.abs(exportScaleFactor - 1.0) > 0.001) {
      const isAsymmetric = isAsymmetricOrPunctuationGlyph(glyphUnicode, glyphChar);
      const cx = shouldBalance && !isAsymmetric ? origBbox.centerX : advWidth / 2;
      const cy = Math.round(upm * 0.45);
      ax = Math.round(cx + (ax - cx) * safeScale);
      ay = Math.round(cy + (ay - cy) * safeScale);
    }
    if (shouldBalance && !isAsymmetricOrPunctuationGlyph(glyphUnicode, glyphChar) && typeof scaledBboxCenterX === 'number') {
      const dx = Math.round(advWidth / 2 - scaledBboxCenterX);
      ax += dx;
    }
  }

  return {
    x: Math.round(ax),
    y: Math.round(baselineY - ay),
  };
}
