// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { StorageManagerModal } from './StorageManagerModal';
import { FontProject } from '../types';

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
});
