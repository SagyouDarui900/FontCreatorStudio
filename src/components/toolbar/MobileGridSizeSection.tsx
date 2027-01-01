import React from 'react';
import { DEFAULT_GRID_OPACITY, DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import { stepGridSize } from '../../utils/gridGuideHelpers';
import { GridSettings } from '../../types';

export interface MobileGridSizeSectionProps {
  gridSettings: GridSettings;
  setGridSettings: React.Dispatch<React.SetStateAction<GridSettings>>;
  isLight: boolean;
  draftGridSize: string;
  setDraftGridSize: React.Dispatch<React.SetStateAction<string>>;
  commitDraftGridSize: () => void;
}

export const MobileGridSizeSection: React.FC<MobileGridSizeSectionProps> = ({
  gridSettings,
  setGridSettings,
  isLight,
  draftGridSize,
  setDraftGridSize,
  commitDraftGridSize,
}) => (
  <div className="p-3 rounded-2xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 space-y-3 mb-3 shrink-0">
    <div className="flex items-center justify-between">
      <span className="font-bold text-xs text-stone-700 dark:text-stone-300">
        グリッドサイズ
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() =>
            setGridSettings((prev) => ({
              ...prev,
              gridSize: stepGridSize(prev.gridSize || DEFAULT_GRID_SIZE, 'down'),
            }))
          }
          className="w-8 h-8 rounded-lg flex items-center justify-center border border-stone-300 dark:border-stone-700 active:bg-stone-200 dark:active:bg-stone-800 text-base font-bold select-none"
        >
          -
        </button>
        <div className="flex items-center bg-white dark:bg-stone-800 rounded-lg px-2.5 py-1 border border-stone-300 dark:border-stone-700">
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
            className="w-14 text-center font-mono font-bold text-emerald-700 dark:text-emerald-300 text-base sm:text-sm bg-transparent focus:outline-hidden"
          />
          <span className="text-xs font-mono text-stone-500 font-bold">unit</span>
        </div>
        <button
          type="button"
          onClick={() =>
            setGridSettings((prev) => ({
              ...prev,
              gridSize: stepGridSize(prev.gridSize || DEFAULT_GRID_SIZE, 'up'),
            }))
          }
          className="w-8 h-8 rounded-lg flex items-center justify-center border border-stone-300 dark:border-stone-700 active:bg-stone-200 dark:active:bg-stone-800 text-base font-bold select-none"
        >
          +
        </button>
      </div>
    </div>

    {/* Range Slider */}
    <div className="flex items-center gap-2 pt-1">
      <span className="text-xs font-mono text-stone-400 font-bold">5</span>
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
        className="flex-1 h-2 bg-stone-200 dark:bg-stone-700 rounded-lg appearance-none cursor-pointer accent-emerald-600 focus:outline-hidden"
      />
      <span className="text-xs font-mono text-stone-400 font-bold">250</span>
    </div>

    {/* Quick Presets */}
    <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 pt-1">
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
          className={`py-1.5 px-1 min-w-0 truncate whitespace-nowrap rounded-lg text-xs font-mono font-bold border ${
            (gridSettings.gridSize || DEFAULT_GRID_SIZE) === size
              ? 'bg-emerald-600 text-white border-emerald-600'
              : isLight
              ? 'bg-white border-stone-200 text-stone-700 hover:bg-stone-100'
              : 'bg-stone-800 border-stone-700 text-stone-300 hover:bg-stone-700'
          }`}
        >
          {size} unit
        </button>
      ))}
    </div>

    {/* Mobile Grid Opacity (濃さ・透明度) */}
    <div className="pt-2 mt-1 border-t border-stone-200 dark:border-stone-800">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs font-bold text-stone-600 dark:text-stone-300">
          グリッド線の濃さ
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
            setGridSettings((prev) => ({
              ...prev,
              gridOpacity: val,
            }));
          }}
          className="flex-1 h-2 bg-stone-200 dark:bg-stone-700 rounded-lg appearance-none cursor-pointer accent-emerald-600 focus:outline-hidden"
        />
        <span className="text-[10px] text-stone-400 font-bold">100%</span>
      </div>
      <div className="grid grid-cols-4 gap-1 pt-1.5">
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
            className={`py-1 rounded-lg text-xs font-bold border ${
              (gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY) === p.val
                ? 'bg-emerald-600 text-white border-emerald-600 '
                : isLight
                ? 'bg-white border-stone-200 text-stone-600 hover:bg-stone-100'
                : 'bg-stone-800 border-stone-700 text-stone-300 hover:bg-stone-700'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  </div>
);
