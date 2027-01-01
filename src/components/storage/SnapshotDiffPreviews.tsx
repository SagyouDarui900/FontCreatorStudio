import React, { useMemo } from 'react';
import { GlyphData } from '../../types';
import { contoursToSvgPath } from '../../utils/path';
import type { GlyphDiffEntry } from '../../utils/snapshotDiff';

export const GlyphMiniPreview: React.FC<{ glyph?: GlyphData; upm: number; className?: string }> = ({
  glyph,
  upm,
  className = '',
}) => {
  const pathD = useMemo(() => {
    if (!glyph?.contours?.length) return '';
    return contoursToSvgPath(glyph.contours);
  }, [glyph?.contours]);

  if (!pathD) {
    return (
      <div
        className={`w-12 h-12 rounded border border-dashed border-stone-300 dark:border-stone-700 flex items-center justify-center text-[9px] text-stone-400 shrink-0 ${className}`}
      >
        空
      </div>
    );
  }

  return (
    <svg
      viewBox={`0 0 ${upm} ${upm}`}
      className={`w-12 h-12 rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 shrink-0 ${className}`}
      aria-hidden="true"
    >
      <path d={pathD} fill="currentColor" fillRule="nonzero" />
    </svg>
  );
};

export const GlyphOverlayPreview: React.FC<{
  baseGlyph?: GlyphData;
  targetGlyph?: GlyphData;
  baseUpm: number;
  targetUpm: number;
  baseAscender?: number;
  targetAscender?: number;
  baseOpacity?: number;
  sizeClass?: string;
}> = ({
  baseGlyph,
  targetGlyph,
  baseUpm,
  targetUpm,
  baseAscender,
  targetAscender,
  baseOpacity = 0.55,
  sizeClass = 'w-14 h-14',
}) => {
  const maxUpm = Math.max(baseUpm || 1000, targetUpm || 1000);
  const baseScale = baseUpm > 0 ? maxUpm / baseUpm : 1;
  const targetScale = targetUpm > 0 ? maxUpm / targetUpm : 1;
  const resolvedTargetAsc =
    typeof targetAscender === 'number' && Number.isFinite(targetAscender) && targetAscender > 0
      ? targetAscender * targetScale
      : undefined;
  const resolvedBaseAsc =
    typeof baseAscender === 'number' && Number.isFinite(baseAscender) && baseAscender > 0
      ? baseAscender * baseScale
      : undefined;
  const baselineY = resolvedTargetAsc ?? resolvedBaseAsc ?? maxUpm * 0.8;
  const basePath = useMemo(
    () => (baseGlyph?.contours?.length ? contoursToSvgPath(baseGlyph.contours) : ''),
    [baseGlyph?.contours]
  );
  const targetPath = useMemo(
    () => (targetGlyph?.contours?.length ? contoursToSvgPath(targetGlyph.contours) : ''),
    [targetGlyph?.contours]
  );

  return (
    <svg
      viewBox={`0 0 ${maxUpm} ${maxUpm}`}
      className={`${sizeClass} rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 shrink-0`}
      aria-hidden="true"
    >
      <line x1={0} y1={baselineY} x2={maxUpm} y2={baselineY} stroke="#94a3b8" strokeWidth={maxUpm * 0.008} strokeDasharray={`${maxUpm * 0.025} ${maxUpm * 0.02}`} opacity={0.45} />
      {basePath && (
        <g transform={baseScale !== 1 ? `scale(${baseScale})` : undefined}>
          <path
            d={basePath}
            fill="none"
            stroke="#ea580c"
            strokeOpacity={Math.max(0.45, baseOpacity)}
            strokeWidth={Math.max(10, maxUpm * 0.014)}
            strokeDasharray={`${maxUpm * 0.032} ${maxUpm * 0.018}`}
            strokeLinejoin="round"
          />
        </g>
      )}
      {targetPath && (
        <g transform={targetScale !== 1 ? `scale(${targetScale})` : undefined}>
          <path d={targetPath} fill="#0284c7" fillOpacity={0.62} fillRule="nonzero" />
        </g>
      )}
    </svg>
  );
};

export const DiffKindBadge: React.FC<{ entry: GlyphDiffEntry }> = ({ entry }) => {
  if (entry.kind === 'added') {
    return (
      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
        追加
      </span>
    );
  }
  if (entry.kind === 'removed') {
    return (
      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30">
        削除
      </span>
    );
  }
  return (
    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
      変更
    </span>
  );
};
