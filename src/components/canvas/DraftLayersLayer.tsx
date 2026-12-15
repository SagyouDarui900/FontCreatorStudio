import React, { useMemo } from 'react';
import { DraftLayer, PathContour } from '../../types';
import { groupContoursForRendering, getContourSvgPath } from '../../utils/path';

interface DraftLayersLayerProps {
  draftLayers?: DraftLayer[];
  isLight: boolean;
}

export const DraftLayersLayer: React.FC<DraftLayersLayerProps> = React.memo(
  ({ draftLayers, isLight }) => {
    const renderedLayers = useMemo(() => {
      if (!draftLayers || draftLayers.length === 0) return [];
      return draftLayers
        .filter((layer) => layer.visible && layer.contours.length > 0)
        .map((layer) => ({
          id: layer.id,
          opacity: Math.max(0.05, Math.min(1, layer.opacity ?? 0.35)),
          color: layer.color || (isLight ? '#0ea5e9' : '#38bdf8'),
          outlinePaths: layer.contours.map((c: PathContour) => ({
            id: c.id,
            d: getContourSvgPath(c),
          })),
          groups: groupContoursForRendering(layer.contours),
        }));
    }, [draftLayers, isLight]);

    if (renderedLayers.length === 0) return null;

    return (
      <g id="draft-vector-layers" className="pointer-events-none select-none">
        {renderedLayers.map((layer: { id: string; opacity: number; color: string; outlinePaths: Array<{ id: string; d: string }>; groups: Array<{ id: string; d: string; fillRule?: any }> }) => (
          <g key={layer.id} opacity={layer.opacity}>
            {layer.groups.map((group: { id: string; d: string; fillRule?: any }) => (
              <path
                key={`${layer.id}-fill-${group.id}`}
                d={group.d}
                fill={layer.color}
                fillOpacity={0.22}
                fillRule={group.fillRule}
                stroke="none"
              />
            ))}
            {layer.outlinePaths.map((p: { id: string; d: string }) =>
              p.d ? (
                <path
                  key={`${layer.id}-stroke-${p.id}`}
                  d={p.d}
                  fill="none"
                  stroke={layer.color}
                  strokeWidth={1.4}
                  strokeDasharray="5 3"
                  vectorEffect="non-scaling-stroke"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null
            )}
          </g>
        ))}
      </g>
    );
  }
);

DraftLayersLayer.displayName = 'DraftLayersLayer';
