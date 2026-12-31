import React from 'react';
import { Check, Lock } from 'lucide-react';
import { FontProject } from '../../types';
import { SlicedHandwritingCell } from '../../utils/handwritingSheet';
import { contoursToSvgPath } from '../../utils/path';
import { ThemeClasses } from '../../utils/theme';
import { ImportMode, WizardStep } from './types';

interface HandwritingReviewStepProps {
  themeClasses: ThemeClasses;
  project: FontProject;
  upm: number;
  baselineY: number;
  importMode: ImportMode;
  setImportMode: (mode: ImportMode) => void;
  setStep: (step: WizardStep) => void;
  slicedCells: SlicedHandwritingCell[];
  selectedIndices: Set<number>;
  isFullscreen: boolean;
  handleToggleCell: (index: number) => void;
  handleApplyImport: () => void;
}

export const HandwritingReviewStep: React.FC<HandwritingReviewStepProps> = ({
  themeClasses,
  project,
  upm,
  baselineY,
  importMode,
  setImportMode,
  setStep,
  slicedCells,
  selectedIndices,
  isFullscreen,
  handleToggleCell,
  handleApplyImport,
}) => {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-bold">取込方法:</span>
          <button
            type="button"
            onClick={() => setImportMode('addOnly')}
            className={`px-2.5 py-1 rounded-md border text-[11px] font-bold cursor-pointer ${
              importMode === 'addOnly'
                ? themeClasses.accentBtn
                : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
            }`}
          >
            空文字のみ追加（安全）
          </button>
          <button
            type="button"
            onClick={() => setImportMode('overwrite')}
            className={`px-2.5 py-1 rounded-md border text-[11px] font-bold cursor-pointer ${
              importMode === 'overwrite'
                ? 'bg-rose-600 text-white border-rose-600'
                : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
            }`}
          >
            既存を上書き（ロック保護）
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setStep('scan')}
            className={`px-2.5 py-1 rounded-md border text-[11px] font-bold cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
          >
            ← しきい値調整に戻る
          </button>
          <button
            type="button"
            disabled={selectedIndices.size === 0}
            onClick={handleApplyImport}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 ${themeClasses.accentBtn}`}
          >
            <Check className="w-4 h-4 shrink-0" />
            <span className="tabular-nums">選択した {selectedIndices.size}字を一括登録</span>
          </button>
        </div>
      </div>

      <div
        className={`grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 ${
          isFullscreen ? 'lg:grid-cols-8 xl:grid-cols-10' : ''
        } gap-2`}
      >
        {slicedCells.map((cell) => {
          const locked = Boolean(project.glyphs?.[cell.unicode]?.locked);
          const exists = (project.glyphs?.[cell.unicode]?.contours?.length ?? 0) > 0;
          const checked = selectedIndices.has(cell.index);
          const d = cell.contours.length > 0 ? contoursToSvgPath(cell.contours) : '';
          return (
            <button
              key={cell.index}
              type="button"
              disabled={cell.isEmpty || locked}
              onClick={() => handleToggleCell(cell.index)}
              className={`p-2 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                checked
                  ? `${themeClasses.accentBadge} border-emerald-500`
                  : `${themeClasses.cardBg} ${themeClasses.border}`
              }`}
            >
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-bold">{cell.char}</span>
                {locked ? (
                  <Lock className="w-3 h-3 text-amber-600" />
                ) : exists ? (
                  <span className="text-[9px] font-bold text-amber-700 dark:text-amber-300">既存</span>
                ) : checked ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : null}
              </div>
              <div className="aspect-square rounded border border-stone-200 dark:border-stone-700 bg-white flex items-center justify-center overflow-hidden">
                {d ? (
                  <svg viewBox={`0 0 ${upm} ${upm}`} className="w-full h-full text-stone-900">
                    <line
                      x1={0}
                      y1={baselineY}
                      x2={upm}
                      y2={baselineY}
                      stroke="#93c5fd"
                      strokeWidth={Math.max(4, upm * 0.005)}
                      strokeDasharray={`${Math.round(upm * 0.025)} ${Math.round(upm * 0.025)}`}
                    />
                    <path d={d} fill="currentColor" fillRule="nonzero" />
                  </svg>
                ) : (
                  <span className="text-[10px] text-stone-400">空</span>
                )}
              </div>
              <div className={`text-[9.5px] font-mono tabular-nums mt-1 ${themeClasses.textMuted}`}>
                {cell.isEmpty ? '検出なし' : `頂点 ${cell.nodeCount}`}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
