import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { ToolMode, ThemeClasses } from '../../types';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';
import { SHAPE_TOOL_GROUPS } from './toolbarConstants';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import { useCloseOnDesktopViewport } from '../canvas/overlays/useCloseOnDesktopViewport';

export interface MobileShapeMenuSheetProps {
  isOpen: boolean;
  onClose: () => void;
  sheetRef: React.RefObject<HTMLDivElement | null>;
  themeClasses: ThemeClasses;
  isLight: boolean;
  toolMode: ToolMode;
  setToolMode: (mode: ToolMode) => void;
  setLastSelectedShape: (shape: ToolMode) => void;
  SHAPE_TOOLS: { id: ToolMode; label: string; icon: any }[];
}

export const MobileShapeMenuSheet: React.FC<MobileShapeMenuSheetProps> = React.memo(({
  isOpen,
  onClose,
  sheetRef,
  themeClasses,
  isLight: _isLight,
  toolMode,
  setToolMode,
  setLastSelectedShape,
  SHAPE_TOOLS,
}) => {
  const { preferences } = useUserPreferences();
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocusTrap(dialogRef, isOpen, onClose);
  useCloseOnDesktopViewport(isOpen, onClose);

  if (!isOpen || typeof document === 'undefined') return null;

  const hiddenSet = new Set(preferences.hiddenShapes || []);
  const visibleShapes = SHAPE_TOOLS.filter((s) => !hiddenSet.has(s.id));
  const activeShapes = visibleShapes.length > 0 ? visibleShapes : SHAPE_TOOLS;
  const activeShapeIds = new Set(activeShapes.map((s) => s.id));

  return createPortal(
 <div className="sm:hidden fixed inset-0 z-50 flex flex-col justify-end" ref={sheetRef}>
 <div
 className="fixed inset-0 bg-black/60 anim-fade"
 onClick={() => onClose()}
 />
 <div
 ref={dialogRef}
 role="dialog"
 aria-modal="true"
 aria-label="幾何学図形ツールを選択"
 data-allow-native-scroll="true"
 className={`relative z-10 w-full rounded-t-2xl p-4 pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] border-t shadow-2xl max-h-[82dvh] flex flex-col overflow-hidden anim-slide-up pb-[calc(1rem+env(safe-area-inset-bottom,0px))] ${themeClasses.cardBg}`}
 >
 {/* Header */}
 <div className={`flex items-center justify-between pb-2.5 border-b mb-2.5 shrink-0 ${themeClasses.border}`}>
 <div className="flex items-center space-x-2">
 <span className={`font-extrabold text-sm ${themeClasses.accentText}`}>幾何学図形ツールを選択</span>
 <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${themeClasses.accentBadge}`}>全{activeShapes.length}種類</span>
 </div>
 <button
 type="button"
 onClick={() => onClose()}
 className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full ${themeClasses.textMuted} hover:opacity-100 bg-[var(--fcs-surface-subtle)] hover:bg-[var(--fcs-surface-hover)]`}
 title="閉じる"
 aria-label="閉じる"
 >
 <X className="w-5 h-5" />
 </button>
 </div>

 {/* Scrollable Shape Grid */}
 <div className="overflow-y-auto overscroll-contain touch-pan-y pr-1 flex-1 min-h-0 space-y-4 pb-2">
 {SHAPE_TOOL_GROUPS.map((group) => {
 const items = SHAPE_TOOLS.filter(
 (shape) => group.ids.includes(shape.id) && activeShapeIds.has(shape.id)
 );
 if (items.length === 0) return null;
 return (
 <div key={group.title}>
 <div className={`text-[11px] font-bold mb-1.5 px-1 ${themeClasses.textMuted}`}>
 {group.title} ({items.length}種類)
 </div>
 <div className="grid grid-cols-2 gap-2">
 {items.map((shape) => {
 const SIcon = shape.icon;
 const isSelected = toolMode === shape.id;
 return (
 <button
 key={shape.id}
 onClick={(e) => {
 e.stopPropagation();
 setLastSelectedShape(shape.id);
 setToolMode(shape.id);
 onClose();
 }}
 className={`flex items-center space-x-2.5 p-3 max-sm:p-2 rounded-xl text-xs max-sm:text-[11px] font-medium cursor-pointer border ${
 isSelected
 ? `${themeClasses.activeTool} font-bold border-transparent`
 : `bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)] ${themeClasses.textPrimary} ${themeClasses.border}`
 }`}
 >
 <SIcon className={`w-5 h-5 shrink-0 ${isSelected ? '' : themeClasses.accentText}`} />
 <span className="truncate min-w-0 flex-1">{shape.label.split(' ')[0]}</span>
 </button>
 );
 })}
 </div>
 </div>
 );
 })}
 </div>
 </div>
 </div>,
    document.body
  );
});

MobileShapeMenuSheet.displayName = 'MobileShapeMenuSheet';
