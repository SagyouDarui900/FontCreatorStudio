import { PathContour } from '../../types';
import { getContoursBoundingBox } from '../../utils/path';
import { AppliedNormalizeAmounts, SizePreset, TargetScope } from './types';

export function getPresetDimensions(preset: Exclude<SizePreset, 'custom'>, unitsPerEm: number) {
  const ratio =
    preset === 'large'
      ? 0.89
      : preset === 'kana'
      ? 0.78
      : preset === 'compact'
      ? 0.74
      : 0.82;
  const size = Math.round(unitsPerEm * ratio);
  return {
    width: size,
    height: size,
    advanceWidth: unitsPerEm,
  };
}

export function fingerprintContours(contours: PathContour[]): string {
  if (!contours || contours.length === 0) return '0';
  const parts: string[] = [String(contours.length)];
  for (let i = 0; i < contours.length; i++) {
    const c = contours[i];
    const nodes = c.nodes || [];
    const n = nodes.length;
    if (n === 0) {
      parts.push(`${c.closed ? 1 : 0}:0`);
      continue;
    }
    const first = nodes[0];
    const mid = nodes[Math.floor(n / 2)];
    const last = nodes[n - 1];
    parts.push(
      `${c.closed ? 1 : 0}:${n}:${Math.round(first.x)},${Math.round(first.y)}:${Math.round(mid.x)},${Math.round(mid.y)}:${Math.round(last.x)},${Math.round(last.y)}`
    );
  }
  const bbox = getContoursBoundingBox(contours);
  parts.push(
    `b:${Math.round(bbox.minX)},${Math.round(bbox.minY)},${Math.round(bbox.width)},${Math.round(bbox.height)}`
  );
  return parts.join('|');
}

export function resolveValidApplied(
  applied: AppliedNormalizeAmounts | undefined,
  sourceContours: PathContour[]
): AppliedNormalizeAmounts | undefined {
  if (!applied) return undefined;
  if (applied.contoursSignature && applied.contoursSignature !== fingerprintContours(sourceContours)) {
    return undefined;
  }
  return applied;
}

export function computeFilteredLsb(contours: PathContour[], fallbackLsb: number): number {
  const bbox = getContoursBoundingBox(contours);
  return bbox.width > 0 || bbox.height > 0 ? Math.max(0, Math.round(bbox.minX)) : fallbackLsb;
}

export function isUnicodeInBatchScope(
  u: number,
  scope: TargetScope,
  selectedUnicode: number
): boolean {
  if (scope === 'all') return true;
  if (scope === 'current') return u === selectedUnicode;
  if (scope === 'hiragana') return u >= 0x3041 && u <= 0x309f;
  if (scope === 'katakana') return (u >= 0x30a0 && u <= 0x30ff) || (u >= 0xff66 && u <= 0xff9f);
  if (scope === 'kanji') {
    return (
      (u >= 0x4e00 && u <= 0x9fff) ||
      (u >= 0x3400 && u <= 0x4dbf) ||
      (u >= 0xf900 && u <= 0xfaff) ||
      (u >= 0x20000 && u <= 0x323af)
    );
  }
  if (scope === 'latin') return (u >= 0x0020 && u <= 0x007e) || (u >= 0x00a0 && u <= 0x024f);
  return false;
}
