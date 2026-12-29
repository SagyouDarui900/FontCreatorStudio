import React from 'react';
import { PathContour } from '../../types';
import { useHoverCanvasPos } from './hoverStore';
import { useLiveViewportZoom } from './viewportStore';
import {
  usePenMousePos,
  usePenInteractionMeta,
  getPenCloseThreshold,
  getPenReEditThreshold,
  PEN_CLOSE_MIN_NODES,
} from './penMouseStore';

export interface ActivePenPreviewLayerProps {
  activePenContour: PathContour | null;
  penSvgPath: string;
  penStrokeWidth: number;
  penCapStyle: 'round' | 'square' | 'butt';
  selectionColor: string;
  penMode?: 'bezier' | 'corner' | 'spiro';
}

export const ActivePenPreviewLayer: React.FC<ActivePenPreviewLayerProps> = React.memo(
  ({
    activePenContour,
    penSvgPath,
    penStrokeWidth,
    penCapStyle,
    selectionColor,
    penMode = 'bezier',
  }) => {
    const hoverCanvasPos = useHoverCanvasPos();
    // The close / re-edit thresholds and the on-screen sizes must use the
    // live zoom, not a React-state zoom prop: during a wheel zoom or a
    // pinch the state zoom is still the pre-gesture value until the
    // gesture commits, while the dispatcher's pointerdown check uses the
    // live zoomRef. Subscribing here re-renders only this layer when the
    // live zoom moves (throttled to 0.2% by the store). Before the store
    // is first synced, useLiveViewportZoom falls back to
    // INITIAL_LIVE_ZOOM, so no zoom prop is needed.
    const zoom = useLiveViewportZoom();
    // H12: the pen position comes from the pen-only external store, which
    // the dispatcher writes on every pen pointermove (no hover threshold
    // or rAF batching), so the rubber-band tracks the pointer immediately.
    const penMousePos = usePenMousePos();
    const penMeta = usePenInteractionMeta();
    if (!activePenContour) return null;

    const firstNode = activePenContour.nodes[0];
    const lastNode = activePenContour.nodes[activePenContour.nodes.length - 1];
    const mouseTarget = penMousePos || hoverCanvasPos;
    const closeThreshold = getPenCloseThreshold(zoom, penMeta.pointerType);
    const reEditThreshold = getPenReEditThreshold(zoom, penMeta.pointerType);

    const distToStart =
      firstNode && mouseTarget
        ? Math.hypot(mouseTarget.x - firstNode.x, mouseTarget.y - firstNode.y)
        : Infinity;
    const isNearStart =
      penMeta.isClosingPath ||
      (!penMeta.isDraggingHandle &&
        activePenContour.nodes.length >= PEN_CLOSE_MIN_NODES &&
        distToStart <= closeThreshold);

    const distToLast =
      lastNode && mouseTarget
        ? Math.hypot(mouseTarget.x - lastNode.x, mouseTarget.y - lastNode.y)
        : Infinity;
    const isNearLastToFlatten =
      penMode === 'bezier' &&
      !penMeta.isDraggingHandle &&
      !isNearStart &&
      Boolean(lastNode?.handleOut) &&
      distToLast <= reEditThreshold;

    const targetPoint = isNearStart && firstNode ? { x: firstNode.x, y: firstNode.y } : mouseTarget;
    const showNextSegmentRubberband = Boolean(
      lastNode &&
        targetPoint &&
        (!penMeta.isDraggingHandle || penMeta.isClosingPath)
    );

    const hasMirroredLastOut = Boolean(
      isNearStart &&
        lastNode &&
        !lastNode.handleOut &&
        lastNode.handleIn &&
        (lastNode.type === 'smooth' || lastNode.type === 'symmetric')
    );
    const hasMirroredFirstIn = Boolean(
      isNearStart &&
        firstNode &&
        !firstNode.handleIn &&
        firstNode.handleOut &&
        (firstNode.type === 'smooth' || firstNode.type === 'symmetric')
    );

    const previewLastOut = lastNode?.handleOut
      ? lastNode.handleOut
      : hasMirroredLastOut && lastNode?.handleIn
      ? {
          x: Number((lastNode.x - (lastNode.handleIn.x - lastNode.x)).toFixed(2)),
          y: Number((lastNode.y - (lastNode.handleIn.y - lastNode.y)).toFixed(2)),
        }
      : null;

    const previewFirstIn = firstNode?.handleIn
      ? firstNode.handleIn
      : hasMirroredFirstIn && firstNode?.handleOut
      ? {
          x: Number((firstNode.x - (firstNode.handleOut.x - firstNode.x)).toFixed(2)),
          y: Number((firstNode.y - (firstNode.handleOut.y - firstNode.y)).toFixed(2)),
        }
      : null;

    const hasBezierRubberband = Boolean(
      lastNode && (previewLastOut || (isNearStart && previewFirstIn))
    );
    const cp1 = previewLastOut ?? (lastNode ? { x: lastNode.x, y: lastNode.y } : { x: 0, y: 0 });
    const cp2 =
      isNearStart && previewFirstIn
        ? previewFirstIn
        : (targetPoint ?? { x: 0, y: 0 });
    const curvePathD =
      lastNode && targetPoint && hasBezierRubberband
        ? `M ${lastNode.x} ${lastNode.y} C ${cp1.x} ${cp1.y}, ${cp2.x} ${cp2.y}, ${targetPoint.x} ${targetPoint.y}`
        : null;

    const closedPreviewD =
      isNearStart && activePenContour.nodes.length >= 3 && firstNode && lastNode && penSvgPath
        ? hasBezierRubberband
          ? `${penSvgPath} C ${cp1.x} ${cp1.y}, ${cp2.x} ${cp2.y}, ${firstNode.x} ${firstNode.y} Z`
          : `${penSvgPath} L ${firstNode.x} ${firstNode.y} Z`
        : null;

    return (
      <g className="active-pen-in-progress pointer-events-none select-none">
        {/* Subtle closed fill preview when aiming at the start node */}
        {closedPreviewD && (
          <path
            d={closedPreviewD}
            fill={selectionColor}
            fillOpacity={0.09}
            stroke="none"
          />
        )}

        {/* Committed segments path */}
        {activePenContour.nodes.length > 1 && (
          <>
            {/* Translucent stroke width preview envelope */}
            <path
              d={penSvgPath}
              fill="none"
              stroke="#0284c7"
              strokeOpacity={0.22}
              strokeWidth={penStrokeWidth}
              strokeLinecap={penCapStyle}
              strokeLinejoin={penCapStyle === 'round' ? 'round' : 'miter'}
            />
            {/* Outer high-contrast white stroke */}
            <path
              d={penSvgPath}
              fill="none"
              stroke="#ffffff"
              strokeWidth={4 / zoom}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Inner vibrant cyan path stroke */}
            <path
              d={penSvgPath}
              fill="none"
              stroke="#0284c7"
              strokeWidth={2.2 / zoom}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}

        {/* Rubber-band dynamic guide curve or line (hidden while pulling new vertex handles) */}
        {showNextSegmentRubberband && lastNode && targetPoint && (
          <g>
            {/* Rubberband cubic curve or straight line */}
            {curvePathD ? (
              <>
                <path
                  d={curvePathD}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth={3.5 / zoom}
                  strokeDasharray="5 3"
                />
                <path
                  d={curvePathD}
                  fill="none"
                  stroke={isNearStart ? selectionColor : '#0ea5e9'}
                  strokeWidth={2 / zoom}
                  strokeDasharray="5 3"
                />
              </>
            ) : (
              <>
                <line
                  x1={lastNode.x}
                  y1={lastNode.y}
                  x2={targetPoint.x}
                  y2={targetPoint.y}
                  stroke="#ffffff"
                  strokeWidth={3.5 / zoom}
                  strokeDasharray="5 3"
                />
                <line
                  x1={lastNode.x}
                  y1={lastNode.y}
                  x2={targetPoint.x}
                  y2={targetPoint.y}
                  stroke={isNearStart ? selectionColor : '#0ea5e9'}
                  strokeWidth={2 / zoom}
                  strokeDasharray="5 3"
                />
              </>
            )}

            {/* Ghost node preview at cursor location */}
            {!isNearStart && !isNearLastToFlatten && !penMeta.isDraggingHandle && (
              <g transform={`translate(${targetPoint.x}, ${targetPoint.y})`}>
                <circle
                  r={6 / zoom}
                  fill="#0ea5e9"
                  fillOpacity={0.2}
                  stroke="#ffffff"
                  strokeWidth={1.2 / zoom}
                  strokeDasharray="3 2"
                />
                <circle r={2.5 / zoom} fill="#0284c7" stroke="#ffffff" strokeWidth={1.0 / zoom} />
                {penMeta.isShiftLocked && (
                  <g transform={`translate(${14 / zoom}, ${-12 / zoom})`}>
                    <rect
                      x={0}
                      y={-8 / zoom}
                      width={26 / zoom}
                      height={14 / zoom}
                      rx={3 / zoom}
                      fill="#0f172a"
                      fillOpacity={0.85}
                    />
                    <text
                      x={13 / zoom}
                      y={2 / zoom}
                      fill="#38bdf8"
                      fontSize={8.5 / zoom}
                      fontWeight="bold"
                      textAnchor="middle"
                      fontFamily="monospace"
                    >
                      45°
                    </text>
                  </g>
                )}
              </g>
            )}

            {/* Last node corner-conversion cue when hovering over an anchor with handleOut */}
            {isNearLastToFlatten && (
              <g transform={`translate(${lastNode.x}, ${lastNode.y})`}>
                <circle r={11 / zoom} fill="#f59e0b" fillOpacity={0.22} stroke="#f59e0b" strokeWidth={1.6 / zoom} />
                <g transform={`translate(0, ${-20 / zoom})`}>
                  <rect
                    x={-52 / zoom}
                    y={-9 / zoom}
                    width={104 / zoom}
                    height={16 / zoom}
                    rx={4 / zoom}
                    fill="#451a03"
                    stroke="#f59e0b"
                    strokeWidth={1 / zoom}
                  />
                  <text
                    x={0}
                    y={2.5 / zoom}
                    fill="#fde68a"
                    fontSize={8.5 / zoom}
                    fontWeight="bold"
                    textAnchor="middle"
                    fontFamily="sans-serif"
                  >
                    クリックで直線(角)に切替
                  </text>
                </g>
              </g>
            )}

            {/* Near start / Close path indicator badge */}
            {isNearStart && firstNode && (
              <g transform={`translate(${firstNode.x}, ${firstNode.y})`}>
                <circle r={14 / zoom} fill={selectionColor} fillOpacity={0.2} />
                <circle r={10 / zoom} fill={selectionColor} stroke="#ffffff" strokeWidth={2.5 / zoom} />
                <g transform={`translate(0, ${-22 / zoom})`}>
                  <rect
                    x={-52 / zoom}
                    y={-10 / zoom}
                    width={104 / zoom}
                    height={18 / zoom}
                    rx={4 / zoom}
                    fill="#022c22"
                    stroke="#34d399"
                    strokeWidth={1 / zoom}
                  />
                  <text
                    x={0}
                    y={3 / zoom}
                    fill="#6ee7b7"
                    fontSize={9 / zoom}
                    fontWeight="bold"
                    textAnchor="middle"
                    fontFamily="sans-serif"
                  >
                    {penMeta.isClosingPath
                      ? 'ドラッグで閉じる曲線調整'
                      : penMeta.pointerType === 'touch'
                      ? 'タップで閉じる'
                      : 'クリックで閉じる'}
                  </text>
                </g>
              </g>
            )}
          </g>
        )}

        {/* Real-time Bezier Handle Lines and Anchor Controls for In-Progress Pen Nodes */}
        {activePenContour.nodes.map((node) => {
          return (
            <g key={`pen-handles-${node.id}`}>
              {node.handleIn && (
                <g>
                  <line
                    x1={node.x}
                    y1={node.y}
                    x2={node.handleIn.x}
                    y2={node.handleIn.y}
                    stroke="#0284c7"
                    strokeWidth={1.2 / zoom}
                    strokeDasharray="3 2"
                  />
                  <circle
                    cx={node.handleIn.x}
                    cy={node.handleIn.y}
                    r={3.0 / zoom}
                    fill="#ffffff"
                    stroke="#0284c7"
                    strokeWidth={1.2 / zoom}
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
                    strokeWidth={1.2 / zoom}
                    strokeDasharray="3 2"
                  />
                  <circle
                    cx={node.handleOut.x}
                    cy={node.handleOut.y}
                    r={3.0 / zoom}
                    fill="#ffffff"
                    stroke="#f59e0b"
                    strokeWidth={1.2 / zoom}
                  />
                </g>
              )}
            </g>
          );
        })}

        {/* Nodes on active pen contour */}
        {activePenContour.nodes.map((node, idx) => {
          const isFirst = idx === 0;
          const isLast = idx === activePenContour.nodes.length - 1;
          return (
            <g key={node.id}>
              {/* Outer white ring */}
              <circle
                cx={node.x}
                cy={node.y}
                r={isFirst ? 5.6 / zoom : 4.5 / zoom}
                fill="#ffffff"
              />
              {/* Inner colored node */}
              <circle
                cx={node.x}
                cy={node.y}
                r={isFirst ? 4.2 / zoom : 3.2 / zoom}
                fill={isFirst ? selectionColor : isLast ? '#f59e0b' : '#0284c7'}
              />
              {/* First node indicator letter (hidden while close badge is displayed to prevent overlap) */}
              {isFirst && !isNearStart && (
                <text
                  x={node.x}
                  y={node.y - 9 / zoom}
                  fill={selectionColor}
                  fontSize={9.5 / zoom}
                  fontWeight="bold"
                  textAnchor="middle"
                  fontFamily="monospace"
                >
                  始点
                </text>
              )}
            </g>
          );
        })}
      </g>
    );
  }
);
