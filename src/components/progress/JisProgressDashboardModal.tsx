import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  X,
  BarChart3,
  Maximize2,
  Minimize2,
  ShieldCheck,
} from 'lucide-react';
import { FontProject, GlyphData } from '../../types';
import {
  calculateJisProgress,
  JOUYOU_KANJI_2136,
  getJisKuTenCode,
  JisStandardId,
} from '../../data/jisKanjiSets';
import { JIS_LEVEL_1_KANJI } from '../../data/jisLevel1';
import { JIS_LEVEL_2_KANJI } from '../../data/jisLevel2';
import { JIS_LEVEL_3_KANJI } from '../../data/jisLevel3';
import { JIS_LEVEL_4_KANJI } from '../../data/jisLevel4';
import { JINMEIYO_KANJI_864 } from '../../data/jinmeiyoKanji';
import { getThemeClasses, ThemeMode } from '../../utils/theme';
import { useIsTopModal } from '../modals/ModalStackFrame';
import { copyTextToClipboard } from '../../utils/clipboard';
import { isGlyphCompleted, resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import {
  analyzeGlyphComplexity,
  classifyGlyphComplexity,
  getCharacterCategoryType,
} from '../../utils/projectDiagnostics';
import { DEFAULT_UPM } from '../../utils/font/constants';
import { JisProgressToolbar } from './JisProgressToolbar';
import { JisProgressGlyphGrid } from './JisProgressGlyphGrid';

export interface JisProgressDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  theme: ThemeMode;
  onSelectGlyph: (unicode: number) => void;
  onShowToast: (message: string, type: 'info' | 'success' | 'warning' | 'error') => void;
  onOpenQualityModal?: () => void;
  onOpenIvsManager?: () => void;
}

type StandardTab = JisStandardId;
type StatusFilter = 'all' | 'missing' | 'completed' | 'needsReview';
type SortOrder = 'standard' | 'kuten' | 'unicode';

export const JisProgressDashboardModal: React.FC<JisProgressDashboardModalProps> = ({
  isOpen,
  onClose,
  project,
  theme,
  onSelectGlyph,
  onShowToast,
  onOpenQualityModal,
  onOpenIvsManager,
}) => {
  const themeClasses = getThemeClasses(theme);

  const [activeTab, setActiveTab] = useState<StandardTab>('jouyou');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('standard');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageSize] = useState(180);
  const [currentPage, setCurrentPage] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isTopModal = useIsTopModal();

  // Escape exits fullscreen first, F toggles fullscreen outside form fields
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput =
        activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      } else if ((e.key === 'f' || e.key === 'F') && !isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, isFullscreen, onClose]);

  const progress = useMemo(() => {
    return calculateJisProgress(project?.glyphs || {});
  }, [project?.glyphs]);

  const unitsPerEm = project?.metadata?.unitsPerEm || DEFAULT_UPM;

  const ivsSummary = useMemo(() => {
    const entries = Object.values(project?.ivsVariants || {});
    let drawn = 0;
    for (const v of entries) {
      if (isGlyphCompleted(v.glyph)) drawn++;
    }
    return { total: entries.length, drawn };
  }, [project?.ivsVariants]);

  // Shared completion + low-complexity review classification per character
  const { completedCharSet, needsReviewCharSet, glyphByChar } = useMemo(() => {
    const completed = new Set<string>();
    const needsReview = new Set<string>();
    const byChar = new Map<string, GlyphData>();
    const glyphs = project?.glyphs || {};

    Object.values(glyphs).forEach((g) => {
      if (!g) return;
      let cpChar = '';
      if (typeof g.unicode === 'number' && g.unicode > 0) {
        try {
          cpChar = String.fromCodePoint(g.unicode);
        } catch {
          cpChar = '';
        }
      }
      const ch = g.char || cpChar;
      if (!ch) return;
      byChar.set(ch, g);
      if (cpChar && cpChar !== ch) byChar.set(cpChar, g);

      if (!isGlyphCompleted(g)) return;
      completed.add(ch);
      if (cpChar && cpChar !== ch) completed.add(cpChar);

      const resolvedContours = resolveGlyphContoursForTools(
        g,
        project?.metadata,
        project?.pixelFontSettings
      );
      if (resolvedContours.length > 0) {
        const unicode = g.unicode || ch.codePointAt(0) || 0;
        const metrics = analyzeGlyphComplexity(resolvedContours, unicode, ch, unitsPerEm);
        const catType = getCharacterCategoryType(unicode, ch);
        const level = classifyGlyphComplexity(catType, metrics);
        if (!metrics.isAllClosed || metrics.nodeCount <= 2 || level === 'critically_low') {
          needsReview.add(ch);
          if (cpChar && cpChar !== ch) needsReview.add(cpChar);
        }
      }
    });

    return {
      completedCharSet: completed,
      needsReviewCharSet: needsReview,
      glyphByChar: byChar,
    };
  }, [project?.glyphs, project?.metadata, project?.pixelFontSettings, unitsPerEm]);

  // Base list depending on active tab
  const rawList = useMemo(() => {
    switch (activeTab) {
      case 'jouyou':
        return JOUYOU_KANJI_2136;
      case 'jinmeiyo':
        return JINMEIYO_KANJI_864;
      case 'jis1':
        return JIS_LEVEL_1_KANJI;
      case 'jis2':
        return JIS_LEVEL_2_KANJI;
      case 'jis3':
        return JIS_LEVEL_3_KANJI;
      case 'jis4':
        return JIS_LEVEL_4_KANJI;
    }
  }, [activeTab]);

  const tabStatusCounts = useMemo(() => {
    let missing = 0;
    let completed = 0;
    let needsReview = 0;
    rawList.forEach((ch) => {
      if (completedCharSet.has(ch)) {
        completed++;
        if (needsReviewCharSet.has(ch)) {
          needsReview++;
        }
      } else {
        missing++;
      }
    });
    return {
      total: rawList.length,
      missing,
      completed,
      needsReview,
    };
  }, [rawList, completedCharSet, needsReviewCharSet]);

  // Filtered and sorted list
  const filteredList = useMemo(() => {
    let list = [...rawList];

    // Status filter
    if (statusFilter === 'missing') {
      list = list.filter((ch) => !completedCharSet.has(ch));
    } else if (statusFilter === 'completed') {
      list = list.filter((ch) => completedCharSet.has(ch));
    } else if (statusFilter === 'needsReview') {
      list = list.filter((ch) => needsReviewCharSet.has(ch));
    }

    // Search query (character, JIS Ku-Ten, Unicode hex)
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const hexQuery = q.startsWith('u+') ? q.slice(2) : q;
      list = list.filter((ch) => {
        if (ch.toLowerCase().includes(q)) return true;
        const cp = ch.codePointAt(0);
        if (hexQuery.length > 0 && cp !== undefined && cp.toString(16).toLowerCase().includes(hexQuery)) return true;
        const kuten = getJisKuTenCode(ch);
        if (kuten && kuten.kuTenStr.toLowerCase().includes(q)) return true;
        return false;
      });
    }

    // Sort order
    if (sortOrder === 'unicode') {
      list.sort((a, b) => (a.codePointAt(0) || 0) - (b.codePointAt(0) || 0));
    } else if (sortOrder === 'kuten') {
      list.sort((a, b) => {
        const ka = getJisKuTenCode(a);
        const kb = getJisKuTenCode(b);
        const scoreA = ka ? ka.ku * 100 + ka.ten : 999999;
        const scoreB = kb ? kb.ku * 100 + kb.ten : 999999;
        if (scoreA !== scoreB) return scoreA - scoreB;
        return (a.codePointAt(0) || 0) - (b.codePointAt(0) || 0);
      });
    }

    return list;
  }, [rawList, statusFilter, searchQuery, sortOrder, completedCharSet, needsReviewCharSet]);

  const totalPages = Math.max(1, Math.ceil(filteredList.length / pageSize));
  const validPage = Math.min(currentPage, totalPages);
  const pagedList = useMemo(() => {
    const start = (validPage - 1) * pageSize;
    return filteredList.slice(start, start + pageSize);
  }, [filteredList, validPage, pageSize]);

  // Jump to character in editor
  const handleJumpToChar = useCallback(
    (char: string) => {
      const unicode = char.codePointAt(0);
      if (!unicode) return;
      onSelectGlyph(unicode);
      onClose();
      onShowToast(`「${char}」(U+${unicode.toString(16).toUpperCase()}) を開きました`, 'success');
    },
    [onSelectGlyph, onClose, onShowToast]
  );

  // Jump to first missing character in active category
  const handleJumpToFirstMissing = useCallback(() => {
    const missing = rawList.find((ch) => !completedCharSet.has(ch));
    if (missing) {
      handleJumpToChar(missing);
    } else {
      onShowToast('この規格の文字はすべて作成完了しています！', 'success');
    }
  }, [rawList, completedCharSet, handleJumpToChar, onShowToast]);

  const handleCopyMissingChars = useCallback(() => {
    const missingChars = rawList.filter((ch) => !completedCharSet.has(ch));
    if (missingChars.length === 0) {
      onShowToast('この規格の未作成文字はありません', 'info');
      return;
    }
    copyTextToClipboard(missingChars.join(''))
      .then((ok) => {
        if (ok) {
          onShowToast(`未作成の ${missingChars.length} 字をコピーしました`, 'success');
        } else {
          onShowToast('クリップボードへのコピーに失敗しました', 'error');
        }
      })
      .catch(() => {
        onShowToast('クリップボードへのコピーに失敗しました', 'error');
      });
  }, [rawList, completedCharSet, onShowToast]);

  const handleSelectTab = useCallback((tab: StandardTab) => {
    setActiveTab(tab);
    setCurrentPage(1);
  }, []);

  const handleSelectStatusFilter = useCallback((status: StatusFilter) => {
    setStatusFilter(status);
    setCurrentPage(1);
  }, []);

  const handleSelectSortOrder = useCallback((order: SortOrder) => {
    setSortOrder(order);
    setCurrentPage(1);
  }, []);

  const handleChangeSearchQuery = useCallback((query: string) => {
    setSearchQuery(query);
    setCurrentPage(1);
  }, []);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="JIS規格・制作進捗"
      className={`fixed inset-0 z-[60] ${
        isFullscreen
          ? 'p-0 w-screen h-[100dvh] bg-black/85 flex flex-col'
          : 'flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-black/75 select-none'
      }`}
    >
      <div
        className={`flex flex-col overflow-hidden ${themeClasses.modalBg} ${
          isFullscreen
            ? 'w-screen h-[100dvh] rounded-none border-none'
            : `w-full h-[100dvh] sm:h-auto sm:max-w-6xl border-0 sm:border ${themeClasses.border} rounded-none sm:rounded-2xl sm:max-h-[92vh]`
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] sm:px-4 sm:py-2.5 sm:pt-2.5 border-b shrink-0 ${themeClasses.toolbarBg} ${themeClasses.border}`}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className={`hidden sm:flex w-8 h-8 rounded-xl border items-center justify-center shrink-0 ${themeClasses.accentBadge}`}>
              <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 flex flex-col xl:flex-row xl:items-baseline xl:gap-3">
              <h2 className={`text-sm sm:text-base font-bold flex items-center gap-2 truncate ${themeClasses.textPrimary}`}>
                JIS規格・制作進捗
              </h2>
              <p className={`hidden sm:block text-[11px] truncate ${themeClasses.textMuted}`}>
                常用2,136・人名用864・JIS第1(2,965)・第2(3,390)・第3(1,259)・第4(2,436) / IVS登録 {ivsSummary.total}件 (作図 {ivsSummary.drawn})
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-1.5 shrink-0">
            {onOpenIvsManager && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenIvsManager();
                }}
                className={`hidden sm:flex p-1.5 px-2.5 rounded-lg border text-xs font-semibold items-center gap-1.5 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                title="IVS 異体字セレクタ管理を開く"
              >
                <span>IVS {ivsSummary.drawn}/{ivsSummary.total}</span>
              </button>
            )}
            {onOpenQualityModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenQualityModal();
                }}
                className={`hidden sm:flex p-1.5 px-2.5 rounded-lg border text-xs font-semibold items-center space-x-1.5 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                title="品質チェック・プロジェクト診断を開く"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>品質・診断</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsFullscreen(!isFullscreen)}
              className={`hidden sm:flex p-1.5 px-2.5 rounded-lg border text-xs font-semibold items-center space-x-1.5 transition-colors cursor-pointer ${
                isFullscreen
                  ? themeClasses.activeTool
                  : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
              }`}
              title={isFullscreen ? '通常表示に戻す (F または Esc)' : '全画面表示に拡大 (F)'}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>通常</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>全画面</span>
                </>
              )}
            </button>
            <button
              onClick={onClose}
              className={`p-1.5 max-sm:min-w-[40px] max-sm:min-h-[40px] flex items-center justify-center rounded-xl border transition-colors shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              title="閉じる"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <JisProgressToolbar
          themeClasses={themeClasses}
          progress={progress}
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          statusFilter={statusFilter}
          onSelectStatusFilter={handleSelectStatusFilter}
          tabStatusCounts={tabStatusCounts}
          sortOrder={sortOrder}
          onSelectSortOrder={handleSelectSortOrder}
          searchQuery={searchQuery}
          onChangeSearchQuery={handleChangeSearchQuery}
          onCopyMissingChars={handleCopyMissingChars}
          onJumpToFirstMissing={handleJumpToFirstMissing}
        />

        <JisProgressGlyphGrid
          themeClasses={themeClasses}
          project={project}
          unitsPerEm={unitsPerEm}
          filteredCount={filteredList.length}
          pagedList={pagedList}
          completedCharSet={completedCharSet}
          needsReviewCharSet={needsReviewCharSet}
          glyphByChar={glyphByChar}
          onJumpToChar={handleJumpToChar}
        />

        {/* Footer Pagination */}
        <div
          className={`px-3.5 sm:px-4 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] sm:py-2.5 border-t flex flex-wrap items-center justify-between gap-2 shrink-0 ${themeClasses.toolbarBg} ${themeClasses.border}`}
        >
          <div className={`text-xs tabular-nums ${themeClasses.textMuted}`}>
            全 <strong>{filteredList.length}</strong> 字中{' '}
            <span className="font-mono">
              {Math.min(filteredList.length, (validPage - 1) * pageSize + 1)}〜
              {Math.min(filteredList.length, validPage * pageSize)} 字
            </span>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                disabled={validPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className={`px-2.5 py-1 rounded-lg border text-xs font-bold disabled:opacity-40 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
              >
                前へ
              </button>
              <span className={`text-xs font-mono font-bold px-2 ${themeClasses.textPrimary}`}>
                {validPage} / {totalPages}
              </span>
              <button
                disabled={validPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className={`px-2.5 py-1 rounded-lg border text-xs font-bold disabled:opacity-40 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
              >
                次へ
              </button>
            </div>
          )}

          <button
            onClick={onClose}
            className={`max-sm:w-full min-h-[40px] sm:min-h-0 px-4 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
};
