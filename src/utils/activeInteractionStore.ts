/**
 * Lightweight external counter tracking whether a high-frequency pointer drag
 * or drawing stroke is currently in progress (canvas drawing, node/transform
 * drag, metrics drag, etc.).
 *
 * Used by background auto-save to defer heavy main-thread serialization
 * until the active pointer interaction finishes.
 */

let activeInteractionCount = 0;
const idleListeners = new Set<() => void>();

export function isInteractionActive(): boolean {
  return activeInteractionCount > 0;
}

export function beginActiveInteraction(): void {
  activeInteractionCount += 1;
}

export function endActiveInteraction(): void {
  if (activeInteractionCount <= 0) {
    activeInteractionCount = 0;
    return;
  }
  activeInteractionCount -= 1;
  if (activeInteractionCount === 0 && idleListeners.size > 0) {
    const snapshot = Array.from(idleListeners);
    idleListeners.clear();
    for (const listener of snapshot) {
      try {
        listener();
      } catch (err) {
        console.warn('Active interaction idle listener failed:', err);
      }
    }
  }
}

/**
 * Registers a one-shot callback to be invoked the next time active interactions
 * drop to zero. Returns an unsubscribe function.
 */
export function onNextInteractionIdle(listener: () => void): () => void {
  if (activeInteractionCount === 0) {
    listener();
    return () => {};
  }
  idleListeners.add(listener);
  return () => {
    idleListeners.delete(listener);
  };
}

/**
 * Idempotent per-session token so components/hooks can mark themselves active
 * or idle without risking unmatched increment/decrement counts.
 */
export function createActiveInteractionToken() {
  let isActive = false;
  return {
    setActive(nextActive: boolean): void {
      if (nextActive === isActive) return;
      isActive = nextActive;
      if (nextActive) {
        beginActiveInteraction();
      } else {
        endActiveInteraction();
      }
    },
    isActive(): boolean {
      return isActive;
    },
  };
}

export function resetActiveInteractionStoreForTests(): void {
  activeInteractionCount = 0;
  idleListeners.clear();
}
