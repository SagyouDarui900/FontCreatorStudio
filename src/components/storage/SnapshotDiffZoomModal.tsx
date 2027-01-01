import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { ThemeClasses } from '../../types';
import type { GlyphDiffEntry } from '../../utils/snapshotDiff';
import { useExternalModalPresence } from '../../contexts/ModalContext';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';
import { DiffKindBadge, GlyphMiniPreview, GlyphOverlayPreview } from './SnapshotDiffPreviews';

interface SnapshotDiffZoomModalProps {
  zoomEntry: GlyphDiffEntry | null;
  onClose: () => void;
  baseUpm: number;
  targetUpm: number;
  baseAscender?: number;
  targetAscender?: number;
  overlayOpacity: number;
  onChangeOverlayOpacity: (opacity: number) => void;
  themeClasses: ThemeClasses;
}

export const SnapshotDiffZoomModal: React.FC<SnapshotDiffZoomModalProps> = ({
  zoomEntry,
  onClose,
  baseUpm,
  targetUpm,
  baseAscender,
  targetAscender,
  overlayOpacity,
  onChangeOverlayOpacity,
  themeClasses,
}) => {
  const zoomModalRef = useRef<HTMLDivElement>(null);

  useExternalModalPresence(Boolean(zoomEntry));
  useDialogFocusTrap(zoomModalRef, Boolean(zoomEntry));

  useEffect(() => {
    if (!zoomEntry || typeof window === 'undefined') return;
    const onKeyDownCapture = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDownCapture, true);
    return () => window.removeEventListener('keydown', onKeyDownCapture, true);
  }, [zoomEntry, onClose]);

  if (!zoomEntry) return null;

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        ref={zoomModalRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${zoomEntry.char}の拡大比較`}
        tabIndex={-1}
        className={`w-full max-w-2xl rounded-2xl border shadow-2xl p-4 space-y-3 ${themeClasses.modalBg} ${themeClasses.border}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`text-lg font-bold ${themeClasses.textPrimary}`}>{zoomEntry.char}</span>
            <span className={`text-xs font-mono ${themeClasses.textMuted}`}>
              U+{zoomEntry.unicode.toString(16).toUpperCase().padStart(4, '0')}
            </span>
            <DiffKindBadge entry={zoomEntry} />
            <span className={`text-xs ${themeClasses.textMuted}`}>{zoomEntry.changedFields.join('・')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-lg cursor-pointer ${themeClasses.activeToolHover}`}
            aria-label="拡大比較を閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1 text-center">
            <div className="text-[11px] font-bold text-orange-700 dark:text-orange-400">Before（比較元・橙破線）</div>
            <GlyphMiniPreview glyph={zoomEntry.baseGlyph} upm={baseUpm} className="w-full h-44 text-orange-700 dark:text-orange-400" />
          </div>
          <div className="space-y-1 text-center">
            <div className={`text-[11px] font-bold ${themeClasses.textPrimary}`}>重ね合わせ（橙破線=前 / 青塗り=後）</div>
            <GlyphOverlayPreview
              baseGlyph={zoomEntry.baseGlyph}
              targetGlyph={zoomEntry.targetGlyph}
              baseUpm={baseUpm}
              targetUpm={targetUpm}
              baseAscender={baseAscender}
              targetAscender={targetAscender}
              baseOpacity={overlayOpacity / 100}
              sizeClass="w-full h-44"
            />
          </div>
          <div className="space-y-1 text-center">
            <div className="text-[11px] font-bold text-sky-700 dark:text-sky-400">After（比較先・青塗り）</div>
            <GlyphMiniPreview glyph={zoomEntry.targetGlyph} upm={targetUpm} className="w-full h-44 text-sky-700 dark:text-sky-400" />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <label className={`flex items-center gap-2 ${themeClasses.textMuted}`}>
            <span>Before 透明度</span>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={overlayOpacity}
              onChange={(e) => onChangeOverlayOpacity(Number(e.target.value))}
              className="w-36 accent-orange-600"
            />
            <span className="font-mono tabular-nums">{overlayOpacity}%</span>
          </label>
          <span className={`font-mono tabular-nums text-[11px] ${themeClasses.textMuted}`}>
            頂点: {zoomEntry.baseNodeCount} → {zoomEntry.targetNodeCount} · 送り幅: {zoomEntry.baseAdvanceWidth} → {zoomEntry.targetAdvanceWidth}
          </span>
        </div>
      </div>
    </div>
  );
};
