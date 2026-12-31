import React from 'react';
import {
  X,
  Check,
  PenTool,
  Paintbrush,
  Maximize2,
  Minimize2,
  Edit2,
  Shuffle,
  Activity,
  Settings,
  Circle,
  Diamond,
  Flame,
  Layers,
  ChevronRight,
} from 'lucide-react';
import { UserPenPreset } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { StudioTab } from './types';

export const PEN_STUDIO_TABS = [
  { id: 'basic' as StudioTab, label: '基本', icon: Paintbrush },
  { id: 'taper' as StudioTab, label: '入り抜き', icon: Diamond },
  { id: 'shape' as StudioTab, label: '形状', icon: Circle },
  { id: 'random' as StudioTab, label: 'ランダム', icon: Shuffle },
  { id: 'type' as StudioTab, label: 'タイプ', icon: Layers },
  { id: 'dynamic' as StudioTab, label: '動的', icon: Activity },
  { id: 'texture' as StudioTab, label: '質感', icon: Flame },
  { id: 'settings' as StudioTab, label: '設定', icon: Settings },
];

interface PenPresetsModalHeaderProps {
  themeClasses: ThemeClasses;
  presetsCount: number;
  showPresetDrawer: boolean;
  setShowPresetDrawer: React.Dispatch<React.SetStateAction<boolean>>;
  isRenaming: boolean;
  setIsRenaming: React.Dispatch<React.SetStateAction<boolean>>;
  renameInput: string;
  setRenameInput: React.Dispatch<React.SetStateAction<string>>;
  applyRename: (rawName: string) => void;
  workingPresetName: string;
  isDefaultPreset: boolean;
  mobileView: 'params' | 'scratchpad';
  setMobileView: React.Dispatch<React.SetStateAction<'params' | 'scratchpad'>>;
  isFullscreen: boolean;
  setIsFullscreen: React.Dispatch<React.SetStateAction<boolean>>;
  onClose: () => void;
}

export const PenPresetsModalHeader: React.FC<PenPresetsModalHeaderProps> = ({
  themeClasses,
  presetsCount,
  showPresetDrawer,
  setShowPresetDrawer,
  isRenaming,
  setIsRenaming,
  renameInput,
  setRenameInput,
  applyRename,
  workingPresetName,
  isDefaultPreset,
  mobileView,
  setMobileView,
  isFullscreen,
  setIsFullscreen,
  onClose,
}) => (
  <div className={`px-3.5 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] sm:px-5 sm:py-2.5 border-b flex items-center justify-between gap-2 shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}>
    <div className="flex items-center space-x-2 sm:space-x-3 min-w-0">
      <button
        type="button"
        onClick={() => setShowPresetDrawer((prev) => !prev)}
        className={`p-1.5 rounded-lg transition-colors flex items-center space-x-1 cursor-pointer shrink-0 ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
        title="プリセット一覧を開く"
      >
        <span className="text-xs font-bold">ブラシ ({presetsCount})</span>
        <ChevronRight className={`w-3.5 h-3.5 ${showPresetDrawer ? 'rotate-90' : ''}`} />
      </button>

      <div className={`h-4 border-l shrink-0 ${themeClasses.border}`} />

      {/* Editable Brush Name */}
      {isRenaming ? (
        <div className="flex items-center space-x-1 min-w-0">
          <input
            type="text"
            value={renameInput ?? ''}
            onChange={(e) => setRenameInput(e.target.value)}
            className={`px-2 py-0.5 text-xs border rounded-md font-bold focus:outline-none min-w-0 max-w-[140px] sm:max-w-none ${themeClasses.cardBg} ${themeClasses.textPrimary} ${themeClasses.accentBorder}`}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                applyRename(renameInput);
              }
            }}
          />
          <button
            type="button"
            onClick={() => applyRename(renameInput)}
            className={`p-1 rounded-md cursor-pointer shrink-0 ${themeClasses.accentText} ${themeClasses.activeToolHover}`}
          >
            <Check className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="flex items-center space-x-1.5 min-w-0">
          <span className={`text-xs font-bold truncate ${themeClasses.textPrimary}`}>{workingPresetName}</span>
          {!isDefaultPreset && (
            <button
              type="button"
              onClick={() => {
                setRenameInput(workingPresetName);
                setIsRenaming(true);
              }}
              className={`p-1 rounded-md transition-colors cursor-pointer shrink-0 ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              title="ブラシ名を変更"
            >
              <Edit2 className="w-3 h-3" />
            </button>
          )}
        </div>
      )}
    </div>

    <div className="flex items-center space-x-1.5 shrink-0">
      {/* Mobile View Switcher */}
      <div className={`flex md:hidden items-center rounded-lg border p-0.5 text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
        <button
          type="button"
          onClick={() => setMobileView('params')}
          className={`px-2 py-1 rounded-md font-bold transition-colors cursor-pointer ${
            mobileView === 'params'
              ? `${themeClasses.cardBg} ${themeClasses.accentText}`
              : themeClasses.textMuted
          }`}
        >
          パラメータ
        </button>
        <button
          type="button"
          onClick={() => setMobileView('scratchpad')}
          className={`px-2 py-1 rounded-md font-bold transition-colors flex items-center space-x-1 cursor-pointer ${
            mobileView === 'scratchpad'
              ? `${themeClasses.cardBg} ${themeClasses.accentText}`
              : themeClasses.textMuted
          }`}
        >
          <PenTool className="w-3 h-3" />
          <span>試し書き</span>
        </button>
      </div>

      {/* Fullscreen toggle */}
      <button
        type="button"
        onClick={() => setIsFullscreen((prev) => !prev)}
        className={`hidden sm:flex p-1.5 px-2.5 rounded-lg border text-xs font-semibold items-center space-x-1.5 transition-colors cursor-pointer ${
          isFullscreen
            ? themeClasses.activeTool
            : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
        }`}
        title={isFullscreen ? '通常表示に戻す (F または Esc)' : '全画面表示に拡大 (F)'}
      >
        {isFullscreen ? (
          <>
            <Minimize2 className="w-3.5 h-3.5" />
            <span>通常</span>
          </>
        ) : (
          <>
            <Maximize2 className="w-3.5 h-3.5" />
            <span>全画面</span>
          </>
        )}
      </button>

      {/* Close button */}
      <button
        type="button"
        onClick={onClose}
        aria-label="閉じる"
        className={`p-1.5 min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-lg border hover:bg-rose-100 dark:hover:bg-rose-950/60 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`}
        title="閉じる (Esc)"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  </div>
);

interface PenPresetsModalFooterAndDialogsProps {
  themeClasses: ThemeClasses;
  isExistingCustomPreset: boolean;
  onResetToDefaults: () => void;
  onOverwritePreset: () => void;
  onSaveAsNewPreset: () => void;
  onApplyCurrentAndClose: () => void;
  toastMessage: string | null;
  pendingDeletePreset: UserPenPreset | null;
  onCancelDeletePreset: () => void;
  onConfirmDeletePreset: () => void;
}

export const PenPresetsModalFooterAndDialogs: React.FC<PenPresetsModalFooterAndDialogsProps> = ({
  themeClasses,
  isExistingCustomPreset,
  onResetToDefaults,
  onOverwritePreset,
  onSaveAsNewPreset,
  onApplyCurrentAndClose,
  toastMessage,
  pendingDeletePreset,
  onCancelDeletePreset,
  onConfirmDeletePreset,
}) => (
  <>
    {/* Footer Actions */}
    <div className={`px-3.5 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] sm:px-5 sm:py-3 sm:pb-3 border-t flex flex-wrap items-center justify-between gap-2 shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}>
      <button
        type="button"
        onClick={onResetToDefaults}
        className={`px-3 py-1.5 min-h-[44px] sm:min-h-0 rounded-lg text-xs font-semibold transition-colors cursor-pointer border border-transparent ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
      >
        初期値に戻す
      </button>

      <div className="flex flex-wrap items-center gap-2 ml-auto">
        {isExistingCustomPreset && (
          <button
            type="button"
            onClick={onOverwritePreset}
            className={`px-3 py-1.5 min-h-[44px] sm:min-h-0 rounded-lg text-xs font-semibold transition-colors flex items-center space-x-1 cursor-pointer ${themeClasses.accentBtn}`}
            title="選択中のプリセットに現在の設定を上書き保存します"
          >
            <span>上書き保存</span>
          </button>
        )}
        <button
          type="button"
          onClick={onSaveAsNewPreset}
          className={`px-3 py-1.5 min-h-[44px] sm:min-h-0 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
        >
          {isExistingCustomPreset ? '別名で新規保存' : '新規保存'}
        </button>
        <button
          type="button"
          onClick={onApplyCurrentAndClose}
          className={`px-4 py-1.5 min-h-[44px] sm:min-h-0 rounded-lg text-xs font-bold transition-colors flex items-center space-x-1.5 cursor-pointer ${themeClasses.accentBtn}`}
        >
          <Check className="w-3.5 h-3.5" />
          <span>このペンを適用して閉じる</span>
        </button>
      </div>
    </div>

    {/* Floating Toast Notification */}
    {toastMessage && (
      <div className="absolute bottom-16 left-1/2 -translate-x-1/2 px-4 py-2 rounded-lg bg-stone-900/95 text-white text-xs font-medium border border-stone-700 pointer-events-none z-50">
        {toastMessage}
      </div>
    )}

    {/* Delete confirmation dialog */}
    {pendingDeletePreset && (
      <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="プリセットの削除確認"
          className={`w-full max-w-xs rounded-xl border p-4 ${themeClasses.modalBg} ${themeClasses.border}`}
        >
          <div className={`text-sm font-bold ${themeClasses.textPrimary}`}>プリセットを削除しますか？</div>
          <p className={`mt-1 text-xs ${themeClasses.textMuted}`}>
            「{pendingDeletePreset.name}」を削除します。削除されたプリセットは復元できません。
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancelDeletePreset}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={onConfirmDeletePreset}
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer"
            >
              削除する
            </button>
          </div>
        </div>
      </div>
    )}
  </>
);
