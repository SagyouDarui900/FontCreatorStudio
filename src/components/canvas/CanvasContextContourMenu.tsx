import React from 'react';
import {
  FlipHorizontal,
  FlipVertical,
  RotateCw,
  Copy,
  Clipboard,
  Trash2,
  Sparkles,
  ArrowLeft,
  ArrowRight,
  Maximize2,
  Repeat,
  Binary,
  Layers,
} from 'lucide-react';
import { ThemeClasses } from '../../types';

export interface CanvasContextContourMenuProps {
  themeClasses: ThemeClasses;
  hasSelection: boolean;
  contourCount: number;
  hasClipboard: boolean;
  hasFollowupActions: boolean;
  isGlyphLocked: boolean;
  onClose: () => void;
  onRegisterRadical?: () => void;
  onCopySelected?: () => void;
  onConvertToQuadratic?: () => void;
  onConvertToCubic?: () => void;
  onSimplifyPreview?: () => void;
  onDuplicate?: () => void;
  onFlipH?: () => void;
  onFlipV?: () => void;
  onRotate?: () => void;
  onReverseWinding?: () => void;
  onDelete?: () => void;
  onSelectAllNodes?: () => void;
  onPasteSelected?: () => void;
  onSelectPrevGlyph?: () => void;
  onSelectNextGlyph?: () => void;
}

export const CanvasContextContourMenu: React.FC<CanvasContextContourMenuProps> = ({
  themeClasses,
  hasSelection,
  contourCount,
  hasClipboard,
  hasFollowupActions,
  isGlyphLocked,
  onClose,
  onRegisterRadical,
  onCopySelected,
  onConvertToQuadratic,
  onConvertToCubic,
  onSimplifyPreview,
  onDuplicate,
  onFlipH,
  onFlipV,
  onRotate,
  onReverseWinding,
  onDelete,
  onSelectAllNodes,
  onPasteSelected,
  onSelectPrevGlyph,
  onSelectNextGlyph,
}) => {
  return (
    <>
      {hasSelection ? (
        <>
          {onRegisterRadical && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onRegisterRadical();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left font-bold text-emerald-600 dark:text-emerald-400 transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : 'hover:bg-emerald-500/10 cursor-pointer'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>部首パーツに登録</span>
            </button>
          )}

          {onCopySelected && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCopySelected();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left ${themeClasses.activeToolHover} cursor-pointer transition-colors`}
            >
              <Copy className="w-3.5 h-3.5 text-stone-500" />
              <span>選択輪郭をコピー</span>
            </button>
          )}

          {onConvertToQuadratic && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onConvertToQuadratic();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <Binary className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>2次ベジェ化 (TTEdit互換)</span>
            </button>
          )}

          {onConvertToCubic && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onConvertToCubic();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>3次ベジェ化 (OTEdit互換)</span>
            </button>
          )}

          {onSimplifyPreview && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onSimplifyPreview();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>パスを単純化…</span>
            </button>
          )}

          {onDuplicate && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onDuplicate();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <Copy className="w-3.5 h-3.5 text-stone-500" />
              <span>選択輪郭を複製</span>
            </button>
          )}

          {onFlipH && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onFlipH();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <FlipHorizontal className="w-3.5 h-3.5 text-stone-500" />
              <span>左右反転 (水平)</span>
            </button>
          )}

          {onFlipV && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onFlipV();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <FlipVertical className="w-3.5 h-3.5 text-stone-500" />
              <span>上下反転 (垂直)</span>
            </button>
          )}

          {onRotate && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onRotate();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <RotateCw className="w-3.5 h-3.5 text-stone-500" />
              <span>90° 右回転</span>
            </button>
          )}

          {onReverseWinding && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onReverseWinding();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : `${themeClasses.activeToolHover} cursor-pointer`
              }`}
            >
              <Repeat className="w-3.5 h-3.5 text-stone-500" />
              <span>輪郭向き反転 (ワインディング)</span>
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              role="menuitem"
              disabled={isGlyphLocked}
              onClick={() => {
                if (isGlyphLocked) return;
                onDelete();
                onClose();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-rose-600 dark:text-rose-400 transition-colors ${
                isGlyphLocked
                  ? 'opacity-45 cursor-not-allowed'
                  : 'hover:bg-rose-500/10 cursor-pointer'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>選択輪郭を削除</span>
            </button>
          )}

          {hasFollowupActions && (
            <div className={`my-1 border-t ${themeClasses.border}`} />
          )}
        </>
      ) : null}

      {onSelectAllNodes && contourCount > 0 && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onSelectAllNodes();
            onClose();
          }}
          className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left ${themeClasses.activeToolHover} cursor-pointer transition-colors`}
        >
          <Maximize2 className="w-3.5 h-3.5 text-stone-500" />
          <span>すべてのノードを選択</span>
        </button>
      )}

      {hasClipboard && onPasteSelected && (
        <button
          type="button"
          role="menuitem"
          disabled={isGlyphLocked}
          onClick={() => {
            if (isGlyphLocked) return;
            onPasteSelected();
            onClose();
          }}
          className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
            isGlyphLocked
              ? 'opacity-45 cursor-not-allowed'
              : `${themeClasses.activeToolHover} cursor-pointer`
          }`}
        >
          <Clipboard className="w-3.5 h-3.5 text-emerald-600" />
          <span>コピーした輪郭を貼り付け</span>
        </button>
      )}

      {/* Glyph Navigation Items */}
      {(onSelectPrevGlyph || onSelectNextGlyph) && (
        <>
          <div className={`px-2 py-0.5 text-[10px] font-bold uppercase mt-0.5 ${themeClasses.textMuted}`}>
            文字送り
          </div>

          {onSelectPrevGlyph && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSelectPrevGlyph();
                onClose();
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left ${themeClasses.activeToolHover} cursor-pointer transition-colors`}
            >
              <div className="flex items-center gap-2">
                <ArrowLeft className="w-3.5 h-3.5 text-stone-500" />
                <span>前のグリフへ</span>
              </div>
              <span className="font-mono text-[10px] opacity-60">Alt+←</span>
            </button>
          )}

          {onSelectNextGlyph && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSelectNextGlyph();
                onClose();
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left ${themeClasses.activeToolHover} cursor-pointer transition-colors`}
            >
              <div className="flex items-center gap-2">
                <ArrowRight className="w-3.5 h-3.5 text-stone-500" />
                <span>次のグリフへ</span>
              </div>
              <span className="font-mono text-[10px] opacity-60">Alt+→</span>
            </button>
          )}
        </>
      )}
    </>
  );
};
