import React from 'react';
import { ExternalLink } from 'lucide-react';
import { FontProject } from '../types';
import { ThemeMode, getThemeClasses, isLightTheme } from '../utils/theme';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import { ModalTabs } from './modals/ModalTabs';
import { computeSampleTextLayout } from './kerning/kerningPairLayout';
import { useKerningModalState } from './kerning/useKerningModalState';
import { KerningPairsTab } from './kerning/KerningPairsTab';
import { KerningScanTab } from './kerning/KerningScanTab';
import { KerningGroupsTab } from './kerning/KerningGroupsTab';
import { KerningSidebearingTab } from './kerning/KerningSidebearingTab';

interface KerningModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject?: React.Dispatch<React.SetStateAction<FontProject>>;
  onUpdateProject?: (updater: (prev: FontProject) => FontProject) => void;
  showToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onShowToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  theme: ThemeMode;
  /** Commit history for one glyph (target unicode) before sidebearing batch changes. */
  commitHistory?: (targetUnicode?: number) => void;
  /** Batched history commit for sidebearing changes across multiple glyphs. */
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  /** Atomic batched history commit across multiple glyphs with shared batchId. */
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  /** Commit project-level config history before kerning changes. */
  commitProjectHistory?: () => void;
  /** Initial active tab when modal opens. */
  initialTab?: 'kerning' | 'groups' | 'scan' | 'sidebearing';
  /** Notify parent that metrics/palt derived data may be stale. */
  onMetricsChanged?: (reason: string) => void;
  /** Whether metrics changed elsewhere and palt recalculation is recommended. */
  metricsStaleNotice?: boolean;
  /** Open OpenType features modal (e.g. GPOS / palt). */
  onOpenOpenTypeFeatures?: () => void;
  /** Open Mojikumi studio modal to verify typesetting. */
  onOpenMojikumiStudio?: () => void;
  /** Open Live Metrics Window modal. */
  onOpenMetricsWindow?: () => void;
}

export const KerningModal: React.FC<KerningModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  onUpdateProject,
  showToast,
  onShowToast,
  theme,
  commitHistory,
  commitBatchHistory,
  commitAtomicBatch,
  commitProjectHistory,
  initialTab,
  onMetricsChanged,
  metricsStaleNotice,
  onOpenOpenTypeFeatures,
  onOpenMojikumiStudio,
  onOpenMetricsWindow,
}) => {
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);

  const state = useKerningModalState({
    isOpen,
    onClose,
    project,
    setProject,
    onUpdateProject,
    showToast,
    onShowToast,
    commitHistory,
    commitBatchHistory,
    commitAtomicBatch,
    commitProjectHistory,
    initialTab,
    onMetricsChanged,
  });

  if (!isOpen) return null;

  // Precompute sample sentence SVG layout cleanly
  const sampleLayout = computeSampleTextLayout({
    sampleText: state.sampleText,
    project,
    upm: state.upm,
    emScale: state.emScale,
    effectiveKerningByCodePair: state.effectiveKerningByCodePair,
  });

  const footer = (
    <ModalFooter
      primaryLabel="閉じる"
      onPrimary={onClose}
      theme={theme}
      themeClasses={themeClasses}
      leftInfo={
        <span className={`text-[11px] font-mono hidden sm:inline ${themeClasses.textMuted}`}>
          登録ペア: {state.effectiveKerningPairCount}件
          {state.classKerningStats.expandedPairs > 0
            ? ` / クラス展開: ${state.classKerningStats.expandedPairs}件`
            : ''}
          {' / '}UPM: {state.upm}
        </span>
      }
    />
  );

  return (
    <ModalShell
      title="カーニング & 余白調整"
      subtitle="文字間のすきま（ペアカーニング）と左右余白（サイドベアリング）を一括調整します"
      maxWidth="4xl"
      isFullscreen={state.isFullscreen}
      onToggleFullscreen={() => state.setIsFullscreen((v) => !v)}
      onClose={onClose}
      theme={theme}
      themeClasses={themeClasses}
      footer={footer}
    >
      {/* Tabs & Cross-tool Quick Bar */}
      <div className="sticky top-0 z-10 -mx-3.5 -mt-3.5 sm:-mx-4 sm:-mt-4 mb-3.5 sm:mb-4">
        <ModalTabs
          tabs={[
            {
              id: 'kerning',
              label: 'ペアカーニング調整（約物・欧文・かな）',
              shortLabel: 'ペアカーニング調整',
              count: state.effectiveKerningPairCount,
            },
            {
              id: 'groups',
              label: 'クラスカーニング（グループ一括調整）',
              shortLabel: 'クラスカーニング',
              count: state.classKerningStats.activeRules,
            },
            {
              id: 'scan',
              label: '自動スキャン提案（衝突・隙間検出）',
              shortLabel: '自動スキャン提案',
            },
            {
              id: 'sidebearing',
              label: 'サイドベアリング（左右余白・送り幅）一括調整',
              shortLabel: 'サイドベアリング一括調整',
            },
          ]}
          activeId={state.activeTab}
          onChange={(id) => state.setActiveTab(id as typeof state.activeTab)}
          theme={theme}
          themeClasses={themeClasses}
          ariaLabel="カーニング調整のタブ"
        />
        {(metricsStaleNotice || onOpenOpenTypeFeatures || onOpenMojikumiStudio || onOpenMetricsWindow) && (
          <div
            className={`px-3.5 sm:px-4 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 text-[11px] ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
          >
            <span className={metricsStaleNotice ? 'font-bold text-amber-600 dark:text-amber-400' : themeClasses.textMuted}>
              {metricsStaleNotice
                ? 'メトリクスが更新されています。OpenType の palt / vpal 再計算をおすすめします。'
                : 'ライブ組版メトリクスウィンドウや OpenType 設定へ直接移動できます。'}
            </span>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {onOpenMetricsWindow && (
                <button
                  type="button"
                  onClick={onOpenMetricsWindow}
                  className={`px-2 py-1 rounded-md border text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>メトリクスウィンドウで調整</span>
                </button>
              )}
              {onOpenOpenTypeFeatures && (
                <button
                  type="button"
                  onClick={onOpenOpenTypeFeatures}
                  className={`px-2 py-1 rounded-md border text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                    metricsStaleNotice ? themeClasses.accentBtn : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                  }`}
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>OpenType設定 (GPOS/palt)</span>
                </button>
              )}
              {onOpenMojikumiStudio && (
                <button
                  type="button"
                  onClick={onOpenMojikumiStudio}
                  className={`px-2 py-1 rounded-md border text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>文字組みで確認</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {state.activeTab === 'kerning' ? (
        <KerningPairsTab
          theme={theme}
          themeClasses={themeClasses}
          isLight={isLight}
          upm={state.upm}
          emScale={state.emScale}
          baselineY={state.resolvedMetrics.baselineY}
          kerningPairs={state.kerningPairs}
          autoKernOverwrite={state.autoKernOverwrite}
          setAutoKernOverwrite={state.setAutoKernOverwrite}
          autoKernTargetGap={state.autoKernTargetGap}
          setAutoKernTargetGap={state.setAutoKernTargetGap}
          autoKernMinDelta={state.autoKernMinDelta}
          setAutoKernMinDelta={state.setAutoKernMinDelta}
          customLeft={state.customLeft}
          setCustomLeft={state.setCustomLeft}
          customRight={state.customRight}
          setCustomRight={state.setCustomRight}
          customValue={state.customValue}
          setCustomValue={state.setCustomValue}
          isConfirmingClearAll={state.isConfirmingClearAll}
          setIsConfirmingClearAll={state.setIsConfirmingClearAll}
          pairSearchQuery={state.pairSearchQuery}
          setPairSearchQuery={state.setPairSearchQuery}
          selectedPairKey={state.selectedPairKey}
          setSelectedPairKey={state.setSelectedPairKey}
          matchedRegisteredKey={state.matchedRegisteredKey}
          registeredPairEntries={state.registeredPairEntries}
          filteredRegisteredPairs={state.filteredRegisteredPairs}
          selectedPairEntry={state.selectedPairEntry}
          isSelectedPairRegistered={state.isSelectedPairRegistered}
          hasEffectivePairValue={state.hasEffectivePairValue}
          canAdjustSelectedPair={state.canAdjustSelectedPair}
          recommendedPresetValue={state.recommendedPresetValue}
          pairGlyphs={state.pairGlyphs}
          currentPairValue={state.currentPairValue}
          kernSliderMin={state.kernSliderMin}
          kernSliderMax={state.kernSliderMax}
          kernSliderStep={state.kernSliderStep}
          isPairValueOutOfRange={state.isPairValueOutOfRange}
          pairComparisonLayout={state.pairComparisonLayout}
          pairCompareSvgRef={state.pairCompareSvgRef}
          sampleText={state.sampleText}
          setSampleText={state.setSampleText}
          sampleLayout={sampleLayout}
          commitKerningHistory={state.commitKerningHistory}
          updateProject={state.updateProject}
          onMetricsChanged={onMetricsChanged}
          notify={state.notify}
          handleAutoKernAllPairs={state.handleAutoKernAllPairs}
          handleApplyPresetGroup={state.handleApplyPresetGroup}
          handleAddCustomPair={state.handleAddCustomPair}
          handleRemovePair={state.handleRemovePair}
          beginSliderHistorySession={state.beginSliderHistorySession}
          handleUpdateKerningValue={state.handleUpdateKerningValue}
          handleRightGlyphPointerDown={state.handleRightGlyphPointerDown}
        />
      ) : state.activeTab === 'scan' ? (
        <KerningScanTab
          theme={theme}
          themeClasses={themeClasses}
          isLight={isLight}
          upm={state.upm}
          emScale={state.emScale}
          project={project}
          scanTargetGapPct={state.scan.scanTargetGapPct}
          setScanTargetGapPct={state.scan.setScanTargetGapPct}
          scanThresholdUnits={state.scan.scanThresholdUnits}
          setScanThresholdUnits={state.scan.setScanThresholdUnits}
          scanFilter={state.scan.scanFilter}
          setScanFilter={state.scan.setScanFilter}
          scanCandidates={state.scan.scanCandidates}
          filteredScanCandidates={state.scan.filteredScanCandidates}
          scanSelectedKeys={state.scan.scanSelectedKeys}
          setScanSelectedKeys={state.scan.setScanSelectedKeys}
          isAutoScanning={state.scan.isAutoScanning}
          autoScanProgress={state.scan.autoScanProgress}
          onAbortScan={state.scan.abortScan}
          onRefreshScan={state.scan.refreshScan}
          handleApplySelectedScanCandidates={state.handleApplySelectedScanCandidates}
          onSelectPairForFineTune={(pairKey) => {
            state.setSelectedPairKey(pairKey);
            state.setActiveTab('kerning');
          }}
        />
      ) : state.activeTab === 'groups' ? (
        <KerningGroupsTab
          theme={theme}
          themeClasses={themeClasses}
          project={project}
          kerningGroups={state.kerningGroups}
          leftKerningGroups={state.leftKerningGroups}
          rightKerningGroups={state.rightKerningGroups}
          kerningClassPairs={state.kerningClassPairs}
          classKerningStats={state.classKerningStats}
          newGroupName={state.newGroupName}
          setNewGroupName={state.setNewGroupName}
          newGroupSide={state.newGroupSide}
          setNewGroupSide={state.setNewGroupSide}
          newGroupChars={state.newGroupChars}
          setNewGroupChars={state.setNewGroupChars}
          selectedLeftGroupId={state.selectedLeftGroupId}
          setSelectedLeftGroupId={state.setSelectedLeftGroupId}
          selectedRightGroupId={state.selectedRightGroupId}
          setSelectedRightGroupId={state.setSelectedRightGroupId}
          newClassPairAmount={state.newClassPairAmount}
          setNewClassPairAmount={state.setNewClassPairAmount}
          editingGroupId={state.editingGroupId}
          setEditingGroupId={state.setEditingGroupId}
          editingGroupChars={state.editingGroupChars}
          setEditingGroupChars={state.setEditingGroupChars}
          commitKerningHistory={state.commitKerningHistory}
          updateProject={state.updateProject}
          onMetricsChanged={onMetricsChanged}
          notify={state.notify}
        />
      ) : (
        <KerningSidebearingTab
          theme={theme}
          themeClasses={themeClasses}
          isLight={isLight}
          upm={state.upm}
          emScale={state.emScale}
          baselineY={state.resolvedMetrics.baselineY}
          sbScope={state.sbScope}
          setSbScope={state.setSbScope}
          ivsVariantCount={state.ivsVariantCount}
          includeIvsInSidebearings={state.includeIvsInSidebearings}
          setIncludeIvsInSidebearings={state.setIncludeIvsInSidebearings}
          sbMode={state.sbMode}
          setSbMode={state.setSbMode}
          sbLsb={state.sbLsb}
          setSbLsb={state.setSbLsb}
          sbRsb={state.sbRsb}
          setSbRsb={state.setSbRsb}
          sbTargetAdvance={state.sbTargetAdvance}
          setSbTargetAdvance={state.setSbTargetAdvance}
          sbOffsetDelta={state.sbOffsetDelta}
          setSbOffsetDelta={state.setSbOffsetDelta}
          sbPreviewChar={state.sbPreviewChar}
          setSbPreviewChar={state.setSbPreviewChar}
          sbPreviewGlyph={state.sbPreviewGlyph}
          sbPreviewContours={state.sbPreviewContours}
          sbPreviewOptions={{
            scope: state.sbScope,
            mode: state.sbMode,
            lsb: state.sbLsb,
            rsb: state.sbRsb,
            targetAdvance: state.sbTargetAdvance,
            offsetDelta: state.sbOffsetDelta,
            unitsPerEm: state.upm,
            pixelOptions: state.pixelOptions,
          }}
          availablePreviewChars={state.availablePreviewChars}
          sbLastSummary={state.sbLastSummary}
          handleExecuteSidebearingBatch={state.handleExecuteSidebearingBatch}
        />
      )}
    </ModalShell>
  );
};
