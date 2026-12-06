import React, { useRef } from 'react';
import { Check } from 'lucide-react';
import { ThemeMode, THEME_PRESETS, ThemeClasses } from '../../utils/theme';

export interface ThemePresetListProps {
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  onSelectPreset: (presetId: ThemeMode, presetName: string) => void;
  compact?: boolean;
}

export const ThemePresetList: React.FC<ThemePresetListProps> = ({
  theme,
  themeClasses,
  onSelectPreset,
  compact = false,
}) => {
  const listRef = useRef<HTMLDivElement>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') {
      return;
    }
    const buttons = listRef.current
      ? Array.from(listRef.current.querySelectorAll<HTMLButtonElement>('button[data-theme-preset]'))
      : [];
    if (buttons.length === 0) return;

    e.preventDefault();
    const activeIndex = buttons.findIndex((b) => b === document.activeElement);
    let nextIndex = 0;
    if (e.key === 'ArrowDown') {
      nextIndex = activeIndex >= 0 ? (activeIndex + 1) % buttons.length : 0;
    } else if (e.key === 'ArrowUp') {
      nextIndex = activeIndex >= 0 ? (activeIndex - 1 + buttons.length) % buttons.length : buttons.length - 1;
    } else if (e.key === 'End') {
      nextIndex = buttons.length - 1;
    }
    buttons[nextIndex]?.focus();
  };

  return (
    <div
      ref={listRef}
      role="radiogroup"
      aria-label="カラーテーマ一覧"
      onKeyDown={handleKeyDown}
      className={compact ? 'space-y-1.5' : 'space-y-2'}
    >
      {THEME_PRESETS.map((p) => {
        const isActive = theme === p.id;
        return (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={isActive}
            data-theme-preset={p.id}
            onClick={(e) => {
              e.stopPropagation();
              onSelectPreset(p.id, p.name);
            }}
            className={`w-full text-left ${
              compact ? 'p-2' : 'p-2.5'
            } min-h-[44px] sm:min-h-0 rounded-xl border flex items-start space-x-2.5 cursor-pointer transition-colors ${
              isActive
                ? `${themeClasses.activeTool} border-transparent`
                : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
            }`}
          >
            {/* Color Preview Swatch */}
            <div
              className={`${
                compact ? 'w-7 h-7 rounded-md' : 'w-8 h-8 rounded-lg'
              } border shrink-0 flex items-center justify-center relative overflow-hidden mt-0.5`}
              style={{
                backgroundColor: p.previewBg,
                borderColor: p.previewBorder,
              }}
            >
              <div
                className={`${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} rounded-sm border`}
                style={{
                  backgroundColor: p.previewCard,
                  borderColor: p.previewAccent,
                }}
              />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-bold truncate">{p.name}</span>
                <span
                  className={`text-[10px] font-semibold shrink-0 whitespace-nowrap ${
                    isActive ? 'opacity-90' : themeClasses.accentText
                  }`}
                >
                  {p.badge}
                </span>
              </div>
              <p
                className={`${
                  compact ? 'text-[10.5px]' : 'text-xs'
                } leading-snug mt-0.5 ${isActive ? 'opacity-85' : themeClasses.textMuted}`}
              >
                {p.description}
              </p>
            </div>

            {isActive && <Check className="w-4 h-4 shrink-0 mt-1" />}
          </button>
        );
      })}
    </div>
  );
};
