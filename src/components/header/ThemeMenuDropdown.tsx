import React, { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Palette, ChevronDown, X } from 'lucide-react';
import { ThemeMode, ResolvedThemeMode, getThemePreset, getThemeClasses } from '../../utils/theme';
import { useExternalModalPresence } from '../../contexts/ModalContext';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';
import { ThemePresetList } from './ThemePresetList';
import { useViewportWidth } from '../../utils/viewportLayout';

interface ThemeMenuDropdownProps {
  theme: ThemeMode;
  resolvedTheme?: ResolvedThemeMode;
  isLight: boolean;
  cardBgClass: string;
  isOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  onOpenMobileTheme?: () => void;
  onChangeTheme?: (mode: ThemeMode) => void;
  onToggleTheme: () => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  menuRef: React.RefObject<HTMLDivElement | null>;
  panelRef?: React.RefObject<HTMLDivElement | null>;
}

export const ThemeMenuDropdown: React.FC<ThemeMenuDropdownProps> = ({
  theme,
  resolvedTheme,
  isLight: _isLight,
  cardBgClass,
  isOpen,
  onToggleOpen,
  onClose,
  onOpenMobileTheme,
  onChangeTheme,
  onToggleTheme,
  notify,
  menuRef,
  panelRef,
}) => {
  const effectiveTheme = resolvedTheme ?? theme;
  const themeClasses = getThemeClasses(effectiveTheme);
  const viewportWidth = useViewportWidth();
  const localPanelRef = useRef<HTMLDivElement | null>(null);
  const triggerButtonRef = useRef<HTMLButtonElement | null>(null);

  useExternalModalPresence(isOpen);
  useDialogFocusTrap(localPanelRef, isOpen, onClose, {
    fallbackReturnFocusRef: triggerButtonRef,
  });

  const setCombinedPanelRef = useCallback(
    (node: HTMLDivElement | null) => {
      localPanelRef.current = node;
      if (panelRef) {
        panelRef.current = node;
      }
    },
    [panelRef]
  );

  useEffect(() => {
    return () => {
      if (panelRef) {
        panelRef.current = null;
      }
    };
  }, [panelRef]);

  const handleTriggerClick = () => {
    if (viewportWidth < 640 && onOpenMobileTheme) {
      onClose();
      onOpenMobileTheme();
      return;
    }
    onToggleOpen();
  };

  const handleSelectPreset = (presetId: ThemeMode, presetName: string) => {
    if (onChangeTheme) {
      onChangeTheme(presetId);
    } else {
      onToggleTheme();
    }
    notify(`テーマを「${presetName}」に変更しました`, 'info');
    onClose();
  };

  return (
    <div className="relative shrink-0" ref={menuRef}>
      <button
        ref={triggerButtonRef}
        type="button"
        onClick={handleTriggerClick}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label="カラーテーマ・目の保護の切り替え"
        className={`px-1 min-[375px]:px-1.5 h-8 sm:h-7 min-w-[28px] min-[375px]:min-w-[32px] sm:min-w-0 rounded-md flex items-center justify-center gap-1 border cursor-pointer ${cardBgClass} ${themeClasses.activeToolHover}`}
        title={`カラーテーマの切り替え（現在: ${getThemePreset(theme).name}）`}
      >
        <Palette className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${themeClasses.accentText}`} />
        <span className="hidden xl:inline text-[11px] font-bold truncate max-w-[96px]">
          {getThemePreset(theme).name}
        </span>
        <ChevronDown className="w-3 h-3 opacity-60 hidden xl:inline shrink-0" />
      </button>

      {/* Global Theme Selector Popover Menu */}
      {isOpen && typeof document !== 'undefined' && createPortal(
        <>
          <div
            className="fixed inset-0 z-50 bg-black/40"
            onClick={onClose}
          />
          <div
            ref={setCombinedPanelRef}
            role="dialog"
            aria-modal="true"
            aria-label="テーマ・目への優しさ設定"
            tabIndex={-1}
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className={`fixed right-[max(0.5rem,env(safe-area-inset-right,0px))] sm:right-[max(3.5rem,env(safe-area-inset-right,0px))] top-[calc(2.65rem+env(safe-area-inset-top,0px))] w-[calc(100vw-16px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px))] sm:w-80 max-w-sm rounded-xl border shadow-2xl z-[51] p-3 text-left ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
          >
            <div className={`px-1 py-1 border-b flex items-center justify-between mb-2 ${themeClasses.border}`}>
              <div className="flex items-center space-x-1.5">
                <Palette className={`w-4 h-4 ${themeClasses.accentText}`} />
                <span className="text-xs font-bold">テーマ・目への優しさ設定</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  triggerButtonRef.current?.focus({ preventScroll: true });
                }}
                aria-label="閉じる"
                className={`min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 sm:p-1 flex items-center justify-center rounded-lg cursor-pointer ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[min(640px,calc(100dvh-6.5rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)))] overflow-y-auto overscroll-contain touch-pan-y p-0.5 custom-scrollbar">
              <ThemePresetList
                theme={theme}
                themeClasses={themeClasses}
                onSelectPreset={handleSelectPreset}
                compact
              />
            </div>
          </div>
        </>,
        document.body
      )}
    </div>
  );
};
