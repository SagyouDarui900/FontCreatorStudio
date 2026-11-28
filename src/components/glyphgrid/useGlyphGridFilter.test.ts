import { describe, expect, it } from 'vitest';
import { buildCategoryGroups, buildQuickCategoryTabs } from './useGlyphGridFilter';

// M27: the ligature category is selectable in the creation grid.
describe('creation grid categories (M27)', () => {
  it('includes the ligature category in the category groups', () => {
    const groups = buildCategoryGroups(0);
    const latinSymbols = groups.find((g) => g.groupName === '英数・記号')!;
    const ligature = latinSymbols.items.find((item) => item.id === 'ligature_forms');
    expect(ligature).toEqual({ id: 'ligature_forms', name: '合字・リガチャー', count: '6字' });
  });

  it('includes the ligature tab in the quick category tabs', () => {
    const tabs = buildQuickCategoryTabs(0);
    expect(tabs).toContainEqual({ id: 'ligature_forms', label: '合字' });
  });
});
