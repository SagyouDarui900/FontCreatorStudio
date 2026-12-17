// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_STORAGE_KEY, useProjectStorage, withProjectDirtyHint } from './useProjectStorage';
import * as storageManager from '../utils/storageManager';
import * as indexedDBStorage from '../utils/indexedDBStorage';
import { createDefaultProject } from '../utils/font/projectDefaults';
import {
  createActiveInteractionToken,
  resetActiveInteractionStoreForTests,
} from '../utils/activeInteractionStore';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('useProjectStorage interaction deferral and dirty hints', () => {
  beforeEach(() => {
    localStorage.clear();
    resetActiveInteractionStoreForTests();
  });

  afterEach(() => {
    resetActiveInteractionStoreForTests();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('defers scheduled auto-save while pointer interaction is active and flushes once interaction ends', async () => {
    const initialProj = createDefaultProject();
    vi.spyOn(storageManager, 'loadProjectFromIndexedDB').mockResolvedValue({
      status: 'ok',
      project: initialProj,
      updatedAt: initialProj.updatedAt,
    });
    const saveIdbSpy = vi.spyOn(storageManager, 'saveProjectToIndexedDB').mockResolvedValue(true);
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    const dirtySpy = vi.spyOn(indexedDBStorage, 'markIndexedDBDirtyKeys');

    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useProjectStorage>;
    function Harness() {
      api = useProjectStorage({
        onShowToast: vi.fn(),
        autoSaveIntervalMs: 1000,
      });
      return null;
    }

    await act(async () => {
      root.render(<Harness />);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(api.isStorageLoading).toBe(false);
    setItemSpy.mockClear();
    saveIdbSpy.mockClear();
    dirtySpy.mockClear();

    const token = createActiveInteractionToken();
    token.setActive(true);

    await act(async () => {
      withProjectDirtyHint({ unicodes: [0x3042] }, () => {
        api.setProject((prev) => ({
          ...prev,
          updatedAt: (prev.updatedAt || 0) + 100,
          glyphs: {
            ...prev.glyphs,
            [0x3042]: {
              unicode: 0x3042,
              char: 'あ',
              name: 'uni3042',
              advanceWidth: 1000,
              lsb: 60,
              modified: true,
              contours: [],
            },
          },
        }));
      });
    });

    // Dirty key hint should mark only unicode 0x3042
    expect(dirtySpy).toHaveBeenCalledWith(initialProj.id, {
      unicodes: [0x3042],
      ivsKeys: [],
      internalIds: [],
    });

    // Advancing past the 1000ms auto-save debounce while interacting defers persistence
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(saveIdbSpy).not.toHaveBeenCalled();
    expect(setItemSpy.mock.calls.filter(([key]) => key === LOCAL_STORAGE_KEY)).toHaveLength(0);

    // Ending the interaction triggers the deferred auto-save cleanly
    await act(async () => {
      token.setActive(false);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(saveIdbSpy).toHaveBeenCalledTimes(1);
    expect(setItemSpy.mock.calls.filter(([key]) => key === LOCAL_STORAGE_KEY)).toHaveLength(1);

    act(() => root.unmount());
    container.remove();
  });
});
