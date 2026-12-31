import { BezierNode, GlyphData, PathContour } from '../../types';
import { generateId } from '../path/id';
import { UfoImportLimitError } from './ufoZipReader';

export function escapeXml(text: string): string {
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

export function glyphFileNameForUfo(glyphName: string): string {
  // UFO v3 filename rule: append underscore after uppercase letters to stay case-insensitive safe
  let out = '';
  for (const ch of glyphName) {
    if (ch >= 'A' && ch <= 'Z') out += `${ch}_`;
    else out += ch;
  }
  return `${out}.glif`;
}

export function buildPlistDict(entries: Array<{ key: string; xml: string }>): string {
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
export function buildGlifXml(glyph: GlyphData, glyphName: string, upm: number, ascender: number): string {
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

export type PlistValue =
  | string
  | number
  | boolean
  | PlistValue[]
  | { [key: string]: PlistValue };

export function isPlistDict(v: PlistValue | null | undefined): v is Record<string, PlistValue> {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

export function parsePlistRoot(xml: string): PlistValue | null {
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

export function parsePlistFlatDict(xml: string): Record<string, string | number> {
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

export function parseGlifXml(xml: string, fallbackName: string, upm: number, ascender: number): GlyphData | null {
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
