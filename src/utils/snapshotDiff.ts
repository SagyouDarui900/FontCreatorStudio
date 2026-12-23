import { FontProject, GlyphData, PathContour } from '../types';

export type GlyphDiffKind = 'added' | 'removed' | 'modified';

export interface GlyphDiffEntry {
  unicode: number;
  char: string;
  kind: GlyphDiffKind;
  changedFields: string[];
  baseNodeCount: number;
  targetNodeCount: number;
  baseAdvanceWidth: number;
  targetAdvanceWidth: number;
  baseGlyph?: GlyphData;
  targetGlyph?: GlyphData;
}

export interface ProjectDiffResult {
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  entries: GlyphDiffEntry[];
  metadataChangedFields: string[];
}

function countContourNodes(contours?: PathContour[]): number {
  if (!contours) return 0;
  let total = 0;
  for (const c of contours) {
    total += c.nodes?.length ?? 0;
  }
  return total;
}

function serializeContoursSignature(contours?: PathContour[]): string {
  if (!contours || contours.length === 0) return '';
  return contours
    .map((c) => {
      const nodes = (c.nodes || [])
        .map((n) => {
          const hi = n.handleIn
            ? `${Math.round(n.handleIn.x * 10)},${Math.round(n.handleIn.y * 10)}`
            : '';
          const ho = n.handleOut
            ? `${Math.round(n.handleOut.x * 10)},${Math.round(n.handleOut.y * 10)}`
            : '';
          return `${Math.round(n.x * 10)},${Math.round(n.y * 10)},${n.type || 'corner'},${hi},${ho}`;
        })
        .join(';');
      return `${c.closed ? 1 : 0}:${nodes}`;
    })
    .join('|');
}

function isMeaningfulGlyph(g?: GlyphData): boolean {
  if (!g) return false;
  if ((g.contours?.length ?? 0) > 0) return true;
  if (g.notes?.trim()) return true;
  if (g.status && g.status !== 'todo') return true;
  if (g.colorLabel) return true;
  if (g.locked) return true;
  if ((g.anchors?.length ?? 0) > 0) return true;
  return false;
}

/**
 * Compare two FontProjects (`base` -> `target`) and return glyph-level and metadata diffs.
 */
export function diffFontProjects(
  base: FontProject,
  target: FontProject
): ProjectDiffResult {
  const defaultUpmBase = base.metadata?.unitsPerEm || 1000;
  const defaultUpmTarget = target.metadata?.unitsPerEm || 1000;

  const unicodeSet = new Set<number>();
  for (const k of Object.keys(base.glyphs || {})) {
    const u = Number(k);
    if (Number.isFinite(u)) unicodeSet.add(u);
  }
  for (const k of Object.keys(target.glyphs || {})) {
    const u = Number(k);
    if (Number.isFinite(u)) unicodeSet.add(u);
  }

  const entries: GlyphDiffEntry[] = [];
  let addedCount = 0;
  let removedCount = 0;
  let modifiedCount = 0;

  const sortedUnicodes = Array.from(unicodeSet).sort((a, b) => a - b);

  for (const unicode of sortedUnicodes) {
    const b = base.glyphs?.[unicode];
    const t = target.glyphs?.[unicode];
    const hasB = isMeaningfulGlyph(b);
    const hasT = isMeaningfulGlyph(t);
    if (!hasB && !hasT) continue;

    const char = t?.char || b?.char || String.fromCodePoint(unicode);
    const baseNodeCount = countContourNodes(b?.contours);
    const targetNodeCount = countContourNodes(t?.contours);
    const baseAdvanceWidth = b?.advanceWidth ?? defaultUpmBase;
    const targetAdvanceWidth = t?.advanceWidth ?? defaultUpmTarget;

    if (!hasB && hasT) {
      addedCount++;
      entries.push({
        unicode,
        char,
        kind: 'added',
        changedFields: ['新規追加'],
        baseNodeCount: 0,
        targetNodeCount,
        baseAdvanceWidth,
        targetAdvanceWidth,
        targetGlyph: t,
      });
      continue;
    }

    if (hasB && !hasT) {
      removedCount++;
      entries.push({
        unicode,
        char,
        kind: 'removed',
        changedFields: ['削除'],
        baseNodeCount,
        targetNodeCount: 0,
        baseAdvanceWidth,
        targetAdvanceWidth,
        baseGlyph: b,
      });
      continue;
    }

    const changedFields: string[] = [];
    if (serializeContoursSignature(b?.contours) !== serializeContoursSignature(t?.contours)) {
      changedFields.push('輪郭');
    }
    if (baseAdvanceWidth !== targetAdvanceWidth) {
      changedFields.push('送り幅');
    }
    if ((b?.lsb ?? 0) !== (t?.lsb ?? 0)) {
      changedFields.push('LSB');
    }
    if (
      b?.vertAdvanceHeight !== t?.vertAdvanceHeight ||
      b?.vertTopSideBearing !== t?.vertTopSideBearing ||
      b?.vertOriginY !== t?.vertOriginY
    ) {
      changedFields.push('縦書き');
    }
    if ((b?.status ?? undefined) !== (t?.status ?? undefined)) {
      changedFields.push('進捗');
    }
    if ((b?.colorLabel ?? undefined) !== (t?.colorLabel ?? undefined)) {
      changedFields.push('ラベル');
    }
    if ((b?.notes ?? '') !== (t?.notes ?? '')) {
      changedFields.push('メモ');
    }
    if (JSON.stringify(b?.tags ?? []) !== JSON.stringify(t?.tags ?? [])) {
      changedFields.push('タグ');
    }
    if (Boolean(b?.locked) !== Boolean(t?.locked)) {
      changedFields.push('ロック');
    }
    if (JSON.stringify(b?.anchors ?? []) !== JSON.stringify(t?.anchors ?? [])) {
      changedFields.push('アンカー');
    }
    if ((b?.componentRefs?.length ?? 0) !== (t?.componentRefs?.length ?? 0)) {
      changedFields.push('部品リンク');
    }

    if (changedFields.length > 0) {
      modifiedCount++;
      entries.push({
        unicode,
        char,
        kind: 'modified',
        changedFields,
        baseNodeCount,
        targetNodeCount,
        baseAdvanceWidth,
        targetAdvanceWidth,
        baseGlyph: b,
        targetGlyph: t,
      });
    }
  }

  const metadataChangedFields: string[] = [];
  const bm = base.metadata;
  const tm = target.metadata;
  if (bm?.familyName !== tm?.familyName) metadataChangedFields.push('フォント名');
  if (bm?.styleName !== tm?.styleName) metadataChangedFields.push('スタイル');
  if (bm?.version !== tm?.version) metadataChangedFields.push('バージョン');
  if (bm?.unitsPerEm !== tm?.unitsPerEm) metadataChangedFields.push('UPM');
  if (bm?.ascender !== tm?.ascender || bm?.descender !== tm?.descender) {
    metadataChangedFields.push('メトリクス');
  }
  if (bm?.copyright !== tm?.copyright || bm?.license !== tm?.license) {
    metadataChangedFields.push('権利情報');
  }

  return {
    addedCount,
    removedCount,
    modifiedCount,
    entries,
    metadataChangedFields,
  };
}
