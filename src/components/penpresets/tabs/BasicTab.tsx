import React from 'react';
import { UserPenPreset } from '../../../types';
import { SliderControl } from '../Controls';
import { PressureGraph } from '../PressureGraph';
import { DEFAULT_PRESSURE_CURVES } from '../../../utils/presetData';

interface BasicTabProps {
  workingPreset: UserPenPreset;
  setWorkingPreset: React.Dispatch<React.SetStateAction<UserPenPreset>>;
}

export const BasicTab: React.FC<BasicTabProps> = ({
  workingPreset,
  setWorkingPreset,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 items-start">
      <div className="bg-stone-50 dark:bg-stone-900/40 p-2.5 rounded-lg border border-stone-200/80 dark:border-stone-800/80 space-y-2">
        <span className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center space-x-1.5">
          <span>太さと筆圧感度</span>
        </span>

        <SliderControl
          label="ブラシ太さ"
          value={workingPreset.brushWidth}
          min={4}
          max={150}
          step={1}
          unit="px"
          onChange={(v) => setWorkingPreset((prev) => ({ ...prev, brushWidth: v }))}
        />

        <SliderControl
          label="最小太さ"
          value={workingPreset.minWidth ?? 0}
          min={0}
          max={150}
          step={1}
          unit="px"
          onChange={(v) => setWorkingPreset((prev) => ({ ...prev, minWidth: v }))}
          desc="0 = 制限なし。細い線が潰れないよう下限を直接決める"
        />

        <SliderControl
          label="最大太さ"
          value={workingPreset.maxWidth ?? 0}
          min={0}
          max={150}
          step={1}
          unit="px"
          onChange={(v) => setWorkingPreset((prev) => ({ ...prev, maxWidth: v }))}
          desc="0 = 制限なし。太さの上限を直接決める"
        />

        {/* Pressure Sensitivity Selector */}
        <div className="flex flex-col space-y-1 pt-0.5">
          <span className="text-xs font-medium text-stone-700 dark:text-stone-300">筆圧感度モード</span>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5">
            {(['high', 'normal', 'low', 'off'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setWorkingPreset((prev) => ({ ...prev, pressureSensitivity: mode }))}
                className={`py-1.5 px-2 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                  workingPreset.pressureSensitivity === mode
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 shadow-sm'
                    : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-700'
                }`}
              >
                {mode === 'high' ? '高' : mode === 'normal' ? '標準' : mode === 'low' ? '低' : 'OFF'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Pressure Curve Graph */}
      {/* Curve edits stay inside the modal until Apply; they are not
          written to the app or sticky settings while editing. */}
      <PressureGraph
        curveConfig={workingPreset.pressureCurve || DEFAULT_PRESSURE_CURVES.soft}
        pressureSensitivity={workingPreset.pressureSensitivity}
        onChangeCurveConfig={(newConfig) => {
          setWorkingPreset((prev) => ({ ...prev, pressureCurve: newConfig }));
        }}
      />
    </div>
  );
};
