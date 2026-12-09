// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// The full editor uses browser APIs jsdom does not provide.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver = ResizeObserverStub;
if (typeof window.matchMedia !== 'function') {
  (window as unknown as Record<string, unknown>).matchMedia = () => ({
    matches: false,
    media: '',
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}

type FakeRegistration = { update: ReturnType<typeof vi.fn> };
type RegisterSWOptions = {
  onRegisteredSW?: (swUrl: string, registration?: FakeRegistration) => void;
  onNeedRefresh?: () => void;
};

const captured = vi.hoisted(() => ({ options: null as RegisterSWOptions | null }));

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: (options: RegisterSWOptions) => {
    captured.options = options;
    return {
      needRefresh: [false, () => {}],
      updateServiceWorker: async () => {},
    };
  },
}));

const HOURLY_MS = 60 * 60 * 1000;

describe('Service Worker hourly update interval', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it(
    'registers one hourly update check, replaces it on re-registration, and clears it on unmount',
    { timeout: 60000 },
    async () => {
      window.localStorage.clear();
      const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
      const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');

      const hourlyIntervalIds = (): unknown[] => {
        const ids: unknown[] = [];
        setIntervalSpy.mock.calls.forEach((call, i) => {
          if (call[1] === HOURLY_MS) ids.push(setIntervalSpy.mock.results[i]?.value);
        });
        return ids;
      };
      const hourlyCallbacks = (): Array<() => void> => {
        const callbacks: Array<() => void> = [];
        setIntervalSpy.mock.calls.forEach((call) => {
          if (call[1] === HOURLY_MS) callbacks.push(call[0] as () => void);
        });
        return callbacks;
      };

      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);
      let unmounted = false;
      const unmountOnce = () => {
        if (unmounted) return;
        unmounted = true;
        act(() => {
          root.unmount();
        });
      };
      try {
        act(() => {
          root.render(<App />);
        });
        await vi.waitFor(
          () => {
            expect(container.textContent).toContain('U+3042');
          },
          { timeout: 10000, interval: 100 }
        );

        expect(captured.options?.onRegisteredSW).toBeTypeOf('function');

        const firstReg: FakeRegistration = { update: vi.fn(async () => {}) };
        act(() => {
          captured.options?.onRegisteredSW?.('sw.js', firstReg);
        });
        expect(hourlyIntervalIds()).toHaveLength(1);

        // The registered callback drives registration.update().
        await act(async () => {
          hourlyCallbacks()[0]();
        });
        expect(firstReg.update).toHaveBeenCalledTimes(1);

        // Re-registration stops the previous interval before starting a new one.
        const secondReg: FakeRegistration = { update: vi.fn(async () => {}) };
        act(() => {
          captured.options?.onRegisteredSW?.('sw.js', secondReg);
        });
        const ids = hourlyIntervalIds();
        expect(ids).toHaveLength(2);
        expect(clearIntervalSpy).toHaveBeenCalledWith(ids[0]);

        act(() => {
          root.unmount();
        });
        expect(clearIntervalSpy).toHaveBeenCalledWith(ids[1]);
        unmounted = true;
      } finally {
        unmountOnce();
        container.remove();
      }
    }
  );
});
