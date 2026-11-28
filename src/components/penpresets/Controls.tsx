import React from 'react';

interface SliderControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (val: number) => void;
  desc?: string;
  /** When true the control cannot be changed (e.g. the field has no
   * drawing effect for the selected pen style). */
  disabled?: boolean;
  /** Reason shown as the title attribute and in place of desc while disabled. */
  disabledNote?: string;
}

export const SliderControl: React.FC<SliderControlProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
  desc,
  disabled = false,
  disabledNote,
}) => {
  const safeValue = typeof value === 'number' && Number.isFinite(value) ? value : min;
  const handleDec = () => onChange(Math.max(min, Math.round((safeValue - step) * 100) / 100));
  const handleInc = () => onChange(Math.min(max, Math.round((safeValue + step) * 100) / 100));
  const shownDesc = disabled && disabledNote ? disabledNote : desc;

  return (
    <div
      className={`flex flex-col space-y-1 py-1 border-b border-stone-200/60 dark:border-stone-800/60 last:border-0 ${disabled ? 'opacity-50' : ''}`}
      title={disabled ? disabledNote : undefined}
    >
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-stone-700 dark:text-stone-300">{label}</span>
        <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
          {safeValue}
          {unit}
        </span>
      </div>
      {shownDesc && <span className="text-[10px] leading-tight text-stone-500 dark:text-stone-400">{shownDesc}</span>}
      <div className="flex items-center space-x-1.5">
        <button
          type="button"
          disabled={disabled}
          onClick={handleDec}
          className="w-6 h-6 shrink-0 rounded flex items-center justify-center bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 transition-colors font-bold text-xs cursor-pointer disabled:cursor-not-allowed"
        >
          -
        </button>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={safeValue}
          disabled={disabled}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="flex-1 accent-emerald-600 h-1.5 bg-stone-200 dark:bg-stone-700 rounded-lg cursor-pointer disabled:cursor-not-allowed"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={handleInc}
          className="w-6 h-6 shrink-0 rounded flex items-center justify-center bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 transition-colors font-bold text-xs cursor-pointer disabled:cursor-not-allowed"
        >
          +
        </button>
      </div>
    </div>
  );
};

interface ToggleControlProps {
  label: string;
  checked: boolean;
  onChange: (val: boolean) => void;
  desc?: string;
  disabled?: boolean;
  disabledNote?: string;
}

export const ToggleControl: React.FC<ToggleControlProps> = ({
  label,
  checked,
  onChange,
  desc,
  disabled = false,
  disabledNote,
}) => {
  const shownDesc = disabled && disabledNote ? disabledNote : desc;
  return (
    <div
      className={`flex items-center justify-between py-1.5 border-b border-stone-200/60 dark:border-stone-800/60 last:border-0 ${disabled ? 'opacity-50' : ''}`}
      title={disabled ? disabledNote : undefined}
    >
      <div className="flex flex-col pr-2">
        <span className="text-xs font-medium text-stone-700 dark:text-stone-300">{label}</span>
        {shownDesc && <span className="text-[10px] leading-tight text-stone-500 dark:text-stone-400">{shownDesc}</span>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-disabled={disabled}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:cursor-not-allowed ${
          checked ? 'bg-emerald-600' : 'bg-stone-300 dark:bg-stone-700'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
            checked ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
};
