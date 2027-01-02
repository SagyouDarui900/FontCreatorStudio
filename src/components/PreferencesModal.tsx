import React from 'react';
import {
  Sliders,
  Keyboard,
  Eye,
  FolderKanban,
  HardDrive,
} from 'lucide-react';
import {
  CustomInputProfileConfig,
  ToolbarPosition,
} from '../types';
import { ResolvedThemeMode, ThemeClasses, ThemeMode, getThemeClasses, isLightTheme } from '../utils/theme';
import { getAnchorColorPalette } from '../utils/userPreferences';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import { LayoutPrefsTab } from './preferences/LayoutPrefsTab';
import { InputPrefsTab } from './preferences/InputPrefsTab';
import { CanvasPrefsTab } from './preferences/CanvasPrefsTab';
import { WorkflowPrefsTab } from './preferences/WorkflowPrefsTab';
import { BackupPrefsTab } from './preferences/BackupPrefsTab';
import { usePreferencesModalState } from './preferences/usePreferencesModalState';

export type PreferencesTabId = 'layout' | 'input' | 'canvas' | 'workflow' | 'backup';

export interface PreferencesModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeMode;
  resolvedTheme?: ResolvedThemeMode;
  /**
   * Resolved values from useTheme, passed through AppModalsHost. When
   * provided, the modal does not resolve the raw theme itself, which
   * would run window.matchMedia on every render while the theme is
   * 'system'. The fallbacks keep direct callers working.
   */
  isLight?: boolean;
  themeClasses?: ThemeClasses;
  onChangeTheme?: (mode: ThemeMode) => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  initialTab?: PreferencesTabId;
  toolbarPosition?: ToolbarPosition;
  onChangeToolbarPosition?: (pos: ToolbarPosition) => void;
  showSubToolbar?: boolean;
  onToggleSubToolbar?: () => void;
  onApplyInputDeviceProfile?: (config: CustomInputProfileConfig) => void;
  onOpenShortcutsModal?: () => void;
}

const PREF_TABS: { id: PreferencesTabId; label: string; icon: React.ReactNode }[] = [
  { id: 'layout', label: '画面・配置', icon: <Sliders className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'input', label: '操作・キー', icon: <Keyboard className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'canvas', label: 'キャンバス表示', icon: <Eye className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'workflow', label: 'マイセット・定型', icon: <FolderKanban className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'backup', label: '保存・復元', icon: <HardDrive className="w-3.5 h-3.5 shrink-0" /> },
];

export const PreferencesModal: React.FC<PreferencesModalProps> = ({
  isOpen,
  onClose,
  theme,
  resolvedTheme,
  isLight: propIsLight,
  themeClasses: propThemeClasses,
  onChangeTheme,
  onShowToast,
  initialTab = 'layout',
  toolbarPosition = 'top',
  onChangeToolbarPosition,
  showSubToolbar = true,
  onToggleSubToolbar,
  onApplyInputDeviceProfile,
  onOpenShortcutsModal,
}) => {
  const state = usePreferencesModalState({
    isOpen,
    onClose,
    initialTab,
    onShowToast,
    onChangeToolbarPosition,
    onApplyInputDeviceProfile,
  });

  if (!isOpen) return null;

  // ?? short-circuits: with the resolved props supplied, neither helper
  // runs, so no window.matchMedia call happens on re-renders.
  const isLight = propIsLight ?? isLightTheme(theme);
  const themeClasses = propThemeClasses ?? getThemeClasses(theme);
  const anchorPalette = getAnchorColorPalette(state.preferences.anchorColorTheme, true, isLight);

  const sectionCardClass = `rounded-xl border p-3.5 space-y-3 ${themeClasses.cardBg} ${themeClasses.border}`;
  const labelMutedClass = `text-[11px] ${themeClasses.textMuted}`;

  return (
    <ModalShell
      title="環境設定・カスタマイズ"
      subtitle="画面レイアウト・操作感度・ショートカット・キャンバス表示・作業セットを自分好みに調整"
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="4xl"
      isFullscreen={state.isFullscreen}
      onToggleFullscreen={() => state.setIsFullscreen((v) => !v)}
      onClose={state.handleClose}
      ariaLabel="環境設定・カスタマイズ"
      headerExtra={
        <div
          role="tablist"
          aria-label="環境設定タブ"
          className="flex items-center gap-1 border-t border-black/5 dark:border-white/5 pt-2 mt-1 overflow-x-auto no-scrollbar"
        >
          {PREF_TABS.map((tab) => {
            const active = state.activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  state.setActiveTab(tab.id);
                  state.setCapturingActionId(null);
                  state.setShortcutConflictMsg(null);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? themeClasses.activeTool
                    : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      }
      footer={
        <ModalFooter
          primaryLabel="閉じる"
          onPrimary={state.handleClose}
          theme={theme}
          themeClasses={themeClasses}
          leftInfo={
            onOpenShortcutsModal ? (
              <button
                type="button"
                onClick={onOpenShortcutsModal}
                className={`text-xs font-semibold underline cursor-pointer whitespace-nowrap ${themeClasses.accentText}`}
              >
                操作ガイド・ショートカット一覧を開く
              </button>
            ) : undefined
          }
        />
      }
    >
      <div className="space-y-4 text-xs">
        {/* TAB 1: 画面・レイアウト */}
        {state.activeTab === 'layout' && (
          <LayoutPrefsTab
            preferences={state.preferences}
            updatePreferences={state.updatePreferences}
            theme={theme}
            themeClasses={themeClasses}
            sectionCardClass={sectionCardClass}
            labelMutedClass={labelMutedClass}
            onChangeTheme={onChangeTheme}
            onShowToast={onShowToast}
            accentInputRef={state.accentInputRef}
            accentColorDraft={state.accentColorDraft}
            setAccentColorDraft={state.setAccentColorDraft}
            accentColorDraftRef={state.accentColorDraftRef}
            commitAccentColor={state.commitAccentColor}
            fontSizeDraft={state.fontSizeDraft}
            setFontSizeDraft={state.setFontSizeDraft}
            commitFontSize={state.commitFontSize}
            toolbarPosition={toolbarPosition}
            onChangeToolbarPosition={onChangeToolbarPosition}
            showSubToolbar={showSubToolbar}
            onToggleSubToolbar={onToggleSubToolbar}
            sidebarWidthDraft={state.sidebarWidthDraft}
            radicalsWidthDraft={state.radicalsWidthDraft}
            onApplySidebarWidth={state.handleApplySidebarWidth}
            onApplyRadicalsWidth={state.handleApplyRadicalsWidth}
            onResetSidebarWidths={state.handleResetSidebarWidths}
            orderedTools={state.orderedTools}
            onMoveToolOrder={state.handleMoveToolOrder}
            showShapeVisibilityPanel={state.showShapeVisibilityPanel}
            setShowShapeVisibilityPanel={state.setShowShapeVisibilityPanel}
          />
        )}

        {/* TAB 2: 操作・ショートカット */}
        {state.activeTab === 'input' && (
          <InputPrefsTab
            preferences={state.preferences}
            updatePreferences={state.updatePreferences}
            themeClasses={themeClasses}
            sectionCardClass={sectionCardClass}
            labelMutedClass={labelMutedClass}
            onSelectInputProfile={state.handleSelectInputProfile}
            onUpdateCustomInputProfile={state.handleUpdateCustomInputProfile}
            onSelectShortcutPreset={state.handleSelectShortcutPreset}
            shortcutCategory={state.shortcutCategory}
            setShortcutCategory={state.setShortcutCategory}
            shortcutConflictMsg={state.shortcutConflictMsg}
            setShortcutConflictMsg={state.setShortcutConflictMsg}
            capturingActionId={state.capturingActionId}
            setCapturingActionId={state.setCapturingActionId}
            onCaptureKeyDown={state.handleCaptureKeyDown}
            visibleShortcuts={state.visibleShortcuts}
          />
        )}

        {/* TAB 3: キャンバス表示 */}
        {state.activeTab === 'canvas' && (
          <CanvasPrefsTab
            preferences={state.preferences}
            updatePreferences={state.updatePreferences}
            isLight={isLight}
            theme={resolvedTheme ?? theme}
            themeClasses={themeClasses}
            sectionCardClass={sectionCardClass}
            labelMutedClass={labelMutedClass}
            anchorPalette={anchorPalette}
            dispatchLocalPrefsChanged={state.dispatchLocalPrefsChanged}
            onShowToast={onShowToast}
          />
        )}

        {/* TAB 4: マイセット・定型 */}
        {state.activeTab === 'workflow' && (
          <WorkflowPrefsTab
            preferences={state.preferences}
            updatePreferences={state.updatePreferences}
            themeClasses={themeClasses}
            sectionCardClass={sectionCardClass}
            labelMutedClass={labelMutedClass}
            newSetName={state.newSetName}
            setNewSetName={state.setNewSetName}
            newSetChars={state.newSetChars}
            setNewSetChars={state.setNewSetChars}
            onAddCharSet={state.handleAddCharSet}
            editingSetId={state.editingSetId}
            setEditingSetId={state.setEditingSetId}
            editSetName={state.editSetName}
            setEditSetName={state.setEditSetName}
            editSetChars={state.editSetChars}
            setEditSetChars={state.setEditSetChars}
            onSaveEditCharSet={state.handleSaveEditCharSet}
            onDeleteCustomCharSet={state.handleDeleteCustomCharSet}
            onDeleteBatchPreset={state.deleteBatchPreset}
          />
        )}

        {/* TAB 5: 保存・復元 */}
        {state.activeTab === 'backup' && (
          <BackupPrefsTab
            preferences={state.preferences}
            updatePreferences={state.updatePreferences}
            themeClasses={themeClasses}
            sectionCardClass={sectionCardClass}
            labelMutedClass={labelMutedClass}
            importInputRef={state.importInputRef}
            onExportPreferencesJson={state.handleExportPreferencesJson}
            onImportPreferencesFile={state.handleImportPreferencesFile}
            onResetPreferencesOnly={state.handleResetPreferencesOnly}
            onResetEverything={state.handleResetEverything}
          />
        )}
      </div>
    </ModalShell>
  );
};
