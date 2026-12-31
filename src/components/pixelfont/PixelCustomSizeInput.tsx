import React, { useState, useEffect } from 'react';

// Custom size input: typing never clamps the intermediate value. The
// value is clamped to 3..128 only when the input is committed (blur or
// Enter), so values such as "1" on the way to "16" stay editable.
export function PixelCustomSizeInput({
  value,
  onCommit,
  className,
  resetNonce = 0,
}: {
  value: number;
  onCommit: (value: number) => void;
  className?: string;
  resetNonce?: number;
}) {
  const safeValue = Number.isFinite(value) ? value : 16;
  const [text, setText] = useState(String(safeValue));
  useEffect(() => {
    setText(String(safeValue));
  }, [safeValue, resetNonce]);
  const commit = () => {
    const parsed = parseInt(text, 10);
    if (Number.isFinite(parsed)) {
      onCommit(Math.max(3, Math.min(128, parsed)));
    } else {
      setText(String(safeValue));
    }
  };
  return (
    <input
      type="number"
      min="3"
      max="128"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        }
      }}
      className={className}
    />
  );
}
