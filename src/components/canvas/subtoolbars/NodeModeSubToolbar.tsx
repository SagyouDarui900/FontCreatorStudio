import React from 'react';
import { Activity, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { SpiroPointType } from '../../../types';
import { getSpiroPointTypeLabel } from '../../../utils/path/stroke_modules/spiro';

const ACTIVE_TOGGLE =
  'bg-[var(--fcs-selection-color)] text-white border-[var(--fcs-selection-color)]';

const INACTIVE_TOGGLE =
  'bg-[var(--fcs-surface-card)] text-[var(--fcs-text-primary)] border-[var(--fcs-border)] hover:bg-[var(--fcs-surface-hover)]';

export interface NodeModeSubToolbarProps {
  nodeStyle: 'full' | 'clean' | 'selected_only';
  setNodeStyle: (s: 'full' | 'clean' | 'selected_only') => void;
  selectedNodeId: string | null;
  selectedNodeCount: number;
  selectedContourId: string | null;
  handleToggleNodeType: (contourId?: string, nodeId?: string) => void;
  handleAddNodeToSelected?: () => void;
  handleDeleteSelectedNode: () => void;
  isGlyphLocked: boolean;
  isLight: boolean;
  showTouchLoupe: boolean;
  handleToggleTouchLoupe?: () => void;
  onOpenSimplifyPreview?: () => void;
  hasContours: boolean;
  selectedSpiroPointType?: SpiroPointType | null;
  handleCycleSpiroPointType?: (contourId?: string, nodeId?: string) => void;
}

export const NodeModeSubToolbar: React.FC<NodeModeSubToolbarProps> = ({
  nodeStyle,
  setNodeStyle,
  selectedNodeId,
  selectedNodeCount,
  selectedContourId,
  handleToggleNodeType,
  handleAddNodeToSelected,
  handleDeleteSelectedNode,
  isGlyphLocked,
  isLight,
  showTouchLoupe,
  handleToggleTouchLoupe,
  onOpenSimplifyPreview,
  hasContours,
  selectedSpiroPointType = null,
  handleCycleSpiroPointType,
}) => (
  <div className="flex items-center space-x-1.5 ml-1 pl-1.5 border-l border-[var(--fcs-border)]">
    <div className="flex items-center bg-[var(--fcs-surface-inset)] p-0.5 rounded border border-[var(--fcs-border)] text-[10px]">
      <button
        type="button"
        onClick={() => setNodeStyle('clean')}
        aria-pressed={nodeStyle === 'clean'}
        className={`px-1.5 py-0.5 rounded font-medium cursor-pointer ${
          nodeStyle === 'clean'
            ? 'bg-[var(--fcs-surface-card)] text-[var(--fcs-accent-text)] font-bold'
            : 'text-[var(--fcs-text-muted)] hover:text-[var(--fcs-text-primary)]'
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
            ? 'bg-[var(--fcs-surface-card)] text-[var(--fcs-accent-text)] font-bold'
            : 'text-[var(--fcs-text-muted)] hover:text-[var(--fcs-text-primary)]'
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
            ? 'bg-[var(--fcs-surface-card)] text-[var(--fcs-accent-text)] font-bold'
            : 'text-[var(--fcs-text-muted)] hover:text-[var(--fcs-text-primary)]'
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
          showTouchLoupe ? ACTIVE_TOGGLE : INACTIVE_TOGGLE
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
            } ${INACTIVE_TOGGLE}`}
            title="選択頂点の次のセグメント中央に頂点を追加"
          >
            <Plus className="w-3 h-3 text-[var(--fcs-accent-text)]" />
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
);
