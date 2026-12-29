import React, { useMemo } from 'react';
import {
  GripVertical,
  PenTool,
  RotateCcw,
  CornerDownLeft,
  ChevronDown,
  Check,
  Trash2,
  CircleDot,
  Copy,
  FlipHorizontal,
  FlipVertical,
  Wand2,
  Undo2,
  Redo2,
  ZoomOut,
  ZoomIn,
} from 'lucide-react';
import { CustomPart, ToolMode, PathContour, FontProject, Point, NodeType } from '../../types';
import {
  contoursToSvgPath,
  getContoursBoundingBox,
  groupContoursForRendering,
  scaleContoursBetweenUpm,
} from '../../utils/path';
import { resolveBaselineY } from '../../utils/font/constants';
import { DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import {
  HIGH_CONTRAST_GRAB_CURSOR,
  HIGH_CONTRAST_GRABBING_CURSOR,
} from '../canvas/cursors';

const CanvasGrid = React.memo<{
  gridSize: number;
  isLight: boolean;
}>(({ gridSize, isLight }) => {
  const strokeColor = isLight ? '#c0d6cb' : '#223629';
  return (
    <g opacity={isLight ? 0.35 : 0.25} pointerEvents="none">
      <defs>
        <pattern
          id="radical-studio-grid-pattern"
          width={gridSize}
          height={gridSize}
          patternUnits="userSpaceOnUse"
        >
          <path
            d={`M ${gridSize} 0 L 0 0 0 ${gridSize}`}
            fill="none"
            stroke={strokeColor}
            strokeWidth={1}
          />
        </pattern>
      </defs>
      <rect
        x={0}
        y={0}
        width={1000}
        height={1000}
        fill="url(#radical-studio-grid-pattern)"
      />
    </g>
  );
});
CanvasGrid.displayName = 'CanvasGrid';

const CanvasNodesLayer = React.memo<{
  contours: PathContour[];
  selectedContourId: string | null;
  selectedNodeId: string | null;
  zoom: number;
}>(({ contours, selectedContourId, selectedNodeId, zoom }) => {
  const safeZoomSqrt = Math.sqrt(Math.max(0.3, zoom));
  const selectedNodeRadius = Math.max(2.8, Math.min(4.8, 3.8 / safeZoomSqrt));
  const activeNodeRadius = Math.max(1.8, Math.min(3.2, 2.4 / safeZoomSqrt));
  const inactiveNodeRadius = Math.max(1.2, Math.min(2.0, 1.6 / safeZoomSqrt));
  const handleRadius = Math.max(1.5, Math.min(2.8, 2.0 / safeZoomSqrt));
  const strokeW = Math.max(0.6, Math.min(1.2, 0.9 / safeZoomSqrt));
  const isSingleContour = contours.length === 1;

  const selectedContourBBox = useMemo(() => {
    if (!selectedContourId) return null;
    const sel = contours.find((c) => c.id === selectedContourId);
    if (!sel) return null;
    return getContoursBoundingBox([sel]);
  }, [contours, selectedContourId]);

  return (
    <>
      {contours.map((contour) => {
        const isContourSelected = selectedContourId === contour.id;
        const isContourActive = isContourSelected || isSingleContour;
        return (
          <g key={contour.id}>
            {isContourSelected && selectedContourBBox && (
              <g pointerEvents="none">
                <rect
                  x={selectedContourBBox.minX - 6}
                  y={selectedContourBBox.minY - 6}
                  width={selectedContourBBox.width + 12}
                  height={selectedContourBBox.height + 12}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth={Math.max(1, 1.5 / zoom)}
                  strokeDasharray="4 4"
                />
              </g>
            )}

            {contour.nodes.map((node) => {
              const isNodeSelected = selectedNodeId === node.id;
              const showHandles = isNodeSelected || isContourSelected;
              const nodeRadius = isNodeSelected
                ? selectedNodeRadius
                : isContourActive
                  ? activeNodeRadius
                  : inactiveNodeRadius;
              const nodeOpacity = isNodeSelected ? 1.0 : isContourActive ? 0.9 : 0.45;
              const nodeFill = isNodeSelected ? '#ef4444' : isContourSelected ? '#10b981' : '#059669';

              return (
                <g key={node.id} opacity={nodeOpacity}>
                  {showHandles && (node.handleIn || node.handleOut) && (
                    <g pointerEvents="none">
                      {node.handleIn && (
                        <g>
                          <line
                            x1={node.x}
                            y1={node.y}
                            x2={node.handleIn.x}
                            y2={node.handleIn.y}
                            stroke="#3b82f6"
                            strokeWidth={strokeW}
                            strokeDasharray={isNodeSelected ? undefined : '2 2'}
                            opacity={isNodeSelected ? 0.9 : 0.5}
                          />
                          <circle
                            cx={node.handleIn.x}
                            cy={node.handleIn.y}
                            r={handleRadius}
                            fill="#3b82f6"
                            stroke="#ffffff"
                            strokeWidth={strokeW}
                          />
                        </g>
                      )}
                      {node.handleOut && (
                        <g>
                          <line
                            x1={node.x}
                            y1={node.y}
                            x2={node.handleOut.x}
                            y2={node.handleOut.y}
                            stroke="#f59e0b"
                            strokeWidth={strokeW}
                            strokeDasharray={isNodeSelected ? undefined : '2 2'}
                            opacity={isNodeSelected ? 0.9 : 0.5}
                          />
                          <circle
                            cx={node.handleOut.x}
                            cy={node.handleOut.y}
                            r={handleRadius}
                            fill="#f59e0b"
                            stroke="#ffffff"
                            strokeWidth={strokeW}
                          />
                        </g>
                      )}
                    </g>
                  )}

                  {node.type === 'smooth' || node.type === 'symmetric' ? (
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={nodeRadius}
                      fill={nodeFill}
                      stroke="#ffffff"
                      strokeWidth={strokeW}
                    />
                  ) : (
                    <rect
                      x={node.x - nodeRadius}
                      y={node.y - nodeRadius}
                      width={nodeRadius * 2}
                      height={nodeRadius * 2}
                      rx={1}
                      fill={nodeFill}
                      stroke="#ffffff"
                      strokeWidth={strokeW}
                    />
                  )}
                </g>
              );
            })}
          </g>
        );
      })}
    </>
  );
});
CanvasNodesLayer.displayName = 'CanvasNodesLayer';
import { computeTraceCharMetrics } from '../canvas/traceCharMetrics';
import { RADICAL_MAX_ZOOM, RADICAL_MIN_ZOOM } from './useRadicalCanvas';
import { PEN_CLOSE_MIN_NODES } from '../canvas/penMouseStore';

/**
 * The studio canvas is a fixed 1000x1000 EM box, while font metrics are
 * in the project's UPM. Convert a UPM-space Y to studio space (M19):
 * baselineY * 1000 / upm. UPM 1000 leaves the value unchanged.
 */
export function convertUpmYToStudioSpace(y: number, unitsPerEm?: number): number {
  const upm =
    typeof unitsPerEm === 'number' && Number.isFinite(unitsPerEm) && unitsPerEm > 0
      ? unitsPerEm
      : 1000;
  return Math.round((y * 1000) / upm);
}

/**
 * Placement guide boxes shown in the studio (M20). These must match the
 * target boxes in transformContoursForPlacement
 * (src/utils/path/transform.ts): a part is fitted into the box of its
 * placement when inserted into a glyph.
 */
export const RADICAL_PLACEMENT_GUIDE_BOXES = {
  hen: { x: 80, y: 160, w: 380, h: 660 },
  tsukuri: { x: 450, y: 160, w: 490, h: 660 },
  kanmuri: { x: 100, y: 140, w: 800, h: 300 },
  ashi: { x: 100, y: 520, w: 800, h: 340 },
} as const;

export interface RadicalCanvasAreaProps {
  canvasContainerRef: React.RefObject<HTMLDivElement | null>;
  svgCanvasRef: React.RefObject<SVGSVGElement | null>;
  isLight: boolean;
  toolMode: ToolMode;
  activePart: CustomPart | null;
  activePenContour: PathContour | null;
  penHudPos: Point | null;
  setPenHudPos: (pos: Point | null) => void;
  handlePartPenHudPointerDown: (e: React.PointerEvent) => void;
  handlePartPenHudPointerMove: (e: React.PointerEvent) => void;
  handlePartPenHudPointerUp: (e: React.PointerEvent) => void;
  handleUndoPartPenNode: () => void;
  handleFinishPartPenContour: (closed?: boolean, customWidth?: number) => void;
  showPenStrokeMenu: boolean;
  setShowPenStrokeMenu: React.Dispatch<React.SetStateAction<boolean>>;
  penStrokeWidth: number;
  setPenStrokeWidth: React.Dispatch<React.SetStateAction<number>>;
  handleResetPartPenContour: () => void;
  selectedNodeId: string | null;
  selectedContourId: string | null;
  handleToggleSelectedNodeType: () => void;
  handleDeleteSelectedNode: () => void;
  handleDuplicateSelectedContour: () => void;
  handleFlipSelectedContour: (axis: 'h' | 'v') => void;
  handleSmoothSelectedContour: () => void;
  handleDeleteSelectedContour: () => void;
  isMoveAllPart: boolean;
  isSpacePressed: boolean;
  isPanning: boolean;
  handlePointerDown: (e: React.PointerEvent<SVGSVGElement>) => void;
  handlePointerMove: (e: React.PointerEvent<SVGSVGElement>) => void;
  handlePointerUp: (e: React.PointerEvent<SVGSVGElement>) => void;
  handlePointerCancel: (e: React.PointerEvent<SVGSVGElement>) => void;
  setEraserHoverPos: (pos: Point | null) => void;
  handleWheel: (e: React.WheelEvent<SVGSVGElement>) => void;
  pan: Point;
  zoom: number;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  handleZoomStep?: (factor: number) => void;
  resetView: () => void;
  showGrid: boolean;
  /** Grid interval in studio space; the main canvas gridSize (M22). */
  gridSize?: number;
  showMetrics: boolean;
  showKanjiGuides: boolean;
  showNineBoxes: boolean;
  showWatermark: boolean;
  watermarkChar: string;
  watermarkOpacity: number;
  watermarkScale: number;
  project: FontProject;
  isSnapEnabled: boolean;
  activeSnapLines: { x: number | null; y: number | null };
  isWireframeMode: boolean;
  eraserRadius: number;
  eraserHoverPos: Point | null;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  brushSvgPath: string;
  activeEraserPathRef: React.RefObject<SVGPathElement | null>;
  activeEraserGuideRef?: React.RefObject<SVGPathElement | null>;
  isEraserStraightMode?: boolean;
  penSvgPath: string;
  penMousePos: Point | null;
  isPenNearFirstNode: boolean;
  isPenDraggingHandle?: boolean;
  shapeStartPoint: Point | null;
  shapeCurrentPoint: Point | null;
  activeShapeContours?: PathContour[];
  getShapeContours: (mode: ToolMode, p1: Point, p2: Point) => PathContour[];
  handleUndo: () => void;
  handleRedo: () => void;
  undoStack: PathContour[][];
  redoStack: PathContour[][];
}

export const RadicalCanvasArea: React.FC<RadicalCanvasAreaProps> = React.memo(({
  canvasContainerRef,
  svgCanvasRef,
  isLight,
  toolMode,
  activePart,
  activePenContour,
  penHudPos,
  setPenHudPos,
  handlePartPenHudPointerDown,
  handlePartPenHudPointerMove,
  handlePartPenHudPointerUp,
  handleUndoPartPenNode,
  handleFinishPartPenContour,
  showPenStrokeMenu,
  setShowPenStrokeMenu,
  penStrokeWidth,
  setPenStrokeWidth,
  handleResetPartPenContour,
  selectedNodeId,
  selectedContourId,
  handleToggleSelectedNodeType,
  handleDeleteSelectedNode,
  handleDuplicateSelectedContour,
  handleFlipSelectedContour,
  handleSmoothSelectedContour,
  handleDeleteSelectedContour,
  isMoveAllPart,
  isSpacePressed,
  isPanning,
  handlePointerDown,
  handlePointerMove,
  handlePointerUp,
  handlePointerCancel,
  setEraserHoverPos,
  handleWheel,
  pan,
  zoom,
  setZoom,
  handleZoomStep,
  resetView,
  showGrid,
  gridSize,
  showMetrics,
  showKanjiGuides,
  showNineBoxes,
  showWatermark,
  watermarkChar,
  watermarkOpacity,
  watermarkScale,
  project,
  isSnapEnabled,
  activeSnapLines,
  isWireframeMode,
  eraserRadius,
  eraserHoverPos,
  activeBrushPathRef,
  brushSvgPath,
  activeEraserPathRef,
  activeEraserGuideRef,
  isEraserStraightMode = false,
  penSvgPath,
  penMousePos,
  isPenNearFirstNode,
  isPenDraggingHandle = false,
  shapeStartPoint,
  shapeCurrentPoint,
  activeShapeContours,
  getShapeContours,
  handleUndo,
  handleRedo,
  undoStack,
  redoStack,
}) => {
  // Screen baseline follows the project ascender so the position shown
  // here matches the exported glyph position (compile uses ascender).
  // The studio canvas is a fixed 1000x1000 EM box, so the UPM-space
  // baseline is converted to studio space (M19); at UPM 1000 the value
  // is unchanged.
  const baselineY = convertUpmYToStudioSpace(
    resolveBaselineY(project.metadata?.ascender, project.metadata?.unitsPerEm),
    project.metadata?.unitsPerEm
  );

  // Grid interval in studio space (M22); falls back to 50 when unset
  // or invalid so the grid loop below can never run away.
  const effectiveGridSize =
    typeof gridSize === 'number' && Number.isFinite(gridSize) && gridSize > 0
      ? gridSize
      : DEFAULT_GRID_SIZE;

  const getSelectedNodeType = (): NodeType | null => {
    if (!activePart || !selectedContourId || !selectedNodeId) return null;
    const contour = activePart.contours.find((c) => c.id === selectedContourId);
    const node = contour?.nodes.find((n) => n.id === selectedNodeId);
    return node?.type || null;
  };

  const getContourNodeCount = (): number => {
    if (!activePart || !selectedContourId) return 0;
    const contour = activePart.contours.find((c) => c.id === selectedContourId);
    return contour?.nodes.length || 0;
  };

  const activePartContours = activePart?.contours;

  const mainRenderGroups = useMemo(() => {
    if (!activePartContours || activePartContours.length === 0) return [];
    return groupContoursForRendering(activePartContours);
  }, [activePartContours]);

  const selectedContourPath = useMemo(() => {
    if (!selectedContourId || !activePartContours) return null;
    const sel = activePartContours.find((c) => c.id === selectedContourId);
    return sel ? contoursToSvgPath([sel]) : null;
  }, [selectedContourId, activePartContours]);

  const watermarkRenderGroups = useMemo(() => {
    if (!showWatermark || !watermarkChar) return null;
    const projectUpm = project.metadata?.unitsPerEm;
    const unicode = watermarkChar.codePointAt(0);
    const bgGlyph = unicode !== undefined ? project.glyphs?.[unicode] : undefined;
    if (bgGlyph && bgGlyph.contours && bgGlyph.contours.length > 0) {
      return groupContoursForRendering(
        scaleContoursBetweenUpm(bgGlyph.contours, projectUpm, 1000)
      );
    }
    if (project.glyphs) {
      const found = Object.values(project.glyphs).find((g) => g?.char === watermarkChar);
      if (found && found.contours && found.contours.length > 0) {
        return groupContoursForRendering(
          scaleContoursBetweenUpm(found.contours, projectUpm, 1000)
        );
      }
    }
    return null;
  }, [showWatermark, watermarkChar, project.glyphs, project.metadata?.unitsPerEm]);

  const watermarkMetrics = useMemo(() => {
    if (!showWatermark || !watermarkChar) return null;
    return computeTraceCharMetrics({
      charToRender: watermarkChar,
      unitsPerEm: 1000,
      fontSize: 1000,
    });
  }, [showWatermark, watermarkChar]);

  return (
     <div ref={canvasContainerRef} className="flex-1 min-h-0 relative overflow-hidden bg-[#eaf2ec] dark:bg-[#0c130e]">
 {/* Active Pen Tool Drawing In-Progress Draggable Floating HUD Bar */}
 {activePenContour && (
 <div
 style={
 penHudPos
 ? { left: `${penHudPos.x}px`, top: `${penHudPos.y}px` }
 : { left: '50%', transform: 'translateX(-50%)', top: '20px' }
 }
 className="absolute z-30 pointer-events-auto select-none max-sm:max-w-[calc(100%-16px)] max-sm:overflow-x-auto"
 onPointerDown={(e) => e.stopPropagation()}
 >
 <div
 className={`px-2 py-1 rounded-full border flex items-center space-x-1.5 text-xs whitespace-nowrap ${
 isLight
 ? 'bg-white/95 border-emerald-300/80 text-stone-800 '
 : 'bg-[#121c15]/95 border-emerald-700/60 text-emerald-100 '
 }`}
 >
 {/* Drag Handle */}
 <div
 onPointerDown={handlePartPenHudPointerDown}
 onPointerMove={handlePartPenHudPointerMove}
 onPointerUp={handlePartPenHudPointerUp}
 onPointerCancel={handlePartPenHudPointerUp}
 className="flex items-center px-1.5 py-1 -ml-0.5 cursor-grab active:cursor-grabbing touch-none text-stone-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
 title="ドラッグして好きな場所に移動"
 >
 <GripVertical className="w-3.5 h-3.5" />
 </div>

 {/* Active Points Count */}
 <div className="flex items-center space-x-1 px-1.5 py-0.5 rounded-full bg-emerald-100/80 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-300 font-bold font-mono text-[11px] shrink-0 whitespace-nowrap">
 <PenTool className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
 <span>{activePenContour.nodes.length}点</span>
 </div>

 <div className="h-3.5 w-[1px] bg-stone-200 dark:bg-emerald-800/80 shrink-0" />

 {/* Undo Last Point */}
 <button
 type="button"
 onClick={handleUndoPartPenNode}
 className={`px-2 py-0.5 rounded-full text-[11px] font-semibold flex items-center space-x-1 transition-colors whitespace-nowrap ${
 isLight
 ? 'bg-stone-100 hover:bg-emerald-100 text-stone-700 hover:text-emerald-900'
 : 'bg-[#1e2d23] hover:bg-[#283d30] text-emerald-200'
 }`}
 title="直前の頂点を取り消す (Backspace)"
 >
 <RotateCcw className="w-3 h-3 text-stone-500 dark:text-stone-300 shrink-0" />
 <span>1点戻す</span>
 </button>

 {/* Finalize as open path / stroke with configurable line thickness */}
 <div className="relative flex items-center">
 <button
 type="button"
 onClick={() => handleFinishPartPenContour(false)}
 disabled={activePenContour.nodes.length < 2}
 className={`px-2 py-0.5 rounded-l-full text-[11px] font-semibold flex items-center space-x-1 transition-colors disabled:opacity-30 whitespace-nowrap ${
 isLight
 ? 'bg-sky-50 hover:bg-sky-100 text-sky-800 border-r border-sky-200'
 : 'bg-sky-950/70 hover:bg-sky-900/80 text-sky-200 border-r border-sky-800'
 }`}
 title={`開いた線を太さ ${penStrokeWidth}px で確定する`}
 >
 <CornerDownLeft className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
 <span>線で確定</span>
 </button>

 <button
 type="button"
 onClick={() => setShowPenStrokeMenu((prev) => !prev)}
 className={`px-1.5 py-0.5 rounded-r-full text-[10px] font-mono font-bold flex items-center space-x-0.5 transition-colors ${
 isLight
 ? 'bg-sky-100 hover:bg-sky-200 text-sky-900'
 : 'bg-sky-900/90 hover:bg-sky-800 text-sky-100'
 }`}
 title="線の太さを変更"
 >
 <span>{penStrokeWidth}px</span>
 <ChevronDown className="w-2.5 h-2.5 opacity-70" />
 </button>

 {showPenStrokeMenu && (
 <div
 className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-transparent pointer-events-auto"
 onClick={() => setShowPenStrokeMenu(false)}
 >
 <div
 className={`p-3 rounded-xl border flex flex-col space-y-2.5 min-w-[240px] text-xs pointer-events-auto ${
 isLight
 ? 'bg-white/95 border-sky-200 text-stone-800 '
 : 'bg-[#0f1b14]/95 border-sky-800/80 text-sky-100 '
 }`}
 onClick={(e) => e.stopPropagation()}
 >
 <div className="flex items-center justify-between pb-1.5 border-b border-stone-200 dark:border-stone-800">
 <span className="font-bold flex items-center space-x-1.5 text-sky-700 dark:text-sky-300">
 <PenTool className="w-3.5 h-3.5" />
 <span>線の太さ設定</span>
 </span>
 <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 text-xs">
 {penStrokeWidth} px
 </span>
 </div>

 <div className="flex items-center space-x-2">
 <button
 type="button"
 onClick={() => setPenStrokeWidth((prev) => Math.max(2, prev - 5))}
 disabled={penStrokeWidth <= 2}
 className="w-7 h-7 rounded-lg bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 font-bold text-sm flex items-center justify-center disabled:opacity-30 cursor-pointer"
 >
 -
 </button>
 <input
 type="range"
 min={4}
 max={160}
 step={2}
 value={penStrokeWidth}
 onChange={(e) => setPenStrokeWidth(parseInt(e.target.value, 10))}
 className="flex-1 h-2 accent-emerald-600 cursor-pointer"
 />
 <button
 type="button"
 onClick={() => setPenStrokeWidth((prev) => Math.min(300, prev + 5))}
 disabled={penStrokeWidth >= 300}
 className="w-7 h-7 rounded-lg bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 font-bold text-sm flex items-center justify-center disabled:opacity-30 cursor-pointer"
 >
 +
 </button>
 </div>

 <div>
 <span className="text-[10px] text-stone-500 dark:text-stone-400 mb-1 block">クイック太さ:</span>
 <div className="grid grid-cols-5 gap-1 font-mono text-[11px]">
 {[15, 25, 40, 60, 80].map((w) => (
 <button
 key={w}
 type="button"
 onClick={() => setPenStrokeWidth(w)}
 className={`py-1 rounded text-center transition-colors cursor-pointer ${
 penStrokeWidth === w
 ? 'bg-sky-600 text-white font-bold ring-1 ring-sky-400'
 : 'bg-stone-100 dark:bg-stone-800/80 hover:bg-sky-100 dark:hover:bg-sky-950 text-stone-700 dark:text-stone-300'
 }`}
 >
 {w}
 </button>
 ))}
 </div>
 </div>

 <button
 type="button"
 onClick={() => {
 setShowPenStrokeMenu(false);
 handleFinishPartPenContour(false);
 }}
 disabled={activePenContour.nodes.length < 2}
 className="mt-1 w-full py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white font-bold text-xs flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
 >
 <CornerDownLeft className="w-3.5 h-3.5" />
 <span>この太さ ({penStrokeWidth}px) で線確定</span>
 </button>
 </div>
 </div>
 )}
 </div>

 {/* Finalize as closed path */}
 <button
 type="button"
 onClick={() => handleFinishPartPenContour(true)}
 disabled={activePenContour.nodes.length < 3}
 className="px-2.5 py-0.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center space-x-1 transition-colors disabled:opacity-30 whitespace-nowrap"
 title="パスを閉じて輪郭として確定する (Enter)"
 >
 <Check className="w-3 h-3 shrink-0" />
 <span>閉じて確定</span>
 </button>

 {/* Discard / Reset Path */}
 <button
 type="button"
 onClick={handleResetPartPenContour}
 className="p-1 rounded-full hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 transition-colors"
 title="作図中のパスを破棄・リセットする (Esc)"
 >
 <Trash2 className="w-3.5 h-3.5" />
 </button>

 {/* Reset Position (only if moved) */}
 {penHudPos && (
 <button
 type="button"
 onClick={() => setPenHudPos(null)}
 className="p-1 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-400 hover:text-stone-600 dark:hover:text-stone-300 transition-colors"
 title="位置を上部中央にリセット"
 >
 <RotateCcw className="w-2.5 h-2.5" />
 </button>
 )}
 </div>
 </div>
 )}

 {/* Floating Path / Node Direct Editing Mini Toolbar Overlay */}
 {toolMode === 'select' && (selectedContourId || selectedNodeId) && activePart && (
 <div
 className="absolute z-20 top-4 left-1/2 -translate-x-1/2 max-sm:left-2 max-sm:right-2 max-sm:translate-x-0 max-sm:overflow-x-auto pointer-events-auto select-none"
 onPointerDown={(e) => e.stopPropagation()}
 >
 <div
 className={`px-2.5 py-1.5 rounded-full border flex items-center space-x-1.5 text-xs max-sm:w-max ${
 isLight
 ? 'bg-white/95 border-emerald-300 text-stone-800 '
 : 'bg-[#121c15]/95 border-emerald-700 text-emerald-100 '
 }`}
 >
 {selectedNodeId && (
 <>
 <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold px-1.5 border-r border-stone-200 dark:border-stone-700">
 選択頂点
 </span>
 <button
 onClick={handleToggleSelectedNodeType}
 className="px-2 py-0.5 rounded-full bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/70 dark:hover:bg-emerald-900 text-emerald-900 dark:text-emerald-200 font-semibold flex items-center space-x-1 transition-colors"
 title="直線角 ↔ Smooth曲線を切り替え"
 >
 <CircleDot className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
 <span>{getSelectedNodeType() === 'smooth' ? '角に変更' : '曲線に変更'}</span>
 </button>
 <button
 onClick={handleDeleteSelectedNode}
 className="px-2 py-0.5 rounded-full bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900 text-rose-700 dark:text-rose-300 font-semibold flex items-center space-x-1 transition-colors"
 title="選択した頂点を削除 (Delete)"
 >
 <Trash2 className="w-3 h-3 text-rose-500" />
 <span>頂点削除</span>
 </button>
 <div className="w-px h-3.5 bg-stone-300 dark:bg-stone-700 mx-0.5" />
 </>
 )}

 {selectedContourId && (
 <>
 <span className="text-[10px] text-sky-600 dark:text-sky-400 font-bold px-1.5 border-r border-stone-200 dark:border-stone-700">
 輪郭 ({getContourNodeCount()}点)
 </span>
 <button
 onClick={handleDuplicateSelectedContour}
 className="px-2 py-0.5 rounded-full bg-stone-100 hover:bg-emerald-100 dark:bg-[#1e2d22] dark:hover:bg-[#283e2e] text-stone-800 dark:text-emerald-200 font-semibold flex items-center space-x-1 transition-colors"
 title="選択した輪郭を複製"
 >
 <Copy className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
 <span>複製</span>
 </button>
 <button
 onClick={() => handleFlipSelectedContour('h')}
 className="px-2 py-0.5 rounded-full bg-stone-100 hover:bg-emerald-100 dark:bg-[#1e2d22] dark:hover:bg-[#283e2e] text-stone-800 dark:text-emerald-200 font-semibold flex items-center space-x-1 transition-colors"
 title="左右反転"
 >
 <FlipHorizontal className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
 <span>左右反転</span>
 </button>
 <button
 onClick={() => handleFlipSelectedContour('v')}
 className="px-2 py-0.5 rounded-full bg-stone-100 hover:bg-emerald-100 dark:bg-[#1e2d22] dark:hover:bg-[#283e2e] text-stone-800 dark:text-emerald-200 font-semibold flex items-center space-x-1 transition-colors"
 title="上下反転"
 >
 <FlipVertical className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
 <span>上下反転</span>
 </button>
 <button
 onClick={handleSmoothSelectedContour}
 className="px-2 py-0.5 rounded-full bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/70 dark:hover:bg-amber-900 text-amber-900 dark:text-amber-200 font-semibold flex items-center space-x-1 transition-colors"
 title="パスの頂点数を減らしてなめらかにする"
 >
 <Wand2 className="w-3 h-3 text-stone-600 dark:text-stone-300" />
 <span>滑らか化</span>
 </button>
 <button
 onClick={handleDeleteSelectedContour}
 className="px-2 py-0.5 rounded-full bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900 text-rose-700 dark:text-rose-300 font-semibold flex items-center space-x-1 transition-colors"
 title="選択した輪郭を削除 (Delete)"
 >
 <Trash2 className="w-3 h-3 text-rose-500" />
 <span>削除</span>
 </button>
 </>
 )}
 </div>
 </div>
 )}
 <svg
 ref={svgCanvasRef}
 style={{
 touchAction: 'none',
 cursor:
 toolMode === 'hand' || isSpacePressed
 ? isPanning
 ? HIGH_CONTRAST_GRABBING_CURSOR
 : HIGH_CONTRAST_GRAB_CURSOR
 : undefined,
 }}
 className={`w-full h-full select-none ${
 toolMode === 'select'
 ? isMoveAllPart
 ? 'cursor-move'
 : 'cursor-default'
 : toolMode === 'hand' || isSpacePressed
 ? ''
 : 'cursor-crosshair'
 }`}
 onPointerDown={handlePointerDown}
 onPointerMove={handlePointerMove}
 onPointerUp={handlePointerUp}
 onPointerCancel={handlePointerCancel}
 onLostPointerCapture={handlePointerCancel}
 onPointerLeave={() => {
 setEraserHoverPos(null);
 }}
 onContextMenu={(e) => e.preventDefault()}
 onWheel={handleWheel}
 >
 <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
 {/* EM Square Background / Body (1000x1000) */}
 <rect
 x={0}
 y={0}
 width={1000}
 height={1000}
 fill={isLight ? '#ffffff' : '#141d17'}
 stroke={isLight ? '#99b8a8' : '#2d4334'}
 strokeWidth={2}
 />

 {/* Grid Lines (M22): interval follows the main canvas gridSize */}
 {showGrid && <CanvasGrid gridSize={effectiveGridSize} isLight={isLight} />}

 {/* Nine Boxes (九宮格) */}
 {showNineBoxes && (
 <g opacity={0.65} strokeDasharray="6 4">
 <line x1={333} y1={0} x2={333} y2={1000} stroke="#3b82f6" strokeWidth={1.5} />
 <line x1={666} y1={0} x2={666} y2={1000} stroke="#3b82f6" strokeWidth={1.5} />
 <line x1={0} y1={333} x2={1000} y2={333} stroke="#3b82f6" strokeWidth={1.5} />
 <line x1={0} y1={666} x2={1000} y2={666} stroke="#3b82f6" strokeWidth={1.5} />
 </g>
 )}

 {/* Kanji Hen / Tsukuri & Kanmuri / Ashi Split Guide Boxes */}
 {showKanjiGuides && (
 <g opacity={0.7}>
 {/* Hen Guide Box (Left 46%) */}
 <rect
 x={RADICAL_PLACEMENT_GUIDE_BOXES.hen.x}
 y={RADICAL_PLACEMENT_GUIDE_BOXES.hen.y}
 width={RADICAL_PLACEMENT_GUIDE_BOXES.hen.w}
 height={RADICAL_PLACEMENT_GUIDE_BOXES.hen.h}
 fill="#10b981"
 fillOpacity={0.03}
 stroke="#10b981"
 strokeWidth={1.5}
 strokeDasharray="5 5"
 />
 <text x={90} y={200} fill="#10b981" fontSize={26} fontWeight="bold" opacity={0.6}>
 偏 (HEN)
 </text>

 {/* Tsukuri Guide Box (Right 46%) */}
 <rect
 x={RADICAL_PLACEMENT_GUIDE_BOXES.tsukuri.x}
 y={RADICAL_PLACEMENT_GUIDE_BOXES.tsukuri.y}
 width={RADICAL_PLACEMENT_GUIDE_BOXES.tsukuri.w}
 height={RADICAL_PLACEMENT_GUIDE_BOXES.tsukuri.h}
 fill="#3b82f6"
 fillOpacity={0.03}
 stroke="#3b82f6"
 strokeWidth={1.5}
 strokeDasharray="5 5"
 />
 <text x={460} y={200} fill="#3b82f6" fontSize={26} fontWeight="bold" opacity={0.6}>
 旁 (TSUKURI)
 </text>

 {/* Kanmuri Guide Box (Top 36%) */}
 <rect
 x={RADICAL_PLACEMENT_GUIDE_BOXES.kanmuri.x}
 y={RADICAL_PLACEMENT_GUIDE_BOXES.kanmuri.y}
 width={RADICAL_PLACEMENT_GUIDE_BOXES.kanmuri.w}
 height={RADICAL_PLACEMENT_GUIDE_BOXES.kanmuri.h}
 fill="#f59e0b"
 fillOpacity={0.02}
 stroke="#f59e0b"
 strokeWidth={1.5}
 strokeDasharray="4 6"
 />
 <text x={840} y={180} fill="#f59e0b" fontSize={26} fontWeight="bold" opacity={0.6}>
 冠
 </text>

 {/* Ashi Guide Box (Bottom 36%) */}
 <rect
 x={RADICAL_PLACEMENT_GUIDE_BOXES.ashi.x}
 y={RADICAL_PLACEMENT_GUIDE_BOXES.ashi.y}
 width={RADICAL_PLACEMENT_GUIDE_BOXES.ashi.w}
 height={RADICAL_PLACEMENT_GUIDE_BOXES.ashi.h}
 fill="#ec4899"
 fillOpacity={0.02}
 stroke="#ec4899"
 strokeWidth={1.5}
 strokeDasharray="4 6"
 />
 <text x={840} y={560} fill="#ec4899" fontSize={26} fontWeight="bold" opacity={0.6}>
 脚
 </text>

 {/* Center Crosshairs */}
 <line
 x1={500}
 y1={0}
 x2={500}
 y2={1000}
 stroke="#10b981"
 strokeWidth={1.5}
 strokeDasharray="4 4"
 />
 <line
 x1={0}
 y1={500}
 x2={1000}
 y2={500}
 stroke="#10b981"
 strokeWidth={1.5}
 strokeDasharray="4 4"
 />
 </g>
 )}

 {/* Standard Metrics Line */}
 {showMetrics && (
 <g opacity={0.7}>
 <line
 x1={0}
 y1={baselineY}
 x2={1000}
 y2={baselineY}
 stroke="#ef4444"
 strokeWidth={1.5}
 />
 <text
 x={10}
 y={baselineY - 8}
 fill="#ef4444"
 fontSize={22}
 fontWeight="bold"
 >
 Baseline (y={baselineY})
 </text>
 </g>
 )}

 {/* Target Character Watermark Background */}
 {showWatermark && (
 <g
 transform={
 watermarkScale !== 1.0
 ? `translate(${500 * (1 - watermarkScale)}, ${500 * (1 - watermarkScale)}) scale(${watermarkScale})`
 : undefined
 }
 >
          {watermarkRenderGroups && watermarkRenderGroups.length > 0 ? (
            watermarkRenderGroups.map((group) => (
              <path
                key={group.id}
                d={group.d}
                fill={isLight ? '#047857' : '#34d399'}
                fillOpacity={watermarkOpacity}
                fillRule={group.fillRule}
                stroke={isLight ? '#059669' : '#10b981'}
                strokeWidth={1.5}
                strokeDasharray="4 4"
                pointerEvents="none"
              />
            ))
          ) : watermarkMetrics ? (
            <text
              x={watermarkMetrics.anchorX}
              y={watermarkMetrics.effectiveY}
              textAnchor="middle"
              dominantBaseline={watermarkMetrics.dominantBaseline}
              fill={isLight ? '#10b981' : '#34d399'}
              fillOpacity={watermarkOpacity}
              fontSize={watermarkMetrics.effectiveFontSize}
              fontWeight="normal"
              pointerEvents="none"
              style={{ fontFamily: "'Noto Sans JP', sans-serif" }}
            >
              {watermarkChar}
            </text>
          ) : null}
 </g>
 )}

 {/* Active Magnetic Snap Lines Overlay */}
 {isSnapEnabled && activeSnapLines.x !== null && (
 <g pointerEvents="none">
 <line
 x1={activeSnapLines.x}
 y1={0}
 x2={activeSnapLines.x}
 y2={1000}
 stroke="#06b6d4"
 strokeWidth={2}
 strokeDasharray="4 2"
 />
 <circle cx={activeSnapLines.x} cy={500} r={5} fill="#06b6d4" />
 </g>
 )}
 {isSnapEnabled && activeSnapLines.y !== null && (
 <g pointerEvents="none">
 <line
 x1={0}
 y1={activeSnapLines.y}
 x2={1000}
 y2={activeSnapLines.y}
 stroke="#06b6d4"
 strokeWidth={2}
 strokeDasharray="4 2"
 />
 <circle cx={500} cy={activeSnapLines.y} r={5} fill="#06b6d4" />
 </g>
 )}

 {/* ================= DRAWN GLYPH PATHS ================= */}
 {/* Main Part Contours */}
 {mainRenderGroups.length > 0 &&
  mainRenderGroups.map((group) => (
   <path
    key={group.id}
    d={group.d}
    fill={isWireframeMode ? 'none' : (isLight ? '#1c2920' : '#ecfdf5')}
    fillRule={group.fillRule}
    stroke={isLight ? '#047857' : '#34d399'}
    strokeWidth={isWireframeMode ? 2.5 : 1}
   />
  ))}

 {/* Selected Contour Highlight */}
 {selectedContourPath && (
 <path
 d={selectedContourPath}
 fill="none"
 stroke="#10b981"
 strokeWidth={3}
 strokeDasharray="6 4"
 />
 )}

 {/* Real-time High-Performance Live Brush Path */}
 <path
 ref={activeBrushPathRef}
 d={brushSvgPath || ''}
 fill={isLight ? '#047857' : '#34d399'}
 fillOpacity={0.88}
 />

 {/* Real-time Cut Eraser Ribbon Preview Path */}
 <path
 ref={activeEraserPathRef}
 d=""
 fill="none"
 stroke="#f43f5e"
 strokeWidth={eraserRadius * 2}
 strokeLinecap={isEraserStraightMode ? 'butt' : 'round'}
 strokeLinejoin={isEraserStraightMode ? 'miter' : 'round'}
 opacity={0.45}
 pointerEvents="none"
 />
 {activeEraserGuideRef && (
 <path
 ref={activeEraserGuideRef}
 d=""
 fill="none"
 stroke="#ffffff"
 strokeWidth={1.25}
 vectorEffect="non-scaling-stroke"
 strokeDasharray="4 3"
 opacity={0.95}
 pointerEvents="none"
 />
 )}

 {/* Real-time Circular Touch & Mouse Reticle */}
 {toolMode === 'eraser' && eraserHoverPos && (
 <g pointerEvents="none">
 <circle
 cx={eraserHoverPos.x}
 cy={eraserHoverPos.y}
 r={eraserRadius}
 fill="#f43f5e"
 fillOpacity={0.16}
 stroke="#f43f5e"
 strokeWidth={2 / zoom}
 strokeDasharray={`${4 / zoom} ${3 / zoom}`}
 />
 <circle
 cx={eraserHoverPos.x}
 cy={eraserHoverPos.y}
 r={Math.max(2, 3 / zoom)}
 fill="#f43f5e"
 />
 </g>
 )}

 {/* Active Pen Path in-progress */}
 {penSvgPath && activePenContour && activePenContour.nodes.length > 1 && (
 <>
 {isPenNearFirstNode && activePenContour.nodes.length >= 3 && (
 <path
 d={`${penSvgPath} C ${(activePenContour.nodes[activePenContour.nodes.length - 1].handleOut ?? activePenContour.nodes[activePenContour.nodes.length - 1]).x} ${(activePenContour.nodes[activePenContour.nodes.length - 1].handleOut ?? activePenContour.nodes[activePenContour.nodes.length - 1]).y}, ${(activePenContour.nodes[0].handleIn ?? activePenContour.nodes[0]).x} ${(activePenContour.nodes[0].handleIn ?? activePenContour.nodes[0]).y}, ${activePenContour.nodes[0].x} ${activePenContour.nodes[0].y} Z`}
 fill="#10b981"
 fillOpacity={0.12}
 stroke="none"
 />
 )}
 <path
 d={penSvgPath}
 fill="none"
 stroke="#ffffff"
 strokeWidth={3.6 / Math.max(0.1, zoom)}
 strokeLinecap="round"
 strokeLinejoin="round"
 />
 <path
 d={penSvgPath}
 fill="none"
 stroke="#10b981"
 strokeWidth={2.2 / Math.max(0.1, zoom)}
 strokeLinecap="round"
 strokeLinejoin="round"
 />
 </>
 )}

 {/* In-progress Pen Ghost Segment to current cursor */}
 {toolMode === 'pen' && activePenContour && penMousePos && activePenContour.nodes.length > 0 && !isPenDraggingHandle && (
 (() => {
 const lastNode = activePenContour.nodes[activePenContour.nodes.length - 1];
 const firstNode = activePenContour.nodes[0];
 const targetPt = isPenNearFirstNode && activePenContour.nodes.length >= PEN_CLOSE_MIN_NODES
 ? { x: firstNode.x, y: firstNode.y }
 : penMousePos;
 const canClose = isPenNearFirstNode && activePenContour.nodes.length >= PEN_CLOSE_MIN_NODES;
 const hasBezier = Boolean(lastNode.handleOut || (canClose && firstNode.handleIn));
 const cp1 = lastNode.handleOut ?? { x: lastNode.x, y: lastNode.y };
 const cp2 = canClose && firstNode.handleIn ? firstNode.handleIn : targetPt;
 const curveD = hasBezier
 ? `M ${lastNode.x} ${lastNode.y} C ${cp1.x} ${cp1.y}, ${cp2.x} ${cp2.y}, ${targetPt.x} ${targetPt.y}`
 : null;
 const z = Math.max(0.1, zoom);
 return (
 <g pointerEvents="none" opacity={0.85}>
 {curveD ? (
 <path
 d={curveD}
 fill="none"
 stroke="#10b981"
 strokeWidth={2 / z}
 strokeDasharray={`${5 / z} ${3 / z}`}
 />
 ) : (
 <line
 x1={lastNode.x}
 y1={lastNode.y}
 x2={targetPt.x}
 y2={targetPt.y}
 stroke="#10b981"
 strokeWidth={2 / z}
 strokeDasharray={`${5 / z} ${3 / z}`}
 />
 )}
 {!isPenNearFirstNode && (
 <circle
 cx={targetPt.x}
 cy={targetPt.y}
 r={4.5 / z}
 fill="#10b981"
 fillOpacity={0.35}
 stroke="#ffffff"
 strokeWidth={1.2 / z}
 />
 )}
 {isPenNearFirstNode && activePenContour.nodes.length >= PEN_CLOSE_MIN_NODES && (
 <circle
 cx={firstNode.x}
 cy={firstNode.y}
 r={11 / z}
 fill="#10b981"
 fillOpacity={0.2}
 stroke="#10b981"
 strokeWidth={2.2 / z}
 />
 )}
 </g>
 );
 })()
 )}

 {/* Active Shape in-progress */}
 {shapeStartPoint && shapeCurrentPoint && (
 <path
 d={contoursToSvgPath(
 activeShapeContours && activeShapeContours.length > 0
 ? activeShapeContours
 : getShapeContours(toolMode, shapeStartPoint, shapeCurrentPoint)
 )}
 fill="#f59e0b"
 fillOpacity={0.35}
 stroke="#f59e0b"
 strokeWidth={2}
 fillRule="evenodd"
 pointerEvents="none"
 />
 )}

 {/* Bezier Nodes, Bounding Box & Interactive Tangent Handles */}
 {activePart && activePart.contours && (
 <CanvasNodesLayer
 contours={activePart.contours}
 selectedContourId={selectedContourId}
 selectedNodeId={selectedNodeId}
 zoom={zoom}
 />
 )}

 {/* Active Pen Contour Nodes */}
 {activePenContour &&
 activePenContour.nodes.map((node, idx) => {
 const z = Math.max(0.1, zoom);
 const isFirst = idx === 0;
 const isLast = idx === activePenContour.nodes.length - 1;
 return (
 <g key={node.id} pointerEvents="none">
 {node.handleIn && (
 <g>
 <line
 x1={node.x}
 y1={node.y}
 x2={node.handleIn.x}
 y2={node.handleIn.y}
 stroke="#0284c7"
 strokeWidth={1.5 / z}
 strokeDasharray={`${3 / z} ${2 / z}`}
 />
 <circle
 cx={node.handleIn.x}
 cy={node.handleIn.y}
 r={4 / z}
 fill="#ffffff"
 stroke="#0284c7"
 strokeWidth={1.5 / z}
 />
 </g>
 )}
 {node.handleOut && (
 <g>
 <line
 x1={node.x}
 y1={node.y}
 x2={node.handleOut.x}
 y2={node.handleOut.y}
 stroke="#f59e0b"
 strokeWidth={1.5 / z}
 strokeDasharray={`${3 / z} ${2 / z}`}
 />
 <circle
 cx={node.handleOut.x}
 cy={node.handleOut.y}
 r={4 / z}
 fill="#ffffff"
 stroke="#f59e0b"
 strokeWidth={1.5 / z}
 />
 </g>
 )}
 {isFirst && (
 <circle
 cx={node.x}
 cy={node.y}
 r={7.5 / z}
 fill="#f59e0b"
 stroke="#ffffff"
 strokeWidth={2 / z}
 />
 )}
 <circle
 cx={node.x}
 cy={node.y}
 r={(isFirst ? 5.2 : 4.6) / z}
 fill={isFirst ? '#ef4444' : isLast ? '#f59e0b' : '#10b981'}
 stroke="#ffffff"
 strokeWidth={1.5 / z}
 />
 </g>
 );
 })}
 </g>
 </svg>

 {/* Mobile Floating Canvas Quick Controls (Zoom, Fit, Undo, Redo) */}
 <div className="md:hidden absolute top-3 right-3 z-30 flex items-center space-x-1 bg-white dark:bg-[#152019] px-2 py-1 rounded-full border border-stone-300 dark:border-stone-700 text-xs max-sm:top-16">
 <button
 type="button"
 onClick={handleUndo}
 disabled={undoStack.length === 0}
 className="p-1 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-30 text-stone-700 dark:text-stone-300"
 title="元に戻す"
 >
 <Undo2 className="w-3.5 h-3.5" />
 </button>
 <button
 type="button"
 onClick={handleRedo}
 disabled={redoStack.length === 0}
 className="p-1 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-30 text-stone-700 dark:text-stone-300"
 title="やり直す"
 >
 <Redo2 className="w-3.5 h-3.5" />
 </button>
 <div className="w-[1px] h-3 bg-stone-300 dark:bg-stone-700 mx-0.5" />
 <button
 type="button"
 onClick={() =>
 handleZoomStep
 ? handleZoomStep(0.8)
 : setZoom((z) => Math.max(RADICAL_MIN_ZOOM, Number((z * 0.8).toFixed(2))))
 }
 className="p-1 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300"
 title="縮小"
 >
 <ZoomOut className="w-3.5 h-3.5" />
 </button>
 <button
 type="button"
 onClick={resetView}
 className="px-1 text-[10px] font-mono tabular-nums font-bold text-stone-700 dark:text-emerald-300"
 title="全体表示 (フィット)"
 >
 {Math.round(zoom * 100)}%
 </button>
 <button
 type="button"
 onClick={() =>
 handleZoomStep
 ? handleZoomStep(1.25)
 : setZoom((z) => Math.min(RADICAL_MAX_ZOOM, Number((z * 1.25).toFixed(2))))
 }
 className="p-1 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300"
 title="拡大"
 >
 <ZoomIn className="w-3.5 h-3.5" />
 </button>
 </div>
 </div>
  );
});
RadicalCanvasArea.displayName = 'RadicalCanvasArea';
