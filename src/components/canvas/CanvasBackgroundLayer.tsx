import React, { useMemo } from 'react';
import { ThemeMode } from '../../utils/theme';
import { DEFAULT_GRID_OPACITY, DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import { gridGuideOpacityScale } from '../../utils/gridGuideHelpers';
import { LIVE_ZOOM_CSS_VAR } from './viewportStore';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';

interface CanvasBackgroundLayerProps {
  isLight: boolean;
  theme?: ThemeMode;
  showGrid: boolean;
  gridSize: number;
  gridOpacity?: number;
  unitsPerEm?: number;
}

export const CanvasBackgroundLayer: React.FC<CanvasBackgroundLayerProps> = React.memo(
  ({ isLight, theme = 'light', showGrid, gridSize, gridOpacity = DEFAULT_GRID_OPACITY, unitsPerEm = 1000 }) => {
    const { preferences } = useUserPreferences();
    const size = Math.max(5, gridSize || DEFAULT_GRID_SIZE);
    const upm = unitsPerEm || 1000;
    const opacityFactor = gridGuideOpacityScale(gridOpacity);
    // Fade minor subdivisions cleanly only when cells become < 6 screen px
    // wide to prevent moiré. The fade is a CSS calc on the live-zoom
    // variable (written directly to the <svg> by useLiveZoomCssVars), so
    // this layer tracks wheel/pinch gestures without re-rendering: it used
    // to subscribe through useLiveViewportZoom for this one opacity value.
    // fade = clamp((size * zoom - 2.5) / 3.5, 0, 1); the division is
    // written as a multiplication by 1/3.5 because calc() division needs
    // newer browsers than multiplication does. The old `minorZoomFade >
    // 0.02` render gate is gone: the path now stays mounted and the calc
    // fades it to 0 instead, which is visually identical.
    const minorZoomFadeStyle = {
      opacity: `calc(${opacityFactor * 0.36} * clamp(0, (var(${LIVE_ZOOM_CSS_VAR}, 1) * ${size} - 2.5) * 0.2857142857, 1))`,
    } as React.CSSProperties;

    // Direct crisp vector grid lines centered on upm / 2 (no SVG <pattern> tile clipping or zoom jitter)
    const { minorPath, majorPath } = useMemo(() => {
      if (!showGrid) return { minorPath: '', majorPath: '' };
      const center = upm / 2;
      const majorEvery = size <= 15 ? 5 : size <= 30 ? 4 : 2;
      // L12: only iterate k whose line can fall inside the em box
      // (|center + k*size| within (0, upm)).
      const maxSteps = Math.ceil(upm / (2 * size));

      const minorSegs: string[] = [];
      const majorSegs: string[] = [];

      for (let k = -maxSteps; k <= maxSteps; k++) {
        const pos = Number((center + k * size).toFixed(3));
        if (pos <= 0.001 || pos >= upm - 0.001) continue;
        const target = k % majorEvery === 0 ? majorSegs : minorSegs;
        target.push(`M${pos} 0V${upm}`, `M0 ${pos}H${upm}`);
      }

      return {
        minorPath: minorSegs.join(''),
        majorPath: majorSegs.join(''),
      };
    }, [showGrid, size, upm]);

    const customGridColor = preferences.canvasGridColor?.trim();
    const customBgColor = preferences.canvasBgColor?.trim();

    // Green drafting grid colors (pre-faead31), so contours and guides
    // stay distinguishable from the neutral UI. Minor and major tiers
    // share one hue and differ only in opacity.
    const minorStroke =
      customGridColor ||
      (theme === 'gray-light'
        ? 'rgb(100, 116, 139)'
        : theme === 'cool-light'
        ? 'rgb(2, 132, 199)'
        : theme === 'sepia'
        ? 'rgb(140, 103, 59)'
        : theme === 'warm'
        ? 'rgb(194, 65, 12)'
        : theme === 'nord'
        ? 'rgb(129, 161, 193)'
        : theme === 'navy'
        ? 'rgb(96, 165, 250)'
        : theme === 'slate'
        ? 'rgb(148, 163, 184)'
        : theme === 'monochrome'
        ? 'rgb(24, 24, 27)'
        : theme === 'monochrome-dark'
        ? 'rgb(212, 212, 216)'
        : isLight
        ? 'rgb(5, 150, 105)'
        : 'rgb(52, 211, 153)');

    const majorStroke = minorStroke;

    const dimmingFill =
      theme === 'gray-light'
        ? 'rgba(24, 24, 27, 0.045)'
        : theme === 'cool-light'
        ? 'rgba(15, 23, 42, 0.04)'
        : theme === 'sepia'
        ? 'rgba(60, 45, 30, 0.05)'
        : theme === 'warm'
        ? 'rgba(70, 45, 20, 0.04)'
        : theme === 'nord' || theme === 'navy' || theme === 'slate' || theme === 'monochrome-dark'
        ? 'rgba(0, 0, 0, 0.28)'
        : theme === 'monochrome'
        ? 'rgba(0, 0, 0, 0.05)'
        : isLight
        ? 'rgba(15, 30, 20, 0.035)'
        : 'rgba(0, 0, 0, 0.25)';

    const emBoxFill =
      customBgColor ||
      (theme === 'gray-light'
        ? '#fafbfc'
        : theme === 'cool-light'
        ? '#ffffff'
        : theme === 'sepia'
        ? '#faf5eb'
        : theme === 'warm'
        ? '#fffdf7'
        : theme === 'nord'
        ? '#2e3440'
        : theme === 'navy'
        ? '#111a2e'
        : theme === 'slate'
        ? '#222329'
        : theme === 'monochrome'
        ? '#ffffff'
        : theme === 'monochrome-dark'
        ? '#000000'
        : isLight
        ? '#ffffff'
        : '#161f19');

    const emBoxStroke =
      theme === 'gray-light'
        ? 'rgba(82, 82, 91, 0.36)'
        : theme === 'cool-light'
        ? 'rgba(2, 132, 199, 0.38)'
        : theme === 'sepia'
        ? 'rgba(140, 103, 59, 0.45)'
        : theme === 'warm'
        ? 'rgba(194, 65, 12, 0.38)'
        : theme === 'nord'
        ? 'rgba(94, 129, 172, 0.5)'
        : theme === 'navy'
        ? 'rgba(56, 189, 248, 0.45)'
        : theme === 'slate'
        ? 'rgba(148, 163, 184, 0.42)'
        : theme === 'monochrome'
        ? 'rgba(24, 24, 27, 0.4)'
        : theme === 'monochrome-dark'
        ? 'rgba(244, 244, 245, 0.42)'
        : isLight
        ? 'rgba(71, 85, 105, 0.4)'
        : 'rgba(148, 163, 184, 0.35)';

    const cropMarkStroke =
      theme === 'gray-light'
        ? 'rgba(37, 99, 235, 0.42)'
        : theme === 'cool-light'
        ? 'rgba(2, 132, 199, 0.45)'
        : theme === 'sepia'
        ? 'rgba(161, 98, 7, 0.5)'
        : theme === 'warm'
        ? 'rgba(234, 88, 12, 0.5)'
        : theme === 'nord'
        ? 'rgba(136, 192, 208, 0.55)'
        : theme === 'navy'
        ? 'rgba(56, 189, 248, 0.5)'
        : theme === 'slate'
        ? 'rgba(147, 197, 253, 0.5)'
        : theme === 'monochrome'
        ? 'rgba(24, 24, 27, 0.4)'
        : theme === 'monochrome-dark'
        ? 'rgba(244, 244, 245, 0.45)'
        : isLight
        ? 'rgba(71, 85, 105, 0.45)'
        : 'rgba(148, 163, 184, 0.45)';

    const q1 = upm * 0.25;
    const half = upm * 0.5;
    const q3 = upm * 0.75;

    return (
      <g className="canvas-background-layer pointer-events-none select-none">
        {/* Surrounding Outer Area Dimming Frame */}
        <path
          d={`M -4000 -4000 H 5000 V 5000 H -4000 Z M 0 0 V ${upm} H ${upm} V 0 Z`}
          fill={dimmingFill}
          fillRule="evenodd"
        />

        {/* Em Square Box Background */}
        <rect
          x={0}
          y={0}
          width={upm}
          height={upm}
          fill={emBoxFill}
          stroke={emBoxStroke}
          strokeWidth={1.25}
          vectorEffect="non-scaling-stroke"
        />

        {/* Crisp Grid Overlay (minor + major hierarchy, constant 1px screen stroke) */}
        {showGrid && (
          <g>
            {minorPath && (
              <path
                data-grid-tier="minor"
                d={minorPath}
                fill="none"
                stroke={minorStroke}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
                style={minorZoomFadeStyle}
              />
            )}
            {majorPath && (
              <path
                data-grid-tier="major"
                d={majorPath}
                fill="none"
                stroke={majorStroke}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
                opacity={opacityFactor * 0.72}
              />
            )}
          </g>
        )}

        {/* Quarter & Center Outer Edge Ticks + Corner Crop Marks (トンボ) */}
        <g opacity={0.55}>
          <path
            d={`M -20 0 H 0 V -20 M ${upm + 20} 0 H ${upm} V -20 M -20 ${upm} H 0 V ${upm + 20} M ${upm + 20} ${upm} H ${upm} V ${upm + 20}`}
            fill="none"
            stroke={cropMarkStroke}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={`M ${q1} -8 V 0 M ${half} -14 V 0 M ${q3} -8 V 0 M ${q1} ${upm} V ${upm + 8} M ${half} ${upm} V ${upm + 14} M ${q3} ${upm} V ${upm + 8} M -8 ${q1} H 0 M -14 ${half} H 0 M -8 ${q3} H 0 M ${upm} ${q1} H ${upm + 8} M ${upm} ${half} H ${upm + 14} M ${upm} ${q3} H ${upm + 8}`}
            fill="none"
            stroke={cropMarkStroke}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        </g>
      </g>
    );
  }
);
