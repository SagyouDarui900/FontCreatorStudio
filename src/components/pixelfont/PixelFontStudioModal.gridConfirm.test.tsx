// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PixelFontStudioModal } from './PixelFontStudioModal';
import { createDefaultProject } from '../../utils/font/projectDefaults';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('PixelFontStudioModal grid size confirmation dialog', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    container.remove();
  });

  it('uses custom ConfirmDialog instead of window.confirm, keeps modal open on Escape cancel, and applies size on confirm', () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true);
    const onClose = vi.fn();
    let project = createDefaultProject();
    const setProject = vi.fn((updater: React.SetStateAction<typeof project>) => {
      project = typeof updater === 'function' ? updater(project) : updater;
    });

    const root = createRoot(container);
    act(() => {
      root.render(
        <PixelFontStudioModal
          isOpen={true}
          onClose={onClose}
          project={project}
          setProject={setProject}
          isLight={true}
          theme="light"
          selectedUnicode={0x3042}
          onSelectGlyph={vi.fn()}
          onShowToast={vi.fn()}
        />
      );
    });

    const preset8x8Btn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('8×8')
    ) as HTMLButtonElement | undefined;
    expect(preset8x8Btn).toBeDefined();

    // Selecting a different grid preset opens custom ConfirmDialog instead of calling window.confirm
    act(() => {
      preset8x8Btn!.click();
    });

    expect(confirmSpy).not.toHaveBeenCalled();
    const alertDialog = container.querySelector('[role="alertdialog"]');
    expect(alertDialog).not.toBeNull();
    expect(alertDialog?.textContent).toContain('グリッドサイズを 8×8 に変更しますか？');

    // Pressing Escape cancels ConfirmDialog without closing PixelFontStudioModal
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(container.querySelector('[role="alertdialog"]')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(project.pixelFontSettings?.defaultWidth).toBeUndefined();

    // Re-open and confirm
    act(() => {
      preset8x8Btn!.click();
    });
    const confirmBtn = Array.from(
      container.querySelectorAll('[role="alertdialog"] button')
    ).find((b) => b.textContent?.includes('変更する')) as HTMLButtonElement | undefined;
    expect(confirmBtn).toBeDefined();

    act(() => {
      confirmBtn!.click();
    });

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alertdialog"]')).toBeNull();
    expect(project.pixelFontSettings?.defaultWidth).toBe(8);
    expect(project.pixelFontSettings?.defaultHeight).toBe(8);

    act(() => {
      root.unmount();
    });
  });
});
