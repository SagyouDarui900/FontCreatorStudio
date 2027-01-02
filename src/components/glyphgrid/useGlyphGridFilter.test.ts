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

  it('includes 記号1 through 記号4 in category groups and quick tabs', () => {
    const groups = buildCategoryGroups(0);
    const latinSymbols = groups.find((g) => g.groupName === '英数・記号')!;
    expect(latinSymbols.items.map((item) => item.id)).toEqual(
      expect.arrayContaining(['symbols', 'symbols_2', 'symbols_3', 'symbols_4'])
    );
    const tabs = buildQuickCategoryTabs(0);
    expect(tabs).toContainEqual({ id: 'symbols', label: '記号1' });
    expect(tabs).toContainEqual({ id: 'symbols_2', label: '記号2' });
    expect(tabs).toContainEqual({ id: 'symbols_3', label: '記号3' });
    expect(tabs).toContainEqual({ id: 'symbols_4', label: '記号4' });
  });

  it('includes hentaigana and jinmeiyo in category groups and quick tabs', () => {
    const groups = buildCategoryGroups(0);
    const kana = groups.find((g) => g.groupName === 'かな')!;
    const kanji = groups.find((g) => g.groupName === '常用・JIS水準漢字')!;
    expect(kana.items.map((item) => item.id)).toContain('hentaigana');
    expect(kanji.items.map((item) => item.id)).toContain('jinmeiyo');
    const tabs = buildQuickCategoryTabs(0);
    expect(tabs).toContainEqual({ id: 'hentaigana', label: '変体仮名' });
    expect(tabs).toContainEqual({ id: 'jinmeiyo', label: '人名用' });
  });

  it('includes latin_extended, kyoiku, and compat_variants in category groups and quick tabs', () => {
    const groups = buildCategoryGroups(0);
    const latinSymbols = groups.find((g) => g.groupName === '英数・記号')!;
    const kyoikuGroup = groups.find((g) => g.groupName === '小学校配当漢字 (教育漢字)')!;
    const kanjiGroup = groups.find((g) => g.groupName === '常用・JIS水準漢字')!;

    expect(latinSymbols.items).toContainEqual({
      id: 'latin_extended',
      name: '拡張ラテン (欧文アクセント)',
      count: '190字',
    });
    expect(kyoikuGroup.items).toContainEqual({
      id: 'kyoiku',
      name: '教育漢字 (小1〜小6 全字)',
      count: '1,026字',
    });
    expect(kanjiGroup.items).toContainEqual({
      id: 'compat_variants',
      name: '実務異体字・CJK互換漢字',
      count: '141字',
    });

    const tabs = buildQuickCategoryTabs(0);
    expect(tabs).toContainEqual({ id: 'latin_extended', label: '拡張ラテン' });
    expect(tabs).toContainEqual({ id: 'kyoiku', label: '教育' });
    expect(tabs).toContainEqual({ id: 'compat_variants', label: '異体字' });
  });
});
