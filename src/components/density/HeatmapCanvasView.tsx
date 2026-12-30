import React from 'react';
import { ZoomIn, ZoomOut, X, Zap } from 'lucide-react';
import { PathContour } from '../../types';
import { contoursToSvgPath, getSafeGlyphViewBox } from '../../utils/path';
import { CanvasMetricsMetadataInput, resolveCanvasMetrics } from '../../utils/font/constants';
import { GlyphDensityAnalysis, NodeDensityInfo } from '../../utils/quality';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';

export const MIN_HEATMAP_ZOOM = 0.4;
export const MAX_HEATMAP_ZOOM = 3.0;

export interface HeatmapCanvasViewProps {
  isLight: boolean;
  metadata?: CanvasMetricsMetadataInput;
  unitsPerEm?: number;
  zoomLevel: number;
  setZoomLevel: React.Dispatch<React.SetStateAction<number>>;
  showHeatmapNodes: boolean;
  setShowHeatmapNodes: React.Dispatch<React.SetStateAction<boolean>>;
  showHotspots: boolean;
  setShowHotspots: React.Dispatch<React.SetStateAction<boolean>>;
  showMetricsGuides: boolean;
  setShowMetricsGuides: React.Dispatch<React.SetStateAction<boolean>>;
  selectedNode: NodeDensityInfo | null;
  setSelectedNode: React.Dispatch<React.SetStateAction<NodeDensityInfo | null>>;
  selectedContourIndex: number | null;
  setSelectedContourIndex: React.Dispatch<React.SetStateAction<number | null>>;
  hoveredContourIndex: number | null;
  setHoveredContourIndex: React.Dispatch<React.SetStateAction<number | null>>;
  contours: PathContour[];
  densityAnalysis: GlyphDensityAnalysis;
  handleSimplifyContour: (contourIndex: number) => void;
  handleSimplifyNodeCluster: (node: NodeDensityInfo) => void;
}

export const HeatmapCanvasView: React.FC<HeatmapCanvasViewProps> = React.memo(({
  isLight,
  metadata,
  unitsPerEm,
  zoomLevel,
  setZoomLevel,
  showHeatmapNodes,
  setShowHeatmapNodes,
  showHotspots,
  setShowHotspots,
  showMetricsGuides,
  setShowMetricsGuides,
  selectedNode,
  setSelectedNode,
  selectedContourIndex,
  setSelectedContourIndex,
  hoveredContourIndex,
  setHoveredContourIndex,
  contours,
  densityAnalysis,
  handleSimplifyContour,
  handleSimplifyNodeCluster,
}) => {
  const { preferences } = useUserPreferences();
  const resolvedMetrics = resolveCanvasMetrics(metadata, unitsPerEm);
  const upm = resolvedMetrics.upm;
  const scale = upm / 1000;
  const viewBox = getSafeGlyphViewBox(contours, upm);
  const [vbX, vbY, vbW, vbH] = viewBox.split(' ').map(Number);
  const emMargin = Math.round(upm * 0.03);
  const center = upm / 2;
  return (
    <div className="flex-1 min-h-[340px] sm:min-h-[380px] lg:min-h-0 relative flex flex-col p-3 sm:p-4 bg-stone-900/5 dark:bg-black/30">
      {/* Floating Overlay Controls & Legend */}
      <div className="relative sm:absolute sm:top-6 sm:left-6 mb-2 sm:mb-0 z-10 flex flex-wrap items-center gap-2 pointer-events-auto">
        <div
          className={`px-2.5 sm:px-3 py-1.5 rounded-xl border text-[11px] font-semibold flex flex-wrap items-center gap-2 sm:gap-3 ${
            isLight ? 'bg-white/90 border-stone-200 text-stone-800' : 'bg-[var(--fcs-surface-inset)]/90 border-[var(--fcs-border)] text-emerald-100'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]"></span>
            <span>過密 (&lt;14px)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#f97316]"></span>
            <span>密集 (&lt;30px)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#eab308]"></span>
            <span>中度 (&lt;65px)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#10b981]"></span>
            <span>最適</span>
          </div>
        </div>

        {/* View Toggles */}
        <div
          className={`p-1 rounded-xl border shadow-md flex items-center gap-1 ${
            isLight ? 'bg-white/90 border-stone-200' : 'bg-[var(--fcs-surface-inset)]/90 border-[var(--fcs-border)]'
          }`}
        >
          <button
            onClick={() => setShowHeatmapNodes(!showHeatmapNodes)}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors ${
              showHeatmapNodes
                ? isLight
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-amber-900/60 text-amber-200'
                : 'text-stone-400'
            }`}
            title="アンカー点のヒートマップ色表示切替"
          >
            アンカー表示
          </button>
          <button
            onClick={() => setShowHotspots(!showHotspots)}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors ${
              showHotspots
                ? isLight
                  ? 'bg-rose-100 text-rose-900'
                  : 'bg-rose-900/60 text-rose-200'
                : 'text-stone-400'
            }`}
            title="密集ホットスポットのレーダー強調切替"
          >
            ホットスポット
          </button>
          <button
            onClick={() => setShowMetricsGuides(!showMetricsGuides)}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors ${
              showMetricsGuides
                ? isLight
                  ? 'bg-stone-200 text-stone-900'
                  : 'bg-stone-800 text-stone-200'
                : 'text-stone-400'
            }`}
            title="ベースライン・仮想ボディ等のガイド表示切替"
          >
            ガイド線
          </button>
        </div>
      </div>

      {/* Zoom Controls */}
      <div className="absolute bottom-3 left-3 sm:bottom-6 sm:left-6 z-10 flex items-center space-x-1 border rounded-xl p-1 shadow-md bg-white/90 dark:bg-[var(--fcs-surface-inset)]/90 border-stone-200 dark:border-[var(--fcs-border)]">
        <button
          onClick={() => setZoomLevel((z) => Math.max(MIN_HEATMAP_ZOOM, Math.round((z - 0.2) * 10) / 10))}
          className="p-1.5 rounded-lg hover:bg-stone-200 dark:hover:bg-[var(--fcs-surface-hover)] text-stone-700 dark:text-emerald-200"
          title="縮小"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span className="text-[11px] font-mono px-1 font-bold min-w-10 text-center">
          {Math.round(zoomLevel * 100)}%
        </span>
        <button
          onClick={() => setZoomLevel((z) => Math.min(MAX_HEATMAP_ZOOM, Math.round((z + 0.2) * 10) / 10))}
          className="p-1.5 rounded-lg hover:bg-stone-200 dark:hover:bg-[var(--fcs-surface-hover)] text-stone-700 dark:text-emerald-200"
          title="拡大"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => setZoomLevel(1.0)}
          className="px-2 py-1 rounded-lg text-[11px] font-semibold hover:bg-stone-200 dark:hover:bg-[var(--fcs-surface-hover)] text-stone-600 dark:text-emerald-300"
          title="100%リセット"
        >
          Reset
        </button>
      </div>

      {/* Selected Node / Contextual Inspector Popover */}
      {selectedNode && (
        <div
          className={`absolute bottom-6 ${
            preferences.swapSidebars ? 'left-6' : 'right-6'
          } z-20 p-3.5 rounded-xl border shadow-xl max-w-xs anim-slide-up max-sm:bottom-20 ${
            isLight ? 'bg-white/95 border-amber-300 text-stone-800' : 'bg-[var(--fcs-surface)]/95 border-amber-600/80 text-emerald-100'
          }`}
        >
          <div className="flex items-center justify-between pb-2 border-b border-stone-200 dark:border-[var(--fcs-border)] mb-2">
            <div className="flex items-center space-x-1.5">
              <span
                className="w-3 h-3 rounded-full"
                style={{ backgroundColor: selectedNode.color }}
              ></span>
              <span className="font-bold text-xs">
                輪郭 #{selectedNode.contourIndex + 1} • 点 #{selectedNode.nodeIndex + 1}
              </span>
            </div>
            <button
              onClick={() => setSelectedNode(null)}
              className="p-1 rounded hover:bg-stone-200 dark:hover:bg-[var(--fcs-surface-hover)] text-stone-400"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1.5 text-[11px] mb-3">
            <div className="flex justify-between">
              <span className="text-stone-500">座標:</span>
              <span className="font-mono font-semibold">
                X: {Math.round(selectedNode.x)}, Y: {Math.round(selectedNode.y)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500">局所スパン (間隔):</span>
              <span className="font-mono font-semibold">{selectedNode.span} px</span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500">近傍密集ノード数 (R=40):</span>
              <span className="font-mono font-semibold">{selectedNode.clusterCount} 個</span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500">過密度スコア:</span>
              <span className="font-mono font-bold" style={{ color: selectedNode.color }}>
                {selectedNode.densityScore} / 100 ({selectedNode.level === 'critical' ? '極度過密' : selectedNode.level === 'dense' ? '密集' : selectedNode.level === 'moderate' ? '中度' : '適正'})
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <button
              onClick={() => handleSimplifyContour(selectedNode.contourIndex)}
              className={`w-full py-1.5 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center space-x-1 border ${
                isLight
                  ? 'bg-amber-600 hover:bg-amber-700 text-white border-amber-700'
                  : 'bg-amber-600 hover:bg-amber-500 text-white border-amber-500'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>この輪郭全体を単純化</span>
            </button>
            <button
              onClick={() => handleSimplifyNodeCluster(selectedNode)}
              className={`w-full py-1 px-2 rounded-lg text-[11px] font-semibold flex items-center justify-center space-x-1 border ${
                isLight
                  ? 'bg-stone-100 hover:bg-stone-200 text-stone-700 border-stone-300'
                  : 'bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)] text-emerald-200 border-[var(--fcs-border)]'
              }`}
            >
              <span>この密集クラスタのみ単純化</span>
            </button>
          </div>
        </div>
      )}

      {/* Interactive SVG Stage */}
      <div className="flex-1 flex items-center justify-center overflow-hidden p-2">
        <div
          className="relative rounded-xl border shadow-inner flex items-center justify-center transition-transform"
          style={{
            width: 'min(100%, 540px)',
            aspectRatio: '1 / 1',
            transform: `scale(${zoomLevel})`,
            backgroundColor: isLight ? '#fcfbf9' : '#0a100c',
            borderColor: isLight ? '#e7e5e4' : '#1e3024',
          }}
        >
          <svg
            viewBox={viewBox}
            className="w-full h-full select-none"
            style={{ touchAction: 'none' }}
          >
            <defs>
              {/* Radial heat glow filters */}
              <radialGradient id="heatGlowRed" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ef4444" stopOpacity="0.8" />
                <stop offset="60%" stopColor="#ef4444" stopOpacity="0.3" />
                <stop offset="100%" stopColor="#ef4444" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="heatGlowOrange" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#f97316" stopOpacity="0.7" />
                <stop offset="60%" stopColor="#f97316" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Metrics and Guide Lines */}
            {showMetricsGuides && (
              <g className="opacity-60 pointer-events-none">
                {/* Em-box boundary */}
                <rect
                  x={emMargin}
                  y={emMargin}
                  width={upm - emMargin * 2}
                  height={upm - emMargin * 2}
                  fill="none"
                  stroke={isLight ? '#d6d3d1' : '#1d3123'}
                  strokeWidth={2 * scale}
                  strokeDasharray={`${8 * scale} ${8 * scale}`}
                />
                {/* Baseline */}
                <line
                  x1={vbX}
                  y1={resolvedMetrics.baselineY}
                  x2={vbX + vbW}
                  y2={resolvedMetrics.baselineY}
                  stroke="#ef4444"
                  strokeWidth={3 * scale}
                  strokeDasharray={`${12 * scale} ${12 * scale}`}
                />
                <text
                  x={upm - 20 * scale}
                  y={resolvedMetrics.baselineY - 8 * scale}
                  fill="#ef4444"
                  fontSize={22 * scale}
                  fontFamily="monospace"
                  textAnchor="end"
                >
                  Baseline ({resolvedMetrics.baselineY})
                </text>

                {/* CapHeight / Ascender guide */}
                <line
                  x1={vbX}
                  y1={resolvedMetrics.capHeightY}
                  x2={vbX + vbW}
                  y2={resolvedMetrics.capHeightY}
                  stroke="#0ea5e9"
                  strokeWidth={2 * scale}
                  strokeDasharray={`${8 * scale} ${8 * scale}`}
                />
                <text
                  x={upm - 20 * scale}
                  y={resolvedMetrics.capHeightY - 8 * scale}
                  fill="#0ea5e9"
                  fontSize={20 * scale}
                  fontFamily="monospace"
                  textAnchor="end"
                >
                  CapHeight ({resolvedMetrics.capHeightY})
                </text>

                {/* Center guidelines */}
                <line
                  x1={center}
                  y1={vbY}
                  x2={center}
                  y2={vbY + vbH}
                  stroke={isLight ? '#e7e5e4' : '#192b1f'}
                  strokeWidth={2 * scale}
                  strokeDasharray={`${6 * scale} ${6 * scale}`}
                />
                <line
                  x1={vbX}
                  y1={center}
                  x2={vbX + vbW}
                  y2={center}
                  stroke={isLight ? '#e7e5e4' : '#192b1f'}
                  strokeWidth={2 * scale}
                  strokeDasharray={`${6 * scale} ${6 * scale}`}
                />
              </g>
            )}

            {/* Render Main Contours */}
            {contours.map((c, cIdx) => {
              const isSelected = selectedContourIndex === cIdx;
              const isHovered = hoveredContourIndex === cIdx;
              const cPath = contoursToSvgPath([c]);
              const cAnalysis = densityAnalysis.contours[cIdx];
              const isOverloaded = cAnalysis && (cAnalysis.densityScore >= 50 || cAnalysis.criticalCount > 0);

              return (
                <g
                  key={c.id || cIdx}
                  className="cursor-pointer transition-opacity"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedContourIndex(cIdx);
                  }}
                  onMouseEnter={() => setHoveredContourIndex(cIdx)}
                  onMouseLeave={() => setHoveredContourIndex(null)}
                >
                  {/* Contour Fill & Stroke */}
                  <path
                    d={cPath}
                    fill={
                      isSelected
                        ? isLight
                          ? '#292524'
                          : '#ecfdf5'
                        : isHovered
                        ? isLight
                          ? '#44403c'
                          : '#d1fae5'
                        : isLight
                        ? '#1c1917'
                        : '#a7f3d0'
                    }
                    fillRule="nonzero"
                    opacity={selectedContourIndex !== null && !isSelected ? 0.45 : 0.9}
                    stroke={
                      isSelected
                        ? '#3b82f6'
                        : isHovered
                        ? '#f59e0b'
                        : isOverloaded
                        ? '#f97316'
                        : 'transparent'
                    }
                    strokeWidth={(isSelected ? 6 : isHovered ? 4 : isOverloaded ? 3 : 0) * scale}
                    className="transition-[fill,stroke,opacity]"
                  />
                </g>
              );
            })}

            {/* Hotspots Radar Rings */}
            {showHotspots &&
              densityAnalysis.hotspots.map((h, hIdx) => (
                <g key={`hotspot-${hIdx}`} className="pointer-events-none">
                  <circle
                    cx={h.x}
                    cy={h.y}
                    r={(h.level === 'critical' ? 36 : 26) * scale}
                    fill={h.level === 'critical' ? 'url(#heatGlowRed)' : 'url(#heatGlowOrange)'}
                  />
                  {h.level === 'critical' && (
                    <circle
                      cx={h.x}
                      cy={h.y}
                      r={28 * scale}
                      fill="none"
                      stroke="#ef4444"
                      strokeWidth={3 * scale}
                      strokeDasharray={`${6 * scale} ${4 * scale}`}
                      className="animate-spin"
                      style={{ transformOrigin: `${h.x}px ${h.y}px` }}
                    />
                  )}
                </g>
              ))}

            {/* Heatmap Nodes Overlay */}
            {showHeatmapNodes &&
              densityAnalysis.contours.map((cAnalysis, cIdx) => {
                const isContourSelected = selectedContourIndex === cIdx;
                const dimOther = selectedContourIndex !== null && !isContourSelected;

                return (
                  <g key={`nodes-c-${cIdx}`} opacity={dimOther ? 0.35 : 1}>
                    {cAnalysis.nodes.map((nInfo, nIdx) => {
                      const isSelected = selectedNode?.nodeId === nInfo.nodeId;
                      const isCritical = nInfo.level === 'critical';
                      const isDense = nInfo.level === 'dense';

                      const radius = (
                        isSelected
                          ? 12
                          : isCritical
                          ? 9
                          : isDense
                          ? 7.5
                          : nInfo.level === 'moderate'
                          ? 6
                          : 4.5
                      ) * scale;

                      return (
                        <g
                          key={`n-${cIdx}-${nIdx}`}
                          className="cursor-pointer group"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedContourIndex(cIdx);
                            setSelectedNode(nInfo);
                          }}
                        >
                          {/* Active Selection Halo */}
                          {isSelected && (
                            <circle
                              cx={nInfo.x}
                              cy={nInfo.y}
                              r={radius + 8 * scale}
                              fill="none"
                              stroke="#3b82f6"
                              strokeWidth={4 * scale}
                            />
                          )}

                          {/* Critical pulsing halo */}
                          {isCritical && !isSelected && (
                            <circle
                              cx={nInfo.x}
                              cy={nInfo.y}
                              r={radius + 5 * scale}
                              fill="none"
                              stroke="#ef4444"
                              strokeWidth={2.5 * scale}
                              opacity="0.75"
                            />
                          )}

                          {/* Main Anchor Point Circle */}
                          <circle
                            cx={nInfo.x}
                            cy={nInfo.y}
                            r={radius}
                            fill={nInfo.color}
                            stroke={isSelected ? '#ffffff' : '#1c1917'}
                            strokeWidth={(isSelected ? 3.5 : 2) * scale}
                          />
                        </g>
                      );
                    })}
                  </g>
                );
              })}
          </svg>
        </div>
      </div>
    </div>
  );
});

HeatmapCanvasView.displayName = 'HeatmapCanvasView';
