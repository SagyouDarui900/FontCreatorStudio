import React from 'react';
import { AlertTriangle, CheckCircle2, Download } from 'lucide-react';
import type { ThemeClasses } from '../../utils/theme';

export interface PreviewStripGlyphItem {
  char: string;
  unicode: number;
  source: 'base' | 'secondary' | 'missing';
  svgPath: string;
  advanceWidth: number;
  x: number;
}

export interface FontMergePreviewStripProps {
  isLight: boolean;
  themeClasses: ThemeClasses;
  upm: number;
  previewText: string;
  onChangePreviewText: (value: string) => void;
  previewStripGlyphs: {
    items: PreviewStripGlyphItem[];
    totalWidth: number;
  };
}

export const FontMergePreviewStrip: React.FC<FontMergePreviewStripProps> = ({
  isLight,
  themeClasses,
  upm,
  previewText,
  onChangePreviewText,
  previewStripGlyphs,
}) => (
  <div className={`rounded-xl border overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}>
    <div className={`px-3 py-2 border-b flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${themeClasses.border}`}>
      <input
        type="text"
        value={previewText}
        onChange={(e) => onChangePreviewText(e.target.value)}
        placeholder="プレビュー文字列を入力..."
        className={`px-2.5 py-1 rounded-lg border text-xs min-w-0 flex-1 sm:max-w-sm ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
      />
      <div className={`flex flex-wrap items-center gap-3 text-[11px] ${themeClasses.textMuted}`}>
        <span className="inline-flex items-center gap-1">
          <CheckCircle2 className={`w-3 h-3 ${themeClasses.accentText} shrink-0`} />
          自作グリフ
        </span>
        <span className="inline-flex items-center gap-1">
          <Download className="w-3 h-3 text-sky-500 shrink-0" />
          外部フォント（下線表示）
        </span>
        <span className="inline-flex items-center gap-1">
          <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
          未収録
        </span>
      </div>
    </div>
    <div className={`p-3 overflow-x-auto ${isLight ? 'bg-white' : 'bg-stone-950'}`}>
      <svg
        width={Math.min(1800, Math.max(480, Math.round(previewStripGlyphs.totalWidth * 0.085)))}
        height={96}
        viewBox={`0 -80 ${previewStripGlyphs.totalWidth} ${upm + 180}`}
        className="block"
      >
        {previewStripGlyphs.items.map((it, idx) => (
          <g key={`${idx}-${it.unicode}`} transform={`translate(${it.x}, 0)`}>
            {it.source === 'missing' ? (
              <g opacity={0.4}>
                <rect
                  x={Math.round(it.advanceWidth * 0.12)}
                  y={Math.round(upm * 0.12)}
                  width={Math.round(it.advanceWidth * 0.76)}
                  height={Math.round(upm * 0.76)}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth={14}
                  strokeDasharray="32 24"
                />
                <text
                  x={it.advanceWidth / 2}
                  y={upm * 0.62}
                  textAnchor="middle"
                  fontSize={upm * 0.45}
                  fill="#f59e0b"
                >
                  {it.char}
                </text>
              </g>
            ) : (
              <>
                <path
                  d={it.svgPath}
                  fill={
                    it.source === 'secondary'
                      ? isLight
                        ? '#0369a1'
                        : '#7dd3fc'
                      : isLight
                        ? '#0f172a'
                        : '#f8fafc'
                  }
                  fillRule="nonzero"
                />
                {it.source === 'secondary' && (
                  <line
                    x1={20}
                    y1={upm + 45}
                    x2={Math.max(40, it.advanceWidth - 20)}
                    y2={upm + 45}
                    stroke={isLight ? '#0284c7' : '#38bdf8'}
                    strokeWidth={22}
                  />
                )}
              </>
            )}
          </g>
        ))}
      </svg>
    </div>
  </div>
);
