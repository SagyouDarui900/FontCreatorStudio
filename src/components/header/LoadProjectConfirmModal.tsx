import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, FileJson, Save, Upload, X } from 'lucide-react';
import { ThemeMode, getThemeClasses } from '../../utils/theme';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';
import { useExternalModalPresence } from '../../contexts/ModalContext';

export interface PendingProjectLoadSummary {
  fileName: string;
  loadedName: string;
  loadedGlyphCount: number;
  loadedIvsCount: number;
  loadedKerningCount: number;
  loadedUpm: number;
  currentName: string;
  currentGlyphCount: number;
  currentIvsCount: number;
  hasExistingData: boolean;
  removedNotice: string | null;
}

interface LoadProjectConfirmModalProps {
  pendingLoad: PendingProjectLoadSummary | null;
  isLight: boolean;
  theme?: ThemeMode;
  onConfirmLoad: (backupJsonFirst: boolean) => void;
  onCancel: () => void;
}

export const LoadProjectConfirmModal: React.FC<LoadProjectConfirmModalProps> = ({
  pendingLoad,
  isLight,
  theme,
  onConfirmLoad,
  onCancel,
}) => {
  useExternalModalPresence(Boolean(pendingLoad));

  useEffect(() => {
    if (!pendingLoad) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.repeat) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [pendingLoad, onCancel]);

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocusTrap(dialogRef, Boolean(pendingLoad));

  if (!pendingLoad || typeof document === 'undefined') return null;
  const resolvedTheme: ThemeMode = theme ?? (isLight ? 'light' : 'dark');
  const themeClasses = getThemeClasses(resolvedTheme);

  return createPortal(
    <div
      className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-[80] anim-fade"
      onClick={onCancel}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="セーブデータ読み込みの確認"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:pb-5 border shadow-xl space-y-4 ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
      >
        <div className={`flex items-center justify-between border-b pb-3 ${themeClasses.border}`}>
          <div className={`flex items-center gap-2 ${themeClasses.accentText}`}>
            <FileJson className="w-4 h-4 shrink-0" />
            <h3 className="text-base font-extrabold">セーブデータ読み込みの確認</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="閉じる"
            className={`min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`p-3 rounded-xl border text-xs space-y-2 ${themeClasses.cardBg} ${themeClasses.border}`}>
          <div className={`font-bold text-[10px] uppercase tracking-wider ${themeClasses.textMuted}`}>
            読み込むセーブデータ
          </div>
          <div className="font-extrabold text-sm truncate" title={pendingLoad.fileName}>
            {pendingLoad.loadedName}（{pendingLoad.fileName}）
          </div>
          <div className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] tabular-nums ${themeClasses.textMuted}`}>
            <span className={`font-bold ${themeClasses.accentText}`}>
              収録グリフ: {pendingLoad.loadedGlyphCount} 文字
            </span>
            {pendingLoad.loadedIvsCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>IVS異体字: {pendingLoad.loadedIvsCount} 件</span>
              </>
            )}
            {pendingLoad.loadedKerningCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>カーニング: {pendingLoad.loadedKerningCount} 組</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>UPM: {pendingLoad.loadedUpm}</span>
          </div>
        </div>

        {pendingLoad.hasExistingData && (
          <div className={`p-3 rounded-xl border text-xs leading-relaxed flex items-start gap-2 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <div className="space-y-1">
              <div>
                現在のプロジェクト「<strong>{pendingLoad.currentName}</strong>」（{pendingLoad.currentGlyphCount} 文字
                {pendingLoad.currentIvsCount > 0 ? `・IVS ${pendingLoad.currentIvsCount} 件` : ''}）が置き換えられ、元に戻す履歴がリセットされます。
              </div>
              <div className={`text-[11px] ${themeClasses.textMuted}`}>
                「読み込む」実行時に、現在の作業データはローカルスナップショットへ自動バックアップされます。
              </div>
            </div>
          </div>
        )}

        {pendingLoad.removedNotice && (
          <div
            className={`p-3 rounded-xl border flex items-start gap-2 text-xs leading-relaxed ${
              isLight
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-amber-950/40 border-amber-800 text-amber-200'
            }`}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <div>{pendingLoad.removedNotice}</div>
          </div>
        )}

        <div className={`space-y-2 pt-2 border-t ${themeClasses.border}`}>
          {pendingLoad.hasExistingData && (
            <button
              type="button"
              onClick={() => onConfirmLoad(true)}
              className={`w-full min-h-[44px] sm:min-h-0 py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer ${themeClasses.accentBtn}`}
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>現在のデータをJSON保存して読み込む（推奨）</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onConfirmLoad(false)}
            className={`w-full min-h-[44px] sm:min-h-0 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              pendingLoad.hasExistingData
                ? `border ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`
                : themeClasses.accentBtn
            }`}
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>
              {pendingLoad.hasExistingData
                ? '読み込む（現在の作業を自動バックアップ）'
                : 'セーブデータを読み込む'}
            </span>
          </button>

          <button
            type="button"
            onClick={onCancel}
            className={`w-full min-h-[44px] sm:min-h-0 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
          >
            キャンセル
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
