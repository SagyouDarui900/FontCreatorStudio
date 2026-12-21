import JSZip from 'jszip';
import { BezierNode, FontProject, GlyphData, PathContour } from '../../types';
import { createDefaultProject } from './projectDefaults';
import { generateId } from '../path/id';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(text: string): string {
  return text
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Derive a UFO-safe ASCII glyph name from a Unicode code point.
 */
export function unicodeToUfoGlyphName(unicode: number): string {
  if (unicode === 0x0020) return 'space';
  if (unicode <= 0xffff) {
    return `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`;
  }
  return `u${unicode.toString(16).toUpperCase()}`;
}

/**
 * Convert a UFO glyph name back to a Unicode code point when possible.
 */
export function ufoGlyphNameToUnicode(name: string): number | null {
  if (name === 'space') return 0x0020;
  const uniMatch = /^uni([0-9A-Fa-f]{4})$/.exec(name);
  if (uniMatch) return parseInt(uniMatch[1], 16);
  const uMatch = /^u([0-9A-Fa-f]{4,6})$/.exec(name);
  if (uMatch) return parseInt(uMatch[1], 16);
  return null;
}

function glyphFileNameForUfo(glyphName: string): string {
  // UFO v3 filename rule: append underscore after uppercase letters to stay case-insensitive safe
  let out = '';
  for (const ch of glyphName) {
    if (ch >= 'A' && ch <= 'Z') out += `${ch}_`;
    else out += ch;
  }
  return `${out}.glif`;
}

function buildPlistDict(entries: Array<{ key: string; xml: string }>): string {
  const body = entries
    .map((e) => `  <key>${escapeXml(e.key)}</key>\n  ${e.xml}`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
${body}
</dict>
</plist>
`;
}

/**
 * Convert a glyph's contours into UFO GLIF v2 XML.
 * App canvas Y grows downward from top (ascender), while UFO Y grows upward from baseline.
 */
function buildGlifXml(glyph: GlyphData, glyphName: string, upm: number, ascender: number): string {
  const hex = glyph.unicode.toString(16).toUpperCase().padStart(4, '0');
  const adv = Math.round(glyph.advanceWidth ?? upm);
  const toUfoY = (canvasY: number) => round1(ascender - canvasY);

  const contourXmlList = (glyph.contours || [])
    .filter((c) => c.nodes && c.nodes.length >= 2)
    .map((contour) => {
      const nodes = contour.nodes;
      const pointLines: string[] = [];

      for (let i = 0; i < nodes.length; i++) {
        const curr = nodes[i];
        const prev = i === 0 ? (contour.closed ? nodes[nodes.length - 1] : null) : nodes[i - 1];

        // Emit incoming cubic off-curve points for the segment prev -> curr
        if (prev && (prev.handleOut || curr.handleIn)) {
          const cp1 = prev.handleOut ?? { x: prev.x, y: prev.y };
          const cp2 = curr.handleIn ?? { x: curr.x, y: curr.y };
          pointLines.push(`      <point x="${round1(cp1.x)}" y="${toUfoY(cp1.y)}"/>`);
          pointLines.push(`      <point x="${round1(cp2.x)}" y="${toUfoY(cp2.y)}"/>`);
        }

        const isCurveSeg = Boolean(prev && (prev.handleOut || curr.handleIn));
        const segType = !contour.closed && i === 0 ? 'move' : isCurveSeg ? 'curve' : 'line';
        const smoothAttr = curr.type === 'smooth' ? ' smooth="yes"' : '';
        pointLines.push(
          `      <point x="${round1(curr.x)}" y="${toUfoY(curr.y)}" type="${segType}"${smoothAttr}/>`
        );
      }

      // Closing segment off-curves for closed contour (last -> first)
      if (contour.closed && nodes.length >= 2) {
        const last = nodes[nodes.length - 1];
        const first = nodes[0];
        if (last.handleOut || first.handleIn) {
          const cp1 = last.handleOut ?? { x: last.x, y: last.y };
          const cp2 = first.handleIn ?? { x: first.x, y: first.y };
          pointLines.push(`      <point x="${round1(cp1.x)}" y="${toUfoY(cp1.y)}"/>`);
          pointLines.push(`      <point x="${round1(cp2.x)}" y="${toUfoY(cp2.y)}"/>`);
        }
      }

      return `    <contour>\n${pointLines.join('\n')}\n    </contour>`;
    })
    .join('\n');

  const noteBlock = glyph.notes?.trim()
    ? `  <note>${escapeXml(glyph.notes.trim())}</note>\n`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<glyph name="${escapeXml(glyphName)}" format="2">
  <advance width="${adv}"/>
  <unicode hex="${hex}"/>
  <outline>
${contourXmlList}
  </outline>
${noteBlock}</glyph>
`;
}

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
  const ascender = typeof meta?.ascender === 'number' ? meta.ascender : Math.round(upm * 0.8);
  const descender = typeof meta?.descender === 'number' ? meta.descender : -Math.round(upm * 0.2);
  const safeBase = (meta?.familyName || 'HandwritingFont')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_') || 'HandwritingFont';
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
    const m = /^(\d+)\.(\d+)/.exec(meta.version.trim());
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

  const sortedEntries = Object.entries(project.glyphs || {})
    .map(([k, g]) => ({ unicode: Number(k), glyph: g }))
    .filter(({ unicode, glyph }) => Number.isFinite(unicode) && glyph && ((glyph.contours?.length ?? 0) > 0 || Boolean(glyph.notes?.trim())))
    .sort((a, b) => a.unicode - b.unicode);

  for (const { unicode, glyph } of sortedEntries) {
    const gName = unicodeToUfoGlyphName(unicode);
    const fName = glyphFileNameForUfo(gName);
    contentsEntries.push({ key: gName, xml: `<string>${escapeXml(fName)}</string>` });
    zip.file(`${rootDir}/glyphs/${fName}`, buildGlifXml({ ...glyph, unicode }, gName, upm, ascender));
    glyphCount++;
  }

  zip.file(`${rootDir}/glyphs/contents.plist`, buildPlistDict(contentsEntries));

  // Optional kerning.plist
  const kerningMap = new Map<string, Array<{ second: string; value: number }>>();
  for (const [pairKey, value] of Object.entries(project.kerning || {})) {
    if (typeof value !== 'number' || value === 0) continue;
    const parts = pairKey.split('_');
    if (parts.length !== 2) continue;
    const u1 = Number(parts[0]);
    const u2 = Number(parts[1]);
    if (!Number.isFinite(u1) || !Number.isFinite(u2)) continue;
    const g1 = unicodeToUfoGlyphName(u1);
    const g2 = unicodeToUfoGlyphName(u2);
    const list = kerningMap.get(g1) ?? [];
    list.push({ second: g2, value: Math.round(value) });
    kerningMap.set(g1, list);
  }
  if (kerningMap.size > 0) {
    const kernEntries: Array<{ key: string; xml: string }> = [];
    for (const [first, seconds] of kerningMap.entries()) {
      const inner = seconds
        .map((s) => `    <key>${escapeXml(s.second)}</key>\n    <integer>${s.value}</integer>`)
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

function parsePlistFlatDict(xml: string): Record<string, string | number> {
  const result: Record<string, string | number> = {};
  const pairRegex = /<key>([\s\S]*?)<\/key>\s*<(string|integer|real)>([\s\S]*?)<\/\2>/g;
  let match: RegExpExecArray | null;
  while ((match = pairRegex.exec(xml)) !== null) {
    const key = unescapeXml(match[1].trim());
    const type = match[2];
    const raw = unescapeXml(match[3].trim());
    if (type === 'integer' || type === 'real') {
      const n = Number(raw);
      if (Number.isFinite(n)) result[key] = n;
    } else {
      result[key] = raw;
    }
  }
  return result;
}

function parseGlifXml(xml: string, fallbackName: string, upm: number, ascender: number): GlyphData | null {
  const uniMatch = /<unicode\s+[^>]*hex="([0-9A-Fa-f]+)"/.exec(xml);
  const unicode = uniMatch ? parseInt(uniMatch[1], 16) : ufoGlyphNameToUnicode(fallbackName);
  if (unicode === null || !Number.isFinite(unicode) || unicode < 0) return null;

  const advMatch = /<advance\s+[^>]*width="([-+]?\d+(?:\.\d+)?)"/.exec(xml);
  const advanceWidth = advMatch ? Math.max(50, Math.round(Number(advMatch[1]))) : upm;
  const noteMatch = /<note>([\s\S]*?)<\/note>/.exec(xml);
  const notes = noteMatch ? unescapeXml(noteMatch[1]).trim() : undefined;

  const contours: PathContour[] = [];
  const contourRegex = /<contour[^>]*>([\s\S]*?)<\/contour>/g;
  const pointRegex = /<point\s+([^>]*?)\/>/g;

  const toCanvasY = (ufoY: number) => round1(ascender - ufoY);

  let cMatch: RegExpExecArray | null;
  while ((cMatch = contourRegex.exec(xml)) !== null) {
    const body = cMatch[1];
    interface RawPt {
      x: number;
      y: number;
      type?: string;
      smooth?: boolean;
    }
    const rawPts: RawPt[] = [];
    let pMatch: RegExpExecArray | null;
    pointRegex.lastIndex = 0;
    while ((pMatch = pointRegex.exec(body)) !== null) {
      const attrs = pMatch[1];
      const xm = /x="([-+]?\d+(?:\.\d+)?)"/.exec(attrs);
      const ym = /y="([-+]?\d+(?:\.\d+)?)"/.exec(attrs);
      if (!xm || !ym) continue;
      const tm = /type="([^"]+)"/.exec(attrs);
      const sm = /smooth="yes"/.exec(attrs);
      rawPts.push({
        x: round1(Number(xm[1])),
        y: toCanvasY(Number(ym[1])),
        type: tm?.[1],
        smooth: Boolean(sm),
      });
    }

    if (rawPts.length < 2) continue;
    const isClosed = rawPts[0].type !== 'move';
    const nodes: BezierNode[] = [];
    let pendingOffCurves: RawPt[] = [];

    // For closed contours, rotate so an on-curve point is first if leading off-curves exist
    let orderedPts = rawPts;
    if (isClosed) {
      const firstOnIdx = rawPts.findIndex((p) => Boolean(p.type));
      if (firstOnIdx > 0) {
        orderedPts = [...rawPts.slice(firstOnIdx), ...rawPts.slice(0, firstOnIdx)];
      }
    }

    for (const pt of orderedPts) {
      if (!pt.type) {
        pendingOffCurves.push(pt);
        continue;
      }
      const node: BezierNode = {
        id: generateId(),
        x: pt.x,
        y: pt.y,
        type: pt.smooth ? 'smooth' : 'corner',
        handleIn: null,
        handleOut: null,
      };
      if (pendingOffCurves.length > 0 && nodes.length > 0) {
        const prevNode = nodes[nodes.length - 1];
        prevNode.handleOut = { x: pendingOffCurves[0].x, y: pendingOffCurves[0].y };
        const lastOff = pendingOffCurves[pendingOffCurves.length - 1];
        node.handleIn = { x: lastOff.x, y: lastOff.y };
      }
      pendingOffCurves = [];
      nodes.push(node);
    }

    if (isClosed && pendingOffCurves.length > 0 && nodes.length >= 2) {
      const lastNode = nodes[nodes.length - 1];
      const firstNode = nodes[0];
      lastNode.handleOut = { x: pendingOffCurves[0].x, y: pendingOffCurves[0].y };
      const lastOff = pendingOffCurves[pendingOffCurves.length - 1];
      firstNode.handleIn = { x: lastOff.x, y: lastOff.y };
    }

    if (nodes.length >= 2) {
      contours.push({
        id: generateId(),
        closed: isClosed,
        nodes,
      });
    }
  }

  let char = '';
  try {
    char = String.fromCodePoint(unicode);
  } catch {
    char = '';
  }

  return {
    unicode,
    char,
    name: fallbackName || unicodeToUfoGlyphName(unicode),
    contours,
    advanceWidth,
    lsb: 50,
    modified: contours.length > 0 || Boolean(notes),
    ...(notes ? { notes: notes.slice(0, 2000) } : {}),
  };
}

export interface UfoImportResult {
  project: FontProject;
  glyphCount: number;
  kerningCount: number;
}

/**
 * Import a `.ufo.zip` archive into a FontProject.
 */
export async function importProjectFromUfoZip(
  input: ArrayBuffer | Uint8Array | Blob
): Promise<UfoImportResult> {
  const zip = await JSZip.loadAsync(input);
  const paths = Object.keys(zip.files).filter((p) => !zip.files[p].dir);

  const fontInfoPath = paths.find((p) => /(?:^|\/)fontinfo\.plist$/i.test(p));
  const prefix = fontInfoPath ? fontInfoPath.replace(/fontinfo\.plist$/i, '') : '';

  const baseProject = createDefaultProject();
  if (fontInfoPath) {
    const infoXml = await zip.files[fontInfoPath].async('string');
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
    if (typeof dict.ascender === 'number') {
      baseProject.metadata.ascender = Math.round(dict.ascender);
    }
    if (typeof dict.descender === 'number') {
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

  const glifPaths = paths.filter(
    (p) => (!prefix || p.startsWith(prefix)) && /\.glif$/i.test(p)
  );
  const glyphs: Record<number, GlyphData> = {};
  let glyphCount = 0;

  for (const gp of glifPaths) {
    const xml = await zip.files[gp].async('string');
    const nameMatch = /<glyph\s+[^>]*name="([^"]+)"/.exec(xml);
    const fallbackName = nameMatch?.[1] || gp.split('/').pop()?.replace(/\.glif$/i, '') || '';
    const parsed = parseGlifXml(xml, fallbackName, upm, ascender);
    if (!parsed) continue;
    glyphs[parsed.unicode] = parsed;
    glyphCount++;
  }

  // Optional kerning.plist
  let kerningCount = 0;
  const kerningPath = paths.find(
    (p) => (!prefix || p.startsWith(prefix)) && /(?:^|\/)kerning\.plist$/i.test(p)
  );
  const kerning: Record<string, number> = {};
  if (kerningPath) {
    const kernXml = await zip.files[kerningPath].async('string');
    const outerRegex = /<key>([\s\S]*?)<\/key>\s*<dict>([\s\S]*?)<\/dict>/g;
    let om: RegExpExecArray | null;
    while ((om = outerRegex.exec(kernXml)) !== null) {
      const u1 = ufoGlyphNameToUnicode(unescapeXml(om[1].trim()));
      if (u1 === null) continue;
      const inner = parsePlistFlatDict(om[2]);
      for (const [secondName, val] of Object.entries(inner)) {
        const u2 = ufoGlyphNameToUnicode(secondName);
        if (u2 === null || typeof val !== 'number' || val === 0) continue;
        kerning[`${u1}_${u2}`] = Math.round(val);
        kerningCount++;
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
  };
}
