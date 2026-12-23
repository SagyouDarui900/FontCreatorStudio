import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link2, Lock, RefreshCw, X, ArrowUpRight } from 'lucide-react';
import { GlyphData, IvsGlyphVariant, ThemeClasses } from '../../types';
import { ReverseComponentReferenceEntry } from '../../utils/componentRefs';
import { getSafeGlyphViewBox, groupContoursForRendering } from '../../utils/path';
import { resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import { useExternalModalPresence } from '../../contexts/ModalContext';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';

const INITIAL_DISPLAY_LIMIT = 60;

interface ComponentImpactModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceLabel: string;
  entries: ReverseComponentReferenceEntry[];
  glyphs?: Record<number, GlyphData>;
  ivsVariants?: Record<string, IvsGlyphVariant>;
  upm: number;
  themeClasses: ThemeClasses;
  onSelectGlyphByUnicode?: (unicode: number) => void;
  onPropagate?: () => void;
  propagateDisabled?: boolean;
}

export const ComponentImpactModal: React.FC<ComponentImpactModalProps> = ({
  isOpen,
  onClose,
  sourceLabel,
  entries,
  glyphs,
  ivsVariants,
  upm,
  themeClasses,
  onSelectGlyphByUnicode,
  onPropagate,
  propagateDisabled = false,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const [displayLimit, setDisplayLimit] = useState(INITIAL_DISPLAY_LIMIT);

  useExternalModalPresence(isOpen);
  useDialogFocusTrap(modalRef, isOpen);

  useEffect(() => {
    if (isOpen) {
      setDisplayLimit(INITIAL_DISPLAY_LIMIT);
    }
  }, [isOpen, sourceLabel]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const onKeyDownCapture = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDownCapture, true);
    return () => window.removeEventListener('keydown', onKeyDownCapture, true);
  }, [isOpen, onClose]);

  const lockedCount = useMemo(() => entries.filter((e) => e.locked).length, [entries]);
  const unlockedCount = entries.length - lockedCount;
  const visibleEntries = useMemo(() => entries.slice(0, displayLimit), [entries, displayLimit]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        className={`w-full max-w-2xl max-h-[85vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${themeClasses.modalBg} ${themeClasses.border}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`「${sourceLabel}」の逆引き参照・影響確認`}
        tabIndex={-1}
      >
        <div className={`px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}>
          <div className="flex items-center gap-2 min-w-0">
            <Link2 className={`w-4 h-4 shrink-0 ${themeClasses.accentText}`} />
            <div className="min-w-0">
              <h3 className={`text-sm font-bold truncate ${themeClasses.textPrimary}`}>
                「{sourceLabel}」の逆引き・影響確認
              </h3>
              <p className={`text-[11px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                全 {entries.length} 件（更新対象 {unlockedCount} / ロック除外 {lockedCount}）
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onPropagate && (
              <button
                type="button"
                disabled={propagateDisabled || unlockedCount === 0}
                onClick={() => {
                  onPropagate();
                  onClose();
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-45 ${themeClasses.accentBtn}`}
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                <span>一括追従 ({unlockedCount})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`p-1.5 rounded-lg cursor-pointer ${themeClasses.activeToolHover}`}
              aria-label="閉じる"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
          {entries.length === 0 ? (
            <div className={`py-10 text-center text-xs ${themeClasses.textMuted}`}>
              この部品をリンク参照している文字はありません。
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2">
                {visibleEntries.map((entry) => {
                  const targetGlyph =
                    entry.kind === 'glyph' && entry.unicode !== undefined
                      ? glyphs?.[entry.unicode]
                      : entry.ivsKey
                        ? ivsVariants?.[entry.ivsKey]?.glyph
                        : undefined;
                  const resolvedContours = targetGlyph
                    ? resolveGlyphContoursForTools(targetGlyph, { unitsPerEm: upm })
                    : [];
                  const renderGroups =
                    resolvedContours.length > 0 ? groupContoursForRendering(resolvedContours) : [];
                  const viewBox =
                    renderGroups.length > 0
                      ? getSafeGlyphViewBox(resolvedContours, upm)
                      : `0 0 ${upm} ${upm}`;
                  const canJump =
                    entry.kind === 'glyph' &&
                    entry.unicode !== undefined &&
                    Boolean(onSelectGlyphByUnicode);
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      disabled={!canJump}
                      onClick={() => {
                        if (canJump && entry.unicode !== undefined && onSelectGlyphByUnicode) {
                          onSelectGlyphByUnicode(entry.unicode);
                          onClose();
                        }
                      }}
                      className={`p-2 rounded-xl border text-center flex flex-col items-center gap-1 transition-colors cursor-pointer disabled:cursor-default disabled:opacity-75 ${themeClasses.cardBg} ${themeClasses.border} ${canJump ? themeClasses.activeToolHover : ''}`}
                      title={
                        canJump
                          ? `「${entry.label}」を開く${entry.locked ? '（ロック中のため一括追従から除外）' : ''}`
                          : `${entry.label}（IVS異体字）`
                      }
                    >
                      <div className="relative w-12 h-12 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 flex items-center justify-center overflow-hidden">
                        {renderGroups.length > 0 ? (
                          <svg viewBox={viewBox} className={`w-full h-full p-0.5 ${themeClasses.textPrimary}`} aria-hidden="true">
                            {renderGroups.map((group) => (
                              <path
                                key={group.id}
                                d={group.d}
                                fill="currentColor"
                                fillRule={group.fillRule}
                              />
                            ))}
                          </svg>
                        ) : (
                          <span className="text-lg font-bold opacity-60">{entry.label}</span>
                        )}
                        {entry.locked && (
                          <span className="absolute top-0.5 right-0.5 p-0.5 rounded bg-amber-500/90 text-white">
                            <Lock className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="w-full flex items-center justify-center gap-0.5 text-[11px] font-bold">
                        <span className="truncate">{entry.label}</span>
                        {canJump && <ArrowUpRight className="w-2.5 h-2.5 shrink-0 opacity-60" />}
                      </div>
                      <span className={`text-[9.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                        {entry.refCount}箇所
                      </span>
                    </button>
                  );
                })}
              </div>
              {entries.length > displayLimit && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setDisplayLimit((prev) => prev + INITIAL_DISPLAY_LIMIT)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    さらに表示（残り {entries.length - displayLimit} 件）
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
