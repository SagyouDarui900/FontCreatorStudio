import * as opentype from 'opentype.js';
import { FontProject, GlyphData, PathContour } from '../../types';
import { adjustContoursWeight, getContoursBoundingBox } from '../path';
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
  buildHvarTableBytes,
  buildMultiAxisGvarTableBytes,
  buildMultiAxisStatTableBytes,
  buildStatTableBytes,
  buildVvarTableBytes,
  type GvarGlyphDelta,
  type VariableAxisSpec,
  type VariableInstanceSpec,
} from './variableFontTables';

export {
  buildFvarTableBytes,
  buildGvarTableBytes,
  buildHvarTableBytes,
  buildMultiAxisGvarTableBytes,
  buildMultiAxisStatTableBytes,
  buildStatTableBytes,
  buildVvarTableBytes,
  type GvarGlyphDelta,
  type VariableAxisSpec,
  type VariableInstanceSpec,
};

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


function buildUpdatedNameTable(
  existingBytes: Uint8Array | null,
  additions: Array<{ nameID: number; text: string }>
): Uint8Array {
  const records: Array<{ platformID: number; encodingID: number; languageID: number; nameID: number; bytes: Uint8Array }> = [];
  
  if (existingBytes && existingBytes.length >= 6) {
    const view = new DataView(existingBytes.buffer, existingBytes.byteOffset, existingBytes.byteLength);
    const count = view.getUint16(2, false);
    const stringOffset = view.getUint16(4, false);
    
    let recOffset = 6;
    for (let i = 0; i < count; i++) {
      if (recOffset + 12 > existingBytes.length) break;
      const platformID = view.getUint16(recOffset, false);
      const encodingID = view.getUint16(recOffset + 2, false);
      const languageID = view.getUint16(recOffset + 4, false);
      const nameID = view.getUint16(recOffset + 6, false);
      const length = view.getUint16(recOffset + 8, false);
      const offset = view.getUint16(recOffset + 10, false);
      
      const absStart = stringOffset + offset;
      if (absStart + length <= existingBytes.length) {
        const textBytes = existingBytes.subarray(absStart, absStart + length);
        records.push({ platformID, encodingID, languageID, nameID, bytes: new Uint8Array(textBytes) });
      }
      recOffset += 12;
    }
  }
  
  for (const add of additions) {
    const utf16be = new Uint8Array(add.text.length * 2);
    for (let i = 0; i < add.text.length; i++) {
      const code = add.text.charCodeAt(i);
      utf16be[i * 2] = (code >> 8) & 0xff;
      utf16be[i * 2 + 1] = code & 0xff;
    }
    for (let idx = records.length - 1; idx >= 0; idx--) {
      const r = records[idx];
      if (
        r.nameID === add.nameID &&
        ((r.platformID === 3 && r.encodingID === 1) || (r.platformID === 1 && r.encodingID === 0))
      ) {
        records.splice(idx, 1);
      }
    }
    records.push({ platformID: 3, encodingID: 1, languageID: 0x0409, nameID: add.nameID, bytes: utf16be });
    
    let isAscii = true;
    for (let i = 0; i < add.text.length; i++) {
      if (add.text.charCodeAt(i) > 0x7f) {
        isAscii = false;
        break;
      }
    }
    if (isAscii) {
      const macAscii = new Uint8Array(add.text.length);
      for (let i = 0; i < add.text.length; i++) {
        macAscii[i] = add.text.charCodeAt(i);
      }
      records.push({ platformID: 1, encodingID: 0, languageID: 0, nameID: add.nameID, bytes: macAscii });
    }
  }
  
  records.sort((a, b) => {
    if (a.platformID !== b.platformID) return a.platformID - b.platformID;
    if (a.encodingID !== b.encodingID) return a.encodingID - b.encodingID;
    if (a.languageID !== b.languageID) return a.languageID - b.languageID;
    return a.nameID - b.nameID;
  });
  
  const numRecords = records.length;
  const headerSize = 6;
  const recordSize = 12;
  const stringOffset = headerSize + numRecords * recordSize;
  
  let totalStringLength = 0;
  for (const r of records) {
    if (r.bytes.length > 0xffff) {
      throw new Error('name テーブルの文字列レコード長が 64KB を超えています');
    }
    totalStringLength += (r.bytes.length + 1) & ~1;
  }
  if (stringOffset > 0xffff || totalStringLength > 0xffff) {
    throw new Error('name テーブルのオフセットが 16-bit 上限を超えています');
  }

  const out = new Uint8Array(stringOffset + totalStringLength);
  const view = new DataView(out.buffer);
  
  view.setUint16(0, 0, false); // format = 0
  view.setUint16(2, numRecords, false);
  view.setUint16(4, stringOffset, false);
  
  let curRecOffset = 6;
  let curStrOffset = 0;
  
  for (const r of records) {
    view.setUint16(curRecOffset, r.platformID, false);
    view.setUint16(curRecOffset + 2, r.encodingID, false);
    view.setUint16(curRecOffset + 4, r.languageID, false);
    view.setUint16(curRecOffset + 6, r.nameID, false);
    view.setUint16(curRecOffset + 8, r.bytes.length, false);
    view.setUint16(curRecOffset + 10, curStrOffset, false);
    
    out.set(r.bytes, stringOffset + curStrOffset);
    curStrOffset += (r.bytes.length + 1) & ~1;
    curRecOffset += 12;
  }
  
  return out;
}

function getGlyphPointCountFromTtfBuffer(buffer: ArrayBuffer, gid: number, _numGlyphs: number): number | null {
  const locaBytes = extractSfntTableBytes(buffer, 'loca');
  const glyfBytes = extractSfntTableBytes(buffer, 'glyf');
  const headBytes = extractSfntTableBytes(buffer, 'head');
  if (!locaBytes || !glyfBytes || !headBytes || headBytes.length < 52) return null;
  
  const headView = new DataView(headBytes.buffer, headBytes.byteOffset, headBytes.byteLength);
  const indexToLocFormat = headView.getUint16(50, false);
  
  const locaView = new DataView(locaBytes.buffer, locaBytes.byteOffset, locaBytes.byteLength);
  let startOffset: number;
  let endOffset: number;
  
  if (indexToLocFormat === 0) {
    if ((gid + 1) * 2 > locaBytes.length) return null;
    startOffset = locaView.getUint16(gid * 2, false) * 2;
    endOffset = locaView.getUint16((gid + 1) * 2, false) * 2;
  } else {
    if ((gid + 1) * 4 > locaBytes.length) return null;
    startOffset = locaView.getUint32(gid * 4, false);
    endOffset = locaView.getUint32((gid + 1) * 4, false);
  }
  
  if (startOffset === endOffset || startOffset >= glyfBytes.length) return 0;
  
  const glyfView = new DataView(glyfBytes.buffer, glyfBytes.byteOffset + startOffset, endOffset - startOffset);
  if (glyfView.byteLength < 10) return null;
  const numberOfContours = glyfView.getInt16(0, false);
  if (numberOfContours === 0) return 0;
  if (numberOfContours < 0) return null;
  
  const endPtsOffset = 10;
  if (endPtsOffset + numberOfContours * 2 > glyfView.byteLength) return null;
  let maxEndPoint = 0;
  for (let c = 0; c < numberOfContours; c++) {
    const endPt = glyfView.getUint16(endPtsOffset + c * 2, false);
    if (endPt > maxEndPoint) maxEndPoint = endPt;
  }
  return maxEndPoint + 1;
}

function flattenTrueTypePoints(contours: TrueTypePoint[][]): TrueTypePoint[] {
  const flat: TrueTypePoint[] = [];
  for (const c of contours) {
    for (const pt of c) flat.push(pt);
  }
  return flat;
}

/**
 * Density-aware stroke-weight offset for variable font Bold/Heavy master synthesis.
 * Preserves exact contour/node topology while gently tapering extreme positive bolding
 * on high-stroke-count / dense kanji so interior counters stay legible instead of closing up.
 */
export function adjustVariableContoursWeightDensitySafe(
  contours: PathContour[],
  deltaUnits: number
): PathContour[] {
  if (!contours || contours.length === 0 || deltaUnits <= 0 || contours.length < 8) {
    return adjustContoursWeight(contours, deltaUnits);
  }

  const bbox = getContoursBoundingBox(contours);
  const minGlyphDim = Math.min(bbox.width, bbox.height);
  if (!Number.isFinite(minGlyphDim) || minGlyphDim <= 0) {
    return adjustContoursWeight(contours, deltaUnits);
  }

  // Taper positive bolding gradually from 100% at 8 contours down to 65% at >= 22 contours
  const complexityFactor = Math.min(1, Math.max(0, (contours.length - 8) / 14));
  let densityScale = 1 - 0.35 * complexityFactor;

  // Inspect smallest enclosed/inner contour dimensions so fine counters retain breathing room
  let smallestContourSpan = Infinity;
  for (const contour of contours) {
    if (!contour.closed || contour.nodes.length < 3) continue;
    const cBox = getContoursBoundingBox([contour]);
    const span = Math.min(cBox.width, cBox.height);
    if (span > 2 && span < smallestContourSpan) {
      smallestContourSpan = span;
    }
  }
  if (Number.isFinite(smallestContourSpan) && smallestContourSpan < deltaUnits * 3.2) {
    const gapGuardScale = Math.max(0.55, smallestContourSpan / (deltaUnits * 3.2));
    densityScale = Math.min(densityScale, gapGuardScale);
  }

  const safeDelta = Math.round(deltaUnits * Math.max(0.55, densityScale) * 100) / 100;
  return adjustContoursWeight(contours, safeDelta);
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

// ============================================================================
// Multi-Axis Variable Font (wght, wdth, slnt, opsz) with gvar, HVAR, fvar, STAT
// ============================================================================

export type VariableAxisTag = 'wght' | 'wdth' | 'slnt' | 'opsz';

export interface MultiAxisConfigItem {
  tag: VariableAxisTag;
  enabled: boolean;
  minValue: number;
  defaultValue: number;
  maxValue: number;
  /** Weight thickness delta at max (for wght) or stroke adjustment (for opsz). */
  weightDelta?: number;
}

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

const AXIS_DEFAULT_NAMES: Record<
  VariableAxisTag,
  { name: string; defaultLabel: string; minLabel: string; maxLabel: string }
> = {
  wght: { name: 'Weight', defaultLabel: 'Regular', minLabel: 'Light', maxLabel: 'Bold' },
  wdth: { name: 'Width', defaultLabel: 'Normal', minLabel: 'Condensed', maxLabel: 'Expanded' },
  slnt: { name: 'Slant', defaultLabel: 'Upright', minLabel: 'Italic', maxLabel: 'Oblique' },
  opsz: { name: 'Optical Size', defaultLabel: 'Default', minLabel: 'Caption', maxLabel: 'Display' },
};

/**
 * Transform TrueType quadratic contours horizontally (width scale around origin X)
 * and/or apply italic shear around baseline Y=0 in font space.
 * Affine transformations preserve exact point count and curve continuity.
 */
function transformTrueTypePointsAffine(
  contours: TrueTypePoint[][],
  scaleX: number,
  slantDeg: number,
  centerX: number = 0
): TrueTypePoint[][] {
  const clampedSlant = Math.max(-60, Math.min(60, Number.isFinite(slantDeg) ? slantDeg : 0));
  const shear = Math.tan((-clampedSlant * Math.PI) / 180);
  return contours.map((c) =>
    c.map((pt) => ({
      x: Math.round(centerX + (pt.x - centerX) * scaleX + pt.y * shear),
      y: pt.y,
      onCurve: pt.onCurve,
    }))
  );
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

  let nextNameID = 256;
  const nameAdditions: Array<{ nameID: number; text: string }> = [];
  const fvarAxes: VariableAxisSpec[] = [];
  const statValues: Array<{ axisIndex: number; value: number; nameID: number; elidable?: boolean }> = [];

  interface AxisExtremeTupleSpec {
    axisIndex: number;
    peakCoord: number; // -1.0 or +1.0
    region: { startCoord: number; peakCoord: number; endCoord: number };
    /** Compiled master font when this tuple derives deltas from another font outline rather than affine shear/scale. */
    compiledMaster?: ReturnType<typeof compileFont>;
    getGlyphDelta: (
      gid: number,
      baseContours: TrueTypePoint[][],
      baseAdv: number,
      matchedTargets?: Map<ReturnType<typeof compileFont>, TrueTypePoint[][]>
    ) => {
      dx: number[];
      dy: number[];
      advDelta: number;
      compatible: boolean;
    };
  }

  const tupleSpecs: AxisExtremeTupleSpec[] = [];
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

  for (let axisIdx = 0; axisIdx < activeConfigs.length; axisIdx++) {
    const cfg = activeConfigs[axisIdx];
    const axisNameID = nextNameID++;
    const metaNames = AXIS_DEFAULT_NAMES[cfg.tag];
    nameAdditions.push({ nameID: axisNameID, text: metaNames.name });

    fvarAxes.push({
      tag: cfg.tag,
      minValue: cfg.minValue,
      defaultValue: cfg.defaultValue,
      maxValue: cfg.maxValue,
      axisNameID,
    });

    const defValNameID = nextNameID++;
    nameAdditions.push({ nameID: defValNameID, text: metaNames.defaultLabel });
    statValues.push({ axisIndex: axisIdx, value: cfg.defaultValue, nameID: defValNameID, elidable: true });

    if (cfg.tag === 'wght') {
      if (cfg.maxValue > cfg.defaultValue) {
        const boldNameID = nextNameID++;
        nameAdditions.push({ nameID: boldNameID, text: 'Bold' });
        statValues.push({ axisIndex: axisIdx, value: cfg.maxValue, nameID: boldNameID });

        const boldDeltaUnits = (cfg.weightDelta ?? 65) * emScale;
        const compiledMax = externalCompiledMap.get('wghtMax') ?? compileWeightMaster(boldDeltaUnits, 'Bold', cfg.maxValue);
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: 1.0,
          region: { startCoord: 0, peakCoord: 1.0, endCoord: 1.0 },
          compiledMaster: compiledMax,
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) =>
            extractCompatibleDeltasFromCompiled(compiledMax, gid, baseContours, baseAdv, matchedTargets),
        });
      }
      if (cfg.minValue < cfg.defaultValue) {
        const lightNameID = nextNameID++;
        nameAdditions.push({ nameID: lightNameID, text: 'Light' });
        statValues.push({ axisIndex: axisIdx, value: cfg.minValue, nameID: lightNameID });

        const ratio = (cfg.defaultValue - cfg.minValue) / Math.max(100, cfg.maxValue - cfg.defaultValue || 300);
        const lightDeltaUnits = -((cfg.weightDelta ?? 65) * 0.45 * Math.min(1.5, Math.max(0.4, ratio))) * emScale;
        const compiledMin = compileWeightMaster(lightDeltaUnits, 'Light', cfg.minValue);
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: -1.0,
          region: { startCoord: -1.0, peakCoord: -1.0, endCoord: 0 },
          compiledMaster: compiledMin,
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) =>
            extractCompatibleDeltasFromCompiled(compiledMin, gid, baseContours, baseAdv, matchedTargets),
        });
      }
    } else if (cfg.tag === 'wdth') {
      if (cfg.minValue < cfg.defaultValue) {
        const condNameID = nextNameID++;
        nameAdditions.push({ nameID: condNameID, text: 'Condensed' });
        statValues.push({ axisIndex: axisIdx, value: cfg.minValue, nameID: condNameID });

        const extCond = externalCompiledMap.get('wdthMin');
        const scaleX = cfg.minValue / Math.max(1, cfg.defaultValue);
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: -1.0,
          region: { startCoord: -1.0, peakCoord: -1.0, endCoord: 0 },
          ...(extCond ? { compiledMaster: extCond } : {}),
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) => {
            if (extCond) {
              return extractCompatibleDeltasFromCompiled(extCond, gid, baseContours, baseAdv, matchedTargets);
            }
            const basePts = flattenTrueTypePoints(baseContours);
            const transformedPts = flattenTrueTypePoints(transformTrueTypePointsAffine(baseContours, scaleX, 0, 0));
            const advDelta = Math.round(baseAdv * (scaleX - 1));
            const dx = transformedPts.map((pt, i) => Math.round(pt.x - basePts[i].x)).concat([0, advDelta, 0, 0]);
            const dy = transformedPts.map((pt, i) => Math.round(pt.y - basePts[i].y)).concat([0, 0, 0, 0]);
            return { dx, dy, advDelta, compatible: basePts.length > 0 };
          },
        });
      }
      if (cfg.maxValue > cfg.defaultValue) {
        const expNameID = nextNameID++;
        nameAdditions.push({ nameID: expNameID, text: 'Expanded' });
        statValues.push({ axisIndex: axisIdx, value: cfg.maxValue, nameID: expNameID });

        const extExp = externalCompiledMap.get('wdthMax');
        const scaleX = cfg.maxValue / Math.max(1, cfg.defaultValue);
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: 1.0,
          region: { startCoord: 0, peakCoord: 1.0, endCoord: 1.0 },
          ...(extExp ? { compiledMaster: extExp } : {}),
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) => {
            if (extExp) {
              return extractCompatibleDeltasFromCompiled(extExp, gid, baseContours, baseAdv, matchedTargets);
            }
            const basePts = flattenTrueTypePoints(baseContours);
            const transformedPts = flattenTrueTypePoints(transformTrueTypePointsAffine(baseContours, scaleX, 0, 0));
            const advDelta = Math.round(baseAdv * (scaleX - 1));
            const dx = transformedPts.map((pt, i) => Math.round(pt.x - basePts[i].x)).concat([0, advDelta, 0, 0]);
            const dy = transformedPts.map((pt, i) => Math.round(pt.y - basePts[i].y)).concat([0, 0, 0, 0]);
            return { dx, dy, advDelta, compatible: basePts.length > 0 };
          },
        });
      }
    } else if (cfg.tag === 'slnt') {
      const extSlnt = externalCompiledMap.get('slntExtreme');
      const hasMin = cfg.minValue < cfg.defaultValue;
      const hasMax = cfg.maxValue > cfg.defaultValue;
      const extremeIsMin = Math.abs(cfg.minValue - cfg.defaultValue) >= Math.abs(cfg.maxValue - cfg.defaultValue);

      if (hasMin) {
        const slntMinNameID = nextNameID++;
        nameAdditions.push({ nameID: slntMinNameID, text: metaNames.minLabel });
        statValues.push({ axisIndex: axisIdx, value: cfg.minValue, nameID: slntMinNameID });
        const angleDelta = cfg.minValue - cfg.defaultValue;
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: -1.0,
          region: { startCoord: -1.0, peakCoord: -1.0, endCoord: 0 },
          ...(extSlnt && extremeIsMin ? { compiledMaster: extSlnt } : {}),
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) => {
            if (extSlnt && extremeIsMin) {
              return extractCompatibleDeltasFromCompiled(extSlnt, gid, baseContours, baseAdv, matchedTargets);
            }
            const basePts = flattenTrueTypePoints(baseContours);
            const transformedPts = flattenTrueTypePoints(
              transformTrueTypePointsAffine(baseContours, 1.0, angleDelta, 0)
            );
            const dx = transformedPts.map((pt, i) => Math.round(pt.x - basePts[i].x)).concat([0, 0, 0, 0]);
            const dy = transformedPts.map((pt, i) => Math.round(pt.y - basePts[i].y)).concat([0, 0, 0, 0]);
            return { dx, dy, advDelta: 0, compatible: basePts.length > 0 };
          },
        });
      }
      if (hasMax) {
        const slntMaxNameID = nextNameID++;
        nameAdditions.push({ nameID: slntMaxNameID, text: metaNames.maxLabel });
        statValues.push({ axisIndex: axisIdx, value: cfg.maxValue, nameID: slntMaxNameID });
        const angleDelta = cfg.maxValue - cfg.defaultValue;
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: 1.0,
          region: { startCoord: 0, peakCoord: 1.0, endCoord: 1.0 },
          ...(extSlnt && !extremeIsMin ? { compiledMaster: extSlnt } : {}),
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) => {
            if (extSlnt && !extremeIsMin) {
              return extractCompatibleDeltasFromCompiled(extSlnt, gid, baseContours, baseAdv, matchedTargets);
            }
            const basePts = flattenTrueTypePoints(baseContours);
            const transformedPts = flattenTrueTypePoints(
              transformTrueTypePointsAffine(baseContours, 1.0, angleDelta, 0)
            );
            const dx = transformedPts.map((pt, i) => Math.round(pt.x - basePts[i].x)).concat([0, 0, 0, 0]);
            const dy = transformedPts.map((pt, i) => Math.round(pt.y - basePts[i].y)).concat([0, 0, 0, 0]);
            return { dx, dy, advDelta: 0, compatible: basePts.length > 0 };
          },
        });
      }
    } else if (cfg.tag === 'opsz') {
      if (cfg.maxValue > cfg.defaultValue) {
        const dispNameID = nextNameID++;
        nameAdditions.push({ nameID: dispNameID, text: 'Display' });
        statValues.push({ axisIndex: axisIdx, value: cfg.maxValue, nameID: dispNameID });
        const extOpsz = externalCompiledMap.get('opszExtreme');
        const compiledOpsz = extOpsz ?? compileWeightMaster(-12 * emScale, 'Display', project.metadata.usWeightClass || 400);
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: 1.0,
          region: { startCoord: 0, peakCoord: 1.0, endCoord: 1.0 },
          compiledMaster: compiledOpsz,
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) =>
            extractCompatibleDeltasFromCompiled(compiledOpsz, gid, baseContours, baseAdv, matchedTargets),
        });
      }
      if (cfg.minValue < cfg.defaultValue) {
        const capNameID = nextNameID++;
        nameAdditions.push({ nameID: capNameID, text: 'Caption' });
        statValues.push({ axisIndex: axisIdx, value: cfg.minValue, nameID: capNameID });
        const compiledCap = compileWeightMaster(10 * emScale, 'Caption', project.metadata.usWeightClass || 400);
        tupleSpecs.push({
          axisIndex: axisIdx,
          peakCoord: -1.0,
          region: { startCoord: -1.0, peakCoord: -1.0, endCoord: 0 },
          compiledMaster: compiledCap,
          getGlyphDelta: (gid, baseContours, baseAdv, matchedTargets) =>
            extractCompatibleDeltasFromCompiled(compiledCap, gid, baseContours, baseAdv, matchedTargets),
        });
      }
    }
  }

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

