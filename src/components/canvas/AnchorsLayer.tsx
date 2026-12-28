import React, { useEffect, useRef, useState } from 'react';
import { GlyphAnchor, Point } from '../../types';
import { liveInvZoomCalc } from './viewportStore';

interface AnchorsLayerProps {
  anchors?: GlyphAnchor[];
  showAnchors: boolean;
  zoom?: number;
  isLight: boolean;
  isGlyphLocked?: boolean;
  screenToCanvas: (x: number, y: number) => Point;
  onChangeAnchors?: (anchors: GlyphAnchor[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  registerChildPointerDown?: (e: React.PointerEvent) => boolean;
  showCanvasToast?: (msg: string, sub?: string) => void;
}

export const AnchorsLayer: React.FC<AnchorsLayerProps> = React.memo(
  ({
    anchors = [],
    showAnchors,
    isLight,
    isGlyphLocked = false,
    screenToCanvas,
    onChangeAnchors,
    onCommitHistory,
    registerChildPointerDown,
    showCanvasToast,
  }) => {
    const [draggingState, setDraggingState] = useState<{
      id: string;
      x: number;
      y: number;
    } | null>(null);

    const screenToCanvasRef = useRef(screenToCanvas);
    screenToCanvasRef.current = screenToCanvas;
    const onChangeAnchorsRef = useRef(onChangeAnchors);
    onChangeAnchorsRef.current = onChangeAnchors;
    const onCommitHistoryRef = useRef(onCommitHistory);
    onCommitHistoryRef.current = onCommitHistory;
    const anchorsRef = useRef(anchors);
    anchorsRef.current = anchors;

    const dragSessionRef = useRef<{
      id: string;
      pointerId: number;
      startMouse: Point;
      startAnchor: Point;
      historyCommitted: boolean;
    } | null>(null);
    const pendingDragPosRef = useRef<{ id: string; x: number; y: number } | null>(null);
    const latestDragPosRef = useRef<{ id: string; x: number; y: number } | null>(null);
    const dragRafRef = useRef<number | null>(null);

    const cancelActiveDrag = useRef(() => {});
    cancelActiveDrag.current = () => {
      if (dragRafRef.current !== null) {
        cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = null;
      }
      pendingDragPosRef.current = null;
      latestDragPosRef.current = null;
      dragSessionRef.current = null;
      setDraggingState(null);
    };

    useEffect(() => {
      if (!draggingState) return;
      const stillValid =
        showAnchors && !isGlyphLocked && anchors.some((a) => a.id === draggingState.id);
      if (!stillValid) {
        cancelActiveDrag.current();
      }
    }, [showAnchors, isGlyphLocked, anchors, draggingState]);

    const isDragging = draggingState !== null;

    useEffect(() => {
      if (!isDragging) return;
      const flushDragPos = () => {
        const pending = pendingDragPosRef.current;
        pendingDragPosRef.current = null;
        if (pending) {
          latestDragPosRef.current = pending;
          setDraggingState(pending);
        }
        return pending;
      };

      const handleMove = (ev: PointerEvent) => {
        const sess = dragSessionRef.current;
        if (!sess || sess.pointerId !== ev.pointerId) return;
        const curr = screenToCanvasRef.current(ev.clientX, ev.clientY);
        const dx = curr.x - sess.startMouse.x;
        const dy = curr.y - sess.startMouse.y;
        const nextX = Math.round(sess.startAnchor.x + dx);
        const nextY = Math.round(sess.startAnchor.y + dy);
        if (!sess.historyCommitted && (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5)) {
          onCommitHistoryRef.current?.();
          sess.historyCommitted = true;
        }
        const next = { id: sess.id, x: nextX, y: nextY };
        pendingDragPosRef.current = next;
        latestDragPosRef.current = next;
        if (dragRafRef.current === null) {
          // Leading-edge synchronous commit + same-frame rAF coalescing
          let didRunSync = false;
          const rafId = requestAnimationFrame(() => {
            didRunSync = true;
            dragRafRef.current = null;
            flushDragPos();
          });
          if (!didRunSync) {
            dragRafRef.current = rafId;
            flushDragPos();
          }
        }
      };

      const handleUp = (ev: PointerEvent) => {
        const sess = dragSessionRef.current;
        if (sess && sess.pointerId !== ev.pointerId) return;
        if (dragRafRef.current !== null) {
          cancelAnimationFrame(dragRafRef.current);
          dragRafRef.current = null;
        }
        const pendingFinal = pendingDragPosRef.current;
        pendingDragPosRef.current = null;
        const finalPos = pendingFinal ?? latestDragPosRef.current;
        latestDragPosRef.current = null;
        dragSessionRef.current = null;
        setDraggingState(null);
        if (!sess) {
          return;
        }
        if (finalPos && sess.historyCommitted && onChangeAnchorsRef.current) {
          const next = anchorsRef.current.map((a) =>
            a.id === finalPos.id ? { ...a, x: finalPos.x, y: finalPos.y } : a
          );
          onChangeAnchorsRef.current(next, { skipHistory: true });
        }
      };

      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleUp);
      return () => {
        if (dragRafRef.current !== null) {
          cancelAnimationFrame(dragRafRef.current);
          dragRafRef.current = null;
        }
        pendingDragPosRef.current = null;
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', handleUp);
      };
    }, [isDragging]);

    if (!showAnchors || anchors.length === 0) return null;

    return (
      <g id="glyph-anchors-layer" className="select-none">
        {anchors.map((anchor) => {
          const isBase = !anchor.role || anchor.role === 'base';
          const isDakuten = anchor.role === 'dakuten' || anchor.role === 'handakuten';
          const color = isBase
            ? isLight
              ? '#059669'
              : '#34d399'
            : isDakuten
            ? isLight
              ? '#d97706'
              : '#fbbf24'
            : isLight
            ? '#7c3aed'
            : '#a78bfa';

          const x = draggingState?.id === anchor.id ? draggingState.x : anchor.x;
          const y = draggingState?.id === anchor.id ? draggingState.y : anchor.y;
          const r = 6;
          const arm = 10;
          const sw = 1.6;
          const labelW = Math.max(28, (anchor.name.length + 2) * 6.5);
          const labelH = 13;

          return (
            <g
              key={anchor.id}
              transform={`translate(${x}, ${y})`}
              className={isGlyphLocked || !onChangeAnchors ? 'pointer-events-none' : 'cursor-move'}
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                if (registerChildPointerDown && !registerChildPointerDown(e)) return;
                e.stopPropagation();
                if (isGlyphLocked || !onChangeAnchors) {
                  showCanvasToast?.('編集ロック中です');
                  return;
                }
                const startMouse = screenToCanvas(e.clientX, e.clientY);
                const initPos = { id: anchor.id, x: anchor.x, y: anchor.y };
                latestDragPosRef.current = initPos;
                dragSessionRef.current = {
                  id: anchor.id,
                  pointerId: e.pointerId,
                  startMouse,
                  startAnchor: { x: anchor.x, y: anchor.y },
                  historyCommitted: false,
                };
                setDraggingState(initPos);
              }}
            >
              {/* Constant screen-size centered marker */}
              <g className="fcs-live-scale">
                {/* Generous invisible hit area */}
                <circle cx={0} cy={0} r={16} fill="transparent" />

                {/* Crosshair */}
                <line x1={-arm} y1={0} x2={arm} y2={0} stroke={color} strokeWidth={sw} strokeOpacity={0.8} />
                <line x1={0} y1={-arm} x2={0} y2={arm} stroke={color} strokeWidth={sw} strokeOpacity={0.8} />

                {/* Marker shape: diamond for base, circle for mark */}
                {isBase ? (
                  <polygon
                    points={`0,${-r} ${r},0 0,${r} ${-r},0`}
                    fill={color}
                    fillOpacity={0.25}
                    stroke={color}
                    strokeWidth={sw}
                  />
                ) : (
                  <circle
                    cx={0}
                    cy={0}
                    r={r}
                    fill={color}
                    fillOpacity={0.25}
                    stroke={color}
                    strokeWidth={sw}
                  />
                )}
              </g>

              {/* Compact label */}
              <g style={{ transform: `translate(${liveInvZoomCalc(8 + labelW / 2)}, ${liveInvZoomCalc(-10.5)})` }}>
                <g className="fcs-live-scale">
                  <rect
                    x={-labelW / 2}
                    y={-labelH / 2}
                    width={labelW}
                    height={labelH}
                    rx={3}
                    fill={isLight ? '#ffffff' : '#0f1713'}
                    fillOpacity={0.92}
                    stroke={color}
                    strokeWidth={0.9}
                  />
                  <text
                    x={0}
                    y={0.5}
                    fontSize={9.5}
                    fontWeight={700}
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    fill={color}
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {anchor.role && anchor.role !== 'base' ? `_${anchor.name}` : anchor.name}
                  </text>
                </g>
              </g>
            </g>
          );
        })}
      </g>
    );
  }
);

AnchorsLayer.displayName = 'AnchorsLayer';

