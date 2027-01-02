// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  useProjectStorage,
  estimateProjectStorageBytes,
  LOCAL_STORAGE_SAFE_JSON_BYTES,
  LOCAL_STORAGE_KEY,
} from './useProjectStorage';
import { useUndoRedo, estimateGlyphHistoryBytes, MAX_HISTORY_BYTES } from './useUndoRedo';
import * as storageManager from '../utils/storageManager';
import { createDefaultProject } from '../utils/font/projectDefaults';
import { FontProject, GlyphData, PathContour } from '../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function makeSquareContour(id: string, offset = 0): PathContour {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}-1`, x: 100 + offset, y: 100, type: 'corner' },
      { id: `${id}-2`, x: 400 + offset, y: 100, type: 'corner' },
      { id: `${id}-3`, x: 400 + offset, y: 400, type: 'corner' },
      { id: `${id}-4`, x: 100 + offset, y: 400, type: 'corner' },
    ],
  };
}

function makeLargeProject(glyphCount: number, nodesPerContour = 14): FontProject {
  const base = createDefaultProject();
  const glyphs: Record<number, GlyphData> = {};
  for (let i = 0; i < glyphCount; i++) {
    const unicode = 0x4e00 + i;
    const nodes = Array.from({ length: nodesPerContour }, (_, n) => ({
      id: `n-${i}-${n}`,
      x: 100 + n * 40,
      y: 200 + (n % 3) * 150,
      type: 'smooth' as const,
      handleIn: { x: 90 + n * 40, y: 190 + (n % 3) * 150 },
      handleOut: { x: 110 + n * 40, y: 210 + (n % 3) * 150 },
    }));
    glyphs[unicode] = {
      unicode,
      char: String.fromCodePoint(unicode),
      name: `uni${unicode.toString(16).toUpperCase()}`,
      advanceWidth: 1000,
      lsb: 50,
      modified: true,
      contours: [{ id: `c-${i}`, closed: true, nodes }],
    };
  }
  return {
    ...base,
    id: 'large-3k-proj',
    glyphs,
    updatedAt: 5000,
  };
}

describe('Large-scale stability: storage & Undo/Redo optimizations', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('skips synchronous LocalStorage JSON serialization on 3,000-glyph projects while saving reliably to IndexedDB', async () => {
    const largeProj = makeLargeProject(3000, 14);
    expect(estimateProjectStorageBytes(largeProj)).toBeGreaterThan(LOCAL_STORAGE_SAFE_JSON_BYTES);

    vi.spyOn(storageManager, 'loadProjectFromIndexedDB').mockResolvedValue({
      status: 'ok',
      project: largeProj,
      updatedAt: largeProj.updatedAt,
    });
    const saveIdbSpy = vi.spyOn(storageManager, 'saveProjectToIndexedDB').mockResolvedValue(true);
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');

    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useProjectStorage>;
    const toasts: string[] = [];
    function Harness() {
      api = useProjectStorage({
        onShowToast: (msg) => toasts.push(msg),
      });
      return null;
    }

    await act(async () => {
      root.render(<Harness />);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(api.isStorageLoading).toBe(false);
    expect(Object.keys(api.project.glyphs).length).toBe(3000);

    // Mutate one glyph and advance past the 2000ms auto-save debounce
    await act(async () => {
      api.setProject((prev) => ({
        ...prev,
        updatedAt: 6000,
        glyphs: {
          ...prev.glyphs,
          [0x4e00]: {
            ...prev.glyphs[0x4e00],
            lsb: 88,
          },
        },
      }));
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2200);
    });

    expect(saveIdbSpy).toHaveBeenCalledTimes(1);
    expect(setItemSpy).not.toHaveBeenCalledWith(LOCAL_STORAGE_KEY, expect.any(String));
    expect(toasts.filter((m) => m.includes('プロジェクトが大容量のため'))).toHaveLength(1);

    // Advance well past the 120s error throttle and edit again: info toast must NOT repeat
    await act(async () => {
      await vi.advanceTimersByTimeAsync(130_000);
      api.setProject((prev) => ({
        ...prev,
        updatedAt: 7000,
        glyphs: {
          ...prev.glyphs,
          [0x4e00]: {
            ...prev.glyphs[0x4e00],
            lsb: 92,
          },
        },
      }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2200);
    });
    expect(saveIdbSpy).toHaveBeenCalledTimes(2);
    expect(toasts.filter((m) => m.includes('プロジェクトが大容量のため'))).toHaveLength(1);

    // Even if IndexedDB subsequently fails right after the info toast, the error toast is NOT suppressed
    saveIdbSpy.mockResolvedValueOnce(false);
    await act(async () => {
      api.setProject((prev) => ({
        ...prev,
        updatedAt: 8000,
        glyphs: {
          ...prev.glyphs,
          [0x4e00]: {
            ...prev.glyphs[0x4e00],
            lsb: 96,
          },
        },
      }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2200);
    });
    expect(toasts.some((m) => m.includes('IndexedDBへの保存が確認できていません'))).toBe(true);

    // Also verify pagehide / beforeunload does not serialize into localStorage when oversized
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
      await Promise.resolve();
    });
    expect(setItemSpy).not.toHaveBeenCalledWith(LOCAL_STORAGE_KEY, expect.any(String));

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('does not re-emit oversized info toast after remounting in the same browser session', async () => {
    const largeProj = makeLargeProject(3000, 14);
    vi.spyOn(storageManager, 'loadProjectFromIndexedDB').mockResolvedValue({
      status: 'ok',
      project: largeProj,
      updatedAt: largeProj.updatedAt,
    });
    vi.spyOn(storageManager, 'saveProjectToIndexedDB').mockResolvedValue(true);

    vi.useFakeTimers();
    const mountAndEdit = async () => {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);
      let api!: ReturnType<typeof useProjectStorage>;
      const toasts: string[] = [];
      function Harness() {
        api = useProjectStorage({
          onShowToast: (msg) => toasts.push(msg),
        });
        return null;
      }
      await act(async () => {
        root.render(<Harness />);
        await Promise.resolve();
        await Promise.resolve();
      });
      await act(async () => {
        api.setProject((prev) => ({
          ...prev,
          updatedAt: (prev.updatedAt || 0) + 1000,
          glyphs: {
            ...prev.glyphs,
            [0x4e00]: {
              ...prev.glyphs[0x4e00],
              lsb: 77,
            },
          },
        }));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2200);
      });
      await act(async () => {
        root.unmount();
      });
      container.remove();
      return toasts;
    };

    const firstSessionToasts = await mountAndEdit();
    const reloadedSessionToasts = await mountAndEdit();

    expect(firstSessionToasts.filter((m) => m.includes('プロジェクトが大容量のため'))).toHaveLength(1);
    expect(reloadedSessionToasts.filter((m) => m.includes('プロジェクトが大容量のため'))).toHaveLength(0);
  });

  it('memoizes glyph byte size estimates in WeakMap and restores atomic batch + config snapshots cleanly', () => {
    const gA: GlyphData = {
      unicode: 0x3042,
      char: 'あ',
      name: 'uni3042',
      advanceWidth: 1000,
      lsb: 50,
      contours: [makeSquareContour('c-a', 0)],
    };
    const gB: GlyphData = {
      unicode: 0x3044,
      char: 'い',
      name: 'uni3044',
      advanceWidth: 1000,
      lsb: 50,
      contours: [makeSquareContour('c-b', 100)],
    };

    const bytes1 = estimateGlyphHistoryBytes(gA);
    const bytes2 = estimateGlyphHistoryBytes(gA);
    expect(bytes1).toBeGreaterThan(256);
    expect(bytes2).toBe(bytes1);
    expect(MAX_HISTORY_BYTES).toBe(32 * 1024 * 1024);

    const base = createDefaultProject();
    const initialProj: FontProject = {
      ...base,
      glyphs: {
        [0x3042]: gA,
        [0x3044]: gB,
      },
    };
    const projectRef = { current: initialProj };
    const currentGlyphRef = { current: gA };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let undoApi!: ReturnType<typeof useUndoRedo>;
    function Harness() {
      const [proj, setProj] = React.useState<FontProject>(initialProj);
      projectRef.current = proj;
      undoApi = useUndoRedo({
        projectRef,
        currentGlyphRef,
        selectedUnicode: 0x3042,
        selectedChar: 'あ',
        setProject: (updater) => {
          setProj((prev) => {
            const next = typeof updater === 'function' ? updater(prev) : updater;
            projectRef.current = next;
            return next;
          });
        },
      });
      return null;
    }

    act(() => {
      root.render(<Harness />);
    });

    // Commit atomic batch covering both glyphs, then mutate both glyphs in project
    act(() => {
      undoApi.commitAtomicBatch([0x3042, 0x3044], undefined, { label: 'batch-geom' });
      const nextProj: FontProject = {
        ...projectRef.current,
        glyphs: {
          ...projectRef.current.glyphs,
          [0x3042]: { ...gA, contours: [makeSquareContour('c-a-mod', 300)], lsb: 400 },
          [0x3044]: { ...gB, contours: [makeSquareContour('c-b-mod', 300)], lsb: 400 },
        },
      };
      projectRef.current = nextProj;
      currentGlyphRef.current = nextProj.glyphs[0x3042];
    });

    // Single Undo restores BOTH glyphs atomically
    act(() => {
      undoApi.handleUndo();
    });
    expect(projectRef.current.glyphs[0x3042].contours[0].id).toBe('c-a');
    expect(projectRef.current.glyphs[0x3044].contours[0].id).toBe('c-b');
    expect(projectRef.current.glyphs[0x3042].lsb).toBe(50);

    // Identical project config commit does not push duplicate snapshots
    const prevUndoCount = undoApi.undoStack.length;
    act(() => {
      undoApi.commitProjectHistory();
      undoApi.commitProjectHistory();
    });
    expect(undoApi.undoStack.length).toBe(prevUndoCount);

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
