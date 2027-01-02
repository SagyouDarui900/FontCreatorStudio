import React from 'react';
import { ToolMode } from '../../../types';
import { DEFAULT_SHAPE_PARAMETERS, ShapeParameters } from '../../../utils/path';
import {
  ACTIVE_TOGGLE,
  COMPACT_GROUP,
  COMPACT_LABEL,
  COMPACT_STEP_BTN,
  COMPACT_VALUE,
  INACTIVE_TOGGLE,
  ShapePolygonAndDirControls,
} from './ShapePolygonAndDirControls';
import { ShapeExtraControls } from './ShapeExtraControls';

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

      {setShapeParams && (
        <>
          <ShapePolygonAndDirControls
            toolMode={toolMode}
            params={params}
            updateParam={updateParam}
          />
          <ShapeExtraControls
            toolMode={toolMode}
            params={params}
            updateParam={updateParam}
          />
        </>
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
