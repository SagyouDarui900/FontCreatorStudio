import React, { useEffect, useRef, useState } from 'react';

export interface DraftNumberInputProps {
  value: number;
  min: number;
  max: number;
  allowNegative?: boolean;
  clamp: (val: number) => number;
  onCommit: (val: number) => void;
  ariaLabel: string;
  className: string;
}

export const DraftNumberInput: React.FC<DraftNumberInputProps> = ({
  value,
  min,
  max,
  allowNegative = false,
  clamp,
  onCommit,
  ariaLabel,
  className,
}) => {
  const [draft, setDraft] = useState<string>(() => String(value));
  const [isFocused, setIsFocused] = useState(false);
  const lastCommittedRef = useRef<number>(value);

  useEffect(() => {
    if (!isFocused || value !== lastCommittedRef.current) {
      setDraft(String(value));
      lastCommittedRef.current = value;
    }
  }, [value, isFocused]);

  const commitDraft = (rawOverride?: string) => {
    const source = rawOverride !== undefined ? rawOverride : draft;
    const trimmed = source.trim();
    if (trimmed === '' || trimmed === '-') {
      setDraft(String(value));
      lastCommittedRef.current = value;
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      lastCommittedRef.current = value;
      return;
    }
    const clamped = clamp(parsed);
    lastCommittedRef.current = clamped;
    setDraft(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  };

  const pattern = allowNegative ? /^-?\d*$/ : /^\d*$/;

  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      value={draft}
      onFocus={(e) => {
        setIsFocused(true);
        setDraft(String(value));
        lastCommittedRef.current = value;
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const raw = e.target.value;
        if (!pattern.test(raw)) return;
        setDraft(raw);
        if (raw !== '' && raw !== '-') {
          const parsed = Number(raw);
          if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
            const clamped = clamp(parsed);
            lastCommittedRef.current = clamped;
            onCommit(clamped);
          }
        }
      }}
      onBlur={(e) => {
        setIsFocused(false);
        commitDraft(e.currentTarget.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitDraft(e.currentTarget.value);
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          e.stopPropagation();
          setDraft(String(value));
          lastCommittedRef.current = value;
          e.currentTarget.blur();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const step = e.shiftKey ? 10 : 1;
          const base = Number.isFinite(Number(draft)) && draft !== '' && draft !== '-' ? Number(draft) : value;
          const next = clamp(base + (e.key === 'ArrowUp' ? step : -step));
          lastCommittedRef.current = next;
          setDraft(String(next));
          onCommit(next);
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className={className}
    />
  );
};
