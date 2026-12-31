import type { CharacterListItem } from './characterListData';

/**
 * Lightweight virtualization for the character list.
 *
 * The radical group holds 10,050 characters; rendering them all puts
 * 10,050 cells in the DOM. Instead the list is laid out as rows (one
 * header row per radical section plus fixed-height grid rows) and only
 * the rows intersecting the viewport — plus a few overscan rows above
 * and below — are mounted. Row geometry is computed from the measured
 * list width, so it must match the rendered CSS exactly:
 * - cells are square with a 36px minimum width and a 4px gap
 *   (the same `minmax(36px, 1fr)` / `gap-1` as the non-virtualized grid),
 * - a section header is a fixed 28px (`h-7`) row,
 * - sections are separated by a 12px gap (`mb-3`).
 * When the container cannot be measured (width or height is 0, e.g. in
 * jsdom or while hidden) virtualization is off and the whole list is
 * rendered, so the list stays usable without a measurable layout.
 */
export const CHARACTER_LIST_CELL_MIN_WIDTH = 36;
export const CHARACTER_LIST_HENTAIGANA_CELL_MIN_WIDTH = 48;
export const CHARACTER_LIST_GRID_GAP = 4;
export const CHARACTER_LIST_LIST_PADDING = 8;
export const CHARACTER_LIST_SECTION_HEADER_HEIGHT = 28;
export const CHARACTER_LIST_SECTION_GAP = 12;
export const CHARACTER_LIST_OVERSCAN_ROWS = 2;

export interface VirtualListSection {
  id: string;
  header: { char: string; name: string; strokes: number; count: number } | null;
  chars: CharacterListItem[];
}

export type VirtualRow =
  | {
      kind: 'header';
      sectionId: string;
      sectionIndex: number;
      top: number;
      height: number;
    }
  | {
      kind: 'cells';
      sectionId: string;
      sectionIndex: number;
      start: number;
      count: number;
      top: number;
      height: number;
    };

export interface VirtualLayout {
  rows: VirtualRow[];
  totalHeight: number;
  columns: number;
  cellWidth: number;
}

/**
 * Lay out sections as rows for the given available grid width
 * (the list width minus the 8px side insets). `totalHeight` excludes
 * the outer 8px top/bottom padding, which the caller adds.
 */
export function computeVirtualLayout(
  sections: VirtualListSection[],
  innerWidth: number,
  minCellWidth: number = CHARACTER_LIST_CELL_MIN_WIDTH
): VirtualLayout {
  const columns = Math.max(
    1,
    Math.floor(
      (innerWidth + CHARACTER_LIST_GRID_GAP) /
        (minCellWidth + CHARACTER_LIST_GRID_GAP)
    )
  );
  const cellWidth =
    (innerWidth - (columns - 1) * CHARACTER_LIST_GRID_GAP) / columns;
  const rowPitch = cellWidth + CHARACTER_LIST_GRID_GAP;
  const rows: VirtualRow[] = [];
  let top = 0;
  sections.forEach((section, sectionIndex) => {
    if (section.header) {
      rows.push({
        kind: 'header',
        sectionId: section.id,
        sectionIndex,
        top,
        height: CHARACTER_LIST_SECTION_HEADER_HEIGHT,
      });
      top += CHARACTER_LIST_SECTION_HEADER_HEIGHT;
    }
    const rowCount = Math.ceil(section.chars.length / columns);
    for (let r = 0; r < rowCount; r++) {
      const start = r * columns;
      rows.push({
        kind: 'cells',
        sectionId: section.id,
        sectionIndex,
        start,
        count: Math.min(columns, section.chars.length - start),
        top,
        height: cellWidth,
      });
      top += rowPitch;
    }
    // The last grid row has no trailing gap; the section gap follows.
    if (rowCount > 0) top -= CHARACTER_LIST_GRID_GAP;
    top += CHARACTER_LIST_SECTION_GAP;
  });
  return { rows, totalHeight: top, columns, cellWidth };
}

/** Half-open row range [start, end) covering the viewport plus overscan. */
export function getVisibleRowRange(
  rows: VirtualRow[],
  scrollTop: number,
  viewportHeight: number,
  overscanRows: number = CHARACTER_LIST_OVERSCAN_ROWS
): { start: number; end: number } {
  if (rows.length === 0) return { start: 0, end: 0 };
  const viewTop = scrollTop;
  const viewBottom = scrollTop + viewportHeight;
  let first = rows.length - 1;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].top + rows[i].height > viewTop) {
      first = i;
      break;
    }
  }
  let last = first;
  for (let i = first; i < rows.length; i++) {
    if (rows[i].top >= viewBottom) break;
    last = i;
  }
  return {
    start: Math.max(0, first - overscanRows),
    end: Math.min(rows.length, last + 1 + overscanRows),
  };
}

/** Top offset of a section header within the laid-out list, if present. */
export function getSectionScrollOffset(
  rows: VirtualRow[],
  sectionId: string
): number | undefined {
  for (const row of rows) {
    if (row.kind === 'header' && row.sectionId === sectionId) return row.top;
  }
  return undefined;
}
