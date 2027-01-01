import React from 'react';
import { PathContour, Point, ToolMode } from '../../types';
import {
  contoursToSvgPath,
  getContourSvgPath,
  getContoursBoundingBox,
} from '../../utils/path';
import { liveInvZoomCalc } from './viewportStore';

interface SimplifyPreviewOverlayProps {
  simplifyPreviewContours?: PathContour[] | null;
  isLight: boolean;
  zoom: number;
}

export const SimplifyPreviewOverlay: React.FC<SimplifyPreviewOverlayProps> = ({
  simplifyPreviewContours,
  isLight,
  zoom,
}) => {
  if (!simplifyPreviewContours || simplifyPreviewContours.length === 0) return null;

  return (
    <g id="simplify-preview-overlay" className="pointer-events-none select-none">
      {simplifyPreviewContours.map((contour) => {
        const d = getContourSvgPath(contour);
        if (!d) return null;
        return (
          <g key={`simplify-preview-${contour.id}`}>
            <path
              d={d}
              fill="none"
              stroke={isLight ? '#0284c7' : '#38bdf8'}
              strokeWidth={2}
              strokeDasharray="6 3"
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {contour.nodes.map((node) => (
              <circle
                key={`simplify-pt-${node.id}`}
                cx={node.x}
                cy={node.y}
                r={3.2 / Math.max(0.25, zoom)}
                fill={isLight ? '#0284c7' : '#38bdf8'}
                stroke="#ffffff"
                strokeWidth={1 / Math.max(0.25, zoom)}
              />
            ))}
          </g>
        );
      })}
    </g>
  );
};

interface CanvasStageDrawingOverlaysProps {
  marqueeSelection: { start: Point; current: Point } | null;
  selectionColor: string;
  zoom: number;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  isOutlineMode: boolean;
  inkFillColor: string;
  isLight: boolean;
  stabilizerOverlayRef?: React.RefObject<SVGGElement | null>;
  activeEraserPathRef: React.RefObject<SVGPathElement | null>;
  activeEraserGuideRef?: React.RefObject<SVGPathElement | null>;
  eraserSize: number;
  eraserMode: 'stroke' | 'cut' | 'all' | 'node';
  eraserStraightMode: boolean;
  isEraserStraightDrag: boolean;
  isShapeTool: boolean;
  activeShapeContours: PathContour[];
  toolMode: ToolMode;
  shapeStartPoint?: Point | null;
  shapeCurrentPoint?: Point | null;
}

export const CanvasStageDrawingOverlays: React.FC<CanvasStageDrawingOverlaysProps> = ({
  marqueeSelection,
  selectionColor,
  zoom,
  activeBrushPathRef,
  isOutlineMode,
  inkFillColor,
  isLight,
  stabilizerOverlayRef,
  activeEraserPathRef,
  activeEraserGuideRef,
  eraserSize,
  eraserMode,
  eraserStraightMode,
  isEraserStraightDrag,
  isShapeTool,
  activeShapeContours,
  toolMode,
  shapeStartPoint,
  shapeCurrentPoint,
}) => (
  <>
    {/* Marquee Selection Box */}
    {marqueeSelection && (
      <rect
        x={Math.min(marqueeSelection.start.x, marqueeSelection.current.x)}
        y={Math.min(marqueeSelection.start.y, marqueeSelection.current.y)}
        width={Math.abs(marqueeSelection.current.x - marqueeSelection.start.x)}
        height={Math.abs(marqueeSelection.current.y - marqueeSelection.start.y)}
        fill="rgba(16, 185, 129, 0.14)"
        stroke={selectionColor}
        strokeWidth={1.5 / Math.max(0.1, zoom)}
        strokeDasharray="4 2"
        pointerEvents="none"
      />
    )}

    {/* Active Brush Stroke in-progress */}
    <path
      ref={activeBrushPathRef}
      d=""
      fill={isOutlineMode ? 'none' : inkFillColor}
      stroke={isOutlineMode ? (isLight ? '#0284c7' : '#38bdf8') : 'none'}
      strokeWidth={isOutlineMode ? 1.5 : 0}
      vectorEffect={isOutlineMode ? 'non-scaling-stroke' : undefined}
      fillRule="nonzero"
      pointerEvents="none"
    />

    {/* Pulled-String Brush Stabilizer Tether Overlay (DOM-driven) */}
    {stabilizerOverlayRef && (
      <g
        ref={stabilizerOverlayRef}
        style={{ display: 'none' }}
        pointerEvents="none"
        aria-hidden="true"
      >
        <circle
          data-role="ring"
          cx={0}
          cy={0}
          r={0}
          fill="none"
          stroke={isLight ? '#059669' : '#34d399'}
          strokeOpacity={0.45}
        />
        <line
          data-role="line"
          x1={0}
          y1={0}
          x2={0}
          y2={0}
          stroke={isLight ? '#d97706' : '#fbbf24'}
          strokeLinecap="round"
        />
        <circle
          data-role="dot"
          cx={0}
          cy={0}
          r={0}
          fill={isLight ? '#059669' : '#34d399'}
        />
        <circle
          data-role="cursor"
          cx={0}
          cy={0}
          r={0}
          fill={isLight ? '#d97706' : '#fbbf24'}
        />
      </g>
    )}

    {/* Active Cut Eraser Stroke in-progress */}
    <path
      ref={activeEraserPathRef}
      d=""
      fill="none"
      stroke="#f43f5e"
      strokeWidth={Math.max(4, eraserSize)}
      strokeLinecap={eraserMode === 'cut' && (eraserStraightMode || isEraserStraightDrag) ? 'butt' : 'round'}
      strokeLinejoin={eraserMode === 'cut' && (eraserStraightMode || isEraserStraightDrag) ? 'miter' : 'round'}
      strokeOpacity={0.65}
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
        strokeOpacity={0.95}
        pointerEvents="none"
      />
    )}

    {/* Active Shape in-progress */}
    {isShapeTool && activeShapeContours.length > 0 && (() => {
      const previewBox = getContoursBoundingBox(activeShapeContours);
      const dimLabel =
        toolMode === 'line' && shapeStartPoint && shapeCurrentPoint
          ? (() => {
              const dx = shapeCurrentPoint.x - shapeStartPoint.x;
              const dy = shapeCurrentPoint.y - shapeStartPoint.y;
              const len = Math.round(Math.hypot(dx, dy));
              const deg = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI) * 10) / 10;
              return `L:${len}  ${deg}°`;
            })()
          : `${Math.round(previewBox.width)} × ${Math.round(previewBox.height)}`;
      const badgeW = Math.max(82, dimLabel.length * 7.2 + 16);
      return (
        <g pointerEvents="none">
          <path
            d={contoursToSvgPath(activeShapeContours)}
            fill={isOutlineMode ? 'none' : selectionColor}
            fillOpacity={isOutlineMode ? 0 : 0.22}
            stroke={selectionColor}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            fillRule="evenodd"
          />
          <g transform={`translate(${previewBox.centerX}, ${previewBox.minY})`}>
            <g style={{ transform: `translate(0px, ${liveInvZoomCalc(-14)})` }}>
              <g className="fcs-live-scale">
                <rect
                  x={-badgeW / 2}
                  y={-11}
                  width={badgeW}
                  height={20}
                  rx={6}
                  fill={selectionColor}
                  stroke="#ffffff"
                  strokeWidth={1.25}
                  vectorEffect="non-scaling-stroke"
                />
              </g>
              <text
                x={0}
                y={-1}
                textAnchor="middle"
                dominantBaseline="central"
                fill="#ffffff"
                style={{ fontSize: liveInvZoomCalc(11) }}
                fontWeight="bold"
                fontFamily="ui-monospace, SFMono-Regular, monospace"
              >
                {dimLabel}
              </text>
            </g>
          </g>
        </g>
      );
    })()}
  </>
);
