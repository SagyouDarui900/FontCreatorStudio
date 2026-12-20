import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { GlyphDensityHeatmapModal } from '../GlyphDensityHeatmapModal';
import { ProjectDiagnosticsPanel } from '../ProjectDiagnosticsPanel';
import {
  StrokeEqualizerPanel,
  NodeOptimizerPanel,
  ExtremaOptimizerPanel,
  QualityModalHeader,
  QualityIssuesView,
  QualityModalFooter,
} from './panels';
import { FontQualityModalProps, TabFilter } from './types';
import { useQualityState } from './hooks/useQualityState';
import { useQualityActions } from './hooks/useQualityActions';
import { resolveBaselineY } from '../../utils/font/constants';
import { getThemeClasses } from '../../utils/theme';
import { useIsTopModal } from '../modals/ModalStackFrame';

export const FontQualityModal: React.FC<FontQualityModalProps> = (props) => {
  const {
    isOpen,
    onClose,
    project,
    setProject,
    onSelectGlyph,
    onSelectIvsVariant,
    theme,
    onShowToast,
    commitHistory,
    commitBatchHistory,
    commitAtomicBatch,
    onMetricsChanged,
    onCompareGlyph,
  } = props;

  const themeClasses = getThemeClasses(theme);
  const resolvedBaselineY = resolveBaselineY(
    project.metadata?.ascender,
    project.metadata?.unitsPerEm
  );
  const state = useQualityState(project, theme);
  const actions = useQualityActions({
    project,
    setProject,
    onSelectGlyph,
    onSelectIvsVariant,
    onClose,
    onShowToast,
    commitHistory,
    commitBatchHistory,
    commitAtomicBatch,
    onMetricsChanged,
    state,
    isOpen,
  });

  const {
    isLight,
    activeTab,
    setActiveTab,
    severityFilter,
    setSeverityFilter,
    searchQuery,
    setSearchQuery,
    isScanning,
    scanProgress,
    batchProgress,
    report,
    isOptimizePanelOpen,
    setIsOptimizePanelOpen,
    optLevel,
    setOptLevel,
    optScope,
    setOptScope,
    isOptimizing,
    lastOptimizationResult,
    isEqualizePanelOpen,
    setIsEqualizePanelOpen,
    eqMode,
    setEqMode,
    eqStrength,
    setEqStrength,
    eqScope,
    setEqScope,
    isEqualizing,
    lastEqualizationResult,
    isExtremaPanelOpen,
    setIsExtremaPanelOpen,
    extAlignAxis,
    setExtAlignAxis,
    extSensitivity,
    setExtSensitivity,
    extScope,
    setExtScope,
    isOptimizingExtrema,
    lastExtremaResult,
    isBatchFixing,
    heatmapModalUnicode,
    setHeatmapModalUnicode,
    mainView,
    setMainView,
    diagScope,
    setDiagScope,
    diagFilter,
    setDiagFilter,
    diagCategoryFilter,
    setDiagCategoryFilter,
    diagSortBy,
    setDiagSortBy,
    diagSearchQuery,
    setDiagSearchQuery,
    diagReport,
    isDiagScanning,
    isFullscreen,
    setIsFullscreen,
    searchInputRef,
    scanTimerRef,
    excessiveNodesUnicodes,
    filteredIssues,
    totalAutoFixableCount,
    healthStatus,
  } = state;

  const {
    notify,
    runScan,
    cancelPendingScan,
    runDiagnostics,
    handleCancelBatchAction,
    handleFixIssue,
    handleBatchFix,
    handleRunNodeOptimization,
    handleRunStrokeEqualization,
    handleRunExtremaOptimization,
    handleGoToGlyph,
  } = actions;

  const isTopModal = useIsTopModal();

  // Keyboard shortcuts: Escape, F (fullscreen), R (rescan), H (heatmap), D (diagnostics toggle), / (search focus), 1-7 (tabs)
  const shortcutsRef = useRef({
    isFullscreen,
    heatmapModalUnicode,
    onClose,
    runScan,
    runDiagnostics,
    excessiveNodesUnicodes,
    mainView,
    notify,
    setIsFullscreen,
    setMainView,
    setHeatmapModalUnicode,
    searchInputRef,
    setActiveTab,
  });
  shortcutsRef.current = {
    isFullscreen,
    heatmapModalUnicode,
    onClose,
    runScan,
    runDiagnostics,
    excessiveNodesUnicodes,
    mainView,
    notify,
    setIsFullscreen,
    setMainView,
    setHeatmapModalUnicode,
    searchInputRef,
    setActiveTab,
  };

  useEffect(() => {
    if (!isOpen || !isTopModal) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const {
        isFullscreen: fullscreen,
        heatmapModalUnicode: activeHeatmapUnicode,
        onClose: closeModal,
        runScan: triggerScan,
        runDiagnostics: triggerDiagnostics,
        excessiveNodesUnicodes: denseUnicodes,
        mainView: view,
        notify: showNotice,
        setIsFullscreen: updateFullscreen,
        setMainView: updateMainView,
        setHeatmapModalUnicode: openHeatmap,
        searchInputRef: searchRef,
        setActiveTab: updateActiveTab,
      } = shortcutsRef.current;

      if (activeHeatmapUnicode !== null) return;

      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';

      if (e.key === 'Escape') {
        if (e.repeat) return;
        e.preventDefault();
        if (fullscreen) {
          updateFullscreen(false);
        } else {
          closeModal();
        }
        return;
      }

      if (!isInput) {
        if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          updateFullscreen((prev) => !prev);
        } else if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          triggerScan();
          triggerDiagnostics();
          showNotice('再検査およびプロジェクト診断を実行しました', 'info');
        } else if ((e.key === 'd' || e.key === 'D') && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          updateMainView((prev) => (prev === 'quality' ? 'diagnostics' : 'quality'));
        } else if ((e.key === 'h' || e.key === 'H') && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (denseUnicodes.length > 0) {
            e.preventDefault();
            openHeatmap(denseUnicodes[0]);
          }
        } else if (e.key === '/') {
          e.preventDefault();
          if (view === 'diagnostics') {
            const diagInput = document.querySelector<HTMLInputElement>('input[data-diag-search]');
            if (diagInput) {
              diagInput.focus();
            }
          } else {
            searchRef.current?.focus();
          }
        } else if (!e.ctrlKey && !e.metaKey && !e.altKey && view === 'quality') {
          const tabMap: Record<string, TabFilter> = {
            '1': 'all',
            '2': 'duplicate_shape',
            '3': 'path_intersection',
            '4': 'excessive_nodes',
            '5': 'missing_extrema',
            '6': 'uneven_stroke',
            '7': 'baseline_deviation',
          };
          if (tabMap[e.key]) {
            e.preventDefault();
            updateActiveTab(tabMap[e.key]);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal]);

  useEffect(() => {
    if (!isOpen) {
      if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
        scanTimerRef.current = null;
      }
      return;
    }

    if (scanTimerRef.current) {
      clearTimeout(scanTimerRef.current);
    }
    scanTimerRef.current = setTimeout(() => {
      scanTimerRef.current = null;
      if (mainView === 'diagnostics') {
        runDiagnostics();
      } else {
        runScan();
      }
    }, 350);

    return () => {
      if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
        scanTimerRef.current = null;
      }
    };
  }, [isOpen, mainView, project.updatedAt, diagScope, runScan, runDiagnostics, scanTimerRef]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="品質チェック・診断"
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
            : `w-full h-[100dvh] sm:h-auto sm:max-w-4xl rounded-none sm:rounded-2xl border-0 sm:border ${themeClasses.border} sm:max-h-[92vh]`
        }`}
      >
        {/* Header Bar */}
        <QualityModalHeader
          isLight={isLight}
          themeClasses={themeClasses}
          mainView={mainView}
          setMainView={setMainView}
          report={report}
          diagReport={diagReport}
          isScanning={isScanning}
          isFullscreen={isFullscreen}
          setIsFullscreen={setIsFullscreen}
          onRescan={() => runScan()}
          onClose={onClose}
        />

        {((isScanning && scanProgress) ||
          ((isOptimizing || isEqualizing || isOptimizingExtrema || isBatchFixing) &&
            batchProgress)) && (
          <div
            className={`px-3.5 py-2 border-b text-xs flex items-center justify-between gap-3 shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
            role="status"
            aria-live="polite"
          >
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center justify-between font-mono text-[11px] gap-2">
                <span className="font-bold truncate">
                  {batchProgress?.stage || scanProgress?.stage}
                </span>
                <span className="shrink-0 tabular-nums">
                  {batchProgress?.percent ?? scanProgress?.percent ?? 0}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-sm bg-black/15 dark:bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-[width] duration-150"
                  style={{
                    width: `${Math.max(
                      0,
                      Math.min(100, batchProgress?.percent ?? scanProgress?.percent ?? 0)
                    )}%`,
                  }}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={batchProgress ? handleCancelBatchAction : cancelPendingScan}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} text-rose-500`}
            >
              <X className="w-3.5 h-3.5" />
              <span>中断</span>
            </button>
          </div>
        )}

        {/* Stroke Equalization Panel */}
        <StrokeEqualizerPanel
          isOpen={isEqualizePanelOpen}
          isLight={isLight}
          onClose={() => setIsEqualizePanelOpen(false)}
          eqMode={eqMode}
          setEqMode={setEqMode}
          eqScope={eqScope}
          setEqScope={setEqScope}
          eqStrength={eqStrength}
          setEqStrength={setEqStrength}
          isEqualizing={isEqualizing}
          onRunEqualization={handleRunStrokeEqualization}
          onCancelEqualization={handleCancelBatchAction}
          lastEqualizationResult={lastEqualizationResult}
          totalGlyphsChecked={report?.totalGlyphsChecked || 0}
          unevenStrokeCount={report?.categoryCounts.uneven_stroke || 0}
          filteredCount={filteredIssues.length}
        />

        {/* Node Optimization Panel */}
        <NodeOptimizerPanel
          isOpen={isOptimizePanelOpen}
          isLight={isLight}
          onClose={() => setIsOptimizePanelOpen(false)}
          optLevel={optLevel}
          setOptLevel={setOptLevel}
          optScope={optScope}
          setOptScope={setOptScope}
          isOptimizing={isOptimizing}
          onRunOptimization={handleRunNodeOptimization}
          onCancelOptimization={handleCancelBatchAction}
          lastOptimizationResult={lastOptimizationResult}
          totalGlyphsChecked={report?.totalGlyphsChecked || 0}
          excessiveNodesCount={report?.categoryCounts.excessive_nodes || 0}
          filteredCount={filteredIssues.length}
        />

        {/* Extrema Optimization Panel */}
        <ExtremaOptimizerPanel
          isOpen={isExtremaPanelOpen}
          isLight={isLight}
          onClose={() => setIsExtremaPanelOpen(false)}
          extAlignAxis={extAlignAxis}
          setExtAlignAxis={setExtAlignAxis}
          extSensitivity={extSensitivity}
          setExtSensitivity={setExtSensitivity}
          extScope={extScope}
          setExtScope={setExtScope}
          isOptimizingExtrema={isOptimizingExtrema}
          onRunExtremaOptimization={handleRunExtremaOptimization}
          onCancelExtremaOptimization={handleCancelBatchAction}
          lastExtremaResult={lastExtremaResult}
          totalGlyphsChecked={report?.totalGlyphsChecked || 0}
          missingExtremaCount={report?.categoryCounts.missing_extrema || 0}
          filteredCount={filteredIssues.length}
        />

        {/* Main View Mode: Project Diagnostics or Quality Issues */}
        {mainView === 'diagnostics' ? (
          <ProjectDiagnosticsPanel
            project={project}
            setProject={setProject}
            isLight={isLight}
            diagReport={diagReport}
            diagScope={diagScope}
            setDiagScope={setDiagScope}
            diagFilter={diagFilter}
            setDiagFilter={setDiagFilter}
            diagCategoryFilter={diagCategoryFilter}
            setDiagCategoryFilter={setDiagCategoryFilter}
            diagSortBy={diagSortBy}
            setDiagSortBy={setDiagSortBy}
            diagSearchQuery={diagSearchQuery}
            setDiagSearchQuery={setDiagSearchQuery}
            isDiagScanning={isDiagScanning}
            onRescan={runDiagnostics}
            onSelectGlyph={onSelectGlyph}
            onCloseModal={onClose}
            onShowToast={onShowToast}
            commitHistory={commitHistory}
            commitBatchHistory={commitBatchHistory}
            commitAtomicBatch={commitAtomicBatch}
          />
        ) : (
          <QualityIssuesView
            project={project}
            isLight={isLight}
            themeClasses={themeClasses}
            report={report}
            filteredIssues={filteredIssues}
            totalAutoFixableCount={totalAutoFixableCount}
            healthStatus={healthStatus}
            excessiveNodesUnicodes={excessiveNodesUnicodes}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            searchInputRef={searchInputRef}
            severityFilter={severityFilter}
            setSeverityFilter={setSeverityFilter}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            isExtremaPanelOpen={isExtremaPanelOpen}
            setIsExtremaPanelOpen={setIsExtremaPanelOpen}
            isEqualizePanelOpen={isEqualizePanelOpen}
            setIsEqualizePanelOpen={setIsEqualizePanelOpen}
            isOptimizePanelOpen={isOptimizePanelOpen}
            setIsOptimizePanelOpen={setIsOptimizePanelOpen}
            onBatchFix={handleBatchFix}
            onFixIssue={handleFixIssue}
            onGoToGlyph={handleGoToGlyph}
            onOpenHeatmap={(u) => setHeatmapModalUnicode(u)}
            onCompareGlyph={
              onCompareGlyph
                ? (u, cmpU, ivsKey) => {
                    onClose();
                    onCompareGlyph(u, cmpU, ivsKey);
                  }
                : undefined
            }
            notify={notify}
          />
        )}

        {/* Footer info and close button */}
        <QualityModalFooter
          isLight={isLight}
          themeClasses={themeClasses}
          baselineY={resolvedBaselineY}
          isFullscreen={isFullscreen}
          setIsFullscreen={setIsFullscreen}
          onClose={onClose}
        />
      </div>

      {/* Glyph Density Heatmap Inspector Modal */}
      {heatmapModalUnicode !== null && (
        <GlyphDensityHeatmapModal
          isOpen={true}
          onClose={() => setHeatmapModalUnicode(null)}
          unicode={heatmapModalUnicode}
          onSelectUnicode={(u) => setHeatmapModalUnicode(u)}
          allProblemUnicodes={excessiveNodesUnicodes}
          project={project}
          setProject={setProject}
          onSelectGlyph={onSelectGlyph}
          theme={theme}
          onShowToast={onShowToast}
          commitHistory={commitHistory}
          onRefreshQualityReport={runScan}
        />
      )}
    </div>
  );
};

export default FontQualityModal;
