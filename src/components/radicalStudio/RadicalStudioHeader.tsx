import React from 'react';
import {
  X,
  Shapes,
  Sliders,
  Download,
  Upload,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import type { CustomPart } from '../../types';
import type { ThemeClasses } from '../../utils/theme';

export const RadicalStudioHeader: React.FC<{
  themeClasses: ThemeClasses;
  partsCount: number;
  isLeftSidebarOpen: boolean;
  setIsLeftSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isRightSidebarOpen: boolean;
  setIsRightSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isFullscreen: boolean;
  setIsFullscreen: React.Dispatch<React.SetStateAction<boolean>>;
  handleExportLibraryJson: () => void;
  onClickImportJson: () => void;
  handleCloseStudio: () => void;
}> = ({
  themeClasses,
  partsCount,
  isLeftSidebarOpen,
  setIsLeftSidebarOpen,
  isRightSidebarOpen,
  setIsRightSidebarOpen,
  isFullscreen,
  setIsFullscreen,
  handleExportLibraryJson,
  onClickImportJson,
  handleCloseStudio,
}) => (
  <div
    className={`px-3.5 sm:px-5 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] sm:py-2.5 border-b flex items-center justify-between shrink-0 gap-2 ${themeClasses.headerBg} ${themeClasses.border}`}
  >
    <div className="flex items-center space-x-2.5 min-w-0">
      <div className="min-w-0">
        <div className="flex items-center space-x-2">
          <h2 className="text-sm sm:text-base font-bold tracking-wide truncate">
            部首スタジオ
          </h2>
          <span className={`text-xs font-mono font-medium truncate shrink-0 ${themeClasses.textMuted}`}>
            パーツ数 {partsCount}
          </span>
        </div>
        <p className={`text-[11px] truncate hidden md:block ${themeClasses.textMuted}`}>
          偏旁・冠脚・筆画を設計し、漢字や文字へワンクリック合成
        </p>
      </div>
    </div>

    <div className="hidden md:flex items-center space-x-1.5 shrink-0">
      <button
        type="button"
        onClick={() => setIsLeftSidebarOpen(!isLeftSidebarOpen)}
        className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer ${
          isLeftSidebarOpen
            ? themeClasses.activeTool
            : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
        }`}
        title={isLeftSidebarOpen ? 'ライブラリを収納' : 'ライブラリを展開'}
      >
        <Shapes className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">ライブラリ</span>
      </button>

      <button
        type="button"
        onClick={() => setIsRightSidebarOpen(!isRightSidebarOpen)}
        className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer ${
          isRightSidebarOpen
            ? themeClasses.activeTool
            : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
        }`}
        title={isRightSidebarOpen ? '詳細パネルを収納' : '詳細パネルを展開'}
      >
        <Sliders className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">詳細・変形</span>
      </button>
    </div>

    <div className="flex items-center space-x-1.5 shrink-0">
      <button
        type="button"
        onClick={handleExportLibraryJson}
        className={`min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-1.5 px-2 rounded-md border text-xs font-semibold flex items-center justify-center space-x-1 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.activeToolHover}`}
        title="全パーツライブラリをJSONセーブデータとして書き出し"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden lg:inline">保存</span>
      </button>
      <button
        type="button"
        onClick={onClickImportJson}
        className={`min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-1.5 px-2 rounded-md border text-xs font-semibold flex items-center justify-center space-x-1 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.activeToolHover}`}
        title="JSONセーブデータからパーツライブラリを読み込み"
      >
        <Upload className="w-3.5 h-3.5" />
        <span className="hidden lg:inline">読込</span>
      </button>

      <button
        type="button"
        onClick={() => setIsFullscreen(!isFullscreen)}
        className={`hidden sm:flex p-1.5 px-2.5 rounded-md border text-xs font-semibold items-center space-x-1 transition-colors cursor-pointer ${
          isFullscreen
            ? themeClasses.activeTool
            : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
        }`}
        title={isFullscreen ? '通常表示に戻す' : '工房を全画面で広々と使う'}
      >
        {isFullscreen ? (
          <>
            <Minimize2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">縮小</span>
          </>
        ) : (
          <>
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">全画面</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={handleCloseStudio}
        aria-label="工房を閉じる"
        className={`p-1.5 min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
        title="工房を閉じる"
      >
        <X className="w-5 h-5" />
      </button>
    </div>
  </div>
);

export const RadicalDeletePartDialog: React.FC<{
  pendingDeletePart: CustomPart;
  deleteDialogRef: React.RefObject<HTMLDivElement | null>;
  themeClasses: ThemeClasses;
  cancelDeletePart: () => void;
  confirmDeletePart: () => void;
}> = ({
  pendingDeletePart,
  deleteDialogRef,
  themeClasses,
  cancelDeletePart,
  confirmDeletePart,
}) => (
  <div
    className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4"
    onClick={cancelDeletePart}
  >
    <div
      ref={deleteDialogRef}
      tabIndex={-1}
      onClick={(e) => e.stopPropagation()}
      className={`w-full max-w-xs rounded-xl border p-4 ${themeClasses.modalBg} ${themeClasses.border}`}
      role="alertdialog"
      aria-modal="true"
      aria-label="パーツの削除確認"
    >
      <p className="text-sm font-bold">「{pendingDeletePart.name}」を削除しますか？</p>
      <p className={`mt-1 text-xs ${themeClasses.textMuted}`}>
        削除後はトーストの「取り消す」ボタンで復元できます。
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={cancelDeletePart}
          className={`min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
        >
          キャンセル
        </button>
        <button
          type="button"
          onClick={confirmDeletePart}
          className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-bold hover:bg-rose-800 cursor-pointer"
        >
          削除する
        </button>
      </div>
    </div>
  </div>
);
