export interface VariableAxisSpec {
  tag: 'wght' | 'wdth' | 'opsz' | 'slnt' | 'ital';
  minValue: number;
  defaultValue: number;
  maxValue: number;
  axisNameID?: number;
  flags?: number;
}

export interface VariableInstanceSpec {
  subfamilyNameID: number;
  coordinates: number[];
  flags?: number;
}

export interface GvarGlyphDelta {
  glyphIndex: number;
  dx: number[];
  dy: number[];
}

export function toFixed1616(val: number): number {
  return Math.round(val * 65536);
}

export function toF2Dot14(val: number): number {
  const clamped = Math.max(-2, Math.min(1.99993896484375, val));
  return Math.round(clamped * 16384);
}

export function writeTag(view: DataView, offset: number, tag: string): void {
  const padded = (tag + '    ').slice(0, 4);
  for (let i = 0; i < 4; i++) {
    view.setUint8(offset + i, padded.charCodeAt(i) & 0x7f);
  }
}

/**
 * Build OpenType `fvar` (Font Variations) table v1.0.
 */
export function buildFvarTableBytes(
  axes: VariableAxisSpec[],
  instances: VariableInstanceSpec[]
): Uint8Array {
  const axisCount = axes.length;
  const axisSize = 20;
  const instanceSize = 4 + axisCount * 4;
  const headerSize = 16;
  const totalSize = headerSize + axisCount * axisSize + instances.length * instanceSize;

  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  view.setUint16(0, 1, false); // majorVersion
  view.setUint16(2, 0, false); // minorVersion
  view.setUint16(4, headerSize, false); // axesArrayOffset
  view.setUint16(6, 2, false); // reserved = 2
  view.setUint16(8, axisCount, false);
  view.setUint16(10, axisSize, false);
  view.setUint16(12, instances.length, false);
  view.setUint16(14, instanceSize, false);

  let offset = headerSize;
  for (const axis of axes) {
    writeTag(view, offset, axis.tag);
    view.setInt32(offset + 4, toFixed1616(axis.minValue), false);
    view.setInt32(offset + 8, toFixed1616(axis.defaultValue), false);
    view.setInt32(offset + 12, toFixed1616(axis.maxValue), false);
    view.setUint16(offset + 16, axis.flags ?? 0, false);
    view.setUint16(offset + 18, axis.axisNameID ?? 256, false);
    offset += axisSize;
  }

  for (const inst of instances) {
    view.setUint16(offset, inst.subfamilyNameID, false);
    view.setUint16(offset + 2, inst.flags ?? 0, false);
    for (let i = 0; i < axisCount; i++) {
      view.setInt32(offset + 4 + i * 4, toFixed1616(inst.coordinates[i] ?? 0), false);
    }
    offset += instanceSize;
  }

  return out;
}

/**
 * Build OpenType `STAT` (Style Attributes) table v1.2 for weight design axis & instances.
 */
export function buildStatTableBytes(
  axis: VariableAxisSpec,
  values: Array<{ value: number; nameID: number; elidable?: boolean }>
): Uint8Array {
  const headerSize = 20;
  const axisRecordSize = 8;
  const designAxesOffset = headerSize;
  const offsetToAxisValueOffsets = designAxesOffset + axisRecordSize;
  const axisValueOffsetsBytes = values.length * 2;
  const axisValueFormat1Size = 12;
  const totalSize = offsetToAxisValueOffsets + axisValueOffsetsBytes + values.length * axisValueFormat1Size;

  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  view.setUint16(0, 1, false); // majorVersion
  view.setUint16(2, 2, false); // minorVersion = 2 (OpenType 1.8.4+)
  view.setUint16(4, axisRecordSize, false);
  view.setUint16(6, 1, false); // designAxisCount = 1
  view.setUint32(8, designAxesOffset, false);
  view.setUint16(12, values.length, false); // axisValueCount
  view.setUint32(14, values.length > 0 ? offsetToAxisValueOffsets : 0, false);
  view.setUint16(18, 2, false); // elidedFallbackNameID = Regular (2)

  writeTag(view, designAxesOffset, axis.tag);
  view.setUint16(designAxesOffset + 4, axis.axisNameID ?? 256, false);
  view.setUint16(designAxesOffset + 6, 0, false); // axisOrdering = 0

  let tableCursor = axisValueOffsetsBytes;
  for (let i = 0; i < values.length; i++) {
    view.setUint16(offsetToAxisValueOffsets + i * 2, tableCursor, false);
    const absOff = offsetToAxisValueOffsets + tableCursor;
    view.setUint16(absOff, 1, false); // format 1
    view.setUint16(absOff + 2, 0, false); // axisIndex 0
    view.setUint16(absOff + 4, values[i].elidable ? 0x0002 : 0x0000, false);
    view.setUint16(absOff + 6, values[i].nameID, false);
    view.setInt32(absOff + 8, toFixed1616(values[i].value), false);
    tableCursor += axisValueFormat1Size;
  }

  return out;
}

/**
 * Build OpenType `STAT` table v1.2 for arbitrary number of design axes and value records.
 */
export function buildMultiAxisStatTableBytes(
  axes: VariableAxisSpec[],
  values: Array<{ axisIndex: number; value: number; nameID: number; elidable?: boolean }>
): Uint8Array {
  const headerSize = 20;
  const axisRecordSize = 8;
  const designAxesOffset = headerSize;
  const axisValueOffsetsArrayStart = designAxesOffset + axes.length * axisRecordSize;
  const axisValueOffsetsBytes = values.length * 2;
  const axisValueFormat1Size = 12;
  const totalSize =
    axisValueOffsetsArrayStart + axisValueOffsetsBytes + values.length * axisValueFormat1Size;

  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  view.setUint16(0, 1, false); // majorVersion
  view.setUint16(2, 2, false); // minorVersion = 2
  view.setUint16(4, axisRecordSize, false);
  view.setUint16(6, axes.length, false);
  view.setUint32(8, designAxesOffset, false);
  view.setUint16(12, values.length, false);
  view.setUint32(14, values.length > 0 ? axisValueOffsetsArrayStart : 0, false);
  view.setUint16(18, 2, false); // elidedFallbackNameID = Regular

  for (let i = 0; i < axes.length; i++) {
    const recOff = designAxesOffset + i * axisRecordSize;
    writeTag(view, recOff, axes[i].tag);
    view.setUint16(recOff + 4, axes[i].axisNameID ?? 256 + i, false);
    view.setUint16(recOff + 6, i, false); // axisOrdering
  }

  let tableCursor = axisValueOffsetsBytes;
  for (let i = 0; i < values.length; i++) {
    view.setUint16(axisValueOffsetsArrayStart + i * 2, tableCursor, false);
    const absOff = axisValueOffsetsArrayStart + tableCursor;
    view.setUint16(absOff, 1, false); // format 1
    view.setUint16(absOff + 2, values[i].axisIndex, false);
    view.setUint16(absOff + 4, values[i].elidable ? 0x0002 : 0x0000, false);
    view.setUint16(absOff + 6, values[i].nameID, false);
    view.setInt32(absOff + 8, toFixed1616(values[i].value), false);
    tableCursor += axisValueFormat1Size;
  }

  return out;
}
