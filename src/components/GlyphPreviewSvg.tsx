import React, { useMemo } from 'react';
import { PathContour, PixelDotShape, PixelGlyphData } from '../types';
import { groupContoursForRendering, getSafeGlyphViewBox } from '../utils/path';

export interface GlyphPreviewSvgProps {
  contours: PathContour[] | undefined | null;
  pixelData?: PixelGlyphData | null;
  pixelDotShape?: PixelDotShape;
  unitsPerEm?: number;
  className?: string;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number | string;
  style?: React.CSSProperties;
}

function buildPixelSvgPath(pixelData: PixelGlyphData, shape: PixelDotShape): string {
  const width = Math.floor(pixelData.width);
  const height = Math.floor(pixelData.height);
  if (width <= 0 || height <= 0 || !Array.isArray(pixelData.data) || pixelData.data.length === 0) {
    return '';
  }

  const parts: string[] = [];
  const len = Math.min(width * height, pixelData.data.length);
  for (let i = 0; i < len; i++) {
    if (pixelData.data[i] !== 1) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    if (shape === 'round') {
      parts.push(`M${x + 0.5} ${y + 0.04}a0.46 0.46 0 1 0 0 0.92a0.46 0.46 0 1 0 0 -0.92z`);
    } else if (shape === 'diamond') {
      parts.push(`M${x + 0.5} ${y + 0.04}L${x + 0.96} ${y + 0.5}L${x + 0.5} ${y + 0.96}L${x + 0.04} ${y + 0.5}z`);
    } else if (shape === 'squircle') {
      parts.push(`M${x + 0.27} ${y + 0.03}h0.46q0.24 0 0.24 0.24v0.46q0 0.24 -0.24 0.24h-0.46q-0.24 0 -0.24 -0.24v-0.46q0 -0.24 0.24 -0.24z`);
    } else {
      parts.push(`M${x} ${y}h1v1h-1z`);
    }
  }
  return parts.join('');
}

/**
 * Robust vector & pixel glyph renderer that avoids the common SVG "evenodd white cutout" bug
 * on overlapping/intersecting strokes while correctly maintaining transparency for
 * character counter-holes (日, 口, 目, O, あ, etc.).
 */
export const GlyphPreviewSvg: React.FC<GlyphPreviewSvgProps> = React.memo(({
  contours,
  pixelData,
  pixelDotShape,
  unitsPerEm = 1000,
  className = 'w-full h-full',
  fill = 'currentColor',
  stroke,
  strokeWidth,
  opacity,
  style,
}) => {
  const groups = useMemo(() => {
    if (!contours || contours.length === 0) return [];
    return groupContoursForRendering(contours);
  }, [contours]);

  const safeViewBox = useMemo(() => getSafeGlyphViewBox(contours, unitsPerEm), [contours, unitsPerEm]);

  const resolvedPixelShape = pixelData?.shape || pixelDotShape || 'square';
  const pixelPath = useMemo(() => {
    if (groups.length > 0 || !pixelData) return '';
    return buildPixelSvgPath(pixelData, resolvedPixelShape);
  }, [groups.length, pixelData, resolvedPixelShape]);

  if (groups.length > 0) {
    return (
      <svg
        viewBox={safeViewBox}
        preserveAspectRatio="xMidYMid meet"
        className={className}
        style={style}
      >
        {groups.map((group) => (
          <path
            key={group.id}
            d={group.d}
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
            fillRule={group.fillRule}
            opacity={opacity}
          />
        ))}
      </svg>
    );
  }

  if (pixelPath && pixelData) {
    return (
      <svg
        viewBox={`0 0 ${pixelData.width} ${pixelData.height}`}
        preserveAspectRatio="xMidYMid meet"
        className={className}
        style={style}
      >
        <path
          d={pixelPath}
          fill={fill}
          opacity={opacity}
        />
      </svg>
    );
  }

  return null;
});
