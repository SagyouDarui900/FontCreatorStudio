import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, PlusCircle, Replace, X } from 'lucide-react';
import { ThemeMode, getThemeClasses } from '../../utils/theme';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';
import { useExternalModalPresence } from '../../contexts/ModalContext';

export interface PendingFontImportSummary {
  fileName: string;
  familyName: string;
  totalImportedCount: number;
  overwriteCount: number;
  newOnlyCount: number;
  /** Imported Unicode Variation Sequence glyph variants. */
  ivsCount?: number;
  /** IVS variants not yet present in current project. */
  addableIvsCount?: number;
  /** Imported kerning pairs count. */
  kerningCount?: number;
  /** Imported GSUB vertical substitutions count. */
  verticalSubCount?: number;
  /** Imported GSUB ligature rules count. */
  ligatureCount?: number;
  /** Imported unencoded internal glyphs count. */
  internalGlyphCount?: number;
  /** Glyphs dropped because they have no Unicode value. */
  droppedNoUnicodeCount?: number;
  /** Glyphs dropped because another glyph already uses their Unicode. */
  droppedDuplicateUnicodeCount?: number;
  /** kern/GPOS pairs that could not be mapped. */
  droppedKerningCount?: number;
  /** A kern/GPOS table exists, but zero pairs could be imported. */
  kerningNotImported?: boolean;
}

interface ImportFontConfirmModalProps {
  pendingImport: PendingFontImportSummary | null;
  isLight: boolean;
  theme?: ThemeMode;
  onConfirmOverwrite: () => void;
  onConfirmAddOnly: () => void;
  onCancel: () => void;
}

export const ImportFontConfirmModal: React.FC<ImportFontConfirmModalProps> = ({
  pendingImport,
  isLight,
  theme,
  onConfirmOverwrite,
  onConfirmAddOnly,
  onCancel,
}) => {
  useExternalModalPresence(Boolean(pendingImport));

  useEffect(() => {
    if (!pendingImport) return;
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
  }, [pendingImport, onCancel]);

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocusTrap(dialogRef, Boolean(pendingImport));

  if (!pendingImport || typeof document === 'undefined') return null;
  const resolvedTheme: ThemeMode = theme ?? (isLight ? 'light' : 'dark');
  const themeClasses = getThemeClasses(resolvedTheme);
  const addableTotalCount = pendingImport.newOnlyCount + (pendingImport.addableIvsCount ?? 0);

  return createPortal(
    <div
      className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-[80] anim-fade"
      onClick={onCancel}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="フォント読み込み方法の確認"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:pb-5 border shadow-xl space-y-4 ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
      >
        <div className={`flex items-center justify-between border-b pb-3 ${themeClasses.border}`}>
          <div className={`flex items-center space-x-2 ${themeClasses.accentText}`}>
            <h3 className="text-base font-extrabold">フォント読み込み方法の確認</h3>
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

        <div
          className={`p-3 rounded-xl border text-xs space-y-2 ${themeClasses.cardBg} ${themeClasses.border}`}
        >
          <div className={`font-bold text-[10px] uppercase tracking-wider ${themeClasses.textMuted}`}>
            読み込み対象ファイル
          </div>
          <div className="font-extrabold text-sm truncate" title={pendingImport.fileName}>
            {pendingImport.familyName}（{pendingImport.fileName}）
          </div>
          <div className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 text-[11px] tabular-nums ${themeClasses.textMuted}`}>
            <span className={`font-bold ${themeClasses.accentText}`}>
              収録グリフ: {pendingImport.totalImportedCount} 文字
            </span>
            {(pendingImport.ivsCount ?? 0) > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold">IVS異体字: {pendingImport.ivsCount} 件</span>
              </>
            )}
            {(pendingImport.kerningCount ?? 0) > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold">カーニング: {pendingImport.kerningCount} ペア</span>
              </>
            )}
            {((pendingImport.verticalSubCount ?? 0) > 0 || (pendingImport.ligatureCount ?? 0) > 0) && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold">
                  GSUB置換: {(pendingImport.verticalSubCount ?? 0) + (pendingImport.ligatureCount ?? 0)} 件
                  {(pendingImport.internalGlyphCount ?? 0) > 0
                    ? `（非Unicode ${pendingImport.internalGlyphCount}件含む）`
                    : ''}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span
              className={`font-bold ${
                pendingImport.overwriteCount > 0
                  ? 'text-amber-500'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              既存と重複: {pendingImport.overwriteCount} 文字
            </span>
            <span aria-hidden="true">·</span>
            <span>新規追加分: {pendingImport.newOnlyCount} 文字</span>
          </div>
        </div>

        {pendingImport.overwriteCount > 0 ? (
          <div
            className={`p-3 rounded-xl border flex items-start gap-2 text-xs leading-relaxed ${
              isLight
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-amber-950/40 border-amber-800 text-amber-200'
            }`}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <div>
              <strong>{pendingImport.overwriteCount} 文字</strong>の既存データとフォント情報（メタデータ）が上書きされます。既存文字を保護する場合は「未作成の文字のみ追加」を選んでください（実行前に自動バックアップも作成されます）。
            </div>
          </div>
        ) : (
          <p className={`text-xs leading-relaxed ${themeClasses.textMuted}`}>
            既存のグリフと重複はありません。「上書きしてインポート」を選ぶとフォント基本情報（書体名・メトリクス）も読み込んだフォントの内容に更新されます。
          </p>
        )}

        {((pendingImport.droppedNoUnicodeCount ?? 0) > 0 ||
          (pendingImport.droppedDuplicateUnicodeCount ?? 0) > 0 ||
          (pendingImport.droppedKerningCount ?? 0) > 0 ||
          pendingImport.kerningNotImported) && (
          <div
            className={`p-3 rounded-xl border flex items-start gap-2 text-xs leading-relaxed ${
              isLight
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-amber-950/40 border-amber-800 text-amber-200'
            }`}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <div>
              読み込めなかった情報があります。
              {(pendingImport.droppedNoUnicodeCount ?? 0) > 0 && (
                <div>Unicodeを持たないグリフ {pendingImport.droppedNoUnicodeCount}件（.notdef・合字など）は除外されます。</div>
              )}
              {(pendingImport.droppedDuplicateUnicodeCount ?? 0) > 0 && (
                <div>重複するUnicodeのグリフ {pendingImport.droppedDuplicateUnicodeCount}件は除外されます（先に読み込んだものを採用）。</div>
              )}
              {(pendingImport.droppedKerningCount ?? 0) > 0 ? (
                <div>カーニング {pendingImport.droppedKerningCount}件は読み込まれません。</div>
              ) : (
                pendingImport.kerningNotImported && <div>カーニングは読み込まれません。</div>
              )}
            </div>
          </div>
        )}

        <div className={`space-y-2 pt-2 border-t ${themeClasses.border}`}>
          <button
            type="button"
            onClick={onConfirmOverwrite}
            className={`w-full min-h-[44px] sm:min-h-0 py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center space-x-2 transition-colors cursor-pointer ${themeClasses.accentBtn}`}
          >
            <Replace className="w-4 h-4 shrink-0" />
            <span>上書きしてインポート（{pendingImport.totalImportedCount} 文字・書体情報も更新）</span>
          </button>

          <button
            type="button"
            onClick={onConfirmAddOnly}
            disabled={addableTotalCount === 0}
            className={`w-full min-h-[44px] sm:min-h-0 py-2.5 px-3 rounded-xl text-xs font-bold border flex items-center justify-center space-x-2 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span>
              {addableTotalCount > 0
                ? `未作成の文字のみ追加（${pendingImport.newOnlyCount} 文字${(pendingImport.addableIvsCount ?? 0) > 0 ? ` + IVS ${pendingImport.addableIvsCount}件` : ''}・既存データ保持）`
                : '追加可能な新規文字がありません'}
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
