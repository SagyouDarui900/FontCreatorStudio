import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { DEFAULT_GRID_OPACITY, DEFAULT_GRID_SIZE } from '../../../../utils/gridDefaults';
import { stepGridSize } from '../../../../utils/gridGuideHelpers';
import { GridSettings } from '../../../../types';

interface GuideGridControlsSectionProps {
  isLight: boolean;
  isOpen: boolean;
  onToggle: () => void;
  gridSettings: GridSettings;
  onChangeGridSettings?: React.Dispatch<React.SetStateAction<GridSettings>>;
}

export const GuideGridControlsSection: React.FC<GuideGridControlsSectionProps> = ({
  isLight,
  isOpen,
  onToggle,
  gridSettings,
  onChangeGridSettings,
}) => {
  // M4: draft grid-size input, committed on blur/Enter like
  // DesktopGridMenuPopover (typing "25" must not clamp "2" to 5 mid-typing).
  const [draftGridSize, setDraftGridSize] = useState<string>(
    String(gridSettings.gridSize || DEFAULT_GRID_SIZE)
  );
  useEffect(() => {
    setDraftGridSize(String(gridSettings.gridSize || DEFAULT_GRID_SIZE));
  }, [gridSettings.gridSize]);
  const commitDraftGridSize = () => {
    const parsed = parseInt(draftGridSize, 10);
    if (isNaN(parsed)) {
      setDraftGridSize(String(gridSettings.gridSize || DEFAULT_GRID_SIZE));
      return;
    }
    const clamped = Math.max(5, Math.min(250, parsed));
    setDraftGridSize(String(clamped));
    onChangeGridSettings?.((prev) => ({ ...prev, gridSize: clamped }));
  };

  return (
    <div
      className={`p-3 rounded-xl border transition-colors ${
        gridSettings.showGrid
          ? isLight
            ? 'bg-emerald-50/70 border-emerald-300'
            : 'bg-emerald-950/30 border-emerald-800/80'
          : isLight
          ? 'bg-stone-50/80 border-stone-200'
          : 'bg-stone-900/40 border-stone-800'
      }`}
    >
      <div className="flex items-center justify-between mb-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          className="sm:hidden flex-1 flex items-center justify-between text-left font-bold text-stone-800 dark:text-stone-100 text-[12.5px] py-0.5"
        >
          <span>方眼グリッド & 吸着</span>
          {isOpen ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
        </button>
        <div className="hidden sm:flex font-bold text-stone-800 dark:text-stone-100 items-center gap-1.5 text-[12.5px]">
          <span>方眼グリッド & 吸着</span>
        </div>
        {/* Shortcut Info Badge */}
        <div
          className="hidden sm:flex items-center gap-1 text-[10px] text-stone-600 dark:text-stone-300 bg-white/80 dark:bg-stone-800/80 px-2 py-0.5 rounded-md border border-stone-200 dark:border-stone-700"
          title="キーボードショートカット: Gキーで表示切替"
        >
          <kbd className="font-mono font-bold bg-stone-200 dark:bg-stone-700 px-1 rounded text-[9px]">G</kbd>
          <span>表示切替</span>
        </div>
      </div>

      <div className={isOpen ? 'block' : 'hidden sm:block'}>
        {/* Toggles: Grid Line & Snap */}
        <div className="grid grid-cols-2 gap-2 mb-2.5">
          <button
            type="button"
            aria-pressed={Boolean(gridSettings.showGrid)}
            onClick={() =>
              onChangeGridSettings?.((prev) => ({
                ...prev,
                showGrid: !prev.showGrid,
              }))
            }
            className={`py-2 px-2.5 rounded-lg border font-bold flex items-center justify-between transition-colors ${
              gridSettings.showGrid
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white dark:bg-stone-850 border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <span>方眼線を表示</span>
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/20 font-mono font-bold">
              {gridSettings.showGrid ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={Boolean(gridSettings.snapToGrid)}
            onClick={() =>
              onChangeGridSettings?.((prev) => ({
                ...prev,
                snapToGrid: !prev.snapToGrid,
              }))
            }
            className={`py-2 px-2.5 rounded-lg border font-bold flex items-center justify-between transition-colors ${
              gridSettings.snapToGrid
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white dark:bg-stone-850 border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <span>グリッド吸着</span>
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/20 font-mono font-bold">
              {gridSettings.snapToGrid ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>

        {/* L8: guide snap toggle (was missing from this modal). */}
        <button
          type="button"
          aria-pressed={gridSettings.snapToGuides === true}
          onClick={() =>
            onChangeGridSettings?.((prev) => ({
              ...prev,
              snapToGuides: prev.snapToGuides !== true,
            }))
          }
          className={`w-full py-2 px-2.5 rounded-lg border font-bold flex items-center justify-between transition-colors mb-2 ${
            gridSettings.snapToGuides === true
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white dark:bg-stone-850 border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300'
          }`}
          title="ルーラーから引いたガイド線などへの吸着。方眼への吸着を切ってもガイド線には吸着します"
        >
          <span>ガイド線に吸着</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/20 font-mono font-bold">
            {gridSettings.snapToGuides === true ? 'ON' : 'OFF'}
          </span>
        </button>

        {/* L20b: metrics / ruler display toggles (previously only in the
            header toolbar and the mobile sheet). */}
        <div className="grid grid-cols-2 gap-2 mb-2.5">
          <button
            type="button"
            aria-pressed={gridSettings.showMetrics !== false}
            onClick={() =>
              onChangeGridSettings?.((prev) => ({
                ...prev,
                showMetrics: prev.showMetrics === false ? true : false,
              }))
            }
            className={`py-2 px-2.5 rounded-lg border font-bold flex items-center justify-between transition-colors ${
              gridSettings.showMetrics !== false
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white dark:bg-stone-850 border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300'
            }`}
          >
            <span>メトリクス表示</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/20 font-mono font-bold">
              {gridSettings.showMetrics !== false ? 'ON' : 'OFF'}
            </span>
          </button>
          <button
            type="button"
            aria-pressed={gridSettings.showRulers !== false}
            onClick={() =>
              onChangeGridSettings?.((prev) => ({
                ...prev,
                showRulers: prev.showRulers === false ? true : false,
              }))
            }
            className={`py-2 px-2.5 rounded-lg border font-bold flex items-center justify-between transition-colors ${
              gridSettings.showRulers !== false
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white dark:bg-stone-850 border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300'
            }`}
          >
            <span>目盛定規</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/20 font-mono font-bold">
              {gridSettings.showRulers !== false ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>

        {/* Intuitive Grid Size Slider & Direct Input Controls */}
        <div className="space-y-2 p-2.5 rounded-lg bg-white/90 dark:bg-stone-900/90 border border-stone-200 dark:border-stone-800">
          <div className="flex items-center justify-between">
            <span className="font-bold text-[11px] text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
              <span>グリッドサイズ (間隔)</span>
              {!gridSettings.showGrid && (
                <span className="text-[10px] text-amber-600 dark:text-amber-400 font-normal">
                  (グリッドONで反映)
                </span>
              )}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onChangeGridSettings?.((prev) => ({
                    ...prev,
                    gridSize: stepGridSize(prev.gridSize || DEFAULT_GRID_SIZE, 'down'),
                  }))
                }
                className="w-6 h-6 rounded flex items-center justify-center border border-stone-300 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-800 text-xs font-bold transition-colors select-none"
                title="サイズ縮小 (-)"
              >
                -
              </button>
              <div className="flex items-center bg-stone-100 dark:bg-stone-800 rounded px-1.5 py-0.5 border border-stone-300 dark:border-stone-700">
                <input
                  type="number"
                  min="5"
                  max="250"
                  value={draftGridSize}
                  onChange={(e) => {
                    setDraftGridSize(e.target.value);
                    const val = parseInt(e.target.value, 10);
                    if (!isNaN(val) && val >= 5 && val <= 250) {
                      onChangeGridSettings?.((prev) => ({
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
                  className="w-14 sm:w-12 min-w-[3rem] bg-transparent text-center font-mono font-bold text-emerald-700 dark:text-emerald-300 text-xs focus:outline-hidden"
                />
                <span className="text-[10px] font-mono text-stone-500 font-bold">unit</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeGridSettings?.((prev) => ({
                    ...prev,
                    gridSize: stepGridSize(prev.gridSize || DEFAULT_GRID_SIZE, 'up'),
                  }))
                }
                className="w-6 h-6 rounded flex items-center justify-center border border-stone-300 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-800 text-xs font-bold transition-colors select-none"
                title="サイズ拡大 (+)"
              >
                +
              </button>
            </div>
          </div>

          {/* Range Slider */}
          <div className="flex items-center gap-2 pt-0.5">
            <span className="text-[10px] font-mono text-stone-400 font-bold">5 unit</span>
            <input
              type="range"
              min="5"
              max="250"
              step="5"
              value={gridSettings.gridSize || DEFAULT_GRID_SIZE}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                onChangeGridSettings?.((prev) => ({
                  ...prev,
                  gridSize: val,
                }));
              }}
              className="flex-1 h-2 bg-stone-200 dark:bg-stone-700 rounded-lg appearance-none cursor-pointer accent-emerald-600 focus:outline-hidden touch-pan-x"
              title={`グリッドサイズ: ${gridSettings.gridSize || DEFAULT_GRID_SIZE} unit`}
            />
            <span className="text-[10px] font-mono text-stone-400 font-bold">250 unit</span>
          </div>

          {/* Quick Presets */}
          <div className="flex items-center gap-1 pt-1 overflow-x-auto no-scrollbar">
            <span className="text-[10px] text-stone-500 dark:text-stone-400 font-bold shrink-0 mr-0.5">プリセット:</span>
            {[
              { label: '25 unit (細)', size: 25 },
              { label: '50 unit (標準)', size: 50 },
              { label: '100 unit', size: 100 },
              { label: '128 unit (2進)', size: 128 },
              { label: '250 unit (粗)', size: 250 },
            ].map((preset) => (
              <button
                key={preset.size}
                type="button"
                aria-pressed={(gridSettings.gridSize || DEFAULT_GRID_SIZE) === preset.size}
                onClick={() =>
                  onChangeGridSettings?.((prev) => ({
                    ...prev,
                    gridSize: preset.size,
                  }))
                }
                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border transition-colors shrink-0 ${
                  (gridSettings.gridSize || DEFAULT_GRID_SIZE) === preset.size
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-stone-100 dark:bg-stone-800 border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Grid & Guide Lines Opacity / Darkness Slider */}
        <div className="pt-2 border-t border-stone-200/80 dark:border-stone-800/80">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-bold text-stone-600 dark:text-stone-300">
              グリッド・ガイド線の濃さ (透明度)
            </span>
            <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
              {gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY}%
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-stone-400 font-bold">10%</span>
            <input
              type="range"
              min="10"
              max="100"
              step="5"
              value={gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                onChangeGridSettings?.((prev) => ({
                  ...prev,
                  gridOpacity: val,
                }));
              }}
              className="flex-1 h-1.5 bg-stone-200 dark:bg-stone-700 rounded-lg appearance-none cursor-pointer accent-emerald-600 focus:outline-hidden touch-pan-x"
            />
            <span className="text-[10px] text-stone-400 font-bold">100%</span>
          </div>
          {/* Opacity Presets */}
          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            {[
              { label: '極薄 (15%)', val: 15 },
              { label: '淡め (25%)', val: 25 },
              { label: '標準 (30%)', val: 30 },
              { label: 'くっきり (60%)', val: 60 },
              { label: '濃いめ (85%)', val: 85 },
            ].map((p) => (
              <button
                key={p.val}
                type="button"
                aria-pressed={(gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY) === p.val}
                onClick={() =>
                  onChangeGridSettings?.((prev) => ({
                    ...prev,
                    gridOpacity: p.val,
                  }))
                }
                className={`flex-1 min-w-fit px-2 py-1 rounded text-[10px] font-bold border whitespace-nowrap transition-colors ${
                  (gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY) === p.val
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-stone-100 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
