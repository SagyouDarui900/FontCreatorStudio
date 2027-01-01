import React from 'react';
import { Clipboard, Copy, Lock, Trash2 } from 'lucide-react';
import type { GlyphData } from '../../types';
import type { ThemeClasses } from '../../utils/theme';

export interface GlyphGridQuickActionDockProps {
  selectedUnicode: number;
  currentSelectedChar: string;
  currentSelectedGlyph: GlyphData | undefined;
  currentSelectedHasContours: boolean;
  currentSelectedHasPixel: boolean;
  currentSelectedHasArtwork: boolean;
  currentSelectedLocked: boolean;
  hasClipboard: boolean;
  onCopyGlyph: (unicode: number) => void;
  onPasteGlyph: (unicode: number) => void;
  onClearGlyph: (unicode: number) => void;
  themeClasses: ThemeClasses;
}

export const GlyphGridQuickActionDock: React.FC<GlyphGridQuickActionDockProps> = ({
  selectedUnicode,
  currentSelectedChar,
  currentSelectedGlyph,
  currentSelectedHasContours,
  currentSelectedHasPixel,
  currentSelectedHasArtwork,
  currentSelectedLocked,
  hasClipboard,
  onCopyGlyph,
  onPasteGlyph,
  onClearGlyph,
  themeClasses,
}) => (
  <div
    className={`px-2.5 py-1 border-t flex items-center justify-between text-xs shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
  >
    <div className="flex items-center space-x-1.5 min-w-0">
      <span className={`font-bold text-xs ${themeClasses.accentText}`}>
        {currentSelectedChar}
      </span>
      <span className={`text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
        U+{selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}
      </span>
      {currentSelectedHasContours && currentSelectedGlyph ? (
        <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold tabular-nums ${themeClasses.accentBadge}`}>
          {currentSelectedGlyph.contours.length}画
        </span>
      ) : currentSelectedHasPixel ? (
        <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${themeClasses.accentBadge}`}>
          ドット
        </span>
      ) : null}
      {currentSelectedLocked && (
        <span title="編集ロック中">
          <Lock className="w-3 h-3 text-amber-500 shrink-0" />
        </span>
      )}
    </div>

    <div className="flex items-center space-x-1 shrink-0">
      {currentSelectedHasArtwork && (
        <button
          type="button"
          onClick={() => onCopyGlyph(selectedUnicode)}
          className={`min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 px-2 py-1.5 sm:p-1 rounded text-[10px] font-bold flex items-center justify-center gap-0.5 border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
          title="選択中の字形をコピー"
        >
          <Copy className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
          <span className="hidden sm:inline">コピー</span>
        </button>
      )}

      {hasClipboard && (
        <button
          type="button"
          disabled={currentSelectedLocked}
          onClick={() => onPasteGlyph(selectedUnicode)}
          className={`min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 px-2 py-1.5 sm:px-1.5 sm:py-1 rounded text-[10px] font-bold ${themeClasses.accentBtn} flex items-center justify-center gap-0.5 cursor-pointer disabled:opacity-40 disabled:pointer-events-none disabled:cursor-not-allowed`}
          title={
            currentSelectedLocked
              ? '編集ロック中のため貼り付けできません'
              : 'コピーした形をこの文字に貼り付け'
          }
        >
          <Clipboard className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
          <span>貼付</span>
        </button>
      )}

      {currentSelectedHasArtwork && (
        <button
          type="button"
          disabled={currentSelectedLocked}
          onClick={() => onClearGlyph(selectedUnicode)}
          aria-label={currentSelectedHasContours ? 'この文字のパスを消去' : 'この文字のドットを消去'}
          className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 px-2 py-1.5 sm:p-1 flex items-center justify-center rounded text-[10px] font-bold hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-transparent hover:border-rose-300 transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none disabled:cursor-not-allowed"
          title={
            currentSelectedLocked
              ? '編集ロック中のため消去できません'
              : currentSelectedHasContours
              ? 'この文字のパスを消去'
              : 'この文字のドットを消去'
          }
        >
          <Trash2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
        </button>
      )}
    </div>
  </div>
);
