import React from 'react';
import { ToolMode } from '../../../types';
import { DEFAULT_SHAPE_PARAMETERS, ShapeParameters } from '../../../utils/path';

const COMPACT_STEP_BTN =
  'w-5 h-5 rounded flex items-center justify-center bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)] text-[var(--fcs-text-primary)] border border-[var(--fcs-border)] text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0';

const COMPACT_GROUP =
  'flex items-center space-x-1 bg-[var(--fcs-surface-inset)] px-1.5 py-0.5 rounded border border-[var(--fcs-border)] shrink-0';

const COMPACT_LABEL = 'text-[10px] font-bold text-[var(--fcs-text-muted)] whitespace-nowrap';

const COMPACT_VALUE =
  'font-mono tabular-nums text-[11px] font-bold text-center text-[var(--fcs-accent-text)] whitespace-nowrap';

const ACTIVE_TOGGLE =
  'bg-[var(--fcs-selection-color)] text-white border-[var(--fcs-selection-color)]';

const INACTIVE_TOGGLE =
  'bg-[var(--fcs-surface-card)] text-[var(--fcs-text-primary)] border-[var(--fcs-border)] hover:bg-[var(--fcs-surface-hover)]';

export interface ShapeModeSubToolbarProps {
  toolMode: ToolMode;
  isShiftLockRatio: boolean;
  setIsShiftLockRatio: React.Dispatch<React.SetStateAction<boolean>>;
  isAltFromCenter: boolean;
  setIsAltFromCenter: React.Dispatch<React.SetStateAction<boolean>>;
  shapeParams?: ShapeParameters;
  setShapeParams?: React.Dispatch<React.SetStateAction<ShapeParameters>>;
  showCanvasToast: (msg: string, sub?: string) => void;
}

export const ShapeModeSubToolbar: React.FC<ShapeModeSubToolbarProps> = ({
  toolMode,
  isShiftLockRatio,
  setIsShiftLockRatio,
  isAltFromCenter,
  setIsAltFromCenter,
  shapeParams,
  setShapeParams,
  showCanvasToast,
}) => {
  const params = shapeParams ?? DEFAULT_SHAPE_PARAMETERS;
  const updateParam = <K extends keyof ShapeParameters>(key: K, value: ShapeParameters[K]) => {
    setShapeParams?.((prev) => ({ ...prev, [key]: value }));
  };

  const isRatioAlwaysLocked = toolMode === 'square' || toolMode === 'circle';

  return (
    <div className="flex items-center space-x-1.5 ml-1 pl-1.5 border-l border-[var(--fcs-border)]">
      {/* Line dedicated thickness & cap (decoupled from brushWidth) */}
      {toolMode === 'line' && setShapeParams && (
        <>
          <div className={COMPACT_GROUP}>
            <span className={COMPACT_LABEL}>太さ:</span>
            <button
              type="button"
              onClick={() => updateParam('lineWidth', Math.max(2, params.lineWidth - 4))}
              disabled={params.lineWidth <= 2}
              className={COMPACT_STEP_BTN}
              title="直線バーを細く (-4px)"
            >
              -
            </button>
            <span className={`${COMPACT_VALUE} min-w-[36px]`}>{params.lineWidth}px</span>
            <button
              type="button"
              onClick={() => updateParam('lineWidth', Math.min(300, params.lineWidth + 4))}
              disabled={params.lineWidth >= 300}
              className={COMPACT_STEP_BTN}
              title="直線バーを太く (+4px)"
            >
              +
            </button>
          </div>
          <div className={COMPACT_GROUP}>
            <span className={COMPACT_LABEL}>端点:</span>
            <button
              type="button"
              aria-pressed={params.lineCap === 'butt'}
              onClick={() => updateParam('lineCap', 'butt')}
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                params.lineCap === 'butt' ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
              }`}
            >
              角
            </button>
            <button
              type="button"
              aria-pressed={params.lineCap === 'round'}
              onClick={() => updateParam('lineCap', 'round')}
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                params.lineCap === 'round' ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
              }`}
            >
              丸
            </button>
          </div>
        </>
      )}

      {/* Rounded rectangle corner radius */}
      {toolMode === 'rounded_rect' && setShapeParams && (
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>角丸:</span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'cornerRadiusMode',
                params.cornerRadiusMode === 'ratio' ? 'px' : 'ratio'
              )
            }
            className="px-1 py-0.5 rounded border text-[10px] font-bold cursor-pointer bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-[var(--fcs-accent-text)]"
            title="割合(%)と固定pxを切替"
          >
            {params.cornerRadiusMode === 'ratio' ? '%' : 'px'}
          </button>
          {params.cornerRadiusMode === 'ratio' ? (
            <>
              <button
                type="button"
                onClick={() =>
                  updateParam(
                    'cornerRadiusRatio',
                    Math.max(0, Math.round((params.cornerRadiusRatio - 0.05) * 100) / 100)
                  )
                }
                disabled={params.cornerRadiusRatio <= 0}
                className={COMPACT_STEP_BTN}
                title="角丸を小さく (-5%)"
              >
                -
              </button>
              <span className={`${COMPACT_VALUE} min-w-[30px]`}>
                {Math.round(params.cornerRadiusRatio * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  updateParam(
                    'cornerRadiusRatio',
                    Math.min(0.5, Math.round((params.cornerRadiusRatio + 0.05) * 100) / 100)
                  )
                }
                disabled={params.cornerRadiusRatio >= 0.5}
                className={COMPACT_STEP_BTN}
                title="角丸を大きく (+5%)"
              >
                +
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => updateParam('cornerRadiusPx', Math.max(0, params.cornerRadiusPx - 10))}
                disabled={params.cornerRadiusPx <= 0}
                className={COMPACT_STEP_BTN}
                title="角丸を小さく (-10px)"
              >
                -
              </button>
              <span className={`${COMPACT_VALUE} min-w-[36px]`}>{params.cornerRadiusPx}px</span>
              <button
                type="button"
                onClick={() => updateParam('cornerRadiusPx', Math.min(400, params.cornerRadiusPx + 10))}
                disabled={params.cornerRadiusPx >= 400}
                className={COMPACT_STEP_BTN}
                title="角丸を大きく (+10px)"
              >
                +
              </button>
            </>
          )}
        </div>
      )}

      {/* Ring inner ratio / uniform thickness */}
      {toolMode === 'ring' && setShapeParams && (
        <div className={COMPACT_GROUP}>
          <span className={COMPACT_LABEL}>穴:</span>
          <button
            type="button"
            onClick={() =>
              updateParam(
                'ringThicknessMode',
                params.ringThicknessMode === 'ratio' ? 'px' : 'ratio'
              )
            }
            className="px-1 py-0.5 rounded border text-[10px] font-bold cursor-pointer bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-[var(--fcs-accent-text)] whitespace-nowrap"
            title="内径割合(%)と均等線幅(px)を切替"
          >
            {params.ringThicknessMode === 'ratio' ? '内径%' : '均等px'}
          </button>
          {params.ringThicknessMode === 'ratio' ? (
            <>
              <button
                type="button"
                onClick={() =>
                  updateParam(
                    'ringInnerRatio',
                    Math.max(0.1, Math.round((params.ringInnerRatio - 0.05) * 100) / 100)
                  )
                }
                disabled={params.ringInnerRatio <= 0.1}
                className={COMPACT_STEP_BTN}
              >
                -
              </button>
              <span className={`${COMPACT_VALUE} min-w-[30px]`}>
                {Math.round(params.ringInnerRatio * 100)}%
              </span>
              <button
                type="button"
                onClick={() =>
                  updateParam(
                    'ringInnerRatio',
                    Math.min(0.95, Math.round((params.ringInnerRatio + 0.05) * 100) / 100)
                  )
                }
                disabled={params.ringInnerRatio >= 0.95}
                className={COMPACT_STEP_BTN}
              >
                +
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => updateParam('ringThicknessPx', Math.max(4, params.ringThicknessPx - 6))}
                disabled={params.ringThicknessPx <= 4}
                className={COMPACT_STEP_BTN}
              >
                -
              </button>
              <span className={`${COMPACT_VALUE} min-w-[34px]`}>{params.ringThicknessPx}px</span>
              <button
                type="button"
                onClick={() => updateParam('ringThicknessPx', Math.min(400, params.ringThicknessPx + 6))}
                disabled={params.ringThicknessPx >= 400}
                className={COMPACT_STEP_BTN}
              >
                +
              </button>
            </>
          )}
        </div>
      )}

      {/* Polygon sides */}
      {toolMode === 'polygon' && setShapeParams && (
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
      {toolMode === 'star' && setShapeParams && (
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
      {toolMode === 'sparkle' && setShapeParams && (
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
      {toolMode === 'starburst' && setShapeParams && (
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
      {toolMode === 'parallelogram' && setShapeParams && (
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
      {toolMode === 'semicircle' && setShapeParams && (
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
      {toolMode === 'triangle' && setShapeParams && (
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
      {toolMode === 'right_triangle' && setShapeParams && (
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

      {/* Ratio Lock (explicitly fixed & non-toggleable for square/circle) */}
      {isRatioAlwaysLocked ? (
        <span
          className="px-2 py-0.5 rounded text-xs font-bold border bg-[var(--fcs-surface-inset)] text-[var(--fcs-text-muted)] border-[var(--fcs-border)] whitespace-nowrap shrink-0"
          title="この図形は常に縦横比 1:1 固定です"
        >
          比率: 1:1固定
        </span>
      ) : (
        <button
          type="button"
          aria-pressed={isShiftLockRatio}
          onClick={() => {
            const next = !isShiftLockRatio;
            setIsShiftLockRatio(next);
            if (toolMode === 'line') {
              showCanvasToast(next ? '角度を45°刻みに固定しました' : '自由角度に切り替えました');
            } else {
              showCanvasToast(next ? '正方形・正円比率に固定しました' : '自由比率に切り替えました');
            }
          }}
          className={`px-2 py-0.5 rounded text-xs font-bold border flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
            isShiftLockRatio ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
          }`}
          title={
            toolMode === 'line'
              ? '45°角度スナップ固定 (ドラッグ中Shiftキーでも可能)'
              : '1:1 正方形・正円比率固定 (ドラッグ中Shiftキーでも可能)'
          }
        >
          <span className="hidden sm:inline">{toolMode === 'line' ? '角度:' : '比率:'}</span>
          <span>
            {toolMode === 'line'
              ? isShiftLockRatio
                ? '45°固定'
                : '自由角度'
              : isShiftLockRatio
              ? '1:1固定'
              : '自由変形'}
          </span>
        </button>
      )}

      <button
        type="button"
        aria-pressed={isAltFromCenter}
        onClick={() => {
          const next = !isAltFromCenter;
          setIsAltFromCenter(next);
          showCanvasToast(next ? '中心基準作図をONにしました' : '中心基準作図をOFFにしました');
        }}
        className={`flex px-2 py-0.5 rounded text-xs font-bold border items-center space-x-1 cursor-pointer whitespace-nowrap shrink-0 ${
          isAltFromCenter ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
        }`}
        title="中心から作図 (ドラッグ中Altキーでも可能・スナップ一時OFF)"
      >
        <span>中心基準:</span>
        <span>{isAltFromCenter ? 'ON' : 'OFF'}</span>
      </button>
    </div>
  );
};
