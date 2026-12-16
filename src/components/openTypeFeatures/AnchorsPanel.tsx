import React, { useMemo, useState } from 'react';
import { Anchor, Crosshair, Plus, Sparkles, Trash2 } from 'lucide-react';
import { FontProject, GlyphAnchor, GlyphAnchorRole, GlyphData } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { isGlyphCompleted } from '../../utils/glyphCompletion';
import { contoursToSvgPath, getContoursBoundingBox } from '../../utils/path';
import { generateId } from '../../utils/path/id';

interface AnchorsPanelProps {
  project: FontProject;
  themeClasses: ThemeClasses;
  onUpdateGlyphAnchors: (unicode: number, anchors: GlyphAnchor[]) => void;
  onAutoSuggestProjectAnchors: () => void;
}

const ANCHOR_ROLES: Array<{ value: GlyphAnchorRole; label: string }> = [
  { value: 'base', label: '基底 (base)' },
  { value: 'mark', label: '結合記号 (mark)' },
  { value: 'dakuten', label: '濁点 (dakuten)' },
  { value: 'handakuten', label: '半濁点 (handakuten)' },
  { value: 'accent', label: 'アクセント (accent)' },
];

export const AnchorsPanel: React.FC<AnchorsPanelProps> = ({
  project,
  themeClasses,
  onUpdateGlyphAnchors,
  onAutoSuggestProjectAnchors,
}) => {
  const upm = project.metadata?.unitsPerEm || 1000;

  const completedGlyphs = useMemo(() => {
    return Object.values(project.glyphs || {})
      .filter((g): g is GlyphData => Boolean(g && (isGlyphCompleted(g) || (g.anchors && g.anchors.length > 0))))
      .sort((a, b) => a.unicode - b.unicode);
  }, [project.glyphs]);

  const glyphsWithAnchors = useMemo(
    () => completedGlyphs.filter((g) => (g.anchors || []).length > 0),
    [completedGlyphs]
  );

  const [selectedUnicode, setSelectedUnicode] = useState<number>(() => {
    return glyphsWithAnchors[0]?.unicode ?? completedGlyphs[0]?.unicode ?? 0x304b;
  });

  const activeGlyph = project.glyphs?.[selectedUnicode] ?? glyphsWithAnchors[0] ?? completedGlyphs[0];
  const activeAnchors = activeGlyph?.anchors || [];

  const [newAnchorName, setNewAnchorName] = useState('top');
  const [newAnchorRole, setNewAnchorRole] = useState<GlyphAnchorRole>('base');

  // Preview Base + Mark pairing
  const baseCandidates = useMemo(
    () =>
      completedGlyphs.filter((g) =>
        (g.anchors || []).some((a) => !a.role || a.role === 'base')
      ),
    [completedGlyphs]
  );
  const markCandidates = useMemo(
    () =>
      completedGlyphs.filter((g) =>
        (g.anchors || []).some((a) => a.role && a.role !== 'base')
      ),
    [completedGlyphs]
  );

  const [previewBaseUni, setPreviewBaseUni] = useState<number>(() => baseCandidates[0]?.unicode ?? 0);
  const [previewMarkUni, setPreviewMarkUni] = useState<number>(() => markCandidates[0]?.unicode ?? 0);

  const effectiveBaseGlyph =
    project.glyphs?.[previewBaseUni] || baseCandidates[0] || null;
  const effectiveMarkGlyph =
    project.glyphs?.[previewMarkUni] || markCandidates[0] || null;

  const matchedPreviewPair = useMemo(() => {
    if (!effectiveBaseGlyph || !effectiveMarkGlyph) return null;
    const bases = (effectiveBaseGlyph.anchors || []).filter((a) => !a.role || a.role === 'base');
    const marks = (effectiveMarkGlyph.anchors || []).filter((a) => a.role && a.role !== 'base');
    for (const ba of bases) {
      const ma = marks.find((m) => m.name === ba.name);
      if (ma) {
        return { baseAnchor: ba, markAnchor: ma, anchorClass: ba.name };
      }
    }
    if (bases[0] && marks[0]) {
      return { baseAnchor: bases[0], markAnchor: marks[0], anchorClass: `${bases[0].name} ↔ ${marks[0].name}` };
    }
    return null;
  }, [effectiveBaseGlyph, effectiveMarkGlyph]);

  const handleAddAnchorToActive = () => {
    if (!activeGlyph) return;
    const bbox = getContoursBoundingBox(activeGlyph.contours || []);
    const defaultX = bbox.width > 0 ? Math.round((bbox.minX + bbox.maxX) / 2) : Math.round(upm * 0.5);
    const defaultY =
      newAnchorRole === 'dakuten' || newAnchorRole === 'handakuten'
        ? Math.round(bbox.minY > 0 ? bbox.minY : upm * 0.25)
        : bbox.height > 0
        ? Math.round(bbox.minY)
        : Math.round(upm * 0.2);

    const nextAnchor: GlyphAnchor = {
      id: generateId(),
      name: newAnchorName.trim() || 'top',
      role: newAnchorRole,
      x: defaultX,
      y: defaultY,
    };
    onUpdateGlyphAnchors(activeGlyph.unicode, [...activeAnchors, nextAnchor]);
  };

  const handlePatchAnchor = (id: string, patch: Partial<GlyphAnchor>) => {
    if (!activeGlyph) return;
    onUpdateGlyphAnchors(
      activeGlyph.unicode,
      activeAnchors.map((a) => (a.id === id ? { ...a, ...patch } : a))
    );
  };

  const handleDeleteAnchor = (id: string) => {
    if (!activeGlyph) return;
    onUpdateGlyphAnchors(
      activeGlyph.unicode,
      activeAnchors.filter((a) => a.id !== id)
    );
  };

  const mkmkGlyphCount = useMemo(
    () =>
      completedGlyphs.filter(
        (g) =>
          (g.anchors || []).some((a) => a.role === 'base') &&
          (g.anchors || []).some((a) => a.role && a.role !== 'base')
      ).length,
    [completedGlyphs]
  );

  return (
    <div className="space-y-4">
      {/* Header Summary & Batch Auto-Suggest */}
      <div className={`p-3.5 rounded-xl border ${themeClasses.cardBg} ${themeClasses.border} flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex items-center gap-2 min-w-0">
          <Anchor className={`w-4 h-4 shrink-0 ${themeClasses.accentText}`} />
          <div className="min-w-0">
            <h3 className={`text-sm font-bold ${themeClasses.textPrimary}`}>
              アンカー位置決め &amp; GPOS `mark` / `mkmk` 合成
            </h3>
            <p className={`text-[11px] ${themeClasses.textMuted}`}>
              同じアンカー名（例: <span className="font-mono">top</span> / <span className="font-mono">dakuten</span>）を持つ基底字と記号字を結合します。現在 基底 {baseCandidates.length} 字 · マーク {markCandidates.length} 字 · 多段結合(mkmk) {mkmkGlyphCount} 字
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onAutoSuggestProjectAnchors}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${themeClasses.accentBtn}`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>アンカー候補を自動設定</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Glyph Selector */}
        <div className={`lg:col-span-4 rounded-xl border flex flex-col overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}>
          <div className={`px-3 py-2 border-b flex items-center justify-between text-xs font-bold ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
            <span>アンカー対象グリフ ({completedGlyphs.length})</span>
            <span className={`text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
              設定済 {glyphsWithAnchors.length}
            </span>
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-stone-200/50 dark:divide-stone-800/70">
            {completedGlyphs.length === 0 ? (
              <div className={`p-4 text-xs text-center ${themeClasses.textMuted}`}>
                作字済みのグリフがありません
              </div>
            ) : (
              completedGlyphs.map((g) => {
                const count = g.anchors?.length || 0;
                const isSelected = activeGlyph?.unicode === g.unicode;
                return (
                  <button
                    key={g.unicode}
                    type="button"
                    onClick={() => setSelectedUnicode(g.unicode)}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs cursor-pointer transition-colors ${
                      isSelected ? themeClasses.activeTool : themeClasses.activeToolHover
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded border border-stone-300/70 dark:border-stone-700 flex items-center justify-center font-bold text-sm shrink-0">
                        {g.char}
                      </span>
                      <span className="font-mono text-[11px] truncate">
                        U+{g.unicode.toString(16).toUpperCase().padStart(4, '0')}
                      </span>
                    </div>
                    {count > 0 && (
                      <span className={`text-[10px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded ${themeClasses.accentBadge}`}>
                        {count}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Center/Right: Selected Glyph Anchors + Live Base+Mark Attachment Preview */}
        <div className="lg:col-span-8 space-y-4">
          {/* Selected Glyph Anchor Table */}
          <div className={`rounded-xl border p-3.5 space-y-3 ${themeClasses.cardBg} ${themeClasses.border}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crosshair className={`w-4 h-4 ${themeClasses.accentText}`} />
                <span className="text-xs font-bold">
                  {activeGlyph ? `「${activeGlyph.char}」のアンカー設定` : 'グリフを選択してください'}
                </span>
              </div>

              {activeGlyph && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="text"
                    value={newAnchorName}
                    onChange={(e) => setNewAnchorName(e.target.value)}
                    placeholder="アンカー名 (top等)"
                    className={`w-28 px-2 py-1 rounded-lg border text-xs font-mono ${themeClasses.modalBg} ${themeClasses.border}`}
                  />
                  <select
                    value={newAnchorRole}
                    onChange={(e) => setNewAnchorRole(e.target.value as GlyphAnchorRole)}
                    className={`px-2 py-1 rounded-lg border text-xs ${themeClasses.modalBg} ${themeClasses.border}`}
                  >
                    {ANCHOR_ROLES.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddAnchorToActive}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${themeClasses.accentBtn}`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>追加</span>
                  </button>
                </div>
              )}
            </div>

            {activeAnchors.length === 0 ? (
              <div className={`py-4 px-3 rounded-lg border border-dashed text-center text-xs ${themeClasses.border} ${themeClasses.textMuted}`}>
                このグリフにはアンカーが未設定です。上の入力から追加するか、作字キャンバス上のアンカー編集でドラッグ配置できます。
              </div>
            ) : (
              <div className="space-y-2">
                {activeAnchors.map((anchor) => (
                  <div
                    key={anchor.id}
                    className={`p-2 rounded-lg border flex flex-wrap items-center gap-2 text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                  >
                    <input
                      type="text"
                      value={anchor.name}
                      onChange={(e) => handlePatchAnchor(anchor.id, { name: e.target.value })}
                      className={`w-28 px-2 py-1 rounded border font-mono text-xs ${themeClasses.modalBg} ${themeClasses.border}`}
                      aria-label="アンカー名"
                    />
                    <select
                      value={anchor.role || 'base'}
                      onChange={(e) =>
                        handlePatchAnchor(anchor.id, { role: e.target.value as GlyphAnchorRole })
                      }
                      className={`px-2 py-1 rounded border text-xs ${themeClasses.modalBg} ${themeClasses.border}`}
                      aria-label="アンカー役割"
                    >
                      {ANCHOR_ROLES.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-1 font-mono tabular-nums text-[11px]">
                      <span className={themeClasses.textMuted}>X</span>
                      <input
                        type="number"
                        value={Math.round(anchor.x)}
                        onChange={(e) =>
                          handlePatchAnchor(anchor.id, { x: Number(e.target.value) || 0 })
                        }
                        className={`w-16 px-1.5 py-1 rounded border text-right ${themeClasses.modalBg} ${themeClasses.border}`}
                      />
                    </label>
                    <label className="flex items-center gap-1 font-mono tabular-nums text-[11px]">
                      <span className={themeClasses.textMuted}>Y</span>
                      <input
                        type="number"
                        value={Math.round(anchor.y)}
                        onChange={(e) =>
                          handlePatchAnchor(anchor.id, { y: Number(e.target.value) || 0 })
                        }
                        className={`w-16 px-1.5 py-1 rounded border text-right ${themeClasses.modalBg} ${themeClasses.border}`}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => handleDeleteAnchor(anchor.id)}
                      className="ml-auto p-1 rounded text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      title="アンカーを削除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Mark Attachment Preview */}
          <div className={`rounded-xl border p-3.5 space-y-3 ${themeClasses.cardBg} ${themeClasses.border}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold">結合合成プレビュー (mark / mkmk)</span>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="flex items-center gap-1">
                  <span className={`text-[11px] ${themeClasses.textMuted}`}>基底:</span>
                  <select
                    value={effectiveBaseGlyph?.unicode ?? ''}
                    onChange={(e) => setPreviewBaseUni(Number(e.target.value))}
                    className={`px-2 py-1 rounded border text-xs ${themeClasses.modalBg} ${themeClasses.border}`}
                  >
                    {baseCandidates.length === 0 ? (
                      <option value="">なし</option>
                    ) : (
                      baseCandidates.map((g) => (
                        <option key={g.unicode} value={g.unicode}>
                          {g.char} (U+{g.unicode.toString(16).toUpperCase()})
                        </option>
                      ))
                    )}
                  </select>
                </label>
                <label className="flex items-center gap-1">
                  <span className={`text-[11px] ${themeClasses.textMuted}`}>マーク:</span>
                  <select
                    value={effectiveMarkGlyph?.unicode ?? ''}
                    onChange={(e) => setPreviewMarkUni(Number(e.target.value))}
                    className={`px-2 py-1 rounded border text-xs ${themeClasses.modalBg} ${themeClasses.border}`}
                  >
                    {markCandidates.length === 0 ? (
                      <option value="">なし</option>
                    ) : (
                      markCandidates.map((g) => (
                        <option key={g.unicode} value={g.unicode}>
                          {g.char} (U+{g.unicode.toString(16).toUpperCase()})
                        </option>
                      ))
                    )}
                  </select>
                </label>
              </div>
            </div>

            {effectiveBaseGlyph && effectiveMarkGlyph && matchedPreviewPair ? (
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <svg
                  viewBox={`-120 -120 ${upm + 240} ${upm + 240}`}
                  className={`w-44 h-44 rounded-lg border shrink-0 ${themeClasses.modalBg} ${themeClasses.border}`}
                >
                  <rect
                    x={0}
                    y={0}
                    width={upm}
                    height={upm}
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity={0.14}
                    strokeWidth={3}
                  />
                  {/* Base glyph */}
                  <path
                    d={contoursToSvgPath(effectiveBaseGlyph.contours || [])}
                    fill="currentColor"
                    fillRule="evenodd"
                  />
                  {/* Mark glyph shifted so markAnchor aligns with baseAnchor */}
                  <g
                    transform={`translate(${
                      matchedPreviewPair.baseAnchor.x - matchedPreviewPair.markAnchor.x
                    }, ${matchedPreviewPair.baseAnchor.y - matchedPreviewPair.markAnchor.y})`}
                  >
                    <path
                      d={contoursToSvgPath(effectiveMarkGlyph.contours || [])}
                      fill="#10b981"
                      fillRule="evenodd"
                      fillOpacity={0.9}
                    />
                  </g>
                  {/* Anchor intersection marker */}
                  <circle
                    cx={matchedPreviewPair.baseAnchor.x}
                    cy={matchedPreviewPair.baseAnchor.y}
                    r={Math.max(12, upm * 0.014)}
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth={Math.max(4, upm * 0.005)}
                  />
                </svg>
                <div className={`text-xs space-y-1.5 ${themeClasses.textMuted}`}>
                  <p className={`font-bold ${themeClasses.textPrimary}`}>
                    クラス: <span className="font-mono">{matchedPreviewPair.anchorClass}</span>
                  </p>
                  <p className="font-mono tabular-nums text-[11px]">
                    基底アンカー: ({Math.round(matchedPreviewPair.baseAnchor.x)},{' '}
                    {Math.round(matchedPreviewPair.baseAnchor.y)})
                  </p>
                  <p className="font-mono tabular-nums text-[11px]">
                    マークアンカー: ({Math.round(matchedPreviewPair.markAnchor.x)},{' '}
                    {Math.round(matchedPreviewPair.markAnchor.y)})
                  </p>
                  <p className="font-mono tabular-nums text-[11px]">
                    オフセット: dx=
                    {Math.round(matchedPreviewPair.baseAnchor.x - matchedPreviewPair.markAnchor.x)},
                    dy=
                    {Math.round(matchedPreviewPair.baseAnchor.y - matchedPreviewPair.markAnchor.y)}
                  </p>
                </div>
              </div>
            ) : (
              <p className={`text-[11px] ${themeClasses.textMuted}`}>
                基底字（base）と記号字（mark / dakuten）の両方にアンカーを設定すると、結合位置をリアルタイムで確認できます。
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
