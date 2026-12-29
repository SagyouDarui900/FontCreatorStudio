import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { ThemeMode, getThemeClasses } from '../utils/theme';

interface OfflineIndicatorProps {
  theme?: ThemeMode;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ theme = 'dark' }) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  const themeClasses = getThemeClasses(theme);

  return (
    <div
      role="status"
      className={`fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] sm:bottom-4 left-[calc(1rem+env(safe-area-inset-left,0px))] z-[25] flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium shadow-md max-sm:right-[calc(1rem+env(safe-area-inset-right,0px))] max-sm:max-w-[calc(100vw-32px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px))] ${themeClasses.modalBg} ${themeClasses.accentBorder} ${themeClasses.textPrimary}`}
    >
      <WifiOff className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
      <span className="max-sm:hidden">
        オフライン動作中 — キャッシュ・ローカル環境で作業できます。初回オフラインでは下絵フォントが使えない場合があります。オンライン時に一度表示した下絵フォントは次回以降も使えます
      </span>
      <span className="hidden max-sm:inline">オフライン動作中（ローカル保存は利用可能）</span>
    </div>
  );
};
