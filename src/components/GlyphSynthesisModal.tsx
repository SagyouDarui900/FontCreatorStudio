import React from 'react';
import { Wand2 } from 'lucide-react';
import { getThemeClasses, isLightTheme } from '../utils/theme';
import {
  DakutenSynthesisPanel,
  GlyphSynthesisModalProps,
  MissingRelatedWizardPanel,
  SmallKanaSynthesisPanel,
  SynthesisTab,
  useGlyphSynthesisState,
} from './glyphSynthesis';
import { ModalFooter } from './modals/ModalFooter';
import { ModalShell } from './modals/ModalShell';
import { ModalTabs } from './modals/ModalTabs';

export type { GlyphSynthesisModalProps } from './glyphSynthesis';

export const GlyphSynthesisModal: React.FC<GlyphSynthesisModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  onUpdateProject,
  commitHistory,
  commitBatchHistory,
  commitAtomicBatch,
  commitProjectHistory,
  persistedState,
  onPersistedStateChange,
  onMetricsChanged,
  showToast,
  onShowToast,
  theme,
}) => {
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);

  const state = useGlyphSynthesisState({
    isOpen,
    onClose,
    project,
    setProject,
    onUpdateProject,
    commitHistory,
    commitBatchHistory,
    commitAtomicBatch,
    commitProjectHistory,
    persistedState,
    onPersistedStateChange,
    onMetricsChanged,
    showToast,
    onShowToast,
  });

  if (!isOpen) return null;

  const isDakutenTab = state.activeTab === 'dakuten';
  const isMissingWizardTab = state.activeTab === 'missingWizard';
  const targetCount = isDakutenTab
    ? state.dakutenTargetCount
    : isMissingWizardTab
      ? state.selectedFilteredMissingCandidates.length
      : state.smallKanaTargetCount;

  const primaryLabel = isDakutenTab
    ? `濁音・半濁音を一括合成 (${state.dakutenTargetCount}字)`
    : isMissingWizardTab
      ? `選択した未作字を一括生成 (${state.selectedFilteredMissingCandidates.length}字)`
      : `小書き文字を一括生成 (${state.smallKanaTargetCount}字)`;

  const handlePrimary = isDakutenTab
    ? state.handleExecuteDakutenBatch
    : isMissingWizardTab
      ? state.handleExecuteMissingRelatedBatch
      : state.handleExecuteSmallKanaBatch;

  return (
    <ModalShell
      title="濁点・小書き合成"
      subtitle="清音から濁音・半濁音、通常かなから小書き文字を一括生成"
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="6xl"
      isFullscreen={state.isFullscreen}
      onToggleFullscreen={() => state.setIsFullscreen(!state.isFullscreen)}
      onClose={onClose}
      ariaLabel="濁点・小書き合成"
      footer={
        <ModalFooter
          primaryLabel={primaryLabel}
          primaryIcon={<Wand2 className="w-4 h-4 shrink-0" />}
          onPrimary={handlePrimary}
          primaryDisabled={targetCount === 0 || state.isExecuting}
          onCancel={onClose}
          theme={theme}
          themeClasses={themeClasses}
        />
      }
    >
      {/* Tab Navigation (sticky within the scrollable body) */}
      <div className="sticky top-0 z-10 -mx-3.5 -mt-3.5 sm:-mx-4 sm:-mt-4 mb-3">
        <ModalTabs
          tabs={[
            {
              id: 'dakuten',
              label: '濁点・半濁音合成 (が・ざ・だ・ば・ぱ等)',
              shortLabel: '濁点合成',
            },
            {
              id: 'smallKana',
              label: '小書き文字合成 (っ・ゃ・ゅ・ょ・ぁ等)',
              shortLabel: '小書き合成',
            },
            {
              id: 'missingWizard',
              label: '未作字の関連文字ウィザード',
              shortLabel: '未作字ウィザード',
              count: state.missingCandidatesCount,
            },
          ]}
          activeId={state.activeTab}
          onChange={(id) => state.setActiveTab(id as SynthesisTab)}
          theme={theme}
          themeClasses={themeClasses}
          ariaLabel="合成の種類"
        />
      </div>

      {/* Modal Body */}
      {isDakutenTab ? (
        <DakutenSynthesisPanel
          isLight={isLight}
          themeClasses={themeClasses}
          unitsPerEm={state.unitsPerEm}
          dakuScope={state.dakuScope}
          onChangeDakuScope={state.setDakuScope}
          dakuOverwrite={state.dakuOverwrite}
          onChangeDakuOverwrite={state.setDakuOverwrite}
          dakuLinkComponentRef={state.dakuLinkComponentRef}
          onChangeDakuLinkComponentRef={state.setDakuLinkComponentRef}
          dakuStyle={state.dakuStyle}
          onChangeDakuStyle={state.setDakuStyle}
          handakuStyle={state.handakuStyle}
          onChangeHandakuStyle={state.setHandakuStyle}
          dakuOffsetX={state.dakuOffsetX}
          onChangeDakuOffsetX={state.setDakuOffsetX}
          dakuOffsetY={state.dakuOffsetY}
          onChangeDakuOffsetY={state.setDakuOffsetY}
          dakuBaseOffsetX={state.dakuBaseOffsetX}
          onChangeDakuBaseOffsetX={state.setDakuBaseOffsetX}
          dakuScale={state.dakuScale}
          onChangeDakuScale={state.setDakuScale}
          onResetOffsets={state.resetDakutenOffsets}
          availableDakutenSources={state.availableDakutenSources}
          dakuPreviewChar={state.dakuPreviewChar}
          onSelectPreviewChar={state.setDakuPreviewChar}
          dakuPreviewKind={state.dakuPreviewKind}
          onChangeDakuPreviewKind={state.setDakuPreviewKind}
          dakutenPreviewSvgPath={state.dakutenPreviewSvgPath}
          dakutenPreviewMeta={state.dakutenPreviewMeta}
          overwriteCount={state.dakutenOverwriteCount}
          lockedCount={state.dakutenLockedCount}
          standaloneAccentState={state.standaloneAccentState}
        />
      ) : isMissingWizardTab ? (
        <MissingRelatedWizardPanel
          project={project}
          isLight={isLight}
          themeClasses={themeClasses}
          unitsPerEm={state.unitsPerEm}
          lockedSkippedCount={state.missingLockedSkippedCount}
          totalMissingCount={state.missingCandidatesCount}
          filteredCandidates={state.filteredMissingCandidates}
          selectedIds={state.selectedMissingIds}
          kindFilter={state.missingKindFilter}
          onChangeKindFilter={state.setMissingKindFilter}
          scopeFilter={state.missingScopeFilter}
          onChangeScopeFilter={state.setMissingScopeFilter}
          onToggleCandidate={state.handleToggleMissingCandidate}
          onSelectAllFiltered={state.handleSelectAllFilteredMissing}
          onClearAllFiltered={state.handleClearAllFilteredMissing}
          synthesisOptions={state.missingWizardSynthesisOptions}
        />
      ) : (
        <SmallKanaSynthesisPanel
          isLight={isLight}
          themeClasses={themeClasses}
          unitsPerEm={state.unitsPerEm}
          ascender={project.metadata?.ascender}
          smallScope={state.smallScope}
          onChangeSmallScope={state.setSmallScope}
          smallOverwrite={state.smallOverwrite}
          onChangeSmallOverwrite={state.setSmallOverwrite}
          smallShrinkAdvanceWidth={state.smallShrinkAdvanceWidth}
          onChangeSmallShrinkAdvanceWidth={state.setSmallShrinkAdvanceWidth}
          smallScale={state.smallScale}
          onChangeSmallScale={state.setSmallScale}
          smallWeightBoost={state.smallWeightBoost}
          onChangeSmallWeightBoost={state.setSmallWeightBoost}
          smallPlacement={state.smallPlacement}
          onChangeSmallPlacement={state.setSmallPlacement}
          smallOffsetX={state.smallOffsetX}
          onChangeSmallOffsetX={state.setSmallOffsetX}
          smallOffsetY={state.smallOffsetY}
          onChangeSmallOffsetY={state.setSmallOffsetY}
          onResetOffsets={state.resetSmallKanaOffsets}
          availableSmallSources={state.availableSmallSources}
          smallPreviewChar={state.smallPreviewChar}
          onSelectPreviewChar={state.setSmallPreviewChar}
          smallKanaPreviewPaths={state.smallKanaPreviewPaths}
          smallKanaPreviewMeta={state.smallKanaPreviewMeta}
          overwriteCount={state.smallKanaOverwriteCount}
          lockedCount={state.smallKanaLockedCount}
        />
      )}
    </ModalShell>
  );
};
