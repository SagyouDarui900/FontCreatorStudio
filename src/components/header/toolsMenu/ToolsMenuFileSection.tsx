import React from 'react';
import {
  Upload,
  FolderOpen,
  Save,
  Scale,
  HardDrive,
  BookOpen,
  Palette,
  Maximize,
  Minimize,
  Settings,
} from 'lucide-react';
import { ThemeClasses, ThemeMode, getThemePreset } from '../../../utils/theme';
import type { useModalContext } from '../../../contexts/ModalContext';
import { PWAInstallButton } from '../../PWAInstallButton';

interface ToolsMenuFileSectionProps {
  isLight: boolean;
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  smallItemClass: string;
  isInstalled: boolean;
  onClose: () => void;
  openModal: ReturnType<typeof useModalContext>['openModal'];
  onTriggerImportTtf: () => void;
  onTriggerLoadProjectJson: () => void;
  onSaveProjectJson: () => void;
  localSyncSupported: boolean;
  linkedLocalFileName: string | null;
  localFileAutoSync: boolean;
  onToggleLocalFileAutoSync?: () => void;
  onOpenLinkedLocalFile?: () => void;
  onSaveToLocalFile?: (saveAs?: boolean) => void;
  onUnlinkLocalFile?: () => void;
  onOpenFontInfoModal: () => void;
  onOpenStorageManagerModal?: () => void;
  onOpenShortcutsModal?: () => void;
  onOpenThemeMenu: () => void;
  isFullscreen: boolean;
  isZenMode: boolean;
  onToggleFullscreen?: () => void;
  onToggleZenMode?: () => void;
}

export const ToolsMenuFileSection: React.FC<ToolsMenuFileSectionProps> = ({
  isLight,
  theme,
  themeClasses,
  smallItemClass,
  isInstalled,
  onClose,
  openModal,
  onTriggerImportTtf,
  onTriggerLoadProjectJson,
  onSaveProjectJson,
  localSyncSupported,
  linkedLocalFileName,
  localFileAutoSync,
  onToggleLocalFileAutoSync,
  onOpenLinkedLocalFile,
  onSaveToLocalFile,
  onUnlinkLocalFile,
  onOpenFontInfoModal,
  onOpenStorageManagerModal,
  onOpenShortcutsModal,
  onOpenThemeMenu,
  isFullscreen,
  isZenMode,
  onToggleFullscreen,
  onToggleZenMode,
}) => (
  <div className={`pt-2 border-t ${themeClasses.border}`}>
    <div className={`px-0.5 pb-1.5 text-[11px] font-bold tracking-wider ${themeClasses.textMuted}`}>
      ファイル・設定
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <button
        type="button"
        onClick={() => {
          onTriggerImportTtf();
          onClose();
        }}
        className={smallItemClass}
      >
        <Upload className={`w-3.5 h-3.5 shrink-0 ${themeClasses.textMuted}`} />
        <span className="text-xs font-medium truncate" title="フォント読込 (.ttf/.otf/.woff/.woff2/.ttc)">フォント読込 (.ttf/.otf/.woff/.woff2/.ttc)</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onTriggerLoadProjectJson();
          onClose();
        }}
        className={smallItemClass}
      >
        <FolderOpen className={`w-3.5 h-3.5 shrink-0 ${themeClasses.textMuted}`} />
        <span className="text-xs font-medium truncate" title="セーブ読込 (.fontproj.json)">セーブ読込 (.fontproj.json)</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onSaveProjectJson();
          onClose();
        }}
        className={smallItemClass}
      >
        <Save className={`w-3.5 h-3.5 shrink-0 ${themeClasses.textMuted}`} />
        <span className="text-xs font-medium truncate" title="セーブ保存 (.fontproj.json)">セーブ保存 (.fontproj.json)</span>
      </button>

      <button
        type="button"
        onClick={() => {
          onOpenFontInfoModal();
          onClose();
        }}
        className={smallItemClass}
      >
        <Scale className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
        <span className="text-xs font-medium truncate" title="フォント情報・設定">フォント情報・設定</span>
      </button>

      {localSyncSupported && onSaveToLocalFile && (
        <div className={`sm:col-span-2 p-2.5 rounded-xl border space-y-1.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold truncate">
              {linkedLocalFileName
                ? `ローカル連携中: ${linkedLocalFileName}`
                : 'ローカル直接保存（上書き同期）'}
            </span>
            {linkedLocalFileName && onUnlinkLocalFile && (
              <button
                type="button"
                onClick={onUnlinkLocalFile}
                className="text-[10.5px] font-bold text-rose-500 hover:underline shrink-0 cursor-pointer"
              >
                連携解除
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {onOpenLinkedLocalFile && (
              <button
                type="button"
                onClick={() => {
                  void onOpenLinkedLocalFile();
                  onClose();
                }}
                className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
              >
                連携して開く
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void onSaveToLocalFile(false);
                onClose();
              }}
              className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${themeClasses.accentBadge}`}
            >
              {linkedLocalFileName ? 'ローカルへ上書き保存' : '保存先を指定して連携'}
            </button>
            {linkedLocalFileName && (
              <button
                type="button"
                onClick={() => {
                  void onSaveToLocalFile(true);
                  onClose();
                }}
                className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
              >
                別名で保存
              </button>
            )}
            {linkedLocalFileName && onToggleLocalFileAutoSync && (
              <label className="flex items-center gap-1 text-[11px] cursor-pointer select-none ml-auto">
                <input
                  type="checkbox"
                  checked={localFileAutoSync}
                  onChange={onToggleLocalFileAutoSync}
                  className="rounded accent-emerald-600 w-3.5 h-3.5"
                />
                <span>自動同期</span>
              </label>
            )}
          </div>
        </div>
      )}

      {onOpenStorageManagerModal && (
        <button
          type="button"
          onClick={() => {
            onOpenStorageManagerModal();
            onClose();
          }}
          className={`${smallItemClass} sm:col-span-2`}
        >
          <HardDrive className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
          <div className="flex-1 min-w-0">
            <div className="text-xs font-medium truncate" title="保存・バックアップ管理">保存・バックアップ管理</div>
            <div className={`text-[11px] truncate ${themeClasses.textMuted}`} title="ストレージ容量・履歴スナップショット">
              ストレージ容量・履歴スナップショット
            </div>
          </div>
        </button>
      )}

      {onOpenShortcutsModal && (
        <button
          type="button"
          onClick={() => {
            onOpenShortcutsModal();
            onClose();
          }}
          className={`${smallItemClass} sm:col-span-2`}
        >
          <BookOpen className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
          <span className="text-xs font-medium truncate" title="操作ガイド・ショートカット">操作ガイド・ショートカット</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          openModal('preferences');
          onClose();
        }}
        className={`${smallItemClass} sm:col-span-2`}
      >
        <Settings className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
        <div className="flex-1 min-w-0">
          <div className="text-xs font-medium truncate" title="環境設定・カスタマイズ">環境設定・カスタマイズ</div>
          <div className={`text-[11px] truncate ${themeClasses.textMuted}`}>
            UI配置・キー割当・アンカーサイズ・マイセット
          </div>
        </div>
      </button>

      {/* Theme switcher option for mobile & accessibility */}
      <button
        type="button"
        onClick={() => {
          onClose();
          onOpenThemeMenu();
        }}
        className={`${smallItemClass} sm:col-span-2`}
      >
        <Palette className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
        <div className="flex-1 min-w-0">
          <div className="text-xs font-medium truncate" title="カラーテーマ・目の保護">カラーテーマ・目の保護</div>
          <div className={`text-[11px] truncate ${themeClasses.textMuted}`} title={`現在のテーマ: ${getThemePreset(theme).name}`}>
            現在のテーマ: {getThemePreset(theme).name}
          </div>
        </div>
      </button>
      {/* PWA install entry (the header install button is hidden below xl) */}
      {!isInstalled && (
        <div className="sm:col-span-2">
          <PWAInstallButton
            isLight={isLight}
            theme={theme}
            variant="menuRow"
            onAfterTrigger={onClose}
          />
        </div>
      )}
      {(onToggleFullscreen || (isZenMode && onToggleZenMode)) && (() => {
        const canExitNativeFullscreen = Boolean(isFullscreen && onToggleFullscreen);
        const canExitZenMode = Boolean(!isFullscreen && isZenMode && onToggleZenMode);
        const showMinimizeIcon = canExitNativeFullscreen || canExitZenMode;
        const label = canExitNativeFullscreen
          ? '全画面表示を解除 (Esc)'
          : canExitZenMode
          ? '全面表示を解除 (F)'
          : '全画面表示に切り替え';

        return (
          <button
            type="button"
            onClick={() => {
              if (canExitNativeFullscreen) {
                onToggleFullscreen?.();
              } else if (canExitZenMode) {
                onToggleZenMode?.();
              } else {
                onToggleFullscreen?.();
              }
              onClose();
            }}
            className={`${smallItemClass} sm:col-span-2`}
          >
            {showMinimizeIcon ? (
              <Minimize className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
            ) : (
              <Maximize className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
            )}
            <span className="text-xs font-medium truncate" title={label}>
              {label}
            </span>
          </button>
        );
      })()}
    </div>
  </div>
);
