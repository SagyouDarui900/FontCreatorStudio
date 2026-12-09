// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IvsVariantManagerModal } from './IvsVariantManagerModal';
import { createDefaultProject } from '../../utils/font/projectDefaults';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const IVS_SEQ = String.fromCodePoint(0x8fbb) + String.fromCodePoint(0xe0101);

function renderModal(onShowToast: (message: string, type: 'info' | 'success' | 'warning' | 'error') => void) {
  const project = createDefaultProject();
  project.ivsVariants = {
    '8FBB_E0101': {
      id: '8FBB_E0101',
      baseUnicode: 0x8fbb,
      selectorCode: 0xe0101,
      collection: 'Adobe-Japan1',
      glyph: {
        unicode: 0x8fbb,
        char: '辻',
        name: 'uni8FBB.uE0101',
        advanceWidth: 1000,
        lsb: 50,
        contours: [],
        modified: false,
      },
      updatedAt: 1000,
    },
  };
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      <IvsVariantManagerModal
        isOpen
        onClose={() => {}}
        selectedUnicode={0x8fbb}
        selectedChar="辻"
        glyphs={{}}
        project={project}
        onSelectGlyph={() => {}}
        onShowToast={onShowToast}
        theme="light"
      />
    );
  });
  const button = Array.from(host.querySelectorAll('button')).find((b) =>
    b.textContent?.includes('IVS文字コピー')
  ) as HTMLButtonElement | undefined;
  return {
    host,
    button,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      host.remove();
    },
  };
}

describe('IvsVariantManagerModal copy uses the shared clipboard helper', () => {
  let writeText: ReturnType<typeof vi.fn>;
  let execCommand: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    writeText = vi.fn().mockRejectedValue(new Error('clipboard denied'));
    Object.defineProperty(window.navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    execCommand = vi.fn(() => true);
    (document as unknown as Record<string, unknown>).execCommand = execCommand;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window.navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    });
    delete (document as unknown as Record<string, unknown>).execCommand;
  });

  it('falls back to execCommand when navigator.clipboard.writeText fails and shows success', async () => {
    const onShowToast = vi.fn<(message: string, type: 'info' | 'success' | 'warning' | 'error') => void>();
    const h = renderModal(onShowToast);
    try {
      expect(h.button).toBeDefined();
      await act(async () => {
        h.button?.click();
      });
      expect(writeText).toHaveBeenCalledWith(IVS_SEQ);
      expect(execCommand).toHaveBeenCalledWith('copy');
      expect(onShowToast).toHaveBeenCalledWith(expect.stringContaining('コピーしました'), 'success');
    } finally {
      h.unmount();
    }
  });

  it('shows an error toast when both the clipboard API and the fallback fail', async () => {
    execCommand.mockReturnValue(false);
    const onShowToast = vi.fn<(message: string, type: 'info' | 'success' | 'warning' | 'error') => void>();
    const h = renderModal(onShowToast);
    try {
      expect(h.button).toBeDefined();
      await act(async () => {
        h.button?.click();
      });
      expect(writeText).toHaveBeenCalledWith(IVS_SEQ);
      expect(execCommand).toHaveBeenCalledWith('copy');
      expect(onShowToast).toHaveBeenCalledWith('クリップボードへのコピーに失敗しました', 'error');
      expect(onShowToast).not.toHaveBeenCalledWith(expect.stringContaining('コピーしました'), 'success');
    } finally {
      h.unmount();
    }
  });
});
