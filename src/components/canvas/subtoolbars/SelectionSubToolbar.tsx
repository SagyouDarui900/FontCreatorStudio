import React from 'react';
import {
  X,
  Layers,
  Wand2,
  PenTool,
  RotateCcw,
  FlipHorizontal,
  FlipVertical,
  RotateCw,
  Italic,
  Copy,
  Trash2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  Sparkles,
} from 'lucide-react';
import { ToolMode, PathContour } from '../../../types';
import { AlignDirection, DistributeDirection } from '../../../utils/geometry/alignment';

interface SelectionSubToolbarProps {
  toolMode: ToolMode;
  selectedContourIds: string[];
  setSelectedContourIds: (ids: string[]) => void;
  setSelectedContourId: (id: string | null) => void;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedHandleType: (t: 'node' | 'handleIn' | 'handleOut' | null) => void;
  showCanvasToast: (msg: string, sub?: string) => void;
  handleMergeSelectedContours: () => void;
  handleSubtractSelectedContours: () => void;
  handleIntersectSelectedContours: () => void;
  handleExcludeSelectedContours?: () => void;
  handleSmoothStrokeSelected: (strength?: 'mild' | 'standard' | 'strong', keepShape?: boolean) => void;
  handleConvertToCornersSelected: () => void;
  handleConvertToSmoothSelected: () => void;
  handleExpandStrokeSelected: () => void;
  handleReverseWindingSelected: () => void;
  handleFlipHSelected: () => void;
  handleFlipVSelected: () => void;
  handleRotateSelected: (deg: number) => void;
  handleSlantSelected: (deg: number) => void;
  handleDuplicateSelected: () => void;
  handleDeleteSelected: () => void;
  penStrokeWidth: number;
  smoothStrength: 'mild' | 'standard' | 'strong';
  smoothPreserveCorners: boolean;
  handleAlignSelected?: (direction: AlignDirection) => void;
  handleDistributeSelected?: (direction: DistributeDirection) => void;
  contours?: PathContour[];
  activeChar?: string;
  isGlyphLocked?: boolean;
  onRegisterSelectedAsCustomPart?: () => void;
  onOpenSimplifyPreview?: () => void;
}

export const SelectionSubToolbar: React.FC<SelectionSubToolbarProps> = ({
  toolMode,
  selectedContourIds,
  setSelectedContourIds,
  setSelectedContourId,
  setSelectedNodeId,
  setSelectedHandleType,
  showCanvasToast,
  handleMergeSelectedContours,
  handleSubtractSelectedContours,
  handleIntersectSelectedContours,
  handleExcludeSelectedContours,
  handleSmoothStrokeSelected,
  handleConvertToCornersSelected,
  handleConvertToSmoothSelected,
  handleExpandStrokeSelected,
  handleReverseWindingSelected,
  handleFlipHSelected,
  handleFlipVSelected,
  handleRotateSelected,
  handleSlantSelected,
  handleDuplicateSelected,
  handleDeleteSelected,
  penStrokeWidth,
  smoothStrength,
  smoothPreserveCorners,
  handleAlignSelected,
  handleDistributeSelected,
  contours,
  isGlyphLocked = false,
  onRegisterSelectedAsCustomPart,
  onOpenSimplifyPreview,
}) => {
  if (!((toolMode === 'select' || toolMode === 'node') && selectedContourIds.length > 0)) {
    return null;
  }

  const lockBtnClass = isGlyphLocked ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer';
  const twoOrMore = selectedContourIds.length >= 2;
  const threeOrMore = selectedContourIds.length >= 3;
  const needTwoDisabled = isGlyphLocked || !twoOrMore;
  const needThreeDisabled = isGlyphLocked || !threeOrMore;
  const twoOrMoreBtnClass = needTwoDisabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer';
  const threeOrMoreBtnClass = needThreeDisabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer';

  return (
    <div className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-stone-100 dark:bg-[var(--fcs-surface)] border border-stone-200 dark:border-stone-700 shrink-0">
      <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 pr-0.5 tabular-nums">
        選択中{selectedContourIds.length > 1 ? ` (${selectedContourIds.length}個)` : ''}:
      </span>
      <button
        type="button"
        onClick={() => {
          setSelectedContourIds([]);
          setSelectedContourId(null);
          setSelectedNodeId(null);
          setSelectedHandleType(null);
          showCanvasToast('選択を解除しました');
        }}
        className="px-1.5 py-0.5 rounded bg-stone-200 dark:bg-stone-700 text-stone-700 dark:text-stone-300 text-[10px] font-bold hover:bg-stone-300 dark:hover:bg-stone-600 flex items-center gap-0.5 mr-0.5 cursor-pointer"
        title="選択を解除 (Esc)"
      >
        <X className="w-2.5 h-2.5" />
        <span>解除</span>
      </button>

      {/* 1-Click Register to Custom Parts */}
      {contours && contours.length > 0 && onRegisterSelectedAsCustomPart && (
        <button
          type="button"
          disabled={isGlyphLocked}
          onClick={onRegisterSelectedAsCustomPart}
          className={`px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-600 text-stone-950 text-[10px] font-bold flex items-center space-x-1 mr-1 ${lockBtnClass}`}
          title="選択した輪郭を「マイ部首パーツ」として1クリック登録（他の文字で再利用可能）"
        >
          <Layers className="w-2.5 h-2.5 text-stone-950" />
          <span>部首登録</span>
        </button>
      )}

      {selectedContourIds.length >= 1 && (
        <button
          type="button"
          disabled={isGlyphLocked}
          onClick={handleMergeSelectedContours}
          className={`px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-bold flex items-center space-x-1 mr-1 ${lockBtnClass}`}
          title={
            selectedContourIds.length === 1
              ? '一筆書きの自己交差・ループによる重なり白抜きを自動解消'
              : '選択した複数のパスを合体し、重なり白抜きを解消'
          }
        >
          <Layers className="w-2.5 h-2.5" />
          <span>{selectedContourIds.length === 1 ? '白抜き解消' : '合体'}</span>
        </button>
      )}

      <button
        type="button"
        disabled={needTwoDisabled}
        onClick={handleSubtractSelectedContours}
        className={`px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold flex items-center space-x-1 mr-1 ${twoOrMoreBtnClass}`}
        title={
          twoOrMore
            ? '前面のパスで背面のパスを型抜き（差分）'
            : '型抜きには2つ以上のパスを選択してください'
        }
      >
        <span>型抜き</span>
      </button>
      <button
        type="button"
        disabled={needTwoDisabled}
        onClick={handleIntersectSelectedContours}
        className={`px-2 py-0.5 rounded bg-violet-600 hover:bg-violet-500 text-white text-[10px] font-bold flex items-center space-x-1 mr-1 ${twoOrMoreBtnClass}`}
        title={
          twoOrMore
            ? '重なった部分のみを抽出（交差）'
            : '交差には2つ以上のパスを選択してください'
        }
      >
        <span>交差</span>
      </button>
      {handleExcludeSelectedContours && (
        <button
          type="button"
          disabled={needTwoDisabled}
          onClick={handleExcludeSelectedContours}
          className={`px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-bold flex items-center space-x-1 mr-1 ${twoOrMoreBtnClass}`}
          title={
            twoOrMore
              ? '重なった部分をくり抜く（排他 / XOR）'
              : '排他には2つ以上のパスを選択してください'
          }
        >
          <span>排他</span>
        </button>
      )}

      {selectedContourIds.length >= 1 && handleAlignSelected && (
        <div className="flex items-center space-x-0.5 border-l border-stone-300 dark:border-stone-600 pl-1 mr-1">
          <button
            type="button"
            disabled={needTwoDisabled}
            onClick={() => handleAlignSelected('left')}
            className={`min-w-[30px] min-h-[30px] p-1.5 flex items-center justify-center rounded hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 ${twoOrMoreBtnClass}`}
            title={twoOrMore ? '左揃え' : '2つ以上のパスを選択すると整列できます'}
          >
            <AlignLeft className="w-3 h-3" />
          </button>
          <button
            type="button"
            disabled={needTwoDisabled}
            onClick={() => handleAlignSelected('centerH')}
            className={`min-w-[30px] min-h-[30px] p-1.5 flex items-center justify-center rounded hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 ${twoOrMoreBtnClass}`}
            title={twoOrMore ? '水平中央揃え' : '2つ以上のパスを選択すると整列できます'}
          >
            <AlignCenter className="w-3 h-3" />
          </button>
          <button
            type="button"
            disabled={needTwoDisabled}
            onClick={() => handleAlignSelected('right')}
            className={`min-w-[30px] min-h-[30px] p-1.5 flex items-center justify-center rounded hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 ${twoOrMoreBtnClass}`}
            title={twoOrMore ? '右揃え' : '2つ以上のパスを選択すると整列できます'}
          >
            <AlignRight className="w-3 h-3" />
          </button>
          <button
            type="button"
            disabled={needTwoDisabled}
            onClick={() => handleAlignSelected('top')}
            className={`min-w-[30px] min-h-[30px] p-1.5 flex items-center justify-center rounded hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 ${twoOrMoreBtnClass}`}
            title={twoOrMore ? '上揃え' : '2つ以上のパスを選択すると整列できます'}
          >
            <AlignStartVertical className="w-3 h-3" />
          </button>
          <button
            type="button"
            disabled={needTwoDisabled}
            onClick={() => handleAlignSelected('centerV')}
            className={`min-w-[30px] min-h-[30px] p-1.5 flex items-center justify-center rounded hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 ${twoOrMoreBtnClass}`}
            title={twoOrMore ? '垂直中央揃え' : '2つ以上のパスを選択すると整列できます'}
          >
            <AlignCenterVertical className="w-3 h-3" />
          </button>
          <button
            type="button"
            disabled={needTwoDisabled}
            onClick={() => handleAlignSelected('bottom')}
            className={`min-w-[30px] min-h-[30px] p-1.5 flex items-center justify-center rounded hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 ${twoOrMoreBtnClass}`}
            title={twoOrMore ? '下揃え' : '2つ以上のパスを選択すると整列できます'}
          >
            <AlignEndVertical className="w-3 h-3" />
          </button>
          <button
            type="button"
            disabled={isGlyphLocked}
            onClick={() => handleAlignSelected('emBoxCenterH')}
            className={`px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 ${lockBtnClass}`}
            title="全角仮想ボディの中央に配置"
          >
            全角中央
          </button>
          {handleDistributeSelected && (
            <>
              <button
                type="button"
                disabled={needThreeDisabled}
                onClick={() => handleDistributeSelected('horizontal')}
                className={`px-1 py-0.5 rounded text-[9px] font-bold bg-stone-200 dark:bg-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-300 ${threeOrMoreBtnClass}`}
                title={
                  threeOrMore
                    ? '水平等間隔に分布'
                    : '3つ以上のパスを選択すると等間隔に分布できます'
                }
              >
                等間隔H
              </button>
              <button
                type="button"
                disabled={needThreeDisabled}
                onClick={() => handleDistributeSelected('vertical')}
                className={`px-1 py-0.5 rounded text-[9px] font-bold bg-stone-200 dark:bg-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-300 ${threeOrMoreBtnClass}`}
                title={
                  threeOrMore
                    ? '垂直等間隔に分布'
                    : '3つ以上のパスを選択すると等間隔に分布できます'
                }
              >
                等間隔V
              </button>
            </>
          )}
        </div>
      )}

      <button
        type="button"
        disabled={isGlyphLocked}
        onClick={() => handleSmoothStrokeSelected(smoothStrength, smoothPreserveCorners)}
        className={`px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold flex items-center space-x-0.5 hover:bg-emerald-500 ${lockBtnClass}`}
        title="スムーズ化"
      >
        <Wand2 className="w-2.5 h-2.5" />
        <span>スムーズ</span>
      </button>
      {onOpenSimplifyPreview && (
        <button
          type="button"
          disabled={isGlyphLocked}
          onClick={onOpenSimplifyPreview}
          className={`px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px] font-bold flex items-center space-x-0.5 hover:bg-sky-500 whitespace-nowrap ${lockBtnClass}`}
          title="許容誤差スライダーとプレビュー付きでパスの頂点数を削減"
        >
          <Sparkles className="w-2.5 h-2.5" />
          <span>単純化…</span>
        </button>
      )}
      <button
        type="button"
        disabled={isGlyphLocked}
        onClick={handleConvertToCornersSelected}
        className={`px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 text-[10px] font-bold hover:bg-blue-100 ${lockBtnClass}`}
        title="角・直線に変換"
      >
        角化
      </button>
      <button
        type="button"
        disabled={isGlyphLocked}
        onClick={handleConvertToSmoothSelected}
        className={`px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 text-[10px] font-bold hover:bg-emerald-100 ${lockBtnClass}`}
        title="曲線に変換"
      >
        曲線化
      </button>
      <button
        type="button"
        disabled={isGlyphLocked}
        onClick={handleExpandStrokeSelected}
        className={`px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 text-[10px] font-bold hover:bg-sky-100 flex items-center space-x-0.5 ${lockBtnClass}`}
        title={`選択した線を太さ ${penStrokeWidth}px の輪郭に変換`}
      >
        <PenTool className="w-2.5 h-2.5" />
        <span>輪郭化</span>
      </button>
      <button
        type="button"
        disabled={isGlyphLocked}
        onClick={handleReverseWindingSelected}
        className={`px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 text-[10px] font-bold hover:bg-amber-100 flex items-center space-x-0.5 ${lockBtnClass}`}
        title="向き反転（時計回り/反時計回り）：重なりの白抜きと黒塗りを切り替え"
      >
        <RotateCcw className="w-2.5 h-2.5" />
        <span>向き反転</span>
      </button>
      <button
        type="button"
        disabled={isGlyphLocked}
        onClick={handleFlipHSelected}
        className={`min-w-[30px] min-h-[30px] p-1.5 flex items-center justify-center rounded hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 ${lockBtnClass}`}
        title="左右反転"
      >
        <FlipHorizontal className="w-3 h-3" />
      </button>
      <button
        type="button"
        disabled={isGlyphLocked}
        onClick={handleFlipVSelected}
        className={`min-w-[30px] min-h-[30px] p-1.5 flex items-center justify-center rounded hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 ${lockBtnClass}`}
        title="上下反転"
      >
        <FlipVertical className="w-3 h-3" />
      </button>
      <button
        type="button"
        disabled={isGlyphLocked}
        onClick={() => handleRotateSelected(45)}
        className={`px-1 py-0.5 rounded hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 text-[10px] font-bold flex items-center space-x-0.5 ${lockBtnClass}`}
        title="45度回転"
      >
        <RotateCw className="w-3 h-3" />
        <span>45°</span>
      </button>
      <button
        type="button"
        disabled={isGlyphLocked}
        onClick={() => handleRotateSelected(90)}
        className={`px-1 py-0.5 rounded hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 text-[10px] font-bold flex items-center space-x-0.5 ${lockBtnClass}`}
        title="90度回転"
      >
        <RotateCw className="w-3 h-3" />
        <span>90°</span>
      </button>
      <button
        type="button"
        disabled={isGlyphLocked}
        onClick={() => handleSlantSelected(10)}
        className={`min-w-[30px] min-h-[30px] p-1.5 flex items-center justify-center rounded hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 ${lockBtnClass}`}
        title="斜体 (+10°)"
      >
        <Italic className="w-3 h-3" />
      </button>
      <button
        type="button"
        disabled={isGlyphLocked}
        onClick={handleDuplicateSelected}
        className={`min-w-[30px] min-h-[30px] p-1.5 flex items-center justify-center rounded hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 ${lockBtnClass}`}
        title="複製"
      >
        <Copy className="w-3 h-3" />
      </button>
      <button
        type="button"
        disabled={isGlyphLocked}
        onClick={handleDeleteSelected}
        className={`min-w-[30px] min-h-[30px] p-1.5 flex items-center justify-center rounded hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 ${lockBtnClass}`}
        title="削除 (Delete)"
      >
        <Trash2 className="w-3 h-3" />
      </button>
    </div>
  );
};
