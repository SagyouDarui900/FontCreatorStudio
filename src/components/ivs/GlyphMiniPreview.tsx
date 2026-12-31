import React, { useMemo } from 'react';
import { FontProject, GlyphData } from '../../types';
import { GlyphPreviewSvg } from '../GlyphPreviewSvg';
import { resolveGlyphContoursForTools } from '../../utils/glyphCompletion';

export interface GlyphMiniPreviewProps {
  glyph?: GlyphData;
  project?: FontProject;
  upm: number;
  label: string;
  cardClass: string;
  mutedClass: string;
}

export const GlyphMiniPreview: React.FC<GlyphMiniPreviewProps> = ({
  glyph,
  project,
  upm,
  label,
  cardClass,
  mutedClass,
}) => {
  const resolvedContours = useMemo(
    () => resolveGlyphContoursForTools(glyph, project?.metadata, project?.pixelFontSettings),
    [glyph, project?.metadata, project?.pixelFontSettings]
  );

  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className={`w-14 h-14 rounded-lg border flex items-center justify-center overflow-hidden ${cardClass}`}
      >
        {resolvedContours.length > 0 ? (
          <GlyphPreviewSvg
            contours={resolvedContours}
            unitsPerEm={upm}
            className="w-12 h-12"
          />
        ) : (
          <span className={`text-[10px] ${mutedClass}`}>未作図</span>
        )}
      </div>
      <span className={`text-[10px] font-medium ${mutedClass}`}>{label}</span>
    </div>
  );
};
