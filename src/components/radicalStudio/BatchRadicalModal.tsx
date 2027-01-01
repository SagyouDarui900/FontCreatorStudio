import React, { useState, useMemo, useCallback, useRef } from 'react';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';
import { Layers, AlertCircle } from 'lucide-react';
import { PathContour, RadicalPlacement, GlyphData } from '../../types';
import { transformContoursForPlacement, contoursToSvgPath } from '../../utils/path';
import { getThemeClasses, ThemeMode } from '../../utils/theme';
import { ModalFooter } from '../modals/ModalFooter';
import { ModalSection } from '../modals/ModalSection';
import { ModalShell } from '../modals/ModalShell';

export interface BatchRadicalModalProps {
  isOpen: boolean;
  onClose: () => void;
  radicalName: string;
  sourceContours: PathContour[];
  defaultKanjiList?: string[];
  allGlyphs: Record<number, GlyphData>;
  onBatchInsert: (contours: PathContour[], targetChars: string[]) => void;
  theme: ThemeMode;
  /** Baseline Y in screen coordinates. Placed contours never extend below it. */
  baselineY?: number;
  /** Units per em of the project. The placement preview uses it for its viewBox. */
  unitsPerEm?: number;
  /** Initial placement inferred from the radical category (defaults to 'hen'). */
  defaultPlacement?: RadicalPlacement;
}

/**
 * Default batch selection: only kanji with no contours yet, up to `limit`.
 * Selecting already-drawn kanji by default would append the radical a
 * second time to kanji that already contain it.
 */
export function getDefaultBatchSelection(
  defaultKanjiList: readonly string[],
  allGlyphs: Record<number, GlyphData>,
  limit = 30
): string[] {
  return defaultKanjiList
    .filter((ch) => {
      const code = ch.codePointAt(0);
      if (!code) return false;
      const glyph = allGlyphs[code];
      if (glyph?.locked) return false;
      return !glyph || !glyph.contours || glyph.contours.length === 0;
    })
    .slice(0, limit);
}

const EMPTY_KANJI_LIST: string[] = [];

export const BatchRadicalModal: React.FC<BatchRadicalModalProps> = ({
  isOpen,
  onClose,
  radicalName,
  sourceContours,
  defaultKanjiList = EMPTY_KANJI_LIST,
  allGlyphs,
  onBatchInsert,
  theme,
  baselineY,
  unitsPerEm,
  defaultPlacement = 'hen',
}) => {
  const themeClasses = getThemeClasses(theme);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const handleEscapeOrClose = useCallback(() => {
    if (isFullscreen) {
      setIsFullscreen(false);
    } else {
      onClose();
    }
  }, [isFullscreen, onClose]);

  useDialogFocusTrap(dialogRef, isOpen, handleEscapeOrClose);

  React.useEffect(() => {
    if (!isOpen) {
      setIsFullscreen(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      const target = document.activeElement as HTMLElement | null;
      const tag = target?.tagName.toLowerCase();
      const isInput =
        tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target?.isContentEditable);
      if ((e.key === 'f' || e.key === 'F') && !isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const [placement, setPlacement] = useState<RadicalPlacement>(defaultPlacement);
  const [selectedChars, setSelectedChars] = useState<Set<string>>(() => {
    return new Set(getDefaultBatchSelection(defaultKanjiList, allGlyphs));
  });
  const [customInput, setCustomInput] = useState('');

  const defaultKanjiListRef = useRef(defaultKanjiList);
  defaultKanjiListRef.current = defaultKanjiList;
  const allGlyphsRef = useRef(allGlyphs);
  allGlyphsRef.current = allGlyphs;
  const defaultKanjiKey = defaultKanjiList.join('\u0000');
  React.useEffect(() => {
    if (isOpen) {
      setPlacement(defaultPlacement);
      setSelectedChars(
        new Set(getDefaultBatchSelection(defaultKanjiListRef.current, allGlyphsRef.current))
      );
      setCustomInput('');
    }
  }, [isOpen, defaultKanjiKey, defaultPlacement]);

  // Transformed contours preview
  const transformedContours = useMemo(() => {
    return transformContoursForPlacement(sourceContours, placement, undefined, { baselineY, unitsPerEm });
  }, [sourceContours, placement, baselineY, unitsPerEm]);

  const previewSvgPath = useMemo(() => {
    return contoursToSvgPath(transformedContours);
  }, [transformedContours]);

  // Combine default kanji list with user custom input
  const candidateKanjiList = useMemo(() => {
    const list = [...defaultKanjiList];
    if (customInput.trim()) {
      const added = Array.from(customInput.replace(/[\s,、]+/g, '')).filter(
        (c) => c.trim().length > 0
      );
      added.forEach((ch) => {
        if (!list.includes(ch)) list.push(ch);
      });
    }
    return list;
  }, [defaultKanjiList, customInput]);

  const handleToggleChar = useCallback(
    (ch: string) => {
      const code = ch.codePointAt(0);
      if (code && allGlyphs[code]?.locked) return;
      setSelectedChars((prev) => {
        const next = new Set(prev);
        if (next.has(ch)) next.delete(ch);
        else next.add(ch);
        return next;
      });
    },
    [allGlyphs]
  );

  const handleSelectAll = useCallback(() => {
    const unlocked = candidateKanjiList.filter((ch) => {
      const code = ch.codePointAt(0);
      return !(code && allGlyphs[code]?.locked);
    });
    setSelectedChars(new Set(unlocked));
  }, [candidateKanjiList, allGlyphs]);

  const handleSelectMissingOnly = useCallback(() => {
    const missingOnly = candidateKanjiList.filter((ch) => {
      const code = ch.codePointAt(0);
      if (!code) return false;
      const g = allGlyphs[code];
      if (g?.locked) return false;
      return !g || !g.contours || g.contours.length === 0;
    });
    setSelectedChars(new Set(missingOnly));
  }, [candidateKanjiList, allGlyphs]);

  const handleDeselectAll = useCallback(() => {
    setSelectedChars(new Set());
  }, []);

  const handleExecuteBatch = useCallback(() => {
    const chars = Array.from(selectedChars);
    if (chars.length === 0) return;
    onBatchInsert(transformedContours, chars);
    onClose();
  }, [selectedChars, transformedContours, onBatchInsert, onClose]);

  if (!isOpen) return null;

  return (
    <div ref={dialogRef}>
      <ModalShell
      title="部首パーツの複数漢字一括流し込み（バッチ合成）"
      subtitle={`「${radicalName}」パーツを対象漢字群に一括で変形配置・合成します`}
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="3xl"
      isFullscreen={isFullscreen}
      onToggleFullscreen={() => setIsFullscreen((v) => !v)}
      onClose={onClose}
      ariaLabel="部首パーツの一括流し込み"
      footer={
        <ModalFooter
          primaryLabel={`選択した ${selectedChars.size} 文字へ一括流し込み`}
          primaryIcon={<Layers className="w-3.5 h-3.5" />}
          onPrimary={handleExecuteBatch}
          primaryDisabled={selectedChars.size === 0}
          onCancel={onClose}
          leftInfo={
            <span className={`text-[11px] flex items-center gap-1.5 ${themeClasses.textMuted}`}>
              <AlertCircle className={`w-4 h-4 shrink-0 ${themeClasses.accentText}`} />
              <span>既存の作図データがある文字は、輪郭を保護したまま追加合成されます</span>
            </span>
          }
          theme={theme}
          themeClasses={themeClasses}
        />
      }
    >
      <div className="space-y-3">
        {/* Configuration: Placement & Preview */}
        <ModalSection title="変形配置位置" themeClasses={themeClasses}>
          <div className="flex flex-col sm:flex-row items-center gap-4">
            {/* Radical Preview Box */}
            <div
              className={`w-20 h-20 rounded-xl border flex items-center justify-center relative overflow-hidden shrink-0 ${themeClasses.cardBg} ${themeClasses.border}`}
            >
              <svg viewBox={`0 0 ${unitsPerEm ?? 1000} ${unitsPerEm ?? 1000}`} className="w-full h-full p-2">
                <rect x="0" y="0" width={unitsPerEm ?? 1000} height={unitsPerEm ?? 1000} fill="none" stroke="currentColor" strokeDasharray="40 40" strokeWidth="10" className="text-stone-300 dark:text-stone-700" />
                <path d={previewSvgPath} fill="currentColor" className="text-emerald-600 dark:text-emerald-400" />
              </svg>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 flex-1 w-full">
              {[
                { id: 'hen', label: '偏 (左)' },
                { id: 'tsukuri', label: '旁 (右)' },
                { id: 'kanmuri', label: '冠 (上)' },
                { id: 'ashi', label: '脚 (下)' },
                { id: 'tare', label: '垂 (左上)' },
                { id: 'nyo', label: '繞 (左下)' },
                { id: 'kamae', label: '構 (囲み)' },
                { id: 'center_small', label: '中央 (60%)' },
                { id: 'original', label: '原寸' },
              ].map((item) => (
                <button
                  key={item.id}
                  onClick={() => setPlacement(item.id as RadicalPlacement)}
                  className={`min-h-[44px] px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                    placement === item.id
                      ? themeClasses.accentBtn
                      : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </ModalSection>

        {/* Quick Stats & Custom Input */}
        <ModalSection title="流し込み対象漢字の追加指定（自由入力）" themeClasses={themeClasses}>
          <input
            type="text"
            placeholder="例: 村林森校板桜 (文字を直接入力またはペースト)"
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            className={`w-full border rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
          />
          <p className={`text-[10px] mt-1 ${themeClasses.textMuted}`}>
            ※主部首が対象部首の標準漢字リストに加えて、入力した文字も選択候補に追加されます
          </p>
        </ModalSection>

        {/* Selection */}
        <ModalSection
          title="対象漢字の選択"
          badge={
            <span className={`text-[11px] font-bold ${themeClasses.textPrimary}`}>
              対象選択: <strong className={themeClasses.accentText}>{selectedChars.size}</strong> / {candidateKanjiList.length} 文字
            </span>
          }
          themeClasses={themeClasses}
        >
          <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
            <button
              onClick={handleSelectAll}
              className={`min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              全選択
            </button>
            <button
              onClick={handleSelectMissingOnly}
              className={`min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer ${themeClasses.border}`}
            >
              未作成のみ選択
            </button>
            <button
              onClick={handleDeselectAll}
              className={`min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              全解除
            </button>
          </div>
          <p className={`text-[10.5px] ${themeClasses.textMuted}`}>
            既定では未作成の最大30字だけが選ばれています。「全選択」で候補の全文字を選べます。
          </p>

          {/* Candidates Grid */}
          <div className={`min-h-[240px] ${isFullscreen ? 'max-h-[60vh]' : 'max-h-[45vh]'} overflow-y-auto`}>
            {candidateKanjiList.length === 0 ? (
              <div className={`h-32 flex items-center justify-center text-xs ${themeClasses.textMuted}`}>
                候補漢字がありません。上の入力欄に漢字を追加してください。
              </div>
            ) : (
              <div
                className={`grid grid-cols-6 sm:grid-cols-10 ${
                  isFullscreen ? 'md:grid-cols-12 lg:grid-cols-[repeat(16,minmax(0,1fr))]' : 'md:grid-cols-12'
                } gap-2`}
              >
                {candidateKanjiList.map((ch) => {
                  const isSelected = selectedChars.has(ch);
                  const code = ch.codePointAt(0) || 0;
                  const glyph = allGlyphs[code];
                  const isLocked = Boolean(glyph?.locked);
                  const hasExisting = glyph && glyph.contours && glyph.contours.length > 0;

                  return (
                    <button
                      key={ch}
                      type="button"
                      disabled={isLocked}
                      onClick={() => handleToggleChar(ch)}
                      className={`p-2 rounded-xl border flex flex-col items-center justify-center transition-colors relative ${
                        isLocked
                          ? `${themeClasses.cardBg} ${themeClasses.border} opacity-45 cursor-not-allowed`
                          : isSelected
                            ? `${themeClasses.accentBadge} cursor-pointer`
                            : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover} cursor-pointer`
                      }`}
                    >
                      <span className="text-xl font-medium leading-none mb-1">{ch}</span>
                      <span className={`text-[9px] font-mono leading-none ${isLocked ? 'text-rose-500 font-bold' : 'opacity-60'}`}>
                        {isLocked ? 'ロック' : hasExisting ? `${glyph.contours.length}画あり` : '未作成'}
                      </span>
                      {isSelected && !isLocked && (
                        <span className={`absolute top-1 right-1 w-2 h-2 rounded-full ${themeClasses.accentBtn}`} />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </ModalSection>
      </div>
    </ModalShell>
    </div>
  );
};
