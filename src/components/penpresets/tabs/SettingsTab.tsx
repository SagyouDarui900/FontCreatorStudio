import React from 'react';
import { UserPenPreset } from '../../../types';
import { SliderControl, ToggleControl } from '../Controls';

interface SettingsTabProps {
  workingPreset: UserPenPreset;
  setWorkingPreset: React.Dispatch<React.SetStateAction<UserPenPreset>>;
  /** M13: true for sharp / polygon / sharp_round, whose dedicated
   * drawing path ignores several fields. Those controls are disabled. */
  isSharpStyle?: boolean;
}

const SHARP_NOTE = '角筆・多角形ペン・角丸筆では描画に反映されません';

export const SettingsTab: React.FC<SettingsTabProps> = ({
  workingPreset,
  setWorkingPreset,
  isSharpStyle = false,
}) => {
  return (
    <div className="space-y-2.5">
      <div className="bg-stone-50 dark:bg-stone-900/40 p-2.5 rounded-lg border border-stone-200/80 dark:border-stone-800/80 space-y-2">
        <span className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center space-x-1.5">
          <span>手ぶれ補正 (Stabilizer) 設定</span>
        </span>

        <ToggleControl
          label="手ぶれ補正を有効化"
          checked={workingPreset.autoSmoothBrush ?? true}
          disabled={isSharpStyle}
          disabledNote={SHARP_NOTE}
          onChange={(v) => setWorkingPreset((prev) => ({ ...prev, autoSmoothBrush: v }))}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-0.5">
          <SliderControl
            label="常時補正強度"
            value={workingPreset.smoothingIntensity ?? 55}
            disabled={isSharpStyle}
            disabledNote={SHARP_NOTE}
            min={0}
            max={100}
            step={5}
            unit=""
            onChange={(v) => setWorkingPreset((prev) => ({ ...prev, smoothingIntensity: v }))}
          />
          <SliderControl
            label="高速時補正強度"
            value={workingPreset.speedStabilization ?? 0}
            min={0}
            max={100}
            step={5}
            unit=""
            onChange={(v) => setWorkingPreset((prev) => ({ ...prev, speedStabilization: v }))}
            desc="速く書いたところほど強く補正する"
            disabled={isSharpStyle}
            disabledNote={SHARP_NOTE}
          />
        </div>

        <div className="flex flex-col space-y-1 pt-1.5 border-t border-stone-200/60 dark:border-stone-800/60">
          <span className="text-xs font-medium text-stone-700 dark:text-stone-300">手ぶれ補正の方式</span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={isSharpStyle}
              title={isSharpStyle ? SHARP_NOTE : undefined}
              onClick={() => setWorkingPreset((prev) => ({ ...prev, stabilizationMethod: 'pre' }))}
              className={`py-1.5 px-2.5 rounded-md text-xs font-semibold border flex items-center justify-center space-x-1.5 cursor-pointer ${
                (workingPreset.stabilizationMethod || 'pre') === 'pre'
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300'
              }`}
            >
              <span>事前補正</span>
            </button>
            <button
              type="button"
              disabled={isSharpStyle}
              title={isSharpStyle ? SHARP_NOTE : undefined}
              onClick={() => setWorkingPreset((prev) => ({ ...prev, stabilizationMethod: 'post' }))}
              className={`py-1.5 px-2.5 rounded-md text-xs font-semibold border flex items-center justify-center space-x-1.5 cursor-pointer ${
                workingPreset.stabilizationMethod === 'post'
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300'
              }`}
            >
              <span>事後補正</span>
            </button>
          </div>
          <span className="text-[10px] leading-tight text-stone-500 dark:text-stone-400">事前補正は描く前に中心線をなめらかにし、事後補正は輪郭の太さを後からなめらかにする</span>
        </div>

        <ToggleControl
          label="旧方式の事前補正"
          checked={workingPreset.legacyStabilization ?? false}
          onChange={(v) => setWorkingPreset((prev) => ({ ...prev, legacyStabilization: v }))}
          desc="旧方式の3点平均による事前補正をかける"
          disabled={isSharpStyle}
          disabledNote={SHARP_NOTE}
        />

        <ToggleControl
          label="折れ・角の張り出しを保持 (転折保護)"
          checked={workingPreset.smoothPreserveCorners ?? true}
          disabled={isSharpStyle}
          disabledNote={SHARP_NOTE}
          onChange={(v) => setWorkingPreset((prev) => ({ ...prev, smoothPreserveCorners: v }))}
        />
        <ToggleControl
          label="自動合体 (交差した線の白抜き解消・自動融合)"
          checked={workingPreset.autoUnionBrush ?? false}
          onChange={(v) => setWorkingPreset((prev) => ({ ...prev, autoUnionBrush: v }))}
        />
      </div>
    </div>
  );
};
