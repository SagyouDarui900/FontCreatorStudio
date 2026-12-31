import React from 'react';
import { PathContour, BezierNode, Point, SpiroPointType } from '../../types';
import { type AnchorPalette } from '../../utils/userPreferences';

const HANDLE_LINE_STYLE_CLEAN: React.CSSProperties = {
  strokeWidth: 'calc(var(--bezier-node-scale, 1) * 1px)',
  strokeDasharray: 'calc(var(--bezier-node-scale, 1) * 3px) calc(var(--bezier-node-scale, 1) * 2px)',
};

const HANDLE_LINE_STYLE_FULL: React.CSSProperties = {
  strokeWidth: 'calc(var(--bezier-node-scale, 1) * 1px)',
};

export type StartNodeOrHandleDrag = (
  e: React.PointerEvent,
  contour: PathContour,
  node: BezierNode,
  handleType: 'node' | 'handleIn' | 'handleOut'
) => void;

export type StartNodeOrHandleDragByContourId = (
  e: React.PointerEvent,
  contourId: string,
  node: BezierNode,
  handleType: 'node' | 'handleIn' | 'handleOut'
) => void;

export type HandleToggleNodeType = (contourId: string, nodeId: string) => void;

export interface NodeControlsProps {
  node: BezierNode;
  contourId: string;
  isSelected: boolean;
  isContourActive: boolean;
  isEraserNodeMode: boolean;
  isInsideEraser: boolean;
  isNodeInteractive: boolean;
  isHandleInteractive: boolean;
  nodeStyle: 'clean' | 'full' | 'selected_only';
  showHandles: boolean;
  isGlyphLocked: boolean;
  dragRef: React.MutableRefObject<StartNodeOrHandleDragByContourId>;
  toggleRef: React.MutableRefObject<HandleToggleNodeType>;
  palette: AnchorPalette;
  spiroType?: SpiroPointType;
}

/**
 * One node's controls (anchor dot, handle lines/dots, eraser ring).
 * Screen-pixel sizing is handled by `.bezier-node-scale` (`scale(var(--bezier-node-scale))`)
 * around each local `(0, 0)` origin, so zoom changes never bust React.memo or
 * touch per-node SVG attributes.
 */
export const NodeControls: React.FC<NodeControlsProps> = React.memo(
  ({
    node,
    contourId,
    isSelected,
    isContourActive,
    isEraserNodeMode,
    isInsideEraser,
    isNodeInteractive,
    isHandleInteractive,
    nodeStyle,
    showHandles,
    isGlyphLocked,
    dragRef,
    toggleRef,
    palette,
    spiroType,
  }) => {
    if (isEraserNodeMode) {
      const eraseDotRadius = isInsideEraser ? 4.5 : 2.5;
      return (
        <g transform={`translate(${node.x}, ${node.y})`}>
          <g className="bezier-node-scale">
            {/* Targeted deletion ring when inside eraser sweep area */}
            {isInsideEraser && (
              <>
                <circle
                  cx={0}
                  cy={0}
                  r={8.5}
                  fill="rgba(244, 63, 94, 0.25)"
                  stroke="#f43f5e"
                  strokeWidth={1.5}
                  strokeDasharray="3 1.8"
                />
                {/* High-contrast deletion indicator */}
                <line
                  x1={-2.8}
                  y1={-2.8}
                  x2={2.8}
                  y2={2.8}
                  stroke="#ffffff"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                />
                <line
                  x1={2.8}
                  y1={-2.8}
                  x2={-2.8}
                  y2={2.8}
                  stroke="#ffffff"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                />
                <line
                  x1={-2.8}
                  y1={-2.8}
                  x2={2.8}
                  y2={2.8}
                  stroke="#e11d48"
                  strokeWidth={1.0}
                  strokeLinecap="round"
                />
                <line
                  x1={2.8}
                  y1={-2.8}
                  x2={-2.8}
                  y2={2.8}
                  stroke="#e11d48"
                  strokeWidth={1.0}
                  strokeLinecap="round"
                />
              </>
            )}
            {/* Anchor point dot */}
            <circle
              cx={0}
              cy={0}
              r={eraseDotRadius}
              fill={isInsideEraser ? '#e11d48' : palette.cleanFill}
              stroke="#ffffff"
              strokeWidth={1.1}
              className="pointer-events-none"
            />
          </g>
        </g>
      );
    }

    if (!isContourActive) {
      // Unselected contour: render crisp, tiny unobtrusive dot with generous invisible hit area when interactive
      const dotRadius = nodeStyle === 'full' ? 2.2 : 1.6;
      return (
        <g transform={`translate(${node.x}, ${node.y})`}>
          <g className="bezier-node-scale">
            {isNodeInteractive && (
              <circle
                cx={0}
                cy={0}
                r={10}
                fill="transparent"
                className="cursor-pointer"
                pointerEvents="all"
                onPointerDown={(e) => {
                  if (e.pointerType === 'mouse' && e.button !== 0) return;
                  dragRef.current(e, contourId, node, 'node');
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  toggleRef.current(contourId, node.id);
                }}
              />
            )}
            {/* Visual small anchor dot with subtle white border */}
            <circle
              cx={0}
              cy={0}
              r={dotRadius}
              fill={palette.unselectedDotFill}
              stroke="#ffffff"
              strokeWidth={0.8}
              className="pointer-events-none opacity-65"
            />
          </g>
        </g>
      );
    }

    // Active / Selected contour nodes
    const isClean = nodeStyle === 'clean';
    const isSmooth = node.type === 'smooth' || node.type === 'symmetric';

    // Compact screen-pixel dimensions (Clean vs Full)
    const anchorRadius = isSelected
      ? isClean
        ? 3.2
        : 3.8
      : isClean
      ? 2.3
      : 3.0;

    const ringRadius = anchorRadius + (isClean ? 2.0 : 2.2);
    const handleDotRadius = isClean ? 2.1 : 2.8;
    const anchorStrokeWidth = isClean ? 1.0 : 1.2;
    const handleLineStyle = isClean ? HANDLE_LINE_STYLE_CLEAN : HANDLE_LINE_STYLE_FULL;

    return (
      <g>
        {/* Anchor Node: Invisible generous hit box rendered underneath handle hit boxes so short handles remain grabbable */}
        {isNodeInteractive && (
          <g transform={`translate(${node.x}, ${node.y})`}>
            <g className="bezier-node-scale">
              <circle
                cx={0}
                cy={0}
                r={14}
                fill="transparent"
                className="cursor-pointer"
                pointerEvents="all"
                onPointerDown={(e) => {
                  if (e.pointerType === 'mouse' && e.button !== 0) return;
                  dragRef.current(e, contourId, node, 'node');
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  toggleRef.current(contourId, node.id);
                }}
              />
            </g>
          </g>
        )}

        {/* Control Handle Lines (handles shown if showHandles, or in node tool, or node is selected) */}
        {showHandles && (
          <>
            {node.handleIn && (
              <g>
                <line
                  x1={node.x}
                  y1={node.y}
                  x2={node.handleIn.x}
                  y2={node.handleIn.y}
                  stroke={isSelected ? palette.handleLineSelected : palette.handleLine}
                  // The width and dash lengths follow the same
                  // --bezier-node-scale variable as the node circles, so
                  // line and circles stay in proportion during wheel/pinch
                  // gestures (the variable is refreshed on live-zoom
                  // commit) and settle at 1 screen px afterwards. Without
                  // vector-effect the width is in canvas units and is
                  // scaled by the viewport zoom exactly like the circles'
                  // counter-scale, so the variable must be applied here.
                  style={handleLineStyle}
                  strokeOpacity={isSelected ? 0.9 : 0.6}
                />
                <g transform={`translate(${node.handleIn.x}, ${node.handleIn.y})`}>
                  <g className="bezier-node-scale">
                    {/* HandleIn Touch target */}
                    {isHandleInteractive && (
                      <circle
                        cx={0}
                        cy={0}
                        r={12}
                        fill="transparent"
                        className={isGlyphLocked ? 'cursor-default' : 'cursor-move'}
                        pointerEvents="all"
                        onPointerDown={(e) => {
                          if (e.pointerType === 'mouse' && e.button !== 0) return;
                          dragRef.current(e, contourId, node, 'handleIn');
                        }}
                      />
                    )}
                    {/* HandleIn Circle dot */}
                    <circle
                      cx={0}
                      cy={0}
                      r={handleDotRadius}
                      fill={palette.handleFill}
                      stroke="#ffffff"
                      strokeWidth={1.0}
                      className="pointer-events-none"
                    />
                  </g>
                </g>
              </g>
            )}
            {node.handleOut && (
              <g>
                <line
                  x1={node.x}
                  y1={node.y}
                  x2={node.handleOut.x}
                  y2={node.handleOut.y}
                  stroke={isSelected ? palette.handleLineSelected : palette.handleLine}
                  // Same --bezier-node-scale sizing as the handleIn line
                  // above: width and dashes track the node circles.
                  style={handleLineStyle}
                  strokeOpacity={isSelected ? 0.9 : 0.6}
                />
                <g transform={`translate(${node.handleOut.x}, ${node.handleOut.y})`}>
                  <g className="bezier-node-scale">
                    {/* HandleOut Touch target */}
                    {isHandleInteractive && (
                      <circle
                        cx={0}
                        cy={0}
                        r={12}
                        fill="transparent"
                        className={isGlyphLocked ? 'cursor-default' : 'cursor-move'}
                        pointerEvents="all"
                        onPointerDown={(e) => {
                          if (e.pointerType === 'mouse' && e.button !== 0) return;
                          dragRef.current(e, contourId, node, 'handleOut');
                        }}
                      />
                    )}
                    {/* HandleOut Circle dot */}
                    <circle
                      cx={0}
                      cy={0}
                      r={handleDotRadius}
                      fill={palette.handleFill}
                      stroke="#ffffff"
                      strokeWidth={1.0}
                      className="pointer-events-none"
                    />
                  </g>
                </g>
              </g>
            )}
          </>
        )}

        {/* Anchor Node Point Visual: Sleek dot with clear selection ring & geometric differentiation */}
        <g transform={`translate(${node.x}, ${node.y})`} className="pointer-events-none">
          <g className="bezier-node-scale">
            {/* Outer high-contrast highlight ring for selected node (retains shape) */}
            {isSelected &&
              (isSmooth ? (
                <circle
                  cx={0}
                  cy={0}
                  r={ringRadius}
                  fill="none"
                  stroke={palette.selectedRing}
                  strokeWidth={isClean ? 1.3 : 1.4}
                  strokeDasharray="2.5 1.8"
                />
              ) : (
                <rect
                  x={-ringRadius}
                  y={-ringRadius}
                  width={ringRadius * 2}
                  height={ringRadius * 2}
                  rx={1.2}
                  fill="none"
                  stroke={palette.selectedRing}
                  strokeWidth={isClean ? 1.3 : 1.4}
                  strokeDasharray="2.5 1.8"
                />
              ))}
            {/* Anchor Dot (Smooth = Circle, Corner = Square, Spiro = Constraint Marker) */}
            {spiroType ? (
              <>
                {spiroType === 'corner' ? (
                  <rect
                    x={-anchorRadius}
                    y={-anchorRadius}
                    width={anchorRadius * 2}
                    height={anchorRadius * 2}
                    fill={isSelected ? palette.selectedFill : '#f59e0b'}
                    stroke={palette.stroke}
                    strokeWidth={anchorStrokeWidth}
                  />
                ) : spiroType === 'g2' ? (
                  <polygon
                    points={`0,${-(anchorRadius + 1)} ${anchorRadius + 1},0 0,${anchorRadius + 1} ${-(anchorRadius + 1)},0`}
                    fill={isSelected ? palette.selectedFill : '#8b5cf6'}
                    stroke={palette.stroke}
                    strokeWidth={anchorStrokeWidth}
                  />
                ) : spiroType === 'left' ? (
                  <polygon
                    points={`${-(anchorRadius + 1.2)},0 ${anchorRadius + 0.8},${-(anchorRadius + 0.6)} ${anchorRadius + 0.8},${anchorRadius + 0.6}`}
                    fill={isSelected ? palette.selectedFill : '#10b981'}
                    stroke={palette.stroke}
                    strokeWidth={anchorStrokeWidth}
                  />
                ) : spiroType === 'right' ? (
                  <polygon
                    points={`${anchorRadius + 1.2},0 ${-(anchorRadius + 0.8)},${-(anchorRadius + 0.6)} ${-(anchorRadius + 0.8)},${anchorRadius + 0.6}`}
                    fill={isSelected ? palette.selectedFill : '#ec4899'}
                    stroke={palette.stroke}
                    strokeWidth={anchorStrokeWidth}
                  />
                ) : (
                  <>
                    <circle
                      cx={0}
                      cy={0}
                      r={anchorRadius + 1.4}
                      fill="none"
                      stroke="#06b6d4"
                      strokeWidth={0.9}
                    />
                    <circle
                      cx={0}
                      cy={0}
                      r={anchorRadius}
                      fill={isSelected ? palette.selectedFill : '#06b6d4'}
                      stroke={palette.stroke}
                      strokeWidth={anchorStrokeWidth}
                    />
                  </>
                )}
              </>
            ) : isSmooth ? (
              <circle
                cx={0}
                cy={0}
                r={anchorRadius}
                fill={isSelected ? palette.selectedFill : isClean ? palette.cleanFill : palette.smoothFill}
                stroke={palette.stroke}
                strokeWidth={anchorStrokeWidth}
              />
            ) : (
              <rect
                x={-anchorRadius}
                y={-anchorRadius}
                width={anchorRadius * 2}
                height={anchorRadius * 2}
                rx={0.6}
                fill={isSelected ? palette.selectedFill : palette.cornerFill}
                stroke={palette.stroke}
                strokeWidth={anchorStrokeWidth}
              />
            )}
          </g>
        </g>
      </g>
    );
  }
);

export interface ContourNodesGroupProps {
  contour: PathContour;
  isContourActive: boolean;
  isEraserNodeMode: boolean;
  eraserHoverPos: Point | null;
  eraserRadius: number;
  isNodeInteractive: boolean;
  isHandleInteractive: boolean;
  nodeStyle: 'clean' | 'full' | 'selected_only';
  isGlyphLocked: boolean;
  contourSelectedNodeId: string | null;
  contourSelectedNodeIdSet: Set<string> | null;
  dragRef: React.MutableRefObject<StartNodeOrHandleDragByContourId>;
  toggleRef: React.MutableRefObject<HandleToggleNodeType>;
  palette: AnchorPalette;
}

export const ContourNodesGroup: React.FC<ContourNodesGroupProps> = React.memo(
  ({
    contour,
    isContourActive,
    isEraserNodeMode,
    eraserHoverPos,
    eraserRadius,
    isNodeInteractive,
    isHandleInteractive,
    nodeStyle,
    isGlyphLocked,
    contourSelectedNodeId,
    contourSelectedNodeIdSet,
    dragRef,
    toggleRef,
    palette,
  }) => {
    const hasSpiro =
      Boolean(contour.spiroMeta?.enabled) &&
      contour.spiroMeta!.points.length === contour.nodes.length;

    return (
      <g>
        {contour.nodes.map((node, nodeIdx) => {
          const isSelected = contourSelectedNodeIdSet
            ? contourSelectedNodeIdSet.has(node.id)
            : contourSelectedNodeId === node.id;

          const isInsideEraser =
            isEraserNodeMode &&
            eraserHoverPos !== null &&
            Math.hypot(node.x - eraserHoverPos.x, node.y - eraserHoverPos.y) <= eraserRadius;

          const spiroType = hasSpiro ? contour.spiroMeta!.points[nodeIdx]?.type : undefined;

          return (
            <NodeControls
              key={node.id}
              node={node}
              contourId={contour.id}
              isSelected={isSelected}
              isContourActive={isContourActive}
              isEraserNodeMode={isEraserNodeMode}
              isInsideEraser={isInsideEraser}
              isNodeInteractive={isNodeInteractive}
              isHandleInteractive={isHandleInteractive}
              nodeStyle={nodeStyle}
              showHandles={isHandleInteractive}
              isGlyphLocked={isGlyphLocked}
              dragRef={dragRef}
              toggleRef={toggleRef}
              palette={palette}
              spiroType={spiroType}
            />
          );
        })}
      </g>
    );
  }
);
