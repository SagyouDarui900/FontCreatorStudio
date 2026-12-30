import React, { useMemo } from 'react';
import { CustomPart, ToolMode, PathContour, FontProject, Point } from '../../types';
import {
  contoursToSvgPath,
  groupContoursForRendering,
  scaleContoursBetweenUpm,
} from '../../utils/path';
import { resolveBaselineY } from '../../utils/font/constants';
import { DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import {
  HIGH_CONTRAST_GRAB_CURSOR,
  HIGH_CONTRAST_GRABBING_CURSOR,
} from '../canvas/cursors';
import { computeTraceCharMetrics } from '../canvas/traceCharMetrics';
import {
  CanvasGrid,
  CanvasNodesLayer,
  RadicalGuideLayers,
  RadicalPenActiveOverlay,
  RADICAL_PLACEMENT_GUIDE_BOXES,
  convertUpmYToStudioSpace,
} from './RadicalCanvasLayers';
import {
  RadicalMobileQuickControls,
  RadicalPenFloatingHud,
  RadicalSelectionFloatingToolbar,
} from './RadicalCanvasOverlays';

export { convertUpmYToStudioSpace, RADICAL_PLACEMENT_GUIDE_BOXES };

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
    <div ref={canvasContainerRef} className="flex-1 min-h-0 relative overflow-hidden bg-[var(--fcs-canvas-outer)]">
      {/* Active Pen Tool Drawing In-Progress Draggable Floating HUD Bar */}
      {activePenContour && (
        <RadicalPenFloatingHud
          isLight={isLight}
          activePenContour={activePenContour}
          penHudPos={penHudPos}
          setPenHudPos={setPenHudPos}
          handlePartPenHudPointerDown={handlePartPenHudPointerDown}
          handlePartPenHudPointerMove={handlePartPenHudPointerMove}
          handlePartPenHudPointerUp={handlePartPenHudPointerUp}
          handleUndoPartPenNode={handleUndoPartPenNode}
          handleFinishPartPenContour={handleFinishPartPenContour}
          showPenStrokeMenu={showPenStrokeMenu}
          setShowPenStrokeMenu={setShowPenStrokeMenu}
          penStrokeWidth={penStrokeWidth}
          setPenStrokeWidth={setPenStrokeWidth}
          handleResetPartPenContour={handleResetPartPenContour}
        />
      )}

      {/* Floating Path / Node Direct Editing Mini Toolbar Overlay */}
      <RadicalSelectionFloatingToolbar
        toolMode={toolMode}
        activePart={activePart}
        selectedNodeId={selectedNodeId}
        selectedContourId={selectedContourId}
        handleToggleSelectedNodeType={handleToggleSelectedNodeType}
        handleDeleteSelectedNode={handleDeleteSelectedNode}
        handleDuplicateSelectedContour={handleDuplicateSelectedContour}
        handleFlipSelectedContour={handleFlipSelectedContour}
        handleSmoothSelectedContour={handleSmoothSelectedContour}
        handleDeleteSelectedContour={handleDeleteSelectedContour}
      />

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
            fill="var(--fcs-canvas-bg, #ffffff)"
            stroke="var(--fcs-border-strong, #99b8a8)"
            strokeWidth={2}
          />

          {/* Grid Lines (M22): interval follows the main canvas gridSize */}
          {showGrid && <CanvasGrid gridSize={effectiveGridSize} isLight={isLight} />}

          {/* Guide Boxes & Baseline */}
          <RadicalGuideLayers
            showNineBoxes={showNineBoxes}
            showKanjiGuides={showKanjiGuides}
            showMetrics={showMetrics}
            baselineY={baselineY}
          />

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
                fill={isWireframeMode ? 'none' : 'var(--fcs-text, #1c2920)'}
                fillRule={group.fillRule}
                stroke="var(--fcs-selection-color, #047857)"
                strokeWidth={isWireframeMode ? 2.5 : 1}
              />
            ))}

          {/* Selected Contour Highlight */}
          {selectedContourPath && (
            <path
              d={selectedContourPath}
              fill="none"
              stroke="var(--fcs-selection-color, #10b981)"
              strokeWidth={3}
              strokeDasharray="6 4"
            />
          )}

          {/* Real-time High-Performance Live Brush Path */}
          <path
            ref={activeBrushPathRef}
            d={brushSvgPath || ''}
            fill="var(--fcs-selection-color, #047857)"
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

          {/* Active Pen Path, Ghost Segment & Contour Nodes */}
          <RadicalPenActiveOverlay
            toolMode={toolMode}
            penSvgPath={penSvgPath}
            activePenContour={activePenContour}
            penMousePos={penMousePos}
            isPenNearFirstNode={isPenNearFirstNode}
            isPenDraggingHandle={isPenDraggingHandle}
            zoom={zoom}
          />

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
        </g>
      </svg>

      {/* Mobile Floating Canvas Quick Controls (Zoom, Fit, Undo, Redo) */}
      <RadicalMobileQuickControls
        handleUndo={handleUndo}
        handleRedo={handleRedo}
        undoStack={undoStack}
        redoStack={redoStack}
        zoom={zoom}
        setZoom={setZoom}
        handleZoomStep={handleZoomStep}
        resetView={resetView}
      />
    </div>
  );
});
RadicalCanvasArea.displayName = 'RadicalCanvasArea';
