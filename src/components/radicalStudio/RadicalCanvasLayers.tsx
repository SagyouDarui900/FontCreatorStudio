import React, { useMemo } from 'react';
import { PathContour, Point, ToolMode } from '../../types';
import { getContoursBoundingBox } from '../../utils/path';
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

export const CanvasGrid = React.memo<{
  gridSize: number;
  isLight: boolean;
}>(({ gridSize, isLight }) => {
  const strokeColor = 'var(--fcs-grid-stroke, #c0d6cb)';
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

export const CanvasNodesLayer = React.memo<{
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
                  stroke="var(--fcs-selection-color, #10b981)"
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
              const nodeFill = isNodeSelected
                ? '#ef4444'
                : 'var(--fcs-selection-color, #10b981)';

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

export const RadicalGuideLayers: React.FC<{
  showNineBoxes: boolean;
  showKanjiGuides: boolean;
  showMetrics: boolean;
  baselineY: number;
}> = ({ showNineBoxes, showKanjiGuides, showMetrics, baselineY }) => (
  <>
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
          fill="var(--fcs-selection-color, #10b981)"
          fillOpacity={0.03}
          stroke="var(--fcs-selection-color, #10b981)"
          strokeWidth={1.5}
          strokeDasharray="5 5"
        />
        <text x={90} y={200} fill="var(--fcs-selection-color, #10b981)" fontSize={26} fontWeight="bold" opacity={0.6}>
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
  </>
);

export const RadicalPenActiveOverlay: React.FC<{
  toolMode: ToolMode;
  penSvgPath: string;
  activePenContour: PathContour | null;
  penMousePos: Point | null;
  isPenNearFirstNode: boolean;
  isPenDraggingHandle: boolean;
  zoom: number;
}> = ({
  toolMode,
  penSvgPath,
  activePenContour,
  penMousePos,
  isPenNearFirstNode,
  isPenDraggingHandle,
  zoom,
}) => (
  <>
    {/* Active Pen Path in-progress */}
    {penSvgPath && activePenContour && activePenContour.nodes.length > 1 && (
      <>
        {isPenNearFirstNode && activePenContour.nodes.length >= 3 && (
          <path
            d={`${penSvgPath} C ${(activePenContour.nodes[activePenContour.nodes.length - 1].handleOut ?? activePenContour.nodes[activePenContour.nodes.length - 1]).x} ${(activePenContour.nodes[activePenContour.nodes.length - 1].handleOut ?? activePenContour.nodes[activePenContour.nodes.length - 1]).y}, ${(activePenContour.nodes[0].handleIn ?? activePenContour.nodes[0]).x} ${(activePenContour.nodes[0].handleIn ?? activePenContour.nodes[0]).y}, ${activePenContour.nodes[0].x} ${activePenContour.nodes[0].y} Z`}
            fill="var(--fcs-selection-color, #10b981)"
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
          stroke="var(--fcs-selection-color, #10b981)"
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
                stroke="var(--fcs-selection-color, #10b981)"
                strokeWidth={2 / z}
                strokeDasharray={`${5 / z} ${3 / z}`}
              />
            ) : (
              <line
                x1={lastNode.x}
                y1={lastNode.y}
                x2={targetPt.x}
                y2={targetPt.y}
                stroke="var(--fcs-selection-color, #10b981)"
                strokeWidth={2 / z}
                strokeDasharray={`${5 / z} ${3 / z}`}
              />
            )}
            {!isPenNearFirstNode && (
              <circle
                cx={targetPt.x}
                cy={targetPt.y}
                r={4.5 / z}
                fill="var(--fcs-selection-color, #10b981)"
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
                fill="var(--fcs-selection-color, #10b981)"
                fillOpacity={0.2}
                stroke="var(--fcs-selection-color, #10b981)"
                strokeWidth={2.2 / z}
              />
            )}
          </g>
        );
      })()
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
              fill={isFirst ? '#ef4444' : isLast ? '#f59e0b' : 'var(--fcs-selection-color, #10b981)'}
              stroke="#ffffff"
              strokeWidth={1.5 / z}
            />
          </g>
        );
      })}
  </>
);
