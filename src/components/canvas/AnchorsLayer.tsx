import React, { useEffect, useRef, useState } from 'react';
import { GlyphAnchor, Point } from '../../types';

interface AnchorsLayerProps {
  anchors?: GlyphAnchor[];
  showAnchors: boolean;
  zoom: number;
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
    zoom,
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
      startMouse: Point;
      startAnchor: Point;
      historyCommitted: boolean;
    } | null>(null);

    useEffect(() => {
      if (!draggingState) return;
      const handleMove = (ev: PointerEvent) => {
        const sess = dragSessionRef.current;
        if (!sess) return;
        const curr = screenToCanvasRef.current(ev.clientX, ev.clientY);
        const dx = curr.x - sess.startMouse.x;
        const dy = curr.y - sess.startMouse.y;
        const nextX = Math.round(sess.startAnchor.x + dx);
        const nextY = Math.round(sess.startAnchor.y + dy);
        if (!sess.historyCommitted && (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5)) {
          onCommitHistoryRef.current?.();
          sess.historyCommitted = true;
        }
        setDraggingState({ id: sess.id, x: nextX, y: nextY });
      };

      const handleUp = () => {
        const sess = dragSessionRef.current;
        if (!sess) {
          setDraggingState(null);
          return;
        }
        dragSessionRef.current = null;
        setDraggingState((latest) => {
          if (latest && sess.historyCommitted && onChangeAnchorsRef.current) {
            const next = anchorsRef.current.map((a) =>
              a.id === latest.id ? { ...a, x: latest.x, y: latest.y } : a
            );
            onChangeAnchorsRef.current(next, { skipHistory: true });
          }
          return null;
        });
      };

      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleUp);
      return () => {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', handleUp);
      };
    }, [draggingState !== null]);

    if (!showAnchors || anchors.length === 0) return null;

    const invZoom = 1 / Math.max(0.2, zoom || 1);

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
          const r = 6 * invZoom;
          const arm = 10 * invZoom;
          const sw = 1.6 * invZoom;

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
                dragSessionRef.current = {
                  id: anchor.id,
                  startMouse,
                  startAnchor: { x: anchor.x, y: anchor.y },
                  historyCommitted: false,
                };
                setDraggingState({ id: anchor.id, x: anchor.x, y: anchor.y });
              }}
            >
              {/* Generous invisible hit area */}
              <circle cx={0} cy={0} r={16 * invZoom} fill="transparent" />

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

              {/* Compact label */}
              <g transform={`translate(${10 * invZoom}, ${-8 * invZoom})`}>
                <rect
                  x={-2 * invZoom}
                  y={-9 * invZoom}
                  width={Math.max(28, (anchor.name.length + 2) * 6.5) * invZoom}
                  height={13 * invZoom}
                  rx={3 * invZoom}
                  fill={isLight ? '#ffffff' : '#0f1713'}
                  fillOpacity={0.92}
                  stroke={color}
                  strokeWidth={0.9 * invZoom}
                />
                <text
                  x={3 * invZoom}
                  y={1 * invZoom}
                  fontSize={9.5 * invZoom}
                  fontWeight={700}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  fill={color}
                >
                  {anchor.role && anchor.role !== 'base' ? `_${anchor.name}` : anchor.name}
                </text>
              </g>
            </g>
          );
        })}
      </g>
    );
  }
);

AnchorsLayer.displayName = 'AnchorsLayer';
