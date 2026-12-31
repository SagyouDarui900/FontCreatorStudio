import React from 'react';
import {
  X,
  RotateCcw,
  Trash2,
  Crosshair,
  PenTool,
  Ruler,
  Move,
  CornerDownLeft,
} from 'lucide-react';
import { ToolMode, RulerMeasurement } from '../../../../types';
import { TOOL_LABELS, StatusHoverCoordinates } from './statusBarShared';

export interface DesktopStatusCenterProps {
  toolMode: ToolMode;
  isSpacePressed: boolean;
  isShapeTool: boolean;
  isGlyphLocked: boolean;
  rulerMeasurement?: RulerMeasurement | null;
  setRulerMeasurement?: (val: RulerMeasurement | null) => void;
  handleDrawRulerAsStroke?: () => void;
  handleConvertRulerToGuideline?: () => void;
  selectedNodeCount: number;
  selectedNodeId?: string | null;
  selectedContourId?: string | null;
  handleDeleteSelectedNode?: () => void;
  handleToggleNodeType?: (contourId?: string, nodeId?: string) => void;
  hasActivePenNodes: boolean;
  activePenNodeCount: number;
  penStrokeWidth: number;
  handleFinishPenContour?: (closed: boolean) => void;
  handleUndoPenNode?: () => void;
  handleResetPenContour?: () => void;
  hasContextualCenterActions: boolean;
}

export const DesktopStatusCenter: React.FC<DesktopStatusCenterProps> = ({
  toolMode,
  isSpacePressed,
  isShapeTool,
  isGlyphLocked,
  rulerMeasurement,
  setRulerMeasurement,
  handleDrawRulerAsStroke,
  handleConvertRulerToGuideline,
  selectedNodeCount,
  selectedNodeId,
  selectedContourId,
  handleDeleteSelectedNode,
  handleToggleNodeType,
  hasActivePenNodes,
  activePenNodeCount,
  penStrokeWidth,
  handleFinishPenContour,
  handleUndoPenNode,
  handleResetPenContour,
  hasContextualCenterActions,
}) => {
  return (
    <div
      className={`flex-1 ${
        hasContextualCenterActions ? 'min-w-fit shrink-0' : 'min-w-[180px]'
      } flex items-center gap-2 overflow-x-auto no-scrollbar`}
    >
      <div className="h-3.5 w-[1px] bg-stone-300 dark:bg-emerald-800/80 shrink-0" />

      <div className="flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
        <span>{TOOL_LABELS[toolMode] || toolMode}</span>
        {isSpacePressed && (
          <span className="text-[10px] font-normal text-emerald-500">(Space)</span>
        )}
      </div>

      <StatusHoverCoordinates />

      {/* Ruler quick actions */}
      {rulerMeasurement ? (
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleDrawRulerAsStroke?.();
            }}
            disabled={isGlyphLocked}
            className={`h-5 px-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold flex items-center gap-1 transition-colors ${
              isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
            }`}
            title="定規で測ったラインを直線ストロークとして作成 (Enter)"
          >
            <PenTool className="w-2.5 h-2.5" />
            <span>直線化 (Enter)</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleConvertRulerToGuideline?.();
            }}
            className="h-5 px-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-bold flex items-center gap-1 transition-colors"
            title="定規の位置にガイド線を作成"
          >
            <Ruler className="w-2.5 h-2.5" />
            <span>ガイド線</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRulerMeasurement?.(null);
            }}
            title="定規計測をクリア"
            aria-label="定規計測をクリア"
            className="h-5 px-1.5 rounded bg-stone-200 hover:bg-stone-300 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 text-[10px] font-bold flex items-center gap-0.5 transition-colors"
          >
            <X className="w-2.5 h-2.5" />
          </button>
        </div>
      ) : toolMode === 'node' && selectedNodeCount > 0 ? (
        <div className="flex items-center gap-1 shrink-0">
          <Crosshair className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
          {selectedNodeCount > 1 && (
            <span className="font-mono text-[10px] tabular-nums font-bold text-emerald-700 dark:text-emerald-300">
              {selectedNodeCount}点選択
            </span>
          )}
          <button
            type="button"
            disabled={isGlyphLocked}
            onClick={() =>
              handleToggleNodeType?.(
                selectedNodeCount > 1 ? undefined : selectedContourId || undefined,
                selectedNodeCount > 1 ? undefined : selectedNodeId || undefined
              )
            }
            className={`h-5 px-1.5 rounded text-[10px] bg-sky-100 hover:bg-sky-200 dark:bg-sky-950 dark:hover:bg-sky-900 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-700 font-bold transition-colors ${
              isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
            }`}
            title="角 ⇄ スムーズ曲線を切替"
          >
            角⇄曲線
          </button>
          <button
            type="button"
            disabled={isGlyphLocked}
            onClick={() => handleDeleteSelectedNode?.()}
            className={`h-5 px-1.5 rounded text-[10px] bg-rose-100 hover:bg-rose-200 dark:bg-rose-950 dark:hover:bg-rose-900 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-700 font-bold flex items-center gap-0.5 transition-colors ${
              isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
            }`}
            title="選択頂点を削除 (Delete)"
          >
            <Trash2 className="w-2.5 h-2.5" />
            <span>削除</span>
          </button>
        </div>
      ) : hasActivePenNodes ? (
        <div className="flex items-center gap-1 shrink-0">
          <span className="font-mono text-[10px] tabular-nums font-bold text-emerald-700 dark:text-emerald-300 px-1 py-0.5 rounded bg-emerald-500/15">
            {activePenNodeCount}点
          </span>
          {handleUndoPenNode && (
            <button
              type="button"
              onClick={handleUndoPenNode}
              className="h-5 px-1.5 rounded bg-stone-200 hover:bg-stone-300 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 text-[10px] font-bold flex items-center gap-0.5 cursor-pointer"
              title="直前の1点を削除 (Backspace / Delete)"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>1点戻す</span>
            </button>
          )}
          {handleFinishPenContour && (
            <button
              type="button"
              disabled={isGlyphLocked || activePenNodeCount < 2}
              onClick={() => handleFinishPenContour(false)}
              className="h-5 px-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              title={isGlyphLocked ? '編集ロック中です' : `現在の開いたパスを太さ ${penStrokeWidth}px の線として確定`}
            >
              線確定
            </button>
          )}
          {handleFinishPenContour && activePenNodeCount >= 3 && (
            <button
              type="button"
              disabled={isGlyphLocked}
              onClick={() => handleFinishPenContour(true)}
              className={`h-5 px-1.5 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-[10px] font-bold flex items-center gap-0.5 ${
                isGlyphLocked ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
              }`}
              title={isGlyphLocked ? '編集ロック中です' : '始点につないで閉じた塗り輪郭として確定'}
            >
              <CornerDownLeft className="w-2.5 h-2.5" />
              <span>閉じ確定</span>
            </button>
          )}
          {handleResetPenContour && (
            <button
              type="button"
              onClick={handleResetPenContour}
              className="h-5 px-1.5 rounded hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 text-[10px] font-bold flex items-center gap-0.5 cursor-pointer"
              title="現在描いているパスを破棄 (Escape)"
            >
              <X className="w-2.5 h-2.5" />
              <span>破棄</span>
            </button>
          )}
        </div>
      ) : toolMode === 'trace_adjust' ? (
        <div className="flex items-center gap-1 text-[10px] font-bold text-blue-600 dark:text-blue-400 shrink-0">
          <Move className="w-3 h-3" />
          <span>ドラッグして下絵位置を移動</span>
        </div>
      ) : (
        <div className="hidden xl:flex items-center text-[10px] opacity-65 truncate">
          {toolMode === 'ruler' && 'ドラッグ計測 (Shift: 15° / Enter: 直線化)'}
          {toolMode === 'select' && '輪郭選択 (ドラッグ移動 / Shift: 複数選択)'}
          {toolMode === 'node' && '頂点ドラッグ / 線上クリックで追加 / Alt: ハンドル対称解除 / C: 角・曲線切替'}
          {toolMode === 'pen' && 'クリック: 頂点 / ドラッグ: ハンドル / 始点: 閉じる'}
          {toolMode === 'brush' && 'ドラッグ描画 (Shift: 水平垂直直線)'}
          {toolMode === 'eraser' && 'ドラッグ消去'}
          {toolMode === 'fill' && '閉じた白い隙間・穴をクリックで塗りつぶし'}
          {toolMode === 'hand' && 'ドラッグで表示領域を移動 (Space+ドラッグ)'}
          {isShapeTool && 'ドラッグ作成 (Shift: 正比率 / Alt: 中心基準)'}
        </div>
      )}
    </div>
  );
};
