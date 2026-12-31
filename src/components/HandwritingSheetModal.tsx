import React from 'react';
import { Maximize2, Minimize2, ScanLine, X } from 'lucide-react';
import { getThemeClasses } from '../utils/theme';
import { HandwritingSheetModalProps } from './handwritingSheet/types';
import { useHandwritingSheetState } from './handwritingSheet/useHandwritingSheetState';
import { HandwritingExportStep } from './handwritingSheet/HandwritingExportStep';
import { HandwritingScanStep } from './handwritingSheet/HandwritingScanStep';
import { HandwritingReviewStep } from './handwritingSheet/HandwritingReviewStep';

export const HandwritingSheetModal: React.FC<HandwritingSheetModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  commitAtomicBatch,
  theme,
  onShowToast,
}) => {
  const themeClasses = getThemeClasses(theme);
  const state = useHandwritingSheetState({
    isOpen,
    onClose,
    project,
    setProject,
    commitAtomicBatch,
    onShowToast,
  });

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="手書き原稿シート出力・一括取込"
      className={`fixed inset-0 z-[60] flex items-center justify-center ${
        state.isFullscreen ? 'p-0 bg-black/85' : 'p-0 sm:p-4 bg-black/75'
      } anim-fade`}
    >
      <div
        className={`flex flex-col overflow-hidden ${
          state.isFullscreen
            ? 'w-screen h-[100dvh] rounded-none border-0 shadow-none'
            : 'w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] sm:max-w-5xl rounded-none sm:rounded-2xl border-0 sm:border shadow-2xl'
        } ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
      >
        {/* Header */}
        <div className={`px-4 sm:px-5 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold flex items-center gap-2">
              <ScanLine className={`w-4 h-4 shrink-0 ${themeClasses.accentText}`} />
              <span className="truncate">手書き原稿シート出力・スキャン一括取込</span>
            </h2>
            <p className={`text-[11px] mt-0.5 truncate ${themeClasses.textMuted}`}>
              A4原稿を印刷してペンで記入し、スキャン・撮影画像から自動で一括切り出し＆ベクター化
            </p>
          </div>
          <div className="flex items-center space-x-1.5 shrink-0">
            <button
              type="button"
              onClick={() => state.setIsFullscreen((v) => !v)}
              className={`hidden sm:flex p-1.5 px-2.5 rounded-lg border text-xs font-semibold items-center space-x-1.5 cursor-pointer whitespace-nowrap ${
                state.isFullscreen
                  ? themeClasses.activeTool
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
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
              className={`p-1.5 rounded-lg cursor-pointer ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              aria-label="閉じる"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Stepper */}
        <div className={`px-4 sm:px-5 py-2 border-b flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0 ${themeClasses.cardBg} ${themeClasses.border}`}>
          {(
            [
              ['export', '1. 原稿シート出力'],
              ['scan', '2. スキャン読込・枠調整'],
              ['review', '3. 確認・一括登録'],
            ] as const
          ).map(([id, label]) => {
            const disabled = id === 'review' && state.slicedCells.length === 0;
            return (
              <button
                key={id}
                type="button"
                disabled={disabled}
                onClick={() => state.setStep(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  state.step === id
                    ? themeClasses.accentBtn
                    : `${themeClasses.subtoolbarBg} ${themeClasses.textMuted}`
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
          {state.step === 'export' && (
            <HandwritingExportStep
              themeClasses={themeClasses}
              sheetTitle={state.sheetTitle}
              setSheetTitle={state.setSheetTitle}
              selectedPresetId={state.selectedPresetId}
              setSelectedPresetId={state.setSelectedPresetId}
              customChars={state.customChars}
              setCustomChars={state.setCustomChars}
              chars={state.chars}
              pages={state.pages}
              safePageIdx={state.safePageIdx}
              setSelectedPageIdx={state.setSelectedPageIdx}
              gridPreset={state.gridPreset}
              setGridPreset={state.setGridPreset}
              guidePattern={state.guidePattern}
              setGuidePattern={state.setGuidePattern}
              showTraceChar={state.showTraceChar}
              setShowTraceChar={state.setShowTraceChar}
              isExportingHtml={state.isExportingHtml}
              previewSheetUrl={state.previewSheetUrl}
              activePageChars={state.activePageChars}
              isFullscreen={state.isFullscreen}
              handleSelectPreset={state.handleSelectPreset}
              handleDownloadPrintableHtml={state.handleDownloadPrintableHtml}
              handleDownloadCurrentPng={state.handleDownloadCurrentPng}
              setStep={state.setStep}
            />
          )}

          {state.step === 'scan' && (
            <HandwritingScanStep
              themeClasses={themeClasses}
              pages={state.pages}
              safePageIdx={state.safePageIdx}
              setSelectedPageIdx={state.setSelectedPageIdx}
              activePageChars={state.activePageChars}
              fileInputRef={state.fileInputRef}
              scanSvgRef={state.scanSvgRef}
              scanCanvas={state.scanCanvas}
              scanPreviewUrl={state.scanPreviewUrl}
              markerQuad={state.markerQuad}
              markerDetected={state.markerDetected}
              markerManuallyAdjusted={state.markerManuallyAdjusted}
              isMobileScanControlsOpen={state.isMobileScanControlsOpen}
              setIsMobileScanControlsOpen={state.setIsMobileScanControlsOpen}
              threshold={state.threshold}
              setThreshold={state.setThreshold}
              smoothing={state.smoothing}
              setSmoothing={state.setSmoothing}
              cropInsetPct={state.cropInsetPct}
              setCropInsetPct={state.setCropInsetPct}
              contrast={state.contrast}
              setContrast={state.setContrast}
              minArea={state.minArea}
              setMinArea={state.setMinArea}
              isProcessing={state.isProcessing}
              sliceProgress={state.sliceProgress}
              isFullscreen={state.isFullscreen}
              sheetLayout={state.sheetLayout}
              handleLoadScanFile={state.handleLoadScanFile}
              handleRedetectMarkers={state.handleRedetectMarkers}
              handleRotateScan={state.handleRotateScan}
              handleRunSlice={state.handleRunSlice}
              handleCornerPointerDown={state.handleCornerPointerDown}
              handleCornerPointerMove={state.handleCornerPointerMove}
              handleCornerPointerUp={state.handleCornerPointerUp}
            />
          )}

          {state.step === 'review' && (
            <HandwritingReviewStep
              themeClasses={themeClasses}
              project={project}
              upm={state.upm}
              baselineY={state.baselineY}
              importMode={state.importMode}
              setImportMode={state.setImportMode}
              setStep={state.setStep}
              slicedCells={state.slicedCells}
              selectedIndices={state.selectedIndices}
              isFullscreen={state.isFullscreen}
              handleToggleCell={state.handleToggleCell}
              handleApplyImport={state.handleApplyImport}
            />
          )}
        </div>
      </div>
    </div>
  );
};
