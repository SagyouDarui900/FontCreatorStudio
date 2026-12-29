import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Crosshair, MoveVertical, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { GlyphAnchor, GlyphAnchorRole, PathContour, ThemeClasses } from '../../types';
import { groupContoursForRendering } from '../../utils/path';

interface VerticalMetricsAnchorSectionProps {
  upm: number;
  contours: PathContour[];
  bbox: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
  ascender: number;
  defaultVertAdvance?: number;
  defaultVertOriginY?: number;
  vertAdvanceHeight?: number;
  vertTopSideBearing?: number;
  vertOriginY?: number;
  anchors?: GlyphAnchor[];
  selectedContourIds?: string[];
  isExpanded: boolean;
  onToggle: () => void;
  themeClasses: ThemeClasses;
  isGlyphLocked?: boolean;
  onChangeVerticalMetrics?: (patch: {
    vertAdvanceHeight?: number;
    vertTopSideBearing?: number;
    vertOriginY?: number;
  }) => void;
  onChangeAnchors?: (anchors: GlyphAnchor[]) => void;
  onAlignContoursToAnchor?: (anchor: GlyphAnchor) => void;
}

const ANCHOR_PRESETS: Array<{
  label: string;
  name: string;
  role: GlyphAnchorRole;
  xRatio: number;
  yRatio: number;
}> = [
  { label: '濁点', name: 'dakuten', role: 'dakuten', xRatio: 0.82, yRatio: 0.18 },
  { label: '半濁点', name: 'handakuten', role: 'handakuten', xRatio: 0.82, yRatio: 0.16 },
  { label: '上アクセント', name: 'top', role: 'accent', xRatio: 0.5, yRatio: 0.12 },
  { label: '下アクセント', name: 'bottom', role: 'mark', xRatio: 0.5, yRatio: 0.88 },
];

export const VerticalMetricsAnchorSection: React.FC<VerticalMetricsAnchorSectionProps> = ({
  upm,
  contours,
  bbox,
  ascender,
  defaultVertAdvance,
  defaultVertOriginY,
  vertAdvanceHeight,
  vertTopSideBearing,
  vertOriginY,
  anchors = [],
  selectedContourIds = [],
  isExpanded,
  onToggle,
  themeClasses,
  isGlyphLocked = false,
  onChangeVerticalMetrics,
  onChangeAnchors,
  onAlignContoursToAnchor,
}) => {
  const effectiveDefaultVertAdv = defaultVertAdvance && defaultVertAdvance > 0 ? defaultVertAdvance : upm;
  const effectiveDefaultOrigY =
    typeof defaultVertOriginY === 'number' && Number.isFinite(defaultVertOriginY)
      ? defaultVertOriginY
      : ascender;

  // Screen Y=0 corresponds to font ascender top; computed TSB matches compilerCore default
  const hasBbox = Number.isFinite(bbox.minY) && bbox.height > 0;
  const effectiveOrigY = vertOriginY ?? effectiveDefaultOrigY;
  const computedDefaultTsb = hasBbox
    ? effectiveOrigY - (ascender - Math.round(bbox.minY))
    : 0;

  const [vAdvText, setVAdvText] = useState<string>(
    vertAdvanceHeight !== undefined ? String(vertAdvanceHeight) : ''
  );
  const [vTsbText, setVTsbText] = useState<string>(
    vertTopSideBearing !== undefined ? String(vertTopSideBearing) : ''
  );
  const [vOrigText, setVOrigText] = useState<string>(
    vertOriginY !== undefined ? String(vertOriginY) : ''
  );
  const [selectedAnchorId, setSelectedAnchorId] = useState<string | null>(anchors[0]?.id ?? null);

  useEffect(() => {
    setVAdvText(vertAdvanceHeight !== undefined ? String(vertAdvanceHeight) : '');
  }, [vertAdvanceHeight]);

  useEffect(() => {
    setVTsbText(vertTopSideBearing !== undefined ? String(vertTopSideBearing) : '');
  }, [vertTopSideBearing]);

  useEffect(() => {
    setVOrigText(vertOriginY !== undefined ? String(vertOriginY) : '');
  }, [vertOriginY]);

  useEffect(() => {
    if (anchors.length === 0) {
      setSelectedAnchorId(null);
    } else if (!selectedAnchorId || !anchors.some((a) => a.id === selectedAnchorId)) {
      setSelectedAnchorId(anchors[0].id);
    }
  }, [anchors, selectedAnchorId]);

  const commitVertAdv = () => {
    if (!onChangeVerticalMetrics || isGlyphLocked) return;
    const trimmed = vAdvText.trim();
    if (trimmed === '') {
      if (vertAdvanceHeight !== undefined) onChangeVerticalMetrics({ vertAdvanceHeight: undefined });
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed) && parsed > 0) {
      const rounded = Math.max(50, Math.round(parsed));
      setVAdvText(String(rounded));
      if (rounded !== vertAdvanceHeight) onChangeVerticalMetrics({ vertAdvanceHeight: rounded });
    } else {
      setVAdvText(vertAdvanceHeight !== undefined ? String(vertAdvanceHeight) : '');
    }
  };

  const commitVertTsb = () => {
    if (!onChangeVerticalMetrics || isGlyphLocked) return;
    const trimmed = vTsbText.trim();
    if (trimmed === '') {
      if (vertTopSideBearing !== undefined) onChangeVerticalMetrics({ vertTopSideBearing: undefined });
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      const rounded = Math.round(parsed);
      setVTsbText(String(rounded));
      if (rounded !== vertTopSideBearing) onChangeVerticalMetrics({ vertTopSideBearing: rounded });
    } else {
      setVTsbText(vertTopSideBearing !== undefined ? String(vertTopSideBearing) : '');
    }
  };

  const commitVertOriginY = () => {
    if (!onChangeVerticalMetrics || isGlyphLocked) return;
    const trimmed = vOrigText.trim();
    if (trimmed === '') {
      if (vertOriginY !== undefined) onChangeVerticalMetrics({ vertOriginY: undefined });
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      const rounded = Math.round(parsed);
      setVOrigText(String(rounded));
      if (rounded !== vertOriginY) onChangeVerticalMetrics({ vertOriginY: rounded });
    } else {
      setVOrigText(vertOriginY !== undefined ? String(vertOriginY) : '');
    }
  };

  const handleAddAnchorPreset = (preset: (typeof ANCHOR_PRESETS)[number]) => {
    if (!onChangeAnchors || isGlyphLocked) return;
    const newAnchor: GlyphAnchor = {
      id: `anchor_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: preset.name,
      role: preset.role,
      x: Math.round(upm * preset.xRatio),
      y: Math.round(upm * preset.yRatio),
    };
    onChangeAnchors([...anchors, newAnchor]);
    setSelectedAnchorId(newAnchor.id);
  };

  const handleUpdateAnchorField = (id: string, patch: Partial<GlyphAnchor>) => {
    if (!onChangeAnchors || isGlyphLocked) return;
    onChangeAnchors(anchors.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  };

  const handleDeleteAnchor = (id: string) => {
    if (!onChangeAnchors || isGlyphLocked) return;
    onChangeAnchors(anchors.filter((a) => a.id !== id));
  };

  const safeUpm = upm > 0 && Number.isFinite(upm) ? upm : 1000;
  const baseAnchorRadius = Math.max(18, Math.round(safeUpm * 0.032));
  const baseAnchorStroke = Math.max(4, Math.round(safeUpm * 0.01));

  // Compute a square viewBox covering [0, safeUpm], contour bbox, and all anchors
  // (plus dot radius + stroke padding) so edge or out-of-bounds anchors/contours never clip.
  const { vbX, vbY, vbSize } = (() => {
    let minX = 0;
    let minY = 0;
    let maxX = safeUpm;
    let maxY = safeUpm;

    if (
      Number.isFinite(bbox.minX) &&
      Number.isFinite(bbox.minY) &&
      Number.isFinite(bbox.maxX) &&
      Number.isFinite(bbox.maxY) &&
      (bbox.width > 0 || bbox.height > 0)
    ) {
      minX = Math.min(minX, bbox.minX);
      minY = Math.min(minY, bbox.minY);
      maxX = Math.max(maxX, bbox.maxX);
      maxY = Math.max(maxY, bbox.maxY);
    }

    const baseSpan = Math.max(safeUpm, maxX - minX, maxY - minY);
    const pad = Math.max(baseAnchorRadius + baseAnchorStroke, Math.round(baseSpan * 0.045));
    for (const a of anchors) {
      if (Number.isFinite(a.x) && Number.isFinite(a.y)) {
        minX = Math.min(minX, a.x - pad);
        minY = Math.min(minY, a.y - pad);
        maxX = Math.max(maxX, a.x + pad);
        maxY = Math.max(maxY, a.y + pad);
      }
    }

    const spanX = maxX - minX;
    const spanY = maxY - minY;
    const size = Math.max(safeUpm, Math.ceil(Math.max(spanX, spanY)));
    const x = Math.round((minX + maxX - size) / 2);
    const y = Math.round((minY + maxY - size) / 2);
    return { vbX: x, vbY: y, vbSize: size };
  })();

  const previewAnchorRadius = Math.max(18, Math.round(vbSize * 0.032));
  const previewAnchorStroke = Math.max(4, Math.round(vbSize * 0.01));
  const previewNeedsUpmBox = vbSize > safeUpm || vbX !== 0 || vbY !== 0;

  const handlePreviewClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onChangeAnchors || isGlyphLocked) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.round(vbX + ((e.clientX - rect.left) / rect.width) * vbSize);
    const y = Math.round(vbY + ((e.clientY - rect.top) / rect.height) * vbSize);
    const active = anchors.find((a) => a.id === selectedAnchorId) ?? anchors[0];
    if (active) {
      handleUpdateAnchorField(active.id, { x, y });
    } else {
      const created: GlyphAnchor = {
        id: `anchor_${Date.now()}`,
        name: 'anchor',
        role: 'base',
        x,
        y,
      };
      onChangeAnchors([created]);
      setSelectedAnchorId(created.id);
    }
  };

  const renderGroups = groupContoursForRendering(contours);
  const overrideCount =
    (vertAdvanceHeight !== undefined ? 1 : 0) +
    (vertTopSideBearing !== undefined ? 1 : 0) +
    (vertOriginY !== undefined ? 1 : 0);

  return (
    <div className={`rounded-xl border overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}>
      <button
        type="button"
        onClick={onToggle}
        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left text-xs font-bold transition-colors cursor-pointer ${themeClasses.activeToolHover}`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <MoveVertical className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
          <span className="truncate">縦書き(vmtx)・アンカー</span>
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {(overrideCount > 0 || anchors.length > 0) && (
            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono tabular-nums ${themeClasses.accentBadge}`}>
              {overrideCount + anchors.length}
            </span>
          )}
          {isExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 opacity-70" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 opacity-70" />
          )}
        </span>
      </button>

      {isExpanded && (
        <div className={`border-t p-2.5 space-y-3 text-[11px] ${themeClasses.border}`}>
          {/* Per-glyph vmtx / VORG overrides */}
          {onChangeVerticalMetrics && (
            <div className="space-y-2">
              <div className={`text-[10.5px] font-bold ${themeClasses.textMuted}`}>
                個別縦書きメトリクス (vmtx / vhea / VORG)
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-[10.5px] font-medium truncate">縦送り高さ</label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      aria-label="縦送り高さ (vmtx AdvanceHeight)"
                      value={vAdvText}
                      placeholder={String(effectiveDefaultVertAdv)}
                      disabled={isGlyphLocked}
                      onChange={(e) => setVAdvText(e.target.value)}
                      onBlur={commitVertAdv}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitVertAdv();
                      }}
                      className={`w-24 sm:w-20 min-w-0 px-1.5 py-1 rounded border text-right font-mono tabular-nums text-[11px] outline-hidden ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                    />
                    {vertAdvanceHeight !== undefined && (
                      <button
                        type="button"
                        disabled={isGlyphLocked}
                        onClick={() => onChangeVerticalMetrics({ vertAdvanceHeight: undefined })}
                        title="標準値に戻す"
                        className={`p-1 rounded border cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-[10.5px] font-medium truncate">縦上余白 (TSB)</label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      aria-label="縦書き上余白 (vmtx TSB)"
                      value={vTsbText}
                      placeholder={String(computedDefaultTsb)}
                      disabled={isGlyphLocked}
                      onChange={(e) => setVTsbText(e.target.value)}
                      onBlur={commitVertTsb}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitVertTsb();
                      }}
                      className={`w-24 sm:w-20 min-w-0 px-1.5 py-1 rounded border text-right font-mono tabular-nums text-[11px] outline-hidden ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                    />
                    {vertTopSideBearing !== undefined && (
                      <button
                        type="button"
                        disabled={isGlyphLocked}
                        onClick={() => onChangeVerticalMetrics({ vertTopSideBearing: undefined })}
                        title="自動計算に戻す"
                        className={`p-1 rounded border cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-[10.5px] font-medium truncate">縦原点Y (VORG)</label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      aria-label="縦書き原点 Y (VORG)"
                      value={vOrigText}
                      placeholder={String(effectiveDefaultOrigY)}
                      disabled={isGlyphLocked}
                      onChange={(e) => setVOrigText(e.target.value)}
                      onBlur={commitVertOriginY}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitVertOriginY();
                      }}
                      className={`w-24 sm:w-20 min-w-0 px-1.5 py-1 rounded border text-right font-mono tabular-nums text-[11px] outline-hidden ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                    />
                    {vertOriginY !== undefined && (
                      <button
                        type="button"
                        disabled={isGlyphLocked}
                        onClick={() => onChangeVerticalMetrics({ vertOriginY: undefined })}
                        title="標準原点に戻す"
                        className={`p-1 rounded border cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Anchor Points Section */}
          {onChangeAnchors && (
            <div className={`pt-2 border-t space-y-2 ${themeClasses.border}`}>
              <div className="flex items-center justify-between gap-1">
                <span className={`text-[10.5px] font-bold flex items-center gap-1 ${themeClasses.textMuted}`}>
                  <Crosshair className="w-3 h-3" />
                  <span>アンカー点配置</span>
                </span>
                <span className={`text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                  {anchors.length}点
                </span>
              </div>

              <div className="flex flex-wrap gap-1">
                {ANCHOR_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    disabled={isGlyphLocked}
                    onClick={() => handleAddAnchorPreset(preset)}
                    className={`px-1.5 py-1 rounded border text-[10px] font-bold flex items-center gap-0.5 cursor-pointer disabled:opacity-50 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    <Plus className="w-2.5 h-2.5" />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>

              {/* Interactive miniature anchor map */}
              <div className="flex items-center gap-2">
                <svg
                  viewBox={`${vbX} ${vbY} ${vbSize} ${vbSize}`}
                  onClick={handlePreviewClick}
                  className={`w-20 h-20 rounded border shrink-0 cursor-crosshair ${themeClasses.canvasOuterBg} ${themeClasses.border}`}
                  aria-label="アンカー配置プレビュー"
                >
                  {previewNeedsUpmBox && (
                    <rect
                      x={0}
                      y={0}
                      width={safeUpm}
                      height={safeUpm}
                      fill="none"
                      stroke="#64748b"
                      strokeWidth={Math.max(4, Math.round(vbSize * 0.006))}
                      opacity={0.22}
                    />
                  )}
                  <line
                    x1={vbX}
                    y1={ascender}
                    x2={vbX + vbSize}
                    y2={ascender}
                    stroke="#64748b"
                    strokeDasharray={`${Math.round(vbSize * 0.02)} ${Math.round(vbSize * 0.02)}`}
                    strokeWidth={Math.max(4, Math.round(vbSize * 0.008))}
                    opacity={0.45}
                  />
                  {renderGroups.map((g) => (
                    <path
                      key={g.id}
                      d={g.d}
                      fill="currentColor"
                      fillRule={g.fillRule}
                      opacity={0.35}
                    />
                  ))}
                  {anchors.map((a) => {
                    const isActive = a.id === selectedAnchorId;
                    return (
                      <g key={a.id}>
                        <circle
                          cx={a.x}
                          cy={a.y}
                          r={previewAnchorRadius}
                          fill={isActive ? '#059669' : '#f59e0b'}
                          stroke="#ffffff"
                          strokeWidth={previewAnchorStroke}
                        />
                      </g>
                    );
                  })}
                </svg>
                <p className={`text-[10px] leading-snug ${themeClasses.textMuted}`}>
                  図内をクリックすると選択中のアンカー位置を直接配置できます。
                </p>
              </div>

              {anchors.length > 0 && (
                <div className="space-y-1.5">
                  {anchors.map((a) => {
                    const isSelected = a.id === selectedAnchorId;
                    return (
                      <div
                        key={a.id}
                        onClick={() => setSelectedAnchorId(a.id)}
                        className={`rounded-lg border p-1.5 space-y-1 cursor-pointer ${
                          isSelected
                            ? `${themeClasses.activeTool} ${themeClasses.border}`
                            : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <input
                            type="text"
                            aria-label="アンカー名"
                            value={a.name}
                            disabled={isGlyphLocked}
                            onChange={(e) => handleUpdateAnchorField(a.id, { name: e.target.value })}
                            className={`w-28 sm:w-24 min-w-0 flex-1 px-1.5 py-1 sm:py-0.5 rounded border text-[10.5px] font-bold outline-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
                          />
                          <div className="flex items-center gap-1">
                            {onAlignContoursToAnchor && contours.length > 0 && (
                              <button
                                type="button"
                                disabled={isGlyphLocked}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onAlignContoursToAnchor(a);
                                }}
                                title={
                                  selectedContourIds.length > 0
                                    ? '選択中の輪郭をこのアンカー中心に整列'
                                    : '最後に追加した輪郭をこのアンカー中心に整列'
                                }
                                className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer disabled:opacity-50 ${themeClasses.accentBtn}`}
                              >
                                整列
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isGlyphLocked}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteAnchor(a.id);
                              }}
                              title="アンカーを削除"
                              className={`p-0.5 rounded border cursor-pointer text-rose-500 ${themeClasses.cardBg} ${themeClasses.border}`}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-1 font-mono tabular-nums">
                          <label className="flex items-center gap-1 text-[10px]">
                            <span>X:</span>
                            <input
                              type="number"
                              aria-label={`アンカー ${a.name} X`}
                              value={a.x}
                              disabled={isGlyphLocked}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (Number.isFinite(val)) {
                                  handleUpdateAnchorField(a.id, { x: Math.round(val) });
                                }
                              }}
                              className={`w-full px-1 py-0.5 rounded border text-right text-[10.5px] outline-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
                            />
                          </label>
                          <label className="flex items-center gap-1 text-[10px]">
                            <span>Y:</span>
                            <input
                              type="number"
                              aria-label={`アンカー ${a.name} Y`}
                              value={a.y}
                              disabled={isGlyphLocked}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                if (Number.isFinite(val)) {
                                  handleUpdateAnchorField(a.id, { y: Math.round(val) });
                                }
                              }}
                              className={`w-full px-1 py-0.5 rounded border text-right text-[10.5px] outline-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
