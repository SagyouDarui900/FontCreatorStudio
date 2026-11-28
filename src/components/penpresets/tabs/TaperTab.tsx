import React from 'react';
import { UserPenPreset } from '../../../types';
import { SliderControl, ToggleControl } from '../Controls';

interface TaperTabProps {
  workingPreset: UserPenPreset;
  setWorkingPreset: React.Dispatch<React.SetStateAction<UserPenPreset>>;
  /** M13: true for sharp / polygon / sharp_round, whose dedicated
   * drawing path ignores several fields. Those controls are disabled. */
  isSharpStyle?: boolean;
}

const SHARP_NOTE = '角筆・多角形ペン・角丸筆では描画に反映されません';

export const TaperTab: React.FC<TaperTabProps> = ({
  workingPreset,
  setWorkingPreset,
  isSharpStyle = false,
}) => {
  return (
    <div className="space-y-2.5">
      <div className="bg-stone-50 dark:bg-stone-900/40 p-2.5 rounded-lg border border-stone-200/80 dark:border-stone-800/80 space-y-2">
        <span className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center space-x-1.5">
          <span>入り抜きの長さ・太さ設定</span>
        </span>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-0.5">
          <SliderControl
            label="入りの太さ"
            value={workingPreset.taperStartWidth ?? 100}
            min={0}
            max={100}
            step={5}
            unit="%"
            onChange={(v) => setWorkingPreset((prev) => ({ ...prev, taperStartWidth: v }))}
          />
          <SliderControl
            label="抜きの太さ"
            value={workingPreset.taperEndWidth ?? 100}
            min={0}
            max={100}
            step={5}
            unit="%"
            onChange={(v) => setWorkingPreset((prev) => ({ ...prev, taperEndWidth: v }))}
          />
          <SliderControl
            label="入りの長さ"
            value={workingPreset.taperStartLength ?? 0}
            min={0}
            max={100}
            step={5}
            unit="%"
            onChange={(v) => setWorkingPreset((prev) => ({ ...prev, taperStartLength: v }))}
          />
          <SliderControl
            label="抜きの長さ"
            value={workingPreset.taperEndLength ?? 0}
            min={0}
            max={100}
            step={5}
            unit="%"
            onChange={(v) => setWorkingPreset((prev) => ({ ...prev, taperEndLength: v }))}
          />
          <SliderControl
            label="入りの不透明度"
            value={workingPreset.taperStartOpacity ?? 100}
            min={0}
            max={100}
            step={5}
            unit="%"
            onChange={(v) => setWorkingPreset((prev) => ({ ...prev, taperStartOpacity: v }))}
            desc="ベクター輪郭には不透明度の情報がないため、太さの変化として近似して反映されます"
          />
          <SliderControl
            label="抜きの不透明度"
            value={workingPreset.taperEndOpacity ?? 100}
            min={0}
            max={100}
            step={5}
            unit="%"
            onChange={(v) => setWorkingPreset((prev) => ({ ...prev, taperEndOpacity: v }))}
            desc="ベクター輪郭には不透明度の情報がないため、太さの変化として近似して反映されます"
          />
          <SliderControl
            label="入りの時間"
            value={workingPreset.taperStartTime ?? 100}
            min={0}
            max={100}
            step={5}
            unit="%"
            onChange={(v) => setWorkingPreset((prev) => ({ ...prev, taperStartTime: v }))}
            desc="書き始めの時間のうち入り抜きをかける割合。100%では長さによる入りの範囲のまま。小さいほど、ゆっくり書き始めたときの入りが短くなる"
            disabled={isSharpStyle}
            disabledNote={SHARP_NOTE}
          />
          <SliderControl
            label="抜きの時間"
            value={workingPreset.taperEndTime ?? 100}
            min={0}
            max={100}
            step={5}
            unit="%"
            onChange={(v) => setWorkingPreset((prev) => ({ ...prev, taperEndTime: v }))}
            desc="書き終わりの時間のうち入り抜きをかける割合。100%では長さによる抜きの範囲のまま。小さいほど、ゆっくり書き終えたときの抜きが短くなる"
            disabled={isSharpStyle}
            disabledNote={SHARP_NOTE}
          />
        </div>

        {/* Taper Tip Shape Selector */}
        <div className="flex flex-col space-y-1 pt-1.5 border-t border-stone-200/60 dark:border-stone-800/60">
          <span className="text-xs font-medium text-stone-700 dark:text-stone-300">入り抜きの先端形状</span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setWorkingPreset((prev) => ({ ...prev, taperTipShape: 'round' }))}
              className={`py-1.5 px-2.5 rounded-md text-xs font-semibold border flex items-center justify-center space-x-1.5 cursor-pointer ${
                (workingPreset.taperTipShape || 'round') === 'round'
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300'
              }`}
            >
              <span>丸まり (ラウンド)</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkingPreset((prev) => ({ ...prev, taperTipShape: 'sharp' }))}
              className={`py-1.5 px-2.5 rounded-md text-xs font-semibold border flex items-center justify-center space-x-1.5 cursor-pointer ${
                workingPreset.taperTipShape === 'sharp'
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300'
              }`}
            >
              <span>尖り (シャープ)</span>
            </button>
          </div>
        </div>

        {/* Taper Curve Selector */}
        <div className="flex flex-col space-y-1 pt-1.5 border-t border-stone-200/60 dark:border-stone-800/60">
          <span className="text-xs font-medium text-stone-700 dark:text-stone-300">入り抜きのカーブ</span>
          <div className="grid grid-cols-3 gap-1.5">
            {([
              { value: 'linear', label: '直線' },
              { value: 'gentle', label: '緩やか' },
              { value: 'steep', label: '急' },
            ] as const).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setWorkingPreset((prev) => ({ ...prev, taperCurve: opt.value }))}
                className={`py-1.5 px-2 rounded-md text-xs font-semibold border flex items-center justify-center space-x-1.5 cursor-pointer ${
                  (workingPreset.taperCurve || 'linear') === opt.value
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                    : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                }`}
              >
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
          <span className="text-[10px] leading-tight text-stone-500 dark:text-stone-400">入り・抜きの細り方の曲線。直線はこれまでの入りの細り方のまま。緩やかは細い区間が長く続き、急は早く太さに戻る</span>
        </div>

        <ToggleControl
          label="強制入り抜き (マウス/タッチでもハライ適用)"
          checked={workingPreset.forceTaper ?? false}
          disabled={isSharpStyle}
          disabledNote={SHARP_NOTE}
          onChange={(v) => setWorkingPreset((prev) => ({ ...prev, forceTaper: v }))}
        />
        <ToggleControl
          label="強制抜き (末端の払い自動先細り)"
          checked={workingPreset.forceTaperEnd ?? false}
          disabled={isSharpStyle}
          disabledNote={SHARP_NOTE}
          onChange={(v) => setWorkingPreset((prev) => ({ ...prev, forceTaperEnd: v }))}
        />
      </div>
    </div>
  );
};
