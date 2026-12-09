// @vitest-environment jsdom
import React, { useState } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { TraceSettingsModal } from './TraceSettingsModal';
import { TraceSettings } from '../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const baseSettings: TraceSettings = {
  enabled: true,
  type: 'image',
  text: '',
  fontFamily: "'Noto Sans JP', sans-serif",
  fontSize: 1000,
  opacity: 0.8,
  scale: 1,
  offsetX: 0,
  offsetY: 0,
};

function findButton(container: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(text),
  ) as HTMLButtonElement | undefined;
}

function renderModal() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const Wrapper: React.FC = () => {
    const [current, setCurrent] = useState(baseSettings);
    return (
      <TraceSettingsModal
        isOpen
        onClose={vi.fn()}
        traceSettings={current}
        setTraceSettings={setCurrent}
        activeChar="あ"
        selectedUnicode={0x3042}
        theme="light"
      />
    );
  };
  act(() => {
    root.render(<Wrapper />);
  });
  return {
    container,
    cleanup: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function setClipboardRead(supported: boolean) {
  if (supported) {
    Object.defineProperty(navigator, 'clipboard', {
      value: { read: vi.fn() },
      configurable: true,
    });
  } else {
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    });
  }
}

describe('clipboard paste button support check (2-5)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('disables the paste button and shows the reason when clipboard.read is unavailable', () => {
    setClipboardRead(false);
    const { container, cleanup } = renderModal();
    try {
      const button = findButton(container, 'クリップボード貼付');
      expect(button).toBeDefined();
      expect(button?.disabled).toBe(true);
      expect(container.textContent).toContain('クリップボードの読み取りに非対応');
    } finally {
      cleanup();
    }
  });

  it('enables the paste button when clipboard.read is available', () => {
    setClipboardRead(true);
    const { container, cleanup } = renderModal();
    try {
      const button = findButton(container, 'クリップボード貼付');
      expect(button).toBeDefined();
      expect(button?.disabled).toBe(false);
      expect(container.textContent).not.toContain('クリップボードの読み取りに非対応');
    } finally {
      cleanup();
    }
  });
});
