import JSZip from 'jszip';
import { FontProject, GlyphData, PathContour } from '../../types';
import { createDefaultProject } from './projectDefaults';
import { parseKerningPairKey } from './validation';
import { resolveBaselineY } from './constants';
import { sanitizeFontFilenamePart } from './io';
import { normalizePixelGrid, pixelGridToContours } from '../pixelFontUtils';
import {
  buildGlifXml,
  buildPlistDict,
  escapeXml,
  glyphFileNameForUfo,
  isPlistDict,
  parseGlifXml,
  parsePlistFlatDict,
  parsePlistRoot,
  ufoGlyphNameToUnicode,
  unicodeToUfoGlyphName,
} from './ufoXml';
import {
  readZipEntryTextWithLimit,
  UfoImportLimitError,
  type UncompressedBudget,
} from './ufoZipReader';

export { unicodeToUfoGlyphName, ufoGlyphNameToUnicode, UfoImportLimitError };

export interface UfoExportResult {
  blob: Blob;
  filename: string;
  glyphCount: number;
}

/**
 * Export a FontProject as a simplified UFO v3 package archived inside a `.ufo.zip` file.
 */
export async function exportProjectToUfoZip(project: FontProject): Promise<UfoExportResult> {
  const zip = new JSZip();
  const meta = project.metadata;
  const upm = meta?.unitsPerEm || 1000;
  const ascender = resolveBaselineY(meta?.ascender, upm);
  const descender =
    typeof meta?.descender === 'number' && Number.isFinite(meta.descender)
      ? meta.descender
      : ascender - upm;
  const safeBase = sanitizeFontFilenamePart(meta?.familyName, 'HandwritingFont');
  const rootDir = `${safeBase}.ufo`;

  zip.file(
    `${rootDir}/metainfo.plist`,
    buildPlistDict([
      { key: 'creator', xml: '<string>jp-font-studio</string>' },
      { key: 'formatVersion', xml: '<integer>3</integer>' },
    ])
  );

  const fontInfoEntries: Array<{ key: string; xml: string }> = [
    { key: 'familyName', xml: `<string>${escapeXml(meta?.familyName || 'HandwritingFont')}</string>` },
    { key: 'styleName', xml: `<string>${escapeXml(meta?.styleName || 'Regular')}</string>` },
    { key: 'unitsPerEm', xml: `<integer>${Math.round(upm)}</integer>` },
    { key: 'ascender', xml: `<integer>${Math.round(ascender)}</integer>` },
    { key: 'descender', xml: `<integer>${Math.round(descender)}</integer>` },
  ];
  if (typeof meta?.capHeight === 'number') {
    fontInfoEntries.push({ key: 'capHeight', xml: `<integer>${Math.round(meta.capHeight)}</integer>` });
  }
  if (typeof meta?.xHeight === 'number') {
    fontInfoEntries.push({ key: 'xHeight', xml: `<integer>${Math.round(meta.xHeight)}</integer>` });
  }
  if (meta?.version) {
    const m = /(\d+)\.(\d+)/.exec(meta.version.trim());
    if (m) {
      fontInfoEntries.push({ key: 'versionMajor', xml: `<integer>${Number(m[1])}</integer>` });
      fontInfoEntries.push({ key: 'versionMinor', xml: `<integer>${Number(m[2])}</integer>` });
    }
  }
  if (meta?.copyright) {
    fontInfoEntries.push({ key: 'copyright', xml: `<string>${escapeXml(meta.copyright)}</string>` });
  }
  zip.file(`${rootDir}/fontinfo.plist`, buildPlistDict(fontInfoEntries));

  const contentsEntries: Array<{ key: string; xml: string }> = [];
  let glyphCount = 0;

  const resolveContoursForExport = (glyph: GlyphData): PathContour[] => {
    if ((glyph.contours?.length ?? 0) > 0) return glyph.contours;
    if (glyph.pixelData?.data && glyph.pixelData.width && glyph.pixelData.height) {
      const pGrid = normalizePixelGrid(glyph.pixelData.data);
      if (pGrid.some((v) => v === 1)) {
        const adv = Math.round(
          Number.isFinite(glyph.advanceWidth) && (glyph.advanceWidth ?? 0) > 0
            ? (glyph.advanceWidth ?? upm)
            : upm
        );
        return pixelGridToContours(
          pGrid,
          glyph.pixelData.width,
          glyph.pixelData.height,
          upm,
          ascender,
          descender,
          adv,
          glyph.pixelData.shape || project.pixelFontSettings?.dotShape || 'square',
          project.pixelFontSettings?.mergeContours !== false
        );
      }
    }
    return [];
  };

  const sortedEntries = Object.entries(project.glyphs || {})
    .map(([k, g]) => ({ unicode: Number(k), glyph: g }))
    .filter(({ unicode, glyph }) => {
      if (!Number.isFinite(unicode) || !glyph) return false;
      const hasContours = (glyph.contours?.length ?? 0) > 0;
      const hasPixel =
        Array.isArray(glyph.pixelData?.data) && glyph.pixelData.data.some((d) => d !== 0);
      const hasNotes = Boolean(glyph.notes?.trim());
      return hasContours || hasPixel || hasNotes || Boolean(glyph.modified);
    })
    .sort((a, b) => a.unicode - b.unicode);

  for (const { unicode, glyph } of sortedEntries) {
    const gName = unicodeToUfoGlyphName(unicode);
    const fName = glyphFileNameForUfo(gName);
    const exportContours = resolveContoursForExport(glyph);
    contentsEntries.push({ key: gName, xml: `<string>${escapeXml(fName)}</string>` });
    zip.file(
      `${rootDir}/glyphs/${fName}`,
      buildGlifXml({ ...glyph, unicode, contours: exportContours }, gName, upm, ascender)
    );
    glyphCount++;
  }

  zip.file(`${rootDir}/glyphs/contents.plist`, buildPlistDict(contentsEntries));

  // Optional kerning.plist (merge project.kerning + enabled customKerningPairs)
  const kerningMap = new Map<string, Map<string, number>>();
  const setKernPair = (u1: number, u2: number, val: number) => {
    if (!Number.isFinite(val) || val === 0) return;
    const g1 = unicodeToUfoGlyphName(u1);
    const g2 = unicodeToUfoGlyphName(u2);
    const inner = kerningMap.get(g1) ?? new Map<string, number>();
    inner.set(g2, Math.round(val));
    kerningMap.set(g1, inner);
  };
  for (const [pairKey, value] of Object.entries(project.kerning || {})) {
    if (typeof value !== 'number') continue;
    const { left: u1, right: u2 } = parseKerningPairKey(pairKey);
    if (u1 !== null && u2 !== null) {
      setKernPair(u1, u2, value);
    }
  }
  for (const cp of project.openTypeFeatures?.customKerningPairs || []) {
    if (!cp?.enabled) continue;
    if (Number.isFinite(cp.firstUnicode) && Number.isFinite(cp.secondUnicode)) {
      setKernPair(cp.firstUnicode, cp.secondUnicode, cp.amount);
    }
  }
  if (kerningMap.size > 0) {
    const kernEntries: Array<{ key: string; xml: string }> = [];
    for (const [first, seconds] of kerningMap.entries()) {
      const inner = Array.from(seconds.entries())
        .map(([second, value]) => `    <key>${escapeXml(second)}</key>\n    <integer>${value}</integer>`)
        .join('\n');
      kernEntries.push({ key: first, xml: `<dict>\n${inner}\n  </dict>` });
    }
    zip.file(`${rootDir}/kerning.plist`, buildPlistDict(kernEntries));
  }

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return {
    blob,
    filename: `${safeBase}.ufo.zip`,
    glyphCount,
  };
}

export const MAX_UFO_ZIP_ENTRIES = 50_000;
export const MAX_UFO_GLIF_COUNT = 30_000;
export const MAX_UFO_KERNING_PAIRS = 25_000;
export const MAX_UFO_SINGLE_FILE_BYTES = 5 * 1024 * 1024; // 5 MB uncompressed per file
export const MAX_UFO_TOTAL_UNCOMPRESSED_BYTES = 250 * 1024 * 1024; // 250 MB cumulative

export interface UfoImportLimits {
  maxEntries?: number;
  maxGlifs?: number;
  maxSingleFileBytes?: number;
  maxTotalUncompressedBytes?: number;
}

export interface UfoImportResult {
  project: FontProject;
  glyphCount: number;
  kerningCount: number;
  duplicateUnicodeCount: number;
}

/**
 * Import a `.ufo.zip` archive into a FontProject with decompression size and entry limits.
 */
export async function importProjectFromUfoZip(
  input: ArrayBuffer | Uint8Array | Blob,
  limits?: UfoImportLimits
): Promise<UfoImportResult> {
  const maxEntries = limits?.maxEntries ?? MAX_UFO_ZIP_ENTRIES;
  const maxGlifs = limits?.maxGlifs ?? MAX_UFO_GLIF_COUNT;
  const maxSingleFileBytes = limits?.maxSingleFileBytes ?? MAX_UFO_SINGLE_FILE_BYTES;
  const maxTotalUncompressedBytes =
    limits?.maxTotalUncompressedBytes ?? MAX_UFO_TOTAL_UNCOMPRESSED_BYTES;

  const zip = await JSZip.loadAsync(input);
  const allEntryNames = Object.keys(zip.files);
  if (allEntryNames.length > maxEntries) {
    throw new UfoImportLimitError(
      `UFOアーカイブのエントリ数が多すぎます (${allEntryNames.length}件 / 上限 ${maxEntries}件)`
    );
  }

  const paths = allEntryNames.filter(
    (p) => !zip.files[p].dir && !p.startsWith('__MACOSX/') && !p.includes('/__MACOSX/') && !/(?:^|\/)\._/.test(p)
  );
  const fontInfoPath = paths.find((p) => /(?:^|\/)fontinfo\.plist$/i.test(p));
  const prefix = fontInfoPath ? fontInfoPath.replace(/fontinfo\.plist$/i, '') : '';

  const allGlifPaths = paths.filter(
    (p) => (!prefix || p.startsWith(prefix)) && /\.glif$/i.test(p)
  );
  if (allGlifPaths.length > maxGlifs) {
    throw new UfoImportLimitError(
      `UFOアーカイブ内のグリフ数 (.glif) が多すぎます (${allGlifPaths.length}件 / 上限 ${maxGlifs}件)`
    );
  }

  const budget: UncompressedBudget = { used: 0, maxTotal: maxTotalUncompressedBytes };

  // Prefer the default layer specified in layercontents.plist (fallback to glyphs/)
  let defaultLayerDir = 'glyphs';
  const layerContentsPath = paths.find(
    (p) => (!prefix || p.startsWith(prefix)) && /(?:^|\/)layercontents\.plist$/i.test(p)
  );
  if (layerContentsPath) {
    const layerXml = await readZipEntryTextWithLimit(
      zip.files[layerContentsPath],
      maxSingleFileBytes,
      budget,
      'layercontents.plist'
    );
    const parsedLayers = parsePlistRoot(layerXml);
    if (Array.isArray(parsedLayers)) {
      for (const entry of parsedLayers) {
        if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string') {
          const layerName = entry[0].trim();
          const layerDir = entry[1].trim().replace(/^\/+|\/+$/g, '');
          const hasUnsafeSegment =
            layerDir.includes('\\') || layerDir.split('/').some((seg) => seg === '..' || seg === '.');
          if (layerName === 'public.default' && layerDir && !hasUnsafeSegment) {
            defaultLayerDir = layerDir;
            break;
          }
        }
      }
    }
  }
  const layerPrefix = `${prefix}${defaultLayerDir}/`;
  const defaultLayerGlifs = allGlifPaths.filter((p) => p.startsWith(layerPrefix));
  const glifPaths = defaultLayerGlifs.length > 0 ? defaultLayerGlifs : allGlifPaths;
  const baseProject = createDefaultProject();
  if (fontInfoPath) {
    const infoXml = await readZipEntryTextWithLimit(
      zip.files[fontInfoPath],
      maxSingleFileBytes,
      budget,
      'fontinfo.plist'
    );
    const dict = parsePlistFlatDict(infoXml);
    if (typeof dict.familyName === 'string' && dict.familyName.trim()) {
      baseProject.metadata.familyName = dict.familyName.trim();
    }
    if (typeof dict.styleName === 'string' && dict.styleName.trim()) {
      baseProject.metadata.styleName = dict.styleName.trim();
    }
    if (typeof dict.unitsPerEm === 'number' && dict.unitsPerEm >= 100 && dict.unitsPerEm <= 4096) {
      baseProject.metadata.unitsPerEm = Math.round(dict.unitsPerEm);
    }
    if (typeof dict.ascender === 'number' && Number.isFinite(dict.ascender) && dict.ascender > 0) {
      baseProject.metadata.ascender = Math.round(dict.ascender);
    }
    if (typeof dict.descender === 'number' && Number.isFinite(dict.descender) && dict.descender < 0) {
      baseProject.metadata.descender = Math.round(dict.descender);
    }
    if (typeof dict.capHeight === 'number') {
      baseProject.metadata.capHeight = Math.round(dict.capHeight);
    }
    if (typeof dict.xHeight === 'number') {
      baseProject.metadata.xHeight = Math.round(dict.xHeight);
    }
    if (typeof dict.versionMajor === 'number') {
      const minor = typeof dict.versionMinor === 'number' ? dict.versionMinor : 0;
      baseProject.metadata.version = `${dict.versionMajor}.${String(minor).padStart(3, '0')}`;
    }
    if (typeof dict.copyright === 'string') {
      baseProject.metadata.copyright = dict.copyright;
    }
  }

  const upm = baseProject.metadata.unitsPerEm || 1000;
  const ascender = baseProject.metadata.ascender ?? Math.round(upm * 0.8);

  const glyphs: Record<number, GlyphData> = {};
  let glyphCount = 0;
  let duplicateUnicodeCount = 0;

  for (const gp of glifPaths) {
    const xml = await readZipEntryTextWithLimit(
      zip.files[gp],
      maxSingleFileBytes,
      budget,
      gp.split('/').pop() || gp
    );
    const nameMatch = /<glyph\s+[^>]*name="([^"]+)"/.exec(xml);
    const fallbackName = nameMatch?.[1] || gp.split('/').pop()?.replace(/\.glif$/i, '') || '';
    const parsed = parseGlifXml(xml, fallbackName, upm, ascender);
    if (!parsed) continue;
    if (Object.prototype.hasOwnProperty.call(glyphs, parsed.unicode)) {
      duplicateUnicodeCount++;
      continue;
    }
    glyphs[parsed.unicode] = parsed;
    glyphCount++;
  }

  // Optional groups.plist for kerning group expansion (public.kern1.* / public.kern2.*)
  const kerningGroups = new Map<string, number[]>();
  const groupsPath = paths.find(
    (p) => (!prefix || p.startsWith(prefix)) && /(?:^|\/)groups\.plist$/i.test(p)
  );
  if (groupsPath) {
    const groupsXml = await readZipEntryTextWithLimit(
      zip.files[groupsPath],
      maxSingleFileBytes,
      budget,
      'groups.plist'
    );
    const parsedGroups = parsePlistRoot(groupsXml);
    if (isPlistDict(parsedGroups)) {
      for (const [groupName, val] of Object.entries(parsedGroups)) {
        if (!Array.isArray(val)) continue;
        const members: number[] = [];
        for (const item of val) {
          if (typeof item !== 'string') continue;
          const u = ufoGlyphNameToUnicode(item.trim());
          if (u !== null) members.push(u);
        }
        if (members.length > 0) {
          kerningGroups.set(groupName, members);
        }
      }
    }
  }

  const resolveKerningMembers = (name: string): number[] => {
    const groupMembers = kerningGroups.get(name);
    if (groupMembers) return groupMembers;
    const single = ufoGlyphNameToUnicode(name);
    return single !== null ? [single] : [];
  };

  // Optional kerning.plist
  let kerningCount = 0;
  const kerningPath = paths.find(
    (p) => (!prefix || p.startsWith(prefix)) && /(?:^|\/)kerning\.plist$/i.test(p)
  );
  const kerning: Record<string, number> = {};
  if (kerningPath) {
    const kernXml = await readZipEntryTextWithLimit(
      zip.files[kerningPath],
      maxSingleFileBytes,
      budget,
      'kerning.plist'
    );
    const parsedKern = parsePlistRoot(kernXml);
    if (isPlistDict(parsedKern)) {
      kernExpansion: for (const [firstName, rightDict] of Object.entries(parsedKern)) {
        if (!isPlistDict(rightDict)) continue;
        const leftMembers = resolveKerningMembers(firstName.trim());
        if (leftMembers.length === 0) continue;
        for (const [secondName, val] of Object.entries(rightDict)) {
          if (typeof val !== 'number' || !Number.isFinite(val) || val === 0) continue;
          const rightMembers = resolveKerningMembers(secondName.trim());
          if (rightMembers.length === 0) continue;
          const rounded = Math.round(val);
          if (rounded === 0) continue;
          for (const u1 of leftMembers) {
            for (const u2 of rightMembers) {
              const pairKey = `${u1}_${u2}`;
              const alreadyExists = Object.prototype.hasOwnProperty.call(kerning, pairKey);
              if (!alreadyExists && kerningCount >= MAX_UFO_KERNING_PAIRS) {
                break kernExpansion;
              }
              if (!alreadyExists) {
                kerningCount++;
              }
              kerning[pairKey] = rounded;
            }
          }
        }
      }
    }
  }

  baseProject.glyphs = glyphs;
  if (kerningCount > 0) baseProject.kerning = kerning;
  baseProject.updatedAt = Date.now();

  return {
    project: baseProject,
    glyphCount,
    kerningCount,
    duplicateUnicodeCount,
  };
}
