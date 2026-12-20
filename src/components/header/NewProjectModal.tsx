import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, X, Type, Save } from 'lucide-react';
import { FontProject } from '../../types';
import { ThemeMode, getThemeClasses } from '../../utils/theme';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';
import { useExternalModalPresence } from '../../contexts/ModalContext';
import { hasNonEmptyProjectData } from '../../utils/storageManager';

interface NewProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  isLight: boolean;
  theme?: ThemeMode;
  project: FontProject;
  glyphCount: number;
  newProjectName: string;
  setNewProjectName: (name: string) => void;
  onSaveAndReset: () => void;
  onResetWithoutSave: () => void;
}

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  isOpen,
  onClose,
  isLight,
  theme,
  project,
  glyphCount,
  newProjectName,
  setNewProjectName,
  onSaveAndReset,
  onResetWithoutSave,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  useExternalModalPresence(isOpen);
  useDialogFocusTrap(dialogRef, isOpen, onClose);

  if (!isOpen || typeof document === 'undefined') return null;
  const resolvedTheme: ThemeMode = theme ?? (isLight ? 'light' : 'dark');
  const themeClasses = getThemeClasses(resolvedTheme);

  const hasExistingData = hasNonEmptyProjectData(project) || glyphCount > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (hasExistingData) {
      onSaveAndReset();
    } else {
      onResetWithoutSave();
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-[80] anim-fade"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="新規プロジェクト作成・リセット"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:pb-5 border shadow-xl space-y-4 ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
      >
        <div className={`flex items-center justify-between border-b pb-3 ${themeClasses.border}`}>
          <div className={`flex items-center space-x-2 ${themeClasses.accentText}`}>
            <h3 className="text-base font-extrabold">新規プロジェクト作成・リセット</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className={`min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Current Project Info Summary Card */}
          <div
            className={`p-3 rounded-xl border text-xs space-y-1 ${themeClasses.cardBg} ${themeClasses.border}`}
          >
            <div className={`font-bold text-[10px] uppercase tracking-wider ${themeClasses.textMuted}`}>
              現在のフォントデータ
            </div>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className={`font-extrabold text-sm truncate ${themeClasses.textPrimary}`}>
                {project.metadata.familyName || '手書きフォント'}
              </span>
              <span className={`font-bold text-[11px] font-mono tabular-nums shrink-0 ${themeClasses.accentText}`}>
                作成済み: {glyphCount} 文字
              </span>
            </div>
          </div>

          {/* New Project Name Input */}
          <div className="space-y-1.5">
            <label
              htmlFor="new-project-name-input"
              className={`text-xs font-bold flex items-center space-x-1 ${themeClasses.textPrimary}`}
            >
              <Type className={`w-3.5 h-3.5 ${themeClasses.accentText}`} />
              <span>新しいフォントプロジェクト名</span>
            </label>
            <input
              id="new-project-name-input"
              type="text"
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              placeholder="例: 新規手書きフォント"
              className={`w-full px-3 py-2 rounded-xl text-xs border font-medium focus:outline-none focus:ring-2 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
            />
          </div>

          <p className={`text-xs opacity-85 leading-relaxed ${themeClasses.textMuted}`}>
            新しいプロジェクトを作成してキャンバスをリセットします。データ保護のため、<strong>「JSONバックアップを保存して新規作成」</strong>のご利用をお勧めします（保存せずにリセットする場合も、既存データがあれば自動バックアップを試みます）。
          </p>

          {/* Action Buttons */}
          <div className={`space-y-2 pt-2 border-t ${themeClasses.border}`}>
            {/* Primary: Backup JSON & Reset */}
            <button
              type={hasExistingData ? 'submit' : 'button'}
              onClick={hasExistingData ? undefined : onSaveAndReset}
              className={`w-full min-h-[44px] sm:min-h-0 py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center space-x-2 transition-colors active:scale-98 cursor-pointer ${themeClasses.accentBtn}`}
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>JSONバックアップを保存して新規作成 (推奨)</span>
            </button>

            <div className="flex items-center space-x-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className={`flex-1 min-h-[44px] sm:min-h-0 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
              >
                キャンセル
              </button>

              <button
                type={hasExistingData ? 'button' : 'submit'}
                onClick={hasExistingData ? onResetWithoutSave : undefined}
                className="flex-1 min-h-[44px] sm:min-h-0 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-colors active:scale-98 flex items-center justify-center space-x-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>保存せずに新規リセット</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
