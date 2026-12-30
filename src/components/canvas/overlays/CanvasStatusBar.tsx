import React, { useSyncExternalStore } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  SkipBack,
  SkipForward,
  Maximize2,
  Minimize,
  Maximize,
  ArrowRightLeft,
  RotateCcw,
  Trash2,
  Crosshair,
  Shield,
  ShieldCheck,
  PenTool,
  Eye,
  EyeOff,
  ZoomIn,
  ZoomOut,
  Ruler,
  Move,
  HelpCircle,
  Lock,
  SlidersHorizontal,
  Magnet,
  Grid,
  Square,
  CornerDownLeft,
} from 'lucide-react';
import {
  ToolMode,
  TraceSettings,
  GlyphOverlaySettings,
  GridSettings,
  PathContour,
  RulerMeasurement,
} from '../../../types';
import { GuideAssistOverlay } from './GuideAssistOverlay';
import { useHoverCanvasPos } from '../hoverStore';
import { getLiveViewport, subscribeLiveZoom } from '../viewportStore';
import { isShapeToolMode } from '../hooks/useShapeCreation';
import { getThemeClasses, ThemeClasses, ThemeMode } from '../../../utils/theme';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
import { getContoursBoundingBoxAndNodeCount } from '../../../utils/path';
import { formatOverlayReferenceLabel } from '../../../utils/glyphOverlay';

export interface CanvasStatusBarProps {
  theme?: ThemeMode;
  // Resolved theme classes from the parent (useTheme). When provided,
  // getThemeClasses() is not called here, so a system theme does not run
  // matchMedia on every render (this bar re-renders during node drags).
  themeClasses?: ThemeClasses;
  isLight: boolean;
  toolMode: ToolMode;
  onSetToolMode?: (mode: ToolMode) => void;
  isSpacePressed: boolean;
  activeChar?: string;
  selectedUnicode?: number;
  onSelectPrevGlyph?: () => void;
  onSelectNextGlyph?: () => void;
  onSelectPrevUncompletedGlyph?: () => void;
  onSelectNextUncompletedGlyph?: () => void;
  isGlyphLocked?: boolean;
  rulerMeasurement?: RulerMeasurement | null;
  setRulerMeasurement?: (val: RulerMeasurement | null) => void;
  handleDrawRulerAsStroke?: () => void;
  handleConvertRulerToGuideline?: () => void;
  selectedNodeId?: string | null;
  selectedNodeIds?: string[];
  selectedContourId?: string | null;
  handleDeleteSelectedNode?: () => void;
  handleToggleNodeType?: (contourId?: string, nodeId?: string) => void;
  setIsMobileAuxMenuOpen: (val: boolean) => void;
  resetView: (mode?: 'fit' | 'width' | '100%') => void;
  handleZoomStep: (delta: number) => void;
  zoom: number;
  showCanvasToast: (msg: string, desc?: string) => void;
  palmRejectionMode: 'auto' | 'strict_pen_only' | 'off';
  handleSetPalmRejectionMode: (mode: 'auto' | 'strict_pen_only' | 'off') => void;
  isStylusActive?: boolean;
  liveStylusPressure?: number | null;
  pressureSensitivity?: 'high' | 'normal' | 'low' | 'off';
  onChangePressureSensitivity?: (val: 'high' | 'normal' | 'low' | 'off') => void;
  traceSettings: TraceSettings;
  onChangeTraceSettings?: React.Dispatch<React.SetStateAction<TraceSettings>>;
  handleResetTracePosition: () => void;
  contours?: PathContour[];
  isOutlineMode: boolean;
  setOutlineOnly: (val: boolean) => void;
  onOpenGlyphCompareModal?: () => void;
  onDisableGlyphCompare?: () => void;
  isCompareReferenceDrawn?: boolean;
  overlaySettings?: GlyphOverlaySettings;
  onToggleZenMode?: () => void;
  isZenMode?: boolean;
  showGuideAssist: boolean;
  handleToggleGuideAssist: (show?: boolean) => void;
  completedGlyphCount?: number;
  gridSettings?: GridSettings;
  onChangeGridSettings?: React.Dispatch<React.SetStateAction<GridSettings>>;
  onOpenGuidesSheet?: () => void;
  activePenContour?: PathContour | null;
  penStrokeWidth?: number;
  handleFinishPenContour?: (closed: boolean) => void;
  handleUndoPenNode?: () => void;
  handleResetPenContour?: () => void;
  advanceWidth?: number;
  lsb?: number;
  unitsPerEm?: number;
}

const TOOL_LABELS: Partial<Record<ToolMode, string>> = {
  select: '選択',
  node: 'ノード',
  pen: 'ペン',
  brush: '筆ブラシ',
  eraser: '消去',
  fill: '塗りつぶし',
  ruler: '定規',
  hand: '手のひら',
  rect: '四角形',
  square: '正方形',
  ellipse: '楕円',
  circle: '正円',
  rounded_rect: '角丸四角',
  triangle: '三角形',
  triangle_down: '下向き三角',
  right_triangle: '直角三角',
  semicircle: '半円',
  ring: 'リング',
  pill: 'カプセル',
  parallelogram: '平行四辺形',
  crescent: '三日月',
  star: '星型',
  heart: 'ハート',
  sparkle: '4芒星',
  starburst: '8芒星',
  diamond: '菱形',
  polygon: '多角形',
  hexagon: '六角形',
  line: '直線',
  trace_adjust: '下絵調整',
};

export const CanvasStatusBar: React.FC<CanvasStatusBarProps> = React.memo(({
  theme,
  themeClasses: propThemeClasses,
  isLight,
  toolMode,
  onSetToolMode,
  isSpacePressed,
  activeChar = '',
  onSelectPrevGlyph,
  onSelectNextGlyph,
  onSelectPrevUncompletedGlyph,
  onSelectNextUncompletedGlyph,
  isGlyphLocked = false,
  rulerMeasurement,
  setRulerMeasurement,
  handleDrawRulerAsStroke,
  handleConvertRulerToGuideline,
  selectedNodeId,
  selectedNodeIds,
  selectedContourId,
  handleDeleteSelectedNode,
  handleToggleNodeType,
  setIsMobileAuxMenuOpen,
  resetView,
  handleZoomStep,
  zoom,
  showCanvasToast,
  palmRejectionMode,
  handleSetPalmRejectionMode,
  isStylusActive,
  liveStylusPressure,
  pressureSensitivity,
  onChangePressureSensitivity,
  traceSettings,
  onChangeTraceSettings,
  handleResetTracePosition,
  contours,
  isOutlineMode,
  setOutlineOnly,
  onOpenGlyphCompareModal,
  onDisableGlyphCompare,
  isCompareReferenceDrawn = true,
  overlaySettings,
  onToggleZenMode,
  isZenMode,
  showGuideAssist,
  handleToggleGuideAssist,
  completedGlyphCount,
  gridSettings,
  onChangeGridSettings,
  onOpenGuidesSheet,
  activePenContour,
  penStrokeWidth = 28,
  handleFinishPenContour,
  handleUndoPenNode,
  handleResetPenContour,
  advanceWidth,
  lsb,
  unitsPerEm,
}) => {
  const { preferences } = useUserPreferences();
  const isDetailedUi = preferences.uiComplexity === 'detailed';
  const zoomStepFactor = preferences.zoomStepFactor || 1.25;
  const isShapeTool = isShapeToolMode(toolMode);
  const activePenNodeCount = activePenContour?.nodes.length ?? 0;
  const hasActivePenNodes = toolMode === 'pen' && activePenNodeCount > 0;
  const lastTraceOpacityRef = React.useRef<number>(traceSettings.opacity > 0.1 ? traceSettings.opacity : 0.18);
  React.useEffect(() => {
    if (traceSettings.opacity > 0.1) {
      lastTraceOpacityRef.current = traceSettings.opacity;
    }
  }, [traceSettings.opacity]);

  // Detailed metrics in one node scan: totalNodes and the bounding box
  // used to come from two separate full traversals (contours.reduce +
  // getContoursBoundingBox), both re-run on every drag frame because the
  // contours array is new each frame. The combined scan halves that work.
  const detailedMetrics = React.useMemo(() => {
    if (!isDetailedUi || !contours || contours.length === 0) {
      return { totalNodes: 0, detailedBBox: null };
    }
    const { bbox, totalNodes } = getContoursBoundingBoxAndNodeCount(contours);
    return { totalNodes, detailedBBox: totalNodes > 0 ? bbox : null };
  }, [isDetailedUi, contours]);

  const totalNodes = detailedMetrics.totalNodes;
  const detailedBBox = detailedMetrics.detailedBBox;

  const selectedNodeCount =
    selectedNodeIds && selectedNodeIds.length > 0 ? selectedNodeIds.length : selectedNodeId ? 1 : 0;
  const hasContextualCenterActions = Boolean(
    rulerMeasurement || (toolMode === 'node' && selectedNodeCount > 0) || hasActivePenNodes || toolMode === 'trace_adjust'
  );

  const themeClasses = propThemeClasses ?? (theme ? getThemeClasses(theme) : null);
  const barSurface = themeClasses
    ? `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`
    : isLight
    ? 'bg-[var(--fcs-surface-subtle)] border-[var(--fcs-border)] text-stone-700'
    : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] text-emerald-100';

  const iconBtnClass = isLight
    ? 'hover:bg-emerald-100/70 text-stone-700'
    : 'hover:bg-emerald-900/50 text-emerald-200';

  const hasLeftNav = Boolean(
    onSelectPrevGlyph ||
      onSelectNextGlyph ||
      onSelectPrevUncompletedGlyph ||
      onSelectNextUncompletedGlyph
  );

  return (
    <div
      className={`relative w-full h-10 sm:h-8 border-t shrink-0 z-30 select-none flex items-center justify-between px-1.5 sm:px-2 gap-1.5 text-[11px] overflow-visible ${barSurface}`}
    >
      {/* Popover: Guide Legend anchored above status bar (shared for desktop & mobile) */}
      {showGuideAssist && (
        <GuideAssistOverlay
          showGuideAssist={showGuideAssist}
          handleToggleGuideAssist={handleToggleGuideAssist}
          theme={theme}
          isLight={isLight}
          activeChar={activeChar}
          traceSettings={traceSettings}
          handleResetTracePosition={handleResetTracePosition}
          onSetToolMode={onSetToolMode}
          onChangeTraceSettings={onChangeTraceSettings}
          showCanvasToast={showCanvasToast}
          upm={unitsPerEm}
        />
      )}

      {/* ==================== DESKTOP DOCKED STATUS BAR ==================== */}
      <div className="hidden sm:flex items-center justify-between w-full min-w-0 gap-2 overflow-x-auto overflow-y-hidden no-scrollbar">
        {/* Left: Glyph Navigation, Uncompleted Skip, Contour Count, Completed Count, Lock Badge */}
        <div className="flex items-center gap-1 shrink-0">
          {hasLeftNav && (
            <div className="flex items-center gap-0.5">
              {onSelectPrevUncompletedGlyph && (
                <button
                  type="button"
                  onClick={onSelectPrevUncompletedGlyph}
                  className={`h-6 px-1.5 flex items-center justify-center rounded text-[10px] font-semibold transition-colors cursor-pointer ${iconBtnClass}`}
                  title="前の未作成グリフへ移動"
                  aria-label="前の未作成グリフへ移動"
                >
                  <SkipBack className="w-3 h-3" />
                </button>
              )}
              {onSelectPrevGlyph && (
                <button
                  type="button"
                  onClick={onSelectPrevGlyph}
                  className={`h-6 px-1 flex items-center justify-center rounded text-[10px] font-semibold transition-colors cursor-pointer ${iconBtnClass}`}
                  title="前の文字へ移動"
                  aria-label="前の文字へ移動"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              )}
              {onSelectNextGlyph && (
                <button
                  type="button"
                  onClick={onSelectNextGlyph}
                  className={`h-6 px-1 flex items-center justify-center rounded text-[10px] font-semibold transition-colors cursor-pointer ${iconBtnClass}`}
                  title="次の文字へ移動"
                  aria-label="次の文字へ移動"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
              {onSelectNextUncompletedGlyph && (
                <button
                  type="button"
                  onClick={onSelectNextUncompletedGlyph}
                  className={`h-6 px-1.5 flex items-center justify-center rounded text-[10px] font-semibold transition-colors cursor-pointer ${iconBtnClass}`}
                  title="次の未作成グリフへ移動"
                  aria-label="次の未作成グリフへ移動"
                >
                  <SkipForward className="w-3 h-3" />
                </button>
              )}
              <div className="h-3.5 w-[1px] bg-stone-300 dark:bg-emerald-800/80 mx-0.5" />
            </div>
          )}

          <span className="font-mono text-[10px] tabular-nums opacity-80 shrink-0">
            {isDetailedUi ? `${contours?.length ?? 0}パス / ${totalNodes}頂点` : `${contours?.length ?? 0}パス`}
          </span>

          {isDetailedUi && (advanceWidth !== undefined || lsb !== undefined || detailedBBox) && (
            <span
              className="hidden md:inline-flex items-center gap-1.5 font-mono text-[10px] tabular-nums px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/25 shrink-0"
              title="詳細メトリクス (送り幅 / LSB / RSB / バウンディングボックス)"
            >
              {advanceWidth !== undefined && <span>幅:{advanceWidth}</span>}
              {lsb !== undefined && <span>LSB:{detailedBBox ? Math.round(detailedBBox.minX) : lsb}</span>}
              {advanceWidth !== undefined && detailedBBox && (
                <span>RSB:{Math.round(advanceWidth - detailedBBox.maxX)}</span>
              )}
              {detailedBBox && (
                <span>
                  {Math.round(detailedBBox.width)}×{Math.round(detailedBBox.height)}
                </span>
              )}
            </span>
          )}

          {completedGlyphCount !== undefined && (
            <span
              className="hidden lg:inline font-mono text-[10px] tabular-nums opacity-75 shrink-0 px-1 py-0.5 rounded bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
              title="作成済み文字数"
            >
              作成{completedGlyphCount}字
            </span>
          )}

          {isGlyphLocked && (
            <span
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/40 text-[10px] font-bold shrink-0"
              title="この文字はロック中のため編集できません"
            >
              <Lock className="w-2.5 h-2.5" />
              <span>ロック</span>
            </span>
          )}
        </div>

        {/* Center: Active Tool, Cursor Coordinates, Contextual Actions & Hints */}
        <div
          className={`flex-1 ${
            hasContextualCenterActions ? 'min-w-fit shrink-0' : 'min-w-[180px]'
          } flex items-center gap-2 overflow-x-auto no-scrollbar`}
        >
          <div className="h-3.5 w-[1px] bg-stone-300 dark:bg-emerald-800/80 shrink-0" />

          <div className="flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
            <span>{TOOL_LABELS[toolMode] || toolMode}</span>
            {isSpacePressed && (
              <span className="text-[10px] font-normal text-emerald-500">(Space)</span>
            )}
          </div>

          <StatusHoverCoordinates />

          {/* Ruler quick actions */}
          {rulerMeasurement ? (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDrawRulerAsStroke?.();
                }}
                disabled={isGlyphLocked}
                className={`h-5 px-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold flex items-center gap-1 transition-colors ${
                  isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
                }`}
                title="定規で測ったラインを直線ストロークとして作成 (Enter)"
              >
                <PenTool className="w-2.5 h-2.5" />
                <span>直線化 (Enter)</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleConvertRulerToGuideline?.();
                }}
                className="h-5 px-1.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-bold flex items-center gap-1 transition-colors"
                title="定規の位置にガイド線を作成"
              >
                <Ruler className="w-2.5 h-2.5" />
                <span>ガイド線</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setRulerMeasurement?.(null);
                }}
                title="定規計測をクリア"
                aria-label="定規計測をクリア"
                className="h-5 px-1.5 rounded bg-stone-200 hover:bg-stone-300 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 text-[10px] font-bold flex items-center gap-0.5 transition-colors"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          ) : toolMode === 'node' && selectedNodeCount > 0 ? (
            <div className="flex items-center gap-1 shrink-0">
              <Crosshair className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              {selectedNodeCount > 1 && (
                <span className="font-mono text-[10px] tabular-nums font-bold text-emerald-700 dark:text-emerald-300">
                  {selectedNodeCount}点選択
                </span>
              )}
              <button
                type="button"
                disabled={isGlyphLocked}
                onClick={() =>
                  handleToggleNodeType?.(
                    selectedNodeCount > 1 ? undefined : selectedContourId || undefined,
                    selectedNodeCount > 1 ? undefined : selectedNodeId || undefined
                  )
                }
                className={`h-5 px-1.5 rounded text-[10px] bg-sky-100 hover:bg-sky-200 dark:bg-sky-950 dark:hover:bg-sky-900 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-700 font-bold transition-colors ${
                  isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
                }`}
                title="角 ⇄ スムーズ曲線を切替"
              >
                角⇄曲線
              </button>
              <button
                type="button"
                disabled={isGlyphLocked}
                onClick={() => handleDeleteSelectedNode?.()}
                className={`h-5 px-1.5 rounded text-[10px] bg-rose-100 hover:bg-rose-200 dark:bg-rose-950 dark:hover:bg-rose-900 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-700 font-bold flex items-center gap-0.5 transition-colors ${
                  isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
                }`}
                title="選択頂点を削除 (Delete)"
              >
                <Trash2 className="w-2.5 h-2.5" />
                <span>削除</span>
              </button>
            </div>
          ) : hasActivePenNodes ? (
            <div className="flex items-center gap-1 shrink-0">
              <span className="font-mono text-[10px] tabular-nums font-bold text-emerald-700 dark:text-emerald-300 px-1 py-0.5 rounded bg-emerald-500/15">
                {activePenNodeCount}点
              </span>
              {handleUndoPenNode && (
                <button
                  type="button"
                  onClick={handleUndoPenNode}
                  className="h-5 px-1.5 rounded bg-stone-200 hover:bg-stone-300 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 text-[10px] font-bold flex items-center gap-0.5 cursor-pointer"
                  title="直前の1点を削除 (Backspace / Delete)"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>1点戻す</span>
                </button>
              )}
              {handleFinishPenContour && (
                <button
                  type="button"
                  disabled={isGlyphLocked || activePenNodeCount < 2}
                  onClick={() => handleFinishPenContour(false)}
                  className="h-5 px-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  title={isGlyphLocked ? '編集ロック中です' : `現在の開いたパスを太さ ${penStrokeWidth}px の線として確定`}
                >
                  線確定
                </button>
              )}
              {handleFinishPenContour && activePenNodeCount >= 3 && (
                <button
                  type="button"
                  disabled={isGlyphLocked}
                  onClick={() => handleFinishPenContour(true)}
                  className={`h-5 px-1.5 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-[10px] font-bold flex items-center gap-0.5 ${
                    isGlyphLocked ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                  title={isGlyphLocked ? '編集ロック中です' : '始点につないで閉じた塗り輪郭として確定'}
                >
                  <CornerDownLeft className="w-2.5 h-2.5" />
                  <span>閉じ確定</span>
                </button>
              )}
              {handleResetPenContour && (
                <button
                  type="button"
                  onClick={handleResetPenContour}
                  className="h-5 px-1.5 rounded hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 text-[10px] font-bold flex items-center gap-0.5 cursor-pointer"
                  title="現在描いているパスを破棄 (Escape)"
                >
                  <X className="w-2.5 h-2.5" />
                  <span>破棄</span>
                </button>
              )}
            </div>
          ) : toolMode === 'trace_adjust' ? (
            <div className="flex items-center gap-1 text-[10px] font-bold text-blue-600 dark:text-blue-400 shrink-0">
              <Move className="w-3 h-3" />
              <span>ドラッグして下絵位置を移動</span>
            </div>
          ) : (
            <div className="hidden xl:flex items-center text-[10px] opacity-65 truncate">
              {toolMode === 'ruler' && 'ドラッグ計測 (Shift: 15° / Enter: 直線化)'}
              {toolMode === 'select' && '輪郭選択 (ドラッグ移動 / Shift: 複数選択)'}
              {toolMode === 'node' && '頂点ドラッグ / 線上クリックで追加 / Alt: ハンドル対称解除 / C: 角・曲線切替'}
              {toolMode === 'pen' && 'クリック: 頂点 / ドラッグ: ハンドル / 始点: 閉じる'}
              {toolMode === 'brush' && 'ドラッグ描画 (Shift: 水平垂直直線)'}
              {toolMode === 'eraser' && 'ドラッグ消去'}
              {toolMode === 'fill' && '閉じた白い隙間・穴をクリックで塗りつぶし'}
              {toolMode === 'hand' && 'ドラッグで表示領域を移動 (Space+ドラッグ)'}
              {isShapeTool && 'ドラッグ作成 (Shift: 正比率 / Alt: 中心基準)'}
            </div>
          )}
        </div>

        {/* Right: Palm Rejection, Snap/Grid/Outline, Trace, Compare, Zen, Zoom, Guide Legend (rightmost) */}
        <div className="flex items-center gap-1 shrink-0 overflow-visible">
          {/* Palm Rejection */}
          <button
            type="button"
            aria-pressed={palmRejectionMode !== 'off'}
            onClick={() => {
              const nextMode =
                palmRejectionMode === 'auto'
                  ? 'strict_pen_only'
                  : palmRejectionMode === 'strict_pen_only'
                  ? 'off'
                  : 'auto';
              handleSetPalmRejectionMode(nextMode);
              showCanvasToast(
                `パームリジェクション: ${
                  nextMode === 'auto'
                    ? '自動検知'
                    : nextMode === 'strict_pen_only'
                    ? 'ペン専用'
                    : 'OFF'
                }`
              );
            }}
            className={`inline-flex h-6 px-1.5 rounded text-[10px] font-bold items-center gap-1 border transition-colors ${
              palmRejectionMode === 'strict_pen_only'
                ? isLight
                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                  : 'bg-amber-950/80 text-amber-300 border-amber-700'
                : palmRejectionMode === 'auto'
                ? isLight
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-[var(--fcs-surface-card)] text-emerald-300 border-emerald-700'
                : isLight
                ? 'bg-stone-100 text-stone-500 border-stone-300'
                : 'bg-stone-900 text-stone-500 border-stone-800'
            }`}
            title="パームリジェクション切替"
          >
            {palmRejectionMode === 'strict_pen_only' ? (
              <ShieldCheck className="w-3 h-3 text-amber-600 dark:text-amber-400" />
            ) : (
              <Shield className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            )}
            <span className="hidden md:inline">
              {palmRejectionMode === 'strict_pen_only'
                ? 'ペン専用'
                : palmRejectionMode === 'auto'
                ? 'パーム検知'
                : 'タッチ可'}
            </span>
          </button>

          {/* Stylus Active Indicator */}
          {isStylusActive && (
            <div
              className={`flex h-6 px-1.5 rounded text-[10px] font-bold items-center gap-1 border ${
                isLight
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  : 'bg-[var(--fcs-surface-card)] text-emerald-300 border-emerald-700'
              }`}
              title="Apple Pencil / スタイラス入力検知中"
            >
              <span className="hidden md:inline">Pencil</span>
              {liveStylusPressure !== null && (
                <span className="font-mono tabular-nums text-[9.5px] bg-emerald-200/60 dark:bg-emerald-900/60 px-1 rounded">
                  {liveStylusPressure}%
                </span>
              )}
              {onChangePressureSensitivity && (
                <div className="flex items-center gap-0.5 border-l border-emerald-300/60 dark:border-emerald-700/60 pl-1">
                  {(['high', 'normal', 'low', 'off'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => onChangePressureSensitivity(s)}
                      className={`px-1 text-[9px] rounded font-medium ${
                        pressureSensitivity === s
                          ? isLight
                            ? 'bg-emerald-700 text-white font-bold'
                            : 'bg-emerald-400 text-stone-950 font-bold'
                          : 'opacity-60 hover:opacity-100'
                      }`}
                    >
                      {s === 'high' ? '高' : s === 'normal' ? '標' : s === 'low' ? '弱' : '切'}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Snap Toggle */}
          {gridSettings && onChangeGridSettings && (
            <button
              type="button"
              aria-pressed={Boolean(gridSettings.snapToGrid)}
              onClick={() => {
                const next = !gridSettings.snapToGrid;
                onChangeGridSettings((prev) => ({ ...prev, snapToGrid: next }));
                showCanvasToast(next ? 'グリッド吸着: ON' : 'グリッド吸着: OFF');
              }}
              title={`グリッドに吸着: ${gridSettings.snapToGrid ? 'ON' : 'OFF'}`}
              className={`h-6 w-6 flex items-center justify-center rounded transition-colors cursor-pointer ${
                gridSettings.snapToGrid ? 'bg-emerald-600 text-white' : iconBtnClass
              }`}
            >
              <Magnet className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Grid / Guides Sheet Trigger */}
          {gridSettings && (onOpenGuidesSheet || onChangeGridSettings) && (
            <button
              type="button"
              {...(onOpenGuidesSheet ? {} : { 'aria-pressed': Boolean(gridSettings.showGrid) })}
              onClick={() => {
                if (onOpenGuidesSheet) {
                  onOpenGuidesSheet();
                } else if (onChangeGridSettings) {
                  onChangeGridSettings((prev) => ({ ...prev, showGrid: !prev.showGrid }));
                }
              }}
              title={onOpenGuidesSheet ? 'グリッド・ガイド線設定を開く' : 'グリッド表示切替'}
              aria-label={onOpenGuidesSheet ? 'グリッド・ガイド線設定を開く' : 'グリッド表示切替'}
              className={`h-6 w-6 flex items-center justify-center rounded transition-colors cursor-pointer ${
                gridSettings.showGrid ? 'text-emerald-700 dark:text-emerald-300 ' + iconBtnClass : iconBtnClass + ' opacity-60'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Outline Mode Quick Toggle */}
          <button
            type="button"
            aria-pressed={isOutlineMode}
            onClick={() => {
              const next = !isOutlineMode;
              setOutlineOnly(next);
              showCanvasToast(next ? '輪郭モードを有効にしました' : '塗りつぶし表示モードに戻しました');
            }}
            title={`輪郭表示: ${isOutlineMode ? 'ON' : 'OFF'}`}
            className={`h-6 w-6 flex items-center justify-center rounded transition-colors cursor-pointer ${
              isOutlineMode ? 'bg-sky-600 text-white' : iconBtnClass
            }`}
          >
            <Square className="w-3.5 h-3.5" />
          </button>

          {/* Trace Opacity / Reset */}
          {traceSettings.enabled && onChangeTraceSettings && (
            <button
              type="button"
              onClick={() =>
                onChangeTraceSettings((s) => {
                  if (s.opacity > 0.1) {
                    lastTraceOpacityRef.current = s.opacity;
                    return { ...s, opacity: 0.05 };
                  }
                  return { ...s, opacity: lastTraceOpacityRef.current || 0.18 };
                })
              }
              title="下絵の濃淡を切り替え"
              aria-label="下絵の濃淡を切り替え"
              className={`h-6 w-6 flex items-center justify-center rounded transition-colors ${iconBtnClass}`}
            >
              {traceSettings.opacity > 0.1 ? (
                <Eye className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 opacity-60" />
              )}
            </button>
          )}
          {traceSettings.enabled &&
            (traceSettings.offsetX !== 0 || traceSettings.offsetY !== 0 || Boolean(traceSettings.rotation)) &&
            onChangeTraceSettings && (
              <button
                type="button"
                onClick={handleResetTracePosition}
                title="下絵位置を中央にリセット"
                className="h-6 px-1.5 rounded text-[10px] font-bold flex items-center justify-center gap-0.5 bg-amber-500 hover:bg-amber-400 text-stone-950 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span className="hidden xl:inline">下絵戻す</span>
              </button>
            )}

          {/* Glyph Compare */}
          {(onOpenGlyphCompareModal || overlaySettings?.enabled) && (
            overlaySettings?.enabled ? (
              <div className="inline-flex h-6 items-center rounded bg-sky-600 text-white overflow-hidden shrink-0">
                <button
                  type="button"
                  aria-pressed={true}
                  onClick={onOpenGlyphCompareModal}
                  title={`グリフ重ね合わせ比較: ON (${formatOverlayReferenceLabel(overlaySettings)}${!isCompareReferenceDrawn ? '・未作成' : ''}) — クリックで設定を開く`}
                  className="h-6 px-1.5 hover:bg-sky-700 transition-colors flex items-center justify-center gap-1 text-[10.5px] font-bold cursor-pointer"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                  <span className="max-w-[72px] truncate">
                    比較:{formatOverlayReferenceLabel(overlaySettings)}
                    {!isCompareReferenceDrawn ? '(未)' : ''}
                  </span>
                </button>
                {onDisableGlyphCompare && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDisableGlyphCompare();
                    }}
                    title="重ね合わせ比較をOFFにする"
                    aria-label="重ね合わせ比較をOFFにする"
                    className="h-6 px-1 hover:bg-sky-700 border-l border-sky-400/50 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            ) : onOpenGlyphCompareModal ? (
              <button
                type="button"
                aria-pressed={false}
                onClick={onOpenGlyphCompareModal}
                title="グリフ重ね合わせ比較: OFF"
                className={`h-6 px-1.5 rounded transition-colors flex items-center justify-center gap-1 text-[10.5px] font-bold cursor-pointer ${iconBtnClass}`}
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
              </button>
            ) : null
          )}

          {/* Zen Mode */}
          {onToggleZenMode && (
            <button
              type="button"
              aria-pressed={Boolean(isZenMode)}
              onClick={onToggleZenMode}
              title={`全面表示 (Fキー): ${isZenMode ? 'ON' : 'OFF'}`}
              className={`h-6 w-6 flex items-center justify-center rounded transition-colors ${
                isZenMode
                  ? isLight
                    ? 'bg-amber-400 text-emerald-950'
                    : 'bg-emerald-500 text-stone-950'
                  : iconBtnClass
              }`}
            >
              {isZenMode ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
            </button>
          )}

          <div className="h-3.5 w-[1px] bg-stone-300 dark:bg-emerald-800/80 mx-0.5" />

          {/* Zoom Controls */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => handleZoomStep(1 / zoomStepFactor)}
              title="縮小 [-]"
              className={`h-6 w-6 flex items-center justify-center rounded transition-colors ${iconBtnClass}`}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => resetView('100%')}
              title="等倍 100% [1]"
              className={`h-6 px-1.5 rounded font-mono tabular-nums text-[10.5px] font-bold transition-colors ${iconBtnClass}`}
            >
              <StatusZoomPercent zoom={zoom} />
            </button>
            <button
              type="button"
              onClick={() => handleZoomStep(zoomStepFactor)}
              title="拡大 [+]"
              className={`h-6 w-6 flex items-center justify-center rounded transition-colors ${iconBtnClass}`}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => resetView('fit')}
              title="全体フィット [0]"
              className={`h-6 w-6 flex items-center justify-center rounded transition-colors ${iconBtnClass}`}
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => resetView('width')}
              title="幅基準で拡大 [W]"
              className={`hidden md:inline-flex h-6 px-1.5 items-center rounded text-[10px] font-bold whitespace-nowrap transition-colors ${iconBtnClass}`}
            >
              幅基準
            </button>
          </div>

          {/* Guide Legend Popover Button (anchored rightmost) */}
          <button
            type="button"
            data-guide-assist-toggle="true"
            aria-pressed={showGuideAssist}
            onClick={() => handleToggleGuideAssist(!showGuideAssist)}
            title="作図基準ガイド（凡例）を表示"
            className={`h-6 px-1.5 rounded border text-[10.5px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              showGuideAssist
                ? 'bg-emerald-600 text-white border-emerald-600'
                : isLight
                ? 'bg-white hover:bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-[var(--fcs-surface-card)] hover:bg-emerald-900 border-emerald-800 text-emerald-300'
            }`}
          >
            <HelpCircle className="w-3 h-3" />
            <span className="hidden md:inline">凡例</span>
          </button>
        </div>
      </div>

      {/* ==================== MOBILE DOCKED STATUS BAR ==================== */}
      <div className="flex sm:hidden items-center justify-between w-full min-w-0 gap-1">
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setIsMobileAuxMenuOpen(true)}
            className={`h-8 px-2.5 rounded text-[11px] font-bold flex items-center gap-1 border shrink-0 ${
              isLight
                ? 'bg-white border-emerald-200 text-emerald-800'
                : 'bg-[var(--fcs-surface-card)] border-emerald-800 text-emerald-300'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>補助</span>
          </button>

          {rulerMeasurement ? (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDrawRulerAsStroke?.();
                }}
                disabled={isGlyphLocked}
                className={`h-8 px-2 rounded bg-emerald-600 text-white text-[10.5px] font-bold flex items-center gap-0.5 ${
                  isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
                }`}
                title="定規を直線として作成"
              >
                <PenTool className="w-3 h-3" />
                <span>直線</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleConvertRulerToGuideline?.();
                }}
                className="h-8 px-2 rounded bg-sky-600 text-white text-[10.5px] font-bold flex items-center gap-0.5"
                title="ガイド線を作成"
              >
                <Ruler className="w-3 h-3" />
                <span>ガイド</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setRulerMeasurement?.(null);
                }}
                className="h-8 w-8 rounded bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300 flex items-center justify-center"
                title="定規計測をクリア"
                aria-label="定規計測をクリア"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : toolMode === 'node' && selectedNodeCount > 0 ? (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={isGlyphLocked}
                onClick={() =>
                  handleToggleNodeType?.(
                    selectedNodeCount > 1 ? undefined : selectedContourId || undefined,
                    selectedNodeCount > 1 ? undefined : selectedNodeId || undefined
                  )
                }
                title="角 ⇄ スムーズ曲線を切替"
                aria-label="角と曲線を切り替え"
                className={`h-8 px-2 rounded text-[10.5px] bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-700 font-bold ${
                  isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
                }`}
              >
                角⇄曲
              </button>
              <button
                type="button"
                disabled={isGlyphLocked}
                onClick={() => handleDeleteSelectedNode?.()}
                title="選択頂点を削除"
                aria-label="選択頂点を削除"
                className={`h-8 px-2 rounded text-[10.5px] bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-700 font-bold flex items-center gap-0.5 ${
                  isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
                }`}
              >
                <Trash2 className="w-3 h-3" />
                <span>削除</span>
              </button>
            </div>
          ) : hasActivePenNodes ? (
            <div className="flex items-center gap-1 shrink-0">
              <span className="font-mono text-[10px] tabular-nums font-bold text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 rounded bg-emerald-500/15">
                {activePenNodeCount}点
              </span>
              {handleUndoPenNode && (
                <button
                  type="button"
                  onClick={handleUndoPenNode}
                  title="直前の1点を削除 (Backspace / Delete)"
                  className="h-8 px-2 rounded bg-stone-200 dark:bg-stone-800 text-stone-800 dark:text-stone-200 text-[10.5px] font-bold flex items-center gap-0.5"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>戻す</span>
                </button>
              )}
              {handleFinishPenContour && (
                <button
                  type="button"
                  disabled={isGlyphLocked || activePenNodeCount < 2}
                  onClick={() => handleFinishPenContour(false)}
                  title={isGlyphLocked ? '編集ロック中です' : `現在の開いたパスを太さ ${penStrokeWidth}px の線として確定`}
                  className="h-8 px-2 rounded bg-sky-600 text-white text-[10.5px] font-bold disabled:opacity-40"
                >
                  線確定
                </button>
              )}
              {handleFinishPenContour && activePenNodeCount >= 3 && (
                <button
                  type="button"
                  disabled={isGlyphLocked}
                  onClick={() => handleFinishPenContour(true)}
                  title={isGlyphLocked ? '編集ロック中です' : '始点につないで閉じた塗り輪郭として確定'}
                  className={`h-8 px-2 rounded bg-emerald-700 text-white text-[10.5px] font-bold ${
                    isGlyphLocked ? 'opacity-45 cursor-not-allowed' : ''
                  }`}
                >
                  閉じ確定
                </button>
              )}
              {handleResetPenContour && (
                <button
                  type="button"
                  onClick={handleResetPenContour}
                  title="現在描いているパスを破棄 (Escape)"
                  className="h-8 w-8 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 flex items-center justify-center"
                  aria-label="パス破棄"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : null}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => resetView('100%')}
            title="等倍表示 (100%)"
            aria-label="等倍表示 (100%)"
            className={`h-8 px-1.5 rounded font-mono tabular-nums text-[10.5px] font-bold ${iconBtnClass}`}
          >
            <StatusZoomPercent zoom={zoom} />
          </button>
          <button
            type="button"
            onClick={() => resetView('fit')}
            className={`h-8 w-8 flex items-center justify-center rounded ${iconBtnClass}`}
            title="全体表示"
            aria-label="全体表示"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => resetView('width')}
            title="幅基準で拡大"
            aria-label="幅基準で拡大"
            className={`h-8 px-2 rounded text-[10.5px] font-bold ${iconBtnClass}`}
          >
            幅
          </button>
          <button
            type="button"
            data-guide-assist-toggle="true"
            aria-pressed={showGuideAssist}
            onClick={() => handleToggleGuideAssist(!showGuideAssist)}
            title="作図基準ガイド（凡例）を表示"
            className={`h-8 px-2 rounded border text-[10.5px] font-bold flex items-center gap-1 ${
              showGuideAssist
                ? 'bg-emerald-600 text-white border-emerald-600'
                : isLight
                ? 'bg-white border-emerald-200 text-emerald-800'
                : 'bg-[var(--fcs-surface-card)] border-emerald-800 text-emerald-300'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>凡例</span>
          </button>
        </div>
      </div>
    </div>
  );
});

const getLiveZoomOrNull = () => getLiveViewport()?.zoom ?? null;

const StatusZoomPercent: React.FC<{ zoom: number }> = React.memo(({ zoom }) => {
  const liveZoom = useSyncExternalStore(subscribeLiveZoom, getLiveZoomOrNull);
  const resolved = liveZoom !== null && Number.isFinite(liveZoom) && liveZoom > 0 ? liveZoom : zoom;
  return <>{Math.round(resolved * 100)}%</>;
});

const StatusHoverCoordinates: React.FC = React.memo(() => {
  const hoverCanvasPos = useHoverCanvasPos();
  const displayX = hoverCanvasPos ? Math.round(hoverCanvasPos.x) : null;
  const displayY = hoverCanvasPos ? Math.round(hoverCanvasPos.y) : null;
  return (
    <div className="font-mono text-[10.5px] tabular-nums shrink-0 min-w-[96px]">
      {hoverCanvasPos ? (
        <span>
          X:<strong className="text-emerald-700 dark:text-emerald-300 ml-0.5">{displayX}</strong>{' '}
          Y:<strong className="text-emerald-700 dark:text-emerald-300 ml-0.5">{displayY}</strong>
        </span>
      ) : (
        <span className="opacity-45">X: --- Y: ---</span>
      )}
    </div>
  );
});
