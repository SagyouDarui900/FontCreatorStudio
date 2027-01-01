import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Layers, X } from 'lucide-react';
import { ThemeMode, getThemeClasses } from '../../utils/theme';
import type { TtcCollectionInfo } from '../../utils/font/ttcWriter';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';
import { useExternalModalPresence } from '../../contexts/ModalContext';

export interface PendingTtcSelection {
  fileName: string;
  info: TtcCollectionInfo;
}

interface TtcFacePickerModalProps {
  pendingTtc: PendingTtcSelection | null;
  theme?: ThemeMode;
  isLight: boolean;
  onSelectFace: (faceIndex: number) => void;
  onCancel: () => void;
}

export const TtcFacePickerModal: React.FC<TtcFacePickerModalProps> = ({
  pendingTtc,
  theme,
  isLight,
  onSelectFace,
  onCancel,
}) => {
  useExternalModalPresence(Boolean(pendingTtc));

  useEffect(() => {
    if (!pendingTtc) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [pendingTtc, onCancel]);

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocusTrap(dialogRef, Boolean(pendingTtc));

  if (!pendingTtc || typeof document === 'undefined') return null;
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
        aria-label="TTCコレクションから書体を選択"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-2xl p-5 border shadow-xl space-y-4 ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
      >
        <div className={`flex items-center justify-between border-b pb-3 ${themeClasses.border}`}>
          <div className={`flex items-center gap-2 ${themeClasses.accentText}`}>
            <Layers className="w-4 h-4 shrink-0" />
            <h3 className="text-base font-extrabold">TTC書体の選択</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="閉じる"
            className={`min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg flex items-center justify-center cursor-pointer ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className={`text-xs leading-relaxed ${themeClasses.textMuted}`}>
          <strong className={themeClasses.textPrimary}>{pendingTtc.fileName}</strong> には{' '}
          <span className="font-mono tabular-nums font-bold">{pendingTtc.info.faceCount}</span> 書体が含まれています。読み込む書体を選択してください。
        </p>

        <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-0.5">
          {pendingTtc.info.faces.map((face) => (
            <button
              key={face.index}
              type="button"
              onClick={() => onSelectFace(face.index)}
              className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              <div className="min-w-0">
                <div className="text-sm font-bold truncate">
                  {face.familyName} — {face.styleName}
                </div>
                <div className={`text-[11px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                  #{face.index} · {face.postScriptName} · {face.glyphCount} グリフ
                </div>
              </div>
              <span className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border shrink-0 ${themeClasses.accentBadge}`}>
                {face.isCff ? 'OTF' : 'TTF'}
              </span>
            </button>
          ))}
        </div>

        <div className={`pt-2 border-t ${themeClasses.border}`}>
          <button
            type="button"
            onClick={onCancel}
            className={`w-full min-h-[40px] py-2 rounded-xl text-xs font-semibold border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
          >
            キャンセル
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
