// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FontProject } from '../../types';
import { balanceProjectGlyphMargins } from '../../utils/font/projectDefaults';
import { TestPreviewModal } from './TestPreviewModal';
import { createDefaultTestPreviewPersistedState } from './persistedState';
import { buildFontFeatureSettings } from './previewCanvasTextRenderer';
import { MojikumiStudioModal } from '../MojikumiStudioModal';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function createTypesettingProject(): FontProject {
  return {
    id: 'typeset-test',
    name: 'TypesetTest',
    metadata: {
      familyName: 'TypesetTest',
      styleName: 'Regular',
      designer: 'Tester',
      copyright: 'Copyright (c) 2026 Tester',
      license: 'SIL Open Font License 1.1',
      licenseUrl: 'https://openfontlicense.org/',
      version: '1.000',
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      lineGap: 0,
      capHeight: 700,
      xHeight: 500,
    },
    glyphs: {
      0x3042: {
        unicode: 0x3042,
        char: 'あ',
        name: 'uni3042',
        advanceWidth: 1000,
        lsb: 100,
        contours: [
          {
            id: 'c1',
            closed: true,
            nodes: [
              { id: 'n1', x: 100, y: 200, type: 'corner' },
              { id: 'n2', x: 600, y: 200, type: 'corner' },
              { id: 'n3', x: 600, y: 800, type: 'corner' },
              { id: 'n4', x: 100, y: 800, type: 'corner' },
            ],
          },
        ],
      },
      0x0041: {
        unicode: 0x0041,
        char: 'A',
        name: 'A',
        advanceWidth: 500,
        lsb: 50,
        contours: [
          {
            id: 'c2',
            closed: true,
            nodes: [
              { id: 'a1', x: 50, y: 150, type: 'corner' },
              { id: 'a2', x: 450, y: 150, type: 'corner' },
              { id: 'a3', x: 450, y: 800, type: 'corner' },
              { id: 'a4', x: 50, y: 800, type: 'corner' },
            ],
          },
        ],
      },
      0x3044: {
        unicode: 0x3044,
        char: 'い',
        name: 'uni3044',
        advanceWidth: 1000,
        lsb: 50,
        locked: true,
        contours: [
          {
            id: 'c3',
            closed: true,
            nodes: [
              { id: 'i1', x: 50, y: 200, type: 'corner' },
              { id: 'i2', x: 550, y: 200, type: 'corner' },
              { id: 'i3', x: 550, y: 800, type: 'corner' },
              { id: 'i4', x: 50, y: 800, type: 'corner' },
            ],
          },
        ],
      },
      // Pixel-only glyph without vector contours
      0x3046: {
        unicode: 0x3046,
        char: 'う',
        name: 'uni3046',
        advanceWidth: 1000,
        lsb: 0,
        contours: [],
        pixelData: {
          width: 8,
          height: 8,
          data: [
            0, 0, 1, 1, 1, 1, 0, 0,
            0, 0, 0, 0, 0, 0, 0, 0,
            0, 1, 1, 1, 1, 1, 0, 0,
            0, 0, 0, 0, 0, 1, 1, 0,
            0, 0, 0, 0, 0, 1, 1, 0,
            0, 0, 0, 1, 1, 0, 0, 0,
            0, 0, 1, 1, 0, 0, 0, 0,
            0, 0, 0, 0, 0, 0, 0, 0,
          ],
          shape: 'square',
        },
      },
    },
    kerning: {},
    features: {},
    groups: {},
    settings: {
      gridSize: 1000,
      snapToGrid: true,
      snapToMetrics: true,
    },
    createdAt: 1,
    updatedAt: 1,
  } as unknown as FontProject;
}

const roots: Root[] = [];
const containers: HTMLElement[] = [];

function renderIntoDom(element: React.ReactElement) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(element);
  });
  roots.push(root);
  containers.push(container);
  return { container, root };
}

afterEach(() => {
  while (roots.length > 0) {
    const r = roots.pop()!;
    act(() => r.unmount());
  }
  while (containers.length > 0) {
    containers.pop()!.remove();
  }
});

describe('TestPreview & Mojikumi verification', () => {
  it('skips locked glyphs in balanceProjectGlyphMargins and guards locked/pixel-only glyphs + calls commitHistory in TestPreviewModal', () => {
    const baseProj = createTypesettingProject();
    const balanced = balanceProjectGlyphMargins(baseProj);
    // 'あ' (0x3042) & 'A' (0x0041) balance, 'い' (0x3044) is locked so skipped
    expect(balanced.project.glyphs[0x3044].contours[0].nodes[0].x).toBe(50);
    expect(balanced.project.glyphs[0x3042].contours[0].nodes[0].x).toBe(250);

    let currentProject = createTypesettingProject();
    const setProject = vi.fn((updater: React.SetStateAction<FontProject>) => {
      currentProject = typeof updater === 'function' ? updater(currentProject) : updater;
    });
    const commitHistory = vi.fn();
    const onShowToast = vi.fn();

    const { container } = renderIntoDom(
      <TestPreviewModal
        isOpen={true}
        onClose={vi.fn()}
        project={currentProject}
        setProject={setProject}
        commitHistory={commitHistory}
        theme="light"
        onShowToast={onShowToast}
      />
    );

    // Trigger batch center all
    const batchBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('全文字中央整列')
    );
    expect(batchBtn).toBeDefined();
    act(() => {
      batchBtn!.click();
    });
    expect(commitHistory).toHaveBeenCalledTimes(1);
    expect(setProject).toHaveBeenCalledTimes(1);
    expect(currentProject.glyphs[0x3044].contours[0].nodes[0].x).toBe(50);

    // Select pixel-only glyph 'う' (0x3046) via CharAdjustPanel dropdown
    const selects = Array.from(container.querySelectorAll('select'));
    const charSelect = selects.find((s) =>
      Array.from(s.options).some((o) => o.value === String(0x3046))
    );
    expect(charSelect).toBeDefined();
    act(() => {
      charSelect!.value = String(0x3046);
      charSelect!.dispatchEvent(new Event('change', { bubbles: true }));
    });
    // Pixel-only glyph must be recognized instead of showing "未作成グリフ"
    expect(container.textContent).toContain('ドット絵グリフとして生成済みです');
    expect(container.textContent).not.toContain('未作成グリフ（システム代替表示中）');

    // Select locked glyph 'い' (0x3044) -> save button disabled and banner displayed
    act(() => {
      charSelect!.value = String(0x3044);
      charSelect!.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(container.textContent).toContain('ロックされているため輪郭への永続保存はできません');
    const lockedSaveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('「い」はロック中')
    ) as HTMLButtonElement | undefined;
    expect(lockedSaveBtn?.disabled).toBe(true);
  });

  it('renders proportional char boxes, single newlines, inline shaping spans, and RTL vertical notebook guides in PreviewCanvas', () => {
    const project = createTypesettingProject();
    const { container } = renderIntoDom(
      <TestPreviewModal
        isOpen={true}
        onClose={vi.fn()}
        project={project}
        setProject={vi.fn()}
        theme="light"
        onShowToast={vi.fn()}
      />
    );

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea).not.toBeNull();

    // Update text with halfwidth 'A', fullwidth 'あ', and newline
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
      setter?.call(textarea, 'Aあ\nい');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // Inline character spans in default mode must NOT have px-0.5 or inline-block
    const charA = Array.from(container.querySelectorAll('span')).find((s) => s.textContent === 'A');
    expect(charA).toBeDefined();
    expect(charA!.className).not.toContain('px-0.5');
    expect(charA!.className).toContain('inline');
    expect(charA!.className).not.toContain('inline-block');

    // Check single-newline line divs (2 lines, no extra '\n' text node doubling newlines)
    const lineDivs = container.querySelectorAll('.group\\/line');
    expect(lineDivs).toHaveLength(2);
    expect(lineDivs[0].textContent).toBe('Aあ');
    expect(lineDivs[1].textContent).toBe('い');

    // Toggle 仮想ボディ枠 (showCharBoxes) -> 'A' has 0.5em width, 'あ' has 1em width
    const charBoxBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('仮想ボディ枠')
    );
    expect(charBoxBtn).toBeDefined();
    act(() => {
      charBoxBtn!.click();
    });
    const aBox = Array.from(container.querySelectorAll('span[title*="「A」"]'))[0] as HTMLElement | undefined;
    const ahBox = Array.from(container.querySelectorAll('span[title*="「あ」"]'))[0] as HTMLElement | undefined;
    expect(aBox?.style.width).toBe('0.5em');
    expect(ahBox?.style.width).toBe('1em');

    // Switch to 縦組み (showNotebookGuides is ON by default) -> paper is dir="rtl" and SVG pattern is right-anchored (x="100%")
    const verticalBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('縦組み')
    );
    expect(verticalBtn).toBeDefined();
    act(() => {
      verticalBtn!.click();
    });

    const verticalPaper = container.querySelector('[dir="rtl"].overflow-x-auto');
    expect(verticalPaper).not.toBeNull();
    const patternEl = container.querySelector('pattern[id^="notebook-ruling-v-"]');
    expect(patternEl?.getAttribute('x')).toBe('100%');
  });

  it('MojikumiStudioModal closes when switching to TestPreview and renders tracking in ake & proportional advance in vertical tsume', () => {
    const project = createTypesettingProject();
    const onClose = vi.fn();
    const onOpenTestPreview = vi.fn();

    const { container } = renderIntoDom(
      <MojikumiStudioModal
        isOpen={true}
        onClose={onClose}
        project={project}
        setProject={vi.fn()}
        theme="light"
        onShowToast={vi.fn()}
        onOpenTestPreview={onOpenTestPreview}
      />
    );

    // Switch to 3様式アキ量比較 (compare3)
    const compareBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('3様式アキ量比較')
    );
    expect(compareBtn).toBeDefined();
    act(() => {
      compareBtn!.click();
    });

    // Vertical is default in AkiryoCompareView: ツメ組み brackets/punctuation have reduced box height (< 1em),
    // and アケ組み non-punctuation spans have non-zero paddingBottom from trackingEm (0.15em)
    const tsumeTooltipEl = Array.from(container.querySelectorAll('span[title]')).find((s) =>
      s.getAttribute('title')?.includes('「。」')
    ) as HTMLElement | undefined;
    expect(tsumeTooltipEl).toBeDefined();

    // Verify アケ組み spans actually carry positive spacingAfter (paddingBottom > 0px)
    const paddedSpans = Array.from(container.querySelectorAll('span[title]')).filter((s) => {
      const pb = (s as HTMLElement).style.paddingBottom;
      return pb && pb !== '0px';
    });
    expect(paddedSpans.length).toBeGreaterThan(0);

    // Clicking "字形試し打ちへ" calls BOTH onClose and onOpenTestPreview
    const jumpBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('字形試し打ちへ')
    );
    expect(jumpBtn).toBeDefined();
    act(() => {
      jumpBtn!.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenTestPreview).toHaveBeenCalledTimes(1);
  });

  it('keeps uncreated inline spans free of opacity-90, includes kern/liga/vert fontFeatureSettings, bounds vertical column height, and persists isShapedText', () => {
    const project = createTypesettingProject();
    let latestPersisted = createDefaultTestPreviewPersistedState();
    function StatefulHarness() {
      const [persisted, setPersisted] = React.useState(latestPersisted);
      latestPersisted = persisted;
      return (
        <TestPreviewModal
          isOpen={true}
          onClose={vi.fn()}
          project={project}
          setProject={vi.fn()}
          theme="light"
          onShowToast={vi.fn()}
          persistedState={persisted}
          onPersistedStateChange={setPersisted}
        />
      );
    }

    const { container } = renderIntoDom(<StatefulHarness />);

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
      setter?.call(textarea, 'A未あ');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const uncreatedSpan = Array.from(container.querySelectorAll('span')).find((s) => s.textContent === '未');
    expect(uncreatedSpan).toBeDefined();
    expect(uncreatedSpan!.className).not.toContain('opacity-90');

    // Switch to vertical writing and check fontFeatureSettings + bounded height
    const verticalBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('縦組み')
    );
    act(() => {
      verticalBtn!.click();
    });
    const writingEl = Array.from(container.querySelectorAll('div')).find(
      (el) => (el as HTMLElement).style.writingMode === 'vertical-rl'
    ) as HTMLElement | undefined;
    expect(writingEl).toBeDefined();
    expect(writingEl!.style.fontFeatureSettings).toContain('"kern"');
    expect(writingEl!.style.fontFeatureSettings).toContain('"liga"');
    expect(writingEl!.style.fontFeatureSettings).toContain('"vert"');
    expect(writingEl!.parentElement?.className).toContain('h-[440px]');

    // Toggle 整形表示 and verify it persists into persistedState
    const shapedBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('整形表示')
    );
    expect(shapedBtn).toBeDefined();
    act(() => {
      shapedBtn!.click();
    });
    expect(latestPersisted.isShapedText).toBe(true);
  });

  it('switches mobile tabs cleanly and expands PreviewCanvas when プレビュー tab or プレビュー確認 is clicked', () => {
    const originalInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { value: 390, writable: true, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });

    try {
      const project = createTypesettingProject();
      const { container } = renderIntoDom(
        <TestPreviewModal
          isOpen={true}
          onClose={vi.fn()}
          project={project}
          setProject={vi.fn()}
          theme="light"
          onShowToast={vi.fn()}
        />
      );

      // Click adjust tab first, then click プレビュー確認 inside CharAdjustPanel
      const adjustTab = Array.from(container.querySelectorAll('[role="tab"]')).find((b) =>
        b.textContent?.includes('文字調整')
      ) as HTMLButtonElement | undefined;
      expect(adjustTab).toBeDefined();
      act(() => {
        adjustTab!.click();
      });
      expect(adjustTab!.getAttribute('aria-selected')).toBe('true');

      // Select 'あ' so CharAdjustPanel shows the bottom プレビュー確認 button
      const charSelect = Array.from(container.querySelectorAll('select')).find((s) =>
        Array.from(s.options).some((o) => o.value === String(0x3042))
      )!;
      act(() => {
        charSelect.value = String(0x3042);
        charSelect.dispatchEvent(new Event('change', { bubbles: true }));
      });

      const confirmPreviewBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('プレビュー確認')
      ) as HTMLButtonElement | undefined;
      expect(confirmPreviewBtn).toBeDefined();
      act(() => {
        confirmPreviewBtn!.click();
      });

      const previewTab = Array.from(container.querySelectorAll('[role="tab"]')).find((b) =>
        b.textContent?.includes('プレビュー')
      ) as HTMLButtonElement | undefined;
      expect(previewTab?.getAttribute('aria-selected')).toBe('true');
      // Sidebar controls are unmounted while preview tab is active on mobile
      expect(container.querySelector('textarea')).toBeNull();
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, writable: true, configurable: true });
      act(() => {
        window.dispatchEvent(new Event('resize'));
      });
    }
  });

  it('includes a Type Specimen print button and 4-pattern selector popover in PreviewToolbar', () => {
    const project = createTypesettingProject();
    const onClose = vi.fn();
    const { container } = renderIntoDom(
      <TestPreviewModal
        isOpen={true}
        onClose={onClose}
        project={project}
        setProject={vi.fn()}
        theme="light"
        onShowToast={vi.fn()}
      />
    );
    const specimenBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('見本帳印刷')
    );
    expect(specimenBtn).toBeDefined();

    const patternToggleBtn = container.querySelector(
      'button[aria-label="見本帳の文章パターンを選択"]'
    ) as HTMLButtonElement | null;
    expect(patternToggleBtn).not.toBeNull();
    act(() => {
      patternToggleBtn!.click();
    });
    expect(container.textContent).toContain('いろは歌');
    expect(container.textContent).toContain('イーハトーヴォ');
    expect(container.textContent).toContain('The Quick Brown...');
    expect(container.textContent).toContain('任意の文章');

    // Pressing Escape closes only the popover, not the modal itself
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.textContent).not.toContain('The Quick Brown...');
    expect(container.textContent).not.toContain('任意の文章');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('ignores Escape inside inputs in MojikumiStudioModal', () => {
    const project = createTypesettingProject();
    const onClose = vi.fn();
    const { container } = renderIntoDom(
      <MojikumiStudioModal
        isOpen={true}
        onClose={onClose}
        project={project}
        setProject={vi.fn()}
        theme="light"
        onShowToast={vi.fn()}
      />
    );
    const inputEl = container.querySelector('input, textarea, select') as HTMLElement | null;
    expect(inputEl).not.toBeNull();
    act(() => {
      inputEl!.focus();
      inputEl!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('disables kern/liga/dlig in buildFontFeatureSettings when openTypeFeatures.enabled is false', () => {
    const disabled = buildFontFeatureSettings(
      {
        enabled: false,
        verticalWriting: { enabled: false, defaultVertAdvance: 1000, vertOriginY: 800, substitutions: [] },
        ligatures: [],
        customKerningPairs: [],
      } as unknown as FontProject['openTypeFeatures'],
      'horizontal',
      false
    );
    expect(disabled).toContain('"kern" 0');
    expect(disabled).toContain('"liga" 0');
    expect(disabled).toContain('"dlig" 0');
    expect(disabled).not.toContain('"kern" 1');
  });

  it('keeps outer EM box at 1em with showCharBoxes + enableMixedFont, omits horizontal overflow-hidden, and labels Descender', () => {
    const project = createTypesettingProject();
    const persisted = {
      ...createDefaultTestPreviewPersistedState(),
      testText: 'Aあ',
      showCharBoxes: true,
      enableMixedFont: true,
      mixedLatinScale: 0.8,
      showNotebookGuides: true,
      writingMode: 'horizontal' as const,
    };
    const { container } = renderIntoDom(
      <TestPreviewModal
        isOpen={true}
        onClose={vi.fn()}
        project={project}
        setProject={vi.fn()}
        theme="light"
        onShowToast={vi.fn()}
        persistedState={persisted}
        onPersistedStateChange={vi.fn()}
      />
    );

    const aBox = container.querySelector('span[title*="「A」"]') as HTMLElement | null;
    expect(aBox).not.toBeNull();
    expect(aBox!.style.height).toBe('1em');
    expect(aBox!.style.fontSize).toBe('');
    const innerLatin = Array.from(aBox!.querySelectorAll('span')).find((s) => s.textContent === 'A') as
      | HTMLElement
      | undefined;
    expect(innerLatin?.style.fontSize).toBe('0.8em');

    expect(container.textContent).toContain('下限線 Descender (一点鎖線)');
    expect(container.textContent).not.toContain('下限線 Base (一点鎖線)');

    const horizontalPaper = aBox!.closest('.w-full') as HTMLElement | null;
    expect(horizontalPaper).not.toBeNull();
    expect(horizontalPaper!.className).not.toContain('overflow-hidden');
  });

  it('prevents floating CharAdjustHeader interactive controls from initiating drag and avoids hardcoded emerald UI classes under sepia theme', () => {
    const project = createTypesettingProject();
    const { container } = renderIntoDom(
      <TestPreviewModal
        isOpen={true}
        onClose={vi.fn()}
        project={project}
        setProject={vi.fn()}
        theme="sepia"
        onShowToast={vi.fn()}
      />
    );

    // Non-emerald theme should not leave hardcoded emerald button/text/accent classes
    const html = container.innerHTML;
    expect(html).not.toContain('bg-emerald-');
    expect(html).not.toContain('text-emerald-');
    expect(html).not.toContain('accent-emerald-');

    // Float the adjust panel
    const undockBtn = container.querySelector(
      'button[title*="フローティング"]'
    ) as HTMLButtonElement | null;
    expect(undockBtn).not.toBeNull();
    act(() => {
      undockBtn!.click();
    });

    const floatingEl = container.querySelector('.absolute.z-40') as HTMLElement | null;
    expect(floatingEl).not.toBeNull();
    const initialLeft = floatingEl!.style.left;
    const headerSelect = floatingEl!.querySelector('select') as HTMLSelectElement | null;
    const dockBtn = floatingEl!.querySelector('button[title*="固定ドック"]') as HTMLButtonElement | null;
    expect(headerSelect).not.toBeNull();
    expect(dockBtn).not.toBeNull();

    // Select a glyph so the clear/close button is also rendered
    act(() => {
      headerSelect!.value = String(0x3042);
      headerSelect!.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const clearBtn = floatingEl!.querySelector('button[aria-label="選択を解除"]') as HTMLButtonElement | null;
    expect(clearBtn).not.toBeNull();

    // Pointer down on header controls should not drag the floating panel
    for (const control of [headerSelect!, dockBtn!, clearBtn!]) {
      const evt = new MouseEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        clientX: 100,
        clientY: 100,
      });
      act(() => {
        control.dispatchEvent(evt);
        window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 250, clientY: 220 }));
        window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
      });
      expect(floatingEl!.style.left).toBe(initialLeft);
    }
  });
});
