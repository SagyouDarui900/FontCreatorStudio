import React from 'react';
import { ResolvedCanvasMetrics } from '../../utils/font/constants';

export const NotebookGuideLegend: React.FC<{ writingMode: 'horizontal' | 'vertical' }> = ({
  writingMode,
}) => (
  <div
    dir="ltr"
    className="mb-3 px-2.5 py-1 rounded bg-stone-100/90 dark:bg-stone-900/90 border border-stone-200/80 dark:border-stone-800 text-[10px] flex flex-wrap items-center gap-3 shrink-0 select-none pointer-events-none opacity-90"
  >
    <span className="font-bold text-stone-700 dark:text-stone-300">ノートガイド凡例:</span>
    {writingMode === 'horizontal' ? (
      <>
        <span className="flex items-center space-x-1">
          <span className="w-3.5 h-0.5 bg-indigo-500 rounded-full"></span>
          <span>ベースライン (主罫線・実線)</span>
        </span>
        <span className="flex items-center space-x-1">
          <span className="w-3.5 h-0.5 border-b-2 border-dashed border-emerald-500"></span>
          <span>中心軸線 (破線)</span>
        </span>
        <span className="flex items-center space-x-1">
          <span className="w-3.5 h-0.5 border-b-2 border-dotted border-sky-400"></span>
          <span>上限線 Cap (点線)</span>
        </span>
        <span className="flex items-center space-x-1">
          <span className="w-3.5 h-0.5 border-b-2 border-dashed border-rose-500"></span>
          <span>下限線 Descender (一点鎖線)</span>
        </span>
      </>
    ) : (
      <>
        <span className="flex items-center space-x-1">
          <span className="w-3.5 h-0.5 bg-indigo-500 rounded-full"></span>
          <span>ベースライン (実線)</span>
        </span>
        <span className="flex items-center space-x-1">
          <span className="w-3.5 h-0.5 border-b-2 border-dashed border-emerald-500"></span>
          <span>縦中心軸線 (破線)</span>
        </span>
        <span className="flex items-center space-x-1">
          <span className="w-3.5 h-0.5 border-b-2 border-dotted border-sky-400"></span>
          <span>キャップ高 (点線)</span>
        </span>
        <span className="flex items-center space-x-1">
          <span className="w-3.5 h-0.5 border-b-2 border-dashed border-rose-500"></span>
          <span>下限線 (一点鎖線)</span>
        </span>
      </>
    )}
  </div>
);

export interface NotebookRulingLayerProps {
  patternId: string;
  writingMode: 'horizontal' | 'vertical';
  fontSize: number;
  lineHeight: number;
  isLight: boolean;
  canvasMetrics: ResolvedCanvasMetrics;
}

export const NotebookRulingLayer: React.FC<NotebookRulingLayerProps> = ({
  patternId,
  writingMode,
  fontSize,
  lineHeight,
  isLight,
  canvasMetrics,
}) => {
  const capRatio = Math.max(0.02, Math.min(0.45, canvasMetrics.capHeightY / canvasMetrics.upm));
  const baselineRatio = Math.max(0.5, Math.min(0.95, canvasMetrics.baselineY / canvasMetrics.upm));
  const descenderRatio = Math.max(
    baselineRatio + 0.03,
    Math.min(0.98, canvasMetrics.descenderY / canvasMetrics.upm)
  );
  const topLead = ((lineHeight - 1) * fontSize) / 2;

  return writingMode === 'horizontal' ? (
    <svg
      className="absolute inset-0 w-full h-full pointer-events-none select-none"
      style={{ minHeight: '100%' }}
    >
      <defs>
        <pattern
          id={patternId}
          width="100%"
          height={fontSize * lineHeight}
          patternUnits="userSpaceOnUse"
        >
          {/* Top Cap Line */}
          <line
            x1="0"
            y1={topLead + fontSize * capRatio}
            x2="100%"
            y2={topLead + fontSize * capRatio}
            stroke={isLight ? '#0284c7' : '#38bdf8'}
            strokeDasharray="3 3"
            strokeWidth="1"
            strokeOpacity="0.8"
          />
          {/* Center Axis Line */}
          <line
            x1="0"
            y1={(fontSize * lineHeight) / 2}
            x2="100%"
            y2={(fontSize * lineHeight) / 2}
            stroke={isLight ? '#059669' : '#10b981'}
            strokeDasharray="6 4"
            strokeWidth="1"
            strokeOpacity="0.8"
          />
          {/* Baseline (Main Ruled Line) */}
          <line
            x1="0"
            y1={topLead + fontSize * baselineRatio}
            x2="100%"
            y2={topLead + fontSize * baselineRatio}
            stroke={isLight ? '#4f46e5' : '#818cf8'}
            strokeWidth="1.5"
            strokeOpacity="0.85"
          />
          {/* Bottom Descender Line */}
          <line
            x1="0"
            y1={topLead + fontSize * descenderRatio}
            x2="100%"
            y2={topLead + fontSize * descenderRatio}
            stroke={isLight ? '#e11d48' : '#fb7185'}
            strokeDasharray="8 3 2 3"
            strokeWidth="1"
            strokeOpacity="0.8"
          />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  ) : (
    <svg
      className="absolute inset-0 w-full h-full pointer-events-none select-none"
      style={{ minHeight: '100%' }}
    >
      <defs>
        {/* Anchor pattern origin to x="100%" (right edge) to match vertical-rl column progression */}
        <pattern
          id={patternId}
          x="100%"
          width={fontSize * lineHeight}
          height="100%"
          patternUnits="userSpaceOnUse"
        >
          {/* Vertical guides from the same metrics as the
              horizontal guides (L3). Pattern-local x grows
              rightward, and in vertical-rl the glyph top
              (cap) is on the right, so a horizontal ratio r
              (0 = EM top, 1 = EM bottom) maps to
              topLead + fontSize * (1 - r). */}
          {/* Descender Line (left edge of the EM box) */}
          <line
            x1={topLead + fontSize * (1 - descenderRatio)}
            y1="0"
            x2={topLead + fontSize * (1 - descenderRatio)}
            y2="100%"
            stroke={isLight ? '#e11d48' : '#fb7185'}
            strokeDasharray="8 3 2 3"
            strokeWidth="1"
            strokeOpacity="0.8"
          />
          {/* Vertical Center Axis */}
          <line
            x1={(fontSize * lineHeight) / 2}
            y1="0"
            x2={(fontSize * lineHeight) / 2}
            y2="100%"
            stroke={isLight ? '#059669' : '#10b981'}
            strokeDasharray="6 4"
            strokeWidth="1"
            strokeOpacity="0.8"
          />
          {/* Baseline */}
          <line
            x1={topLead + fontSize * (1 - baselineRatio)}
            y1="0"
            x2={topLead + fontSize * (1 - baselineRatio)}
            y2="100%"
            stroke={isLight ? '#4f46e5' : '#818cf8'}
            strokeWidth="1.5"
            strokeOpacity="0.85"
          />
          {/* Cap Height Line (right edge of the EM box) */}
          <line
            x1={topLead + fontSize * (1 - capRatio)}
            y1="0"
            x2={topLead + fontSize * (1 - capRatio)}
            y2="100%"
            stroke={isLight ? '#0284c7' : '#38bdf8'}
            strokeDasharray="3 3"
            strokeWidth="1"
            strokeOpacity="0.8"
          />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  );
};
