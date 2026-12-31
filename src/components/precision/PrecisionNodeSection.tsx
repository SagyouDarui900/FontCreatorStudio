import React from 'react';
import { Move } from 'lucide-react';
import { BezierNode } from '../../types';

export interface PrecisionNodeSectionProps {
  activeNode: BezierNode;
  selectedHandleType: 'node' | 'handleIn' | 'handleOut' | null;
  isGlyphLocked: boolean;
  isLight: boolean;
  lockReason: string;
  lockedTitle: (action: string) => string;
  nodeXDraft: string;
  nodeYDraft: string;
  setNodeXDraft: (value: string) => void;
  setNodeYDraft: (value: string) => void;
  commitNodeCoordDraft: (axis: 'x' | 'y') => void;
  handleRoundNodeCoords: () => void;
  handleUpdateNodeProp: (key: 'x' | 'y' | 'type', value: any) => void;
}

export const PrecisionNodeSection: React.FC<PrecisionNodeSectionProps> = ({
  activeNode,
  selectedHandleType,
  isGlyphLocked,
  isLight,
  lockReason,
  lockedTitle,
  nodeXDraft,
  nodeYDraft,
  setNodeXDraft,
  setNodeYDraft,
  commitNodeCoordDraft,
  handleRoundNodeCoords,
  handleUpdateNodeProp,
}) => {
  return (
    <div className={`p-3 rounded-lg border ${isGlyphLocked ? 'opacity-65' : ''} ${isLight ? 'bg-white border-stone-200 shadow-xs' : 'bg-stone-900/60 border-stone-800'}`}>
      <div className="flex items-center justify-between gap-1 mb-2">
        <span className="font-bold flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 min-w-0">
          <Move className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {selectedHandleType === 'handleIn' || selectedHandleType === 'handleOut'
              ? '親アンカー座標'
              : '選択ノード座標'}
          </span>
          {(selectedHandleType === 'handleIn' || selectedHandleType === 'handleOut') && (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 shrink-0">
              {selectedHandleType === 'handleIn' ? '入力ハンドル選択中' : '出力ハンドル選択中'}
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={handleRoundNodeCoords}
          disabled={isGlyphLocked}
          className={`px-1.5 py-0.5 rounded text-[10px] font-mono border cursor-pointer disabled:cursor-not-allowed shrink-0 ${
            isLight ? 'bg-stone-100 hover:bg-stone-200 border-stone-300' : 'bg-stone-800 hover:bg-stone-700 border-stone-700'
          }`}
          title={lockedTitle('座標を整数値にスナップ')}
        >
          整数丸め
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 mb-2">
        <div className="min-w-0">
          <label className="text-[10px] text-stone-500 block mb-0.5 font-mono">X 座標</label>
          <input
            type="text"
            inputMode="numeric"
            aria-label="X 座標"
            disabled={isGlyphLocked}
            title={isGlyphLocked ? lockReason : undefined}
            value={nodeXDraft}
            onChange={(e) => setNodeXDraft(e.target.value)}
            onBlur={() => commitNodeCoordDraft('x')}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setNodeXDraft(String(Math.round(activeNode.x)));
                e.currentTarget.blur();
              }
            }}
            className={`w-full min-w-0 px-2 py-1 border rounded font-mono tabular-nums text-xs ${
              isLight ? 'bg-stone-50 border-stone-300 text-stone-900' : 'bg-stone-800 border-stone-700 text-stone-100'
            }`}
          />
        </div>
        <div className="min-w-0">
          <label className="text-[10px] text-stone-500 block mb-0.5 font-mono">Y 座標</label>
          <input
            type="text"
            inputMode="numeric"
            aria-label="Y 座標"
            disabled={isGlyphLocked}
            title={isGlyphLocked ? lockReason : undefined}
            value={nodeYDraft}
            onChange={(e) => setNodeYDraft(e.target.value)}
            onBlur={() => commitNodeCoordDraft('y')}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setNodeYDraft(String(Math.round(activeNode.y)));
                e.currentTarget.blur();
              }
            }}
            className={`w-full min-w-0 px-2 py-1 border rounded font-mono tabular-nums text-xs ${
              isLight ? 'bg-stone-50 border-stone-300 text-stone-900' : 'bg-stone-800 border-stone-700 text-stone-100'
            }`}
          />
        </div>
      </div>

      {/* Node Type: Corner vs Smooth */}
      <div className="flex items-center justify-between pt-1 border-t border-stone-200 dark:border-stone-800">
        <span className="text-[10px] text-stone-500">ハンドル連結</span>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => handleUpdateNodeProp('type', 'corner')}
            disabled={isGlyphLocked}
            title={lockedTitle('ハンドル連結を「角」に変更')}
            className={`px-2 py-0.5 rounded text-[10px] font-medium border cursor-pointer disabled:cursor-not-allowed ${
              activeNode.type === 'corner'
                ? 'bg-emerald-600 text-white border-transparent'
                : isLight
                ? 'bg-stone-100 text-stone-700 border-stone-300'
                : 'bg-stone-800 text-stone-300 border-stone-700'
            }`}
          >
            角 (Corner)
          </button>
          <button
            type="button"
            onClick={() => handleUpdateNodeProp('type', 'smooth')}
            disabled={isGlyphLocked}
            title={lockedTitle('ハンドル連結を「滑らか」に変更')}
            className={`px-2 py-0.5 rounded text-[10px] font-medium border cursor-pointer disabled:cursor-not-allowed ${
              activeNode.type === 'smooth'
                ? 'bg-emerald-600 text-white border-transparent'
                : isLight
                ? 'bg-stone-100 text-stone-700 border-stone-300'
                : 'bg-stone-800 text-stone-300 border-stone-700'
            }`}
          >
            滑らか (Smooth)
          </button>
        </div>
      </div>
    </div>
  );
};
