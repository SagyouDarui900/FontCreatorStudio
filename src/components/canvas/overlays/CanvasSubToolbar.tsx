import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Lock,
  Unlock,
  ChevronUp,
  X,
} from 'lucide-react';
import { ToolMode } from '../../../types';
import {
  CanvasSubToolbarProps,
  ViewControlsSubToolbar,
  BrushSubToolbar,
  PenSubToolbar,
  EraserSubToolbar,
  FillSubToolbar,
  RulerSubToolbar,
  NodeAndShapeSubToolbar,
  SelectionSubToolbar,
} from '../subtoolbars';

export type { CanvasSubToolbarProps };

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

export const CanvasSubToolbar: React.FC<CanvasSubToolbarProps> = React.memo(({
  isMobileFocusMode,
  showSubToolbar,
  handleToggleSubToolbar,
  themeClasses,
  isLight,
  onSelectPrevGlyph,
  onSelectNextGlyph,
  activeChar,
  selectedUnicode,
  onGenerateDakutenTarget,
  onDuplicateAsSmallKana,
  onOpenGlyphSynthesisModal,
  showCanvasToast,
  showNodes,
  setShowNodes,
  isOutlineMode,
  setOutlineOnly,
  toolMode,
  setShowMobileBrushSheet,
  setShowMobileGuidesSheet,
  brushStyle,
  brushWidth,
  onChangeBrushStyle,
  onChangeBrushWidth,
  onOpenPenPresetsModal,
  pressureSensitivity,
  onChangePressureSensitivity,
  brushStraightMode,
  setBrushStraightMode,
  autoSmoothBrush,
  setAutoSmoothBrush,
  smoothStrength,
  setSmoothStrength,
  handleStraightenWobblySelected,
  penMode,
  setPenMode,
  spiroPointType,
  setSpiroPointType,
  penStrokeWidth,
  handleSetPenStrokeWidth,
  penCapStyle,
  handleSetPenCapStyle,
  activePenContour,
  handleFinishPenContour,
  handleUndoPenNode,
  handleResetPenContour,
  showTouchLoupe = true,
  handleToggleTouchLoupe,
  eraserMode,
  setEraserMode,
  eraserStraightMode = false,
  setEraserStraightMode,
  eraserSize,
  setEraserSize,
  fillMode = 'merge',
  setFillMode,
  isShapeTool,
  rulerMeasurement,
  handleDrawRulerAsStroke,
  handleConvertRulerToGuideline,
  setRulerMeasurement,
  customGuidelines,
  lockGuidelines,
  setLockGuidelines,
  contours,
  handleClearAll,
  selectedContourIds,
  selectedContourId,
  setSelectedContourIds,
  setSelectedContourId,
  selectedNodeId,
  selectedNodeIds = [],
  setSelectedNodeId,
  setSelectedHandleType,
  handleRotateSelected,
  handleFlipHSelected,
  handleFlipVSelected,
  handleMergeSelectedContours,
  handleDuplicateSelected,
  handleDeleteSelected,
  handleSmoothStrokeSelected,
  handleExpandStrokeSelected,
  handleSubtractSelectedContours,
  handleIntersectSelectedContours,
  handleExcludeSelectedContours,
  handleSlantSelected,
  handleReverseWindingSelected,
  handleConvertToSmoothSelected,
  handleConvertToCornersSelected,
  handleToggleNodeType,
  handleAddNodeToSelected,
  handleDeleteSelectedNode,
  handleCycleSpiroPointType,
  selectedSpiroPointType,
  onOpenSimplifyPreview,
  draftLayersCount,
  showDraftLayersDrawer,
  onToggleDraftLayersDrawer,
  anchorsCount,
  showAnchors,
  onToggleAnchors,
  onQuickAddAnchor,
  showCentroid,
  onToggleCentroid,
  handleRegisterSelectedAsCustomPart,
  isGlyphLocked = false,
  handleClearAllGuidelines,
  isGuideEraserActive,
  setIsGuideEraserActive,
  nodeStyle,
  setNodeStyle,
  smoothPreserveCorners,
  isShiftLockRatio,
  setIsShiftLockRatio,
  isAltFromCenter,
  setIsAltFromCenter,
  shapeParams,
  setShapeParams,
  handleAlignSelected,
  handleDistributeSelected,
}) => {
  const subToolbarRef = useRef<HTMLDivElement>(null);
  const [subToolbarCanScrollLeft, setSubToolbarCanScrollLeft] = useState(false);
  const [subToolbarCanScrollRight, setSubToolbarCanScrollRight] = useState(false);

  const checkSubToolbarScroll = useCallback(() => {
    const el = subToolbarRef.current;
    if (!el) return;
    setSubToolbarCanScrollLeft(el.scrollLeft > 6);
    setSubToolbarCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 6);
  }, []);

  const handleSubToolbarScrollLeft = useCallback(() => {
    if (subToolbarRef.current) {
      subToolbarRef.current.scrollBy({ left: -260, behavior: 'smooth' });
    }
  }, []);

  const handleSubToolbarScrollRight = useCallback(() => {
    if (subToolbarRef.current) {
      subToolbarRef.current.scrollBy({ left: 260, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    const el = subToolbarRef.current;
    if (!el || !showSubToolbar || isMobileFocusMode) return;

    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth > el.clientWidth) {
        if (!e.ctrlKey && !e.metaKey) {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
            e.preventDefault();
            let delta = e.deltaY;
            if (e.deltaMode === 1) delta *= 33;
            else if (e.deltaMode === 2) delta *= 400;
            el.scrollLeft += delta;
            checkSubToolbarScroll();
          }
        }
      }
    };

    let isDown = false;
    let startX = 0;
    let scrollStart = 0;

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('button, input, select, textarea, a, label, [role="button"], [role="slider"]')) {
        return;
      }
      isDown = true;
      startX = e.pageX - el.offsetLeft;
      scrollStart = el.scrollLeft;
      el.style.cursor = 'grab';
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDown) return;
      e.preventDefault();
      const x = e.pageX - el.offsetLeft;
      const walk = (x - startX) * 1.3;
      el.scrollLeft = scrollStart - walk;
      el.style.cursor = 'grabbing';
      checkSubToolbarScroll();
    };

    const onMouseUp = () => {
      if (isDown) {
        isDown = false;
        if (el) el.style.cursor = '';
      }
    };

    const onScroll = () => {
      checkSubToolbarScroll();
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    el.addEventListener('scroll', onScroll, { passive: true });

    let rafId: number | null = null;
    const scheduleScrollCheck = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        checkSubToolbarScroll();
      });
    };

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scheduleScrollCheck);
      ro.observe(el);
      Array.from(el.children).forEach((child) => ro!.observe(child));
    }

    let mo: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(() => {
        if (ro) {
          Array.from(el.children).forEach((child) => ro!.observe(child));
        }
        scheduleScrollCheck();
      });
      mo.observe(el, { childList: true, subtree: true });
    }

    checkSubToolbarScroll();

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      el.removeEventListener('scroll', onScroll);
      if (ro) ro.disconnect();
      if (mo) mo.disconnect();
    };
  }, [showSubToolbar, isMobileFocusMode, toolMode, activeChar, checkSubToolbarScroll]);

  if (isMobileFocusMode || !showSubToolbar) {
    return null;
  }

  const activeSubChip =
    toolMode === 'pen'
      ? penMode === 'corner'
        ? '直線'
        : penMode === 'spiro'
        ? 'Spiro'
        : '曲線'
      : toolMode === 'eraser'
      ? eraserMode === 'cut'
        ? '削り'
        : eraserMode === 'node'
        ? '頂点'
        : '標準'
      : toolMode === 'fill'
      ? fillMode === 'separate'
        ? '新規'
        : '結合'
      : toolMode === 'brush' && brushStraightMode
      ? '直線'
      : toolMode === 'ruler' && isGuideEraserActive
      ? '消去'
      : null;

  return (
    <div
      className={`h-9 border-b flex items-center gap-1 px-1.5 sm:px-2 shrink-0 z-20 select-none ${themeClasses.subtoolbarBg}`}
    >
      {/* Left Fixed Zone: Active Tool Badge & Sub-Mode Chip */}
      <div className="shrink-0 flex items-center gap-1 pr-1.5 border-r border-stone-200 dark:border-stone-700">
        <span className="px-1.5 py-0.5 rounded bg-emerald-600/15 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold whitespace-nowrap">
          {TOOL_LABELS[toolMode] || toolMode}
        </span>
        {activeSubChip && (
          <span className="px-1 py-0.5 rounded bg-stone-200/80 dark:bg-stone-800 text-stone-700 dark:text-stone-300 text-[10px] font-semibold whitespace-nowrap">
            {activeSubChip}
          </span>
        )}
      </div>

      {/* Fixed Left Scroll Jump Button (always rendered in fixed slot) */}
      <button
        type="button"
        onClick={handleSubToolbarScrollLeft}
        disabled={!subToolbarCanScrollLeft}
        className="shrink-0 flex items-center justify-center w-6 h-7 rounded bg-stone-200/95 dark:bg-stone-800/95 hover:bg-emerald-100 dark:hover:bg-emerald-950/80 text-stone-700 dark:text-emerald-300 border border-stone-300/80 dark:border-stone-700/80 cursor-pointer disabled:opacity-30 disabled:cursor-default"
        title="ツールバーを左へスクロール"
        aria-label="ツールバーを左へスクロール"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
      </button>

      {/* Scrollable Center Track */}
      <div
        ref={subToolbarRef}
        className="flex-1 min-w-0 flex items-center justify-between gap-2 overflow-x-auto touch-scroll-x no-scrollbar"
      >
        {/* Left: Quick Character Switcher & Context Tool Settings */}
        <div className="flex items-center space-x-1.5 shrink-0">
          <ViewControlsSubToolbar
            onSelectPrevGlyph={onSelectPrevGlyph}
            onSelectNextGlyph={onSelectNextGlyph}
            activeChar={activeChar}
            selectedUnicode={selectedUnicode}
            hasContours={contours.length > 0}
            onGenerateDakutenTarget={onGenerateDakutenTarget}
            onDuplicateAsSmallKana={onDuplicateAsSmallKana}
            onOpenGlyphSynthesisModal={onOpenGlyphSynthesisModal}
            showCanvasToast={showCanvasToast}
            showNodes={showNodes}
            setShowNodes={setShowNodes}
            isOutlineMode={isOutlineMode}
            setOutlineOnly={setOutlineOnly}
            isLight={isLight}
            draftLayersCount={draftLayersCount}
            showDraftLayersDrawer={showDraftLayersDrawer}
            onToggleDraftLayersDrawer={onToggleDraftLayersDrawer}
            anchorsCount={anchorsCount}
            showAnchors={showAnchors}
            onToggleAnchors={onToggleAnchors}
            onQuickAddAnchor={onQuickAddAnchor}
            showCentroid={showCentroid}
            onToggleCentroid={onToggleCentroid}
            isGlyphLocked={isGlyphLocked}
          />

          {/* Brush Tool Options */}
          {toolMode === 'brush' && (
            <BrushSubToolbar
              brushStyle={brushStyle}
              onChangeBrushStyle={onChangeBrushStyle}
              brushWidth={brushWidth}
              onChangeBrushWidth={onChangeBrushWidth}
              onOpenPenPresetsModal={onOpenPenPresetsModal}
              pressureSensitivity={pressureSensitivity}
              onChangePressureSensitivity={onChangePressureSensitivity}
              setShowMobileBrushSheet={setShowMobileBrushSheet}
              brushStraightMode={brushStraightMode}
              setBrushStraightMode={setBrushStraightMode}
              autoSmoothBrush={autoSmoothBrush}
              setAutoSmoothBrush={setAutoSmoothBrush}
              smoothStrength={smoothStrength}
              setSmoothStrength={setSmoothStrength}
              handleStraightenWobblySelected={handleStraightenWobblySelected}
              showCanvasToast={showCanvasToast}
              isLight={isLight}
              isGlyphLocked={isGlyphLocked}
              hasContours={contours.length > 0}
              hasSelection={selectedContourIds.length > 0}
            />
          )}

          {/* Pen Tool options */}
          {toolMode === 'pen' && (
            <PenSubToolbar
              penMode={penMode}
              setPenMode={setPenMode}
              spiroPointType={spiroPointType}
              setSpiroPointType={setSpiroPointType}
              penStrokeWidth={penStrokeWidth}
              handleSetPenStrokeWidth={handleSetPenStrokeWidth}
              penCapStyle={penCapStyle}
              handleSetPenCapStyle={handleSetPenCapStyle}
              onOpenPenPresetsModal={onOpenPenPresetsModal}
              activePenContour={activePenContour}
              handleFinishPenContour={handleFinishPenContour}
              handleUndoPenNode={handleUndoPenNode}
              handleResetPenContour={handleResetPenContour}
              showTouchLoupe={showTouchLoupe}
              handleToggleTouchLoupe={handleToggleTouchLoupe}
              isGlyphLocked={isGlyphLocked}
            />
          )}

          {/* Eraser Tool Options */}
          {toolMode === 'eraser' && (
            <EraserSubToolbar
              eraserMode={eraserMode}
              setEraserMode={setEraserMode}
              eraserStraightMode={eraserStraightMode}
              setEraserStraightMode={setEraserStraightMode}
              eraserSize={eraserSize}
              setEraserSize={setEraserSize}
              handleClearAll={handleClearAll}
              showCanvasToast={showCanvasToast}
            />
          )}

          {/* Fill Tool Options */}
          {toolMode === 'fill' && setFillMode && (
            <FillSubToolbar
              fillMode={fillMode}
              setFillMode={setFillMode}
              showCanvasToast={showCanvasToast}
            />
          )}

          {/* Ruler / Dimension Measurement Options */}
          {toolMode === 'ruler' && (
            <RulerSubToolbar
              rulerMeasurement={rulerMeasurement}
              handleDrawRulerAsStroke={handleDrawRulerAsStroke}
              handleConvertRulerToGuideline={handleConvertRulerToGuideline}
              setRulerMeasurement={setRulerMeasurement}
              customGuidelines={customGuidelines}
              isGuideEraserActive={isGuideEraserActive}
              setIsGuideEraserActive={setIsGuideEraserActive}
              handleClearAllGuidelines={handleClearAllGuidelines}
              isGlyphLocked={isGlyphLocked}
            />
          )}

          {/* Node Tool & Shape Tool Options */}
          <NodeAndShapeSubToolbar
            toolMode={toolMode}
            nodeStyle={nodeStyle}
            setNodeStyle={setNodeStyle}
            selectedNodeId={selectedNodeId}
            selectedNodeIds={selectedNodeIds}
            selectedContourId={selectedContourId || selectedContourIds[0] || null}
            handleToggleNodeType={handleToggleNodeType}
            handleAddNodeToSelected={handleAddNodeToSelected}
            handleDeleteSelectedNode={handleDeleteSelectedNode}
            isGlyphLocked={isGlyphLocked}
            isShapeTool={isShapeTool}
            isShiftLockRatio={isShiftLockRatio}
            setIsShiftLockRatio={setIsShiftLockRatio}
            isAltFromCenter={isAltFromCenter}
            setIsAltFromCenter={setIsAltFromCenter}
            shapeParams={shapeParams}
            setShapeParams={setShapeParams}
            showCanvasToast={showCanvasToast}
            isLight={isLight}
            showTouchLoupe={showTouchLoupe}
            handleToggleTouchLoupe={handleToggleTouchLoupe}
            brushWidth={brushWidth}
            onChangeBrushWidth={onChangeBrushWidth}
            onOpenSimplifyPreview={onOpenSimplifyPreview}
            hasContours={contours.length > 0}
            selectedSpiroPointType={selectedSpiroPointType}
            handleCycleSpiroPointType={handleCycleSpiroPointType}
          />
        </div>

        {/* Center: Selected Part Actions / Quick Transform Strip */}
        <div className="flex items-center space-x-1 shrink-0 max-sm:hidden">
          <SelectionSubToolbar
            toolMode={toolMode}
            selectedContourIds={selectedContourIds}
            setSelectedContourIds={setSelectedContourIds}
            setSelectedContourId={setSelectedContourId}
            setSelectedNodeId={setSelectedNodeId}
            setSelectedHandleType={setSelectedHandleType}
            showCanvasToast={showCanvasToast}
            handleMergeSelectedContours={handleMergeSelectedContours}
            handleSubtractSelectedContours={handleSubtractSelectedContours}
            handleIntersectSelectedContours={handleIntersectSelectedContours}
            handleExcludeSelectedContours={handleExcludeSelectedContours}
            handleSmoothStrokeSelected={handleSmoothStrokeSelected}
            handleConvertToCornersSelected={handleConvertToCornersSelected}
            handleConvertToSmoothSelected={handleConvertToSmoothSelected}
            handleExpandStrokeSelected={handleExpandStrokeSelected}
            handleReverseWindingSelected={handleReverseWindingSelected}
            handleFlipHSelected={handleFlipHSelected}
            handleFlipVSelected={handleFlipVSelected}
            handleRotateSelected={handleRotateSelected}
            handleSlantSelected={handleSlantSelected}
            handleDuplicateSelected={handleDuplicateSelected}
            handleDeleteSelected={handleDeleteSelected}
            penStrokeWidth={penStrokeWidth}
            smoothStrength={smoothStrength}
            smoothPreserveCorners={smoothPreserveCorners}
            handleAlignSelected={handleAlignSelected}
            handleDistributeSelected={handleDistributeSelected}
            contours={contours}
            activeChar={activeChar}
            isGlyphLocked={isGlyphLocked}
            onRegisterSelectedAsCustomPart={handleRegisterSelectedAsCustomPart}
            onOpenSimplifyPreview={onOpenSimplifyPreview}
          />
        </div>
      </div>

      {/* Pinned Right Controls (outside scroll container) */}
      <div className="flex items-center space-x-1 shrink-0">
        <button
          type="button"
          onClick={handleSubToolbarScrollRight}
          disabled={!subToolbarCanScrollRight}
          className="shrink-0 flex items-center justify-center w-6 h-7 rounded bg-stone-200/95 dark:bg-stone-800/95 hover:bg-emerald-100 dark:hover:bg-emerald-950/80 text-stone-700 dark:text-emerald-300 border border-stone-300/80 dark:border-stone-700/80 cursor-pointer disabled:opacity-30 disabled:cursor-default"
          title="ツールバーを右へスクロール"
          aria-label="ツールバーを右へスクロール"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>

        {/* Custom Guidelines Lock & Clear */}
        {customGuidelines.length > 0 && (
          <>
            {setShowMobileGuidesSheet && (
              <button
                type="button"
                onClick={() => setShowMobileGuidesSheet(true)}
                className={`sm:hidden px-1.5 py-1 rounded border flex items-center space-x-1 text-[10px] font-bold cursor-pointer ${
                  lockGuidelines
                    ? isLight
                      ? 'bg-stone-100 border-stone-300 text-stone-600'
                      : 'bg-stone-800 border-stone-700 text-stone-300'
                    : 'bg-amber-100 dark:bg-amber-950 border-amber-400 text-amber-900 dark:text-amber-200'
                }`}
                title="カスタムガイド線の固定・消去設定"
              >
                {lockGuidelines ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                <span>ガイド({customGuidelines.length})</span>
              </button>
            )}
            <div className="hidden sm:flex items-center space-x-1 pl-1 border-l border-stone-200 dark:border-stone-700">
              <button
                type="button"
                onClick={() => {
                  const nextLocked = !lockGuidelines;
                  setLockGuidelines(nextLocked);
                  showCanvasToast(
                    nextLocked ? 'ガイド線をロックしました' : 'ガイド線のロックを解除しました (移動可能)'
                  );
                }}
                aria-pressed={lockGuidelines}
                className={`px-1.5 py-1 rounded border flex items-center space-x-1 text-xs font-bold cursor-pointer ${
                  lockGuidelines
                    ? isLight
                      ? 'bg-stone-100 border-stone-300 text-stone-600'
                      : 'bg-stone-800 border-stone-700 text-stone-300'
                    : 'bg-amber-100 dark:bg-amber-950 border-amber-400 text-amber-900 dark:text-amber-200'
                }`}
                title={
                  lockGuidelines
                    ? 'ガイド線ロック中 (クリックで移動可能に解除)'
                    : 'ガイド線移動可能 (クリックでロック)'
                }
              >
                {lockGuidelines ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                <span className="text-[10px]">{lockGuidelines ? 'ガイド固定' : '移動可能'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleClearAllGuidelines();
                }}
                className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950 text-stone-400 hover:text-rose-600 cursor-pointer"
                title="カスタムガイド線を全消去（確認あり）"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}

        {/* Collapse Subtoolbar button */}
        <button
          type="button"
          onClick={handleToggleSubToolbar}
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-stone-200 dark:hover:bg-[var(--fcs-surface-hover)] text-stone-400 hover:text-stone-700 dark:hover:text-emerald-300 cursor-pointer"
          title="サブツールバーを折りたたむ (作図キャンバスを広く使う)"
          aria-label="サブツールバーを折りたたむ"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
});

CanvasSubToolbar.displayName = 'CanvasSubToolbar';

export default CanvasSubToolbar;
