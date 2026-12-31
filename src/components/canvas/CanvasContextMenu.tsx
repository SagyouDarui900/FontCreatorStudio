import React from 'react';
import { createPortal } from 'react-dom';
import { Lock } from 'lucide-react';
import { ToolMode } from '../../types';
import { isLightTheme, getThemeClasses, ThemeMode } from '../../utils/theme';
import { useCanvasContextMenuPosition } from './useCanvasContextMenuPosition';
import { CanvasContextPenAndNodeMenu } from './CanvasContextPenAndNodeMenu';
import { CanvasContextContourMenu } from './CanvasContextContourMenu';

export interface CanvasContextMenuProps {
  x: number;
  y: number;
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeMode;
  hasSelection: boolean;
  selectedContourCount: number;
  contourCount?: number;
  hasClipboard?: boolean;
  onCopySelected?: () => void;
  onPasteSelected?: () => void;
  onFlipH?: () => void;
  onFlipV?: () => void;
  onRotate?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  onRegisterRadical?: () => void;
  onConvertToQuadratic?: () => void;
  onConvertToCubic?: () => void;
  onReverseWinding?: () => void;
  onSelectPrevGlyph?: () => void;
  onSelectNextGlyph?: () => void;
  onSelectAllNodes?: () => void;
  toolMode?: ToolMode;
  selectedNodeCount?: number;
  onToggleNodeType?: () => void;
  onAddNode?: () => void;
  onDeleteSelectedNode?: () => void;
  onSimplifyPreview?: () => void;
  isGlyphLocked?: boolean;
  penInProgressNodeCount?: number;
  onFinishPenClosed?: () => void;
  onFinishPenStroke?: () => void;
  onUndoPenNode?: () => void;
  onResetPenContour?: () => void;
  onToggleActivePenLastNodeType?: () => void;
}

export const CanvasContextMenu: React.FC<CanvasContextMenuProps> = ({
  x,
  y,
  isOpen,
  onClose,
  theme,
  hasSelection,
  selectedContourCount,
  contourCount = 0,
  hasClipboard = false,
  onCopySelected,
  onPasteSelected,
  onFlipH,
  onFlipV,
  onRotate,
  onDuplicate,
  onDelete,
  onRegisterRadical,
  onConvertToQuadratic,
  onConvertToCubic,
  onReverseWinding,
  onSelectPrevGlyph,
  onSelectNextGlyph,
  onSelectAllNodes,
  toolMode: _toolMode,
  selectedNodeCount = 0,
  onToggleNodeType,
  onAddNode,
  onDeleteSelectedNode,
  onSimplifyPreview,
  isGlyphLocked = false,
  penInProgressNodeCount = 0,
  onFinishPenClosed,
  onFinishPenStroke,
  onUndoPenNode,
  onResetPenContour,
  onToggleActivePenLastNodeType,
}) => {
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);

  const { menuRef, pos } = useCanvasContextMenuPosition({
    x,
    y,
    isOpen,
    onClose,
    hasSelection,
    selectedContourCount,
    selectedNodeCount,
    contourCount,
    hasClipboard,
    penInProgressNodeCount,
  });

  if (!isOpen || typeof document === 'undefined') return null;

  const isPenDrawingMenu = _toolMode === 'pen' && penInProgressNodeCount > 0;
  const hasFollowupActions = Boolean(
    (onSelectAllNodes && contourCount > 0) ||
      (hasClipboard && onPasteSelected) ||
      onSelectPrevGlyph ||
      onSelectNextGlyph
  );

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label="キャンバス操作"
      tabIndex={-1}
      data-allow-native-scroll="true"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      className={`fixed z-[55] w-56 max-w-[calc(100vw-16px)] max-h-[calc(100dvh-16px)] overflow-y-auto overscroll-contain touch-pan-y rounded-md border shadow-2xl p-1 flex flex-col gap-0.5 text-xs anim-pop select-none focus:outline-none ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary} ${
        isLight ? 'shadow-stone-400/30' : 'shadow-black/60'
      }`}
    >
      {/* Selection context label */}
      <div className={`px-2 py-1 text-[10px] font-bold tracking-wider uppercase border-b mb-1 flex items-center justify-between gap-2 ${themeClasses.textMuted} ${themeClasses.border}`}>
        <span className="flex items-center gap-1">
          <span>キャンバス操作</span>
          {isGlyphLocked && (
            <span className="inline-flex items-center gap-0.5 text-amber-500">
              <Lock className="w-2.5 h-2.5" />
              ロック中
            </span>
          )}
        </span>
        {(isPenDrawingMenu || hasSelection || selectedNodeCount > 0) && (
          <span className={`font-mono tabular-nums ${themeClasses.accentText}`}>
            {isPenDrawingMenu
              ? `描画中 ${penInProgressNodeCount}点`
              : selectedNodeCount > 0
                ? `${selectedNodeCount}頂点`
                : `${selectedContourCount}個選択中`}
          </span>
        )}
      </div>

      <CanvasContextPenAndNodeMenu
        themeClasses={themeClasses}
        isPenDrawingMenu={isPenDrawingMenu}
        penInProgressNodeCount={penInProgressNodeCount}
        selectedNodeCount={selectedNodeCount}
        selectedContourCount={selectedContourCount}
        hasSelection={hasSelection}
        hasFollowupActions={hasFollowupActions}
        isGlyphLocked={isGlyphLocked}
        onClose={onClose}
        onFinishPenClosed={onFinishPenClosed}
        onFinishPenStroke={onFinishPenStroke}
        onToggleActivePenLastNodeType={onToggleActivePenLastNodeType}
        onUndoPenNode={onUndoPenNode}
        onResetPenContour={onResetPenContour}
        onToggleNodeType={onToggleNodeType}
        onAddNode={onAddNode}
        onDeleteSelectedNode={onDeleteSelectedNode}
      />

      <CanvasContextContourMenu
        themeClasses={themeClasses}
        hasSelection={hasSelection}
        contourCount={contourCount}
        hasClipboard={hasClipboard}
        hasFollowupActions={hasFollowupActions}
        isGlyphLocked={isGlyphLocked}
        onClose={onClose}
        onRegisterRadical={onRegisterRadical}
        onCopySelected={onCopySelected}
        onConvertToQuadratic={onConvertToQuadratic}
        onConvertToCubic={onConvertToCubic}
        onSimplifyPreview={onSimplifyPreview}
        onDuplicate={onDuplicate}
        onFlipH={onFlipH}
        onFlipV={onFlipV}
        onRotate={onRotate}
        onReverseWinding={onReverseWinding}
        onDelete={onDelete}
        onSelectAllNodes={onSelectAllNodes}
        onPasteSelected={onPasteSelected}
        onSelectPrevGlyph={onSelectPrevGlyph}
        onSelectNextGlyph={onSelectNextGlyph}
      />
    </div>,
    document.body
  );
};
