import React from 'react';
import { ToolMode } from '../../../types';
import { ShapeParameters } from '../../../utils/path';
import {
  ACTIVE_TOGGLE,
  COMPACT_GROUP,
  COMPACT_LABEL,
  COMPACT_STEP_BTN,
  COMPACT_VALUE,
  INACTIVE_TOGGLE,
} from './ShapePolygonAndDirControls';

export interface ShapeExtraControlsProps {
  toolMode: ToolMode;
  params: ShapeParameters;
  updateParam: <K extends keyof ShapeParameters>(key: K, value: ShapeParameters[K]) => void;
}

const FOUR_DIRS = [
  { id: 'up', label: '上' },
  { id: 'down', label: '下' },
  { id: 'left', label: '左' },
  { id: 'right', label: '右' },
] as const;

const FOUR_CORNERS = [
  { id: 'bl', label: '左下' },
  { id: 'br', label: '右下' },
  { id: 'tl', label: '左上' },
  { id: 'tr', label: '右上' },
] as const;

export const ShapeExtraControls: React.FC<ShapeExtraControlsProps> = ({
  toolMode,
  params,
  updateParam,
}) => (
  <>
    {/* Frame inner ratio / uniform px thickness */}
    {toolMode === 'frame' && (
      <div className={COMPACT_GROUP}>
        <span className={COMPACT_LABEL}>枠幅:</span>
        <button
          type="button"
          onClick={() =>
            updateParam(
              'frameThicknessMode',
              params.frameThicknessMode === 'ratio' ? 'px' : 'ratio'
            )
          }
          className="px-1 py-0.5 rounded border text-[10px] font-bold cursor-pointer bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-[var(--fcs-accent-text)] whitespace-nowrap"
          title="内径割合(%)と均等線幅(px)を切替"
        >
          {params.frameThicknessMode === 'ratio' ? '内径%' : '均等px'}
        </button>
        {params.frameThicknessMode === 'ratio' ? (
          <>
            <button
              type="button"
              onClick={() =>
                updateParam(
                  'frameInnerRatio',
                  Math.max(0.1, Math.round((params.frameInnerRatio - 0.05) * 100) / 100)
                )
              }
              disabled={params.frameInnerRatio <= 0.1}
              className={COMPACT_STEP_BTN}
            >
              -
            </button>
            <span className={`${COMPACT_VALUE} min-w-[30px]`}>
              {Math.round(params.frameInnerRatio * 100)}%
            </span>
            <button
              type="button"
              onClick={() =>
                updateParam(
                  'frameInnerRatio',
                  Math.min(0.9, Math.round((params.frameInnerRatio + 0.05) * 100) / 100)
                )
              }
              disabled={params.frameInnerRatio >= 0.9}
              className={COMPACT_STEP_BTN}
            >
              +
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => updateParam('frameThicknessPx', Math.max(4, params.frameThicknessPx - 6))}
              disabled={params.frameThicknessPx <= 4}
              className={COMPACT_STEP_BTN}
            >
              -
            </button>
            <span className={`${COMPACT_VALUE} min-w-[34px]`}>{params.frameThicknessPx}px</span>
            <button
              type="button"
              onClick={() => updateParam('frameThicknessPx', Math.min(300, params.frameThicknessPx + 6))}
              disabled={params.frameThicknessPx >= 300}
              className={COMPACT_STEP_BTN}
            >
              +
            </button>
          </>
        )}
      </div>
    )}

    {/* Chamfer rect bevel ratio */}
    {toolMode === 'chamfer_rect' && (
      <div className={COMPACT_GROUP}>
        <span className={COMPACT_LABEL}>面取:</span>
        <button
          type="button"
          onClick={() =>
            updateParam(
              'chamferRatio',
              Math.max(0.05, Math.round((params.chamferRatio - 0.04) * 100) / 100)
            )
          }
          disabled={params.chamferRatio <= 0.05}
          className={COMPACT_STEP_BTN}
        >
          -
        </button>
        <span className={`${COMPACT_VALUE} min-w-[30px]`}>
          {Math.round(params.chamferRatio * 100)}%
        </span>
        <button
          type="button"
          onClick={() =>
            updateParam(
              'chamferRatio',
              Math.min(0.45, Math.round((params.chamferRatio + 0.04) * 100) / 100)
            )
          }
          disabled={params.chamferRatio >= 0.45}
          className={COMPACT_STEP_BTN}
        >
          +
        </button>
      </div>
    )}

    {/* Trapezoid narrow ratio & direction */}
    {toolMode === 'trapezoid' && (
      <>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>狭辺:</span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'trapezoidTopRatio',
                Math.max(0.1, Math.round((params.trapezoidTopRatio - 0.05) * 100) / 100)
              )
            }
            disabled={params.trapezoidTopRatio <= 0.1}
            className={COMPACT_STEP_BTN}
          >
            -
          </button>
          <span className={`${COMPACT_VALUE} min-w-[30px]`}>
            {Math.round(params.trapezoidTopRatio * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'trapezoidTopRatio',
                Math.min(0.95, Math.round((params.trapezoidTopRatio + 0.05) * 100) / 100)
              )
            }
            disabled={params.trapezoidTopRatio >= 0.95}
            className={COMPACT_STEP_BTN}
          >
            +
          </button>
        </div>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>向き:</span>
          {FOUR_DIRS.map((dir) => (
            <button
              key={dir.id}
              type="button"
              aria-pressed={params.trapezoidDirection === dir.id}
              onClick={() => updateParam('trapezoidDirection', dir.id)}
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                params.trapezoidDirection === dir.id ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
              }`}
            >
              {dir.label}
            </button>
          ))}
        </div>
      </>
    )}

    {/* Cross arm thickness */}
    {toolMode === 'cross' && (
      <div className={COMPACT_GROUP}>
        <span className={COMPACT_LABEL}>線幅:</span>
        <button
          type="button"
          onClick={() =>
            updateParam(
              'crossThicknessRatio',
              Math.max(0.1, Math.round((params.crossThicknessRatio - 0.04) * 100) / 100)
            )
          }
          disabled={params.crossThicknessRatio <= 0.1}
          className={COMPACT_STEP_BTN}
        >
          -
        </button>
        <span className={`${COMPACT_VALUE} min-w-[30px]`}>
          {Math.round(params.crossThicknessRatio * 100)}%
        </span>
        <button
          type="button"
          onClick={() =>
            updateParam(
              'crossThicknessRatio',
              Math.min(0.7, Math.round((params.crossThicknessRatio + 0.04) * 100) / 100)
            )
          }
          disabled={params.crossThicknessRatio >= 0.7}
          className={COMPACT_STEP_BTN}
        >
          +
        </button>
      </div>
    )}

    {/* L-Bracket corner & thickness */}
    {toolMode === 'l_bracket' && (
      <>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>太さ:</span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'lBracketThicknessRatio',
                Math.max(0.1, Math.round((params.lBracketThicknessRatio - 0.05) * 100) / 100)
              )
            }
            disabled={params.lBracketThicknessRatio <= 0.1}
            className={COMPACT_STEP_BTN}
          >
            -
          </button>
          <span className={`${COMPACT_VALUE} min-w-[30px]`}>
            {Math.round(params.lBracketThicknessRatio * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'lBracketThicknessRatio',
                Math.min(0.7, Math.round((params.lBracketThicknessRatio + 0.05) * 100) / 100)
              )
            }
            disabled={params.lBracketThicknessRatio >= 0.7}
            className={COMPACT_STEP_BTN}
          >
            +
          </button>
        </div>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>角:</span>
          {FOUR_CORNERS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={params.lBracketCorner === c.id}
              onClick={() => updateParam('lBracketCorner', c.id)}
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                params.lBracketCorner === c.id ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </>
    )}

    {/* Quarter arc corner & hollow mode */}
    {toolMode === 'quarter_arc' && (
      <>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>形式:</span>
          <button
            type="button"
            aria-pressed={!params.quarterArcHollow}
            onClick={() => updateParam('quarterArcHollow', false)}
            className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
              !params.quarterArcHollow ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
            }`}
          >
            扇形
          </button>
          <button
            type="button"
            aria-pressed={params.quarterArcHollow}
            onClick={() => updateParam('quarterArcHollow', true)}
            className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
              params.quarterArcHollow ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
            }`}
          >
            円弧帯
          </button>
        </div>
        {params.quarterArcHollow && (
          <div className={COMPACT_GROUP}>
            <span className={COMPACT_LABEL}>幅:</span>
            <button
              type="button"
              onClick={() =>
                updateParam(
                  'quarterArcThicknessRatio',
                  Math.max(0.12, Math.round((params.quarterArcThicknessRatio - 0.05) * 100) / 100)
                )
              }
              disabled={params.quarterArcThicknessRatio <= 0.12}
              className={COMPACT_STEP_BTN}
            >
              -
            </button>
            <span className={`${COMPACT_VALUE} min-w-[30px]`}>
              {Math.round(params.quarterArcThicknessRatio * 100)}%
            </span>
            <button
              type="button"
              onClick={() =>
                updateParam(
                  'quarterArcThicknessRatio',
                  Math.min(0.85, Math.round((params.quarterArcThicknessRatio + 0.05) * 100) / 100)
                )
              }
              disabled={params.quarterArcThicknessRatio >= 0.85}
              className={COMPACT_STEP_BTN}
            >
              +
            </button>
          </div>
        )}
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>基準角:</span>
          {FOUR_CORNERS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={params.quarterArcCorner === c.id}
              onClick={() => updateParam('quarterArcCorner', c.id)}
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                params.quarterArcCorner === c.id ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </>
    )}

    {/* Arch direction & hollow mode */}
    {toolMode === 'arch' && (
      <>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>形式:</span>
          <button
            type="button"
            aria-pressed={!params.archHollow}
            onClick={() => updateParam('archHollow', false)}
            className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
              !params.archHollow ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
            }`}
          >
            塗り
          </button>
          <button
            type="button"
            aria-pressed={params.archHollow}
            onClick={() => updateParam('archHollow', true)}
            className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
              params.archHollow ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
            }`}
          >
            U字枠
          </button>
        </div>
        {params.archHollow && (
          <div className={COMPACT_GROUP}>
            <span className={COMPACT_LABEL}>線幅:</span>
            <button
              type="button"
              onClick={() =>
                updateParam(
                  'archThicknessRatio',
                  Math.max(0.12, Math.round((params.archThicknessRatio - 0.04) * 100) / 100)
                )
              }
              disabled={params.archThicknessRatio <= 0.12}
              className={COMPACT_STEP_BTN}
            >
              -
            </button>
            <span className={`${COMPACT_VALUE} min-w-[30px]`}>
              {Math.round(params.archThicknessRatio * 100)}%
            </span>
            <button
              type="button"
              onClick={() =>
                updateParam(
                  'archThicknessRatio',
                  Math.min(0.46, Math.round((params.archThicknessRatio + 0.04) * 100) / 100)
                )
              }
              disabled={params.archThicknessRatio >= 0.46}
              className={COMPACT_STEP_BTN}
            >
              +
            </button>
          </div>
        )}
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>向き:</span>
          {FOUR_DIRS.map((dir) => (
            <button
              key={dir.id}
              type="button"
              aria-pressed={params.archDirection === dir.id}
              onClick={() => updateParam('archDirection', dir.id)}
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                params.archDirection === dir.id ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
              }`}
            >
              {dir.label}
            </button>
          ))}
        </div>
      </>
    )}

    {/* Teardrop direction */}
    {toolMode === 'teardrop' && (
      <div className={COMPACT_GROUP}>
        <span className={COMPACT_LABEL}>先端:</span>
        {FOUR_DIRS.map((dir) => (
          <button
            key={dir.id}
            type="button"
            aria-pressed={params.teardropDirection === dir.id}
            onClick={() => updateParam('teardropDirection', dir.id)}
            className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
              params.teardropDirection === dir.id ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
            }`}
          >
            {dir.label}
          </button>
        ))}
      </div>
    )}

    {/* Arrow direction, shaft & head */}
    {toolMode === 'arrow' && (
      <>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>向き:</span>
          {FOUR_DIRS.map((dir) => (
            <button
              key={dir.id}
              type="button"
              aria-pressed={params.arrowDirection === dir.id}
              onClick={() => updateParam('arrowDirection', dir.id)}
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                params.arrowDirection === dir.id ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
              }`}
            >
              {dir.label}
            </button>
          ))}
        </div>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>軸:</span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'arrowShaftRatio',
                Math.max(0.14, Math.round((params.arrowShaftRatio - 0.06) * 100) / 100)
              )
            }
            disabled={params.arrowShaftRatio <= 0.14}
            className={COMPACT_STEP_BTN}
          >
            -
          </button>
          <span className={`${COMPACT_VALUE} min-w-[30px]`}>
            {Math.round(params.arrowShaftRatio * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'arrowShaftRatio',
                Math.min(0.75, Math.round((params.arrowShaftRatio + 0.06) * 100) / 100)
              )
            }
            disabled={params.arrowShaftRatio >= 0.75}
            className={COMPACT_STEP_BTN}
          >
            +
          </button>
        </div>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>鏃:</span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'arrowHeadRatio',
                Math.max(0.18, Math.round((params.arrowHeadRatio - 0.06) * 100) / 100)
              )
            }
            disabled={params.arrowHeadRatio <= 0.18}
            className={COMPACT_STEP_BTN}
          >
            -
          </button>
          <span className={`${COMPACT_VALUE} min-w-[30px]`}>
            {Math.round(params.arrowHeadRatio * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'arrowHeadRatio',
                Math.min(0.78, Math.round((params.arrowHeadRatio + 0.06) * 100) / 100)
              )
            }
            disabled={params.arrowHeadRatio >= 0.78}
            className={COMPACT_STEP_BTN}
          >
            +
          </button>
        </div>
      </>
    )}

    {/* Chevron direction & thickness */}
    {toolMode === 'chevron' && (
      <>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>向き:</span>
          {FOUR_DIRS.map((dir) => (
            <button
              key={dir.id}
              type="button"
              aria-pressed={params.chevronDirection === dir.id}
              onClick={() => updateParam('chevronDirection', dir.id)}
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                params.chevronDirection === dir.id ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
              }`}
            >
              {dir.label}
            </button>
          ))}
        </div>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>太さ:</span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'chevronThicknessRatio',
                Math.max(0.15, Math.round((params.chevronThicknessRatio - 0.05) * 100) / 100)
              )
            }
            disabled={params.chevronThicknessRatio <= 0.15}
            className={COMPACT_STEP_BTN}
          >
            -
          </button>
          <span className={`${COMPACT_VALUE} min-w-[30px]`}>
            {Math.round(params.chevronThicknessRatio * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'chevronThicknessRatio',
                Math.min(0.6, Math.round((params.chevronThicknessRatio + 0.05) * 100) / 100)
              )
            }
            disabled={params.chevronThicknessRatio >= 0.6}
            className={COMPACT_STEP_BTN}
          >
            +
          </button>
        </div>
      </>
    )}

    {/* Flower petals & inner ratio */}
    {toolMode === 'flower' && (
      <>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>花弁:</span>
          <button
            type="button"
            onClick={() => updateParam('flowerPetals', Math.max(4, params.flowerPetals - 1))}
            disabled={params.flowerPetals <= 4}
            className={COMPACT_STEP_BTN}
          >
            -
          </button>
          <span className={`${COMPACT_VALUE} min-w-[22px]`}>{params.flowerPetals}</span>
          <button
            type="button"
            onClick={() => updateParam('flowerPetals', Math.min(12, params.flowerPetals + 1))}
            disabled={params.flowerPetals >= 12}
            className={COMPACT_STEP_BTN}
          >
            +
          </button>
        </div>
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>丸み:</span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'flowerInnerRatio',
                Math.max(0.3, Math.round((params.flowerInnerRatio - 0.05) * 100) / 100)
              )
            }
            disabled={params.flowerInnerRatio <= 0.3}
            className={COMPACT_STEP_BTN}
          >
            -
          </button>
          <span className={`${COMPACT_VALUE} min-w-[30px]`}>
            {Math.round(params.flowerInnerRatio * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'flowerInnerRatio',
                Math.min(0.85, Math.round((params.flowerInnerRatio + 0.05) * 100) / 100)
              )
            }
            disabled={params.flowerInnerRatio >= 0.85}
            className={COMPACT_STEP_BTN}
          >
            +
          </button>
        </div>
      </>
    )}
  </>
);
