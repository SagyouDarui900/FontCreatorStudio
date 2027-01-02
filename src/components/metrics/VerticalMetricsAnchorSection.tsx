import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, MoveVertical, RotateCcw } from 'lucide-react';
import { GlyphAnchor, PathContour, ThemeClasses } from '../../types';
import { VerticalAnchorPointsSection } from './VerticalAnchorPointsSection';

interface VerticalMetricsAnchorSectionProps {
  selectedUnicode?: number;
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


export const VerticalMetricsAnchorSection: React.FC<VerticalMetricsAnchorSectionProps> = ({
  selectedUnicode,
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

  useEffect(() => {
    setVAdvText(vertAdvanceHeight !== undefined ? String(vertAdvanceHeight) : '');
  }, [vertAdvanceHeight, selectedUnicode]);

  useEffect(() => {
    setVTsbText(vertTopSideBearing !== undefined ? String(vertTopSideBearing) : '');
  }, [vertTopSideBearing, selectedUnicode]);

  useEffect(() => {
    setVOrigText(vertOriginY !== undefined ? String(vertOriginY) : '');
  }, [vertOriginY, selectedUnicode]);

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
                        if (e.key === 'Enter') e.currentTarget.blur();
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
                        if (e.key === 'Enter') e.currentTarget.blur();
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
                        if (e.key === 'Enter') e.currentTarget.blur();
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
            <VerticalAnchorPointsSection
              selectedUnicode={selectedUnicode}
              upm={upm}
              contours={contours}
              bbox={bbox}
              ascender={ascender}
              anchors={anchors}
              selectedContourIds={selectedContourIds}
              themeClasses={themeClasses}
              isGlyphLocked={isGlyphLocked}
              onChangeAnchors={onChangeAnchors}
              onAlignContoursToAnchor={onAlignContoursToAnchor}
            />
          )}
        </div>
      )}
    </div>
  );
};
