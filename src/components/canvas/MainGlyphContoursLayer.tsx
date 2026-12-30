import React, { useMemo } from 'react';
import { ThemeMode } from '../../utils/theme';
import { PathContour } from '../../types';
import { getContourSvgPath, groupContoursForRendering } from '../../utils/path';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';

export interface MainGlyphContoursLayerProps {
  contours?: PathContour[];
  mainSvgPath?: string;
  isLight: boolean;
  theme?: ThemeMode;
  outlineOnly?: boolean;
}

export const MainGlyphContoursLayer: React.FC<MainGlyphContoursLayerProps> = React.memo(
  ({ contours, mainSvgPath, isLight, theme = 'light', outlineOnly = false }) => {
    const { preferences } = useUserPreferences();
    const renderGroups = useMemo(() => {
      if (contours !== undefined) {
        if (!contours || contours.length === 0) return [];
        return groupContoursForRendering(contours);
      }
      if (mainSvgPath) {
        return [{ id: 'main-fallback', d: mainSvgPath, fillRule: 'nonzero' as const }];
      }
      return [];
    }, [contours, mainSvgPath]);

    if (renderGroups.length === 0 && (!contours || contours.length === 0)) return null;

    const customGlyphFill = preferences.canvasGlyphFillColor?.trim();
    const customGlyphStroke = preferences.canvasGlyphStrokeColor?.trim();

    const fillColor =
      customGlyphFill ||
      (theme === 'gray-light'
        ? '#111827'
        : theme === 'cool-light'
        ? '#0f172a'
        : theme === 'sepia'
        ? '#2d2217'
        : theme === 'warm'
        ? '#292019'
        : theme === 'nord'
        ? '#eceff4'
        : theme === 'navy'
        ? '#f8fafc'
        : theme === 'slate'
        ? '#e4e4e7'
        : theme === 'monochrome'
        ? '#000000'
        : theme === 'monochrome-dark'
        ? '#ffffff'
        : isLight
        ? '#1f2937'
        : '#ecfdf5');

    const outlineStrokeColor =
      customGlyphStroke ||
      (theme === 'gray-light'
        ? '#1d4ed8'
        : theme === 'cool-light'
        ? '#0369a1'
        : theme === 'sepia'
        ? (isLight ? '#78350f' : '#fbbf24')
        : theme === 'warm'
        ? (isLight ? '#c2410c' : '#fb923c')
        : theme === 'nord'
        ? (isLight ? '#5e81ac' : '#88c0d0')
        : theme === 'navy'
        ? '#38bdf8'
        : theme === 'slate'
        ? '#93c5fd'
        : theme === 'monochrome'
        ? '#0f172a'
        : theme === 'monochrome-dark'
        ? '#f8fafc'
        : isLight
        ? '#0284c7'
        : '#38bdf8');

    // Outline stroke width comes from the preferences (default 1.5px).
    // non-scaling-stroke keeps it crisp on screen so zoom does not
    // distort thickness.
    const outlineStrokeWidth = preferences.outlineStrokeWidth;

    // When Outline Mode (輪郭のみモード) is active, remove fills entirely and stroke every contour outline
    if (outlineOnly) {
      return (
        <g id="main-glyph-contours-layer">
          {contours && contours.length > 0 ? (
            contours.map((contour: PathContour, idx: number) => {
              const d = getContourSvgPath(contour);
              if (!d) return null;
              return (
                <path
                  key={`outline-contour-${contour.id || idx}`}
                  d={d}
                  fill="none"
                  stroke={outlineStrokeColor}
                  strokeWidth={outlineStrokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })
          ) : (
            renderGroups.map((group) => (
              <path
                key={`glyph-path-group-${group.id}`}
                d={group.d}
                fill="none"
                stroke={outlineStrokeColor}
                strokeWidth={outlineStrokeWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            ))
          )}
        </g>
      );
    }

    return (
      <g id="main-glyph-contours-layer">
        {renderGroups.map((group) => (
          <path
            key={`glyph-path-group-${group.id}`}
            d={group.d}
            fill={fillColor}
            fillRule={group.fillRule}
            stroke="none"
          />
        ))}
      </g>
    );
  }
);

