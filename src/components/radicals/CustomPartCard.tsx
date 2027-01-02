import React from 'react';
import { Layers, Link2, Trash2 } from 'lucide-react';
import { CustomPart, PartCategory, PathContour } from '../../types';
import { GlyphPreviewSvg } from '../GlyphPreviewSvg';
import { ReverseComponentReferenceEntry } from '../../utils/componentRefs';
import { RadicalsDensity } from './types';
import { PART_CATEGORY_OPTIONS } from './CustomPartSaveForm';

export interface CustomPartCardProps {
  part: CustomPart;
  isLight: boolean;
  gridDensity: RadicalsDensity;
  refs?: ReverseComponentReferenceEntry[];
  currentContours: PathContour[];
  handleInsertWithPlacement: (
    contours: PathContour[],
    name?: string,
    category?: string,
    linkMeta?: { sourceType: 'customPart' | 'glyph'; sourceId: string }
  ) => void;
  handleSaveContoursAsPart: (
    contours: PathContour[],
    defaultName: string,
    options?: { overwriteExisting?: boolean; category?: PartCategory }
  ) => void;
  onBatchInsertCustomPart?: (part: CustomPart) => void;
  onPartCategoryChange: (part: CustomPart, category: PartCategory) => void;
  onOpenImpact: (part: CustomPart, entries: ReverseComponentReferenceEntry[]) => void;
  onRequestDelete: (part: CustomPart) => void;
  showNotice: (msg: string) => void;
}

export const CustomPartCard: React.FC<CustomPartCardProps> = ({
  part,
  isLight,
  gridDensity,
  refs,
  currentContours,
  handleInsertWithPlacement,
  handleSaveContoursAsPart,
  onBatchInsertCustomPart,
  onPartCategoryChange,
  onOpenImpact,
  onRequestDelete,
  showNotice,
}) => {
  const hasContours = part.contours && part.contours.length > 0;

  const handleCardActivate = () => {
    if (hasContours) {
      handleInsertWithPlacement(part.contours, part.name, part.category, {
        sourceType: 'customPart',
        sourceId: part.id,
      });
    } else {
      showNotice(`「${part.name}」には輪郭が未登録です。「文字割当」を押してください`);
    }
  };

  return (
    <div
      onClick={handleCardActivate}
      title={hasContours ? `${part.name} をキャンバスに挿入` : `${part.name}（未割当の名前枠）`}
      className={`relative flex flex-col justify-between ${
        gridDensity === 'compact' ? 'p-1.5' : 'p-2'
      } rounded-lg border overflow-hidden min-w-0 group transition-colors cursor-pointer ${
        isLight
          ? 'bg-white border-[var(--fcs-border)] hover:border-emerald-700 hover:bg-emerald-50/40 shadow-xs'
          : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] hover:border-emerald-500 hover:bg-[var(--fcs-surface-hover)]'
      }`}
    >
      {/* Card Top Actions Row (compact, non-overlapping) */}
      <div className="flex items-center justify-between gap-1 mb-1 min-w-0">
        {hasContours && onBatchInsertCustomPart ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onBatchInsertCustomPart(part);
            }}
            className={`p-0.5 rounded text-[9px] font-bold border transition-colors flex items-center justify-center cursor-pointer shrink-0 ${
              isLight
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-600 hover:text-white'
                : 'bg-[var(--fcs-surface)] border-emerald-700 text-emerald-300 hover:bg-emerald-600 hover:text-white'
            }`}
            title={`「${part.name}」を複数漢字へ一括流し込み`}
          >
            <Layers className="w-2.5 h-2.5 shrink-0" />
          </button>
        ) : (
          <span className="text-[8.5px] px-1 py-0.5 rounded font-bold bg-amber-100 text-amber-950 dark:bg-amber-950/60 dark:text-amber-200 whitespace-nowrap shrink-0 leading-none">
            枠
          </span>
        )}

        {refs && refs.length > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenImpact(part, refs);
            }}
            className={`px-1 py-0.5 rounded border text-[9px] font-mono font-bold flex items-center gap-0.5 cursor-pointer shrink-0 ${
              isLight
                ? 'bg-sky-50 border-sky-300 text-sky-800 hover:bg-sky-100'
                : 'bg-sky-950/60 border-sky-700 text-sky-200 hover:bg-sky-900'
            }`}
            title={`この部品をリンク参照中の ${refs.length} 文字を確認`}
          >
            <Link2 className="w-2.5 h-2.5 shrink-0" />
            <span>{refs.length}</span>
          </button>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRequestDelete(part);
          }}
          className="p-0.5 rounded hover:bg-red-100 dark:hover:bg-red-950/50 text-stone-400 hover:text-red-600 transition-colors cursor-pointer shrink-0"
          title="パーツを削除"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>

      {hasContours ? (
        /* Vector Contour Preview */
        <div className="flex flex-col items-center min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleCardActivate();
            }}
            aria-label={`${part.name} をキャンバスに挿入`}
            className="w-full flex flex-col items-center min-w-0 cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-[var(--fcs-selection-color)]"
          >
            <div
              className={`shrink-0 ${
                gridDensity === 'large'
                  ? 'w-14 h-14'
                  : gridDensity === 'compact'
                  ? 'w-8 h-8'
                  : 'w-11 h-11'
              } flex items-center justify-center p-0.5 bg-stone-50 dark:bg-[var(--fcs-surface-inset)] rounded border border-stone-100 dark:border-stone-800/60 overflow-hidden`}
            >
              <GlyphPreviewSvg
                contours={part.contours}
                fill={isLight ? '#1f2937' : '#ecfdf5'}
                className="w-full h-full"
              />
            </div>
            <span className="text-[9.5px] sm:text-[10px] font-bold mt-1 text-center w-full leading-[1.25] break-words line-clamp-2">
              {part.name}
            </span>
          </button>
          <select
            value={part.category ?? 'other'}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onPartCategoryChange(part, e.target.value as PartCategory)}
            className={`mt-1 w-full px-1 py-0.5 rounded border text-[9px] cursor-pointer ${
              isLight ? 'bg-white border-stone-200 text-stone-600' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-stone-300'
            }`}
            title="分類を変更（自動配置で使う）"
          >
            {PART_CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      ) : (
        /* Minimal Name Frame Badge & Actions */
        <div className="flex-1 flex flex-col justify-between gap-1.5 min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleCardActivate();
            }}
            aria-label={`${part.name}（未割当の名前枠）`}
            className="text-[10px] font-bold text-stone-800 dark:text-emerald-100 text-center w-full leading-[1.25] break-words line-clamp-2 cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-[var(--fcs-selection-color)]"
          >
            {part.name}
          </button>
          <select
            value={part.category ?? 'other'}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onPartCategoryChange(part, e.target.value as PartCategory)}
            className={`w-full px-1 py-0.5 rounded border text-[9px] cursor-pointer ${
              isLight ? 'bg-white border-stone-200 text-stone-600' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-stone-300'
            }`}
            title="分類を変更（自動配置で使う）"
          >
            {PART_CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          <div className="flex items-center">
            {currentContours.length > 0 ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleSaveContoursAsPart(currentContours, part.name, {
                    overwriteExisting: true,
                  });
                }}
                className="w-full min-w-0 text-[9.5px] font-bold py-1 px-1 rounded bg-emerald-800 text-white hover:bg-emerald-900 transition-colors text-center shadow-xs cursor-pointer whitespace-nowrap truncate"
                title="現在のキャンバスの文字をこの名前枠に保存"
              >
                文字割当
              </button>
            ) : (
              <span className="text-[9px] text-stone-400 block text-center w-full truncate">
                未割当
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
