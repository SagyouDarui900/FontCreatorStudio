import React from 'react';
import { X, Maximize2, Minimize2 } from 'lucide-react';
import { getThemeClasses, ThemeMode } from '../../utils/theme';
import { FontProject, GlyphData } from '../../types';
import { ModalTabs } from '../modals/ModalTabs';
import { ModalFooter } from '../modals/ModalFooter';
import { useIvsVariantManagerState } from './useIvsVariantManagerState';
import { IvsRegisteredTab } from './IvsRegisteredTab';
import { IvsPresetsTab } from './IvsPresetsTab';
import { IvsAboutTab } from './IvsAboutTab';

export interface IvsVariantManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedUnicode: number;
  selectedChar: string;
  glyphs: Record<number, GlyphData>;
  project?: FontProject;
  setProject?: React.Dispatch<React.SetStateAction<FontProject>>;
  activeIvsKey?: string | null;
  onSelectIvsVariant?: (ivsKey: string | null) => void;
  onSelectGlyph: (unicode: number) => void;
  onShowToast: (message: string, type: 'info' | 'success' | 'warning' | 'error') => void;
  theme: ThemeMode;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onCompareWithBase?: (baseUnicode: number, ivsKey: string) => void;
}

export const IvsVariantManagerModal: React.FC<IvsVariantManagerModalProps> = ({
  isOpen,
  onClose,
  selectedUnicode,
  selectedChar,
  glyphs,
  project,
  setProject,
  activeIvsKey = null,
  onSelectIvsVariant,
  onSelectGlyph,
  onShowToast,
  theme,
  commitAtomicBatch,
  onCompareWithBase,
}) => {
  const themeClasses = getThemeClasses(theme);
  const state = useIvsVariantManagerState({
    isOpen,
    onClose,
    selectedChar,
    glyphs,
    project,
    setProject,
    activeIvsKey,
    onSelectIvsVariant,
    onSelectGlyph,
    onShowToast,
    commitAtomicBatch,
  });

  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 z-[60] ${
        state.isFullscreen
          ? 'p-0 w-screen h-[100dvh] bg-black/85 flex flex-col select-none'
          : 'flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-black/75 select-none'
      }`}
    >
      <div
        ref={state.modalRef}
        role="dialog"
        aria-modal="true"
        aria-label="IVS 異体字管理"
        className={`flex flex-col overflow-hidden ${themeClasses.modalBg} ${
          state.isFullscreen
            ? 'w-screen h-[100dvh] rounded-none border-none'
            : `w-full h-[100dvh] sm:h-auto sm:max-w-5xl border-0 sm:border ${themeClasses.border} rounded-none sm:rounded-2xl sm:max-h-[92vh]`
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] sm:px-5 sm:py-2.5 sm:pt-2.5 border-b shrink-0 ${themeClasses.toolbarBg} ${themeClasses.border}`}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="min-w-0">
              <h2 className={`text-sm sm:text-base font-bold flex items-center gap-2 truncate ${themeClasses.textPrimary}`}>
                IVS 異体字管理
              </h2>
              <p className={`hidden sm:block text-xs ${themeClasses.textMuted}`}>
                cmap format 14 テーブルを書き出し、1つのコードポイントに対して規格や伝統字形を切り替える異体字を作図・管理します
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-1.5 shrink-0">
            <button
              type="button"
              onClick={() => state.setIsFullscreen(!state.isFullscreen)}
              className={`hidden sm:flex p-1.5 px-2.5 rounded-lg border text-xs font-semibold items-center space-x-1.5 transition-colors cursor-pointer ${
                state.isFullscreen
                  ? themeClasses.activeTool
                  : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
              }`}
              title={state.isFullscreen ? '通常表示に戻す (F または Esc)' : '全画面表示に拡大 (F)'}
            >
              {state.isFullscreen ? (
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
              type="button"
              onClick={onClose}
              className={`p-2 max-sm:min-w-[40px] max-sm:min-h-[40px] flex items-center justify-center rounded-xl border transition-colors shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              title="閉じる"
              aria-label="閉じる"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <ModalTabs
          tabs={[
            {
              id: 'registered',
              label: '登録済みIVS異体字',
              shortLabel: '登録済み',
              count: state.registeredVariants.length,
            },
            {
              id: 'presets',
              label: 'Unicode IVS / 異体字データベース',
              shortLabel: 'IVS DB',
              count: state.allPresetEntries.length,
            },
            {
              id: 'about',
              label: 'IVS規格とフォント出力仕様について',
              shortLabel: 'IVS規格',
            },
          ]}
          activeId={state.activeTab}
          onChange={(id) => state.setActiveTab(id as typeof state.activeTab)}
          theme={theme}
          themeClasses={themeClasses}
          ariaLabel="IVS管理のタブ"
        />

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-4">
          {state.activeTab === 'registered' ? (
            <IvsRegisteredTab
              themeClasses={themeClasses}
              upm={state.upm}
              project={project}
              glyphs={glyphs}
              canEdit={Boolean(setProject)}
              activeIvsKey={activeIvsKey}
              registeredVariants={state.registeredVariants}
              filteredRegisteredVariants={state.filteredRegisteredVariants}
              registeredSearch={state.registeredSearch}
              onRegisteredSearchChange={state.setRegisteredSearch}
              customBaseInput={state.customBaseInput}
              onCustomBaseInputChange={state.setCustomBaseInput}
              customSelectorCode={state.customSelectorCode}
              onCustomSelectorCodeChange={state.setCustomSelectorCode}
              customCollection={state.customCollection}
              onCustomCollectionChange={state.setCustomCollection}
              customNote={state.customNote}
              onCustomNoteChange={state.setCustomNote}
              copyFromBaseOnCreate={state.copyFromBaseOnCreate}
              onCopyFromBaseOnCreateChange={state.setCopyFromBaseOnCreate}
              onRegisterCustom={state.handleRegisterCustom}
              copiedKey={state.copiedKey}
              confirmOverwriteKey={state.confirmOverwriteKey}
              confirmDeleteKey={state.confirmDeleteKey}
              editingMetaKey={state.editingMetaKey}
              onStartEditMeta={(variant) => {
                state.setEditingMetaKey(variant.id);
                state.setEditCollection(variant.collection || 'Adobe-Japan1');
                state.setEditNote(variant.note || '');
              }}
              onCancelEditMeta={() => state.setEditingMetaKey(null)}
              editCollection={state.editCollection}
              onEditCollectionChange={state.setEditCollection}
              editNote={state.editNote}
              onEditNoteChange={state.setEditNote}
              onSaveVariantMeta={state.handleSaveVariantMeta}
              onCopyIvsString={state.handleCopyIvsString}
              onCompareWithBase={onCompareWithBase}
              onSyncFromBase={state.handleSyncFromBase}
              onDeleteVariant={state.handleDeleteVariant}
              onSelectIvsVariant={onSelectIvsVariant}
              onClose={onClose}
              onShowToast={onShowToast}
            />
          ) : state.activeTab === 'presets' ? (
            <IvsPresetsTab
              themeClasses={themeClasses}
              selectedUnicode={selectedUnicode}
              selectedChar={selectedChar}
              glyphs={glyphs}
              ivsMap={state.ivsMap}
              canRegisterAndOpen={Boolean(setProject && onSelectIvsVariant)}
              allPresetCount={state.allPresetEntries.length}
              filteredPresetCount={state.filteredPresetEntries.length}
              visiblePresetEntries={state.visiblePresetEntries}
              presetDisplayLimit={state.presetDisplayLimit}
              onShowMore={() => state.setPresetDisplayLimit((prev) => prev + 48)}
              presetSearch={state.presetSearch}
              onPresetSearchChange={state.setPresetSearch}
              presetCategoryFilter={state.presetCategoryFilter}
              onPresetCategoryFilterChange={state.setPresetCategoryFilter}
              onRegisterPreset={state.registerVariant}
              onSelectGlyph={onSelectGlyph}
              onClose={onClose}
              onShowToast={onShowToast}
            />
          ) : (
            <IvsAboutTab themeClasses={themeClasses} />
          )}
        </div>

        {/* Footer */}
        <ModalFooter
          primaryLabel="閉じる"
          onPrimary={onClose}
          theme={theme}
          themeClasses={themeClasses}
        />
      </div>
    </div>
  );
};
