import React from 'react';
import { Check } from 'lucide-react';

export interface CanvasToastNotificationProps {
  canvasToast: { message: string; subText?: string } | null;
  isLight: boolean;
  side?: 'left' | 'right';
  hasSelectionBar?: boolean;
}

export const CanvasToastNotification: React.FC<CanvasToastNotificationProps> = React.memo(({
  canvasToast,
  isLight,
  side = 'right',
  hasSelectionBar = false,
}) => {
  if (!canvasToast) return null;

  return (
    <div
      className={`absolute ${
        hasSelectionBar ? 'max-sm:bottom-16 sm:bottom-12' : 'bottom-12 sm:bottom-12'
      } ${
        side === 'left' ? 'left-2 sm:left-3' : 'right-2 sm:right-3'
      } z-30 pointer-events-none max-w-[calc(100vw-24px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px))] sm:max-w-sm`}
    >
      <div
        className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full sm:rounded-lg border shadow-md flex items-center gap-1.5 sm:gap-2 anim-pop transition-colors ${
          isLight
            ? 'bg-stone-900 border-stone-700 text-stone-100'
            : 'bg-[var(--fcs-surface)] border-emerald-600 text-emerald-100'
        }`}
      >
        <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400 shrink-0" />
        <div className="min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold leading-tight truncate">
            {canvasToast.message}
          </div>
          {canvasToast.subText && (
            <div className={`text-[9.5px] sm:text-[10px] font-normal leading-tight mt-0.5 truncate ${isLight ? 'text-stone-300' : 'text-emerald-300'}`}>
              {canvasToast.subText}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

CanvasToastNotification.displayName = 'CanvasToastNotification';
