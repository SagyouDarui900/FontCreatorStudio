import React from 'react';
import { Sparkles, X } from 'lucide-react';
import { FontProject } from '../types';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import {
  BatchNormalizePersistedState,
  BatchPreviewSection,
  BatchOptionsSection,
} from './batch';
import { useBatchNormalizeState } from './batch/useBatchNormalizeState';
import { useBatchNormalizeExecution } from './batch/useBatchNormalizeExecution';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';

export type { TargetScope, BatchNormalizePersistedState } from './batch';

interface BatchNormalizeModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  selectedUnicode: number;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  persistedState?: Partial<BatchNormalizePersistedState>;
  onPersistedStateChange?: (next: BatchNormalizePersistedState) => void;
  onMetricsChanged?: (reason: string) => void;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const BatchNormalizeModal: React.FC<BatchNormalizeModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  selectedUnicode,
  commitBatchHistory,
  commitAtomicBatch,
  persistedState,
  onPersistedStateChange,
  onMetricsChanged,
  theme,
  onShowToast,
}) => {
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const isTopModal = useIsTopModal();

  const state = useBatchNormalizeState({
    isOpen,
    onClose,
    project,
    selectedUnicode,
    persistedState,
    onPersistedStateChange,
    isTopModal,
  });

  const {
    isApplyingBatch,
    batchProgress,
    batchAbortRef,
    handleApplyBatch,
  } = useBatchNormalizeExecution({
    isOpen,
    onClose,
    project,
    setProject,
    commitBatchHistory,
    commitAtomicBatch,
    onMetricsChanged,
    onShowToast,
    upm: state.upm,
    halfUpm: state.halfUpm,
    baselineY: state.baselineY,
    targetGlyphs: state.targetGlyphs,
    targetIvsEntries: state.targetIvsEntries,
    unlockedTargetGlyphs: state.unlockedTargetGlyphs,
    unlockedTargetIvs: state.unlockedTargetIvs,
    lockedTargetCount: state.lockedTargetCount,
    scaleMode: state.scaleMode,
    safeTargetWidth: state.safeTargetWidth,
    safeTargetHeight: state.safeTargetHeight,
    safeScaleX: state.safeScaleX,
    safeScaleY: state.safeScaleY,
    safeOffsetX: state.safeOffsetX,
    safeOffsetY: state.safeOffsetY,
    safeRotateDeg: state.safeRotateDeg,
    safeSlantDeg: state.safeSlantDeg,
    alignH: state.alignH,
    alignV: state.alignV,
    unifyAdvance: state.unifyAdvance,
    safeAdvanceWidth: state.safeAdvanceWidth,
    optimizePoints: state.optimizePoints,
    scaledWeightDelta: state.scaledWeightDelta,
    normalizeWinding: state.normalizeWinding,
    protectSmallKanaOrNarrow: state.protectSmallKanaOrNarrow,
    proportionalProtect: state.proportionalProtect,
    styleFilterConfig: state.styleFilterConfig,
    appliedNormalizeByKey: state.appliedNormalizeByKey,
    setAppliedNormalizeByKey: state.setAppliedNormalizeByKey,
  });

  if (!isOpen) return null;

  return (
    <ModalShell
      title="サイズ・太さ統一"
      subtitle="全文字の字面枠・線の太さ・送り幅・ベジェノード数を均一に自動調整"
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="5xl"
      isFullscreen={state.isFullscreen}
      onToggleFullscreen={() => state.setIsFullscreen((prev) => !prev)}
      onClose={onClose}
      ariaLabel="サイズ・太さ統一"
      bodyClassName="overscroll-contain"
      footer={
        <div className="space-y-2.5 w-full">
          {isApplyingBatch && batchProgress && (
            <div
              className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
              role="status"
              aria-live="polite"
            >
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between font-mono text-[11px] gap-2">
                  <span className="font-bold truncate">{batchProgress.stage}</span>
                  <span className="shrink-0 tabular-nums">{batchProgress.percent}%</span>
                </div>
                <div className="w-full h-1.5 rounded-sm bg-black/15 dark:bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-[var(--fcs-selection-color)] transition-[width] duration-150"
                    style={{ width: `${Math.max(0, Math.min(100, batchProgress.percent))}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => batchAbortRef.current?.abort()}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} text-rose-500`}
              >
                <X className="w-3.5 h-3.5" />
                <span>中断</span>
              </button>
            </div>
          )}
          <ModalFooter
            primaryLabel={
              isApplyingBatch
                ? `適用中 (${batchProgress?.percent ?? 0}%)...`
                : state.lockedTargetCount > 0
                  ? `ロック除く ${state.totalUnlockedCount} 文字に一括適用`
                  : `対象 ${state.totalUnlockedCount} 文字に一括適用`
            }
            primaryIcon={<Sparkles className="w-4 h-4 fill-current shrink-0" />}
            onPrimary={handleApplyBatch}
            primaryDisabled={isApplyingBatch || state.totalUnlockedCount === 0}
            onCancel={onClose}
            theme={theme}
            themeClasses={themeClasses}
            leftInfo={
              <span className={`text-[11px] font-mono hidden sm:inline ${themeClasses.textMuted}`}>
                {state.lockedTargetCount > 0
                  ? `選択中: ${state.totalUnlockedCount}文字（ロック中 ${state.lockedTargetCount}文字除外）`
                  : `選択中: ${state.totalUnlockedCount}文字`}
              </span>
            }
          />
        </div>
      }
    >
      <div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Dedicated Visual Stage (5 cols) */}
          <div className="lg:col-span-5 lg:sticky lg:top-0 space-y-3">
            <BatchPreviewSection
              isLight={isLight}
              themeClasses={themeClasses}
              project={project}
              previewGlyph={state.previewGlyph}
              resolvedOrigContours={state.resolvedPreviewOrigContours}
              isPixelPreviewGlyph={state.isPixelPreview}
              isProtectedPreviewGlyph={state.isProtectedPreview}
              origSvg={state.origSvg}
              normSvg={state.normSvg}
              normalizedPreviewContours={state.normalizedPreviewContours}
              alignH={state.alignH}
              alignV={state.alignV}
              origBbox={state.origBbox}
              normBbox={state.normBbox}
              origAdvanceWidth={state.previewGlyph?.advanceWidth}
              normAdvanceWidth={state.normPreviewAdv ?? state.previewGlyph?.advanceWidth}
              origLsb={state.previewGlyph?.lsb}
              normLsb={state.normPreviewLsb}
              scaleMode={state.scaleMode}
              scalePercentX={state.scalePercentX}
              scalePercentY={state.scalePercentY}
              targetWidth={state.safeTargetWidth}
              targetHeight={state.safeTargetHeight}
              scope={state.scope}
              setScope={state.setScope}
              targetGlyphsCount={state.targetGlyphs.length + state.targetIvsEntries.length}
              targetGlyphs={state.targetGlyphs}
              targetIvsEntries={state.targetIvsEntries}
              previewIvsKey={state.previewIvsKey}
              onSelectPreviewGlyph={(g) => {
                state.setPreviewIvsKey(null);
                state.setPreviewUnicode(g.unicode);
              }}
              onSelectPreviewIvs={(ivsKey) => state.setPreviewIvsKey(ivsKey)}
            />
          </div>

          {/* Right: Normalization Controls & Sizing (7 cols) */}
          <div className="lg:col-span-7 space-y-3">
            <BatchOptionsSection
              isLight={isLight}
              themeClasses={themeClasses}
              unitsPerEm={state.upm}
              scope={state.scope}
              setScope={state.setScope}
              targetGlyphsCount={state.targetGlyphs.length + state.targetIvsEntries.length}
              previewChar={state.previewGlyph?.char || 'あ'}
              scaleMode={state.scaleMode}
              setScaleMode={state.setScaleMode}
              sizePreset={state.sizePreset}
              setSizePreset={state.setSizePreset}
              handlePresetChange={state.handlePresetChange}
              targetWidth={state.targetWidth}
              setTargetWidth={state.setTargetWidth}
              targetHeight={state.targetHeight}
              setTargetHeight={state.setTargetHeight}
              scalePercentX={state.scalePercentX}
              setScalePercentX={state.setScalePercentX}
              scalePercentY={state.scalePercentY}
              setScalePercentY={state.setScalePercentY}
              lockScaleAspect={state.lockScaleAspect}
              setLockScaleAspect={state.setLockScaleAspect}
              offsetX={state.offsetX}
              setOffsetX={state.setOffsetX}
              offsetY={state.offsetY}
              setOffsetY={state.setOffsetY}
              rotateDeg={state.rotateDeg}
              setRotateDeg={state.setRotateDeg}
              slantDeg={state.slantDeg}
              setSlantDeg={state.setSlantDeg}
              weightDelta={state.weightDelta}
              setWeightDelta={state.setWeightDelta}
              alignH={state.alignH}
              setAlignH={state.setAlignH}
              alignV={state.alignV}
              setAlignV={state.setAlignV}
              unifyAdvance={state.unifyAdvance}
              setUnifyAdvance={state.setUnifyAdvance}
              advanceWidth={state.advanceWidth}
              setAdvanceWidth={state.setAdvanceWidth}
              optimizePoints={state.optimizePoints}
              setOptimizePoints={state.setOptimizePoints}
              normalizeWinding={state.normalizeWinding}
              setNormalizeWinding={state.setNormalizeWinding}
              protectSmallKanaOrNarrow={state.protectSmallKanaOrNarrow}
              setProtectSmallKanaOrNarrow={state.setProtectSmallKanaOrNarrow}
              proportionalProtect={state.proportionalProtect}
              setProportionalProtect={state.setProportionalProtect}
              includePixelGlyphs={state.includePixelGlyphs}
              setIncludePixelGlyphs={state.setIncludePixelGlyphs}
              pixelGlyphCount={state.pixelGlyphCount}
              cornerRadius={state.cornerRadius}
              setCornerRadius={state.setCornerRadius}
              outlineThickness={state.outlineThickness}
              setOutlineThickness={state.setOutlineThickness}
              roughenAmount={state.roughenAmount}
              setRoughenAmount={state.setRoughenAmount}
              roughenSeed={state.roughenSeed}
              setRoughenSeed={state.setRoughenSeed}
            />
          </div>
        </div>
      </div>
    </ModalShell>
  );
};