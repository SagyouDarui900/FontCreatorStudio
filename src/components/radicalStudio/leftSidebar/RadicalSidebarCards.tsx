import React from 'react';
import { Copy, Trash2, PenTool, ArrowRight } from 'lucide-react';
import { CustomPart, PathContour, RadicalPlacement } from '../../../types';
import { StudioRadicalPresetItem, CATEGORY_TABS } from '../types';
import { FontStyleOption } from '../../../utils/radicalExtractor';
import { GlyphPreviewSvg } from '../../GlyphPreviewSvg';

export interface PresetCardProps {
  radical: StudioRadicalPresetItem;
  isLoadedInCanvas: boolean;
  isLight: boolean;
  selectedFontStyle: FontStyleOption;
  selectedChar: string;
  insertPlacement: RadicalPlacement;
  isLoadingPreset: boolean;
  onLoadPreset: (preset: StudioRadicalPresetItem) => void | Promise<void>;
  onInsertPresetDirectly: (
    preset: StudioRadicalPresetItem,
    placement?: RadicalPlacement,
    isBackground?: boolean
  ) => void | Promise<void>;
}

export const PresetCard = React.memo<PresetCardProps>(({
  radical,
  isLoadedInCanvas,
  isLight,
  selectedFontStyle,
  selectedChar,
  insertPlacement,
  isLoadingPreset,
  onLoadPreset,
  onInsertPresetDirectly,
}) => {
  return (
    <div
      className={`p-2 rounded-lg border flex items-center space-x-2.5 transition-colors ${
        isLoadedInCanvas
          ? isLight
            ? 'bg-emerald-50/90 border-emerald-600 ring-1 ring-emerald-600/30'
            : 'bg-[var(--fcs-surface-active)] border-emerald-500 ring-1 ring-emerald-500/30'
          : isLight
          ? 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] hover:border-emerald-600 hover:bg-[var(--fcs-surface-card)]'
          : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] hover:border-emerald-600 hover:bg-[var(--fcs-surface-hover)]'
      }`}
    >
      <div
        onClick={() => onLoadPreset(radical)}
        className={`w-12 h-12 rounded-md border shrink-0 flex items-center justify-center cursor-pointer transition-colors ${
          isLoadedInCanvas
            ? isLight
              ? 'bg-emerald-100 border-emerald-500'
              : 'bg-[var(--fcs-surface-active)] border-emerald-600'
            : isLight
            ? 'bg-[var(--fcs-surface-card)] border-stone-200 hover:border-emerald-400'
            : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border-strong)] hover:border-emerald-600'
        }`}
        title={`クリックして「${radical.name}」を高精度ベクターとして読み込む`}
      >
        <span
          className="text-2xl leading-none select-none flex items-center justify-center font-normal"
          style={{
            fontFamily: selectedFontStyle.fontFamily,
            fontWeight: selectedFontStyle.fontWeight,
            color: isLoadedInCanvas
              ? (isLight ? '#064e3b' : '#34d399')
              : (isLight ? '#1f2937' : '#f0fdf4'),
          }}
        >
          {radical.char}
        </span>
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold truncate">
            {radical.name}
            <span className="font-normal text-[10px] text-stone-400 ml-1">({radical.char})</span>
          </span>
          <span
            className={`text-[9px] px-1.5 py-0.5 rounded font-medium shrink-0 ml-1 ${
              isLight
                ? 'bg-stone-100 text-stone-600'
                : 'bg-[var(--fcs-surface-hover)] text-emerald-300'
            }`}
          >
            {CATEGORY_TABS.find((c) => c.id === radical.category)?.label.split(' ')[0] || radical.category}
          </span>
        </div>
        <div className="text-[10px] text-stone-400 mt-0.5 truncate" title={radical.description}>
          {radical.description}
        </div>

        <div className="mt-1.5 flex items-center space-x-1.5">
          <button
            onClick={() => onLoadPreset(radical)}
            disabled={isLoadingPreset}
            className={`flex-1 py-1 px-1.5 rounded text-[10.5px] font-bold flex items-center justify-center space-x-1 transition-colors ${
              isLoadedInCanvas
                ? isLight
                  ? 'bg-emerald-700 text-white'
                  : 'bg-emerald-600 text-white'
                : isLight
                ? 'bg-emerald-100/80 text-emerald-950 hover:bg-emerald-200'
                : 'bg-[var(--fcs-surface-hover)] text-emerald-200 hover:bg-[var(--fcs-surface-hover)]'
            }`}
          >
            <PenTool className="w-3 h-3" />
            <span>{isLoadedInCanvas ? '編集中' : '工房で編集'}</span>
          </button>
          <button
            onClick={() => onInsertPresetDirectly(radical, insertPlacement, false)}
            className={`py-1 px-2 rounded text-[10.5px] font-bold flex items-center justify-center space-x-1 transition-colors ${
              isLight
                ? 'bg-stone-100 hover:bg-emerald-600 hover:text-white text-stone-800 border border-stone-200'
                : 'bg-[var(--fcs-surface-card)] hover:bg-emerald-500 hover:text-stone-950 text-emerald-200 border border-[var(--fcs-border)]'
            }`}
            title={`現在の文字「${selectedChar}」に高精度ベクターを挿入`}
          >
            <ArrowRight className="w-3 h-3" />
            <span>「{selectedChar}」へ挿入</span>
          </button>
        </div>
      </div>
    </div>
  );
});
PresetCard.displayName = 'PresetCard';

export interface CustomPartCardProps {
  part: CustomPart;
  isSelected: boolean;
  isLight: boolean;
  onSelect: (id: string) => void;
  onDuplicate: (part: CustomPart, e: React.MouseEvent) => void;
  onDelete: (id: string, e: React.MouseEvent) => void;
  contoursToSvgPath: (contours: PathContour[]) => string;
}

export const CustomPartCard = React.memo<CustomPartCardProps>(({
  part,
  isSelected,
  isLight,
  onSelect,
  onDuplicate,
  onDelete,
}) => {
  return (
    <div
      onClick={() => onSelect(part.id)}
      className={`group p-2 rounded-lg border flex items-center space-x-2.5 cursor-pointer transition-colors ${
        isSelected
          ? isLight
            ? 'bg-emerald-50 border-emerald-700 ring-1 ring-emerald-700/30'
            : 'bg-[var(--fcs-surface-active)] border-emerald-500 ring-1 ring-emerald-500/30'
          : isLight
          ? 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] hover:border-emerald-600 hover:bg-[var(--fcs-surface-card)]'
          : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] hover:border-emerald-600 hover:bg-[var(--fcs-surface-hover)]'
      }`}
    >
      <div
        className={`w-12 h-12 rounded-md border shrink-0 flex items-center justify-center p-0.5 ${
          isLight
            ? 'bg-[var(--fcs-surface-card)] border-stone-200'
            : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border-strong)]'
        }`}
      >
        {part.contours && part.contours.length > 0 ? (
          <GlyphPreviewSvg
            contours={part.contours}
            fill={isSelected ? (isLight ? '#064e3b' : '#34d399') : isLight ? '#1f2937' : '#ecfdf5'}
            className="w-full h-full"
          />
        ) : (
          <span className="text-[9px] text-stone-400 italic">空白</span>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold truncate">{part.name}</span>
          {part.category && (
            <span
              className={`text-[9px] px-1.5 py-0.5 rounded font-medium ${
                isLight ? 'bg-stone-100 text-stone-600' : 'bg-[var(--fcs-surface-hover)] text-emerald-300'
              }`}
            >
              {CATEGORY_TABS.find((c) => c.id === part.category)?.label.split(' ')[0] || part.category}
            </span>
          )}
        </div>
        <div className="text-[10px] text-stone-400 mt-0.5 flex items-center justify-between">
          <span>輪郭: {part.contours?.length || 0}本</span>
          <span>
            {new Date(part.updatedAt || part.createdAt).toLocaleDateString('ja-JP', {
              month: 'numeric',
              day: 'numeric',
            })}
          </span>
        </div>
      </div>

      <div className="flex flex-col space-y-1 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
        <button
          onClick={(e) => onDuplicate(part, e)}
          className="p-1 rounded hover:bg-emerald-100 dark:hover:bg-[var(--fcs-surface-hover)] text-stone-500 dark:text-stone-300"
          title="パーツを複製"
        >
          <Copy className="w-3 h-3" />
        </button>
        <button
          onClick={(e) => onDelete(part.id, e)}
          className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950/70 text-rose-500"
          title="パーツを削除"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
});
CustomPartCard.displayName = 'CustomPartCard';
