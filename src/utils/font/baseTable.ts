/**
 * OpenType `BASE` (Baseline) table v1.0 builder.
 *
 * Provides horizontal and vertical baseline coordinates (`icfb`, `icft`, `ideo`, `romn`)
 * across `DFLT`, `hani`, `kana`, and `latn` scripts so CJK and Latin glyphs align
 * cleanly in mixed-script typesetting (InDesign, Illustrator, browsers).
 */

export interface BaseTableParams {
  unitsPerEm: number;
  ascender: number;
  descender: number;
  /** Ideographic character face bottom (Horizontal Axis). Optional override. */
  horizIcfb?: number;
  /** Ideographic character face top (Horizontal Axis). Optional override. */
  horizIcft?: number;
  /** Whether to emit the vertical axis (`vertAxis`). Default true. */
  includeVerticalAxis?: boolean;
}

export interface ParsedBaseTableSummary {
  version: number;
  horizTags: string[];
  horizScripts: Array<{ tag: string; defaultTag: string; coords: Record<string, number> }>;
  vertTags: string[];
  vertScripts: Array<{ tag: string; defaultTag: string; coords: Record<string, number> }>;
}

function clampInt16(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(-32768, Math.min(32767, Math.round(v)));
}

class BaseWriter {
  private buf: number[] = [];

  get length(): number {
    return this.buf.length;
  }

  u16(val: number): void {
    const v = Math.round(val) & 0xffff;
    this.buf.push((v >> 8) & 0xff, v & 0xff);
  }

  i16(val: number): void {
    this.u16(clampInt16(val) & 0xffff);
  }

  u32(val: number): void {
    const v = val >>> 0;
    this.buf.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
  }

  tag(t: string): void {
    const s = (t + '    ').slice(0, 4);
    for (let i = 0; i < 4; i++) {
      this.buf.push(s.charCodeAt(i) & 0x7f);
    }
  }

  patchU16(at: number, val: number): void {
    const v = Math.round(val) & 0xffff;
    this.buf[at] = (v >> 8) & 0xff;
    this.buf[at + 1] = v & 0xff;
  }

  toBytes(): Uint8Array {
    return new Uint8Array(this.buf);
  }
}

interface AxisSpec {
  tags: string[]; // must be sorted alphabetically
  scripts: Array<{
    tag: string; // must be sorted alphabetically
    defaultTag: string;
    coords: number[]; // matches `tags`
  }>;
}

function writeAxisTable(writer: BaseWriter, axis: AxisSpec): void {
  const axisStart = writer.length;
  const tagListSlot = writer.length;
  writer.u16(0); // baseTagListOffset
  const scriptListSlot = writer.length;
  writer.u16(0); // baseScriptListOffset

  // BaseTagList
  const tagListStart = writer.length;
  writer.patchU16(tagListSlot, tagListStart - axisStart);
  writer.u16(axis.tags.length);
  for (const t of axis.tags) {
    writer.tag(t);
  }

  // BaseScriptList
  const scriptListStart = writer.length;
  writer.patchU16(scriptListSlot, scriptListStart - axisStart);
  writer.u16(axis.scripts.length);
  const scriptOffsetSlots: number[] = [];
  for (const s of axis.scripts) {
    writer.tag(s.tag);
    scriptOffsetSlots.push(writer.length);
    writer.u16(0);
  }

  // BaseScript + BaseValues + BaseCoord tables
  for (let i = 0; i < axis.scripts.length; i++) {
    const s = axis.scripts[i];
    const baseScriptStart = writer.length;
    writer.patchU16(scriptOffsetSlots[i], baseScriptStart - scriptListStart);

    const baseValuesOffsetSlot = writer.length;
    writer.u16(0); // baseValuesOffset
    writer.u16(0); // defaultMinMaxOffset
    writer.u16(0); // baseLangSysCount

    const baseValuesStart = writer.length;
    writer.patchU16(baseValuesOffsetSlot, baseValuesStart - baseScriptStart);
    const defaultIdx = Math.max(0, axis.tags.indexOf(s.defaultTag));
    writer.u16(defaultIdx);
    writer.u16(axis.tags.length);
    const coordSlots: number[] = [];
    for (let c = 0; c < axis.tags.length; c++) {
      coordSlots.push(writer.length);
      writer.u16(0);
    }

    for (let c = 0; c < axis.tags.length; c++) {
      const coordStart = writer.length;
      writer.patchU16(coordSlots[c], coordStart - baseValuesStart);
      writer.u16(1); // BaseCoordFormat = 1
      writer.i16(s.coords[c] ?? 0);
    }
  }
}

/**
 * Build OpenType `BASE` table v1.0 bytes.
 */
export function buildBaseTableBytes(params: BaseTableParams): Uint8Array {
  const upm =
    typeof params.unitsPerEm === 'number' && Number.isFinite(params.unitsPerEm) && params.unitsPerEm > 0
      ? Math.round(params.unitsPerEm)
      : 1000;
  const ascender =
    typeof params.ascender === 'number' && Number.isFinite(params.ascender)
      ? Math.round(params.ascender)
      : Math.round(upm * 0.8);
  const descender =
    typeof params.descender === 'number' && Number.isFinite(params.descender)
      ? Math.round(params.descender)
      : Math.round(upm * -0.2);

  // Ideographic em-box spans descender..ascender (or upm = ascender - descender).
  const ideoBottom = descender;
  const icfMargin = Math.round(upm * 0.06);
  const icfb =
    typeof params.horizIcfb === 'number' && Number.isFinite(params.horizIcfb)
      ? Math.round(params.horizIcfb)
      : ideoBottom + icfMargin;
  const icft =
    typeof params.horizIcft === 'number' && Number.isFinite(params.horizIcft)
      ? Math.round(params.horizIcft)
      : ascender - icfMargin;
  const romn = 0;

  // Alphabetical tag order required by OpenType spec: 'icfb', 'icft', 'ideo', 'romn'
  const tags = ['icfb', 'icft', 'ideo', 'romn'];
  const horizCoords = [icfb, icft, ideoBottom, romn];

  const horizAxis: AxisSpec = {
    tags,
    scripts: [
      { tag: 'DFLT', defaultTag: 'ideo', coords: horizCoords },
      { tag: 'hani', defaultTag: 'ideo', coords: horizCoords },
      { tag: 'kana', defaultTag: 'ideo', coords: horizCoords },
      { tag: 'latn', defaultTag: 'romn', coords: horizCoords },
    ],
  };

  const includeVert = params.includeVerticalAxis !== false;
  // Vertical axis X-coordinates measured from left edge of vertical em-box (0..upm):
  // vertIdeo = 0 (bottom of horizontal em-box = descender), so horizontal romn = 0 maps to (-descender).
  const vertIdeo = 0;
  const vertIcfb = icfMargin;
  const vertIcft = upm - icfMargin;
  const vertRomn = Math.max(0, Math.min(upm, Math.round(-descender)));
  const vertCoords = [vertIcfb, vertIcft, vertIdeo, vertRomn];

  const vertAxis: AxisSpec = {
    tags,
    scripts: [
      { tag: 'DFLT', defaultTag: 'ideo', coords: vertCoords },
      { tag: 'hani', defaultTag: 'ideo', coords: vertCoords },
      { tag: 'kana', defaultTag: 'ideo', coords: vertCoords },
      { tag: 'latn', defaultTag: 'romn', coords: vertCoords },
    ],
  };

  const writer = new BaseWriter();
  writer.u32(0x00010000); // majorVersion = 1, minorVersion = 0
  const horizSlot = writer.length;
  writer.u16(0);
  const vertSlot = writer.length;
  writer.u16(0);

  writer.patchU16(horizSlot, writer.length);
  writeAxisTable(writer, horizAxis);

  if (includeVert) {
    writer.patchU16(vertSlot, writer.length);
    writeAxisTable(writer, vertAxis);
  }

  return writer.toBytes();
}

/**
 * Parse an OpenType `BASE` table buffer into a readable summary (primarily for verification & tests).
 */
export function parseBaseTableBytes(bytes: Uint8Array): ParsedBaseTableSummary | null {
  if (!bytes || bytes.length < 8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint32(0, false);
  const horizOffset = view.getUint16(4, false);
  const vertOffset = view.getUint16(6, false);

  const readTag = (off: number): string =>
    String.fromCharCode(
      bytes[off] ?? 32,
      bytes[off + 1] ?? 32,
      bytes[off + 2] ?? 32,
      bytes[off + 3] ?? 32
    );

  const readAxis = (axisOffset: number) => {
    if (!axisOffset || axisOffset + 4 > bytes.length) {
      return { tags: [] as string[], scripts: [] as ParsedBaseTableSummary['horizScripts'] };
    }
    const tagListOffset = axisOffset + view.getUint16(axisOffset, false);
    const scriptListOffset = axisOffset + view.getUint16(axisOffset + 2, false);
    const tagCount = view.getUint16(tagListOffset, false);
    const tags: string[] = [];
    for (let i = 0; i < tagCount; i++) {
      tags.push(readTag(tagListOffset + 2 + i * 4));
    }

    const scriptCount = view.getUint16(scriptListOffset, false);
    const scripts: ParsedBaseTableSummary['horizScripts'] = [];
    for (let i = 0; i < scriptCount; i++) {
      const recOff = scriptListOffset + 2 + i * 6;
      const scriptTag = readTag(recOff);
      const baseScriptOff = scriptListOffset + view.getUint16(recOff + 4, false);
      const baseValuesOff = baseScriptOff + view.getUint16(baseScriptOff, false);
      const defIdx = view.getUint16(baseValuesOff, false);
      const coordCount = view.getUint16(baseValuesOff + 2, false);
      const coords: Record<string, number> = {};
      for (let c = 0; c < coordCount && c < tags.length; c++) {
        const coordOff = baseValuesOff + view.getUint16(baseValuesOff + 4 + c * 2, false);
        coords[tags[c]] = view.getInt16(coordOff + 2, false);
      }
      scripts.push({
        tag: scriptTag,
        defaultTag: tags[defIdx] ?? '',
        coords,
      });
    }
    return { tags, scripts };
  };

  const horiz = readAxis(horizOffset);
  const vert = readAxis(vertOffset);
  return {
    version,
    horizTags: horiz.tags,
    horizScripts: horiz.scripts,
    vertTags: vert.tags,
    vertScripts: vert.scripts,
  };
}
