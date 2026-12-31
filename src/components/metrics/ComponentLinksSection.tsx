import React from 'react';
import { Lock, Link2, RefreshCw, Unlink2, ArrowUpRight } from 'lucide-react';
import {
  GlyphComponentRef,
  GlyphData,
  IvsGlyphVariant,
  PathContour,
  ThemeClasses,
} from '../../types';
import type { ReverseComponentReferenceEntry } from '../../utils/componentRefs';
import { ComponentImpactModal } from './ComponentImpactModal';

export interface ComponentLinksSectionProps {
  selectedChar: string;
  contours: PathContour[];
  upm: number;
  themeClasses: ThemeClasses;
  isGlyphLocked: boolean;
  componentRefs?: GlyphComponentRef[];
  dependentComponentCount: number;
  reverseComponentRefs?: ReverseComponentReferenceEntry[];
  projectGlyphs?: Record<number, GlyphData>;
  allGlyphs?: Record<number, GlyphData>;
  allIvsVariants?: Record<string, IvsGlyphVariant>;
  isImpactModalOpen: boolean;
  setIsImpactModalOpen: (open: boolean) => void;
  onPropagateComponentUpdates?: () => void;
  onSelectGlyphByUnicode?: (unicode: number) => void;
  onDetachComponentRef?: (refId: string) => void;
  onResyncComponentRef?: (refId: string) => void;
}

export const ComponentLinksSection: React.FC<ComponentLinksSectionProps> = ({
  selectedChar,
  contours,
  upm,
  themeClasses,
  isGlyphLocked,
  componentRefs,
  dependentComponentCount,
  reverseComponentRefs,
  projectGlyphs,
  allGlyphs,
  allIvsVariants,
  isImpactModalOpen,
  setIsImpactModalOpen,
  onPropagateComponentUpdates,
  onSelectGlyphByUnicode,
  onDetachComponentRef,
  onResyncComponentRef,
}) => {
  return (
    <div className={`rounded-xl border p-2 space-y-1.5 text-[11px] ${themeClasses.cardBg} ${themeClasses.border}`}>
      {(dependentComponentCount > 0 || (reverseComponentRefs && reverseComponentRefs.length > 0)) && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className={`flex items-center gap-1 min-w-0 font-semibold ${themeClasses.textPrimary}`}>
              <Link2 className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
              <span className="truncate font-mono tabular-nums">
                参照中の文字: {reverseComponentRefs?.length ?? dependentComponentCount}字
              </span>
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {reverseComponentRefs && reverseComponentRefs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsImpactModalOpen(true)}
                  className={`px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer whitespace-nowrap ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.accentText}`}
                  title="参照中の全グリフをサムネイル一覧で確認"
                >
                  全件・影響確認
                </button>
              )}
              {onPropagateComponentUpdates && (
                <button
                  type="button"
                  onClick={onPropagateComponentUpdates}
                  disabled={contours.length === 0}
                  className={`px-2 py-1 rounded text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${themeClasses.accentBtn}`}
                  title="この文字の変更をリンク参照中の全グリフへ即時追従更新します"
                >
                  <RefreshCw className="w-3 h-3 shrink-0" />
                  <span>一括追従</span>
                </button>
              )}
            </div>
          </div>
          {reverseComponentRefs && reverseComponentRefs.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {reverseComponentRefs.slice(0, 16).map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  disabled={entry.kind !== 'glyph' || !entry.unicode || !onSelectGlyphByUnicode}
                  onClick={() => {
                    if (entry.kind === 'glyph' && entry.unicode && onSelectGlyphByUnicode) {
                      onSelectGlyphByUnicode(entry.unicode);
                    }
                  }}
                  className={`px-1.5 py-0.5 rounded border text-[10.5px] font-bold flex items-center gap-0.5 cursor-pointer disabled:cursor-default disabled:opacity-70 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  title={
                    entry.kind === 'glyph'
                      ? `${entry.label} へジャンプ${entry.locked ? '（ロック中）' : ''}`
                      : `${entry.label}（IVS異体字）`
                  }
                >
                  <span>{entry.label}</span>
                  {entry.locked && <Lock className="w-2.5 h-2.5 text-amber-600 shrink-0" />}
                </button>
              ))}
              {reverseComponentRefs.length > 16 && (
                <button
                  type="button"
                  onClick={() => setIsImpactModalOpen(true)}
                  className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums underline cursor-pointer ${themeClasses.accentText}`}
                >
                  +{reverseComponentRefs.length - 16}字を表示
                </button>
              )}
            </div>
          )}
          {reverseComponentRefs && (
            <ComponentImpactModal
              isOpen={isImpactModalOpen}
              onClose={() => setIsImpactModalOpen(false)}
              sourceLabel={selectedChar}
              entries={reverseComponentRefs}
              glyphs={allGlyphs}
              ivsVariants={allIvsVariants}
              upm={upm}
              themeClasses={themeClasses}
              onSelectGlyphByUnicode={onSelectGlyphByUnicode}
              onPropagate={onPropagateComponentUpdates}
              propagateDisabled={contours.length === 0}
            />
          )}
        </div>
      )}
      {componentRefs && componentRefs.length > 0 && (
        <div className={`space-y-1 ${dependentComponentCount > 0 ? 'pt-1.5 border-t border-stone-200 dark:border-stone-700' : ''}`}>
          <div className={`flex items-center gap-1 text-[10px] font-semibold ${themeClasses.textMuted}`}>
            <Link2 className="w-3 h-3 shrink-0 text-emerald-600" />
            <span className="truncate font-mono tabular-nums">
              配置リンク元: {componentRefs.length}件（直接編集で自動解除）
            </span>
          </div>
          <div className="space-y-1">
            {componentRefs.map((ref) => {
              const srcUnicode = ref.sourceType === 'glyph' ? Number(ref.sourceId) : NaN;
              const srcGlyph = Number.isFinite(srcUnicode) ? projectGlyphs?.[srcUnicode] : undefined;
              const srcLabel =
                ref.sourceType === 'glyph'
                  ? srcGlyph?.char || `U+${srcUnicode.toString(16).toUpperCase().padStart(4, '0')}`
                  : '部首パーツ';
              return (
                <div
                  key={ref.id}
                  className={`flex items-center justify-between gap-1 px-1.5 py-1 rounded border text-[10px] ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                >
                  <div className="flex items-center gap-1 min-w-0">
                    {ref.sourceType === 'glyph' && Number.isFinite(srcUnicode) && onSelectGlyphByUnicode ? (
                      <button
                        type="button"
                        onClick={() => onSelectGlyphByUnicode(srcUnicode)}
                        className={`font-bold flex items-center gap-0.5 hover:underline cursor-pointer ${themeClasses.accentText}`}
                        title={`参照元「${srcLabel}」へジャンプ`}
                      >
                        <span>{srcLabel}</span>
                        <ArrowUpRight className="w-2.5 h-2.5 shrink-0" />
                      </button>
                    ) : (
                      <span className={`font-bold truncate ${themeClasses.textPrimary}`}>{srcLabel}</span>
                    )}
                    <span className={`font-mono tabular-nums ${themeClasses.textMuted}`}>
                      ({ref.contourIds.length})
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {ref.sourceType === 'glyph' && onResyncComponentRef && (
                      <button
                        type="button"
                        disabled={isGlyphLocked || !srcGlyph?.contours?.length}
                        onClick={() => onResyncComponentRef(ref.id)}
                        className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold flex items-center gap-0.5 cursor-pointer disabled:opacity-45 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                        title="参照元の最新形状へ再同期"
                      >
                        <RefreshCw className="w-2.5 h-2.5 shrink-0" />
                        <span>再同期</span>
                      </button>
                    )}
                    {onDetachComponentRef && (
                      <button
                        type="button"
                        disabled={isGlyphLocked}
                        onClick={() => onDetachComponentRef(ref.id)}
                        className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold flex items-center gap-0.5 cursor-pointer disabled:opacity-45 ${themeClasses.cardBg} ${themeClasses.border} text-rose-600 dark:text-rose-400`}
                        title="形状を残したままリンクを解除（独立化）"
                      >
                        <Unlink2 className="w-2.5 h-2.5 shrink-0" />
                        <span>独立化</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
