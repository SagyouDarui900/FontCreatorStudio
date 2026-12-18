// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ModalProvider, useModalContext } from '../contexts/ModalContext';
import { RadicalsDrawer } from './RadicalsDrawer';
import { CUSTOM_PARTS_STORAGE_KEY } from './radicals';
import type { CustomPart, PathContour, RadicalLinkSource } from '../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function dispatchEscape(): void {
  window.dispatchEvent(
    new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
  );
}

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

function mountDrawer(
  onClose: () => void,
  opts?: {
    unitsPerEm?: number;
    ascender?: number;
    onInsertRadical?: (contours: PathContour[], linkSource?: RadicalLinkSource) => void;
  }
) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  let ctx!: ReturnType<typeof useModalContext>;
  function Probe() {
    ctx = useModalContext();
    return null;
  }
  act(() => {
    root.render(
      <ModalProvider>
        <Probe />
        <RadicalsDrawer
          isOpen={true}
          onClose={onClose}
          onInsertRadical={opts?.onInsertRadical ?? (() => {})}
          currentContours={[]}
          selectedChar=""
          allGlyphs={{}}
          theme="light"
          ascender={opts?.ascender ?? 800}
          unitsPerEm={opts?.unitsPerEm ?? 1000}
        />
      </ModalProvider>
    );
  });
  return {
    get ctx() {
      return ctx;
    },
    container,
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('RadicalsDrawer Escape handling', () => {
  it('closes the drawer on Escape when it is open alone', async () => {
    const onClose = vi.fn();
    const h = mountDrawer(onClose);
    try {
      act(() => {
        dispatchEscape();
      });
      await flush();
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      h.unmount();
    }
  });

  it('does not close when another handler already claimed the Escape key', async () => {
    const onClose = vi.fn();
    const h = mountDrawer(onClose);
    // A handler registered after the drawer's (e.g. a modal opened above
    // it) claims the key via preventDefault.
    const claimKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') e.preventDefault();
    };
    window.addEventListener('keydown', claimKey);
    try {
      act(() => {
        dispatchEscape();
      });
      await flush();
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', claimKey);
      h.unmount();
    }
  });

  it('does not close while a ModalContext modal is open, and closes again after it closes', async () => {
    const onClose = vi.fn();
    const h = mountDrawer(onClose);
    try {
      act(() => {
        h.ctx.openModal('fontInfo');
      });
      expect(h.ctx.modalStack).toEqual(['fontInfo']);

      act(() => {
        dispatchEscape();
      });
      await flush();
      expect(onClose).not.toHaveBeenCalled();

      act(() => {
        h.ctx.closeModal();
      });
      act(() => {
        dispatchEscape();
      });
      await flush();
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      h.unmount();
    }
  });

  it('does not close while its own license modal is open', async () => {
    const onClose = vi.fn();
    const h = mountDrawer(onClose);
    try {
      // Open the bundled-fonts license modal from the drawer header.
      const licenseButton = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('OFL 1.1 ライセンス一覧')
      );
      expect(licenseButton).toBeDefined();
      act(() => {
        licenseButton!.click();
      });
      act(() => {
        dispatchEscape();
      });
      await flush();
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      h.unmount();
    }
  });

  it('closes CustomPartsTab delete confirmation on Escape without closing the drawer', async () => {
    localStorage.setItem('font_editor_custom_parts_initialized_v1', '1');
    const part: CustomPart = {
      id: 'p_del_test',
      name: 'テスト部首',
      category: 'hen',
      contours: [
        {
          id: 'c1',
          closed: true,
          nodes: [
            { id: 'n1', x: 100, y: 100, handleIn: null, handleOut: null, type: 'corner' },
            { id: 'n2', x: 300, y: 100, handleIn: null, handleOut: null, type: 'corner' },
            { id: 'n3', x: 300, y: 400, handleIn: null, handleOut: null, type: 'corner' },
          ],
        },
      ],
      createdAt: 1,
      updatedAt: 1,
    };
    localStorage.setItem(CUSTOM_PARTS_STORAGE_KEY, JSON.stringify([part]));
    const onClose = vi.fn();
    const h = mountDrawer(onClose);
    try {
      await flush();
      const customTab = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('マイパーツ')
      );
      expect(customTab).toBeDefined();
      act(() => {
        customTab!.click();
      });

      const deleteBtn = document.querySelector('button[title="パーツを削除"]') as HTMLButtonElement | null;
      expect(deleteBtn).not.toBeNull();
      act(() => {
        deleteBtn!.click();
      });

      const dialog = document.querySelector('[role="alertdialog"][aria-label="マイパーツの削除確認"]');
      expect(dialog).not.toBeNull();

      act(() => {
        dispatchEscape();
      });
      await flush();

      expect(document.querySelector('[role="alertdialog"][aria-label="マイパーツの削除確認"]')).toBeNull();
      expect(onClose).not.toHaveBeenCalled();

      // Now Escape closes the drawer itself
      act(() => {
        dispatchEscape();
      });
      await flush();
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      h.unmount();
      localStorage.removeItem(CUSTOM_PARTS_STORAGE_KEY);
      localStorage.removeItem('font_editor_custom_parts_initialized_v1');
    }
  });

  it('shows accurate 「文字割当」 label in notice when clicking an empty name frame', async () => {
    localStorage.setItem('font_editor_custom_parts_initialized_v1', '1');
    const emptyFrame: CustomPart = {
      id: 'p_empty_frame',
      name: '空枠パーツ',
      category: 'hen',
      contours: [],
      createdAt: 1,
      updatedAt: 1,
    };
    localStorage.setItem(CUSTOM_PARTS_STORAGE_KEY, JSON.stringify([emptyFrame]));
    const h = mountDrawer(vi.fn());
    try {
      await flush();
      const customTab = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('マイパーツ')
      );
      act(() => {
        customTab!.click();
      });
      const card = Array.from(document.querySelectorAll('[title*="未割当の名前枠"]'))[0] as HTMLElement | undefined;
      expect(card).toBeDefined();
      act(() => {
        card!.click();
      });
      expect(document.body.textContent).toContain('「文字割当」を押してください');
    } finally {
      h.unmount();
      localStorage.removeItem(CUSTOM_PARTS_STORAGE_KEY);
      localStorage.removeItem('font_editor_custom_parts_initialized_v1');
    }
  });

  it('scales studio-1000 custom part to 2048 UPM on original insertion while keeping linkSource.sourceContours in 1000 space', async () => {
    localStorage.setItem('font_editor_custom_parts_initialized_v1', '1');
    const part: CustomPart = {
      id: 'p_scale_test',
      name: 'スケール部首',
      category: 'hen',
      contours: [
        {
          id: 'c1',
          closed: true,
          nodes: [
            { id: 'n1', x: 250, y: 250, handleIn: null, handleOut: null, type: 'corner' },
            { id: 'n2', x: 500, y: 250, handleIn: null, handleOut: null, type: 'corner' },
            { id: 'n3', x: 500, y: 500, handleIn: null, handleOut: null, type: 'corner' },
          ],
        },
      ],
      createdAt: 1,
      updatedAt: 1,
    };
    localStorage.setItem(CUSTOM_PARTS_STORAGE_KEY, JSON.stringify([part]));
    const onInsertRadical = vi.fn();
    const h = mountDrawer(vi.fn(), {
      unitsPerEm: 2048,
      ascender: 1638,
      onInsertRadical,
    });
    try {
      await flush();
      const customTab = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('マイパーツ')
      );
      act(() => {
        customTab!.click();
      });

      const origBtn = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('原寸')
      );
      expect(origBtn).toBeDefined();
      act(() => {
        origBtn!.click();
      });

      const linkCheckbox = h.container.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
      expect(linkCheckbox).not.toBeNull();
      act(() => {
        linkCheckbox!.click();
      });

      const card = document.querySelector('[title*="スケール部首 をキャンバスに挿入"]') as HTMLElement | null;
      expect(card).not.toBeNull();
      act(() => {
        card!.click();
      });

      expect(onInsertRadical).toHaveBeenCalledTimes(1);
      const [insertedContours, linkSource] = onInsertRadical.mock.calls[0] as [
        PathContour[],
        RadicalLinkSource | undefined,
      ];
      expect(insertedContours[0].nodes[0].x).toBe(512);
      expect(insertedContours[0].nodes[1].x).toBe(1024);
      expect(linkSource?.sourceContours[0].nodes[0].x).toBe(250);
    } finally {
      h.unmount();
      localStorage.removeItem(CUSTOM_PARTS_STORAGE_KEY);
      localStorage.removeItem('font_editor_custom_parts_initialized_v1');
    }
  });
});
