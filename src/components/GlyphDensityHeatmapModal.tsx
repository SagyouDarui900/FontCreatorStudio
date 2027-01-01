import React, { useState, useMemo, useRef } from 'react';
import { useDialogFocusTrap, useIsTopModal } from './modals/ModalStackFrame';
import {
  X,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { FontProject } from '../types';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import {
  analyzeGlyphContourDensity,
  GlyphDensityAnalysis,
  NodeDensityInfo,
} from '../utils/quality';
import { HeatmapCanvasView, HeatmapContourSidebar, HeatmapTopBar } from './density';
import { useDensityHeatmapActions } from './density/useDensityHeatmapActions';

interface GlyphDensityHeatmapModalProps {
  isOpen: boolean;
  onClose: () => void;
  unicode: number | null;
  onSelectUnicode?: (unicode: number) => void;
  allProblemUnicodes?: number[];
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onSelectGlyph?: (unicode: number) => void;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  commitHistory?: () => void;
  onRefreshQualityReport?: () => void;
}

export const GlyphDensityHeatmapModal: React.FC<GlyphDensityHeatmapModalProps> = ({
  isOpen,
  onClose,
  unicode,
  onSelectUnicode,
  allProblemUnicodes = [],
  project,
  setProject,
  onSelectGlyph,
  theme,
  onShowToast,
  commitHistory,
  onRefreshQualityReport,
}) => {
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const dialogRef = useRef<HTMLDivElement>(null);
  const isTopModal = useIsTopModal();
  useDialogFocusTrap(dialogRef, isOpen && unicode !== null && isTopModal);

  // Interaction State
  const [tolerance, setTolerance] = useState<number>(3.5);
  const [selectedContourIndex, setSelectedContourIndex] = useState<number | null>(null);
  const [selectedNode, setSelectedNode] = useState<NodeDensityInfo | null>(null);
  const [showHeatmapNodes, setShowHeatmapNodes] = useState<boolean>(true);
  const [showHotspots, setShowHotspots] = useState<boolean>(true);
  const [showMetricsGuides, setShowMetricsGuides] = useState<boolean>(true);
  const [zoomLevel, setZoomLevel] = useState<number>(1.0);
  const [hoveredContourIndex, setHoveredContourIndex] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const glyph = unicode !== null ? project.glyphs?.[unicode] : undefined;
  const char = glyph?.char || (unicode !== null ? String.fromCodePoint(unicode) : '');
  const contours = useMemo(() => glyph?.contours || [], [glyph?.contours]);

  // Compute live density analysis
  const densityAnalysis: GlyphDensityAnalysis = useMemo(() => {
    if (unicode === null) {
      return {
        unicode: 0,
        char: '',
        totalNodes: 0,
        totalContours: 0,
        contours: [],
        criticalNodeCount: 0,
        denseNodeCount: 0,
        moderateNodeCount: 0,
        optimalNodeCount: 0,
        overallDensityScore: 0,
        hotspots: [],
      };
    }
    return analyzeGlyphContourDensity(contours, unicode, char);
  }, [contours, unicode, char]);

  const {
    undoStack,
    lastActionMessage,
    currentIndexInProblems,
    hasPrev,
    hasNext,
    handleSimplifyContour,
    handleSimplifyNodeCluster,
    handleSimplifyAllDense,
    handleSafeOptimizeAll,
    handleUndo,
    handlePrevGlyph,
    handleNextGlyph,
  } = useDensityHeatmapActions({
    isOpen,
    isTopModal,
    unicode,
    glyph,
    char,
    tolerance,
    setTolerance,
    selectedNode,
    setSelectedNode,
    setSelectedContourIndex,
    setShowHeatmapNodes,
    setShowHotspots,
    setShowMetricsGuides,
    setZoomLevel,
    isFullscreen,
    setIsFullscreen,
    allProblemUnicodes,
    onSelectUnicode,
    setProject,
    onShowToast,
    commitHistory,
    onRefreshQualityReport,
    onClose,
  });

  if (!isOpen || unicode === null) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="輪郭ノード密度ヒートマップ"
      className={`fixed inset-0 z-[60] flex flex-col sm:items-center sm:justify-center bg-black/75 anim-fade ${
        isFullscreen ? 'p-0' : 'p-0 sm:p-5'
      }`}
    >
      <div
        className={`w-full border flex flex-col overflow-hidden ${
          isFullscreen
            ? 'h-full max-h-full rounded-none border-0'
            : 'h-[100dvh] sm:h-auto rounded-none sm:rounded-2xl border-0 sm:border shadow-none sm:shadow-2xl sm:max-w-6xl sm:max-h-[94vh]'
        } ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
      >
        {/* Modal Header */}
        <div
          className={`px-3.5 sm:px-5 py-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:pt-3.5 sm:py-3.5 border-b flex items-center justify-between gap-2 sm:gap-3 shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}
        >
          <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <h3 className="text-sm sm:text-base font-bold truncate">輪郭密度ヒートマップ診断 & 単純化</h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold max-sm:hidden ${
                    isLight ? 'bg-amber-100 text-amber-900' : 'bg-amber-950/80 text-amber-300 border border-amber-800'
                  }`}
                >
                  {char} (U+{unicode.toString(16).toUpperCase()})
                </span>
              </div>
              <p className={`text-xs truncate hidden sm:block ${themeClasses.textMuted}`}>
                過剰なアンカー密度をヒートマップで視覚化し、クリックで局所または輪郭単位の単純化を即時適用できます
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2 shrink-0">
            {/* Prev/Next Problem Glyphs Navigation */}
            {allProblemUnicodes.length > 1 && (
              <div className={`flex items-center space-x-1 border rounded-lg p-0.5 ${themeClasses.border}`}>
                <button
                  onClick={handlePrevGlyph}
                  disabled={!hasPrev}
                  className={`p-1.5 rounded-md text-xs transition-colors ${
                    hasPrev
                      ? `${themeClasses.textPrimary} ${themeClasses.activeToolHover} cursor-pointer`
                      : 'opacity-30 cursor-not-allowed'
                  }`}
                  title="前の過密文字へ"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className={`text-[11px] px-1 font-mono max-sm:hidden ${themeClasses.textMuted}`}>
                  {currentIndexInProblems + 1}/{allProblemUnicodes.length}
                </span>
                <button
                  onClick={handleNextGlyph}
                  disabled={!hasNext}
                  className={`p-1.5 rounded-md text-xs transition-colors ${
                    hasNext
                      ? `${themeClasses.textPrimary} ${themeClasses.activeToolHover} cursor-pointer`
                      : 'opacity-30 cursor-not-allowed'
                  }`}
                  title="次の過密文字へ"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Jump to Canvas */}
            {onSelectGlyph && (
              <button
                onClick={() => {
                  onSelectGlyph(unicode);
                  onClose();
                }}
                className={`p-2 min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 rounded-xl border text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                title="通常のエディタキャンバスでこの文字を開く"
              >
                <ExternalLink className="w-4 h-4" />
                <span className="hidden sm:inline">エディタで開く</span>
              </button>
            )}

            <button
              onClick={() => setIsFullscreen(!isFullscreen)}
              className={`hidden sm:flex p-2 rounded-xl transition-colors cursor-pointer ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              title={isFullscreen ? '通常表示 (F)' : '全画面表示 (F)'}
            >
              {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className={`p-2 min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-xl transition-colors cursor-pointer ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              title="閉じる (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Action & Tolerance Top Bar */}
        <HeatmapTopBar
          isLight={isLight}
          tolerance={tolerance}
          setTolerance={setTolerance}
          undoStackLength={undoStack.length}
          handleUndo={handleUndo}
          handleSimplifyAllDense={handleSimplifyAllDense}
          handleSafeOptimizeAll={handleSafeOptimizeAll}
        />

        {/* Modal Main Content: SVG Canvas + Sidebar */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row max-lg:overflow-y-auto max-lg:overscroll-contain">
          <HeatmapCanvasView
            isLight={isLight}
            metadata={project.metadata}
            zoomLevel={zoomLevel}
            setZoomLevel={setZoomLevel}
            showHeatmapNodes={showHeatmapNodes}
            setShowHeatmapNodes={setShowHeatmapNodes}
            showHotspots={showHotspots}
            setShowHotspots={setShowHotspots}
            showMetricsGuides={showMetricsGuides}
            setShowMetricsGuides={setShowMetricsGuides}
            selectedNode={selectedNode}
            setSelectedNode={setSelectedNode}
            selectedContourIndex={selectedContourIndex}
            setSelectedContourIndex={setSelectedContourIndex}
            hoveredContourIndex={hoveredContourIndex}
            setHoveredContourIndex={setHoveredContourIndex}
            contours={contours}
            densityAnalysis={densityAnalysis}
            handleSimplifyContour={handleSimplifyContour}
            handleSimplifyNodeCluster={handleSimplifyNodeCluster}
          />

          <HeatmapContourSidebar
            isLight={isLight}
            densityAnalysis={densityAnalysis}
            lastActionMessage={lastActionMessage}
            selectedContourIndex={selectedContourIndex}
            setSelectedContourIndex={setSelectedContourIndex}
            setHoveredContourIndex={setHoveredContourIndex}
            handleSimplifyContour={handleSimplifyContour}
          />
        </div>
      </div>
    </div>
  );
};
