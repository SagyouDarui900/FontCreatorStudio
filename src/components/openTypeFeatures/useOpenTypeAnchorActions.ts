import { useCallback } from 'react';
import { FontProject, GlyphAnchor, GlyphData } from '../../types';
import { getContoursBoundingBox } from '../../utils/path';
import { generateId } from '../../utils/path/id';
import { isGlyphCompleted, resolveGlyphContoursForTools } from '../../utils/glyphCompletion';

interface UseOpenTypeAnchorActionsParams {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  commitHistory?: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
}

export function useOpenTypeAnchorActions({
  project,
  setProject,
  onShowToast,
  commitHistory,
  commitBatchHistory,
  commitAtomicBatch,
}: UseOpenTypeAnchorActionsParams) {
  const handleUpdateGlyphAnchors = useCallback(
    (unicode: number, anchors: GlyphAnchor[]) => {
      const current = project.glyphs?.[unicode];
      if (!current) return;
      if (current.locked) {
        onShowToast('ロック保護されているグリフのアンカーは編集できません', 'warning');
        return;
      }
      if (commitHistory) {
        commitHistory(unicode);
      } else if (commitAtomicBatch) {
        commitAtomicBatch([unicode], undefined, { label: 'glyph-anchor-edit' });
      }
      setProject((prev) => {
        const g = prev.glyphs?.[unicode];
        if (!g || g.locked) return prev;
        return {
          ...prev,
          glyphs: {
            ...prev.glyphs,
            [unicode]: {
              ...g,
              anchors,
              modified: true,
              updatedAt: Date.now(),
            },
          },
          updatedAt: Date.now(),
        };
      });
    },
    [commitAtomicBatch, commitHistory, onShowToast, project.glyphs, setProject]
  );

  const handleAutoSuggestProjectAnchors = useCallback(() => {
    const upm = project.metadata?.unitsPerEm || 1000;
    let updatedCount = 0;
    const glyphPatch: Record<number, FontProject['glyphs'][number]> = {};
    const changedUnicodes: number[] = [];
    const nextGlyphs = project.glyphs || {};
    const markChars = new Set([0x0300, 0x0301, 0x0302, 0x0303, 0x0304, 0x0306, 0x0307, 0x0308, 0x030a, 0x030c, 0x3099, 0x309a, 0x309b, 0x309c]);

    for (const [keyStr, g] of Object.entries(nextGlyphs)) {
      if (!g || g.locked || !isGlyphCompleted(g)) continue;
      if (g.anchors && g.anchors.length > 0) continue;
      const contours = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
      const bbox = getContoursBoundingBox(contours);
      if (bbox.width <= 0 && bbox.height <= 0) continue;

      const isKanaBase =
        (g.unicode >= 0x304b && g.unicode <= 0x3069) ||
        (g.unicode >= 0x306f && g.unicode <= 0x307d) ||
        (g.unicode >= 0x30ab && g.unicode <= 0x30c9) ||
        (g.unicode >= 0x30cf && g.unicode <= 0x30dd);
      const isLatinBase =
        (g.unicode >= 0x41 && g.unicode <= 0x5a) ||
        (g.unicode >= 0x61 && g.unicode <= 0x7a);

      const numKey = Number(keyStr);
      if (g.unicode === 0x3099 || g.unicode === 0x309b) {
        glyphPatch[numKey] = {
          ...g,
          anchors: [
            {
              id: generateId(),
              name: 'dakuten',
              role: 'dakuten',
              x: Math.round(bbox.minX),
              y: Math.round(bbox.minY + bbox.height * 0.3),
            },
          ],
          modified: true,
          updatedAt: Date.now(),
        };
        changedUnicodes.push(numKey);
        updatedCount++;
      } else if (g.unicode === 0x309a || g.unicode === 0x309c) {
        glyphPatch[numKey] = {
          ...g,
          anchors: [
            {
              id: generateId(),
              name: 'dakuten',
              role: 'handakuten',
              x: Math.round(bbox.minX),
              y: Math.round(bbox.minY + bbox.height * 0.3),
            },
          ],
          modified: true,
          updatedAt: Date.now(),
        };
        changedUnicodes.push(numKey);
        updatedCount++;
      } else if (markChars.has(g.unicode)) {
        glyphPatch[numKey] = {
          ...g,
          anchors: [
            {
              id: generateId(),
              name: 'top',
              role: 'mark',
              x: Math.round((bbox.minX + bbox.maxX) / 2),
              y: Math.round(bbox.maxY + Math.max(12, upm * 0.025)),
            },
          ],
          modified: true,
          updatedAt: Date.now(),
        };
        changedUnicodes.push(numKey);
        updatedCount++;
      } else if (isKanaBase) {
        glyphPatch[numKey] = {
          ...g,
          anchors: [
            {
              id: generateId(),
              name: 'dakuten',
              role: 'base',
              x: Math.round(Math.min(upm * 0.94, bbox.maxX + upm * 0.03)),
              y: Math.round(bbox.minY + bbox.height * 0.15),
            },
          ],
          modified: true,
          updatedAt: Date.now(),
        };
        changedUnicodes.push(numKey);
        updatedCount++;
      } else if (isLatinBase) {
        glyphPatch[numKey] = {
          ...g,
          anchors: [
            {
              id: generateId(),
              name: 'top',
              role: 'base',
              x: Math.round((bbox.minX + bbox.maxX) / 2),
              y: Math.round(bbox.minY - Math.max(15, upm * 0.025)),
            },
          ],
          modified: true,
          updatedAt: Date.now(),
        };
        changedUnicodes.push(numKey);
        updatedCount++;
      }
    }

    if (updatedCount > 0) {
      if (commitAtomicBatch) {
        commitAtomicBatch(changedUnicodes, undefined, { label: 'glyph-anchor-auto-suggest' });
      } else if (commitBatchHistory) {
        commitBatchHistory(changedUnicodes);
      } else if (commitHistory) {
        for (const u of changedUnicodes) {
          commitHistory(u);
        }
      }
      setProject((prev) => {
        const safePatch: Record<number, GlyphData> = {};
        for (const [keyStr, nextGlyph] of Object.entries(glyphPatch)) {
          const u = Number(keyStr);
          if (prev.glyphs[u]?.locked) continue;
          safePatch[u] = nextGlyph;
        }
        if (Object.keys(safePatch).length === 0) return prev;
        return {
          ...prev,
          glyphs: { ...prev.glyphs, ...safePatch },
          updatedAt: Date.now(),
        };
      });
      onShowToast(`${updatedCount} 件のグリフにアンカー候補を設定しました`, 'success');
    } else {
      onShowToast('新規に提案できる対象グリフはありませんでした（既に設定済みか未作字です）', 'info');
    }
  }, [commitAtomicBatch, commitBatchHistory, commitHistory, onShowToast, project.glyphs, project.metadata, project.pixelFontSettings, setProject]);

  return {
    handleUpdateGlyphAnchors,
    handleAutoSuggestProjectAnchors,
  };
}
