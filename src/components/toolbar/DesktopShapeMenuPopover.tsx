import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { ToolMode } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { SHAPE_TOOLS, SHAPE_TOOL_GROUPS } from './toolbarConstants';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';

export interface DesktopShapeMenuPopoverProps {
  isOpen: boolean;
  anchorTop: number;
  anchorLeft?: number;
  anchorRight?: number;
  onClose: () => void;
  toolMode: ToolMode;
  setToolMode: (mode: ToolMode) => void;
  setLastSelectedShape: (mode: ToolMode) => void;
  themeClasses: ThemeClasses;
  isLight: boolean;
  popoverRef?: React.RefObject<HTMLDivElement | null>;
}

export const DesktopShapeMenuPopover: React.FC<DesktopShapeMenuPopoverProps> = React.memo(({
  isOpen,
  anchorTop,
  anchorLeft,
  anchorRight,
  onClose,
  toolMode,
  setToolMode,
  setLastSelectedShape,
  themeClasses,
  isLight,
  popoverRef,
}) => {
  const { preferences } = useUserPreferences();
  if (!isOpen || typeof document === 'undefined') return null;

  const hiddenSet = new Set(preferences.hiddenShapes || []);
  const visibleShapes = SHAPE_TOOLS.filter((s) => !hiddenSet.has(s.id));
  const activeShapes = visibleShapes.length > 0 ? visibleShapes : SHAPE_TOOLS;
  const activeShapeIds = new Set(activeShapes.map((s) => s.id));

  const handleSelectShape = (shapeId: ToolMode) => {
    setLastSelectedShape(shapeId);
    setToolMode(shapeId);
    onClose();
  };

  return createPortal(
    <div
      ref={popoverRef}
      style={{
        top: `${anchorTop}px`,
        ...(anchorLeft !== undefined ? { left: `${anchorLeft}px` } : {}),
        ...(anchorRight !== undefined ? { right: `${anchorRight}px` } : {}),
        maxHeight: `min(calc(100dvh - 16px), calc(100dvh - ${anchorTop}px - 16px))`,
      }}
      className={`fixed inset-x-3 max-w-xs mx-auto sm:inset-x-auto sm:bottom-auto sm:fixed ${
        anchorLeft === undefined && anchorRight === undefined ? 'sm:left-13 md:left-14' : ''
      } sm:w-72 z-50 p-2.5 pb-6 rounded-xl border shadow-2xl overflow-y-auto overscroll-contain touch-pan-y ${themeClasses.cardBg}`}
    >
      <div className={`px-1 py-0.5 text-[11px] font-bold border-b mb-2 flex items-center justify-between ${themeClasses.border}`}>
        <span className={isLight ? 'text-emerald-800' : 'text-emerald-400'}>図形を選択</span>
        <div className="flex items-center space-x-2">
          <span className="text-[10px] font-normal opacity-60">全{activeShapes.length}種類</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="min-w-[36px] min-h-[36px] p-1 rounded-md flex items-center justify-center hover:bg-stone-200 dark:hover:bg-[#25362b] opacity-70 hover:opacity-100 cursor-pointer"
            title="閉じる"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {SHAPE_TOOL_GROUPS.map((group, groupIndex) => {
        const items = SHAPE_TOOLS.filter(
          (shape) => group.ids.includes(shape.id) && activeShapeIds.has(shape.id)
        );
        if (items.length === 0) return null;
        return (
          <div key={group.title} className={groupIndex < SHAPE_TOOL_GROUPS.length - 1 ? 'mb-2' : ''}>
            <div className="text-[10px] font-bold text-stone-400 dark:text-emerald-500/80 px-1 mb-1">
              {group.title} ({items.length}種類)
            </div>
            <div className="grid grid-cols-2 gap-1">
              {items.map((shape) => {
                const SIcon = shape.icon;
                const isSelected = toolMode === shape.id;
                return (
                  <button
                    key={shape.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectShape(shape.id);
                    }}
                    className={`flex items-center space-x-1.5 p-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                      isSelected
                        ? `${themeClasses.activeTool} font-bold`
                        : themeClasses.activeToolHover
                    }`}
                  >
                    <SIcon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{shape.label.split(' ')[0]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>,
    document.body
  );
});

DesktopShapeMenuPopover.displayName = 'DesktopShapeMenuPopover';
