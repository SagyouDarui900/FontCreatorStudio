import React, { useState, useEffect } from 'react';
import { DEFAULT_GRID_OPACITY, DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import { isGridPurposePresetActive, stepGridSize } from '../../utils/gridGuideHelpers';
import { createPortal } from 'react-dom';
import { Grid, X } from 'lucide-react';
import { GridSettings } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { VERTICAL_GUIDES, JAPANESE_GUIDES, GRID_PURPOSE_PRESETS } from './toolbarConstants';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';

export interface DesktopGridMenuPopoverProps {
  isOpen: boolean;
  anchorTop: number;
  anchorLeft?: number;
  anchorRight?: number;
  onClose: () => void;
  gridSettings: GridSettings;
  setGridSettings: React.Dispatch<React.SetStateAction<GridSettings>>;
  themeClasses: ThemeClasses;
  isLight: boolean;
  popoverRef?: React.RefObject<HTMLDivElement | null>;
  upm?: number;
}

export const DesktopGridMenuPopover: React.FC<DesktopGridMenuPopoverProps> = React.memo(({
  isOpen,
  anchorTop,
  anchorLeft,
  anchorRight,
  onClose,
  gridSettings,
  setGridSettings,
  themeClasses,
  isLight: _isLight,
  popoverRef,
  upm = 1000,
}) => {
  const { preferences } = useUserPreferences();
  const resolvedUpm = upm || 1000;
  const kanjiPct = Math.round(preferences.kanjiFrameRatio * 100);
  const kanaPct = Math.round(preferences.kanaFrameRatio * 100);
  const kanjiDim = Math.round(resolvedUpm * preferences.kanjiFrameRatio);
  const kanaDim = Math.round(resolvedUpm * preferences.kanaFrameRatio);
  const [draftGridSize, setDraftGridSize] = useState<string>(String(gridSettings.gridSize || DEFAULT_GRID_SIZE));

  useEffect(() => {
    setDraftGridSize(String(gridSettings.gridSize || DEFAULT_GRID_SIZE));
  }, [gridSettings.gridSize]);

  if (!isOpen || typeof document === 'undefined') return null;

  const commitDraftGridSize = () => {
    const parsed = parseInt(draftGridSize, 10);
    if (isNaN(parsed)) {
      setDraftGridSize(String(gridSettings.gridSize || DEFAULT_GRID_SIZE));
      return;
    }
    const clamped = Math.max(5, Math.min(250, parsed));
    setDraftGridSize(String(clamped));
    setGridSettings((prev) => ({ ...prev, gridSize: clamped }));
  };

  return createPortal(
    <div
      ref={popoverRef}
      style={{
        top: `${anchorTop}px`,
        ...(anchorLeft !== undefined ? { left: `${anchorLeft}px` } : {}),
        ...(anchorRight !== undefined ? { right: `${anchorRight}px` } : {}),
        maxHeight: `min(calc(100dvh - 16px), calc(100dvh - ${anchorTop}px - 16px))`,
      }}
      className={`fixed inset-x-3 max-w-xs mx-auto sm:inset-x-auto sm:bottom-auto sm:fixed ${
        anchorLeft === undefined && anchorRight === undefined ? 'sm:left-13 md:left-14' : ''
      } sm:w-72 z-50 p-3 pb-6 rounded-xl border overflow-y-auto overscroll-contain touch-pan-y ${themeClasses.cardBg}`}
    >
      <div className={`flex items-center justify-between pb-2 mb-2.5 border-b ${themeClasses.border}`}>
        <div className="flex items-center gap-1.5 font-bold text-xs text-emerald-700 dark:text-emerald-400">
          <Grid className="w-3.5 h-3.5" />
          <span>方眼グリッド設定</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-w-[36px] min-h-[36px] p-1 rounded-md flex items-center justify-center text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 cursor-pointer"
          aria-label="閉じる"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Purpose Presets */}
      <div className="mb-2.5">
        <div className="text-[10px] font-bold text-stone-500 dark:text-stone-400 mb-1">
          用途プリセット (ワンクリック切替)
        </div>
        <div className="grid grid-cols-2 gap-1">
          {GRID_PURPOSE_PRESETS.map((preset) => {
            const active = isGridPurposePresetActive(gridSettings, preset.settings);
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  setGridSettings((prev) => ({
                    ...prev,
                    ...preset.settings,
                  }))
                }
                title={preset.desc}
                className={`px-2 py-1 rounded-lg border text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                }`}
              >
                <div className="text-[10.5px] font-bold leading-tight">{preset.label}</div>
                <div className={`text-[9px] truncate ${active ? 'text-emerald-100' : 'text-stone-400'}`}>
                  {preset.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Grid ON/OFF and Snap Toggles */}
      <div className="grid grid-cols-2 gap-1.5 mb-3">
        <button
          type="button"
          aria-pressed={Boolean(gridSettings.showGrid)}
          onClick={() => setGridSettings((s) => ({ ...s, showGrid: !s.showGrid }))}
          className={`p-1.5 rounded-lg border text-xs font-bold flex items-center justify-between cursor-pointer ${
            gridSettings.showGrid
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400'
          }`}
        >
          <span>方眼グリッド</span>
          <span className="text-[10px] font-mono">{gridSettings.showGrid ? 'ON' : 'OFF'}</span>
        </button>
        <button
          type="button"
          aria-pressed={Boolean(gridSettings.snapToGrid)}
          onClick={() => setGridSettings((s) => ({ ...s, snapToGrid: !s.snapToGrid }))}
          className={`p-1.5 rounded-lg border text-xs font-bold flex items-center justify-between cursor-pointer ${
            gridSettings.snapToGrid
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400'
          }`}
        >
          <span>吸着 (Snap)</span>
          <span className="text-[10px] font-mono">{gridSettings.snapToGrid ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      {/* Guide snap: guides keep snapping even when grid snap is off.
          Previously this was only in the status bar / aux menu, which
          toggled grid and guide snap together. */}
      <button
        type="button"
        aria-pressed={gridSettings.snapToGuides === true}
        onClick={() =>
          setGridSettings((s) => ({ ...s, snapToGuides: !s.snapToGuides }))
        }
        className={`w-full p-1.5 rounded-lg border text-xs font-bold flex items-center justify-between cursor-pointer mb-3 ${
          gridSettings.snapToGuides === true
            ? 'bg-emerald-600 text-white border-emerald-600'
            : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400'
        }`}
        title="ルーラーから引いたガイド線などへの吸着。方眼への吸着を切ってもガイド線には吸着します"
      >
        <span>ガイド線に吸着</span>
        <span className="text-[10px] font-mono">{gridSettings.snapToGuides === true ? 'ON' : 'OFF'}</span>
      </button>

      {/* L20b: metrics / ruler display toggles (previously only in the
          header toolbar and the mobile sheet). */}
      <div className="grid grid-cols-2 gap-1.5 mb-3">
        <button
          type="button"
          aria-pressed={gridSettings.showMetrics !== false}
          onClick={() =>
            setGridSettings((s) => ({
              ...s,
              showMetrics: s.showMetrics === false ? true : false,
            }))
          }
          className={`p-1.5 rounded-lg border text-xs font-bold flex items-center justify-between cursor-pointer ${
            gridSettings.showMetrics !== false
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400'
          }`}
        >
          <span>メトリクス表示</span>
          <span className="text-[10px] font-mono">{gridSettings.showMetrics !== false ? 'ON' : 'OFF'}</span>
        </button>
        <button
          type="button"
          aria-pressed={gridSettings.showRulers !== false}
          onClick={() =>
            setGridSettings((s) => ({ ...s, showRulers: s.showRulers === false ? true : false }))
          }
          className={`p-1.5 rounded-lg border text-xs font-bold flex items-center justify-between cursor-pointer ${
            gridSettings.showRulers !== false
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-stone-50 dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400'
          }`}
        >
          <span>目盛定規</span>
          <span className="text-[10px] font-mono">{gridSettings.showRulers !== false ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      {/* Grid Size Adjustment Slider */}
      <div className="space-y-2 p-2 rounded-xl bg-stone-50/80 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 mb-2.5">
        <div className="flex items-center justify-between">
          <span className="font-bold text-[11px] text-stone-700 dark:text-stone-300">
            グリッドサイズ
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                setGridSettings((prev) => ({
                  ...prev,
                  gridSize: stepGridSize(prev.gridSize || DEFAULT_GRID_SIZE, 'down'),
                }))
              }
              className="w-8 h-8 rounded flex items-center justify-center border border-stone-300 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-800 text-sm font-bold leading-none select-none cursor-pointer"
              title="縮小 (-)"
            >
              -
            </button>
            <div className="flex items-center bg-white dark:bg-stone-800 rounded px-1.5 py-0.5 border border-stone-300 dark:border-stone-700">
              <input
                type="number"
                min="5"
                max="250"
                value={draftGridSize}
                onChange={(e) => {
                  const next = e.target.value;
                  setDraftGridSize(next);
                  const val = parseInt(next, 10);
                  if (!isNaN(val) && val >= 5 && val <= 250) {
                    setGridSettings((prev) => ({
                      ...prev,
                      gridSize: val,
                    }));
                  }
                }}
                onBlur={commitDraftGridSize}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitDraftGridSize();
                    e.currentTarget.blur();
                  }
                }}
                className="w-14 sm:w-12 min-w-[3rem] text-center font-mono font-bold text-emerald-700 dark:text-emerald-300 text-xs bg-transparent focus:outline-hidden"
              />
              <span className="text-[9px] font-mono text-stone-500 font-bold">unit</span>
            </div>
            <button
              type="button"
              onClick={() =>
                setGridSettings((prev) => ({
                  ...prev,
                  gridSize: stepGridSize(prev.gridSize || DEFAULT_GRID_SIZE, 'up'),
                }))
              }
              className="w-8 h-8 rounded flex items-center justify-center border border-stone-300 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-800 text-sm font-bold leading-none select-none cursor-pointer"
              title="拡大 (+)"
            >
              +
            </button>
          </div>
        </div>

        {/* Range Slider */}
        <div className="flex items-center gap-1.5 pt-0.5">
          <span className="text-[9px] font-mono text-stone-400 font-bold">5</span>
          <input
            type="range"
            min="5"
            max="250"
            step="5"
            value={gridSettings.gridSize || DEFAULT_GRID_SIZE}
            onChange={(e) => {
              const val = parseInt(e.target.value, 10);
              setGridSettings((prev) => ({
                ...prev,
                gridSize: val,
              }));
            }}
            className="flex-1 h-1.5 bg-stone-200 dark:bg-stone-700 rounded-lg appearance-none cursor-pointer accent-emerald-600 focus:outline-hidden"
          />
          <span className="text-[9px] font-mono text-stone-400 font-bold">250</span>
        </div>

        {/* Quick Presets */}
        <div className="flex items-center justify-between gap-1 pt-1">
          {[25, 50, 100, 128, 250].map((size) => (
            <button
              key={size}
              type="button"
              aria-pressed={(gridSettings.gridSize || DEFAULT_GRID_SIZE) === size}
              onClick={() =>
                setGridSettings((prev) => ({
                  ...prev,
                  gridSize: size,
                }))
              }
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                (gridSettings.gridSize || DEFAULT_GRID_SIZE) === size
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-700'
              }`}
            >
              {size}
            </button>
          ))}
        </div>

        {/* Grid & Guides Opacity (濃さ・透明度) */}
        <div className="pt-2 mt-1 border-t border-stone-200 dark:border-stone-800">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-stone-600 dark:text-stone-300">
              グリッド線の濃さ
            </span>
            <span className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
              {gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY}%
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] font-mono text-stone-400 font-bold">10</span>
            <input
              type="range"
              min="10"
              max="100"
              step="5"
              value={gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                setGridSettings((prev) => ({
                  ...prev,
                  gridOpacity: val,
                }));
              }}
              className="flex-1 h-1.5 bg-stone-200 dark:bg-stone-700 rounded-lg appearance-none cursor-pointer accent-emerald-600 focus:outline-hidden"
            />
            <span className="text-[9px] font-mono text-stone-400 font-bold">100</span>
          </div>
          <div className="flex items-center justify-between gap-1 pt-1">
            {[
              { label: '極薄', val: 15 },
              { label: '淡め', val: 25 },
              { label: '標準', val: 30 },
              { label: 'くっきり', val: 60 },
            ].map((p) => (
              <button
                key={p.val}
                type="button"
                aria-pressed={(gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY) === p.val}
                onClick={() =>
                  setGridSettings((prev) => ({
                    ...prev,
                    gridOpacity: p.val,
                  }))
                }
                className={`flex-1 py-0.5 rounded text-[9.5px] font-bold border cursor-pointer ${
                  (gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY) === p.val
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-700'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Vertical Guides Section */}
      <div className="space-y-1.5 mb-2.5 p-2 rounded-xl bg-purple-50/60 dark:bg-purple-950/20 border border-purple-200/80 dark:border-purple-900/40">
        <div className="flex items-center justify-between">
          <span className="font-bold text-[11px] text-purple-900 dark:text-purple-300">
            縦グリッド・縦分割ガイド
          </span>
          <span className="text-[9px] text-purple-700 dark:text-purple-400 font-medium">偏・旁・ステム</span>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {VERTICAL_GUIDES.map((vg) => (
            <button
              key={vg.id}
              type="button"
              aria-pressed={(gridSettings.verticalGuide || 'none') === vg.id}
              onClick={() =>
                setGridSettings((prev) => ({
                  ...prev,
                  verticalGuide: vg.id,
                }))
              }
              className={`py-1 rounded text-[10px] font-bold border cursor-pointer ${
                (gridSettings.verticalGuide || 'none') === vg.id
                  ? 'bg-purple-600 text-white border-purple-600'
                  : 'bg-white dark:bg-stone-800 border-purple-200 dark:border-purple-900/50 text-stone-700 dark:text-stone-300 hover:bg-purple-100 dark:hover:bg-purple-900/30'
              }`}
              title={`縦ガイド: ${vg.label}`}
            >
              {vg.label}
            </button>
          ))}
        </div>
      </div>

      {/* Japanese Guide Pattern Section */}
      <div className="space-y-1.5 mb-2.5 p-2 rounded-xl bg-stone-50/80 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800">
        <div className="flex items-center justify-between">
          <span className="font-bold text-[11px] text-stone-700 dark:text-stone-300">
            和文目安ガイド (作字格)
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {JAPANESE_GUIDES.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={(gridSettings.japaneseGuide || 'cross') === g.id}
              onClick={() =>
                setGridSettings((prev) => ({
                  ...prev,
                  japaneseGuide: g.id,
                }))
              }
              className={`py-1 rounded text-[10px] font-bold border cursor-pointer ${
                (gridSettings.japaneseGuide || 'cross') === g.id
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-700'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {/* Frames & Center Axis Quick Toggles */}
      <div className="grid grid-cols-3 gap-1 mb-2">
        <button
          type="button"
          aria-pressed={gridSettings.showBodyFrame !== false}
          onClick={() =>
            setGridSettings((prev) => ({
              ...prev,
              showBodyFrame: prev.showBodyFrame === false ? true : false,
            }))
          }
          className={`py-1 px-1 rounded text-[10px] font-bold border text-center cursor-pointer ${
            gridSettings.showBodyFrame !== false
              ? 'bg-emerald-100 dark:bg-emerald-950 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
              : 'bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-500'
          }`}
          title={`漢字字面枠 ${kanjiPct}% (${kanjiDim}x${kanjiDim})`}
        >
          漢字枠 {gridSettings.showBodyFrame !== false ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          aria-pressed={gridSettings.showKanaFrame !== false}
          onClick={() =>
            setGridSettings((prev) => ({
              ...prev,
              showKanaFrame: prev.showKanaFrame === false ? true : false,
            }))
          }
          className={`py-1 px-1 rounded text-[10px] font-bold border text-center cursor-pointer ${
            gridSettings.showKanaFrame !== false
              ? 'bg-amber-100 dark:bg-amber-950 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
              : 'bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-500'
          }`}
          title={`仮名字面枠 ${kanaPct}% (${kanaDim}x${kanaDim})`}
        >
          仮名枠 {gridSettings.showKanaFrame !== false ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          aria-pressed={gridSettings.showMetrics !== false && gridSettings.showVerticalCenter !== false}
          onClick={() =>
            setGridSettings((prev) => ({
              ...prev,
              showVerticalCenter: prev.showVerticalCenter === false ? true : false,
            }))
          }
          disabled={gridSettings.showMetrics === false}
          className={`py-1 px-1 rounded text-[10px] font-bold border text-center cursor-pointer ${
            gridSettings.showMetrics === false
              ? 'bg-stone-100 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-400 opacity-60 cursor-not-allowed'
              : gridSettings.showVerticalCenter !== false
              ? 'bg-purple-100 dark:bg-purple-950 border-purple-300 dark:border-purple-700 text-purple-900 dark:text-purple-200'
              : 'bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-500'
          }`}
          title={
            gridSettings.showMetrics === false
              ? 'メトリクス表示がOFFのため無効です（左右中心線はメトリクスガイド内に描かれます）'
              : `左右中心線 (X=${resolvedUpm / 2})`
          }
        >
          中心線{' '}
          {gridSettings.showMetrics === false
            ? '無効'
            : gridSettings.showVerticalCenter !== false
            ? 'ON'
            : 'OFF'}
        </button>
      </div>

      {/* Keyboard Shortcut Footer */}
      <div className="text-[10px] text-stone-500 dark:text-stone-400 text-center flex items-center justify-center gap-1 pt-1 border-t border-stone-200 dark:border-[var(--fcs-border)]">
        <span>ショートカット:</span>
        <kbd className="px-1 py-0.5 bg-stone-100 dark:bg-stone-800 rounded border border-stone-300 dark:border-stone-700 font-mono font-bold">
          G
        </kbd>
        <span>表示切替</span>
      </div>
    </div>,
    document.body
  );
});

DesktopGridMenuPopover.displayName = 'DesktopGridMenuPopover';
