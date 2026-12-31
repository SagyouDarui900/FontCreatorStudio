import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Keyboard } from 'lucide-react';
import { FontProject } from '../types';
import { ThemeMode, getThemeClasses, isLightTheme } from '../utils/theme';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import { useIsTopModal } from './modals/ModalStackFrame';
import { isGlyphCompleted, isPixelOnlyGlyph } from '../utils/glyphCompletion';
import { MetricsNumericalTable } from './metricsWindow/MetricsNumericalTable';
import { MetricsTopControlsBar } from './metricsWindow/MetricsTopControlsBar';
import { MetricsTypesettingStrip } from './metricsWindow/MetricsTypesettingStrip';
import { MetricsInlineContextToolbar } from './metricsWindow/MetricsInlineContextToolbar';
import { useMetricsStripLayout } from './metricsWindow/useMetricsStripLayout';
import { useMetricsInteractions } from './metricsWindow/useMetricsInteractions';
import type { MetricsDragPreview, WritingMode } from './metricsWindow/types';

interface MetricsWindowModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  theme: ThemeMode;
  onShowToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onCommitHistory?: () => void;
  onCommitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onCommitProjectHistory?: () => void;
  onMetricsChanged?: () => void;
  onSelectGlyphForEdit?: (unicode: number) => void;
}

export const MetricsWindowModal: React.FC<MetricsWindowModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  theme,
  onShowToast,
  onCommitHistory,
  onCommitAtomicBatch,
  onCommitProjectHistory,
  onMetricsChanged,
  onSelectGlyphForEdit,
}) => {
  const themeClasses = getThemeClasses(theme);
  const isLight = isLightTheme(theme);
  const isTopModal = useIsTopModal();

  const [sampleText, setSampleText] = useState('あいうえお AVATAR');
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [writingMode, setWritingMode] = useState<WritingMode>('horizontal');
  const [displayPx, setDisplayPx] = useState<number>(96);
  const [showGuides, setShowGuides] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isMobileControlsOpen, setIsMobileControlsOpen] = useState<boolean>(false);
  const [dragPreview, setDragPreview] = useState<MetricsDragPreview | null>(null);

  useEffect(() => {
    if (!isOpen) setIsFullscreen(false);
  }, [isOpen]);

  const {
    canvasMetrics,
    upm,
    scale,
    layouts,
    activeLayout,
    stripTotalWidthFont,
    stripTotalHeightFont,
    svgWidthPx,
    svgHeightPx,
    topOriginOffset,
  } = useMetricsStripLayout({
    project,
    sampleText,
    selectedIndex,
    setSelectedIndex,
    writingMode,
    displayPx,
    dragPreview,
  });

  const {
    svgRef,
    interactionTokenRef,
    tableEditCommitKeyRef,
    dragSessionRef,
    applyGlyphLsb,
    applyGlyphAdvance,
    applyGlyphTranslate,
    applyGlyphScale,
    applyGlyphWeightNudge,
    applyGlyphVertAdvance,
    applyPairKerning,
  } = useMetricsInteractions({
    isOpen,
    isTopModal,
    isFullscreen,
    setIsFullscreen,
    project,
    setProject,
    upm,
    scale,
    layouts,
    activeLayout,
    selectedIndex,
    setSelectedIndex,
    writingMode,
    setDragPreview,
    onShowToast,
    onCommitHistory,
    onCommitAtomicBatch,
    onCommitProjectHistory,
    onMetricsChanged,
  });

  const handleLoadProjectSample = () => {
    const chars = Object.values(project.glyphs || {})
      .filter((g) => g && isGlyphCompleted(g))
      .sort((a, b) => a.unicode - b.unicode)
      .slice(0, 14)
      .map((g) => g.char || String.fromCodePoint(g.unicode))
      .join('');
    if (!chars) {
      onShowToast?.('作字済みのグリフがまだありません', 'info');
      return;
    }
    setSampleText(chars);
    setSelectedIndex(0);
  };

  if (!isOpen) return null;

  return (
    <ModalShell
      title="ライブメトリクス・カーニング調整"
      subtitle="実ベクター輪郭の組版プレビューとドラッグによるサイドベアリング・送り幅・ペア調整"
      icon={<ArrowLeftRight className="w-4 h-4 sm:w-5 sm:h-5" />}
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="7xl"
      isFullscreen={isFullscreen}
      onToggleFullscreen={() => setIsFullscreen((v) => !v)}
      onClose={onClose}
      footer={
        <ModalFooter
          primaryLabel="閉じる"
          onPrimary={onClose}
          theme={theme}
          themeClasses={themeClasses}
          leftInfo={
            <div className={`hidden md:flex items-center gap-2 text-[11px] font-mono ${themeClasses.textMuted}`}>
              <Keyboard className="w-3.5 h-3.5 shrink-0" />
              <span>
                ←/→ 文字選択 · Alt+←/→ 送り幅(±1) · Alt+↑/↓ LSB(±1) · Ctrl+←/→ カーニング(±1) · Shift併用(±10)
              </span>
            </div>
          }
        />
      }
    >
      <div className="space-y-4">
        {/* Top Controls Bar */}
        <MetricsTopControlsBar
          sampleText={sampleText}
          setSampleText={setSampleText}
          setSelectedIndex={setSelectedIndex}
          isMobileControlsOpen={isMobileControlsOpen}
          setIsMobileControlsOpen={setIsMobileControlsOpen}
          handleLoadProjectSample={handleLoadProjectSample}
          writingMode={writingMode}
          setWritingMode={setWritingMode}
          showGuides={showGuides}
          setShowGuides={setShowGuides}
          displayPx={displayPx}
          setDisplayPx={setDisplayPx}
          themeClasses={themeClasses}
        />

        {/* Live Vector Typesetting Strip */}
        <MetricsTypesettingStrip
          svgRef={svgRef}
          svgWidthPx={svgWidthPx}
          svgHeightPx={svgHeightPx}
          stripTotalWidthFont={stripTotalWidthFont}
          stripTotalHeightFont={stripTotalHeightFont}
          topOriginOffset={topOriginOffset}
          scale={scale}
          upm={upm}
          canvasMetrics={canvasMetrics}
          writingMode={writingMode}
          showGuides={showGuides}
          isLight={isLight}
          themeClasses={themeClasses}
          layouts={layouts}
          activeLayout={activeLayout}
          selectedIndex={selectedIndex}
          setSelectedIndex={setSelectedIndex}
          dragPreview={dragPreview}
          interactionTokenRef={interactionTokenRef}
          dragSessionRef={dragSessionRef}
        />

        {/* Inline Context Design Strip Controls for Active Glyph */}
        {activeLayout && activeLayout.glyph && !activeLayout.glyph.locked && !isPixelOnlyGlyph(activeLayout.glyph) && activeLayout.hasVector && (
          <MetricsInlineContextToolbar
            activeLayout={activeLayout}
            upm={upm}
            themeClasses={themeClasses}
            applyGlyphTranslate={applyGlyphTranslate}
            applyGlyphScale={applyGlyphScale}
            applyGlyphWeightNudge={applyGlyphWeightNudge}
            onSelectGlyphForEdit={onSelectGlyphForEdit}
            onClose={onClose}
          />
        )}

        {/* Bottom Editable Numerical Metrics Table */}
        <MetricsNumericalTable
          layouts={layouts}
          writingMode={writingMode}
          selectedIndex={selectedIndex}
          setSelectedIndex={setSelectedIndex}
          isLight={isLight}
          themeClasses={themeClasses}
          tableEditCommitKeyRef={tableEditCommitKeyRef}
          applyGlyphLsb={applyGlyphLsb}
          applyGlyphAdvance={applyGlyphAdvance}
          applyGlyphVertAdvance={applyGlyphVertAdvance}
          applyPairKerning={applyPairKerning}
        />
      </div>
    </ModalShell>
  );
};
