import React, { useMemo } from 'react';
import { AlertTriangle, CheckSquare, Square } from 'lucide-react';
import { FontProject } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import {
  MissingRelatedGlyphCandidate,
  previewRelatedGlyphFromProject,
  GenerateSelectedRelatedOptions,
} from '../../utils/relatedGlyphGenerator';
import { contoursToSvgPath, normalizeGlyphContoursWinding } from '../../utils/path';
import { ModalSection } from '../modals/ModalSection';
import { KanaScope } from './types';

export type MissingWizardKindFilter = 'all' | 'dakuten' | 'smallKana';

interface MissingRelatedWizardPanelProps {
  project: FontProject;
  isLight: boolean;
  themeClasses: ThemeClasses;
  unitsPerEm: number;
  lockedSkippedCount: number;
  totalMissingCount: number;
  filteredCandidates: MissingRelatedGlyphCandidate[];
  selectedIds: Set<string>;
  kindFilter: MissingWizardKindFilter;
  onChangeKindFilter: (kind: MissingWizardKindFilter) => void;
  scopeFilter: KanaScope;
  onChangeScopeFilter: (scope: KanaScope) => void;
  onToggleCandidate: (id: string) => void;
  onSelectAllFiltered: () => void;
  onClearAllFiltered: () => void;
  synthesisOptions: GenerateSelectedRelatedOptions;
}

const KIND_LABELS: Record<MissingRelatedGlyphCandidate['kind'], string> = {
  dakuten: '濁音',
  handakuten: '半濁音',
  smallKana: '小書き',
};

export const MissingRelatedWizardPanel: React.FC<MissingRelatedWizardPanelProps> = ({
  project,
  isLight,
  themeClasses,
  unitsPerEm,
  lockedSkippedCount,
  totalMissingCount,
  filteredCandidates,
  selectedIds,
  kindFilter,
  onChangeKindFilter,
  scopeFilter,
  onChangeScopeFilter,
  onToggleCandidate,
  onSelectAllFiltered,
  onClearAllFiltered,
  synthesisOptions,
}) => {
  const previewSvgByCandidateId = useMemo(() => {
    const map = new Map<string, string>();
    for (const cand of filteredCandidates) {
      const preview = previewRelatedGlyphFromProject(project, cand, synthesisOptions);
      if (preview && preview.contours.length > 0) {
        map.set(cand.id, contoursToSvgPath(normalizeGlyphContoursWinding(preview.contours)));
      }
    }
    return map;
  }, [filteredCandidates, project, synthesisOptions]);

  const selectedFilteredCount = filteredCandidates.filter((c) => selectedIds.has(c.id)).length;

  return (
    <div className="flex flex-col gap-3">
      <ModalSection
        title="未作字の関連文字スキャン"
        badge={
          <span className={`ml-auto text-[11px] font-mono tabular-nums ${themeClasses.textMuted}`}>
            検出 {totalMissingCount} 字 / 選択 {selectedFilteredCount} 字
          </span>
        }
        themeClasses={themeClasses}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'all', label: 'すべて' },
                  { id: 'dakuten', label: '濁音・半濁音' },
                  { id: 'smallKana', label: '小書き' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeKindFilter(opt.id)}
                  className={`px-2.5 py-1 text-[11px] rounded font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    kindFilter === opt.id
                      ? themeClasses.accentBtn
                      : `${themeClasses.cardBg} border ${themeClasses.border} ${themeClasses.activeToolHover}`
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'all', label: '全仮名' },
                  { id: 'hiragana', label: 'ひらがな' },
                  { id: 'katakana', label: 'カタカナ' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeScopeFilter(opt.id)}
                  className={`px-2.5 py-1 text-[11px] rounded font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    scopeFilter === opt.id
                      ? themeClasses.activeTool
                      : `${themeClasses.cardBg} border ${themeClasses.border} ${themeClasses.activeToolHover}`
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onSelectAllFiltered}
              disabled={filteredCandidates.length === 0}
              className={`px-2.5 py-1 text-[11px] rounded border font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>表示中を全選択</span>
            </button>
            <button
              type="button"
              onClick={onClearAllFiltered}
              disabled={selectedFilteredCount === 0}
              className={`px-2.5 py-1 text-[11px] rounded border font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              <Square className="w-3.5 h-3.5" />
              <span>選択解除</span>
            </button>
          </div>
        </div>

        <p className={`mt-2 text-[11px] ${themeClasses.textMuted}`}>
          清音や通常かなが作字済みで、対応する濁音・半濁音・小書き文字が未作字のグリフを自動抽出しています。濁点・小書きタブのオフセットや書体設定をそのまま適用して生成します。
        </p>

        {lockedSkippedCount > 0 && (
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="tabular-nums">
              ロック保護中のため除外された未作字候補が {lockedSkippedCount} 件あります
            </span>
          </div>
        )}
      </ModalSection>

      <ModalSection
        title="生成候補プレビュー"
        badge={
          <span className={`ml-auto text-[11px] font-mono tabular-nums ${themeClasses.textMuted}`}>
            {filteredCandidates.length} 件
          </span>
        }
        themeClasses={themeClasses}
      >
        {filteredCandidates.length === 0 ? (
          <div className={`py-8 text-center text-xs ${themeClasses.textMuted}`}>
            {totalMissingCount === 0
              ? '作図済みの清音・通常かなから生成できる未作字の関連文字はありません。'
              : '現在のフィルタ条件に一致する未作字候補はありません。'}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 max-h-[380px] overflow-y-auto pr-1">
            {filteredCandidates.map((cand) => {
              const checked = selectedIds.has(cand.id);
              const svgPath = previewSvgByCandidateId.get(cand.id) || '';
              return (
                <label
                  key={cand.id}
                  className={`p-2 rounded-lg border flex flex-col gap-1.5 cursor-pointer transition-colors ${
                    checked
                      ? `${themeClasses.cardBg} ${themeClasses.accentBorder}`
                      : `${themeClasses.subtoolbarBg} ${themeClasses.border} opacity-75`
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleCandidate(cand.id)}
                        className="rounded accent-[var(--fcs-selection-color)] w-3.5 h-3.5 shrink-0"
                      />
                      <span className="font-bold truncate tabular-nums">
                        {cand.sourceChar} → {cand.targetChar}
                      </span>
                    </div>
                  </div>

                  <div
                    className={`h-20 rounded border flex items-center justify-center overflow-hidden ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                  >
                    {svgPath ? (
                      <svg viewBox={`0 0 ${unitsPerEm} ${unitsPerEm}`} className="w-16 h-16">
                        <path
                          d={svgPath}
                          fill={isLight ? '#1c1917' : '#34d399'}
                          fillRule="nonzero"
                        />
                      </svg>
                    ) : (
                      <span className={`text-lg font-bold opacity-30`}>{cand.targetChar}</span>
                    )}
                  </div>

                  <div className={`text-[10.5px] flex items-center gap-1 ${themeClasses.textMuted}`}>
                    <span>{KIND_LABELS[cand.kind]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      U+{cand.targetCode.toString(16).toUpperCase().padStart(4, '0')}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </ModalSection>
    </div>
  );
};
