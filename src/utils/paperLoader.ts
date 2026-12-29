import type paperNamespace from 'paper/dist/paper-core';

type PaperModule = typeof paperNamespace;

let cachedPaper: PaperModule | null = null;
let loadingPromise: Promise<PaperModule> | null = null;

/**
 * Returns the cached Paper.js module synchronously if it has already been loaded.
 */
export function getLoadedPaperSync(): PaperModule | null {
  return cachedPaper;
}

/**
 * Lazily loads `paper/dist/paper-core` once and caches the resolved module.
 * Safe to call repeatedly from both browser UI and Web Worker contexts.
 */
export function loadPaper(): Promise<PaperModule> {
  if (cachedPaper) {
    return Promise.resolve(cachedPaper);
  }
  if (!loadingPromise) {
    loadingPromise = import('paper/dist/paper-core')
      .then((mod) => {
        const resolved = ((mod as { default?: PaperModule }).default ?? mod) as PaperModule;
        cachedPaper = resolved;
        return resolved;
      })
      .catch((err) => {
        loadingPromise = null;
        throw err;
      });
  }
  return loadingPromise;
}

/**
 * Starts loading Paper.js in the background without blocking callers.
 */
export function preloadPaper(): void {
  if (!cachedPaper && !loadingPromise) {
    void loadPaper().catch(() => {
      // Transient chunk fetch errors are cleared in loadPaper() and retried on next use.
    });
  }
}
