import React, { useSyncExternalStore } from 'react';
import { ToolMode } from '../../../../types';
import { useHoverCanvasPos } from '../../hoverStore';
import { getLiveViewport, subscribeLiveZoom } from '../../viewportStore';

export const TOOL_LABELS: Partial<Record<ToolMode, string>> = {
  select: '選択',
  node: 'ノード',
  pen: 'ペン',
  brush: '筆ブラシ',
  eraser: '消去',
  fill: '塗りつぶし',
  ruler: '定規',
  hand: '手のひら',
  rect: '四角形',
  square: '正方形',
  ellipse: '楕円',
  circle: '正円',
  rounded_rect: '角丸四角',
  triangle: '三角形',
  triangle_down: '下向き三角',
  right_triangle: '直角三角',
  semicircle: '半円',
  ring: 'リング',
  pill: 'カプセル',
  parallelogram: '平行四辺形',
  crescent: '三日月',
  star: '星型',
  heart: 'ハート',
  sparkle: '4芒星',
  starburst: '8芒星',
  diamond: '菱形',
  polygon: '多角形',
  hexagon: '六角形',
  line: '直線',
  trace_adjust: '下絵調整',
};

const getLiveZoomOrNull = () => getLiveViewport()?.zoom ?? null;

export const StatusZoomPercent: React.FC<{ zoom: number }> = React.memo(({ zoom }) => {
  const liveZoom = useSyncExternalStore(subscribeLiveZoom, getLiveZoomOrNull);
  const resolved = liveZoom !== null && Number.isFinite(liveZoom) && liveZoom > 0 ? liveZoom : zoom;
  return <>{Math.round(resolved * 100)}%</>;
});

export const StatusHoverCoordinates: React.FC = React.memo(() => {
  const hoverCanvasPos = useHoverCanvasPos();
  const displayX = hoverCanvasPos ? Math.round(hoverCanvasPos.x) : null;
  const displayY = hoverCanvasPos ? Math.round(hoverCanvasPos.y) : null;
  return (
    <div className="font-mono text-[10.5px] tabular-nums shrink-0 min-w-[96px]">
      {hoverCanvasPos ? (
        <span>
          X:<strong className="text-emerald-700 dark:text-emerald-300 ml-0.5">{displayX}</strong>{' '}
          Y:<strong className="text-emerald-700 dark:text-emerald-300 ml-0.5">{displayY}</strong>
        </span>
      ) : (
        <span className="opacity-45">X: --- Y: ---</span>
      )}
    </div>
  );
});
