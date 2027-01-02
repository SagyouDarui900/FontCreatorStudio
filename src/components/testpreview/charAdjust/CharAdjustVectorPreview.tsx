import React from 'react';
import { PathContour } from '../../../types';
import { DEFAULT_UPM, resolveBaselineY } from '../../../utils/font/constants';
import { groupContoursForRendering } from '../../../utils/path';

interface CharAdjustVectorPreviewProps {
  unitsPerEm?: number;
  ascender?: number;
  isLight: boolean;
  accentTextClass?: string;
  showLivePreviewBox: boolean;
  onToggleShowLivePreviewBox: () => void;
  livePreviewContours: PathContour[];
  adjustDx: number;
  adjustDy: number;
  adjustScaleX: number;
  adjustScaleY: number;
}

export const CharAdjustVectorPreview: React.FC<CharAdjustVectorPreviewProps> = ({
  unitsPerEm,
  ascender,
  isLight: _isLight,
  accentTextClass = 'text-[var(--fcs-selection-color)]',
  showLivePreviewBox,
  onToggleShowLivePreviewBox,
  livePreviewContours,
  adjustDx,
  adjustDy,
  adjustScaleX,
  adjustScaleY,
}) => {
  const upm = unitsPerEm || DEFAULT_UPM;
  const baselineY = resolveBaselineY(ascender, upm);
  const half = upm / 2;
  const pad = Math.round(upm * 0.1);
  const total = upm + pad * 2;

  return (
    <div className="p-2 rounded-xl border flex flex-col items-center justify-center shrink-0 relative overflow-hidden transition-colors bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)]">
      <div className="w-full flex items-center justify-between text-[11px] text-[var(--fcs-text-muted)] px-0.5">
        <button
          type="button"
          onClick={onToggleShowLivePreviewBox}
          className={`font-bold flex items-center gap-1.5 hover:underline cursor-pointer ${accentTextClass}`}
        >
          <span>ベクター輪郭プレビュー</span>
          <span className="text-[10px] font-normal opacity-75">
            ({showLivePreviewBox ? 'たたむ' : '展開'})
          </span>
        </button>
        <span className="font-mono text-[10px]">{upm} EM</span>
      </div>

      {showLivePreviewBox && (
        <div className="mt-2 w-28 h-28 border border-dashed border-[var(--fcs-border-strong)] relative bg-[var(--fcs-surface-card)] rounded-lg flex items-center justify-center">
          <svg
            viewBox={`-${pad} -${pad} ${total} ${total}`}
            className="w-full h-full overflow-visible text-[var(--fcs-text)]"
          >
            {/* EM Box Frame */}
            <rect
              x="0"
              y="0"
              width={upm}
              height={upm}
              fill="none"
              stroke="var(--fcs-selection-color)"
              strokeOpacity="0.3"
              strokeWidth={Math.max(2, Math.round(upm * 0.01))}
              strokeDasharray={`${Math.round(upm * 0.02)} ${Math.round(upm * 0.02)}`}
            />
            {/* Baseline in canvas/SVG space */}
            <line
              x1={-pad}
              y1={baselineY}
              x2={upm + pad}
              y2={baselineY}
              stroke="rgba(99,102,241,0.5)"
              strokeWidth={Math.max(2, Math.round(upm * 0.012))}
            />
            {/* Center Cross */}
            <line
              x1={half}
              y1={-pad}
              x2={half}
              y2={upm + pad}
              stroke="var(--fcs-selection-color)"
              strokeOpacity="0.3"
              strokeWidth={Math.max(1.5, Math.round(upm * 0.008))}
              strokeDasharray={`${Math.round(upm * 0.015)} ${Math.round(upm * 0.015)}`}
            />
            <line
              x1={-pad}
              y1={half}
              x2={upm + pad}
              y2={half}
              stroke="var(--fcs-selection-color)"
              strokeOpacity="0.3"
              strokeWidth={Math.max(1.5, Math.round(upm * 0.008))}
              strokeDasharray={`${Math.round(upm * 0.015)} ${Math.round(upm * 0.015)}`}
            />

            {/* Rendered Contours */}
            <g>
              {groupContoursForRendering(livePreviewContours).map((group) => (
                <path
                  key={group.id}
                  d={group.d}
                  fill="currentColor"
                  fillRule={group.fillRule}
                  opacity="0.88"
                />
              ))}
            </g>
          </svg>
        </div>
      )}

      <div className="mt-1 flex items-center justify-center gap-2 text-[10.5px] font-mono text-[var(--fcs-text-muted)]">
        <span>オフセット: ({adjustDx}, {adjustDy}) U</span>
        <span>・</span>
        <span>倍率: {adjustScaleX}%×{adjustScaleY}%</span>
      </div>
    </div>
  );
};
