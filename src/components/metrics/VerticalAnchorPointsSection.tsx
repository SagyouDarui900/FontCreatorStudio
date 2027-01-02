import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Plus, Trash2 } from 'lucide-react';
import { GlyphAnchor, GlyphAnchorRole, PathContour, ThemeClasses } from '../../types';
import { groupContoursForRendering } from '../../utils/path';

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

export interface VerticalAnchorPointsSectionProps {
  selectedUnicode?: number;
  upm: number;
  contours: PathContour[];
  bbox: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
  ascender: number;
  anchors: GlyphAnchor[];
  selectedContourIds: string[];
  themeClasses: ThemeClasses;
  isGlyphLocked: boolean;
  onChangeAnchors: (anchors: GlyphAnchor[]) => void;
  onAlignContoursToAnchor?: (anchor: GlyphAnchor) => void;
}

interface AnchorCoordInputProps {
  label: string;
  ariaLabel: string;
  value: number;
  disabled: boolean;
  onCommit: (value: number) => void;
  className: string;
}

const AnchorCoordInput: React.FC<AnchorCoordInputProps> = ({
  label,
  ariaLabel,
  value,
  disabled,
  onCommit,
  className,
}) => {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = () => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === '-') {
      setDraft(String(value));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const rounded = Math.round(parsed);
    setDraft(String(rounded));
    if (rounded !== value) {
      onCommit(rounded);
    }
  };

  return (
    <label className="flex items-center gap-1 text-[10px]">
      <span>{label}:</span>
      <input
        type="number"
        aria-label={ariaLabel}
        value={draft}
        disabled={disabled}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          if (next.trim() !== '' && next.trim() !== '-') {
            const parsed = Number(next);
            if (Number.isFinite(parsed)) {
              onCommit(Math.round(parsed));
            }
          }
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setDraft(String(value));
            e.currentTarget.blur();
          }
        }}
        className={className}
      />
    </label>
  );
};

export const VerticalAnchorPointsSection: React.FC<VerticalAnchorPointsSectionProps> = ({
  selectedUnicode,
  upm,
  contours,
  bbox,
  ascender,
  anchors,
  selectedContourIds,
  themeClasses,
  isGlyphLocked,
  onChangeAnchors,
  onAlignContoursToAnchor,
}) => {
  const [selectedAnchorId, setSelectedAnchorId] = useState<string | null>(anchors[0]?.id ?? null);
  const anchorsRef = useRef(anchors);
  anchorsRef.current = anchors;

  useEffect(() => {
    setSelectedAnchorId(anchorsRef.current[0]?.id ?? null);
  }, [selectedUnicode]);

  useEffect(() => {
    if (anchors.length === 0) {
      setSelectedAnchorId(null);
    } else if (!selectedAnchorId || !anchors.some((a) => a.id === selectedAnchorId)) {
      setSelectedAnchorId(anchors[0].id);
    }
  }, [anchors, selectedAnchorId]);

  const handleAddAnchorPreset = (preset: (typeof ANCHOR_PRESETS)[number]) => {
    if (isGlyphLocked) return;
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
    if (isGlyphLocked) return;
    onChangeAnchors(anchors.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  };

  const handleDeleteAnchor = (id: string) => {
    if (isGlyphLocked) return;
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
    if (isGlyphLocked) return;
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

  return (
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
                  <AnchorCoordInput
                    label="X"
                    ariaLabel={`アンカー ${a.name} X`}
                    value={a.x}
                    disabled={isGlyphLocked}
                    onCommit={(val) => handleUpdateAnchorField(a.id, { x: val })}
                    className={`w-full px-1 py-0.5 rounded border text-right text-[10.5px] outline-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
                  />
                  <AnchorCoordInput
                    label="Y"
                    ariaLabel={`アンカー ${a.name} Y`}
                    value={a.y}
                    disabled={isGlyphLocked}
                    onCommit={(val) => handleUpdateAnchorField(a.id, { y: val })}
                    className={`w-full px-1 py-0.5 rounded border text-right text-[10.5px] outline-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
