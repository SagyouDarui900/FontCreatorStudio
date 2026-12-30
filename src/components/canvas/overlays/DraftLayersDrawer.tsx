import React, { useState } from 'react';
import {
  Layers,
  Plus,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Copy,
  ArrowUpRight,
  Trash2,
  X,
  ArrowDownToLine,
} from 'lucide-react';
import { DraftLayer, PathContour } from '../../../types';
import { ThemeMode, getThemeClasses } from '../../../utils/theme';
import { generateId } from '../../../utils/path';

const DRAFT_COLORS = [
  '#0ea5e9',
  '#8b5cf6',
  '#f59e0b',
  '#ec4899',
  '#14b8a6',
];

function cloneContoursWithNewIds(contours: PathContour[]): PathContour[] {
  return contours.map((c) => ({
    ...c,
    id: generateId(),
    nodes: c.nodes.map((n) => ({
      ...n,
      id: generateId(),
      handleIn: n.handleIn ? { ...n.handleIn } : null,
      handleOut: n.handleOut ? { ...n.handleOut } : null,
    })),
    ...(c.spiroMeta
      ? {
          spiroMeta: {
            enabled: c.spiroMeta.enabled,
            points: c.spiroMeta.points.map((pt) => ({ ...pt })),
          },
        }
      : {}),
  }));
}

interface DraftLayersDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeMode;
  draftLayers: DraftLayer[];
  mainContours: PathContour[];
  isGlyphLocked?: boolean;
  onChangeDraftLayers: (layers: DraftLayer[]) => void;
  onChangeMainContours: (contours: PathContour[]) => void;
  showCanvasToast: (msg: string, sub?: string) => void;
  side?: 'left' | 'right';
  showRulers?: boolean;
}

export const DraftLayersDrawer: React.FC<DraftLayersDrawerProps> = ({
  isOpen,
  onClose,
  theme,
  draftLayers,
  mainContours,
  isGlyphLocked = false,
  onChangeDraftLayers,
  onChangeMainContours,
  showCanvasToast,
  side = 'right',
  showRulers = true,
}) => {
  const themeClasses = getThemeClasses(theme);
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [editingNameVal, setEditingNameVal] = useState<string>('');

  if (!isOpen) return null;

  const handleSnapshotMainToDraft = () => {
    if (isGlyphLocked) return;
    if (mainContours.length === 0) {
      showCanvasToast('メイン輪郭が空のため下書きを作成できません');
      return;
    }
    const idx = draftLayers.length + 1;
    const nextLayer: DraftLayer = {
      id: generateId(),
      name: `下書き層 ${idx}`,
      visible: true,
      locked: false,
      opacity: 0.4,
      color: DRAFT_COLORS[(idx - 1) % DRAFT_COLORS.length],
      contours: cloneContoursWithNewIds(mainContours),
    };
    onChangeDraftLayers([...draftLayers, nextLayer]);
    showCanvasToast(`「${nextLayer.name}」を下書き保存しました`, `${nextLayer.contours.length} 輪郭`);
  };

  const handleMoveMainToDraft = () => {
    if (isGlyphLocked) return;
    if (mainContours.length === 0) {
      showCanvasToast('退避するメイン輪郭がありません');
      return;
    }
    const idx = draftLayers.length + 1;
    const nextLayer: DraftLayer = {
      id: generateId(),
      name: `下絵スケッチ ${idx}`,
      visible: true,
      locked: false,
      opacity: 0.4,
      color: DRAFT_COLORS[(idx - 1) % DRAFT_COLORS.length],
      contours: cloneContoursWithNewIds(mainContours),
    };
    onChangeDraftLayers([...draftLayers, nextLayer]);
    onChangeMainContours([]);
    showCanvasToast(`メイン輪郭を「${nextLayer.name}」へ退避しました`);
  };

  const handleDuplicateLayer = (layer: DraftLayer) => {
    if (isGlyphLocked) return;
    const copy: DraftLayer = {
      ...layer,
      id: generateId(),
      name: `${layer.name} (複製)`,
      contours: cloneContoursWithNewIds(layer.contours),
    };
    onChangeDraftLayers([...draftLayers, copy]);
    showCanvasToast(`「${copy.name}」を複製しました`);
  };

  const handlePromoteToMain = (layer: DraftLayer, replaceMain: boolean) => {
    if (isGlyphLocked) return;
    if (layer.locked) {
      showCanvasToast('この下書きレイヤーはロックされています');
      return;
    }
    const cloned = cloneContoursWithNewIds(layer.contours);
    const nextMain = replaceMain ? cloned : [...mainContours, ...cloned];
    onChangeMainContours(nextMain);
    showCanvasToast(
      replaceMain
        ? `「${layer.name}」をメイン輪郭へ昇格しました`
        : `「${layer.name}」をメイン輪郭に追加しました`
    );
  };

  const handleUpdateLayer = (id: string, patch: Partial<DraftLayer>) => {
    onChangeDraftLayers(
      draftLayers.map((l) => (l.id === id ? { ...l, ...patch } : l))
    );
  };

  const handleDeleteLayer = (layer: DraftLayer) => {
    if (isGlyphLocked || layer.locked) return;
    onChangeDraftLayers(draftLayers.filter((l) => l.id !== layer.id));
    showCanvasToast(`「${layer.name}」を削除しました`);
  };

  return (
    <div
      className={`absolute ${showRulers ? 'top-9' : 'top-2'} ${
        side === 'left' ? 'left-2' : 'right-2'
      } z-30 w-72 max-w-[calc(100vw-1rem)] max-h-[min(65dvh,420px)] flex flex-col rounded-xl border ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary} shadow-lg select-none`}
    >
      <div className={`px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}>
        <div className="flex items-center gap-1.5 min-w-0">
          <Layers className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
          <span className="text-xs font-bold truncate">下書きベクターレイヤー</span>
          <span className={`text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
            · {draftLayers.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="レイヤーパネルを閉じる"
          className={`p-1 rounded-md cursor-pointer ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Quick Actions */}
      <div className={`px-2.5 py-2 border-b grid grid-cols-2 gap-1.5 shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
        <button
          type="button"
          disabled={isGlyphLocked || mainContours.length === 0}
          onClick={handleSnapshotMainToDraft}
          className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          title="現在のメイン輪郭をコピーして下書きレイヤーに追加"
        >
          <Plus className="w-3 h-3 shrink-0" />
          <span>現在を複製退避</span>
        </button>
        <button
          type="button"
          disabled={isGlyphLocked || mainContours.length === 0}
          onClick={handleMoveMainToDraft}
          className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          title="現在のメイン輪郭を下書きへ移動してキャンバスを空にする"
        >
          <ArrowDownToLine className="w-3 h-3 shrink-0" />
          <span>下書きへ移動</span>
        </button>
      </div>

      {/* Layer List */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-2 overscroll-contain">
        {draftLayers.length === 0 ? (
          <div className={`py-6 px-3 text-center text-xs ${themeClasses.textMuted} space-y-1.5`}>
            <p className="font-semibold">下書きレイヤーはまだありません</p>
            <p className="text-[11px] leading-relaxed">
              ラフスケッチや参考パーツを上のボタンで下書き層へ退避し、透過ガイドとして重ねながら清書できます。
            </p>
          </div>
        ) : (
          draftLayers.map((layer) => (
            <div
              key={layer.id}
              className={`p-2 rounded-lg border space-y-2 ${themeClasses.cardBg} ${themeClasses.border}`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <input
                    type="color"
                    value={layer.color || '#0ea5e9'}
                    onChange={(e) => handleUpdateLayer(layer.id, { color: e.target.value })}
                    className="w-4 h-4 rounded border-0 bg-transparent cursor-pointer shrink-0 p-0"
                    title="ガイド色を変更"
                  />
                  {editingNameId === layer.id ? (
                    <input
                      type="text"
                      value={editingNameVal}
                      autoFocus
                      onChange={(e) => setEditingNameVal(e.target.value)}
                      onBlur={() => {
                        if (editingNameVal.trim()) {
                          handleUpdateLayer(layer.id, { name: editingNameVal.trim() });
                        }
                        setEditingNameId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          if (editingNameVal.trim()) {
                            handleUpdateLayer(layer.id, { name: editingNameVal.trim() });
                          }
                          setEditingNameId(null);
                        } else if (e.key === 'Escape') {
                          setEditingNameId(null);
                        }
                      }}
                      className={`px-1.5 py-0.5 text-xs rounded border w-full min-w-0 ${themeClasses.modalBg} ${themeClasses.border}`}
                    />
                  ) : (
                    <button
                      type="button"
                      onDoubleClick={() => {
                        setEditingNameId(layer.id);
                        setEditingNameVal(layer.name);
                      }}
                      className="text-xs font-bold truncate text-left cursor-text"
                      title="ダブルクリックでレイヤー名を変更"
                    >
                      {layer.name}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleUpdateLayer(layer.id, { visible: !layer.visible })}
                    className={`p-1 rounded cursor-pointer ${
                      layer.visible ? themeClasses.accentText : themeClasses.textMuted
                    } ${themeClasses.activeToolHover}`}
                    title={layer.visible ? '非表示にする' : '表示する'}
                  >
                    {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateLayer(layer.id, { locked: !layer.locked })}
                    className={`p-1 rounded cursor-pointer ${
                      layer.locked ? 'text-amber-500' : themeClasses.textMuted
                    } ${themeClasses.activeToolHover}`}
                    title={layer.locked ? 'ロック解除' : 'ロック'}
                  >
                    {layer.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    disabled={isGlyphLocked}
                    onClick={() => handleDuplicateLayer(layer)}
                    className={`p-1 rounded cursor-pointer disabled:opacity-40 ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
                    title="レイヤーを複製"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={isGlyphLocked || layer.locked}
                    onClick={() => handleDeleteLayer(layer)}
                    className="p-1 rounded text-rose-500 hover:bg-rose-500/10 cursor-pointer disabled:opacity-40"
                    title="レイヤーを削除"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Opacity slider + Promote CTA */}
              <div className="flex items-center gap-2 text-[10px]">
                <span className={`font-mono tabular-nums shrink-0 ${themeClasses.textMuted}`}>
                  {Math.round((layer.opacity ?? 0.4) * 100)}%
                </span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={Math.round((layer.opacity ?? 0.4) * 100)}
                  onChange={(e) =>
                    handleUpdateLayer(layer.id, { opacity: Number(e.target.value) / 100 })
                  }
                  className="flex-1 accent-[var(--fcs-selection-color)] cursor-pointer h-1.5"
                />
                <button
                  type="button"
                  disabled={isGlyphLocked || layer.locked || layer.contours.length === 0}
                  onClick={() => handlePromoteToMain(layer, false)}
                  className={`px-1.5 py-0.5 rounded border font-semibold flex items-center gap-0.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  title="メイン輪郭へ結合（昇格）"
                >
                  <ArrowUpRight className="w-3 h-3" />
                  <span>メインへ</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
