import React from 'react';
import { BookOpen, ChevronDown, PenTool, BookmarkPlus } from 'lucide-react';
import { PartCategory, FontProject } from '../../../types';
import { StudioRadicalPresetItem, getStudioRadicalPresets } from '../types';
import { RadicalEntry } from '../../../data/kanjiRadicalDatabase';
import { findKanjiByIdsComponent, getKanjiIds } from '../../../data/kanjiIds';

export interface RadicalKanjiDbListProps {
  isLight: boolean;
  kanjiDbResults: RadicalEntry[];
  idsComponentMatches: ReturnType<typeof findKanjiByIdsComponent>;
  kanjiDbSearch: string;
  setKanjiDbSearch: (search: string) => void;
  setKanjiDbCategory: (cat: string) => void;
  selectedRadicalDbId: string;
  setSelectedRadicalDbId: React.Dispatch<React.SetStateAction<string>>;
  watermarkChar: string;
  onSetWatermarkChar: (char: string) => void;
  setShowWatermark: (show: boolean) => void;
  project: FontProject;
  idsLoaded: boolean;
  onBatchInsertRadicalEntry: (radical: RadicalEntry) => void;
  onLoadPreset: (preset: StudioRadicalPresetItem) => void | Promise<void>;
  onCreateNewPart: (category?: PartCategory) => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const RadicalKanjiDbList: React.FC<RadicalKanjiDbListProps> = ({
  isLight,
  kanjiDbResults,
  idsComponentMatches,
  kanjiDbSearch,
  setKanjiDbSearch,
  setKanjiDbCategory,
  selectedRadicalDbId,
  setSelectedRadicalDbId,
  watermarkChar,
  onSetWatermarkChar,
  setShowWatermark,
  project,
  idsLoaded,
  onBatchInsertRadicalEntry,
  onLoadPreset,
  onCreateNewPart,
  notify,
}) => {
  if (kanjiDbResults.length === 0 && idsComponentMatches.length === 0) {
    return (
      <div className="py-12 text-center text-xs text-stone-400 space-y-2">
        <BookOpen className="w-8 h-8 mx-auto opacity-40" />
        <p>該当する部首または漢字が見つかりません</p>
        <button
          onClick={() => {
            setKanjiDbCategory('all');
            setKanjiDbSearch('');
          }}
          className="text-emerald-700 dark:text-emerald-400 underline font-semibold text-[11px]"
        >
          検索条件をリセット
        </button>
      </div>
    );
  }

  const singleComponent = kanjiDbSearch.trim();
  const idsSyntheticEntry: RadicalEntry | null =
    idsComponentMatches.length > 0
      ? {
          id: `ids_${singleComponent}`,
          char: singleComponent,
          name: `IDS部品「${singleComponent}」含む漢字`,
          reading: '',
          category:
            idsComponentMatches[0].placement === 'hen' ||
            idsComponentMatches[0].placement === 'tsukuri' ||
            idsComponentMatches[0].placement === 'kanmuri' ||
            idsComponentMatches[0].placement === 'ashi' ||
            idsComponentMatches[0].placement === 'tare' ||
            idsComponentMatches[0].placement === 'nyo' ||
            idsComponentMatches[0].placement === 'kamae'
              ? idsComponentMatches[0].placement
              : 'basic',
          categoryName: 'IDS構成分解一致',
          strokes: 0,
          description: `CJKVI IDS構造に「${singleComponent}」を含むJIS漢字`,
          kanjiList: idsComponentMatches.map((m) => m.char),
        }
      : null;

  return (
    <div className="space-y-3">
      <div className="text-[10.5px] text-stone-500 dark:text-stone-400 px-1">
        部首をクリックで展開し、漢字をクリックでキャンバスの下絵ガイドに設定できます
      </div>

      {idsSyntheticEntry && (
        <div
          className={`rounded-xl border p-2.5 space-y-2 ${
            isLight
              ? 'bg-emerald-50/70 border-emerald-300'
              : 'bg-[var(--fcs-surface-active)] border-emerald-700/70'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
              IDS構造一致 ({idsComponentMatches.length}字)
            </span>
            <button
              type="button"
              onClick={() => onBatchInsertRadicalEntry(idsSyntheticEntry)}
              className="px-2 py-1 rounded text-[10px] font-bold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer flex items-center gap-1"
            >
              <BookmarkPlus className="w-3 h-3" />
              <span>一致漢字へ一括配置</span>
            </button>
          </div>
          <div className="grid grid-cols-5 sm:grid-cols-6 gap-1 max-h-36 overflow-y-auto p-1 rounded-lg border bg-white dark:bg-[var(--fcs-surface-inset)] border-stone-200 dark:border-stone-800">
            {idsComponentMatches.slice(0, 60).map((hit) => (
              <button
                key={`ids_${hit.char}`}
                type="button"
                onClick={() => {
                  onSetWatermarkChar(hit.char);
                  setShowWatermark(true);
                  notify(`漢字「${hit.char}」(${hit.ids}) を下絵ガイドに設定しました`, 'info');
                }}
                title={`${hit.char} [${hit.ids}] (${hit.placement})`}
                className={`p-1 rounded text-sm font-serif font-bold transition-colors cursor-pointer ${
                  watermarkChar === hit.char
                    ? 'bg-emerald-700 text-white'
                    : isLight
                    ? 'bg-stone-50 hover:bg-emerald-100 text-stone-800 border border-stone-200'
                    : 'bg-[var(--fcs-surface)] hover:bg-[var(--fcs-surface-hover)] text-emerald-100 border border-[var(--fcs-border)]'
                }`}
              >
                {hit.char}
              </button>
            ))}
          </div>
        </div>
      )}

      {kanjiDbResults.map((radical) => {
        const isExpanded = selectedRadicalDbId === radical.id;
        return (
          <div
            key={radical.id}
            className={`rounded-xl border transition-colors overflow-hidden ${
              isExpanded
                ? isLight
                  ? 'bg-[var(--fcs-surface-card)] border-emerald-600 ring-1 ring-emerald-600/30'
                  : 'bg-[var(--fcs-surface-card)] border-emerald-500 ring-1 ring-emerald-500/30'
                : isLight
                ? 'bg-stone-50/60 border-stone-200 hover:border-emerald-300'
                : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] hover:border-emerald-700'
            }`}
          >
            {/* Radical Header Item */}
            <div
              onClick={() => setSelectedRadicalDbId(isExpanded ? '' : radical.id)}
              className="p-2.5 flex items-center justify-between cursor-pointer select-none"
            >
              <div className="flex items-center space-x-2.5 min-w-0">
                <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-700 text-white font-bold text-base shrink-0 font-serif">
                  {radical.char}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center space-x-1.5">
                    <span className="text-xs font-bold truncate text-stone-900 dark:text-emerald-100">
                      {radical.name}
                    </span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded font-medium bg-emerald-100 dark:bg-emerald-950/80 text-emerald-900 dark:text-emerald-300 shrink-0">
                      {radical.strokes}画
                    </span>
                  </div>
                  <div className="text-[10px] text-stone-500 dark:text-stone-400 truncate">
                    {radical.description}
                  </div>
                </div>
              </div>

              <div className="flex items-center space-x-1 shrink-0 ml-2">
                <span className="text-[10px] font-bold font-mono text-stone-500 dark:text-stone-400">
                  {radical.kanjiList.length}字
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-stone-400 transition-transform duration-200 ${
                    isExpanded ? 'rotate-180 text-emerald-600' : ''
                  }`}
                />
              </div>
            </div>

            {/* Expanded Kanji Grid & Action Controls */}
            {isExpanded && (
              <div
                className={`p-2.5 pt-0 border-t space-y-2 ${
                  isLight ? 'border-stone-100' : 'border-[var(--fcs-border)]'
                }`}
              >
                <div className="pt-2 flex items-center justify-between text-[10.5px]">
                  <span className="font-semibold text-stone-600 dark:text-stone-300">
                    収録漢字 ({radical.kanjiList.length}字):
                  </span>
                  {/* Load this radical into studio canvas for editing */}
                  <button
                    onClick={() => {
                      const preset = getStudioRadicalPresets().find(
                        (p) => p.char === radical.char || p.id === radical.id
                      );
                      if (preset) {
                        onLoadPreset(preset);
                      } else {
                        onCreateNewPart(
                          radical.category === 'basic' ? 'other' : (radical.category as PartCategory)
                        );
                      }
                    }}
                    className="text-stone-600 dark:text-stone-300 hover:text-emerald-700 dark:hover:text-emerald-400 font-bold hover:underline flex items-center space-x-1"
                    title="この部首をキャンバスに読み込んで作図編集"
                  >
                    <PenTool className="w-3 h-3" />
                    <span>部首作字編集</span>
                  </button>
                </div>

                {/* Primary 1-Click Batch Insert Action Button */}
                <button
                  onClick={() => onBatchInsertRadicalEntry(radical)}
                  className={`w-full py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center space-x-1.5 transition-colors ${
                    isLight
                      ? 'bg-emerald-800 hover:bg-emerald-900 text-white'
                      : 'bg-emerald-700 hover:bg-emerald-600 text-white'
                  }`}
                  title={`部首「${radical.name}」を主部首とする漢字 ${radical.kanjiList.length} 文字すべてに一括配置（既存文字は輪郭を追加合成）`}
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>全 {radical.kanjiList.length} 文字に部首を一括配置</span>
                </button>

                {/* Kanji Character Buttons Grid */}
                <div className="grid grid-cols-5 sm:grid-cols-6 gap-1.5 max-h-48 overflow-y-auto p-1 rounded-lg border bg-white dark:bg-[var(--fcs-surface-inset)] border-stone-200 dark:border-stone-800">
                  {radical.kanjiList.map((kanji, kIdx) => {
                    const isWatermark = watermarkChar === kanji;
                    const hasProjectGlyph =
                      project.glyphs && project.glyphs[kanji.codePointAt(0) || 0] !== undefined;
                    const idsStr = idsLoaded ? getKanjiIds(kanji) : undefined;

                    return (
                      <button
                        key={`${radical.id}_${kanji}_${kIdx}`}
                        onClick={() => {
                          onSetWatermarkChar(kanji);
                          setShowWatermark(true);
                          notify(`漢字「${kanji}」を下絵ガイドに設定しました`, 'info');
                        }}
                        className={`relative p-1.5 rounded-md text-base font-serif font-bold transition-colors flex flex-col items-center justify-center group/k ${
                          isWatermark
                            ? 'bg-emerald-700 text-white ring-2 ring-emerald-500'
                            : isLight
                            ? 'bg-stone-50 hover:bg-emerald-100 text-stone-800 border border-stone-200 hover:border-emerald-400'
                            : 'bg-[var(--fcs-surface)] hover:bg-[var(--fcs-surface-hover)] text-emerald-100 border border-[var(--fcs-border)] hover:border-emerald-500'
                        }`}
                        title={`「${kanji}」を下絵ガイドに設定 (U+${(kanji.codePointAt(0) || 0).toString(16).toUpperCase()})${idsStr ? ` [構造: ${idsStr}]` : ''}`}
                      >
                        <span>{kanji}</span>
                        {hasProjectGlyph && (
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-emerald-400 absolute top-0.5 right-0.5"
                            title="作成済みグリフ"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
