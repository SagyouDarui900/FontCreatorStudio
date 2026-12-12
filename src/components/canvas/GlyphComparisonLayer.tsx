import React, { useMemo } from 'react';
import { GlyphOverlaySettings, FontProject, GlyphData } from '../../types';
import { contoursToSvgPath, groupContoursForRendering } from '../../utils/path';
import { isGlyphCompleted, resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import { resolveCanvasMetrics } from '../../utils/font/constants';

interface GlyphComparisonLayerProps {
  overlaySettings?: GlyphOverlaySettings;
  project?: FontProject;
  isLight: boolean;
  activeChar?: string;
  activeUnicode?: number;
  unitsPerEm?: number;
}

export const GlyphComparisonLayer: React.FC<GlyphComparisonLayerProps> = React.memo(
  ({ overlaySettings, project, isLight, unitsPerEm = 1000 }) => {
    const upm = unitsPerEm || 1000;
    const emScale = upm / 1000;
    const half = upm / 2;
    const isEnabled = Boolean(overlaySettings?.enabled && project);

    const resolvedMetrics = useMemo(
      () => resolveCanvasMetrics(project?.metadata, upm),
      [project?.metadata, upm]
    );

    // Find reference glyph data (IVS variant takes priority when specified, with fallback to any completed glyph)
    const refGlyph: GlyphData | undefined = useMemo(() => {
      if (!isEnabled || !project) return undefined;

      if (overlaySettings?.referenceIvsKey && project.ivsVariants?.[overlaySettings.referenceIvsKey]) {
        return project.ivsVariants[overlaySettings.referenceIvsKey]?.glyph;
      }

      if (project.glyphs) {
        if (overlaySettings?.referenceUnicode != null && project.glyphs[overlaySettings.referenceUnicode]) {
          return project.glyphs[overlaySettings.referenceUnicode];
        }

        if (overlaySettings?.referenceChar) {
          const u = overlaySettings.referenceChar.codePointAt(0) ?? 0;
          if (project.glyphs[u]) return project.glyphs[u];
          const glyphList = Object.values(project.glyphs) as GlyphData[];
          const found = glyphList.find((g) => g && g.char === overlaySettings.referenceChar && isGlyphCompleted(g));
          if (found) return found;
          const foundAny = glyphList.find((g) => g && g.char === overlaySettings.referenceChar);
          if (foundAny) return foundAny;
        }

        // Fallback: automatically pick first completed glyph or any glyph in project
        const glyphList = Object.values(project.glyphs) as GlyphData[];
        const completed = glyphList.find((g) => g && isGlyphCompleted(g));
        if (completed) return completed;
        if (glyphList.length > 0) return glyphList[0];
      }

      return undefined;
    }, [isEnabled, project, overlaySettings]);

    const resolvedContours = useMemo(() => {
      if (!isEnabled || !refGlyph) return [];
      return resolveGlyphContoursForTools(
        refGlyph,
        project?.metadata ?? { unitsPerEm: upm },
        project?.pixelFontSettings
      );
    }, [isEnabled, refGlyph, project?.metadata, project?.pixelFontSettings, upm]);

    const renderGroups = useMemo(() => {
      if (!isEnabled || resolvedContours.length === 0) {
        return [];
      }
      return groupContoursForRendering(resolvedContours);
    }, [isEnabled, resolvedContours]);

    const pathData = useMemo(() => {
      if (!isEnabled || resolvedContours.length === 0) {
        return undefined;
      }
      return contoursToSvgPath(resolvedContours);
    }, [isEnabled, resolvedContours]);

    if (!isEnabled || !overlaySettings || !refGlyph || renderGroups.length === 0) return null;

    const opacity = overlaySettings.opacity ?? 0.45;
    const color = overlaySettings.color || (isLight ? '#0284c7' : '#38bdf8');
    const scale = overlaySettings.scale ?? 1;
    const offsetX = overlaySettings.offsetX ?? 0;
    const offsetY = overlaySettings.offsetY ?? 0;
    const renderMode = overlaySettings.renderMode || 'outline';
    const refLsb = refGlyph.lsb ?? 0;
    const refAdvance = refGlyph.advanceWidth ?? upm;
    const metricsLeft = Math.min(0, refLsb);
    const metricsRight = Math.max(upm, refAdvance);
    const refTag = overlaySettings.referenceIvsKey
      ? `${refGlyph.char || ''}(IVS)`
      : refGlyph.char || `U+${refGlyph.unicode.toString(16).toUpperCase()}`;

    const transform = `translate(${offsetX}, ${offsetY}) translate(${half}, ${half}) scale(${scale}) translate(${-half}, ${-half})`;

    return (
      <g
        className="glyph-comparison-layer pointer-events-none select-none"
        opacity={opacity}
        transform={transform}
      >
        {/* Reference Glyph Metrics (Ghost guide lines) */}
        {overlaySettings.showMetrics && refAdvance > 0 && (
          <g opacity={0.7} className="font-mono">
            <line
              x1={refLsb}
              y1={-20 * emScale}
              x2={refLsb}
              y2={upm + 20 * emScale}
              stroke={color}
              strokeWidth={1.5 * emScale}
              strokeDasharray={`${4 * emScale} ${4 * emScale}`}
            />
            <line
              x1={refAdvance}
              y1={-20 * emScale}
              x2={refAdvance}
              y2={upm + 20 * emScale}
              stroke={color}
              strokeWidth={1.5 * emScale}
              strokeDasharray={`${4 * emScale} ${4 * emScale}`}
            />
            <line
              x1={metricsLeft}
              y1={resolvedMetrics.baselineY}
              x2={metricsRight}
              y2={resolvedMetrics.baselineY}
              stroke={color}
              strokeWidth={1.2 * emScale}
              strokeDasharray={`${6 * emScale} ${4 * emScale}`}
              opacity={0.75}
            />
            <line
              x1={metricsLeft}
              y1={resolvedMetrics.capHeightY}
              x2={metricsRight}
              y2={resolvedMetrics.capHeightY}
              stroke={color}
              strokeWidth={1.2 * emScale}
              strokeDasharray={`${6 * emScale} ${4 * emScale}`}
              opacity={0.55}
            />
            <text x={refLsb + 6 * emScale} y={-8 * emScale} fill={color} fontSize={14 * emScale}>
              比較LSB: {refLsb}
            </text>
            <text
              x={refAdvance - 6 * emScale}
              y={-8 * emScale}
              textAnchor="end"
              fill={color}
              fontSize={14 * emScale}
            >
              比較幅: {refAdvance}
            </text>
          </g>
        )}

        {/* Outline Mode */}
        {renderMode === 'outline' && (
          <path
            d={pathData}
            fill="none"
            stroke={color}
            strokeWidth={2.5 * emScale}
            strokeDasharray={`${6 * emScale} ${3 * emScale}`}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Fill Mode */}
        {renderMode === 'fill' &&
          renderGroups.map((group) => (
            <path
              key={group.id}
              d={group.d}
              fill={color}
              fillRule={group.fillRule}
              stroke={color}
              strokeWidth={1 * emScale}
              opacity={0.8}
            />
          ))}

        {/* Difference Mode (Fill + Solid Accent Outline) */}
        {renderMode === 'difference' && (
          <g>
            {renderGroups.map((group) => (
              <path
                key={group.id}
                d={group.d}
                fill={color}
                fillRule={group.fillRule}
                opacity={0.35}
              />
            ))}
            {pathData && (
              <path
                d={pathData}
                fill="none"
                stroke={color}
                strokeWidth={2 * emScale}
                strokeLinejoin="round"
              />
            )}
          </g>
        )}

        {/* Reference character floating watermark tag */}
        <g transform={`translate(${30 * emScale}, ${70 * emScale}) scale(${emScale})`} opacity={0.88}>
          <rect
            x={-6}
            y={-14}
            width={Math.max(68, refTag.length * 10 + 36)}
            height={22}
            rx={4}
            fill={isLight ? 'rgba(255,255,255,0.92)' : 'rgba(15,23,42,0.92)'}
            stroke={color}
            strokeWidth={1}
          />
          <text
            x={Math.max(68, refTag.length * 10 + 36) / 2 - 6}
            y={1}
            textAnchor="middle"
            fill={color}
            fontSize="11"
            fontWeight="bold"
            fontFamily="sans-serif"
          >
            比較: {refTag}
          </text>
        </g>
      </g>
    );
  }
);
