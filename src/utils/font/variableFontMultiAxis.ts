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
  buildHvarTableBytes,
  buildMultiAxisGvarTableBytes,
  buildMultiAxisStatTableBytes,
  buildVvarTableBytes,
  type VariableAxisSpec,
  type VariableInstanceSpec,
} from './variableFontTables';
import {
  adjustVariableContoursWeightDensitySafe,
  buildUpdatedNameTable,
  flattenTrueTypePoints,
  getGlyphPointCountFromTtfBuffer,
} from './variableFontHelpers';
import {
  AXIS_DEFAULT_NAMES,
  buildAxisTupleSpecs,
  type MultiAxisConfigItem,
  type VariableAxisTag,
} from './variableFontAxisTuples';

// ============================================================================
// Multi-Axis Variable Font (wght, wdth, slnt, opsz) with gvar, HVAR, fvar, STAT
// ============================================================================

export type { VariableAxisTag, MultiAxisConfigItem };

export interface MultiAxisVariableOptions {
  axes: MultiAxisConfigItem[];
  masterProjects?: Partial<Record<'wghtMax' | 'wdthMin' | 'wdthMax' | 'slntExtreme' | 'opszExtreme', FontProject>>;
}

export interface MultiAxisCompatibilityReport {
  totalGlyphs: number;
  compatibleGlyphs: number;
  skippedGlyphs: number;
  issues: string[];
}

export interface MultiAxisVariableFontResult {
  buffer: ArrayBuffer;
  axes: VariableAxisSpec[];
  tupleCount: number;
  variableGlyphCount: number;
  skippedGlyphCount: number;
  warnings: string[];
}

/**
 * Inspect glyph outline compatibility between base project and optional external/cloned master projects.
 */
export function analyzeMultiAxisCompatibility(
  project: FontProject,
  masterProjects?: Partial<Record<string, FontProject>>
): MultiAxisCompatibilityReport {
  const glyphs = Object.values(project.glyphs || {}).filter(
    (g) => g && resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings).length > 0
  );
  const issues: string[] = [];
  let compatibleGlyphs = 0;
  let skippedGlyphs = 0;

  const masterEntries = Object.entries(masterProjects || {}).filter(([, p]) => Boolean(p)) as Array<
    [string, FontProject]
  >;

  for (const g of glyphs) {
    const baseContours = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
    let glyphOk = true;
    for (const [masterKey, masterProj] of masterEntries) {
      const mg = masterProj.glyphs?.[g.unicode];
      if (!mg) continue;
      const mContours = resolveGlyphContoursForTools(
        mg,
        masterProj.metadata,
        masterProj.pixelFontSettings
      );
      if (mContours.length !== baseContours.length) {
        glyphOk = false;
        if (issues.length < 10) {
          issues.push(`「${g.char}」(${masterKey}): 輪郭本数が不一致 (${baseContours.length} vs ${mContours.length})`);
        }
        break;
      }
      for (let i = 0; i < baseContours.length; i++) {
        if ((baseContours[i].nodes?.length ?? 0) !== (mContours[i].nodes?.length ?? 0)) {
          glyphOk = false;
          if (issues.length < 10) {
            issues.push(
              `「${g.char}」(${masterKey}): 輪郭${i + 1}のノード数が不一致 (${baseContours[i].nodes.length} vs ${mContours[i].nodes.length})`
            );
          }
          break;
        }
      }
      if (!glyphOk) break;
    }
    if (glyphOk) compatibleGlyphs++;
    else skippedGlyphs++;
  }

  return {
    totalGlyphs: glyphs.length,
    compatibleGlyphs,
    skippedGlyphs,
    issues,
  };
}

/**
 * Compile a multi-axis OpenType Variable Font (.ttf) supporting any combination of
 * `wght` (Weight), `wdth` (Width), `slnt` (Slant), and `opsz` (Optical Size),
 * generating `fvar`, `STAT`, `gvar`, `HVAR`, and updated `name` tables.
 */
export function compileMultiAxisVariableFont(
  project: FontProject,
  options: MultiAxisVariableOptions
): MultiAxisVariableFontResult {
  const activeConfigs = options.axes.filter(
    (a) => a.enabled && Number.isFinite(a.minValue) && Number.isFinite(a.maxValue) && a.minValue < a.maxValue
  );
  if (activeConfigs.length === 0) {
    throw new Error('有効なバリエーション軸が少なくとも1つ必要です。');
  }

  const upm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : DEFAULT_UPM;
  const emScale = upm / 1000;

  const baseCompiled = compileFont(project, {
    format: 'ttf',
    scaleFactor: 1.0,
    mergeOverlaps: false,
    balanceSideBearings: false,
    normalizeWinding: true,
    skipBlobUrl: true,
  });

  if (!extractSfntTableBytes(baseCompiled.buffer, 'head')) {
    throw new Error('バリアブルフォント生成に必要な head テーブルが見つかりません');
  }

  const baseNumGlyphs = baseCompiled.font.glyphs.length;
  const warnings: string[] = [...baseCompiled.warnings];
  const baseTtContoursCache = new Map<number, TrueTypePoint[][]>();
  const encodedPtCountCache = new Map<number, number | null>();

  for (let gid = 0; gid < baseNumGlyphs; gid++) {
    const gBase = baseCompiled.font.glyphs.get(gid);
    baseTtContoursCache.set(gid, convertOpenTypePathToTrueTypeContours(gBase?.path, 0.5));
    encodedPtCountCache.set(gid, getGlyphPointCountFromTtfBuffer(baseCompiled.buffer, gid, baseNumGlyphs));
  }

  const compileWeightMaster = (deltaUnits: number, label: string, weightVal: number) => {
    const glyphs: Record<number, GlyphData> = {};
    for (const [k, g] of Object.entries(project.glyphs || {})) {
      if (!g) continue;
      const contours = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
      if (contours.length === 0) {
        glyphs[Number(k)] = { ...g };
        continue;
      }
      glyphs[Number(k)] = {
        ...g,
        contours: adjustVariableContoursWeightDensitySafe(contours, deltaUnits),
        pixelData: undefined,
        vectorContoursBackup: undefined,
      };
    }
    const proj: FontProject = {
      ...project,
      metadata: { ...project.metadata, styleName: label, usWeightClass: Math.round(weightVal) },
      glyphs,
    };
    return compileFont(proj, {
      format: 'ttf',
      scaleFactor: 1.0,
      mergeOverlaps: false,
      balanceSideBearings: false,
      normalizeWinding: true,
      skipBlobUrl: true,
    });
  };

  // Helper to resolve external master compiled font when supplied
  const externalCompiledMap = new Map<string, ReturnType<typeof compileFont>>();
  if (options.masterProjects) {
    for (const [key, mProj] of Object.entries(options.masterProjects)) {
      if (!mProj) continue;
      externalCompiledMap.set(
        key,
        compileFont(mProj, {
          format: 'ttf',
          scaleFactor: 1.0,
          mergeOverlaps: false,
          balanceSideBearings: false,
          normalizeWinding: true,
          skipBlobUrl: true,
        })
      );
    }
  }
  const targetGlyphMapCache = new Map<
    ReturnType<typeof compileFont>,
    Map<string, opentype.Glyph>
  >();
  const getTargetGlyphByNameMap = (compiled: ReturnType<typeof compileFont>) => {
    let map = targetGlyphMapCache.get(compiled);
    if (!map) {
      map = new Map<string, opentype.Glyph>();
      for (let i = 0; i < compiled.font.glyphs.length; i++) {
        const g = compiled.font.glyphs.get(i);
        if (g?.name) map.set(g.name, g);
      }
      targetGlyphMapCache.set(compiled, map);
    }
    return map;
  };

  const matchedBaseOverrides = new Map<number, TrueTypePoint[][]>();
  const glyphNamesMulti: string[] = [];
  for (let gid = 0; gid < baseNumGlyphs; gid++) {
    glyphNamesMulti.push(baseCompiled.font.glyphs.get(gid)?.name || `gid_${gid}`);
  }

  const getTargetGlyphForBase = (targetCompiled: ReturnType<typeof compileFont>, gid: number) => {
    const gBase = baseCompiled.font.glyphs.get(gid);
    return (
      (gBase?.name ? getTargetGlyphByNameMap(targetCompiled).get(gBase.name) : undefined) ??
      (gid < targetCompiled.font.glyphs.length ? targetCompiled.font.glyphs.get(gid) : undefined)
    );
  };

  const extractCompatibleDeltasFromCompiled = (
    targetCompiled: ReturnType<typeof compileFont>,
    gid: number,
    baseContours: TrueTypePoint[][],
    baseAdv: number,
    matchedTargets?: Map<ReturnType<typeof compileFont>, TrueTypePoint[][]>
  ) => {
    const gBase = baseCompiled.font.glyphs.get(gid);
    const gTarget = getTargetGlyphForBase(targetCompiled, gid);

    if (!gBase || !gTarget) return { dx: [], dy: [], advDelta: 0, compatible: false };

    const targetContours =
      matchedTargets?.get(targetCompiled) ?? convertOpenTypePathToTrueTypeContours(gTarget.path, 0.5);

    const basePts = flattenTrueTypePoints(baseContours);
    const targetPts = flattenTrueTypePoints(targetContours);
    const contoursMatch =
      baseContours.length === targetContours.length &&
      baseContours.every((c, idx) => c.length === targetContours[idx]?.length);
    if (!contoursMatch || basePts.length !== targetPts.length || basePts.length === 0) {
      return { dx: [], dy: [], advDelta: 0, compatible: false };
    }
    const dx: number[] = [];
    const dy: number[] = [];
    for (let p = 0; p < basePts.length; p++) {
      dx.push(Math.round(targetPts[p].x - basePts[p].x));
      dy.push(Math.round(targetPts[p].y - basePts[p].y));
    }
    const advDelta = Math.round((gTarget.advanceWidth ?? baseAdv) - baseAdv);
    for (let ph = 0; ph < 4; ph++) {
      // Phantom point 1 is right side bearing / advanceWidth endpoint in gvar
      dx.push(ph === 1 ? advDelta : 0);
      dy.push(0);
    }
    return { dx, dy, advDelta, compatible: true };
  };

  const {
    fvarAxes,
    statValues,
    tupleSpecs,
    nameAdditions,
    nextNameID: initialNextNameID,
  } = buildAxisTupleSpecs({
    activeConfigs,
    emScale,
    defaultWeightClass: project.metadata.usWeightClass || 400,
    externalCompiledMap,
    compileWeightMaster,
    extractCompatibleDeltasFromCompiled,
  });
  let nextNameID = initialNextNameID;

  const axisCount = fvarAxes.length;
  const sharedTuples: number[][] = tupleSpecs.map((ts) => {
    const t = new Array<number>(axisCount).fill(0);
    t[ts.axisIndex] = ts.peakCoord;
    return t;
  });

  const hvarRegions: Array<Array<{ startCoord: number; peakCoord: number; endCoord: number }>> = tupleSpecs.map(
    (ts) => {
      const reg = Array.from({ length: axisCount }, () => ({ startCoord: 0, peakCoord: 0, endCoord: 0 }));
      reg[ts.axisIndex] = ts.region;
      return reg;
    }
  );

  const glyphTupleDeltas = new Map<number, Array<{ tupleIndex: number; dx: number[]; dy: number[] }>>();
  const hvarAdvanceDeltas: number[][] = Array.from({ length: baseNumGlyphs }, () =>
    new Array<number>(tupleSpecs.length).fill(0)
  );

  let variableGlyphCount = 0;
  let skippedGlyphCount = 0;

  for (let gid = 1; gid < baseNumGlyphs; gid++) {
    const gBase = baseCompiled.font.glyphs.get(gid);
    const defaultBaseContours = baseTtContoursCache.get(gid) || [];
    if (!gBase || defaultBaseContours.length === 0) continue;
    const baseAdv = gBase.advanceWidth ?? upm;
    const encodedCount = encodedPtCountCache.get(gid);

    // Collect all compiled masters whose path topology matches gBase.path so every axis
    // shares the exact same De Casteljau cubic-to-quadratic subdivision in a single pass.
    const uniqueMasters: Array<ReturnType<typeof compileFont>> = [];
    const seenMasters = new Set<ReturnType<typeof compileFont>>();
    for (const ts of tupleSpecs) {
      if (!ts.compiledMaster || seenMasters.has(ts.compiledMaster)) continue;
      seenMasters.add(ts.compiledMaster);
      const gt = getTargetGlyphForBase(ts.compiledMaster, gid);
      if (!gt?.path?.commands?.length) continue;
      const baseCmds = gBase.path?.commands || [];
      if (
        gt.path.commands.length === baseCmds.length &&
        gt.path.commands.every((cmd, idx) => cmd.type === baseCmds[idx]?.type)
      ) {
        uniqueMasters.push(ts.compiledMaster);
      }
    }

    let effectiveBaseContours = defaultBaseContours;
    const matchedTargets = new Map<ReturnType<typeof compileFont>, TrueTypePoint[][]>();
    if (uniqueMasters.length > 0) {
      const matched = convertMatchedOpenTypePathsToTrueTypeContours(
        [gBase.path, ...uniqueMasters.map((cm) => getTargetGlyphForBase(cm, gid)?.path)],
        0.5
      );
      if (matched && matched.length === uniqueMasters.length + 1 && matched[0].length > 0) {
        effectiveBaseContours = matched[0];
        for (let m = 0; m < uniqueMasters.length; m++) {
          matchedTargets.set(uniqueMasters[m], matched[m + 1]);
        }
        const matchedFlatCount = flattenTrueTypePoints(effectiveBaseContours).length;
        if (
          matchedFlatCount !== flattenTrueTypePoints(defaultBaseContours).length ||
          (encodedCount !== null && encodedCount !== undefined && matchedFlatCount !== encodedCount)
        ) {
          matchedBaseOverrides.set(gid, effectiveBaseContours);
          baseTtContoursCache.set(gid, effectiveBaseContours);
        }
      }
    }

    // If base glyf wasn't rebuilt for this glyph and encoded count disagrees, skip safely
    const finalBaseCount = flattenTrueTypePoints(effectiveBaseContours).length;
    if (
      !matchedBaseOverrides.has(gid) &&
      encodedCount !== null &&
      encodedCount !== undefined &&
      encodedCount !== finalBaseCount
    ) {
      skippedGlyphCount++;
      continue;
    }

    const entriesForGlyph: Array<{ tupleIndex: number; dx: number[]; dy: number[] }> = [];
    let anyIncompatible = false;

    for (let tIdx = 0; tIdx < tupleSpecs.length; tIdx++) {
      const res = tupleSpecs[tIdx].getGlyphDelta(gid, effectiveBaseContours, baseAdv, matchedTargets);
      if (!res.compatible) {
        anyIncompatible = true;
        continue;
      }
      entriesForGlyph.push({ tupleIndex: tIdx, dx: res.dx, dy: res.dy });
      hvarAdvanceDeltas[gid][tIdx] = res.advDelta;
    }

    if (entriesForGlyph.length > 0) {
      glyphTupleDeltas.set(gid, entriesForGlyph);
      variableGlyphCount++;
    } else if (anyIncompatible) {
      skippedGlyphCount++;
    }
  }

  if (skippedGlyphCount > 0) {
    warnings.push(
      `頂点構造が一致しない ${skippedGlyphCount} 文字は一部軸のバリアブル補間から除外されました。`
    );
  }

  // Named instances: Regular + 1 extreme per active axis
  const defaultCoords = fvarAxes.map((a) => a.defaultValue);
  const regInstNameID = nextNameID++;
  nameAdditions.push({ nameID: regInstNameID, text: 'Regular' });
  const instances: VariableInstanceSpec[] = [
    { subfamilyNameID: regInstNameID, coordinates: defaultCoords },
  ];
  for (let aIdx = 0; aIdx < fvarAxes.length; aIdx++) {
    const ax = fvarAxes[aIdx];
    const extremeVal = Math.abs(ax.maxValue - ax.defaultValue) >= Math.abs(ax.minValue - ax.defaultValue)
      ? ax.maxValue
      : ax.minValue;
    if (extremeVal !== ax.defaultValue) {
      const coords = [...defaultCoords];
      coords[aIdx] = extremeVal;
      const instNameID = nextNameID++;
      nameAdditions.push({ nameID: instNameID, text: `${AXIS_DEFAULT_NAMES[ax.tag as VariableAxisTag].name} ${extremeVal}` });
      instances.push({ subfamilyNameID: instNameID, coordinates: coords });
    }
  }

  const fvarBytes = buildFvarTableBytes(fvarAxes, instances);
  const statBytes = buildMultiAxisStatTableBytes(fvarAxes, statValues);
  const gvarBytes = buildMultiAxisGvarTableBytes(baseNumGlyphs, axisCount, sharedTuples, glyphTupleDeltas);
  const hvarBytes = buildHvarTableBytes(baseNumGlyphs, axisCount, hvarRegions, hvarAdvanceDeltas);

  const baseBufferForVf =
    matchedBaseOverrides.size > 0
      ? rebuildTrueTypeGlyfTablesFromContours(
          baseCompiled.buffer,
          Array.from({ length: baseNumGlyphs }, (_, gid) => matchedBaseOverrides.get(gid) ?? baseTtContoursCache.get(gid) ?? []),
          glyphNamesMulti
        )
      : baseCompiled.buffer;

  // Build VVAR table when vertical metrics (vhea / vmtx) are present in the base font
  const hasVerticalTables =
    Boolean(extractSfntTableBytes(baseBufferForVf, 'vhea')) &&
    Boolean(extractSfntTableBytes(baseBufferForVf, 'vmtx'));
  const vvarAdvanceDeltas: number[][] = Array.from({ length: baseNumGlyphs }, () =>
    new Array<number>(tupleSpecs.length).fill(0)
  );

  const existingNameBytes = extractSfntTableBytes(baseBufferForVf, 'name');
  const updatedNameBytes = buildUpdatedNameTable(existingNameBytes, nameAdditions);

  const tablesToInject: Array<{ tag: string; data: Uint8Array }> = [
    { tag: 'name', data: updatedNameBytes },
    { tag: 'STAT', data: statBytes },
    { tag: 'fvar', data: fvarBytes },
    { tag: 'gvar', data: gvarBytes },
    { tag: 'HVAR', data: hvarBytes },
  ];
  if (hasVerticalTables && tupleSpecs.length > 0) {
    const vvarBytes = buildVvarTableBytes(baseNumGlyphs, axisCount, hvarRegions, vvarAdvanceDeltas);
    tablesToInject.push({ tag: 'VVAR', data: vvarBytes });
  }

  const vfBuffer = injectSfntTables(baseBufferForVf, tablesToInject);

  // Verify output binary can be parsed cleanly
  opentype.parse(vfBuffer);

  return {
    buffer: vfBuffer,
    axes: fvarAxes,
    tupleCount: sharedTuples.length,
    variableGlyphCount,
    skippedGlyphCount,
    warnings,
  };
}
