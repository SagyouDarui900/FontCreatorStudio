import type { compileFont } from './compilerCore';
import type { TrueTypePoint } from './ttfWriter';
import type { VariableAxisSpec } from './variableFontTables';
import { flattenTrueTypePoints, transformTrueTypePointsAffine } from './variableFontHelpers';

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

export const AXIS_DEFAULT_NAMES: Record<
  VariableAxisTag,
  { name: string; defaultLabel: string; minLabel: string; maxLabel: string }
> = {
  wght: { name: 'Weight', defaultLabel: 'Regular', minLabel: 'Light', maxLabel: 'Bold' },
  wdth: { name: 'Width', defaultLabel: 'Normal', minLabel: 'Condensed', maxLabel: 'Expanded' },
  slnt: { name: 'Slant', defaultLabel: 'Upright', minLabel: 'Italic', maxLabel: 'Oblique' },
  opsz: { name: 'Optical Size', defaultLabel: 'Default', minLabel: 'Caption', maxLabel: 'Display' },
};

export interface AxisExtremeTupleSpec {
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

export interface BuildAxisTupleSpecsParams {
  activeConfigs: MultiAxisConfigItem[];
  emScale: number;
  defaultWeightClass: number;
  externalCompiledMap: Map<string, ReturnType<typeof compileFont>>;
  compileWeightMaster: (deltaUnits: number, label: string, weightVal: number) => ReturnType<typeof compileFont>;
  extractCompatibleDeltasFromCompiled: (
    targetCompiled: ReturnType<typeof compileFont>,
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

export interface BuildAxisTupleSpecsResult {
  fvarAxes: VariableAxisSpec[];
  statValues: Array<{ axisIndex: number; value: number; nameID: number; elidable?: boolean }>;
  tupleSpecs: AxisExtremeTupleSpec[];
  nameAdditions: Array<{ nameID: number; text: string }>;
  nextNameID: number;
}

export function buildAxisTupleSpecs({
  activeConfigs,
  emScale,
  defaultWeightClass,
  externalCompiledMap,
  compileWeightMaster,
  extractCompatibleDeltasFromCompiled,
}: BuildAxisTupleSpecsParams): BuildAxisTupleSpecsResult {
  let nextNameID = 256;
  const nameAdditions: Array<{ nameID: number; text: string }> = [];
  const fvarAxes: VariableAxisSpec[] = [];
  const statValues: Array<{ axisIndex: number; value: number; nameID: number; elidable?: boolean }> = [];
  const tupleSpecs: AxisExtremeTupleSpec[] = [];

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
        const compiledOpsz = extOpsz ?? compileWeightMaster(-12 * emScale, 'Display', defaultWeightClass);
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
        const compiledCap = compileWeightMaster(10 * emScale, 'Caption', defaultWeightClass);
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

  return { fvarAxes, statValues, tupleSpecs, nameAdditions, nextNameID };
}
