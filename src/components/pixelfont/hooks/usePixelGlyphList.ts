import { useMemo } from 'react';
import { FontProject } from '../../../types';
import { UNICODE_CATEGORIES, getCategoryCharList } from '../../../data/unicodeTables';
import { charFromCodePoint } from '../pixelCodePoints';

export interface PixelGlyphListItem {
  unicode: number;
  char: string;
  hasData: boolean;
}

interface UsePixelGlyphListParams {
  project: FontProject;
  activeCategory: string;
  glyphSearchQuery: string;
  currentUnicode: number;
  gridWidth: number;
  gridHeight: number;
  setCurrentUnicode: (u: number) => void;
  onSelectGlyph?: (unicode: number) => void;
  commitCurrentGlyphEdits: () => void;
  loadGlyphPixelGrid: (unicode: number, width: number, height: number) => void;
  setTraceChar: (ch: string) => void;
}

export function usePixelGlyphList({
  project,
  activeCategory,
  glyphSearchQuery,
  currentUnicode,
  gridWidth,
  gridHeight,
  setCurrentUnicode,
  onSelectGlyph,
  commitCurrentGlyphEdits,
  loadGlyphPixelGrid,
  setTraceChar,
}: UsePixelGlyphListParams) {
  const projectGlyphUnicodes = useMemo(() => {
    return Object.keys(project.glyphs)
      .map((k) => parseInt(k, 10))
      .sort((a, b) => a - b);
  }, [project.glyphs]);

  const displayedGlyphList = useMemo(() => {
    let pool: PixelGlyphListItem[] = [];

    if (activeCategory === 'all') {
      pool = projectGlyphUnicodes.map((u) => {
        const g = project.glyphs[u];
        const hasData = Boolean(
          (g?.pixelData && g.pixelData.data.some((d) => d === 1)) || (g?.contours && g.contours.length > 0)
        );
        return {
          unicode: u,
          char: g?.char || (u ? charFromCodePoint(u) : ''),
          hasData,
        };
      });

      if (pool.length === 0) {
        const defaultCat = UNICODE_CATEGORIES.find((c) => c.id === 'hiragana');
        if (defaultCat) {
          pool = getCategoryCharList(defaultCat).map((item) => {
            const g = project.glyphs[item.code];
            const hasData = Boolean(
              (g?.pixelData && g.pixelData.data.some((d) => d === 1)) || (g?.contours && g.contours.length > 0)
            );
            return {
              unicode: item.code,
              char: item.char,
              hasData,
            };
          });
        }
      }
    } else if (activeCategory === 'drawn') {
      pool = projectGlyphUnicodes
        .filter((u) => {
          const g = project.glyphs[u];
          return Boolean(
            (g?.pixelData && g.pixelData.data.some((d) => d === 1)) || (g?.contours && g.contours.length > 0)
          );
        })
        .map((u) => ({
          unicode: u,
          char: project.glyphs[u]?.char || charFromCodePoint(u),
          hasData: true,
        }));
    } else {
      const targetCatId = activeCategory === 'basic_latin' ? 'basic_latin_alnum' : activeCategory;
      const cat = UNICODE_CATEGORIES.find((c) => c.id === targetCatId || c.id === activeCategory);
      if (cat) {
        const charItems = getCategoryCharList(cat);
        pool = charItems.map((item) => {
          const u = item.code;
          const g = project.glyphs[u];
          const hasData = Boolean(
            (g?.pixelData && g.pixelData.data.some((d) => d === 1)) || (g?.contours && g.contours.length > 0)
          );
          return {
            unicode: u,
            char: item.char,
            hasData,
          };
        });
      }
    }

    if (glyphSearchQuery.trim()) {
      const query = glyphSearchQuery.trim().toLowerCase();
      pool = pool.filter((item) => {
        const hex = item.unicode.toString(16).toLowerCase();
        const hexPadded = hex.padStart(4, '0');
        return (
          item.char.toLowerCase().includes(query) ||
          hex.includes(query) ||
          hexPadded.includes(query) ||
          `u+${hex}`.includes(query) ||
          `u+${hexPadded}`.includes(query) ||
          `0x${hex}`.includes(query) ||
          `0x${hexPadded}`.includes(query)
        );
      });
    }

    return pool;
  }, [projectGlyphUnicodes, project.glyphs, activeCategory, glyphSearchQuery]);

  const handleSelectGlyphItem = (unicode: number) => {
    // Save only when the current glyph has unsaved edits. Switching
    // glyphs must not rewrite the stored pixelData or mark the project
    // as a pixel font project.
    commitCurrentGlyphEdits();
    setCurrentUnicode(unicode);
    onSelectGlyph?.(unicode);
    loadGlyphPixelGrid(unicode, gridWidth, gridHeight);
    const g = project.glyphs[unicode];
    const ch = g?.char || (unicode ? charFromCodePoint(unicode) : '');
    if (ch) {
      setTraceChar(ch);
    }
  };

  const handlePrevGlyph = () => {
    const list = displayedGlyphList.length > 0 ? displayedGlyphList.map((i) => i.unicode) : projectGlyphUnicodes;
    const idx = list.indexOf(currentUnicode);
    if (idx > 0) {
      handleSelectGlyphItem(list[idx - 1]);
    } else if (idx === -1 && list.length > 0) {
      handleSelectGlyphItem(list[0]);
    }
  };

  const handleNextGlyph = () => {
    const list = displayedGlyphList.length > 0 ? displayedGlyphList.map((i) => i.unicode) : projectGlyphUnicodes;
    const idx = list.indexOf(currentUnicode);
    if (idx >= 0 && idx < list.length - 1) {
      handleSelectGlyphItem(list[idx + 1]);
    } else if (idx === -1 && list.length > 0) {
      handleSelectGlyphItem(list[0]);
    }
  };

  return {
    projectGlyphUnicodes,
    displayedGlyphList,
    handleSelectGlyphItem,
    handlePrevGlyph,
    handleNextGlyph,
  };
}
