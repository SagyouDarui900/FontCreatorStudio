import { FontMetadata, FontProject, GlyphData } from '../../types';
import { inferWeightClassFromStyleName } from '../../utils/font/compilerHelpers';
import {
  scaleGlyphForUpm,
  scaleInternalGlyphsForUpm,
  scaleIvsVariantForUpm,
  scaleKerningClassPairsForUpm,
  scaleKerningForUpm,
  scaleOpenTypeFeaturesForUpm,
} from '../../utils/font/upmScaling';

export type ModalTab = 'info' | 'license' | 'opentype' | 'guide';

/** The form's starting metadata: stored defaults with an inferred weight class. */
export function toFormMetadata(meta: FontMetadata): FontMetadata {
  return {
    ...meta,
    license: meta.license !== undefined ? meta.license : 'SIL Open Font License 1.1',
    licenseUrl: meta.licenseUrl !== undefined ? meta.licenseUrl : 'https://openfontlicense.org/',
    usWeightClass: meta.usWeightClass ?? inferWeightClassFromStyleName(meta.styleName),
  };
}

export function applyUpmScalingToProject(
  base: FontProject,
  metadata: FontMetadata,
  oldUpm: number,
  newUpm: number
): FontProject {
  const scale = newUpm / oldUpm;
  const updatedGlyphs: Record<number, GlyphData> = {};
  for (const [key, rawG] of Object.entries(base.glyphs || {})) {
    const unicode = Number(key);
    const g = rawG as GlyphData;
    if (!g) continue;
    updatedGlyphs[unicode] = scaleGlyphForUpm(g, scale, oldUpm);
  }

  const updatedIvsVariants = base.ivsVariants
    ? Object.fromEntries(
        Object.entries(base.ivsVariants).map(([key, variant]) => [
          key,
          scaleIvsVariantForUpm(variant, scale, oldUpm),
        ])
      )
    : undefined;

  const updatedInternalGlyphs = scaleInternalGlyphsForUpm(base.internalGlyphs, scale, oldUpm);

  const updatedMasters = base.masters
    ? base.masters.map((master) => {
        if (!master?.glyphs) return master;
        const scaledMasterGlyphs: Record<number, GlyphData> = {};
        for (const [mKey, rawMg] of Object.entries(master.glyphs)) {
          const mg = rawMg as GlyphData;
          if (!mg) continue;
          scaledMasterGlyphs[Number(mKey)] = scaleGlyphForUpm(mg, scale, oldUpm);
        }
        return {
          ...master,
          glyphs: scaledMasterGlyphs,
          updatedAt: Date.now(),
        };
      })
    : undefined;

  return {
    ...base,
    metadata: {
      ...metadata,
    },
    glyphs: updatedGlyphs,
    ...(updatedIvsVariants !== undefined ? { ivsVariants: updatedIvsVariants } : {}),
    ...(updatedInternalGlyphs !== undefined ? { internalGlyphs: updatedInternalGlyphs } : {}),
    ...(updatedMasters !== undefined ? { masters: updatedMasters } : {}),
    kerning: scaleKerningForUpm(base.kerning, scale),
    ...(base.kerningClassPairs !== undefined
      ? { kerningClassPairs: scaleKerningClassPairsForUpm(base.kerningClassPairs, scale) }
      : {}),
    openTypeFeatures: scaleOpenTypeFeaturesForUpm(base.openTypeFeatures, scale),
    updatedAt: Date.now(),
  };
}

export function stableStringify(obj: Record<string, unknown>): string {
  const keys = Object.keys(obj).sort();
  const ordered: Record<string, unknown> = {};
  for (const k of keys) {
    if (obj[k] !== undefined) {
      ordered[k] = obj[k];
    }
  }
  return JSON.stringify(ordered);
}

export const STYLE_PRESET_CHIPS: { styleName: string; usWeightClass: number }[] = [
  { styleName: 'Thin', usWeightClass: 100 },
  { styleName: 'ExtraLight', usWeightClass: 200 },
  { styleName: 'Light', usWeightClass: 300 },
  { styleName: 'Regular', usWeightClass: 400 },
  { styleName: 'Medium', usWeightClass: 500 },
  { styleName: 'SemiBold', usWeightClass: 600 },
  { styleName: 'Bold', usWeightClass: 700 },
  { styleName: 'ExtraBold', usWeightClass: 800 },
  { styleName: 'Heavy', usWeightClass: 900 },
];
