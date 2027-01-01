import React from 'react';
import { ToolMode } from '../../../types';
import { ShapeParameters } from '../../../utils/path';

export const COMPACT_STEP_BTN =
  'w-5 h-5 rounded flex items-center justify-center bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)] text-[var(--fcs-text-primary)] border border-[var(--fcs-border)] text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0';

export const COMPACT_GROUP =
  'flex items-center space-x-1 bg-[var(--fcs-surface-inset)] px-1.5 py-0.5 rounded border border-[var(--fcs-border)] shrink-0';

export const COMPACT_LABEL = 'text-[10px] font-bold text-[var(--fcs-text-muted)] whitespace-nowrap';

export const COMPACT_VALUE =
  'font-mono tabular-nums text-[11px] font-bold text-center text-[var(--fcs-accent-text)] whitespace-nowrap';

export const ACTIVE_TOGGLE =
  'bg-[var(--fcs-selection-color)] text-white border-[var(--fcs-selection-color)]';

export const INACTIVE_TOGGLE =
  'bg-[var(--fcs-surface-card)] text-[var(--fcs-text-primary)] border-[var(--fcs-border)] hover:bg-[var(--fcs-surface-hover)]';

export interface ShapePolygonAndDirControlsProps {
  toolMode: ToolMode;
  params: ShapeParameters;
  updateParam: <K extends keyof ShapeParameters>(key: K, value: ShapeParameters[K]) => void;
}

export const ShapePolygonAndDirControls: React.FC<ShapePolygonAndDirControlsProps> = ({
  toolMode,
  params,
  updateParam,
}) => (
  <>
    {/* Polygon sides */}
    {toolMode === 'polygon' && (
      <div className={COMPACT_GROUP}>
        <span className={COMPACT_LABEL}>角数:</span>
        <button
          type="button"
          onClick={() => updateParam('polygonSides', Math.max(3, params.polygonSides - 1))}
          disabled={params.polygonSides <= 3}
          className={COMPACT_STEP_BTN}
        >
          -
        </button>
        <span className={`${COMPACT_VALUE} min-w-[26px]`}>{params.polygonSides}角</span>
        <button
          type="button"
          onClick={() => updateParam('polygonSides', Math.min(24, params.polygonSides + 1))}
          disabled={params.polygonSides >= 24}
          className={COMPACT_STEP_BTN}
        >
          +
        </button>
      </div>
    )}

    {/* Star points & inner ratio */}
    {toolMode === 'star' && (
      <>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>頂点:</span>
          <button
            type="button"
            onClick={() => updateParam('starPoints', Math.max(3, params.starPoints - 1))}
            disabled={params.starPoints <= 3}
            className={COMPACT_STEP_BTN}
          >
            -
          </button>
          <span className={`${COMPACT_VALUE} min-w-[22px]`}>{params.starPoints}</span>
          <button
            type="button"
            onClick={() => updateParam('starPoints', Math.min(24, params.starPoints + 1))}
            disabled={params.starPoints >= 24}
            className={COMPACT_STEP_BTN}
          >
            +
          </button>
        </div>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>内径:</span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'starInnerRatio',
                Math.max(0.1, Math.round((params.starInnerRatio - 0.05) * 100) / 100)
              )
            }
            disabled={params.starInnerRatio <= 0.1}
            className={COMPACT_STEP_BTN}
          >
            -
          </button>
          <span className={`${COMPACT_VALUE} min-w-[30px]`}>
            {Math.round(params.starInnerRatio * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'starInnerRatio',
                Math.min(0.9, Math.round((params.starInnerRatio + 0.05) * 100) / 100)
              )
            }
            disabled={params.starInnerRatio >= 0.9}
            className={COMPACT_STEP_BTN}
          >
            +
          </button>
        </div>
      </>
    )}

    {/* Sparkle inner ratio */}
    {toolMode === 'sparkle' && (
      <div className={COMPACT_GROUP}>
        <span className={COMPACT_LABEL}>内径:</span>
        <button
          type="button"
          onClick={() =>
            updateParam(
              'sparkleInnerRatio',
              Math.max(0.08, Math.round((params.sparkleInnerRatio - 0.04) * 100) / 100)
            )
          }
          disabled={params.sparkleInnerRatio <= 0.08}
          className={COMPACT_STEP_BTN}
        >
          -
        </button>
        <span className={`${COMPACT_VALUE} min-w-[30px]`}>
          {Math.round(params.sparkleInnerRatio * 100)}%
        </span>
        <button
          type="button"
          onClick={() =>
            updateParam(
              'sparkleInnerRatio',
              Math.min(0.6, Math.round((params.sparkleInnerRatio + 0.04) * 100) / 100)
            )
          }
          disabled={params.sparkleInnerRatio >= 0.6}
          className={COMPACT_STEP_BTN}
        >
          +
        </button>
      </div>
    )}

    {/* Starburst points & inner ratio */}
    {toolMode === 'starburst' && (
      <>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>頂点:</span>
          <button
            type="button"
            onClick={() => updateParam('starburstPoints', Math.max(4, params.starburstPoints - 1))}
            disabled={params.starburstPoints <= 4}
            className={COMPACT_STEP_BTN}
          >
            -
          </button>
          <span className={`${COMPACT_VALUE} min-w-[22px]`}>{params.starburstPoints}</span>
          <button
            type="button"
            onClick={() => updateParam('starburstPoints', Math.min(24, params.starburstPoints + 1))}
            disabled={params.starburstPoints >= 24}
            className={COMPACT_STEP_BTN}
          >
            +
          </button>
        </div>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>内径:</span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'starburstInnerRatio',
                Math.max(0.1, Math.round((params.starburstInnerRatio - 0.05) * 100) / 100)
              )
            }
            disabled={params.starburstInnerRatio <= 0.1}
            className={COMPACT_STEP_BTN}
          >
            -
          </button>
          <span className={`${COMPACT_VALUE} min-w-[30px]`}>
            {Math.round(params.starburstInnerRatio * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'starburstInnerRatio',
                Math.min(0.9, Math.round((params.starburstInnerRatio + 0.05) * 100) / 100)
              )
            }
            disabled={params.starburstInnerRatio >= 0.9}
            className={COMPACT_STEP_BTN}
          >
            +
          </button>
        </div>
      </>
    )}

    {/* Parallelogram slant angle */}
    {toolMode === 'parallelogram' && (
      <div className={COMPACT_GROUP}>
        <span className={COMPACT_LABEL}>傾斜:</span>
        <button
          type="button"
          onClick={() =>
            updateParam('parallelogramSlantDeg', Math.max(-45, params.parallelogramSlantDeg - 3))
          }
          disabled={params.parallelogramSlantDeg <= -45}
          className={COMPACT_STEP_BTN}
        >
          -
        </button>
        <span className={`${COMPACT_VALUE} min-w-[30px]`}>{params.parallelogramSlantDeg}°</span>
        <button
          type="button"
          onClick={() =>
            updateParam('parallelogramSlantDeg', Math.min(45, params.parallelogramSlantDeg + 3))
          }
          disabled={params.parallelogramSlantDeg >= 45}
          className={COMPACT_STEP_BTN}
        >
          +
        </button>
      </div>
    )}

    {/* Semicircle direction */}
    {toolMode === 'semicircle' && (
      <div className={COMPACT_GROUP}>
        <span className={COMPACT_LABEL}>向き:</span>
        {(
          [
            { id: 'top', label: '上' },
            { id: 'bottom', label: '下' },
            { id: 'left', label: '左' },
            { id: 'right', label: '右' },
          ] as const
        ).map((dir) => (
          <button
            key={dir.id}
            type="button"
            aria-pressed={params.semicircleDirection === dir.id}
            onClick={() => updateParam('semicircleDirection', dir.id)}
            className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
              params.semicircleDirection === dir.id ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
            }`}
          >
            {dir.label}
          </button>
        ))}
      </div>
    )}

    {/* Triangle direction */}
    {toolMode === 'triangle' && (
      <div className={COMPACT_GROUP}>
        <span className={COMPACT_LABEL}>向き:</span>
        {(
          [
            { id: 'up', label: '上' },
            { id: 'down', label: '下' },
            { id: 'left', label: '左' },
            { id: 'right', label: '右' },
          ] as const
        ).map((dir) => (
          <button
            key={dir.id}
            type="button"
            aria-pressed={params.triangleDirection === dir.id}
            onClick={() => updateParam('triangleDirection', dir.id)}
            className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
              params.triangleDirection === dir.id ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
            }`}
          >
            {dir.label}
          </button>
        ))}
      </div>
    )}

    {/* Right triangle corner */}
    {toolMode === 'right_triangle' && (
      <div className={COMPACT_GROUP}>
        <span className={COMPACT_LABEL}>直角:</span>
        {(
          [
            { id: 'bl', label: '左下' },
            { id: 'br', label: '右下' },
            { id: 'tl', label: '左上' },
            { id: 'tr', label: '右上' },
          ] as const
        ).map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={params.rightTriangleCorner === c.id}
            onClick={() => updateParam('rightTriangleCorner', c.id)}
            className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer whitespace-nowrap ${
              params.rightTriangleCorner === c.id ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>
    )}
  </>
);
