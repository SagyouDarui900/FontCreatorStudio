import React, { ComponentProps, ComponentType, createContext, createElement, lazy, useContext } from 'react';

const DYNAMIC_IMPORT_ERROR_PATTERNS = [
  'failed to fetch dynamically imported module',
  'error loading dynamically imported module',
  'importing a module script failed',
  'loading chunk',
  'loading css chunk',
  'unable to preload css',
];

export const ModalRetryContext = createContext<number>(0);

export function isDynamicImportError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';
  const lower = message.toLowerCase();
  return DYNAMIC_IMPORT_ERROR_PATTERNS.some((pattern) => lower.includes(pattern));
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function importWithRetries<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  retries: number,
  baseDelayMs: number
): Promise<{ default: T }> {
  let attempt = 0;
  while (true) {
    try {
      return await importer();
    } catch (error) {
      if (attempt >= retries || !isDynamicImportError(error)) {
        throw error;
      }
      const waitMs = baseDelayMs * Math.pow(2, attempt);
      attempt += 1;
      await delay(waitMs);
    }
  }
}

export interface LazyWithRetryOptions {
  retries?: number;
  baseDelayMs?: number;
}

/**
 * Wraps `React.lazy` with automatic retries for transient dynamic-import fetch
 * failures and keys the cached lazy wrapper by `ModalRetryContext` so an
 * enclosing `ModalErrorBoundary`'s retry button triggers a fresh `import()`.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  options: LazyWithRetryOptions = {}
): ComponentType<ComponentProps<T>> {
  const retries = options.retries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 250;

  let cachedGen = -1;
  let cachedLazy: React.LazyExoticComponent<T> | null = null;

  const getLazyForGeneration = (gen: number): React.LazyExoticComponent<T> => {
    if (!cachedLazy || cachedGen !== gen) {
      cachedGen = gen;
      cachedLazy = lazy(() => importWithRetries(importer, retries, baseDelayMs));
    }
    return cachedLazy;
  };

  const RetryableLazy: React.FC<ComponentProps<T>> = (props) => {
    const retryGeneration = useContext(ModalRetryContext);
    const Component = getLazyForGeneration(retryGeneration);
    return createElement(Component, props);
  };

  return RetryableLazy;
}
