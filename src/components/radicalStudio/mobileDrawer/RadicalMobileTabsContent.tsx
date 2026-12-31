import React from 'react';
import {
  Check,
  Copy,
  FileCode,
  FlipHorizontal,
  FlipVertical,
  Italic,
  Layers,
  Maximize2,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { CustomPart, PartCategory, RadicalPlacement } from '../../../types';
import { GlyphPreviewSvg } from '../../GlyphPreviewSvg';
import { getContoursBoundingBox } from '../../../utils/path';

export interface RadicalMobilePartsTabProps {
  isLight: boolean;
  activeCategory: PartCategory;
  parts: CustomPart[];
  selectedPartId: string;
  setSelectedPartId: (id: string) => void;
  handleCreateNewPart: (category?: PartCategory) => void;
  handleDuplicatePart: (part: CustomPart, e?: React.MouseEvent) => void;
  handleDeletePart: (id: string, e?: React.MouseEvent) => void;
}

export const RadicalMobilePartsTab: React.FC<RadicalMobilePartsTabProps> = ({
  isLight,
  activeCategory,
  parts,
  selectedPartId,
  setSelectedPartId,
  handleCreateNewPart,
  handleDuplicatePart,
  handleDeletePart,
}) => (
  <div className="space-y-3 pb-8">
    <div className="flex items-center justify-between">
      <span className="text-xs font-bold text-stone-600 dark:text-stone-400">
        パーツ構成 ({parts.length}個)
      </span>
      <button
        type="button"
        onClick={() => handleCreateNewPart(activeCategory)}
        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white flex items-center space-x-1"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>パーツ追加</span>
      </button>
    </div>

    <div className="space-y-2">
      {parts.map((part) => {
        const isSelected = part.id === selectedPartId;
        return (
          <div
            key={`m_part_${part.id}`}
            onClick={() => setSelectedPartId(part.id)}
            className={`p-3 rounded-xl border flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              isSelected
                ? 'bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-500 ring-1 ring-emerald-500'
                : isLight
                  ? 'bg-stone-50 border-stone-200 hover:bg-white'
                  : 'bg-[var(--fcs-surface-card)] border-stone-800 hover:bg-[var(--fcs-surface-hover)]'
            }`}
          >
            <div className="flex items-center space-x-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-white dark:bg-black/30 border border-stone-200 dark:border-stone-700 flex items-center justify-center shrink-0">
                <GlyphPreviewSvg
                  contours={part.contours || []}
                  fill={isLight ? '#047857' : '#34d399'}
                  className="w-6 h-6"
                />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{part.name}</div>
                <div className="text-[10px] text-stone-400">
                  輪郭 {part.contours?.length ?? 0}個
                </div>
              </div>
            </div>

            <div className="flex items-center space-x-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDuplicatePart(part);
                }}
                className="p-2 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 min-h-[44px] min-w-[44px] flex items-center justify-center"
                title="複製"
              >
                <Copy className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeletePart(part.id);
                }}
                className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 min-h-[44px] min-w-[44px] flex items-center justify-center"
                title="削除"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  </div>
);

export interface RadicalMobileTransformTabProps {
  activePart: CustomPart | null;
  activePartBbox: ReturnType<typeof getContoursBoundingBox> | null;
  handleScalePart: (factor: number) => void;
  handleRotatePart: (deg: number) => void;
  handleSlantPart: (deg: number) => void;
  handleFlipHPart: () => void;
  handleFlipVPart: () => void;
  handleCenterPartInCanvas: () => void;
  handleUnionPart?: () => void;
  handleExportPartSvg?: () => void;
  onClickImportSvg?: () => void;
}

export const RadicalMobileTransformTab: React.FC<RadicalMobileTransformTabProps> = ({
  activePart,
  activePartBbox,
  handleScalePart,
  handleRotatePart,
  handleSlantPart,
  handleFlipHPart,
  handleFlipVPart,
  handleCenterPartInCanvas,
  handleUnionPart,
  handleExportPartSvg,
  onClickImportSvg,
}) => (
  <div className="space-y-4 pb-8">
    <div className="text-xs font-bold text-stone-600 dark:text-stone-400">
      選択パーツの変形・配置調整
    </div>

    {activePart ? (
      <div className="space-y-3">
        {/* Scale */}
        <div className="p-3 rounded-xl border bg-stone-50 dark:bg-[var(--fcs-surface-card)] border-stone-200 dark:border-stone-800 space-y-1.5">
          <div className="flex justify-between text-xs font-bold">
            <span>拡大縮小 (Scale)</span>
            <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {activePartBbox && (activePartBbox.width > 0 || activePartBbox.height > 0)
                ? `${Math.round(activePartBbox.width)}×${Math.round(activePartBbox.height)}`
                : '空'}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[0.7, 0.85, 1.15, 1.3].map((sc) => (
              <button
                key={`scale_btn_${sc}`}
                type="button"
                onClick={() => handleScalePart(sc)}
                className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 transition-colors min-h-[44px]"
              >
                {sc > 1 ? `+${Math.round((sc - 1) * 100)}%` : `-${Math.round((1 - sc) * 100)}%`}
              </button>
            ))}
          </div>
        </div>

        {/* Rotate & Slant */}
        <div className="p-3 rounded-xl border bg-stone-50 dark:bg-[var(--fcs-surface-card)] border-stone-200 dark:border-stone-800 space-y-1.5">
          <div className="text-xs font-bold">回転・傾斜 (Rotate / Slant)</div>
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => handleRotatePart(-15)}
              className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>-15°</span>
            </button>
            <button
              type="button"
              onClick={() => handleRotatePart(15)}
              className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>+15°</span>
            </button>
            <button
              type="button"
              onClick={() => handleSlantPart(-10)}
              className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
            >
              <Italic className="w-3.5 h-3.5" />
              <span>左斜</span>
            </button>
            <button
              type="button"
              onClick={() => handleSlantPart(10)}
              className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
            >
              <Italic className="w-3.5 h-3.5" />
              <span>右斜</span>
            </button>
          </div>
        </div>

        {/* Mirror / Flip */}
        <div className="p-3 rounded-xl border bg-stone-50 dark:bg-[var(--fcs-surface-card)] border-stone-200 dark:border-stone-800 space-y-1.5">
          <div className="text-xs font-bold">反転・配置 (Flip / Center)</div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleFlipHPart}
              className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
              <span>左右反転</span>
            </button>
            <button
              type="button"
              onClick={handleFlipVPart}
              className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
            >
              <FlipVertical className="w-3.5 h-3.5" />
              <span>上下反転</span>
            </button>
            <button
              type="button"
              onClick={handleCenterPartInCanvas}
              className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>中央揃え</span>
            </button>
          </div>
        </div>

        {/* Union & SVG I/O */}
        {(handleUnionPart || handleExportPartSvg || onClickImportSvg) && (
          <div className="p-3 rounded-xl border bg-stone-50 dark:bg-[var(--fcs-surface-card)] border-stone-200 dark:border-stone-800 space-y-2">
            <div className="text-xs font-bold">合成・SVG入出力</div>
            {handleUnionPart && (
              <button
                type="button"
                onClick={handleUnionPart}
                disabled={!activePart.contours?.length}
                className="w-full py-2.5 rounded-lg text-xs font-bold bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white flex items-center justify-center space-x-1.5 min-h-[44px]"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>重なりを合体（白抜け防止）</span>
              </button>
            )}
            {(handleExportPartSvg || onClickImportSvg) && (
              <div className="grid grid-cols-2 gap-2">
                {handleExportPartSvg && (
                  <button
                    type="button"
                    onClick={handleExportPartSvg}
                    className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
                  >
                    <FileCode className="w-3.5 h-3.5" />
                    <span>SVG出力</span>
                  </button>
                )}
                {onClickImportSvg && (
                  <button
                    type="button"
                    onClick={onClickImportSvg}
                    className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>SVG読込</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    ) : (
      <div className="text-stone-400 text-xs text-center py-6">
        パーツを選択してください
      </div>
    )}
  </div>
);

export interface RadicalMobileComposeTabProps {
  isLight: boolean;
  selectedChar: string;
  activePart: CustomPart | null;
  insertPlacement: RadicalPlacement;
  setInsertPlacement?: (placement: RadicalPlacement) => void;
  linkAsComponent?: boolean;
  setLinkAsComponent?: (val: boolean) => void;
  handleQuickInsertPlacement: (placement: RadicalPlacement, closeAfter?: boolean) => void;
}

const PLACEMENT_OPTIONS = [
  { id: 'hen' as RadicalPlacement, label: '偏 (へん / 左側)' },
  { id: 'tsukuri' as RadicalPlacement, label: '旁 (つくり / 右側)' },
  { id: 'kanmuri' as RadicalPlacement, label: '冠 (かんむり / 上部)' },
  { id: 'ashi' as RadicalPlacement, label: '脚 (あし / 下部)' },
  { id: 'tare' as RadicalPlacement, label: '垂 (たれ / 左上)' },
  { id: 'nyo' as RadicalPlacement, label: '繞 (にょう / 左下)' },
  { id: 'kamae' as RadicalPlacement, label: '構 (かまえ / 外枠)' },
  { id: 'center_small' as RadicalPlacement, label: '中央 (縮小60%)' },
  { id: 'original' as RadicalPlacement, label: '全体 (等倍配置)' },
] as const;

export const RadicalMobileComposeTab: React.FC<RadicalMobileComposeTabProps> = ({
  isLight,
  selectedChar,
  activePart,
  insertPlacement,
  setInsertPlacement,
  linkAsComponent,
  setLinkAsComponent,
  handleQuickInsertPlacement,
}) => (
  <div className="space-y-3 pb-8">
    <div className="text-xs font-bold text-stone-600 dark:text-stone-400">
      現在の文字「{selectedChar}」へ部首を適用
    </div>

    {setLinkAsComponent && (
      <label
        className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer ${
          isLight
            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
            : 'bg-[var(--fcs-surface-active)] border-emerald-800/70 text-emerald-100'
        }`}
      >
        <input
          type="checkbox"
          checked={Boolean(linkAsComponent)}
          onChange={(e) => setLinkAsComponent(e.target.checked)}
          className="accent-emerald-700 cursor-pointer"
        />
        <span className="font-bold">部品としてリンク配置（更新時に連動）</span>
      </label>
    )}

    <div className="grid grid-cols-3 gap-2">
      {PLACEMENT_OPTIONS.map((plc) => (
        <button
          type="button"
          key={`m_plc_${plc.id}`}
          onClick={() => {
            setInsertPlacement?.(plc.id);
            handleQuickInsertPlacement(plc.id);
          }}
          disabled={!activePart || (activePart.contours?.length ?? 0) === 0}
          className={`p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 disabled:opacity-40 min-h-[54px] ${
            insertPlacement === plc.id
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-900 dark:text-emerald-200'
              : 'bg-white dark:bg-stone-800 border-stone-200 dark:border-stone-700'
          }`}
        >
          <span className="text-sm font-bold">{plc.label.split(' ')[0]}</span>
          <span className="text-[10px] text-stone-400">{plc.label.split(' ')[1]}</span>
        </button>
      ))}
    </div>

    <button
      type="button"
      onClick={() => handleQuickInsertPlacement(insertPlacement || 'original', true)}
      disabled={!activePart || (activePart.contours?.length ?? 0) === 0}
      className="w-full py-3 rounded-xl font-bold text-sm bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white flex items-center justify-center space-x-2 min-h-[48px]"
    >
      <Check className="w-4 h-4" />
      <span>「{selectedChar}」に挿入して閉じる</span>
    </button>
  </div>
);
