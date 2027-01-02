import React, { useState, useMemo, useEffect, useRef } from 'react';
import { X, Search, Maximize2, Minimize2 } from 'lucide-react';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import { BeginnerTutorialTab } from './help/BeginnerTutorialTab';
import { GlossaryTab } from './help/GlossaryTab';
import { FeedbackTab } from './help/FeedbackTab';
import { useIsInsideModalStackFrame, useIsTopModal, useDialogFocusTrap } from './modals/ModalStackFrame';
import { ModalFooter } from './modals/ModalFooter';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import {
  BASE_SHORTCUTS,
  FAQ_ITEMS,
  FEATURE_ITEMS,
  HELP_TABS,
  SHORTCUT_CATEGORIES,
  type HelpMainTab,
  type ShortcutCategoryId,
  type ShortcutItem,
} from './help/shortcutsHelpData';
import { formatShortcutComboTokens, resolveShortcutCombo } from '../utils/userPreferences';

interface ShortcutsHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeMode;
  initialTab?: HelpMainTab;
}

export const ShortcutsHelpModal: React.FC<ShortcutsHelpModalProps> = ({
  isOpen,
  onClose,
  theme,
  initialTab = 'tutorial',
}) => {
  const [activeTab, setActiveTab] = useState<HelpMainTab>(initialTab);
  const [selectedCategory, setSelectedCategory] = useState<'all' | ShortcutCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const { preferences } = useUserPreferences();

  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const isTopModal = useIsTopModal();
  const hasFrameTrap = useIsInsideModalStackFrame();

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useDialogFocusTrap(modalRef, isOpen && isTopModal && !hasFrameTrap, () => {
    if (isFullscreen) {
      setIsFullscreen(false);
    } else {
      onClose();
    }
  });

  // Keyboard shortcut: F toggles fullscreen outside form fields, and Escape exits fullscreen first inside ModalStackFrame
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      if (hasFrameTrap && e.key === 'Escape' && isFullscreen) {
        e.preventDefault();
        e.stopPropagation();
        setIsFullscreen(false);
        return;
      }
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput =
        activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if ((e.key === 'f' || e.key === 'F') && !isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [isOpen, isTopModal, hasFrameTrap, isFullscreen]);

  const resolvedShortcuts = useMemo<ShortcutItem[]>(() => {
    const confirmCombo = resolveShortcutCombo(preferences, 'confirm_action');
    const redoCombo = resolveShortcutCombo(preferences, 'redo');

    return BASE_SHORTCUTS.filter((item) => {
      if (item.dynamicId === 'shift_confirm') return confirmCombo === 'enter';
      if (item.dynamicId === 'redo_alt') return redoCombo === 'ctrl+shift+z';
      return true;
    }).map((item) => {
      if (!item.actionId) {
        switch (item.dynamicId) {
          case 'nudge':
            return {
              ...item,
              description: `選択要素を ${preferences.nudgeStep}単位移動（Shift で ${preferences.nudgeShiftStep}単位、Alt で ${preferences.nudgeAltStep}単位）`,
            };
          case 'pan_hold': {
            const panCombo = resolveShortcutCombo(preferences, 'pan_hold');
            if (panCombo && panCombo !== 'space') {
              return {
                ...item,
                keys: [...formatShortcutComboTokens(panCombo), '+', '左ドラッグ'],
              };
            }
            return item;
          }
          default:
            return item;
        }
      }

      const combo = resolveShortcutCombo(preferences, item.actionId);
      if (!combo) return item;

      if (item.actionId === 'toggle_outline' && combo === 'shift+o') {
        return item; // Preserve 'Shift + O または Alt + O または Alt + W'
      }
      if (item.actionId === 'delete_selected' && combo === 'delete') {
        return item; // Preserve 'Backspace / Delete'
      }

      return {
        ...item,
        keys: formatShortcutComboTokens(combo),
      };
    });
  }, [preferences]);

  const filteredShortcuts = useMemo(() => {
    return resolvedShortcuts.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesDesc = item.description.toLowerCase().includes(q);
        const matchesKey = item.keys.some((k) => k.toLowerCase().includes(q));
        return matchesDesc || matchesKey;
      }
      return true;
    });
  }, [resolvedShortcuts, selectedCategory, searchQuery]);

  if (!isOpen) return null;

  const dividerClass = themeClasses.border;
  const headingText = themeClasses.textPrimary;
  const mutedText = themeClasses.textMuted;
  const subtleText = themeClasses.textMuted;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !isFullscreen) {
          onClose();
        }
      }}
      className={`fixed inset-0 z-[60] anim-fade ${
        isFullscreen
          ? 'p-0 w-screen h-[100dvh] bg-black/85 flex flex-col'
          : 'flex items-center justify-center p-0 sm:p-4 bg-black/75 select-none'
      }`}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label="操作ガイド・ショートカット"
        tabIndex={-1}
        className={`flex flex-col overflow-hidden ${themeClasses.modalBg} ${
          isFullscreen
            ? 'w-screen h-[100dvh] rounded-none border-none shadow-none'
            : `w-full h-[100dvh] sm:h-auto max-w-5xl xl:max-w-6xl border-0 sm:border ${themeClasses.border} rounded-none sm:rounded-2xl shadow-none sm:shadow-2xl sm:max-h-[92vh]`
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between px-3.5 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] sm:px-5 sm:py-2.5 sm:pt-2.5 border-b shrink-0 ${themeClasses.headerBg} ${dividerClass}`}
        >
          <div className="min-w-0 flex-1 pr-3 flex flex-col sm:flex-row sm:items-baseline sm:gap-3">
            <h2 className={`text-sm sm:text-base font-bold truncate ${headingText}`}>
              操作ガイド・ショートカット
            </h2>
            <p className={`text-xs truncate ${themeClasses.textMuted}`}>
              作字手順、用語解説、機能概要、キーボード操作
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsFullscreen(!isFullscreen)}
              className={`hidden sm:flex px-2.5 py-1.5 rounded-lg border text-xs font-semibold items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                isFullscreen
                  ? themeClasses.activeTool
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
              }`}
              title={isFullscreen ? '通常サイズに戻す (F)' : '全画面で表示する (F)'}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">通常表示</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">全画面</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className={`p-1.5 min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              title="閉じる (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <nav
          role="tablist"
          aria-label="ガイド項目"
          className={`flex items-center px-3.5 sm:px-5 border-b shrink-0 gap-4 sm:gap-6 overflow-x-auto custom-scrollbar min-w-0 text-xs ${themeClasses.subtoolbarBg} ${dividerClass}`}
        >
          {HELP_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`py-2.5 min-h-[44px] sm:min-h-0 border-b-2 shrink-0 transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? `${themeClasses.accentBorder} ${themeClasses.accentText} font-bold`
                    : `border-transparent ${themeClasses.textMuted} hover:opacity-100 font-medium`
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {activeTab === 'tutorial' && (
            <BeginnerTutorialTab
              isLight={isLight}
              themeClasses={themeClasses}
              onOpenGlossary={() => setActiveTab('glossary')}
              onOpenFaq={() => setActiveTab('faq')}
            />
          )}

          {activeTab === 'glossary' && <GlossaryTab isLight={isLight} themeClasses={themeClasses} />}

          {activeTab === 'features' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                <h3 className={`text-xs font-bold ${headingText}`}>主な機能</h3>
                <p className={`text-xs ${mutedText}`}>
                  文字の描画から品質検査・書き出しまでに利用する機能の一覧です。
                </p>
              </div>

              <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-3 pt-3 border-t ${dividerClass}`}>
                {FEATURE_ITEMS.map((item) => (
                  <div
                    key={item.title}
                    className={`pb-3 border-b ${dividerClass} space-y-1`}
                  >
                    <h4 className={`text-xs font-bold ${headingText}`}>{item.title}</h4>
                    <p className={`text-xs leading-relaxed ${mutedText}`}>{item.body}</p>
                  </div>
                ))}
              </div>

              <div className="pt-1 space-y-1">
                <h4 className={`text-xs font-bold ${headingText}`}>
                  字面枠と余白（サイドベアリング）の目安
                </h4>
                <p className={`text-xs leading-relaxed ${mutedText}`}>
                  文字が隣り合って重ならないように、キャンバス内の字面枠を目安に輪郭を配置します。文字描画後に Shift + Alt + S を押すと、輪郭の幅に応じて左右余白と送り幅を自動設定できます。
                </p>
              </div>
            </div>
          )}

          {activeTab === 'shortcuts' && (
            <div className="space-y-3">
              {/* Search & Filter */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="relative flex-1 min-w-0">
                  <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${subtleText}`} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="操作名やキーで検索（例: 単純化, ズーム, Ctrl, Shift）"
                    className={`w-full pl-9 pr-8 py-2 sm:py-1.5 rounded-md border text-xs outline-none transition-colors focus:ring-1 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                  />
                  {searchQuery !== '' && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="検索をクリア"
                      className={`absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded cursor-pointer ${subtleText} hover:opacity-80`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <span className={`text-xs font-mono tabular-nums shrink-0 ${subtleText}`}>
                  {filteredShortcuts.length} 件
                </span>
              </div>

              <div className="flex items-center gap-1 overflow-x-auto pb-1 text-xs custom-scrollbar">
                {SHORTCUT_CATEGORIES.map((cat) => {
                  const isActive = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`px-2.5 py-1.5 min-h-[44px] sm:min-h-0 rounded-md font-medium shrink-0 whitespace-nowrap transition-colors cursor-pointer ${
                        isActive
                          ? themeClasses.activeTool
                          : `${themeClasses.subtoolbarBg} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {/* Shortcut Table */}
              {filteredShortcuts.length > 0 ? (
                <div className={`border-t ${dividerClass} grid grid-cols-1 lg:grid-cols-2 lg:gap-x-8`}>
                  {filteredShortcuts.map((item, idx) => (
                    <div
                      key={`${item.category}-${idx}`}
                      className={`py-2.5 border-b ${dividerClass} flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-3 text-xs min-w-0`}
                    >
                      <span className={`min-w-0 flex-1 jp-wrap leading-snug ${headingText}`}>
                        {item.description}
                      </span>
                      <div className="flex items-center flex-wrap gap-1 min-w-0 sm:max-w-[52%] sm:justify-end">
                        {item.keys.map((k, kIdx) =>
                          k === 'または' || k === '+' || k === '/' ? (
                            <span key={kIdx} className={`px-0.5 text-[11px] ${subtleText}`}>
                              {k}
                            </span>
                          ) : (
                            <kbd
                              key={kIdx}
                              className={`px-1.5 py-0.5 rounded font-mono font-semibold text-[11px] border ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                            >
                              {k}
                            </kbd>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className={`text-center py-8 text-xs ${subtleText}`}>
                  一致するショートカットはありません。
                </p>
              )}
            </div>
          )}

          {activeTab === 'faq' && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                <h3 className={`text-xs font-bold ${headingText}`}>よくある質問</h3>
                <p className={`text-xs ${mutedText}`}>
                  フォントの利用範囲、OS への導入手順、バックアップに関する質問と回答です。
                </p>
              </div>
              <dl className={`grid grid-cols-1 lg:grid-cols-2 lg:gap-x-8 border-t ${dividerClass}`}>
                {FAQ_ITEMS.map((item) => (
                  <div key={item.question} className={`py-3 border-b ${dividerClass} space-y-1`}>
                    <dt className={`text-xs font-bold ${headingText}`}>{item.question}</dt>
                    <dd className={`text-xs leading-relaxed ${mutedText}`}>{item.answer}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {activeTab === 'feedback' && <FeedbackTab isLight={isLight} themeClasses={themeClasses} />}
        </div>

        {/* Footer */}
        <ModalFooter
          primaryLabel="閉じる"
          onPrimary={onClose}
          leftInfo={
            <span className={`hidden sm:flex items-center gap-1.5 text-xs ${themeClasses.textMuted}`}>
              <kbd className={`px-1.5 py-0.5 rounded font-mono font-semibold text-[10px] border ${themeClasses.cardBg} ${themeClasses.border}`}>
                ?
              </kbd>
              <span>キーでいつでもこの画面を開けます</span>
            </span>
          }
          theme={theme}
          themeClasses={themeClasses}
        />
      </div>
    </div>
  );
};
