import { FontMetadata, FontProject, GlyphData, OpenTypeFeaturesConfig } from '../../types';
import { DEFAULT_SAMPLE_GLYPHS } from '../../data/defaultSampleGlyphs';
import { getContoursBoundingBox, transformContours } from '../pathUtils';
import { DEFAULT_UPM, isAsymmetricOrPunctuationGlyph } from './constants';
import { cloneContours } from '../customParts';

function cloneSampleGlyph(glyph: GlyphData): GlyphData {
  if (typeof globalThis.structuredClone === 'function') {
    return globalThis.structuredClone(glyph);
  }
  return {
    ...glyph,
    contours: cloneContours(glyph.contours),
    ...(glyph.vectorContoursBackup
      ? { vectorContoursBackup: cloneContours(glyph.vectorContoursBackup) }
      : {}),
    ...(glyph.anchors?.length
      ? { anchors: glyph.anchors.map((a) => ({ ...a })) }
      : {}),
  };
}

/**
 * Create default new FontProject with standard ASCII & basic Japanese setup
 */
export function createDefaultProject(): FontProject {
  const defaultMeta: FontMetadata = {
    familyName: '手書きフォント',
    styleName: 'Regular',
    designer: '手書きフォント作者',
    copyright: '© 2026 手書きフォント作者. All rights reserved.',
    version: 'Version 1.000',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    lineGap: 100,
    capHeight: 700,
    xHeight: 500,
  };

  // Pre-seed starter glyphs with authentic Japanese & Latin outlines
  const sampleGlyphs: Record<number, GlyphData> = {};
  for (const [key, glyph] of Object.entries(DEFAULT_SAMPLE_GLYPHS)) {
    sampleGlyphs[Number(key)] = cloneSampleGlyph(glyph);
  }

  return {
    id: `project-${Date.now()}`,
    name: '新規フォントプロジェクト',
    metadata: defaultMeta,
    glyphs: sampleGlyphs,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

/**
 * Center all glyph contours inside their advanceWidth and balance side bearings (LSB == RSB)
 * Fixes hand-drawn glyphs that lean left or right.
 */
export function balanceProjectGlyphMargins(project: FontProject): { project: FontProject; modifiedCount: number } {
  const updatedGlyphs = { ...project.glyphs };
  let modifiedCount = 0;

  for (const [key, g] of Object.entries(updatedGlyphs)) {
    if (g.locked) continue;
    if (!g.contours || g.contours.length === 0) continue;
    if (isAsymmetricOrPunctuationGlyph(g.unicode, g.char)) continue;
    const bbox = getContoursBoundingBox(g.contours);
    if (bbox.width <= 0) continue;

    const adv = Math.round(
      Number.isFinite(g.advanceWidth) && (g.advanceWidth ?? 0) > 0
        ? (g.advanceWidth ?? 1000)
        : (g.unicode > 255 ? (project.metadata.unitsPerEm || DEFAULT_UPM) : Math.round((project.metadata.unitsPerEm || DEFAULT_UPM) / 2))
    );

    const targetCenter = adv / 2;
    const dx = Math.round(targetCenter - bbox.centerX);

    if (Math.abs(dx) > 0) {
      const centeredContours = transformContours(g.contours, (p) => ({
        x: p.x + dx,
        y: p.y,
      }));
      const newBbox = getContoursBoundingBox(centeredContours);
      updatedGlyphs[Number(key)] = {
        ...g,
        contours: centeredContours,
        lsb: Math.max(0, Math.round(newBbox.minX)),
        modified: true,
      };
      modifiedCount++;
    }
  }

  return {
    project: {
      ...project,
      glyphs: updatedGlyphs,
      updatedAt: Date.now(),
    },
    modifiedCount,
  };
}

/**
 * Create a clean OpenTypeFeaturesConfig container for external font imports
 * without pre-populating synthetic ligature/vertical presets.
 */
export function createDefaultOpenTypeFeatures(
  unitsPerEm = 1000,
  ascender?: number
): OpenTypeFeaturesConfig {
  const upm =
    typeof unitsPerEm === 'number' && Number.isFinite(unitsPerEm) && unitsPerEm > 0
      ? unitsPerEm
      : 1000;
  const resolvedAscender =
    typeof ascender === 'number' && Number.isFinite(ascender) && ascender > 0
      ? ascender
      : Math.round(upm * 0.8);
  return {
    enabled: true,
    verticalWriting: {
      enabled: false,
      defaultVertAdvance: upm,
      vertOriginY: resolvedAscender,
      substitutions: [],
    },
    ligatures: [],
    customKerningPairs: [],
    palt: {
      enabled: false,
      autoDerivePalt: false,
      autoDeriveVpal: false,
      opticalSideBearingPercent: 5,
      paltList: [],
      vpalList: [],
    },
  };
}
