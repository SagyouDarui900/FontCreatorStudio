import React, { useRef } from 'react';
import type { CustomPart, PartCategory, PathContour } from '../../types';
import { makeUniquePartName } from '../../utils/customParts';
import type { ThemeClasses } from '../../utils/theme';
import { useExternalModalPresence } from '../../contexts/ModalContext';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';
import type { PendingDuplicatePartSave } from './useCustomPartsPersistence';

export interface DuplicatePartConfirmDialogProps {
  pendingDuplicateSave: PendingDuplicatePartSave | null;
  onCancel: () => void;
  onApplySave: (contours: PathContour[], name: string, category?: PartCategory) => void;
  customParts: CustomPart[];
  themeClasses: ThemeClasses;
}

export const DuplicatePartConfirmDialog: React.FC<DuplicatePartConfirmDialogProps> = ({
  pendingDuplicateSave,
  onCancel,
  onApplySave,
  customParts,
  themeClasses,
}) => {
  const duplicateDialogRef = useRef<HTMLDivElement>(null);
  useExternalModalPresence(Boolean(pendingDuplicateSave));
  useDialogFocusTrap(duplicateDialogRef, Boolean(pendingDuplicateSave), onCancel);

  if (!pendingDuplicateSave) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
      onClick={onCancel}
    >
      <div
        ref={duplicateDialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-label="同名パーツの保存確認"
        tabIndex={-1}
        className={`w-full max-w-xs rounded-lg border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:pb-3 space-y-2 shadow-xl ${themeClasses.cardBg} ${themeClasses.border}`}
        onClick={(e) => e.stopPropagation()}
      >
        <p className={`text-xs font-bold ${themeClasses.textPrimary}`}>
          「{pendingDuplicateSave.name}」は既に存在します
        </p>
        <p className={`text-[11px] leading-relaxed ${themeClasses.textMuted}`}>
          上書きすると、既存のパーツの輪郭が置き換わります。別名で保存すると、末尾に番号を付けた新しいパーツとして保存します。
        </p>
        <div className="flex flex-col gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => {
              onApplySave(
                pendingDuplicateSave.contours,
                pendingDuplicateSave.name,
                pendingDuplicateSave.category
              );
              onCancel();
            }}
            className="px-3 py-1.5 rounded text-[11px] bg-emerald-800 text-white font-bold hover:bg-emerald-900 cursor-pointer"
          >
            上書き保存する
          </button>
          <button
            type="button"
            onClick={() => {
              const uniqueName = makeUniquePartName(
                pendingDuplicateSave.name,
                customParts.map((p) => p.name)
              );
              onApplySave(
                pendingDuplicateSave.contours,
                uniqueName,
                pendingDuplicateSave.category
              );
              onCancel();
            }}
            className={`px-3 py-1.5 rounded text-[11px] font-bold border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
          >
            別名で保存する
          </button>
          <button
            type="button"
            onClick={onCancel}
            className={`px-3 py-1.5 rounded text-[11px] cursor-pointer ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
          >
            キャンセル
          </button>
        </div>
      </div>
    </div>
  );
};
