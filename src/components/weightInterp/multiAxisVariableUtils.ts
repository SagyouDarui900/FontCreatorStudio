import { FontProject, GlyphData, PathContour } from '../../types';
import { adjustContoursWeight, getSafeGlyphViewBox } from '../../utils/path';
import {
  buildDesignspaceXml,
  MultiAxisConfigItem,
  VariableAxisTag,
} from '../../utils/font';

export type ExternalMasterSlot = 'wghtMax' | 'wdthMin' | 'wdthMax' | 'slntExtreme' | 'opszExtreme';

export const AXIS_LABELS: Record<
  VariableAxisTag,
  { title: string; unit: string; hint: string; step: number; boundMin: number; boundMax: number }
> = {
  wght: { title: '太さ (wght / Weight)', unit: '', hint: '標準 400 から Light〜Bold への太さ変化', step: 10, boundMin: 100, boundMax: 900 },
  wdth: { title: '字幅 (wdth / Width)', unit: '%', hint: '長体 (75%)〜平体 (125%) への横幅伸縮', step: 5, boundMin: 50, boundMax: 200 },
  slnt: { title: '傾き (slnt / Slant)', unit: '°', hint: 'ベースライン基準の斜体角度 (-20°〜0°)', step: 1, boundMin: -25, boundMax: 15 },
  opsz: { title: '光学サイズ (opsz / Optical Size)', unit: 'pt', hint: '小サイズ用の太め補正と大サイズ用シャープ化', step: 1, boundMin: 6, boundMax: 72 },
};

export const MASTER_SLOT_META: Array<{ slot: ExternalMasterSlot; label: string }> = [
  { slot: 'wghtMax', label: 'wght 最大マスター (.json)' },
  { slot: 'wdthMin', label: 'wdth 最小マスター (.json)' },
  { slot: 'wdthMax', label: 'wdth 最大マスター (.json)' },
  { slot: 'slntExtreme', label: 'slnt 極値マスター (.json)' },
  { slot: 'opszExtreme', label: 'opsz 極値マスター (.json)' },
];

export function transformContoursPreview(
  contours: PathContour[],
  scaleX: number,
  slantDeg: number,
  baselineY: number
): PathContour[] {
  // Canvas Y-down coords: negative OpenType `slnt` (e.g. -12°) must lean RIGHT at the top.
  const shear = Math.tan((-slantDeg * Math.PI) / 180);
  const transformPt = (x: number, y: number) => ({
    x: x * scaleX + (baselineY - y) * shear,
    y,
  });
  return contours.map((c) => ({
    ...c,
    nodes: c.nodes.map((n) => {
      const p = transformPt(n.x, n.y);
      const hi = n.handleIn ? transformPt(n.handleIn.x, n.handleIn.y) : null;
      const ho = n.handleOut ? transformPt(n.handleOut.x, n.handleOut.y) : null;
      return {
        ...n,
        x: Math.round(p.x),
        y: Math.round(p.y),
        handleIn: hi ? { x: Math.round(hi.x), y: Math.round(hi.y) } : null,
        handleOut: ho ? { x: Math.round(ho.x), y: Math.round(ho.y) } : null,
      };
    }),
  }));
}

export function computeMultiAxisPreviewData(params: {
  previewGlyph: GlyphData | null;
  resolveGlyphContours: (g?: GlyphData | null) => PathContour[];
  upm: number;
  axes: MultiAxisConfigItem[];
  previewCoords: Record<VariableAxisTag, number>;
  emScale: number;
  baselineY: number;
}): { contours: PathContour[]; advanceWidth: number; viewBox: string } {
  const { previewGlyph, resolveGlyphContours, upm, axes, previewCoords, emScale, baselineY } = params;
  const baseContours = resolveGlyphContours(previewGlyph);
  if (baseContours.length === 0) {
    return { contours: [], advanceWidth: upm, viewBox: `0 0 ${upm} ${upm}` };
  }
  const wghtCfg = axes.find((a) => a.tag === 'wght');
  const wdthCfg = axes.find((a) => a.tag === 'wdth');
  const slntCfg = axes.find((a) => a.tag === 'slnt');
  const opszCfg = axes.find((a) => a.tag === 'opsz');

  let working = baseContours;
  let totalWeightDelta = 0;

  if (wghtCfg?.enabled) {
    const def = wghtCfg.defaultValue;
    const val = previewCoords.wght;
    const boldUnits = (wghtCfg.weightDelta ?? 65) * emScale;
    if (val > def && wghtCfg.maxValue > def) {
      totalWeightDelta += boldUnits * ((val - def) / (wghtCfg.maxValue - def));
    } else if (val < def && wghtCfg.minValue < def) {
      const ratio = (def - val) / (def - wghtCfg.minValue);
      totalWeightDelta -= boldUnits * 0.45 * ratio;
    }
  }

  if (opszCfg?.enabled) {
    const def = opszCfg.defaultValue;
    const val = previewCoords.opsz;
    if (val > def && opszCfg.maxValue > def) {
      totalWeightDelta += -12 * emScale * ((val - def) / (opszCfg.maxValue - def));
    } else if (val < def && opszCfg.minValue < def) {
      totalWeightDelta += 10 * emScale * ((def - val) / (def - opszCfg.minValue));
    }
  }

  if (Math.abs(totalWeightDelta) > 0.25) {
    working = adjustContoursWeight(working, totalWeightDelta);
  }

  const scaleX =
    wdthCfg?.enabled && wdthCfg.defaultValue > 0
      ? previewCoords.wdth / wdthCfg.defaultValue
      : 1.0;
  const slantDeg =
    slntCfg?.enabled ? previewCoords.slnt - slntCfg.defaultValue : 0;

  if (Math.abs(scaleX - 1) > 0.001 || Math.abs(slantDeg) > 0.05) {
    working = transformContoursPreview(working, scaleX, slantDeg, baselineY);
  }

  const baseAdv = previewGlyph?.advanceWidth && previewGlyph.advanceWidth > 0 ? previewGlyph.advanceWidth : upm;
  const effectiveAdv = Math.max(1, Math.round(baseAdv * scaleX));

  return {
    contours: working,
    advanceWidth: effectiveAdv,
    viewBox: getSafeGlyphViewBox([...baseContours, ...working], upm),
  };
}

export function buildDesignspaceExportPayload(
  project: FontProject,
  axes: MultiAxisConfigItem[],
  masterProjects: Partial<Record<ExternalMasterSlot, FontProject>>
): { xml: string; safeName: string } {
  const familyName = (project.metadata?.familyName || project.name || 'CustomFont').trim();
  const masterSlotLabels: Array<{ slot: string; name: string; axisTag: VariableAxisTag; value: number }> = [];
  for (const slotMeta of MASTER_SLOT_META) {
    const loaded = masterProjects[slotMeta.slot];
    if (!loaded) continue;
    const axisTag: VariableAxisTag =
      slotMeta.slot === 'wghtMax'
        ? 'wght'
        : slotMeta.slot === 'wdthMin' || slotMeta.slot === 'wdthMax'
          ? 'wdth'
          : slotMeta.slot === 'slntExtreme'
            ? 'slnt'
            : 'opsz';
    const ax = axes.find((a) => a.tag === axisTag);
    if (!ax) continue;
    const value =
      slotMeta.slot === 'wdthMin'
        ? ax.minValue
        : slotMeta.slot === 'slntExtreme'
          ? Math.abs(ax.minValue - ax.defaultValue) >= Math.abs(ax.maxValue - ax.defaultValue)
            ? ax.minValue
            : ax.maxValue
          : ax.maxValue;
    masterSlotLabels.push({
      slot: slotMeta.slot,
      name: loaded.metadata?.styleName || loaded.name || slotMeta.slot,
      axisTag,
      value,
    });
  }
  const xml = buildDesignspaceXml({
    familyName,
    axes,
    masterSlotLabels,
    includeNamedInstances: true,
  });
  const safeName = familyName.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'CustomFont';
  return { xml, safeName };
}
