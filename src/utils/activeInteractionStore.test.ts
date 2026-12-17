import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  beginActiveInteraction,
  createActiveInteractionToken,
  endActiveInteraction,
  isInteractionActive,
  onNextInteractionIdle,
  resetActiveInteractionStoreForTests,
} from './activeInteractionStore';

describe('activeInteractionStore', () => {
  afterEach(() => {
    resetActiveInteractionStoreForTests();
  });

  it('tracks ref-counted active interactions and fires idle listeners synchronously when already idle', () => {
    expect(isInteractionActive()).toBe(false);

    const immediate = vi.fn();
    onNextInteractionIdle(immediate);
    expect(immediate).toHaveBeenCalledTimes(1);

    beginActiveInteraction();
    beginActiveInteraction();
    expect(isInteractionActive()).toBe(true);

    const deferred = vi.fn();
    onNextInteractionIdle(deferred);
    expect(deferred).not.toHaveBeenCalled();

    endActiveInteraction();
    expect(isInteractionActive()).toBe(true);
    expect(deferred).not.toHaveBeenCalled();

    endActiveInteraction();
    expect(isInteractionActive()).toBe(false);
    expect(deferred).toHaveBeenCalledTimes(1);
  });

  it('makes createActiveInteractionToken setActive idempotent and supports cancelling idle listeners', () => {
    const token = createActiveInteractionToken();
    token.setActive(true);
    token.setActive(true);
    expect(isInteractionActive()).toBe(true);
    expect(token.isActive()).toBe(true);

    const cancelled = vi.fn();
    const activeListener = vi.fn();
    const cancel = onNextInteractionIdle(cancelled);
    onNextInteractionIdle(activeListener);
    cancel();

    token.setActive(false);
    expect(isInteractionActive()).toBe(false);
    expect(token.isActive()).toBe(false);
    expect(cancelled).not.toHaveBeenCalled();
    expect(activeListener).toHaveBeenCalledTimes(1);

    // Extra setActive(false) is a safe no-op
    token.setActive(false);
    expect(isInteractionActive()).toBe(false);
  });
});
