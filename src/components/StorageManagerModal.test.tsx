// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { StorageManagerModal } from './StorageManagerModal';
import { FontProject } from '../types';
import * as indexedDBStorage from '../utils/indexedDBStorage';
import { createDefaultProject } from '../utils/font/projectDefaults';
import { listSnapshots } from '../utils/storageManager';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function findButtonByText(text: string): HTMLButtonElement | undefined {
  return Array.from(document.body.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(text)
  ) as HTMLButtonElement | undefined;
}

describe('StorageManagerModal cache cleanup confirmation (M21)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  function renderModal() {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onShowToast = vi.fn();
    act(() => {
      root.render(
        <StorageManagerModal
          isOpen={true}
          onClose={vi.fn()}
          project={{} as FontProject}
          setProject={vi.fn()}
          theme="light"
          onShowToast={onShowToast}
        />
      );
    });
    return { host, root, onShowToast };
  }

  it('asks for confirmation listing the reference-display setting before clearing', () => {
    localStorage.setItem('fcs_glyph_overlay', JSON.stringify({ enabled: true }));
    const { host, root } = renderModal();

    const cleanButton = findButtonByText('キャッシュ整理');
    expect(cleanButton).toBeDefined();
    act(() => {
      cleanButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // Confirmation dialog lists the settings to be deleted, including the
    // reference-display (overlay) setting. Nothing is deleted yet.
    expect(document.body.textContent).toContain('参照表示設定');
    expect(localStorage.getItem('fcs_glyph_overlay')).not.toBeNull();

    act(() => {
      findButtonByText('キャンセル')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(localStorage.getItem('fcs_glyph_overlay')).not.toBeNull();
    expect(document.body.textContent).not.toContain('参照表示設定');

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('deletes the listed settings only after confirming', () => {
    localStorage.setItem('fcs_glyph_overlay', JSON.stringify({ enabled: true }));
    const { host, root, onShowToast } = renderModal();

    act(() => {
      findButtonByText('キャッシュ整理')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    act(() => {
      findButtonByText('整理する')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(localStorage.getItem('fcs_glyph_overlay')).toBeNull();
    expect(onShowToast).toHaveBeenCalledWith(
      expect.stringContaining('既定値に戻ります'),
      'success'
    );

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('requires confirmation and auto-snapshots current data before restoring an IndexedDB autosave entry', async () => {
    const currentProject = createDefaultProject();
    currentProject.name = 'CurrentWork';
    currentProject.metadata.familyName = 'CurrentWork';
    currentProject.glyphs[0x3042] = {
      unicode: 0x3042,
      char: 'あ',
      name: 'uni3042',
      advanceWidth: 1000,
      lsb: 50,
      contours: [
        {
          id: 'c1',
          closed: true,
          nodes: [
            { id: 'p1', x: 100, y: 100, type: 'corner' },
            { id: 'p2', x: 200, y: 100, type: 'corner' },
            { id: 'p3', x: 150, y: 200, type: 'corner' },
          ],
        },
      ],
    };

    const recoveredProject = createDefaultProject();
    recoveredProject.id = 'recovered-id';
    recoveredProject.name = 'RecoveredWork';
    recoveredProject.metadata.familyName = 'RecoveredWork';

    const listSpy = vi
      .spyOn(indexedDBStorage, 'listAutosaveHistoryFromIndexedDB')
      .mockResolvedValue([
        {
          id: 'auto-1',
          timestamp: Date.now() - 60000,
          projectName: 'RecoveredWork',
          glyphCount: 0,
          project: recoveredProject,
        },
      ]);

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const setProject = vi.fn();
    const onProjectReplaced = vi.fn();
    const onShowToast = vi.fn();

    await act(async () => {
      root.render(
        <StorageManagerModal
          isOpen={true}
          onClose={vi.fn()}
          project={currentProject}
          setProject={setProject}
          onProjectReplaced={onProjectReplaced}
          theme="light"
          onShowToast={onShowToast}
        />
      );
      await Promise.resolve();
    });

    act(() => {
      findButtonByText('IndexedDB クラッシュ復元')?.click();
    });

    expect(document.body.textContent).toContain('RecoveredWork');

    act(() => {
      findButtonByText('この時点へ復元')?.click();
    });

    // Confirmation dialog shown; project not replaced yet
    expect(document.body.textContent).toContain('自動保存データの復元');
    expect(setProject).not.toHaveBeenCalled();

    act(() => {
      findButtonByText('復元を実行する')?.click();
    });

    expect(setProject).toHaveBeenCalledTimes(1);
    expect(onProjectReplaced).toHaveBeenCalledTimes(1);
    expect(onShowToast).toHaveBeenCalledWith(
      expect.stringContaining('復元前の作業データは自動バックアップしました'),
      'success'
    );
    const snapshots = listSnapshots();
    expect(snapshots.some((s) => s.type === 'auto' && s.label?.includes('自動保存復元前'))).toBe(true);

    listSpy.mockRestore();
    act(() => {
      root.unmount();
    });
    host.remove();
  });
});
