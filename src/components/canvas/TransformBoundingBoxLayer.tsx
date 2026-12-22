import React from 'react';
import { useLiveViewportZoom } from './viewportStore';

export interface SelContoursBBox {
  minX: number;
  minY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export type TransformHandle =
  | 'move'
  | 'rotate'
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w';

export interface TransformBoundingBoxLayerProps {
  toolMode: string;
  selectedContourIds: string[];
  selContoursBBox: SelContoursBBox | null;
  selectionColor: string;
  selectedContoursSvgPath?: string | null;
  rotateDisplayAngle: number | null;
  handleTransformPointerDown: (e: React.PointerEvent, handle: TransformHandle, ids?: string[]) => void;
  isGlyphLocked?: boolean;
}

const TransformBoundingBoxInner: React.FC<TransformBoundingBoxLayerProps> = React.memo(({
  selectedContourIds,
  selContoursBBox,
  selectionColor,
  rotateDisplayAngle,
  handleTransformPointerDown,
  isGlyphLocked = false,
}) => {
  // M6: keep the selection frame handles a constant screen size during pinch zoom.
  const zoom = useLiveViewportZoom();
  const bbox = selContoursBBox!;
  const safeZoom = Math.max(0.1, zoom);
  const pad = Math.min(8, 4 / safeZoom);
  const bx = bbox.minX - pad;
  const by = bbox.minY - pad;
  const bw = Math.max(12 / safeZoom, bbox.width + pad * 2);
  const bh = Math.max(12 / safeZoom, bbox.height + pad * 2);
  const cx = bbox.centerX;
  const cy = bbox.centerY;

  const hs = 10 / safeZoom; // constant screen-space handle size
  const rotStemDist = 32 / safeZoom;

  // Bound how far resize handle hitboxes reach inside the frame so narrow
  // strokes or zoomed-out views never let 'w'/'e' hijack the contour interior
  // or the center move handle.
  const cornerHitInX = Math.min(hs * 0.45, Math.max(2 / safeZoom, bw * 0.2));
  const cornerHitInY = Math.min(hs * 0.45, Math.max(2 / safeZoom, bh * 0.2));
  const edgeHitInX = Math.min(hs * 0.4, Math.max(2 / safeZoom, bw * 0.16));
  const edgeHitInY = Math.min(hs * 0.4, Math.max(2 / safeZoom, bh * 0.16));
  const edgeSpanX = Math.max(hs * 0.8, Math.min(hs * 2, bw - hs * 1.1));
  const edgeSpanY = Math.max(hs * 0.8, Math.min(hs * 2, bh - hs * 1.1));
  const showHorizontalEdgeHandles = bw >= hs * 2.4;
  const showVerticalEdgeHandles = bh >= hs * 2.4 && bw >= hs * 1.8;
  const centerHitRadius = Math.max(4 / safeZoom, Math.min(12 / safeZoom, Math.min(bw, bh) * 0.28));

  const handleBorderMovePointerDown = React.useCallback(
    (e: React.PointerEvent) => {
      if (isGlyphLocked || (e.pointerType === 'mouse' && e.button !== 0)) return;
      handleTransformPointerDown(e, 'move');
    },
    [handleTransformPointerDown, isGlyphLocked]
  );

  const handleControlPointerDown = React.useCallback(
    (e: React.PointerEvent<SVGGElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const handle = e.currentTarget.getAttribute('data-transform-handle') as TransformHandle | null;
      if (!handle) return;
      if (handle === 'move' && isGlyphLocked) return;
      handleTransformPointerDown(e, handle);
    },
    [handleTransformPointerDown, isGlyphLocked]
  );

  if (selectedContourIds.length === 0) return null;

  return (
    <g className="transform-bounding-box select-none">
      {/* Bounding Box Border & Drag-to-Move Stroke */}
      <rect
        x={bx}
        y={by}
        width={bw}
        height={bh}
        fill="none"
        stroke={selectionColor}
        strokeWidth={1 / safeZoom}
        strokeDasharray={`${4 / safeZoom} ${2 / safeZoom}`}
        className={isGlyphLocked ? 'cursor-default' : 'cursor-move'}
        pointerEvents={isGlyphLocked ? 'none' : 'stroke'}
        onPointerDown={handleBorderMovePointerDown}
      />

      {!isGlyphLocked && (
        <>
          {/* Rotation Connector Stem Line */}
          <line
            x1={cx}
            y1={by}
            x2={cx}
            y2={by - rotStemDist}
            stroke={selectionColor}
            strokeWidth={1.5 / safeZoom}
            strokeDasharray="3 2"
            pointerEvents="none"
          />

          {/* Rotation Grip Handle (Top-Center) */}
          <g
            data-transform-handle="rotate"
            className="cursor-grab active:cursor-grabbing"
            onPointerDown={handleControlPointerDown}
          >
            {/* Larger invisible hit area for touch/mouse */}
            <circle
              cx={cx}
              cy={by - rotStemDist}
              r={14 / safeZoom}
              fill="transparent"
            />
            <circle
              cx={cx}
              cy={by - rotStemDist}
              r={7 / safeZoom}
              fill={selectionColor}
              stroke="#ffffff"
              strokeWidth={1.8 / safeZoom}
            />
            {/* Inner rotation ring indicator */}
            <circle
              cx={cx}
              cy={by - rotStemDist}
              r={3.5 / safeZoom}
              fill="none"
              stroke="#ffffff"
              strokeWidth={1.2 / safeZoom}
              strokeDasharray="4 2"
            />
          </g>

      {/* 8 Resize Handles (Corner & Edge) */}
      {/* NW (Top-Left) */}
      <g data-transform-handle="nw" onPointerDown={handleControlPointerDown} className="cursor-nwse-resize">
        <rect x={bx - hs} y={by - hs} width={hs + cornerHitInX} height={hs + cornerHitInY} fill="transparent" />
        <rect
          x={bx - hs / 2}
          y={by - hs / 2}
          width={hs}
          height={hs}
          fill="#ffffff"
          stroke={selectionColor}
          strokeWidth={1.8 / safeZoom}
          rx={1.5 / safeZoom}
        />
      </g>

      {/* N (Top-Center) */}
      {showHorizontalEdgeHandles && (
        <g data-transform-handle="n" onPointerDown={handleControlPointerDown} className="cursor-ns-resize">
          <rect x={bx + bw / 2 - edgeSpanX / 2} y={by - hs} width={edgeSpanX} height={hs + edgeHitInY} fill="transparent" />
          <rect
            x={bx + bw / 2 - hs / 2}
            y={by - hs / 2}
            width={hs}
            height={hs}
            fill="#ffffff"
            stroke={selectionColor}
            strokeWidth={1.8 / safeZoom}
            rx={1.5 / safeZoom}
          />
        </g>
      )}

      {/* NE (Top-Right) */}
      <g data-transform-handle="ne" onPointerDown={handleControlPointerDown} className="cursor-nesw-resize">
        <rect x={bx + bw - cornerHitInX} y={by - hs} width={hs + cornerHitInX} height={hs + cornerHitInY} fill="transparent" />
        <rect
          x={bx + bw - hs / 2}
          y={by - hs / 2}
          width={hs}
          height={hs}
          fill="#ffffff"
          stroke={selectionColor}
          strokeWidth={1.8 / safeZoom}
          rx={1.5 / safeZoom}
        />
      </g>

      {/* E (Middle-Right) */}
      {showVerticalEdgeHandles && (
        <g data-transform-handle="e" onPointerDown={handleControlPointerDown} className="cursor-ew-resize">
          <rect x={bx + bw - edgeHitInX} y={by + bh / 2 - edgeSpanY / 2} width={hs + edgeHitInX} height={edgeSpanY} fill="transparent" />
          <rect
            x={bx + bw - hs / 2}
            y={by + bh / 2 - hs / 2}
            width={hs}
            height={hs}
            fill="#ffffff"
            stroke={selectionColor}
            strokeWidth={1.8 / safeZoom}
            rx={1.5 / safeZoom}
          />
        </g>
      )}

      {/* SE (Bottom-Right) */}
      <g data-transform-handle="se" onPointerDown={handleControlPointerDown} className="cursor-nwse-resize">
        <rect x={bx + bw - cornerHitInX} y={by + bh - cornerHitInY} width={hs + cornerHitInX} height={hs + cornerHitInY} fill="transparent" />
        <rect
          x={bx + bw - hs / 2}
          y={by + bh - hs / 2}
          width={hs}
          height={hs}
          fill="#ffffff"
          stroke={selectionColor}
          strokeWidth={1.8 / safeZoom}
          rx={1.5 / safeZoom}
        />
      </g>

      {/* S (Bottom-Center) */}
      {showHorizontalEdgeHandles && (
        <g data-transform-handle="s" onPointerDown={handleControlPointerDown} className="cursor-ns-resize">
          <rect x={bx + bw / 2 - edgeSpanX / 2} y={by + bh - edgeHitInY} width={edgeSpanX} height={hs + edgeHitInY} fill="transparent" />
          <rect
            x={bx + bw / 2 - hs / 2}
            y={by + bh - hs / 2}
            width={hs}
            height={hs}
            fill="#ffffff"
            stroke={selectionColor}
            strokeWidth={1.8 / safeZoom}
            rx={1.5 / safeZoom}
          />
        </g>
      )}

      {/* SW (Bottom-Left) */}
      <g data-transform-handle="sw" onPointerDown={handleControlPointerDown} className="cursor-nesw-resize">
        <rect x={bx - hs} y={by + bh - cornerHitInY} width={hs + cornerHitInX} height={hs + cornerHitInY} fill="transparent" />
        <rect
          x={bx - hs / 2}
          y={by + bh - hs / 2}
          width={hs}
          height={hs}
          fill="#ffffff"
          stroke={selectionColor}
          strokeWidth={1.8 / safeZoom}
          rx={1.5 / safeZoom}
        />
      </g>

      {/* W (Middle-Left) */}
      {showVerticalEdgeHandles && (
        <g data-transform-handle="w" onPointerDown={handleControlPointerDown} className="cursor-ew-resize">
          <rect x={bx - hs} y={by + bh / 2 - edgeSpanY / 2} width={hs + edgeHitInX} height={edgeSpanY} fill="transparent" />
          <rect
            x={bx - hs / 2}
            y={by + bh / 2 - hs / 2}
            width={hs}
            height={hs}
            fill="#ffffff"
            stroke={selectionColor}
            strokeWidth={1.8 / safeZoom}
            rx={1.5 / safeZoom}
          />
        </g>
      )}
        </>
      )}

      {/* Center Anchor Crosshair (rendered after resize handles so center drag-to-move keeps priority) */}
      <g
        data-transform-handle="move"
        className={isGlyphLocked ? 'cursor-default' : 'cursor-move group'}
        onPointerDown={handleControlPointerDown}
      >
        {!isGlyphLocked && (
          <circle cx={cx} cy={cy} r={centerHitRadius} fill="transparent" />
        )}
        <circle cx={cx} cy={cy} r={4 / safeZoom} fill={selectionColor} stroke="#ffffff" strokeWidth={1 / safeZoom} />
        <line x1={cx - 5 / safeZoom} y1={cy} x2={cx + 5 / safeZoom} y2={cy} stroke={selectionColor} strokeWidth={1 / safeZoom} />
        <line x1={cx} y1={cy - 5 / safeZoom} x2={cx} y2={cy + 5 / safeZoom} stroke={selectionColor} strokeWidth={1 / safeZoom} />
      </g>

      {/* HUD Dimension Tooltip (Width x Height, Rotation Angle) */}
      <g transform={`translate(${bx}, ${by + bh + 16 / safeZoom})`} className="pointer-events-none">
        <rect
          x={0}
          y={0}
          width={(rotateDisplayAngle !== null ? 156 : 108) / safeZoom}
          height={18 / safeZoom}
          rx={4 / safeZoom}
          fill="#0f172a"
          fillOpacity={0.85}
        />
        <text
          x={6 / safeZoom}
          y={12.5 / safeZoom}
          fill="#34d399"
          fontSize={10 / safeZoom}
          fontFamily="monospace"
          fontWeight="bold"
        >
          {Math.round(bbox.width)}×{Math.round(bbox.height)}px
          {rotateDisplayAngle !== null ? ` ∡${rotateDisplayAngle}°` : ''}
        </text>
      </g>
    </g>
  );
});

TransformBoundingBoxInner.displayName = 'TransformBoundingBoxInner';

export const TransformBoundingBoxLayer: React.FC<TransformBoundingBoxLayerProps> = React.memo((props) => {
  if (props.toolMode !== 'select' || props.selectedContourIds.length === 0 || !props.selContoursBBox) {
    return null;
  }
  return <TransformBoundingBoxInner {...props} />;
});

TransformBoundingBoxLayer.displayName = 'TransformBoundingBoxLayer';
