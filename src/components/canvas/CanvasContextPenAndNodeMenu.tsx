import React from 'react';
import {
  Trash2,
  Activity,
  Plus,
  Check,
  Undo2,
  PenTool,
} from 'lucide-react';
import { ThemeClasses } from '../../types';

export interface CanvasContextPenAndNodeMenuProps {
  themeClasses: ThemeClasses;
  isPenDrawingMenu: boolean;
  penInProgressNodeCount: number;
  selectedNodeCount: number;
  selectedContourCount: number;
  hasSelection: boolean;
  hasFollowupActions: boolean;
  isGlyphLocked: boolean;
  onClose: () => void;
  onFinishPenClosed?: () => void;
  onFinishPenStroke?: () => void;
  onToggleActivePenLastNodeType?: () => void;
  onUndoPenNode?: () => void;
  onResetPenContour?: () => void;
  onToggleNodeType?: () => void;
  onAddNode?: () => void;
  onDeleteSelectedNode?: () => void;
}

export const CanvasContextPenAndNodeMenu: React.FC<CanvasContextPenAndNodeMenuProps> = ({
  themeClasses,
  isPenDrawingMenu,
  penInProgressNodeCount,
  selectedNodeCount,
  selectedContourCount,
  hasSelection,
  hasFollowupActions,
  isGlyphLocked,
  onClose,
  onFinishPenClosed,
  onFinishPenStroke,
  onToggleActivePenLastNodeType,
  onUndoPenNode,
  onResetPenContour,
  onToggleNodeType,
  onAddNode,
  onDeleteSelectedNode,
}) => {
  return (
    <>
      {isPenDrawingMenu && (
        <>
          <div className={`px-2 py-0.5 text-[10px] font-bold uppercase flex items-center gap-1 ${themeClasses.textMuted}`}>
            <PenTool className="w-3 h-3 text-sky-500" />
            <span>ペンパス操作</span>
          </div>
          {onFinishPenClosed && penInProgressNodeCount >= 3 && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onFinishPenClosed();
                onClose();
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left font-bold text-emerald-600 dark:text-emerald-400 transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : 'hover:bg-emerald-500/10 cursor-pointer'
              }`}
            >
              <div className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5" />
                <span>閉じて輪郭を確定</span>
              </div>
              <span className="font-mono text-[10px] opacity-60">⇧↵</span>
            </button>
          )}
          {onFinishPenStroke && penInProgressNodeCount >= 2 && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onFinishPenStroke();
                onClose();
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <div className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>開いた線として確定</span>
              </div>
              <span className="font-mono text-[10px] opacity-60">Enter</span>
            </button>
          )}
          {onToggleActivePenLastNodeType && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onToggleActivePenLastNodeType();
                onClose();
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <div className="flex items-center gap-2">
                <Activity className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>最後の頂点を角⇄曲線</span>
              </div>
              <span className="font-mono text-[10px] opacity-60">C</span>
            </button>
          )}
          {onUndoPenNode && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onUndoPenNode();
                onClose();
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left ${themeClasses.activeToolHover} cursor-pointer transition-colors`}
            >
              <div className="flex items-center gap-2">
                <Undo2 className="w-3.5 h-3.5 text-stone-500" />
                <span>直前の頂点を戻す</span>
              </div>
              <span className="font-mono text-[10px] opacity-60">⌫</span>
            </button>
          )}
          {onResetPenContour && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onResetPenContour();
                onClose();
              }}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2">
                <Trash2 className="w-3.5 h-3.5" />
                <span>描画中のパスを破棄</span>
              </div>
              <span className="font-mono text-[10px] opacity-60">Esc</span>
            </button>
          )}
          {(selectedNodeCount > 0 || hasSelection || hasFollowupActions) && (
            <div className={`my-1 border-t ${themeClasses.border}`} />
          )}
        </>
      )}

      {selectedNodeCount > 0 && (
        <>
          <div className={`px-2 py-0.5 text-[10px] font-bold uppercase ${themeClasses.textMuted}`}>
            頂点操作 ({selectedNodeCount}点)
          </div>
          {onToggleNodeType && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onToggleNodeType();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <Activity className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>角 ⇄ スムーズ切替</span>
            </button>
          )}
          {onAddNode && selectedContourCount === 1 && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onAddNode();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <Plus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>中間頂点を追加</span>
            </button>
          )}
          {onDeleteSelectedNode && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onDeleteSelectedNode();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-rose-600 dark:text-rose-400 transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : 'hover:bg-rose-500/10 cursor-pointer'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>選択頂点を削除</span>
            </button>
          )}
          {(hasSelection || hasFollowupActions) && (
            <div className={`my-1 border-t ${themeClasses.border}`} />
          )}
        </>
      )}
    </>
  );
};
