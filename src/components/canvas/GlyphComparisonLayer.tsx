import React, { useMemo } from 'react';
import { GlyphOverlaySettings, FontProject, GlyphData } from '../../types';
import { contoursToSvgPath, groupContoursForRendering } from '../../utils/path';
import { resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import { resolveCanvasMetrics } from '../../utils/font/constants';
import { resolveOverlayReferenceGlyph } from '../../utils/glyphOverlay';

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

    // Resolve only the explicitly configured reference glyph (no silent fallback to unrelated glyphs)
    const refGlyph: GlyphData | undefined = useMemo(() => {
      if (!isEnabled) return undefined;
      return resolveOverlayReferenceGlyph(overlaySettings, project);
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
      </g>
    );
  }
);
