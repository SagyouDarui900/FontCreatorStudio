import JSZip from 'jszip';
import { BezierNode, FontProject, GlyphData, PathContour } from '../../types';
import { createDefaultProject } from './projectDefaults';
import { generateId } from '../path/id';
import { parseKerningPairKey } from './validation';
import { resolveBaselineY } from './constants';
import { sanitizeFontFilenamePart } from './io';
import { normalizePixelGrid, pixelGridToContours } from '../pixelFontUtils';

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

        // Emit incoming cubic off-curve points for the segment prev -> curr.
        // For closed contours, the closing segment (last -> first) is emitted once after the loop below.
        if (i > 0 && prev && (prev.handleOut || curr.handleIn)) {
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

type PlistValue =
  | string
  | number
  | boolean
  | PlistValue[]
  | { [key: string]: PlistValue };

function isPlistDict(v: PlistValue | null | undefined): v is Record<string, PlistValue> {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

function parsePlistRoot(xml: string): PlistValue | null {
  let pos = 0;
  const len = xml.length;
  type Frame =
    | { kind: 'dict'; value: Record<string, PlistValue>; pendingKey: string | null }
    | { kind: 'array'; value: PlistValue[] }
    | { kind: 'scalar'; tag: 'key' | 'string' | 'integer' | 'real'; textStart: number };
  const stack: Frame[] = [];
  let rootValue: PlistValue | null = null;

  const attachValue = (val: PlistValue) => {
    const top = stack[stack.length - 1];
    if (!top) {
      if (rootValue === null) rootValue = val;
      return;
    }
    if (top.kind === 'array') {
      top.value.push(val);
    } else if (top.kind === 'dict' && top.pendingKey !== null) {
      const key = top.pendingKey;
      top.pendingKey = null;
      if (key !== '__proto__' && key !== 'constructor' && key !== 'prototype') {
        Object.defineProperty(top.value, key, {
          value: val,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
    }
  };

  while (pos < len) {
    const lt = xml.indexOf('<', pos);
    if (lt < 0) break;
    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt + 4);
      pos = end < 0 ? len : end + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9);
      pos = end < 0 ? len : end + 3;
      continue;
    }
    if (xml.startsWith('<?', lt) || xml.startsWith('<!', lt)) {
      const end = xml.indexOf('>', lt + 2);
      pos = end < 0 ? len : end + 1;
      continue;
    }
    const gt = xml.indexOf('>', lt + 1);
    if (gt < 0) break;
    const rawTag = xml.slice(lt + 1, gt).trim();
    pos = gt + 1;
    if (!rawTag) continue;

    const isClosing = rawTag.startsWith('/');
    const isSelfClosing = !isClosing && rawTag.endsWith('/');
    const tagBody = (
      isClosing ? rawTag.slice(1) : isSelfClosing ? rawTag.slice(0, -1) : rawTag
    ).trim();
    const spaceIdx = tagBody.search(/\s/);
    const tagName = (spaceIdx >= 0 ? tagBody.slice(0, spaceIdx) : tagBody).toLowerCase();

    if (isClosing) {
      const top = stack[stack.length - 1];
      if (!top) continue;
      if (top.kind === 'scalar' && top.tag === tagName) {
        stack.pop();
        const text = unescapeXml(xml.slice(top.textStart, lt).trim());
        if (tagName === 'key') {
          const parent = stack[stack.length - 1];
          if (parent && parent.kind === 'dict') {
            parent.pendingKey = text;
          }
        } else if (tagName === 'string') {
          attachValue(text);
        } else if (tagName === 'integer' || tagName === 'real') {
          const n = Number(text);
          if (Number.isFinite(n)) attachValue(n);
        }
      } else if (
        (top.kind === 'dict' && tagName === 'dict') ||
        (top.kind === 'array' && tagName === 'array')
      ) {
        stack.pop();
        attachValue(top.value);
      }
      continue;
    }

    if (tagName === 'plist') continue;
    if (tagName === 'true' || tagName === 'false') {
      attachValue(tagName === 'true');
      continue;
    }
    if (tagName === 'dict') {
      if (isSelfClosing) attachValue({});
      else if (stack.length < 32) stack.push({ kind: 'dict', value: {}, pendingKey: null });
      else throw new UfoImportLimitError('UFO設定ファイル（plist）の階層が深すぎます');
      continue;
    }
    if (tagName === 'array') {
      if (isSelfClosing) attachValue([]);
      else if (stack.length < 32) stack.push({ kind: 'array', value: [] });
      else throw new UfoImportLimitError('UFO設定ファイル（plist）の階層が深すぎます');
      continue;
    }
    if (tagName === 'key' || tagName === 'string' || tagName === 'integer' || tagName === 'real') {
      if (isSelfClosing) {
        if (tagName === 'key') {
          const parent = stack[stack.length - 1];
          if (parent && parent.kind === 'dict') parent.pendingKey = '';
        } else if (tagName === 'string') {
          attachValue('');
        }
      } else {
        stack.push({ kind: 'scalar', tag: tagName, textStart: pos });
      }
    }
  }
  return rootValue;
}

function parsePlistFlatDict(xml: string): Record<string, string | number> {
  const root = parsePlistRoot(xml);
  if (!isPlistDict(root)) return {};
  const result: Record<string, string | number> = {};
  for (const [key, val] of Object.entries(root)) {
    if (typeof val === 'string' || (typeof val === 'number' && Number.isFinite(val))) {
      result[key] = val;
    }
  }
  return result;
}

function parseGlifXml(xml: string, fallbackName: string, upm: number, ascender: number): GlyphData | null {
  const uniMatch = /<unicode\s+[^>]*hex="([0-9A-Fa-f]+)"/.exec(xml);
  const unicode = uniMatch ? parseInt(uniMatch[1], 16) : ufoGlyphNameToUnicode(fallbackName);
  if (unicode === null || !Number.isFinite(unicode) || unicode < 0) return null;

  const advMatch = /<advance\s+[^>]*width="([-+]?\d+(?:\.\d+)?)"/.exec(xml);
  const advanceWidth = advMatch ? Math.max(0, Math.round(Number(advMatch[1]))) : upm;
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

    const isOffCurve = (pt: RawPt): boolean => !pt.type || pt.type === 'offcurve';

    // For closed contours, rotate so an on-curve point is first if leading off-curves exist
    let orderedPts = rawPts;
    if (isClosed) {
      const firstOnIdx = rawPts.findIndex((p) => !isOffCurve(p));
      if (firstOnIdx > 0) {
        orderedPts = [...rawPts.slice(firstOnIdx), ...rawPts.slice(0, firstOnIdx)];
      }
    }

    const assignCurveHandles = (fromNode: BezierNode, toNode: BezierNode, offCurves: RawPt[]) => {
      if (offCurves.length === 1) {
        // Exact degree elevation for a quadratic off-curve control point to cubic handles
        const q = offCurves[0];
        fromNode.handleOut = {
          x: round1(fromNode.x + (2 / 3) * (q.x - fromNode.x)),
          y: round1(fromNode.y + (2 / 3) * (q.y - fromNode.y)),
        };
        toNode.handleIn = {
          x: round1(toNode.x + (2 / 3) * (q.x - toNode.x)),
          y: round1(toNode.y + (2 / 3) * (q.y - toNode.y)),
        };
      } else {
        fromNode.handleOut = { x: offCurves[0].x, y: offCurves[0].y };
        const lastOff = offCurves[offCurves.length - 1];
        toNode.handleIn = { x: lastOff.x, y: lastOff.y };
      }
    };

    for (const pt of orderedPts) {
      if (isOffCurve(pt)) {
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
        assignCurveHandles(nodes[nodes.length - 1], node, pendingOffCurves);
      }
      pendingOffCurves = [];
      nodes.push(node);
    }

    if (isClosed && pendingOffCurves.length > 0 && nodes.length >= 2) {
      assignCurveHandles(nodes[nodes.length - 1], nodes[0], pendingOffCurves);
    }

    if (nodes.length >= 2) {
      contours.push({
        id: generateId(),
        closed: isClosed,
        nodes,
      });
    }
  }

  let char: string;
  try {
    char = String.fromCodePoint(unicode);
  } catch {
    char = '';
  }

  let minX: number | null = null;
  for (const c of contours) {
    for (const n of c.nodes) {
      if (minX === null || n.x < minX) minX = n.x;
    }
  }
  const lsb = minX !== null ? Math.round(minX) : contours.length === 0 && advanceWidth === 0 ? 0 : 50;

  return {
    unicode,
    char,
    name: fallbackName || unicodeToUfoGlyphName(unicode),
    contours,
    advanceWidth,
    lsb,
    modified: contours.length > 0 || Boolean(notes) || unicode === 0x0020 || unicode === 0x3000,
    ...(notes ? { notes: notes.slice(0, 2000) } : {}),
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

export class UfoImportLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UfoImportLimitError';
  }
}

export interface UfoImportResult {
  project: FontProject;
  glyphCount: number;
  kerningCount: number;
  duplicateUnicodeCount: number;
}

interface UncompressedBudget {
  used: number;
  maxTotal: number;
}

const utf8Decoder = new TextDecoder('utf-8', { fatal: false });

interface JSZipStreamHelper {
  on(event: 'data', callback: (chunk: Uint8Array) => void): this;
  on(event: 'error', callback: (err: unknown) => void): this;
  on(event: 'end', callback: () => void): this;
  pause(): this;
  resume(): this;
}

type StreamableJSZipObject = JSZip.JSZipObject & {
  internalStream?: (type: 'uint8array') => JSZipStreamHelper;
  _data?: { uncompressedSize?: number };
};

/**
 * Read a JSZip entry as UTF-8 text while enforcing per-file and cumulative
 * uncompressed byte limits against the actual decompressed stream (not just
 * header metadata, which malicious archives can spoof).
 */
async function readZipEntryTextWithLimit(
  entry: JSZip.JSZipObject,
  maxSingleFileBytes: number,
  budget: UncompressedBudget,
  label: string
): Promise<string> {
  const streamable = entry as StreamableJSZipObject;
  // Fast-fail if declared header size is already over limit; still enforce real byte counts below.
  const declaredSize = streamable._data?.uncompressedSize;
  if (typeof declaredSize === 'number' && Number.isFinite(declaredSize) && declaredSize > 0) {
    if (declaredSize > maxSingleFileBytes) {
      throw new UfoImportLimitError(
        `UFO内のファイルが大きすぎます (${label}: 上限 ${Math.round(maxSingleFileBytes / 1024 / 1024)}MB)`
      );
    }
    if (budget.used + declaredSize > budget.maxTotal) {
      throw new UfoImportLimitError(
        `UFOの展開合計サイズが上限 (${Math.round(budget.maxTotal / 1024 / 1024)}MB) を超えています`
      );
    }
  }

  if (typeof streamable.internalStream !== 'function') {
    const bytes = await entry.async('uint8array');
    const size = bytes.byteLength;
    budget.used += size;
    if (size > maxSingleFileBytes) {
      throw new UfoImportLimitError(
        `UFO内のファイルが大きすぎます (${label}: 上限 ${Math.round(maxSingleFileBytes / 1024 / 1024)}MB)`
      );
    }
    if (budget.used > budget.maxTotal) {
      throw new UfoImportLimitError(
        `UFOの展開合計サイズが上限 (${Math.round(budget.maxTotal / 1024 / 1024)}MB) を超えています`
      );
    }
    return utf8Decoder.decode(bytes);
  }

  const stream = streamable.internalStream('uint8array');
  const chunks = await new Promise<Uint8Array[]>((resolve, reject) => {
    const collected: Uint8Array[] = [];
    let entryBytes = 0;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      try {
        stream.pause();
      } catch {
        // Ignore pause errors on already-closed streams
      }
      reject(err);
    };

    stream
      .on('data', (chunk: Uint8Array) => {
        if (settled) return;
        const size = chunk.byteLength;
        entryBytes += size;
        budget.used += size;
        if (entryBytes > maxSingleFileBytes) {
          fail(
            new UfoImportLimitError(
              `UFO内のファイルが大きすぎます (${label}: 上限 ${Math.round(maxSingleFileBytes / 1024 / 1024)}MB)`
            )
          );
          return;
        }
        if (budget.used > budget.maxTotal) {
          fail(
            new UfoImportLimitError(
              `UFOの展開合計サイズが上限 (${Math.round(budget.maxTotal / 1024 / 1024)}MB) を超えています`
            )
          );
          return;
        }
        collected.push(chunk);
      })
      .on('error', (err: unknown) => {
        fail(err instanceof Error ? err : new Error(String(err)));
      })
      .on('end', () => {
        if (settled) return;
        settled = true;
        resolve(collected);
      })
      .resume();
  });

  let totalLength = 0;
  for (const c of chunks) totalLength += c.byteLength;
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return utf8Decoder.decode(merged);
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
