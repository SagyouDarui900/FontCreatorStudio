// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { FontInfoModal } from './FontInfoModal';
import {
  LICENSE_PRESETS,
  detectSelectedLicensePresetId,
} from './fontinfo/LicensePresetSection';
import { FontProject } from '../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const DISCARD_MESSAGE =
  '保存されていない変更があります。閉じると変更は破棄されます。閉じますか？';

function makeProject(): FontProject {
  return {
    id: 'proj-1',
    name: 'TestFont',
    metadata: {
      familyName: 'TestFont',
      styleName: 'Regular',
      designer: 'Tester',
      copyright: 'Copyright',
      license: 'OFL',
      licenseUrl: '',
      version: '1.0',
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      lineGap: 0,
      capHeight: 700,
      xHeight: 500,
    },
    glyphs: {},
    createdAt: 1000,
    updatedAt: 1000,
  };
}

function mount(onClose: () => void) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const project = makeProject();
  act(() => {
    root.render(
      <FontInfoModal
        isOpen={true}
        onClose={onClose}
        project={project}
        setProject={() => {}}
        theme="light"
      />
    );
  });
  return {
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function findButton(label: string): HTMLButtonElement | undefined {
  return Array.from(document.querySelectorAll('button')).find(
    (b) => b.textContent === label
  ) as HTMLButtonElement | undefined;
}

function setInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value'
  )!.set!;
  setter.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
}

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe('FontInfoModal unsaved-changes confirmation', () => {
  it('closes directly without a dialog when nothing was edited', () => {
    const onClose = vi.fn();
    const h = mount(onClose);
    try {
      const closeButton = document.querySelector(
        'button[aria-label="閉じる"]'
      ) as HTMLButtonElement;
      expect(closeButton).toBeDefined();
      act(() => {
        closeButton.click();
      });
      expect(document.body.textContent).not.toContain(DISCARD_MESSAGE);
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      h.unmount();
    }
  });

  it('asks with the custom dialog when dirty, cancels on Cancel, closes on OK', async () => {
    const onClose = vi.fn();
    const h = mount(onClose);
    try {
      // Edit the family name so the form becomes dirty.
      const nameInput = document.querySelector(
        'input[placeholder="例: MyCustomFont"]'
      ) as HTMLInputElement;
      expect(nameInput).toBeDefined();
      act(() => {
        setInputValue(nameInput, 'ChangedFont');
      });
      expect(nameInput.value).toBe('ChangedFont');

      const closeButton = document.querySelector(
        'button[aria-label="閉じる"]'
      ) as HTMLButtonElement;
      act(() => {
        closeButton.click();
      });
      await flush();

      expect(document.body.textContent).toContain(DISCARD_MESSAGE);
      expect(onClose).not.toHaveBeenCalled();

      // Cancel keeps the modal open.
      act(() => {
        findButton('キャンセル')!.click();
      });
      await flush();
      expect(document.body.textContent).not.toContain(DISCARD_MESSAGE);
      expect(onClose).not.toHaveBeenCalled();

      // Asking again and confirming closes the modal.
      act(() => {
        closeButton.click();
      });
      await flush();
      expect(document.body.textContent).toContain(DISCARD_MESSAGE);
      act(() => {
        findButton('OK')!.click();
      });
      await flush();
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      h.unmount();
    }
  });
});

describe('FontInfoModal EM & OpenType metrics inputs', () => {
  it('scales ascender and descender cleanly across multi-digit UPM typing without collapsing descender to 0', () => {
    const onClose = vi.fn();
    const setProject = vi.fn();
    const onShowToast = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const project = makeProject();

    act(() => {
      root.render(
        <FontInfoModal
          isOpen={true}
          onClose={onClose}
          project={project}
          setProject={setProject}
          theme="light"
          onShowToast={onShowToast}
        />
      );
    });

    try {
      const upmInput = container.querySelector('input[aria-label="UPM (サイズ)"]') as HTMLInputElement;
      const ascInput = container.querySelector('input[aria-label="アセンダ (Ascender)"]') as HTMLInputElement;
      const descInput = container.querySelector('input[aria-label="ディセンダ (Descender)"]') as HTMLInputElement;

      expect(upmInput.value).toBe('1000');
      expect(ascInput.value).toBe('800');
      expect(descInput.value).toBe('-200');

      // Type "2048" keystroke by keystroke: "", "2", "20", "204", "2048"
      for (const step of ['', '2', '20', '204', '2048']) {
        act(() => {
          setInputValue(upmInput, step);
        });
      }

      expect(upmInput.value).toBe('2048');
      expect(ascInput.value).toBe('1638');
      expect(descInput.value).toBe('-410');

      // Allows intermediate '-' in descender without snapping
      act(() => {
        descInput.focus();
        setInputValue(descInput, '-');
      });
      expect(descInput.value).toBe('-');

      // Entering 0 for descender and submitting is rejected with warning toast
      act(() => {
        setInputValue(descInput, '0');
      });
      const saveBtn = findButton('設定を保存')!;
      act(() => {
        saveBtn.click();
      });
      expect(onShowToast).toHaveBeenCalledWith(
        expect.stringContaining('ディセンダ'),
        'warning'
      );
      expect(setProject).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();

      // Fix descender back to -410 and submit succeeds
      act(() => {
        setInputValue(descInput, '-410');
      });
      act(() => {
        saveBtn.click();
      });
      expect(setProject).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });

  it('validates empty familyName across tabs by switching back to info tab and focusing input', async () => {
    const onClose = vi.fn();
    const setProject = vi.fn();
    const onShowToast = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const project = makeProject();

    act(() => {
      root.render(
        <FontInfoModal
          isOpen={true}
          onClose={onClose}
          project={project}
          setProject={setProject}
          theme="light"
          onShowToast={onShowToast}
        />
      );
    });

    try {
      const nameInput = document.querySelector(
        'input[placeholder="例: MyCustomFont"]'
      ) as HTMLInputElement;
      act(() => {
        setInputValue(nameInput, '   ');
      });

      const licenseTab = Array.from(document.querySelectorAll('[role="tab"]')).find((el) =>
        el.textContent?.includes('ライセンス')
      ) as HTMLElement;
      expect(licenseTab).toBeDefined();
      act(() => {
        licenseTab.click();
      });

      expect(
        document.querySelector('input[placeholder="例: MyCustomFont"]')
      ).toBeNull();

      const saveBtn = findButton('設定を保存')!;
      act(() => {
        saveBtn.click();
      });
      await flush();

      expect(onShowToast).toHaveBeenCalledWith(
        expect.stringContaining('フォント名'),
        'warning'
      );
      expect(setProject).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();

      const restoredInput = document.querySelector(
        'input[placeholder="例: MyCustomFont"]'
      ) as HTMLInputElement | null;
      expect(restoredInput).not.toBeNull();
      expect(document.activeElement).toBe(restoredInput);
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });

  it('detects commercial_free and custom license presets accurately', () => {
    const base = makeProject().metadata;
    const commercial = LICENSE_PRESETS.find((p) => p.id === 'commercial_free')!;
    expect(
      detectSelectedLicensePresetId({
        ...base,
        license: commercial.license,
        licenseUrl: commercial.licenseUrl,
      })
    ).toBe('commercial_free');

    expect(
      detectSelectedLicensePresetId({
        ...base,
        license: 'My Own Proprietary EULA 2026',
        licenseUrl: 'https://example.com/eula',
      })
    ).toBe('custom');
  });

  it('displays actual IVS and internal glyph counts in the JSON backup section', () => {
    const project = makeProject();
    project.ivsVariants = {
      '0x8FBA_E0100': {
        id: '0x8FBA_E0100',
        baseUnicode: 0x8fba,
        selectorCode: 0xe0100,
        glyph: {
          unicode: 0x8fba,
          char: '辺',
          name: 'uni8FBA_E0100',
          advanceWidth: 1000,
          lsb: 50,
          contours: [],
        },
      },
    };
    project.internalGlyphs = {
      'v_3042': {
        unicode: 0,
        char: 'あ',
        name: 'v_3042',
        advanceWidth: 1000,
        lsb: 50,
        contours: [],
      },
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <FontInfoModal
          isOpen={true}
          onClose={vi.fn()}
          project={project}
          setProject={vi.fn()}
          theme="light"
        />
      );
    });
    try {
      expect(document.body.textContent).toContain('IVS異体字: 1 件');
      expect(document.body.textContent).toContain('内部グリフ: 1 字');
      expect(document.body.textContent).not.toContain('部首パーツ:');
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });
});
