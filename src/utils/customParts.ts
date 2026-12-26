import { PathContour } from '../types';

/**
 * マイパーツの名前・輪郭に関する共有ヘルパー。
 * ドロワー、キャンバス、radicalStudio の全経路で同じ方針を使う。
 */

/**
 * 既存名と重複しないパーツ名を返す。
 * baseName が未使用ならそのまま返し、使用済みなら末尾に " 2"、" 3"、…を
 * 付けて未使用の番号を返す。baseName が空の場合は「新規パーツ」を基準にする。
 */
export function makeUniquePartName(baseName: string, existingNames: readonly string[]): string {
  const base = baseName.trim() || '新規パーツ';
  const taken = new Set(existingNames);
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`)) {
    n += 1;
  }
  return `${base} ${n}`;
}

/**
 * Fast, type-safe deep clone for PathContour[] without JSON serialization overhead.
 */
export function cloneContours(contours: readonly PathContour[] | undefined | null): PathContour[] {
  if (!contours || contours.length === 0) return [];
  return contours.map((c) => {
    const cloned: PathContour = {
      id: c.id,
      closed: c.closed,
      nodes: (c.nodes || []).map((n) => ({
        id: n.id,
        x: n.x,
        y: n.y,
        type: n.type,
        handleIn: n.handleIn ? { x: n.handleIn.x, y: n.handleIn.y } : n.handleIn === null ? null : undefined,
        handleOut: n.handleOut ? { x: n.handleOut.x, y: n.handleOut.y } : n.handleOut === null ? null : undefined,
      })),
    };
    if (c.spiroMeta) {
      cloned.spiroMeta = {
        enabled: c.spiroMeta.enabled,
        points: c.spiroMeta.points.map((pt) => ({ ...pt })),
      };
    }
    return cloned;
  });
}
