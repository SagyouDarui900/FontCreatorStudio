import * as opentype from 'opentype.js';
import { FontProject, GlyphData } from '../../types';
import { resolveGlyphContoursForTools } from '../glyphCompletion';
import { compileFont } from './compilerCore';
import { extractSfntTableBytes } from './cmapTable';
import { injectSfntTables } from './kernTable';
import {
  convertMatchedOpenTypePathsToTrueTypeContours,
  convertOpenTypePathToTrueTypeContours,
  rebuildTrueTypeGlyfTablesFromContours,
  TrueTypePoint,
} from './ttfWriter';
import { DEFAULT_UPM } from './constants';
import {
  buildFvarTableBytes,
  buildGvarTableBytes,
  buildStatTableBytes,
  type GvarGlyphDelta,
  type VariableAxisSpec,
} from './variableFontTables';
import {
  adjustVariableContoursWeightDensitySafe,
  buildUpdatedNameTable,
  flattenTrueTypePoints,
  getGlyphPointCountFromTtfBuffer,
} from './variableFontHelpers';

export interface VariableFontPrototypeResult {
  buffer: ArrayBuffer;
  axisTag: 'wght';
  minWeight: number;
  defaultWeight: number;
  maxWeight: number;
  variableGlyphCount: number;
  skippedGlyphCount: number;
  warnings: string[];
}

/**
 * Compile a prototype single-axis (`wght`: Regular 400 -> Bold 700) Variable Font (.ttf)
 * by pairing the project's base TrueType outlines with weight-offset outlines on
 * every glyph whose TrueType point topology matches across both masters.
 */
export function compileVariableFontPrototype(
  project: FontProject,
  options?: { boldWeightDelta?: number; maxWeight?: number; defaultWeight?: number; minWeight?: number }
): VariableFontPrototypeResult {
  const upm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : DEFAULT_UPM;
  const emScale = upm / 1000;
  const boldDelta = (options?.boldWeightDelta ?? 65) * emScale;
  const minWeight = options?.minWeight ?? 400;
  const defaultWeight = options?.defaultWeight ?? 400;
  const maxWeight = options?.maxWeight ?? 700;

  // Base master TTF (without overlap unioning so contour topology remains deterministic)
  const baseCompiled = compileFont(project, {
    format: 'ttf',
    scaleFactor: 1.0,
    mergeOverlaps: false,
    balanceSideBearings: false,
    normalizeWinding: true,
    skipBlobUrl: true,
  });

  // Heavy master glyphs generated via density-aware uniform stroke offset
  const boldGlyphs: Record<number, GlyphData> = {};
  for (const [k, g] of Object.entries(project.glyphs || {})) {
    if (!g) continue;
    const contours = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
    if (contours.length === 0) {
      boldGlyphs[Number(k)] = { ...g };
      continue;
    }
    const adjusted = adjustVariableContoursWeightDensitySafe(contours, boldDelta);
    boldGlyphs[Number(k)] = {
      ...g,
      contours: adjusted,
      pixelData: undefined,
      vectorContoursBackup: undefined,
    };
  }
  const boldProject: FontProject = {
    ...project,
    metadata: {
      ...project.metadata,
      styleName: 'Bold',
      usWeightClass: maxWeight,
    },
    glyphs: boldGlyphs,
  };
  const boldCompiled = compileFont(boldProject, {
    format: 'ttf',
    scaleFactor: 1.0,
    mergeOverlaps: false,
    balanceSideBearings: false,
    normalizeWinding: true,
    skipBlobUrl: true,
  });

  const baseNumGlyphs = baseCompiled.font.glyphs.length;
  const boldGlyphByName = new Map<string, opentype.Glyph>();
  for (let i = 0; i < boldCompiled.font.glyphs.length; i++) {
    const g = boldCompiled.font.glyphs.get(i);
    if (g?.name) boldGlyphByName.set(g.name, g);
  }

  const gvarDeltas: GvarGlyphDelta[] = [];
  const matchedBaseContoursByGid: TrueTypePoint[][][] = [];
  const glyphNames: string[] = [];
  let needsGlyfRebuild = false;
  let variableGlyphCount = 0;
  let skippedGlyphCount = 0;
  const warnings: string[] = [...baseCompiled.warnings];

  for (let gid = 0; gid < baseNumGlyphs; gid++) {
    const gBase = baseCompiled.font.glyphs.get(gid);
    glyphNames.push(gBase?.name || `gid_${gid}`);
    const defaultBaseContours = convertOpenTypePathToTrueTypeContours(gBase?.path, 0.5);
    matchedBaseContoursByGid.push(defaultBaseContours);

    if (gid === 0 || !gBase || defaultBaseContours.length === 0) continue;

    const gBold =
      (gBase.name ? boldGlyphByName.get(gBase.name) : undefined) ??
      (gid < boldCompiled.font.glyphs.length ? boldCompiled.font.glyphs.get(gid) : undefined);
    if (!gBold) continue;

    // Use shared-parameter De Casteljau sampling so cubic->quadratic subdivision matches 1-to-1
    const matched = convertMatchedOpenTypePathsToTrueTypeContours([gBase.path, gBold.path], 0.5);
    let baseContours: TrueTypePoint[][];
    let boldContours: TrueTypePoint[][];
    if (matched && matched.length === 2 && matched[0].length > 0) {
      baseContours = matched[0];
      boldContours = matched[1];
      const defLen = flattenTrueTypePoints(defaultBaseContours).length;
      const newLen = flattenTrueTypePoints(baseContours).length;
      if (newLen !== defLen) {
        matchedBaseContoursByGid[gid] = baseContours;
        needsGlyfRebuild = true;
      }
    } else {
      baseContours = defaultBaseContours;
      boldContours = convertOpenTypePathToTrueTypeContours(gBold.path, 0.5);
    }

    const basePts = flattenTrueTypePoints(baseContours);
    const boldPts = flattenTrueTypePoints(boldContours);

    const contoursMatch =
      baseContours.length === boldContours.length &&
      baseContours.every((c, idx) => c.length === boldContours[idx]?.length);

    if (!contoursMatch || basePts.length !== boldPts.length || basePts.length === 0) {
      skippedGlyphCount++;
      continue;
    }

    if (!needsGlyfRebuild) {
      const encodedPtCount = getGlyphPointCountFromTtfBuffer(baseCompiled.buffer, gid, baseNumGlyphs);
      if (encodedPtCount !== null && basePts.length !== encodedPtCount) {
        matchedBaseContoursByGid[gid] = baseContours;
        needsGlyfRebuild = true;
      }
    }

    // Include 4 TrueType phantom points (LSB, RSB, TSB, BSB); phantom point 1 carries advanceWidth delta
    const dx: number[] = [];
    const dy: number[] = [];
    for (let p = 0; p < basePts.length; p++) {
      dx.push(Math.round(boldPts[p].x - basePts[p].x));
      dy.push(Math.round(boldPts[p].y - basePts[p].y));
    }
    const baseAdv = gBase.advanceWidth ?? 0;
    const advDelta = Math.round((gBold.advanceWidth ?? baseAdv) - baseAdv);
    for (let ph = 0; ph < 4; ph++) {
      dx.push(ph === 1 ? advDelta : 0);
      dy.push(0);
    }

    gvarDeltas.push({ glyphIndex: gid, dx, dy });
    variableGlyphCount++;
  }

  const baseBufferForVf = needsGlyfRebuild
    ? rebuildTrueTypeGlyfTablesFromContours(baseCompiled.buffer, matchedBaseContoursByGid, glyphNames)
    : baseCompiled.buffer;

  if (skippedGlyphCount > 0) {
    warnings.push(
      `輪郭構造が異なる ${skippedGlyphCount} 文字はバリアブル補間対象からスキップされました。`
    );
  }

  const wghtAxis: VariableAxisSpec = {
    tag: 'wght',
    minValue: minWeight,
    defaultValue: defaultWeight,
    maxValue: maxWeight,
    axisNameID: 256,
  };
  const fvarBytes = buildFvarTableBytes(
    [wghtAxis],
    [
      { subfamilyNameID: 257, coordinates: [defaultWeight] },
      { subfamilyNameID: 258, coordinates: [maxWeight] },
    ]
  );
  const statBytes = buildStatTableBytes(wghtAxis, [
    { value: defaultWeight, nameID: 257, elidable: true },
    { value: maxWeight, nameID: 258, elidable: false },
  ]);
  const gvarBytes = buildGvarTableBytes(baseNumGlyphs, gvarDeltas);

  // Verify existing head exists before injecting VF tables
  if (!extractSfntTableBytes(baseBufferForVf, 'head')) {
    throw new Error('バリアブルフォント生成に必要な head テーブルが見つかりません');
  }

  const existingNameBytes = extractSfntTableBytes(baseBufferForVf, 'name');
  const updatedNameBytes = buildUpdatedNameTable(existingNameBytes, [
    { nameID: 256, text: 'Weight' },
    { nameID: 257, text: 'Regular' },
    { nameID: 258, text: 'Bold' },
  ]);

  const vfBuffer = injectSfntTables(baseBufferForVf, [
    { tag: 'name', data: updatedNameBytes },
    { tag: 'STAT', data: statBytes },
    { tag: 'fvar', data: fvarBytes },
    { tag: 'gvar', data: gvarBytes },
  ]);

  return {
    buffer: vfBuffer,
    axisTag: 'wght',
    minWeight,
    defaultWeight,
    maxWeight,
    variableGlyphCount,
    skippedGlyphCount,
    warnings,
  };
}
