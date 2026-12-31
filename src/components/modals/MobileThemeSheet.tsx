import React from 'react';
import { Palette, X } from 'lucide-react';
import { ThemeClasses } from '../../types';
import { ThemeMode } from '../../utils/theme';
import { ThemePresetList } from '../header/ThemePresetList';

export interface MobileThemeSheetProps {
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  changeTheme: (mode: ThemeMode) => void;
  showToast: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  onClose: () => void;
}

export const MobileThemeSheet: React.FC<MobileThemeSheetProps> = ({
  theme,
  themeClasses,
  changeTheme,
  showToast,
  onClose,
}) => (
  <div className="sm:hidden fixed inset-0 z-[60] flex flex-col justify-end">
    <div
      className="fixed inset-0 bg-black/60"
      onClick={onClose}
    />
    <div
      role="dialog"
      aria-modal="true"
      aria-label="カラーテーマ設定"
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className={`relative z-10 w-full rounded-t-2xl p-4 border-t max-h-[85dvh] flex flex-col pb-[calc(1rem+env(safe-area-inset-bottom,0px))] ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
    >
      <div className="w-10 h-1 mx-auto mb-2.5 bg-current opacity-20" />
      <div className={`flex items-center justify-between pb-2.5 border-b mb-3 shrink-0 ${themeClasses.border}`}>
        <div className="flex items-center space-x-2">
          <Palette className={`w-5 h-5 ${themeClasses.accentText}`} />
          <span className="font-extrabold text-sm">カラーテーマ・目の保護設定</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="閉じる"
          className={`min-w-[44px] min-h-[44px] p-1.5 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
          title="閉じる"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="overflow-y-auto overscroll-contain pr-0.5 flex-1 min-h-0 custom-scrollbar">
        <ThemePresetList
          theme={theme}
          themeClasses={themeClasses}
          onSelectPreset={(presetId, presetName) => {
            changeTheme(presetId);
            showToast(`テーマを「${presetName}」に変更しました`, 'info');
            onClose();
          }}
        />
      </div>
    </div>
  </div>
);
