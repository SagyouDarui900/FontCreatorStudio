// @vitest-environment jsdom
import React, { Suspense, act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { lazyWithRetry, isDynamicImportError } from './lazyWithRetry';
import { ModalErrorBoundary } from '../components/modals/ModalErrorBoundary';
import { getThemeClasses } from './theme';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

async function flushAsync(turns = 6): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    await act(async () => {
      await Promise.resolve();
      await new Promise((r) => setTimeout(r, 15));
    });
  }
}

describe('lazyWithRetry and ModalErrorBoundary', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('recognizes browser dynamic import failure messages', () => {
    expect(
      isDynamicImportError(
        new TypeError('Failed to fetch dynamically imported module: https://example.com/StorageManagerModal.tsx')
      )
    ).toBe(true);
    expect(isDynamicImportError(new Error('Loading chunk 42 failed'))).toBe(true);
    expect(isDynamicImportError(new Error('Something unrelated'))).toBe(false);
  });

  it('automatically retries transient dynamic import errors and succeeds', async () => {
    let calls = 0;
    const Recovered: React.FC = () => <div data-testid="recovered">Recovered OK</div>;

    const LazyComp = lazyWithRetry(
      async () => {
        calls += 1;
        if (calls < 3) {
          throw new TypeError('Failed to fetch dynamically imported module: /StorageManagerModal.tsx');
        }
        return { default: Recovered };
      },
      { retries: 2, baseDelayMs: 5 }
    );

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <Suspense fallback={<div>loading</div>}>
          <LazyComp />
        </Suspense>
      );
    });

    await flushAsync();
    expect(calls).toBe(3);
    expect(container.querySelector('[data-testid="recovered"]')?.textContent).toBe('Recovered OK');

    act(() => root.unmount());
    container.remove();
  });

  it('catches exhausted dynamic import failure in ModalErrorBoundary and recovers on retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let shouldFail = true;
    const Recovered: React.FC = () => <div data-testid="manual-recovered">Loaded After Retry</div>;

    const LazyComp = lazyWithRetry(
      async () => {
        if (shouldFail) {
          throw new TypeError('Failed to fetch dynamically imported module: /StorageManagerModal.tsx');
        }
        return { default: Recovered };
      },
      { retries: 1, baseDelayMs: 5 }
    );

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onClose = vi.fn();

    act(() => {
      root.render(
        <Suspense fallback={<div>loading</div>}>
          <ModalErrorBoundary themeClasses={getThemeClasses('dark')} onClose={onClose} resetKey="storageManager">
            <LazyComp />
          </ModalErrorBoundary>
        </Suspense>
      );
    });

    await flushAsync();
    expect(container.textContent).toContain('画面の読み込みに失敗しました');

    shouldFail = false;
    const retryBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('再試行')
    );
    expect(retryBtn).toBeTruthy();

    act(() => {
      retryBtn?.click();
    });

    await flushAsync();
    expect(container.querySelector('[data-testid="manual-recovered"]')?.textContent).toBe('Loaded After Retry');

    act(() => root.unmount());
    container.remove();
  });
});
