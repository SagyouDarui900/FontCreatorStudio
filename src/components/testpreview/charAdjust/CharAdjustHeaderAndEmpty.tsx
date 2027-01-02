import React from 'react';
import {
  GripVertical,
  Maximize2,
  PanelRightClose,
  X,
  MousePointerClick,
  AlertCircle,
  Pencil,
} from 'lucide-react';
import { FontProject } from '../../../types';
import type { TestPreviewState } from '../hooks/useTestPreviewState';

interface CharAdjustHeaderProps {
  project: FontProject;
  state: TestPreviewState;
}

export const CharAdjustHeader: React.FC<CharAdjustHeaderProps> = ({ project, state }) => {
  const {
    selectedCharInfo,
    selectCharForAdjust,
    activeGlyphContours,
    isPixelOnlyActiveGlyph,
    glyphEntries,
    isDocked,
    setIsDocked,
    handleDragStart,
    handleDragMove,
    handleDragEnd,
    isSelectedGlyphDeleted,
    themeClasses,
  } = state;

  return (
    <div
      onPointerDown={!isDocked ? handleDragStart : undefined}
      onPointerMove={!isDocked ? handleDragMove : undefined}
      onPointerUp={!isDocked ? handleDragEnd : undefined}
      className={`flex items-center justify-between pb-2 mb-2 border-b border-inherit select-none ${
        !isDocked
          ? 'cursor-grab active:cursor-grabbing p-1 -mx-1 rounded-t-xl bg-[color-mix(in_srgb,var(--fcs-selection-color)_8%,transparent)]'
          : ''
      }`}
    >
      <div className="flex items-center space-x-2 min-w-0 flex-1 pr-1">
        {!isDocked && (
          <div
            className="p-1 text-[var(--fcs-text-muted)] hover:text-[var(--fcs-text)] shrink-0"
            title="ドラッグして小窓を移動"
          >
            <GripVertical className="w-4 h-4" />
          </div>
        )}

        <div className="flex items-center space-x-2 flex-1 min-w-0">
          {selectedCharInfo ? (
            <span
              className={`flex items-center justify-center w-8 h-8 rounded-lg font-bold text-base shrink-0 ${
                activeGlyphContours.length > 0
                  ? `${themeClasses.accentBtn}`
                  : 'bg-amber-600 text-white'
              }`}
              title={
                isSelectedGlyphDeleted
                  ? '削除されたグリフ'
                  : isPixelOnlyActiveGlyph
                  ? 'ドット絵グリフ'
                  : activeGlyphContours.length > 0
                  ? '自作グリフ'
                  : '未作成グリフ（システム代替フォント表示中）'
              }
            >
              {selectedCharInfo.char}
            </span>
          ) : (
            <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-[var(--fcs-surface-inset)] text-[var(--fcs-text-muted)] font-bold text-xs shrink-0 border border-[var(--fcs-border)]">
              ?
            </span>
          )}

          {/* Character Quick Selector Dropdown */}
          <select
            aria-label="調整する文字を選択"
            value={selectedCharInfo ? selectedCharInfo.unicode : ''}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => {
              const u = Number(e.target.value);
              if (u && project.glyphs[u]) {
                const ch = project.glyphs[u].char || String.fromCodePoint(u);
                selectCharForAdjust({ char: ch, unicode: u, lineIndex: -1, charIndex: -1 });
              }
            }}
            className="flex-1 text-xs py-1.5 px-2 rounded-lg border font-bold truncate bg-[var(--fcs-surface-card)] border-[var(--fcs-border-strong)] text-[var(--fcs-text)]"
          >
            <option value="">-- 調整する文字を選択 --</option>
            {glyphEntries.map((item) => (
              <option key={item.unicode} value={item.unicode}>
                {item.char === ' '
                  ? '半角空白'
                  : item.char === '　'
                  ? '全角空白'
                  : `「${item.char}」`}{' '}
                (U+{item.unicode.toString(16).toUpperCase()})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center space-x-1 shrink-0">
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setIsDocked(!isDocked)}
          className={`p-1.5 rounded-md text-[var(--fcs-text-muted)] transition-colors cursor-pointer ${themeClasses.activeToolHover}`}
          title={isDocked ? 'フローティング小窓にする (ドラッグ移動可能)' : '右サイドバーに固定ドックする'}
        >
          {isDocked ? <Maximize2 className="w-4 h-4" /> : <PanelRightClose className="w-4 h-4" />}
        </button>
        {selectedCharInfo && (
          <button
            type="button"
            aria-label="選択を解除"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => selectCharForAdjust(null)}
            className={`p-1.5 rounded-md text-[var(--fcs-text-muted)] transition-colors cursor-pointer ${themeClasses.activeToolHover}`}
            title="選択を解除"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};

export const CharAdjustNoSelection: React.FC<{ accentTextClass?: string }> = ({
  accentTextClass = 'text-[var(--fcs-selection-color)]',
}) => (
  <div className="p-5 text-center space-y-3 text-[var(--fcs-text-muted)] my-auto">
    <MousePointerClick className={`w-10 h-10 mx-auto ${accentTextClass}`} />
    <p className="text-xs font-bold leading-relaxed text-[var(--fcs-text)]">
      文章内の文字をクリック、または上のドロップダウンから調整したい文字を選択してください
    </p>
    <p className="text-[11px] opacity-80 leading-relaxed">
      位置（X/Y）や拡大縮小・縦横比をリアルタイムに微調整し、グリフデータへ永続保存できます
    </p>
  </div>
);

interface CharAdjustMissingGlyphProps {
  charLabel: string;
  isLight: boolean;
  isSelectedGlyphDeleted: boolean;
  hasEditCallback: boolean;
  accentBtnClass?: string;
  onJumpToMainEditor: () => void;
}

export const CharAdjustMissingGlyph: React.FC<CharAdjustMissingGlyphProps> = ({
  charLabel,
  isLight,
  isSelectedGlyphDeleted,
  hasEditCallback,
  accentBtnClass = 'bg-[var(--fcs-selection-color)] text-white hover:opacity-90',
  onJumpToMainEditor,
}) => (
  <div className="p-4 my-auto space-y-4">
    <div
      className={`p-4 rounded-xl border text-center space-y-3 ${
        isLight ? 'bg-amber-50/80 border-amber-300 text-amber-950' : 'bg-amber-950/40 border-amber-800 text-amber-200'
      }`}
    >
      <div className="w-10 h-10 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
        <AlertCircle className="w-5 h-5" />
      </div>
      <div>
        <h4 className="font-bold text-xs">
          {isSelectedGlyphDeleted ? '削除されたグリフ' : '未作成グリフ（システム代替表示中）'}
        </h4>
        <p className="text-[11px] opacity-85 mt-1 leading-relaxed">
          {isSelectedGlyphDeleted ? (
            <>
              「{charLabel}」はプロジェクトから削除されました。
              <br />
              この文字を作字し直すと、プレビューに自作フォントが反映されます。
            </>
          ) : (
            <>
              「{charLabel}」は現在のフォントにまだ輪郭データがありません。
              <br />
              この文字を作字すると、プレビューに自作フォントが反映されます。
            </>
          )}
        </p>
      </div>
      {hasEditCallback && (
        <button
          type="button"
          onClick={onJumpToMainEditor}
          className={`w-full py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors active:scale-95 shadow-sm cursor-pointer ${accentBtnClass}`}
        >
          <Pencil className="w-3.5 h-3.5" />
          <span>「{charLabel}」をエディタで作字する</span>
        </button>
      )}
    </div>
  </div>
);
