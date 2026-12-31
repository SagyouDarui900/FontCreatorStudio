import React from 'react';
import { CheckCircle2, ExternalLink, Plus } from 'lucide-react';
import { FontProject } from '../../types';
import { GlyphPreviewSvg } from '../GlyphPreviewSvg';
import { resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import { DiagnosticItem } from '../../utils/projectDiagnostics';
import { DiagnosticFilter } from './diagnosticsTypesAndHelpers';

export interface DiagnosticsItemListProps {
  project: FontProject;
  isLight: boolean;
  diagFilter: DiagnosticFilter;
  filteredItems: DiagnosticItem[];
  onOpenGlyph: (unicode: number) => void;
  onAddGlyph: (item: DiagnosticItem) => void;
}

export const DiagnosticsItemList: React.FC<DiagnosticsItemListProps> = ({
  project,
  isLight,
  diagFilter,
  filteredItems,
  onOpenGlyph,
  onAddGlyph,
}) => {
  // SVG Render Helper (includes pixel-only glyphs)
  const renderGlyphThumbnail = (item: DiagnosticItem) => {
    const glyph = project.glyphs[item.unicode];
    const resolvedContours = resolveGlyphContoursForTools(
      glyph,
      project.metadata,
      project.pixelFontSettings
    );

    if (resolvedContours.length > 0) {
      const unitsPerEm = project.metadata.unitsPerEm || 1000;

      return (
        <GlyphPreviewSvg
          contours={resolvedContours}
          unitsPerEm={unitsPerEm}
          fill={isLight ? '#1c1917' : '#e2e8f0'}
          className="w-full h-full p-0.5"
        />
      );
    }

    // Empty or Draft representation
    return (
      <div className="w-full h-full flex flex-col items-center justify-center text-stone-300 dark:text-stone-600 font-sans select-none">
        <span className="text-xl font-bold opacity-30">{item.char}</span>
        <span className="text-[9px] font-mono tracking-tighter opacity-50 mt-0.5">
          {item.status === 'empty' ? '未作成' : '下書き'}
        </span>
      </div>
    );
  };

  return (
    <div className="sm:flex-1 sm:min-h-0 sm:overflow-y-auto p-3.5 sm:p-5 space-y-3">
      {filteredItems.length === 0 ? (
        <div className="text-center py-16">
          <div
            className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center mb-3 border ${
              isLight
                ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                : 'bg-emerald-950/50 border-emerald-800 text-emerald-400'
            }`}
          >
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-stone-800 dark:text-stone-100">
            該当する文字はありません
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 max-w-md mx-auto">
            {diagFilter === 'all_attention'
              ? 'このスコープ内の文字はすべて十分な字形複雑度を持って制作されています。'
              : '現在のフィルター条件または検索クエリに一致する文字は見つかりませんでした。'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 px-1 font-medium">
            <span>
              抽出文字: <strong className="text-stone-900 dark:text-white font-mono">{filteredItems.length}</strong> 件
            </span>
            <span className="text-[11px] max-sm:hidden">
              各行の「エディタで開く」または「空グリフ追加」をクリックして制作を続行できます
            </span>
          </div>

          {filteredItems.map((item) => {
            const hex = item.unicode.toString(16).toUpperCase();

            return (
              <div
                key={item.unicode}
                className={`p-3.5 rounded-xl border transition-colors flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${
                  item.status === 'empty'
                    ? isLight
                      ? 'bg-rose-50/40 border-rose-200/80 hover:border-rose-300'
                      : 'bg-rose-950/20 border-rose-900/60 hover:border-rose-800'
                    : item.status === 'critically_low_complexity'
                    ? isLight
                      ? 'bg-amber-50/40 border-amber-200/80 hover:border-amber-300'
                      : 'bg-amber-950/20 border-amber-900/60 hover:border-amber-800'
                    : item.status === 'draft'
                    ? isLight
                      ? 'bg-orange-50/40 border-orange-200/80 hover:border-orange-300'
                      : 'bg-orange-950/20 border-orange-900/60 hover:border-orange-800'
                    : isLight
                    ? 'bg-white border-stone-200 hover:border-stone-300'
                    : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] hover:border-stone-700'
                }`}
              >
                {/* Left: Thumbnail & Glyph Meta */}
                <div className="flex items-center space-x-3.5 min-w-0 flex-1">
                  {/* Visual Glyph Box */}
                  <div
                    className={`w-14 h-14 rounded-xl border shrink-0 flex items-center justify-center p-1 relative overflow-hidden ${
                      isLight
                        ? 'bg-white border-stone-200'
                        : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)]'
                    }`}
                  >
                    {renderGlyphThumbnail(item)}
                  </div>

                  {/* Meta Details */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xl font-bold font-serif text-stone-900 dark:text-stone-100 leading-none">
                        {item.char}
                      </span>
                      <span className="text-xs font-mono font-bold text-stone-500 dark:text-stone-400">
                        U+{hex}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                          item.status === 'empty'
                            ? isLight
                              ? 'bg-rose-100 text-rose-900 border-rose-300 font-bold'
                              : 'bg-rose-950 text-rose-300 border-rose-800 font-bold'
                            : item.status === 'critically_low_complexity'
                            ? isLight
                              ? 'bg-amber-100 text-amber-900 border-amber-300 font-bold'
                              : 'bg-amber-950 text-amber-300 border-amber-800 font-bold'
                            : item.status === 'draft'
                            ? isLight
                              ? 'bg-orange-100 text-orange-900 border-orange-300 font-bold'
                              : 'bg-orange-950 text-orange-300 border-orange-800 font-bold'
                            : isLight
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                            : 'bg-emerald-950 text-emerald-300 border-emerald-800'
                        }`}
                      >
                        {item.statusLabel}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border ${
                          isLight
                            ? 'bg-stone-100 text-stone-600 border-stone-200'
                            : 'bg-[var(--fcs-surface-card)] text-stone-300 border-[var(--fcs-border)]'
                        }`}
                      >
                        {item.categoryName}
                      </span>
                      {item.glyphName && item.glyphName !== item.char && (
                        <span className="text-[10px] text-stone-400 font-mono">
                          {item.glyphName}
                        </span>
                      )}
                    </div>

                    {/* Diagnostic Reason */}
                    <p className="text-xs text-stone-700 dark:text-stone-300 mt-1 leading-relaxed">
                      {item.reason}
                    </p>

                    {/* Recommendation */}
                    {item.recommendation && (
                      <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 flex items-center space-x-1">
                        <span className="font-semibold text-amber-600 dark:text-amber-400">推奨:</span>
                        <span>{item.recommendation}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Middle: Metrics Chips */}
                <div className="flex sm:flex-col items-start sm:items-end justify-between sm:justify-center gap-2 shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0 w-full sm:w-auto border-stone-200 dark:border-stone-800">
                  <div className="flex items-center space-x-2 text-[11px] font-mono">
                    <span className="text-stone-400">ノード数:</span>
                    <strong className="text-stone-800 dark:text-stone-200">{item.metrics.nodeCount}</strong>
                    <span className="text-stone-300 dark:text-stone-700">|</span>
                    <span className="text-stone-400">輪郭数:</span>
                    <strong className="text-stone-800 dark:text-stone-200">{item.metrics.contourCount}</strong>
                  </div>

                  <div className="flex items-center space-x-2">
                    <span className="text-[10px] text-stone-400">複雑度スコア:</span>
                    <div className="w-16 h-2 bg-stone-200 dark:bg-stone-700 rounded-sm overflow-hidden">
                      <div
                        className={`h-full ${
                          item.metrics.complexityScore === 0
                            ? 'bg-stone-300'
                            : item.metrics.complexityScore < 20
                            ? 'bg-rose-500'
                            : item.metrics.complexityScore < 45
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                        }`}
                        style={{ width: `${Math.max(item.metrics.complexityScore, 2)}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono font-bold text-stone-600 dark:text-stone-400">
                      {item.metrics.complexityScore}
                    </span>
                  </div>

                  {/* Action Button */}
                  <div className="flex items-center space-x-2 mt-1">
                    {item.isRegisteredInProject ? (
                      <button
                        onClick={() => onOpenGlyph(item.unicode)}
                        className={`px-3 py-1 rounded-lg border text-xs font-bold flex items-center space-x-1 transition-colors ${
                          isLight
                            ? 'bg-white border-stone-300 text-stone-800 hover:bg-stone-50'
                            : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-emerald-200 hover:bg-[var(--fcs-surface-hover)]'
                        }`}
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>エディタで開く</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => onAddGlyph(item)}
                        className={`px-3 py-1 rounded-lg border text-xs font-bold flex items-center space-x-1 transition-colors ${
                          isLight
                            ? 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                            : 'bg-emerald-500 text-stone-950 border-emerald-400 hover:bg-emerald-400'
                        }`}
                      >
                        <Plus className="w-3 h-3" />
                        <span>空グリフ追加</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
