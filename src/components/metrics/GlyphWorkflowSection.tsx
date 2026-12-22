import React, { useState, useEffect } from 'react';
import { StickyNote, Tag, X } from 'lucide-react';
import { GlyphColorLabel, GlyphStatus, ThemeClasses } from '../../types';
import {
  GLYPH_COLOR_LABEL_OPTIONS,
  GLYPH_STATUS_OPTIONS,
} from '../../utils/glyphStatus';

export interface GlyphMetaPatch {
  status?: GlyphStatus;
  colorLabel?: GlyphColorLabel;
  notes?: string;
}

interface GlyphWorkflowSectionProps {
  status?: GlyphStatus;
  colorLabel?: GlyphColorLabel;
  notes?: string;
  selectedUnicode: number;
  hasContours: boolean;
  isGlyphLocked?: boolean;
  themeClasses: ThemeClasses;
  onChangeGlyphMeta: (patch: GlyphMetaPatch) => void;
}

export const GlyphWorkflowSection: React.FC<GlyphWorkflowSectionProps> = React.memo(({
  status,
  colorLabel,
  notes,
  selectedUnicode,
  hasContours,
  isGlyphLocked = false,
  themeClasses,
  onChangeGlyphMeta,
}) => {
  const [draftNotes, setDraftNotes] = useState(notes ?? '');
  const [isNotesOpen, setIsNotesOpen] = useState(Boolean(notes?.trim()));

  useEffect(() => {
    setDraftNotes(notes ?? '');
    if (notes?.trim()) {
      setIsNotesOpen(true);
    }
  }, [selectedUnicode, notes]);

  const effectiveStatus: GlyphStatus = status ?? (hasContours ? 'draft' : 'todo');

  const commitNotes = () => {
    const trimmed = draftNotes;
    if ((notes ?? '') !== trimmed) {
      onChangeGlyphMeta({ notes: trimmed });
    }
  };

  return (
    <div className={`rounded-xl border p-2 space-y-2 ${themeClasses.cardBg} ${themeClasses.border}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[11px] font-bold flex items-center gap-1 ${themeClasses.textPrimary}`}>
          <Tag className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
          <span>進捗・ラベル・メモ</span>
        </span>
        <button
          type="button"
          onClick={() => setIsNotesOpen((prev) => !prev)}
          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold flex items-center gap-1 cursor-pointer ${
            notes?.trim()
              ? themeClasses.accentBadge
              : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`
          }`}
          title="制作メモ欄を開閉"
        >
          <StickyNote className="w-3 h-3 shrink-0" />
          <span>{notes?.trim() ? 'メモあり' : 'メモ'}</span>
        </button>
      </div>

      {/* Status chips */}
      <div className="@container">
        <div className="grid grid-cols-2 @[260px]:grid-cols-4 gap-1" role="group" aria-label="グリフ進捗ステータス">
          {GLYPH_STATUS_OPTIONS.map((opt) => {
            const active = effectiveStatus === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={isGlyphLocked}
                aria-pressed={active}
                onClick={() => onChangeGlyphMeta({ status: opt.id })}
                className={`py-1 px-1.5 rounded-md border text-[10px] font-bold transition-colors min-w-0 disabled:opacity-45 cursor-pointer flex items-center justify-center gap-1 ${
                  active
                    ? themeClasses.accentBadge
                    : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted} hover:opacity-90`
                }`}
                title={`進捗を「${opt.label}」に変更`}
              >
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${opt.barClass}`} />
                <span className="truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Color label swatches */}
      <div className="flex items-center justify-between gap-1.5">
        <span className={`text-[10px] font-semibold shrink-0 ${themeClasses.textMuted}`}>
          ラベル
        </span>
        <div className="flex items-center gap-1 flex-wrap justify-end" role="group" aria-label="カラーラベル">
          {GLYPH_COLOR_LABEL_OPTIONS.map((opt) => {
            const active = colorLabel === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={isGlyphLocked}
                aria-label={`ラベル: ${opt.label}`}
                aria-pressed={active}
                onClick={() =>
                  onChangeGlyphMeta({ colorLabel: active ? undefined : opt.id })
                }
                title={active ? `「${opt.label}」を解除` : `カラーラベル: ${opt.label}`}
                className={`w-4 h-4 rounded-full ${opt.swatchClass} transition-transform cursor-pointer disabled:opacity-45 ${
                  active ? 'ring-2 ring-offset-1 ring-stone-900 dark:ring-white scale-110' : 'opacity-80 hover:opacity-100'
                }`}
              />
            );
          })}
          {colorLabel && (
            <button
              type="button"
              disabled={isGlyphLocked}
              onClick={() => onChangeGlyphMeta({ colorLabel: undefined })}
              className={`p-0.5 rounded hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer disabled:opacity-45 ${themeClasses.textMuted}`}
              title="カラーラベルを解除"
              aria-label="カラーラベルを解除"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Notes */}
      {isNotesOpen && (
        <div className="space-y-1">
          <textarea
            value={draftNotes}
            disabled={isGlyphLocked}
            maxLength={2000}
            rows={2}
            onChange={(e) => setDraftNotes(e.target.value)}
            onBlur={commitNotes}
            placeholder="調整ポイント・バランス・参考メモ..."
            aria-label="グリフ制作メモ"
            className={`w-full px-2 py-1.5 rounded-lg border text-[11px] leading-snug resize-y focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:opacity-50 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
          />
          {draftNotes !== (notes ?? '') && !isGlyphLocked && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={commitNotes}
                className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${themeClasses.accentBtn}`}
              >
                メモを保存
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

GlyphWorkflowSection.displayName = 'GlyphWorkflowSection';
