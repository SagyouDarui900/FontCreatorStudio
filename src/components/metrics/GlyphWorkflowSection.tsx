import React, { useState, useEffect, useRef } from 'react';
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
  tags?: string[];
}

interface GlyphWorkflowSectionProps {
  status?: GlyphStatus;
  colorLabel?: GlyphColorLabel;
  notes?: string;
  tags?: string[];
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
  tags,
  selectedUnicode,
  hasContours,
  isGlyphLocked = false,
  themeClasses,
  onChangeGlyphMeta,
}) => {
  const [draftNotes, setDraftNotes] = useState(notes ?? '');
  const [isNotesOpen, setIsNotesOpen] = useState(Boolean(notes?.trim()));
  const [tagInput, setTagInput] = useState('');
  const prevUnicodeRef = useRef<number>(selectedUnicode);
  const isNotesFocusedRef = useRef(false);
  const noteDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingNoteFlushRef = useRef<(() => void) | null>(null);

  const flushPendingNote = () => {
    if (noteDebounceTimerRef.current !== null) {
      clearTimeout(noteDebounceTimerRef.current);
      noteDebounceTimerRef.current = null;
    }
    const flush = pendingNoteFlushRef.current;
    pendingNoteFlushRef.current = null;
    flush?.();
  };

  useEffect(() => {
    const unicodeChanged = prevUnicodeRef.current !== selectedUnicode;
    prevUnicodeRef.current = selectedUnicode;
    if (unicodeChanged) {
      flushPendingNote();
      setDraftNotes(notes ?? '');
      if (notes?.trim()) {
        setIsNotesOpen(true);
      }
      setTagInput('');
      return;
    }
    if (!isNotesFocusedRef.current) {
      setDraftNotes(notes ?? '');
      if (notes?.trim()) {
        setIsNotesOpen(true);
      }
    }
  }, [selectedUnicode, notes]);

  useEffect(() => {
    return () => {
      flushPendingNote();
    };
  }, []);

  const effectiveStatus: GlyphStatus = status ?? (hasContours ? 'draft' : 'todo');
  const currentTags = tags ?? [];

  const handleAddTag = () => {
    const cleaned = tagInput.trim().slice(0, 24);
    if (!cleaned || isGlyphLocked) return;
    if (!currentTags.includes(cleaned)) {
      onChangeGlyphMeta({ tags: [...currentTags, cleaned].slice(0, 20) });
    }
    setTagInput('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    if (isGlyphLocked) return;
    const next = currentTags.filter((t) => t !== tagToRemove);
    onChangeGlyphMeta({ tags: next.length > 0 ? next : undefined });
  };

  const commitNotes = (value = draftNotes) => {
    if (noteDebounceTimerRef.current !== null) {
      clearTimeout(noteDebounceTimerRef.current);
      noteDebounceTimerRef.current = null;
    }
    pendingNoteFlushRef.current = null;
    if ((notes ?? '') !== value) {
      onChangeGlyphMeta({ notes: value });
    }
  };

  const handleNotesChange = (nextValue: string) => {
    setDraftNotes(nextValue);
    if (noteDebounceTimerRef.current !== null) {
      clearTimeout(noteDebounceTimerRef.current);
    }
    const scheduledCallback = onChangeGlyphMeta;
    const scheduledLocked = isGlyphLocked;
    const scheduledBase = notes ?? '';
    pendingNoteFlushRef.current = () => {
      if (!scheduledLocked && scheduledBase !== nextValue) {
        scheduledCallback({ notes: nextValue });
      }
    };
    noteDebounceTimerRef.current = setTimeout(() => {
      noteDebounceTimerRef.current = null;
      const flush = pendingNoteFlushRef.current;
      pendingNoteFlushRef.current = null;
      flush?.();
    }, 300);
  };

  return (
    <div className={`rounded-xl border p-2 space-y-2 ${themeClasses.cardBg} ${themeClasses.border}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[11px] font-bold flex items-center gap-1 ${themeClasses.textPrimary}`}>
          <Tag className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
          <span>進捗・ラベル・タグ・メモ</span>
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

      {/* Free-form tags */}
      <div className="space-y-1">
        {currentTags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {currentTags.map((tag) => (
              <span
                key={tag}
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${themeClasses.accentBadge}`}
              >
                <span>#{tag}</span>
                {!isGlyphLocked && (
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    className="hover:opacity-70 cursor-pointer"
                    aria-label={`タグ「${tag}」を削除`}
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1">
          <input
            type="text"
            value={tagInput}
            disabled={isGlyphLocked}
            maxLength={24}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                e.preventDefault();
                handleAddTag();
              }
            }}
            placeholder="タグ追加 (例: 要バランス調整)"
            aria-label="グリフタグ入力"
            className={`flex-1 min-w-0 px-2 py-0.5 rounded-md border text-[10.5px] focus:outline-none focus:ring-1 focus:ring-[var(--fcs-selection-color)] disabled:opacity-50 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
          />
          <button
            type="button"
            disabled={isGlyphLocked || !tagInput.trim()}
            onClick={handleAddTag}
            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 cursor-pointer disabled:opacity-40 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.accentText}`}
          >
            追加
          </button>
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
            onFocus={() => {
              isNotesFocusedRef.current = true;
            }}
            onChange={(e) => handleNotesChange(e.target.value)}
            onBlur={() => {
              isNotesFocusedRef.current = false;
              commitNotes();
            }}
            placeholder="調整ポイント・バランス・参考メモ..."
            aria-label="グリフ制作メモ"
            className={`w-full px-2 py-1.5 rounded-lg border text-[11px] leading-snug resize-y focus:outline-none focus:ring-1 focus:ring-[var(--fcs-selection-color)] disabled:opacity-50 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
          />
          {draftNotes !== (notes ?? '') && !isGlyphLocked && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => commitNotes()}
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
