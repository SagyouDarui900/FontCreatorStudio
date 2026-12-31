import React from 'react';
import {
  X,
  Maximize2,
  RotateCcw,
  Trash2,
  PenTool,
  Ruler,
  HelpCircle,
  SlidersHorizontal,
} from 'lucide-react';
import { ToolMode, RulerMeasurement } from '../../../../types';
import { StatusZoomPercent } from './statusBarShared';

export interface MobileStatusBarProps {
  isLight: boolean;
  iconBtnClass: string;
  toolMode: ToolMode;
  isGlyphLocked: boolean;
  setIsMobileAuxMenuOpen: (val: boolean) => void;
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
  resetView: (mode?: 'fit' | 'width' | '100%') => void;
  zoom: number;
  showGuideAssist: boolean;
  handleToggleGuideAssist: (show?: boolean) => void;
}

export const MobileStatusBar: React.FC<MobileStatusBarProps> = ({
  isLight,
  iconBtnClass,
  toolMode,
  isGlyphLocked,
  setIsMobileAuxMenuOpen,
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
  resetView,
  zoom,
  showGuideAssist,
  handleToggleGuideAssist,
}) => {
  return (
    <div className="flex sm:hidden items-center justify-between w-full min-w-0 gap-1">
      <div className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setIsMobileAuxMenuOpen(true)}
          className={`h-8 px-2.5 rounded text-[11px] font-bold flex items-center gap-1 border shrink-0 ${
            isLight
              ? 'bg-white border-emerald-200 text-emerald-800'
              : 'bg-[var(--fcs-surface-card)] border-emerald-800 text-emerald-300'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>補助</span>
        </button>

        {rulerMeasurement ? (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleDrawRulerAsStroke?.();
              }}
              disabled={isGlyphLocked}
              className={`h-8 px-2 rounded bg-emerald-600 text-white text-[10.5px] font-bold flex items-center gap-0.5 ${
                isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
              }`}
              title="定規を直線として作成"
            >
              <PenTool className="w-3 h-3" />
              <span>直線</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleConvertRulerToGuideline?.();
              }}
              className="h-8 px-2 rounded bg-sky-600 text-white text-[10.5px] font-bold flex items-center gap-0.5"
              title="ガイド線を作成"
            >
              <Ruler className="w-3 h-3" />
              <span>ガイド</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setRulerMeasurement?.(null);
              }}
              className="h-8 w-8 rounded bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300 flex items-center justify-center"
              title="定規計測をクリア"
              aria-label="定規計測をクリア"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : toolMode === 'node' && selectedNodeCount > 0 ? (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={isGlyphLocked}
              onClick={() =>
                handleToggleNodeType?.(
                  selectedNodeCount > 1 ? undefined : selectedContourId || undefined,
                  selectedNodeCount > 1 ? undefined : selectedNodeId || undefined
                )
              }
              title="角 ⇄ スムーズ曲線を切替"
              aria-label="角と曲線を切り替え"
              className={`h-8 px-2 rounded text-[10.5px] bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-700 font-bold ${
                isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
              }`}
            >
              角⇄曲
            </button>
            <button
              type="button"
              disabled={isGlyphLocked}
              onClick={() => handleDeleteSelectedNode?.()}
              title="選択頂点を削除"
              aria-label="選択頂点を削除"
              className={`h-8 px-2 rounded text-[10.5px] bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-700 font-bold flex items-center gap-0.5 ${
                isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
              }`}
            >
              <Trash2 className="w-3 h-3" />
              <span>削除</span>
            </button>
          </div>
        ) : hasActivePenNodes ? (
          <div className="flex items-center gap-1 shrink-0">
            <span className="font-mono text-[10px] tabular-nums font-bold text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 rounded bg-emerald-500/15">
              {activePenNodeCount}点
            </span>
            {handleUndoPenNode && (
              <button
                type="button"
                onClick={handleUndoPenNode}
                title="直前の1点を削除 (Backspace / Delete)"
                className="h-8 px-2 rounded bg-stone-200 dark:bg-stone-800 text-stone-800 dark:text-stone-200 text-[10.5px] font-bold flex items-center gap-0.5"
              >
                <RotateCcw className="w-3 h-3" />
                <span>戻す</span>
              </button>
            )}
            {handleFinishPenContour && (
              <button
                type="button"
                disabled={isGlyphLocked || activePenNodeCount < 2}
                onClick={() => handleFinishPenContour(false)}
                title={isGlyphLocked ? '編集ロック中です' : `現在の開いたパスを太さ ${penStrokeWidth}px の線として確定`}
                className="h-8 px-2 rounded bg-sky-600 text-white text-[10.5px] font-bold disabled:opacity-40"
              >
                線確定
              </button>
            )}
            {handleFinishPenContour && activePenNodeCount >= 3 && (
              <button
                type="button"
                disabled={isGlyphLocked}
                onClick={() => handleFinishPenContour(true)}
                title={isGlyphLocked ? '編集ロック中です' : '始点につないで閉じた塗り輪郭として確定'}
                className={`h-8 px-2 rounded bg-emerald-700 text-white text-[10.5px] font-bold ${
                  isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
                }`}
              >
                閉じ確定
              </button>
            )}
            {handleResetPenContour && (
              <button
                type="button"
                onClick={handleResetPenContour}
                title="現在描いているパスを破棄 (Escape)"
                className="h-8 w-8 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 flex items-center justify-center"
                aria-label="パス破棄"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ) : null}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => resetView('100%')}
          title="等倍表示 (100%)"
          aria-label="等倍表示 (100%)"
          className={`h-8 px-1.5 rounded font-mono tabular-nums text-[10.5px] font-bold ${iconBtnClass}`}
        >
          <StatusZoomPercent zoom={zoom} />
        </button>
        <button
          type="button"
          onClick={() => resetView('fit')}
          className={`h-8 w-8 flex items-center justify-center rounded ${iconBtnClass}`}
          title="全体表示"
          aria-label="全体表示"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => resetView('width')}
          title="幅基準で拡大"
          aria-label="幅基準で拡大"
          className={`h-8 px-2 rounded text-[10.5px] font-bold ${iconBtnClass}`}
        >
          幅
        </button>
        <button
          type="button"
          data-guide-assist-toggle="true"
          aria-pressed={showGuideAssist}
          onClick={() => handleToggleGuideAssist(!showGuideAssist)}
          title="作図基準ガイド（凡例）を表示"
          className={`h-8 px-2 rounded border text-[10.5px] font-bold flex items-center gap-1 ${
            showGuideAssist
              ? 'bg-emerald-600 text-white border-emerald-600'
              : isLight
              ? 'bg-white border-emerald-200 text-emerald-800'
              : 'bg-[var(--fcs-surface-card)] border-emerald-800 text-emerald-300'
          }`}
        >
          <HelpCircle className="w-3.5 h-3.5" />
          <span>凡例</span>
        </button>
      </div>
    </div>
  );
};
