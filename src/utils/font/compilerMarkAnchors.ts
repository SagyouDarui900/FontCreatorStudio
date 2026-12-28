import type { GlyphAnchorRole } from '../../types';
import type { GposMarkAttachmentPair } from './gposTable';

export interface TransformedGlyphAnchor {
  name: string;
  role: GlyphAnchorRole;
  x: number;
  y: number;
}

/**
 * Compile MarkToBase (`mark`, GPOS Lookup Type 4) and MarkToMark (`mkmk`,
 * GPOS Lookup Type 6) attachment pairs from font-space glyph anchors.
 */
export function buildMarkAttachmentPairs(
  transformedAnchorsByUnicode: Map<number, TransformedGlyphAnchor[]>,
  glyphIndexByUnicode: Map<number, number>
): { gposMarkPairs: GposMarkAttachmentPair[]; gposMkmkPairs: GposMarkAttachmentPair[] } {
  const gposMarkPairs: GposMarkAttachmentPair[] = [];
  const gposMkmkPairs: GposMarkAttachmentPair[] = [];
  if (transformedAnchorsByUnicode.size === 0) {
    return { gposMarkPairs, gposMkmkPairs };
  }

  const baseAnchorsByClass = new Map<
    string,
    Array<{ glyphIndex: number; x: number; y: number }>
  >();
  const mark2AnchorsByClass = new Map<
    string,
    Array<{ glyphIndex: number; x: number; y: number }>
  >();
  const mark1AnchorsByClass = new Map<
    string,
    Array<{ glyphIndex: number; x: number; y: number }>
  >();

  for (const [unicode, anchors] of transformedAnchorsByUnicode.entries()) {
    const gid = glyphIndexByUnicode.get(unicode);
    if (typeof gid !== 'number' || gid <= 0) continue;
    const hasMarkRole = anchors.some((a) => a.role !== 'base');
    for (const a of anchors) {
      if (a.role === 'base') {
        if (hasMarkRole) {
          // A mark glyph that also exposes a 'base' attachment anchor acts as Mark2 in mkmk
          const list = mark2AnchorsByClass.get(a.name) ?? [];
          list.push({ glyphIndex: gid, x: a.x, y: a.y });
          mark2AnchorsByClass.set(a.name, list);
        } else {
          const list = baseAnchorsByClass.get(a.name) ?? [];
          list.push({ glyphIndex: gid, x: a.x, y: a.y });
          baseAnchorsByClass.set(a.name, list);
        }
      } else {
        const list = mark1AnchorsByClass.get(a.name) ?? [];
        list.push({ glyphIndex: gid, x: a.x, y: a.y });
        mark1AnchorsByClass.set(a.name, list);
      }
    }
  }

  for (const [cls, marks] of mark1AnchorsByClass.entries()) {
    const bases = baseAnchorsByClass.get(cls);
    if (bases && bases.length > 0) {
      for (const b of bases) {
        for (const m of marks) {
          gposMarkPairs.push({
            baseOrPrevMarkGlyph: b.glyphIndex,
            markGlyph: m.glyphIndex,
            baseAnchor: { x: b.x, y: b.y },
            markAnchor: { x: m.x, y: m.y },
            anchorClass: cls,
          });
        }
      }
    }
    const mark2s = mark2AnchorsByClass.get(cls);
    if (mark2s && mark2s.length > 0) {
      for (const m2 of mark2s) {
        for (const m1 of marks) {
          if (m2.glyphIndex === m1.glyphIndex) continue;
          gposMkmkPairs.push({
            baseOrPrevMarkGlyph: m2.glyphIndex,
            markGlyph: m1.glyphIndex,
            baseAnchor: { x: m2.x, y: m2.y },
            markAnchor: { x: m1.x, y: m1.y },
            anchorClass: cls,
          });
        }
      }
    }
  }

  return { gposMarkPairs, gposMkmkPairs };
}
