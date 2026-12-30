import React, { useEffect, useRef, useState } from 'react';
import { TraceSettings, ToolMode } from '../../types';
import { computeTraceCharMetrics } from './traceCharMetrics';
import { TRACE_DEFAULT_OPACITY } from './traceOptions';
import { resolveBaselineY } from '../../utils/font/constants';
import { liveInvZoomCalc } from './viewportStore';

// Corner handles only. All four corners scale from the center by the
// pointer distance ratio, so no edge (n/s/e/w) handle exists.
export type TraceResizeHandle = 'nw' | 'ne' | 'se' | 'sw';

interface TraceReferenceLayerProps {
  traceSettings: TraceSettings;
  isLight: boolean;
  activeChar: string;
  selectedUnicode?: string;
  toolMode: ToolMode;
  unitsPerEm?: number;
  ascender?: number;
  advanceWidth?: number;
  onPointerDownImage?: (e: React.PointerEvent) => void;
  onPointerDownResize?: (e: React.PointerEvent, handle: TraceResizeHandle) => void;
  onDoubleClickReset?: () => void;
  isResizing?: boolean;
  onTraceImageError?: () => void;
  selectionColor?: string;
}

export const TraceReferenceLayer: React.FC<TraceReferenceLayerProps> = React.memo(
  ({
    traceSettings,
    isLight,
    activeChar,
    selectedUnicode,
    toolMode,
    unitsPerEm = 1000,
    ascender,
    advanceWidth,
    onPointerDownImage,
    onPointerDownResize,
    onDoubleClickReset,
    onTraceImageError,
    selectionColor,
  }) => {
    // Live-zoom sizing is done with the --fcs-live-inv-zoom CSS variable
    // (written directly to the <svg> by useLiveZoomCssVars) instead of
    // subscribing through useLiveViewportZoom, so this layer tracks
    // wheel/pinch gestures without re-rendering. It only renders while a
    // trace image or character underdrawing is enabled.
    const upm = unitsPerEm || 1000;
    const half = upm / 2;
    const baselineY = resolveBaselineY(ascender, upm);

    const scale = traceSettings.scale ?? 1;
    const offsetX = traceSettings.offsetX ?? 0;
    const offsetY = traceSettings.offsetY ?? 0;
    const isAdjustMode = toolMode === 'trace_adjust';

    const charToRender = traceSettings.text || activeChar || 'あ';
    const {
      anchorX,
      effectiveFontSize,
      effectiveY,
      dominantBaseline,
      charBoxSize,
      charBoxX,
      charBoxY,
    } = computeTraceCharMetrics({
      charToRender,
      unitsPerEm: upm,
      fontSize: traceSettings.fontSize,
      advanceWidth,
      baselineY,
    });

    const fontFamily = traceSettings.fontFamily || "'Noto Sans JP', sans-serif";

    const unicodeNum = selectedUnicode != null ? Number(selectedUnicode) : null;
    const currentImageSrc =
      (unicodeNum !== null && !Number.isNaN(unicodeNum)
        ? traceSettings.charImages?.[unicodeNum]
        : undefined) || traceSettings.imageSrc;

    // Image natural size, measured on load so a non-square image gets a
    // frame that matches its real aspect ratio instead of a square.
    const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);
    const [imageLoadFailed, setImageLoadFailed] = useState(false);
    const reportedImageErrorRef = useRef<string | null>(null);

    useEffect(() => {
      setImageLoadFailed(false);
      reportedImageErrorRef.current = null;
      if (!currentImageSrc) {
        setImageSize(null);
        return;
      }
      let cancelled = false;
      const img = new Image();
      img.onload = () => {
        if (!cancelled && img.naturalWidth > 0 && img.naturalHeight > 0) {
          setImageSize({ width: img.naturalWidth, height: img.naturalHeight });
        }
      };
      img.onerror = () => {
        if (!cancelled) setImageSize(null);
      };
      img.src = currentImageSrc;
      return () => {
        cancelled = true;
      };
    }, [currentImageSrc]);

    const handleImageError = () => {
      setImageLoadFailed(true);
      if (reportedImageErrorRef.current !== currentImageSrc) {
        reportedImageErrorRef.current = currentImageSrc ?? null;
        onTraceImageError?.();
      }
    };

    // Trace font loading: wait for the selected underdrawing font before
    // treating the render as ready, and report loading or failure.
    const [traceFontStatus, setTraceFontStatus] = useState<'ready' | 'loading' | 'error'>('ready');
    useEffect(() => {
      if (traceSettings.type !== 'char' || !traceSettings.enabled) return;
      if (typeof document === 'undefined' || !document.fonts) {
        setTraceFontStatus('ready');
        return;
      }
      let cancelled = false;
      setTraceFontStatus('loading');
      document.fonts
        .load(`400 ${effectiveFontSize}px ${fontFamily}`)
        .then(() => document.fonts.ready)
        .then(() => {
          if (!cancelled) setTraceFontStatus('ready');
        })
        .catch(() => {
          if (!cancelled) setTraceFontStatus('error');
        });
      return () => {
        cancelled = true;
      };
    }, [traceSettings.type, traceSettings.enabled, fontFamily, effectiveFontSize, charToRender]);

    if (!traceSettings.enabled) return null;

    // Center-anchored scale transformation around (half, half). The same
    // transform is applied to the content layer and to the handles layer.
    const contentTransform = `translate(${offsetX}, ${offsetY}) translate(${half}, ${half}) scale(${scale}) translate(${-half}, ${-half})`;

    // Image bounding box, fitted inside the EM square with the real aspect
    // ratio. A square image keeps the previous 0, 0, upm, upm frame.
    const aspect =
      imageSize && imageSize.width > 0 && imageSize.height > 0
        ? imageSize.width / imageSize.height
        : 1;
    const imgBoxW = aspect >= 1 ? upm : upm * aspect;
    const imgBoxH = aspect >= 1 ? upm / aspect : upm;
    const imgBoxX = (upm - imgBoxW) / 2;
    const imgBoxY = (upm - imgBoxH) / 2;

    const activeBoxX = traceSettings.type === 'char' ? charBoxX : imgBoxX;
    const activeBoxY = traceSettings.type === 'char' ? charBoxY : imgBoxY;
    const activeBoxW = traceSettings.type === 'char' ? charBoxSize : imgBoxW;
    const activeBoxH = traceSettings.type === 'char' ? charBoxSize : imgBoxH;

    const rotationDeg = traceSettings.rotation || 0;
    const isCharMode = traceSettings.type === 'char';
    // Rotate char underdrawings around their actual horizontal center (anchorX)
    // so narrow ASCII glyphs do not swing around the full EM center.
    const rotateCenterX = isCharMode ? anchorX : half;
    const rotateTransform =
      rotationDeg !== 0 ? `rotate(${rotationDeg}, ${rotateCenterX}, ${half})` : undefined;

    const flipH = !isCharMode && Boolean(traceSettings.flipH);
    const flipV = !isCharMode && Boolean(traceSettings.flipV);
    const flippedBoxX = flipH ? upm - (activeBoxX + activeBoxW) : activeBoxX;
    const flippedBoxY = flipV ? upm - (activeBoxY + activeBoxH) : activeBoxY;

    const rad = (rotationDeg * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);
    const rotatedCornersY = [
      [flippedBoxX, flippedBoxY],
      [flippedBoxX + activeBoxW, flippedBoxY],
      [flippedBoxX + activeBoxW, flippedBoxY + activeBoxH],
      [flippedBoxX, flippedBoxY + activeBoxH],
    ].map(([cx, cy]) => half + (cx - rotateCenterX) * sinR + (cy - half) * cosR);
    const visualTopY = Math.min(...rotatedCornersY);
    const visualBottomY = Math.max(...rotatedCornersY);
    const mod180 = ((rotationDeg % 180) + 180) % 180;
    const swapDiagCursors = Math.abs(mod180 - 90) < 45;
    const nwSeCursor = swapDiagCursors ? 'cursor-nesw-resize' : 'cursor-nwse-resize';
    const neSwCursor = swapDiagCursors ? 'cursor-nwse-resize' : 'cursor-nesw-resize';

    const handleStroke = selectionColor || (isLight ? '#0284c7' : '#38bdf8');
    const handleFill = isLight ? '#ffffff' : 'var(--fcs-canvas-bg, #0f172a)';
    const tagFill = selectionColor || (isLight ? '#0284c7' : '#0369a1');

    const tintColor = traceSettings.tintColor ?? 'none';
    const charFillColor =
      tintColor === 'blue'
        ? isLight ? '#2563eb' : '#60a5fa'
        : tintColor === 'red'
        ? isLight ? '#dc2626' : '#f87171'
        : tintColor === 'green'
        ? isLight ? '#059669' : '#34d399'
        : selectionColor || (isLight ? '#0284c7' : '#38bdf8');

    return (
      <>
        <g
          className="trace-reference-layer"
          opacity={traceSettings.opacity ?? TRACE_DEFAULT_OPACITY}
          transform={contentTransform}
        >
          {traceSettings.type === 'char' ? (
            <g transform={rotateTransform}>
              {/* Standard OpenType EM/Baseline Rendering without double-shrinking */}
              <text
                x={anchorX}
                y={effectiveY}
                textAnchor="middle"
                dominantBaseline={dominantBaseline}
                fontSize={effectiveFontSize}
                fontFamily={fontFamily}
                fill={charFillColor}
                className="font-normal pointer-events-none select-none"
              >
                {charToRender}
              </text>

              {/* In Trace Adjust Mode: Interactive Move Backdrop for Char */}
              {isAdjustMode && (
                <rect
                  x={charBoxX}
                  y={charBoxY}
                  width={charBoxSize}
                  height={charBoxSize}
                  fill="transparent"
                  stroke={handleStroke}
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                  strokeDasharray="6 4"
                  className="cursor-move pointer-events-auto transition-opacity hover:opacity-80"
                  onPointerDown={onPointerDownImage}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onDoubleClickReset?.();
                  }}
                />
              )}
            </g>
          ) : (
            (() => {
              if (!currentImageSrc) return null;

              const contrast = traceSettings.contrast ?? 1;
              const brightness = traceSettings.brightness ?? 1;
              const tintFilter =
                tintColor === 'blue'
                  ? 'sepia(100%) saturate(350%) hue-rotate(185deg)'
                  : tintColor === 'red'
                  ? 'sepia(100%) saturate(350%) hue-rotate(320deg)'
                  : tintColor === 'green'
                  ? 'sepia(100%) saturate(300%) hue-rotate(95deg)'
                  : '';
              const hasFilter =
                contrast !== 1 ||
                brightness !== 1 ||
                Boolean(traceSettings.grayscale) ||
                Boolean(traceSettings.invert) ||
                Boolean(tintFilter);
              const filterStyle: React.CSSProperties | undefined = hasFilter
                ? {
                    filter: [
                      contrast !== 1 ? `contrast(${contrast})` : '',
                      brightness !== 1 ? `brightness(${brightness})` : '',
                      traceSettings.grayscale ? 'grayscale(100%)' : '',
                      traceSettings.invert ? 'invert(100%)' : '',
                      tintFilter,
                    ]
                      .filter(Boolean)
                      .join(' '),
                  }
                : undefined;

              const flipTransform =
                flipH || flipV
                  ? ` translate(${half}, ${half}) scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1}) translate(${-half}, ${-half})`
                  : '';

              return (
                <g transform={rotateTransform}>
                  {imageLoadFailed ? (
                    <g>
                      <rect
                        x={imgBoxX}
                        y={imgBoxY}
                        width={imgBoxW}
                        height={imgBoxH}
                        fill="none"
                        stroke="#e11d48"
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                        strokeDasharray="6 4"
                      />
                      <text
                        x={half}
                        y={half}
                        textAnchor="middle"
                        dominantBaseline="central"
                        style={{ fontSize: liveInvZoomCalc(28) }}
                        fill="#e11d48"
                        fontFamily="sans-serif"
                        className="pointer-events-none select-none"
                      >
                        下絵画像を読み込めませんでした
                      </text>
                    </g>
                  ) : (
                    <g transform={flipTransform || undefined}>
                      <image
                        href={currentImageSrc}
                        x={imgBoxX}
                        y={imgBoxY}
                        width={imgBoxW}
                        height={imgBoxH}
                        preserveAspectRatio="xMidYMid meet"
                        style={filterStyle}
                        className="pointer-events-none select-none"
                        onError={handleImageError}
                      />
                    </g>
                  )}
                  {isAdjustMode && (
                    <rect
                      x={imgBoxX}
                      y={imgBoxY}
                      width={imgBoxW}
                      height={imgBoxH}
                      fill="transparent"
                      stroke={handleStroke}
                      strokeWidth={2}
                      vectorEffect="non-scaling-stroke"
                      strokeDasharray="6 4"
                      className="cursor-move pointer-events-auto transition-opacity hover:opacity-80"
                      onPointerDown={onPointerDownImage}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onDoubleClickReset?.();
                      }}
                    />
                  )}
                </g>
              );
            })()
          )}
        </g>

        {/* Handles, scale tag and font status live in a separate layer with
            the same transform but no opacity, so they stay fully visible
            even when the underdrawing is faint. */}
        <g transform={contentTransform}>
          {/* INTERACTIVE RESIZE BOUNDING BOX & CORNER HANDLES IN ADJUST MODE */}
          {isAdjustMode && (
            <g className="trace-adjust-handles pointer-events-auto select-none">
              {/* Center Cross Indicator */}
              <g transform={`translate(${rotateCenterX}, ${half})`}>
                <g className="fcs-live-scale">
                  <line
                    x1={-15}
                    y1={0}
                    x2={15}
                    y2={0}
                    stroke={handleStroke}
                    strokeWidth={1.5}
                    vectorEffect="non-scaling-stroke"
                  />
                  <line
                    x1={0}
                    y1={-15}
                    x2={0}
                    y2={15}
                    stroke={handleStroke}
                    strokeWidth={1.5}
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              </g>

              {/* Corner Resize Handles rotated to match frame */}
              <g transform={rotateTransform}>
                {/* Top-Left (NW) */}
                <g
                  data-trace-handle="nw"
                  transform={`translate(${activeBoxX}, ${activeBoxY})`}
                  className={nwSeCursor}
                  onPointerDown={(e) => onPointerDownResize?.(e, 'nw')}
                >
                  <g className="fcs-live-scale">
                    <rect
                      x={-9}
                      y={-9}
                      width={18}
                      height={18}
                      fill={handleFill}
                      stroke={handleStroke}
                      strokeWidth={2.5}
                      vectorEffect="non-scaling-stroke"
                      rx={3}
                      className="transition-opacity hover:opacity-75"
                    />
                  </g>
                </g>

                {/* Top-Right (NE) */}
                <g
                  data-trace-handle="ne"
                  transform={`translate(${activeBoxX + activeBoxW}, ${activeBoxY})`}
                  className={neSwCursor}
                  onPointerDown={(e) => onPointerDownResize?.(e, 'ne')}
                >
                  <g className="fcs-live-scale">
                    <rect
                      x={-9}
                      y={-9}
                      width={18}
                      height={18}
                      fill={handleFill}
                      stroke={handleStroke}
                      strokeWidth={2.5}
                      vectorEffect="non-scaling-stroke"
                      rx={3}
                      className="transition-opacity hover:opacity-75"
                    />
                  </g>
                </g>

                {/* Bottom-Right (SE) */}
                <g
                  data-trace-handle="se"
                  transform={`translate(${activeBoxX + activeBoxW}, ${activeBoxY + activeBoxH})`}
                  className={nwSeCursor}
                  onPointerDown={(e) => onPointerDownResize?.(e, 'se')}
                >
                  <g className="fcs-live-scale">
                    <rect
                      x={-9}
                      y={-9}
                      width={18}
                      height={18}
                      fill={handleFill}
                      stroke={handleStroke}
                      strokeWidth={2.5}
                      vectorEffect="non-scaling-stroke"
                      rx={3}
                      className="transition-opacity hover:opacity-75"
                    />
                  </g>
                </g>

                {/* Bottom-Left (SW) */}
                <g
                  data-trace-handle="sw"
                  transform={`translate(${activeBoxX}, ${activeBoxY + activeBoxH})`}
                  className={neSwCursor}
                  onPointerDown={(e) => onPointerDownResize?.(e, 'sw')}
                >
                  <g className="fcs-live-scale">
                    <rect
                      x={-9}
                      y={-9}
                      width={18}
                      height={18}
                      fill={handleFill}
                      stroke={handleStroke}
                      strokeWidth={2.5}
                      vectorEffect="non-scaling-stroke"
                      rx={3}
                      className="transition-opacity hover:opacity-75"
                    />
                  </g>
                </g>
              </g>

              {/* Scale % Tag at upright Top-Center of rotated Bounding Box */}
              <g transform={`translate(${rotateCenterX}, ${visualTopY})`} className="pointer-events-none">
                <g style={{ transform: `translate(0px, ${liveInvZoomCalc(-14)})` }}>
                <g className="fcs-live-scale">
                  <rect
                    x={-42}
                    y={-14}
                    width={84}
                    height={20}
                    rx={10}
                    fill={tagFill}
                    stroke="#ffffff"
                    strokeWidth={1.5}
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
                <text
                  x={0}
                  y={0}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#ffffff"
                  style={{ fontSize: liveInvZoomCalc(11) }}
                  fontWeight="bold"
                  fontFamily="sans-serif"
                >
                  {Math.round(scale * 100)}%
                </text>
                </g>
              </g>
            </g>
          )}

          {/* Trace font load status for character underdrawings */}
          {traceSettings.type === 'char' && traceFontStatus !== 'ready' && (
            <g transform={`translate(${rotateCenterX}, ${visualBottomY})`} className="pointer-events-none">
              <g style={{ transform: `translate(0px, ${liveInvZoomCalc(18)})` }}>
              <text
                x={0}
                y={0}
                textAnchor="middle"
                dominantBaseline="central"
                fill={traceFontStatus === 'error' ? '#e11d48' : isLight ? '#b45309' : '#fbbf24'}
                style={{ fontSize: liveInvZoomCalc(12) }}
                fontFamily="sans-serif"
              >
                {traceFontStatus === 'error'
                  ? '下絵フォント読込失敗（代替フォントで表示）'
                  : '下絵フォント読込中…'}
              </text>
              </g>
            </g>
          )}
        </g>
      </>
    );
  }
);
