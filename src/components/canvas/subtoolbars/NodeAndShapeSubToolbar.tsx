import React from 'react';
import { Activity, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { SpiroPointType, ToolMode } from '../../../types';
import { getSpiroPointTypeLabel } from '../../../utils/path/stroke_modules/spiro';

interface NodeAndShapeSubToolbarProps {
  toolMode: ToolMode;
  nodeStyle: 'full' | 'clean' | 'selected_only';
  setNodeStyle: (s: 'full' | 'clean' | 'selected_only') => void;
  selectedNodeId: string | null;
  selectedNodeIds?: string[];
  selectedContourId: string | null;
  handleToggleNodeType: (contourId?: string, nodeId?: string) => void;
  handleAddNodeToSelected?: () => void;
  handleDeleteSelectedNode: () => void;
  isGlyphLocked?: boolean;
  isShapeTool: boolean;
  isShiftLockRatio: boolean;
  setIsShiftLockRatio: React.Dispatch<React.SetStateAction<boolean>>;
  isAltFromCenter: boolean;
  setIsAltFromCenter: React.Dispatch<React.SetStateAction<boolean>>;
  showCanvasToast: (msg: string, sub?: string) => void;
  isLight: boolean;
  showTouchLoupe?: boolean;
  handleToggleTouchLoupe?: () => void;
  brushWidth?: number;
  onChangeBrushWidth?: (w: number) => void;
  onOpenSimplifyPreview?: () => void;
  hasContours?: boolean;
  selectedSpiroPointType?: SpiroPointType | null;
  handleCycleSpiroPointType?: (contourId?: string, nodeId?: string) => void;
}

export const NodeAndShapeSubToolbar: React.FC<NodeAndShapeSubToolbarProps> = ({
  toolMode,
  nodeStyle,
  setNodeStyle,
  selectedNodeId,
  selectedNodeIds = [],
  selectedContourId,
  handleToggleNodeType,
  handleAddNodeToSelected,
  handleDeleteSelectedNode,
  isGlyphLocked = false,
  isShapeTool,
  isShiftLockRatio,
  setIsShiftLockRatio,
  isAltFromCenter,
  setIsAltFromCenter,
  showCanvasToast,
  isLight,
  showTouchLoupe = true,
  handleToggleTouchLoupe,
  brushWidth = 32,
  onChangeBrushWidth,
  onOpenSimplifyPreview,
  hasContours = false,
  selectedSpiroPointType = null,
  handleCycleSpiroPointType,
}) => {
  const selectedNodeCount =
    selectedNodeIds.length > 0 ? selectedNodeIds.length : selectedNodeId ? 1 : 0;
  return (
    <>
      {/* Node Tool options */}
      {toolMode === 'node' && (
        <div className="flex items-center space-x-1.5 ml-1 pl-1.5 border-l border-stone-200 dark:border-stone-700">
          <div className="flex items-center bg-stone-100 dark:bg-stone-800 p-0.5 rounded border border-stone-200 dark:border-stone-700 text-[10px]">
            <button
              type="button"
              onClick={() => setNodeStyle('clean')}
              aria-pressed={nodeStyle === 'clean'}
              className={`px-1.5 py-0.5 rounded font-medium cursor-pointer ${
                nodeStyle === 'clean'
                  ? 'bg-white dark:bg-stone-700 text-emerald-700 dark:text-emerald-300 font-bold'
                  : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
              title="小ドット表示"
            >
              形状優先
            </button>
            <button
              type="button"
              onClick={() => setNodeStyle('selected_only')}
              aria-pressed={nodeStyle === 'selected_only'}
              className={`px-1.5 py-0.5 rounded font-medium cursor-pointer ${
                nodeStyle === 'selected_only'
                  ? 'bg-white dark:bg-stone-700 text-emerald-700 dark:text-emerald-300 font-bold'
                  : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
              title="選択中のパーツのみ頂点を表示"
            >
              選択のみ
            </button>
            <button
              type="button"
              onClick={() => setNodeStyle('full')}
              aria-pressed={nodeStyle === 'full'}
              className={`px-1.5 py-0.5 rounded font-medium cursor-pointer ${
                nodeStyle === 'full'
                  ? 'bg-white dark:bg-stone-700 text-emerald-700 dark:text-emerald-300 font-bold'
                  : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
              title="詳細ボックスとハンドルを常時表示"
            >
              詳細
            </button>
          </div>

          {handleToggleTouchLoupe && (
            <button
              type="button"
              onClick={handleToggleTouchLoupe}
              aria-pressed={showTouchLoupe}
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
                showTouchLoupe
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-300 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-700'
              }`}
              title={`タッチ操作時の拡大鏡（ルーペ）: 現在 ${showTouchLoupe ? 'ON' : 'OFF'}（クリックで切替）`}
            >
              <Search className="w-3 h-3 shrink-0" />
              <span>拡大鏡: {showTouchLoupe ? 'ON' : 'OFF'}</span>
            </button>
          )}

          {selectedNodeCount > 0 && (
            <>
              <button
                type="button"
                disabled={isGlyphLocked}
                onClick={() =>
                  selectedNodeCount > 1
                    ? handleToggleNodeType(undefined, undefined)
                    : handleToggleNodeType(selectedContourId ?? undefined, selectedNodeId ?? undefined)
                }
                className={`px-2 py-0.5 rounded text-xs font-bold flex items-center space-x-1 ${
                  isGlyphLocked ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                } ${
                  isLight
                    ? 'bg-sky-100 text-sky-900 hover:bg-sky-200 border border-sky-300'
                    : 'bg-sky-950 text-sky-200 hover:bg-sky-900 border border-sky-700'
                }`}
                title="角ノードと曲線ノードを切り替え (Cキー / ノードダブルクリック)"
              >
                <Activity className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                <span>角 ⇄ 曲線</span>
                {selectedNodeCount > 1 && (
                  <span className="font-mono tabular-nums text-[10px] opacity-80">({selectedNodeCount}点)</span>
                )}
              </button>
              {handleAddNodeToSelected && (
                <button
                  type="button"
                  disabled={isGlyphLocked || !selectedContourId}
                  onClick={() => handleAddNodeToSelected()}
                  className={`px-2 py-0.5 rounded text-xs font-bold flex items-center space-x-1 border ${
                    isGlyphLocked || !selectedContourId
                      ? 'opacity-45 cursor-not-allowed'
                      : 'cursor-pointer'
                  } ${
                    isLight
                      ? 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100 border-emerald-300'
                      : 'bg-emerald-950 text-emerald-200 hover:bg-emerald-900 border-emerald-700'
                  }`}
                  title="選択頂点の次のセグメント中央に頂点を追加"
                >
                  <Plus className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span>中間点</span>
                </button>
              )}
              <button
                type="button"
                disabled={isGlyphLocked}
                onClick={() => handleDeleteSelectedNode()}
                className={`px-2 py-0.5 rounded text-xs font-bold flex items-center space-x-1 bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-200 hover:bg-rose-200 border border-rose-300 dark:border-rose-800 ${
                  isGlyphLocked ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                }`}
                title="選択したノードを削除 (Deleteキー)"
              >
                <Trash2 className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                <span>削除{selectedNodeCount > 1 ? `(${selectedNodeCount})` : ''}</span>
              </button>
              {selectedSpiroPointType && handleCycleSpiroPointType && (
                <button
                  type="button"
                  disabled={isGlyphLocked}
                  onClick={() =>
                    handleCycleSpiroPointType(selectedContourId ?? undefined, selectedNodeId ?? undefined)
                  }
                  className={`px-2 py-0.5 rounded text-xs font-bold flex items-center space-x-1 border whitespace-nowrap ${
                    isGlyphLocked ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                  } bg-sky-600 text-white border-sky-700 hover:bg-sky-500`}
                  title="選択中Spiro拘束点の種別を切替 (G4 → G2 → 角 → 左 → 右)"
                >
                  <span>Spiro: {getSpiroPointTypeLabel(selectedSpiroPointType)}</span>
                  {selectedNodeCount > 1 && (
                    <span className="font-mono tabular-nums text-[10px] opacity-85">({selectedNodeCount}点)</span>
                  )}
                </button>
              )}
            </>
          )}

          {onOpenSimplifyPreview && hasContours && (
            <button
              type="button"
              disabled={isGlyphLocked}
              onClick={onOpenSimplifyPreview}
              className={`px-2 py-0.5 rounded text-xs font-bold flex items-center space-x-1 bg-sky-600 text-white hover:bg-sky-500 whitespace-nowrap ${
                isGlyphLocked ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
              }`}
              title="許容誤差スライダーとプレビュー付きでパスを単純化"
            >
              <Sparkles className="w-3 h-3" />
              <span>単純化…</span>
            </button>
          )}
        </div>
      )}

      {/* Shape Tool modifier options */}
      {isShapeTool && (
        <div className="flex items-center space-x-1.5 ml-1 pl-1.5 border-l border-stone-200 dark:border-stone-700">
          {toolMode === 'line' && onChangeBrushWidth && (
            <div className="flex items-center space-x-1 bg-stone-100 dark:bg-stone-800 px-1.5 py-0.5 rounded border border-stone-200 dark:border-stone-700">
              <span className="text-[10px] font-bold text-stone-500 dark:text-stone-400">太さ:</span>
              <button
                type="button"
                onClick={() => onChangeBrushWidth(Math.max(4, (brushWidth || 32) - 4))}
                disabled={(brushWidth || 32) <= 4}
                className="w-5 h-5 rounded flex items-center justify-center bg-white dark:bg-stone-700 text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-stone-600 text-xs font-bold disabled:opacity-40 cursor-pointer"
                title="直線バーを細く (-4px)"
              >
                -
              </button>
              <span className="font-mono tabular-nums text-[11px] font-bold min-w-[34px] text-center text-emerald-700 dark:text-emerald-300">
                {brushWidth || 32}px
              </span>
              <button
                type="button"
                onClick={() => onChangeBrushWidth(Math.min(150, (brushWidth || 32) + 4))}
                disabled={(brushWidth || 32) >= 150}
                className="w-5 h-5 rounded flex items-center justify-center bg-white dark:bg-stone-700 text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-stone-600 text-xs font-bold disabled:opacity-40 cursor-pointer"
                title="直線バーを太く (+4px)"
              >
                +
              </button>
            </div>
          )}

          <button
            type="button"
            aria-pressed={isShiftLockRatio}
            onClick={() => {
              const next = !isShiftLockRatio;
              setIsShiftLockRatio(next);
              if (toolMode === 'line') {
                showCanvasToast(next ? '角度を45°刻みに固定しました' : '自由角度に切り替えました');
              } else {
                showCanvasToast(next ? '正方形・正円比率に固定しました' : '自由比率に切り替えました');
              }
            }}
            className={`px-2 py-0.5 rounded text-xs font-bold border flex items-center justify-center gap-1 cursor-pointer ${
              isShiftLockRatio
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-300 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-700'
            }`}
            title={
              toolMode === 'line'
                ? '45°角度スナップ固定 (ドラッグ中Shiftキーでも可能)'
                : '1:1 正方形・正円比率固定 (ドラッグ中Shiftキーでも可能)'
            }
          >
            <span className="hidden sm:inline">{toolMode === 'line' ? '角度:' : '比率:'}</span>
            <span>
              {toolMode === 'line'
                ? isShiftLockRatio
                  ? '45°固定'
                  : '自由角度'
                : isShiftLockRatio
                ? '正方形/正円固定'
                : '自由変形'}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={isAltFromCenter}
            onClick={() => {
              const next = !isAltFromCenter;
              setIsAltFromCenter(next);
              showCanvasToast(next ? '中心基準作図をONにしました' : '中心基準作図をOFFにしました');
            }}
            className={`flex px-2 py-0.5 rounded text-xs font-bold border items-center space-x-1 cursor-pointer ${
              isAltFromCenter
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 border-stone-300 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-700'
            }`}
            title="中心から作図 (ドラッグ中Altキーでも可能)"
          >
            <span>中心基準:</span>
            <span>{isAltFromCenter ? 'ON' : 'OFF'}</span>
          </button>
        </div>
      )}
    </>
  );
};
