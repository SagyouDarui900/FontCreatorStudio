// @vitest-environment jsdom
import React, { useState } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { KangxiRadicalsTab } from './KangxiRadicalsTab';
import { loadKangxi214Radicals } from '../../data/kangxi214Radicals';
import { FontExtractionTab } from './FontExtractionTab';
import { PlacementSelector } from './PlacementSelector';
import { PresetRadicalsTab } from './PresetRadicalsTab';
import { RadicalsDrawer } from '../RadicalsDrawer';
import { ModalProvider } from '../../contexts/ModalContext';
import { KANJI_RADICALS } from '../../data/kanjiRadicals';
import { RADICAL_FONT_OPTIONS, FontStyleOption } from '../../utils/radicalExtractor';
import * as radicalExtractor from '../../utils/radicalExtractor';
import { STORAGE_KEYS } from '../../utils/storageKeys';
import type { PathContour } from '../../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(async () => {
  await loadKangxi214Radicals();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(STORAGE_KEYS.RADICALS_FONT_STYLE_EXPANDED.primary);
  localStorage.removeItem(STORAGE_KEYS.RADICALS_PLACEMENT_EXPANDED.primary);
  localStorage.removeItem(STORAGE_KEYS.RADICALS_FILTERS_EXPANDED.primary);
});

describe('KangxiRadicalsTab fixes', () => {
  it('inserts item.displayChar on tile click and scales fallback preset contours to 2048 UPM', async () => {
    const extractSpy = vi
      .spyOn(radicalExtractor, 'getOrExtractRadicalContours')
      .mockResolvedValue([]);
    const onInsertWithPlacement = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      act(() => {
        root.render(
          <KangxiRadicalsTab
            isLight
            kangxiSearch="さんずい"
            setKangxiSearch={() => {}}
            selectedFontStyle={RADICAL_FONT_OPTIONS[0]}
            extractingKangxiNum={null}
            setExtractingKangxiNum={() => {}}
            onInsertWithPlacement={onInsertWithPlacement}
            setExtractChar={() => {}}
            setActiveTab={() => {}}
            showNotice={() => {}}
            baselineY={1638}
            unitsPerEm={2048}
          />
        );
      });

      const tileButton = host.querySelector('button[title*="さんずい"]') as HTMLButtonElement | null;
      expect(tileButton).not.toBeNull();
      expect(tileButton!.title).toContain('「氵」');

      await act(async () => {
        tileButton!.click();
      });

      expect(extractSpy).toHaveBeenCalledWith(
        '氵',
        'full',
        RADICAL_FONT_OPTIONS[0].fontFamily,
        RADICAL_FONT_OPTIONS[0].fontWeight,
        1638,
        2048
      );
      expect(onInsertWithPlacement).toHaveBeenCalledTimes(1);
      const insertedContours = onInsertWithPlacement.mock.calls[0][0] as PathContour[];
      const maxX = Math.max(...insertedContours.flatMap((c) => c.nodes.map((n) => n.x)));
      // Preset contours are stored in 1000 UPM space; when scaled to 2048, bounds stay proportional (e.g. sanzui > 450)
      expect(maxX).toBeGreaterThan(450);
    } finally {
      act(() => {
        root.unmount();
      });
      host.remove();
    }
  });

  it('toggles Kangxi category & stroke filter rows while keeping search accessible', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      act(() => {
        root.render(
          <KangxiRadicalsTab
            isLight
            kangxiSearch=""
            setKangxiSearch={() => {}}
            selectedFontStyle={RADICAL_FONT_OPTIONS[0]}
            extractingKangxiNum={null}
            setExtractingKangxiNum={() => {}}
            onInsertWithPlacement={() => {}}
            setExtractChar={() => {}}
            setActiveTab={() => {}}
            showNotice={() => {}}
          />
        );
      });

      const filterToggle = host.querySelector('button[aria-controls="kangxi-radicals-filters"]') as HTMLButtonElement | null;
      expect(filterToggle).not.toBeNull();
      expect(filterToggle!.getAttribute('aria-expanded')).toBe('true');
      expect(host.querySelector('#kangxi-radicals-filters')).not.toBeNull();

      act(() => {
        filterToggle!.click();
      });
      expect(filterToggle!.getAttribute('aria-expanded')).toBe('false');
      expect(host.querySelector('#kangxi-radicals-filters')).toBeNull();

      act(() => {
        filterToggle!.click();
      });
      expect(filterToggle!.getAttribute('aria-expanded')).toBe('true');
      expect(host.querySelector('#kangxi-radicals-filters')).not.toBeNull();
    } finally {
      act(() => {
        root.unmount();
      });
      host.remove();
    }
  });
});

describe('FontExtractionTab font sync & SemiBold weight', () => {
  it('includes 600 SemiBold option and syncs selectedFontStyle on family and weight changes', () => {
    const onStyleChange = vi.fn();
    function Harness() {
      const [extractFontFamily, setExtractFontFamily] = useState(RADICAL_FONT_OPTIONS[0].fontFamily);
      const [extractWeight, setExtractWeight] = useState(600);
      const [selectedFontStyle, setSelectedFontStyle] = useState<FontStyleOption>(RADICAL_FONT_OPTIONS[0]);

      const wrappedSetStyle: React.Dispatch<React.SetStateAction<FontStyleOption>> = (val) => {
        setSelectedFontStyle((prev) => {
          const next = typeof val === 'function' ? val(prev) : val;
          onStyleChange(next);
          return next;
        });
      };

      return (
        <div>
          <span data-testid="style-json">
            {`${selectedFontStyle.label}|${selectedFontStyle.fontFamily}|${selectedFontStyle.fontWeight}`}
          </span>
          <FontExtractionTab
            isLight
            extractChar="木"
            setExtractChar={() => {}}
            extractFontFamily={extractFontFamily}
            setExtractFontFamily={setExtractFontFamily}
            extractWeight={extractWeight}
            setExtractWeight={setExtractWeight}
            extractRegion="full"
            setExtractRegion={() => {}}
            extractSmoothing={0.5}
            setExtractSmoothing={() => {}}
            isExtracting={false}
            extractedContours={[]}
            placement="auto"
            categoryFilter="all"
            setSelectedFontStyle={wrappedSetStyle}
            onPerformExtraction={() => {}}
            onInsertWithPlacement={() => {}}
            onSaveContoursAsPart={() => {}}
          />
        </div>
      );
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      act(() => {
        root.render(<Harness />);
      });

      const selects = Array.from(host.querySelectorAll('select'));
      expect(selects.length).toBe(2);
      const [familySelect, weightSelect] = selects;

      const has600 = Array.from(weightSelect.options).some((o) => o.value === '600');
      expect(has600).toBe(true);
      expect(weightSelect.value).toBe('600');

      act(() => {
        familySelect.value = 'serif';
        familySelect.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(host.querySelector('[data-testid="style-json"]')?.textContent).toBe(
        'システム・明朝|serif|600'
      );

      act(() => {
        weightSelect.value = '900';
        weightSelect.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(host.querySelector('[data-testid="style-json"]')?.textContent).toBe(
        'システム・明朝|serif|900'
      );
      expect(onStyleChange).toHaveBeenCalled();
    } finally {
      act(() => {
        root.unmount();
      });
      host.remove();
    }
  });
});

describe('RadicalsDrawer & PlacementSelector collapsible controls', () => {
  it('collapses and expands PlacementSelector while preserving active placement & link badges', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      act(() => {
        root.render(
          <PlacementSelector
            placement="hen"
            setPlacement={() => {}}
            isLight
            linkAsComponent
            onChangeLinkAsComponent={() => {}}
            canLinkCurrentTab
          />
        );
      });

      const toggleBtn = host.querySelector('button[aria-controls="radicals-placement-panel"]') as HTMLButtonElement | null;
      expect(toggleBtn).not.toBeNull();
      expect(toggleBtn!.getAttribute('aria-expanded')).toBe('true');
      expect(host.querySelector('#radicals-placement-panel')).not.toBeNull();
      expect(toggleBtn!.textContent).toContain('偏（左35%）');
      expect(toggleBtn!.textContent).toContain('リンク');

      act(() => {
        toggleBtn!.click();
      });
      expect(toggleBtn!.getAttribute('aria-expanded')).toBe('false');
      expect(host.querySelector('#radicals-placement-panel')).toBeNull();
      expect(toggleBtn!.textContent).toContain('偏（左35%）');

      act(() => {
        toggleBtn!.click();
      });
      expect(toggleBtn!.getAttribute('aria-expanded')).toBe('true');
      expect(host.querySelector('#radicals-placement-panel')).not.toBeNull();
    } finally {
      act(() => {
        root.unmount();
      });
      host.remove();
    }
  });

  it('collapses PresetRadicalsTab category chips while retaining active category label on toggle', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      act(() => {
        root.render(
          <PresetRadicalsTab
            isLight
            presetSearch=""
            setPresetSearch={() => {}}
            categoryFilter="hen"
            setCategoryFilter={() => {}}
            filteredRadicals={KANJI_RADICALS.slice(0, 4)}
            selectedFontStyle={RADICAL_FONT_OPTIONS[0]}
            onInsertPresetRadical={() => {}}
            onImportAllPresetRadicals={() => {}}
          />
        );
      });

      const toggleBtn = host.querySelector('button[aria-controls="preset-radicals-filters"]') as HTMLButtonElement | null;
      expect(toggleBtn).not.toBeNull();
      expect(toggleBtn!.getAttribute('aria-expanded')).toBe('true');
      expect(host.querySelector('#preset-radicals-filters')).not.toBeNull();

      act(() => {
        toggleBtn!.click();
      });
      expect(toggleBtn!.getAttribute('aria-expanded')).toBe('false');
      expect(host.querySelector('#preset-radicals-filters')).toBeNull();
      expect(toggleBtn!.textContent).toContain('偏');
    } finally {
      act(() => {
        root.unmount();
      });
      host.remove();
    }
  });

  it('supports one-tap master collapse & independent Font Style collapse in RadicalsDrawer with persistence', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    try {
      act(() => {
        root.render(
          <ModalProvider>
            <RadicalsDrawer
              isOpen
              onClose={() => {}}
              onInsertRadical={() => {}}
              currentContours={[]}
              selectedChar=""
              allGlyphs={{}}
              theme="light"
            />
          </ModalProvider>
        );
      });

      const masterToggle = Array.from(host.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('書体・配置を畳む')
      );
      expect(masterToggle).toBeDefined();
      expect(host.querySelector('#radicals-font-style-panel')).not.toBeNull();
      expect(host.querySelector('#radicals-placement-panel')).not.toBeNull();

      // Master collapse folds both Font Style & Placement panels and persists to localStorage
      act(() => {
        masterToggle!.click();
      });
      expect(host.querySelector('#radicals-font-style-panel')).toBeNull();
      expect(host.querySelector('#radicals-placement-panel')).toBeNull();
      expect(localStorage.getItem(STORAGE_KEYS.RADICALS_FONT_STYLE_EXPANDED.primary)).toBe('false');
      expect(localStorage.getItem(STORAGE_KEYS.RADICALS_PLACEMENT_EXPANDED.primary)).toBe('false');

      // License button stays accessible even when Font Style panel is collapsed
      const licenseBtn = Array.from(host.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('OFL 1.1 ライセンス一覧')
      );
      expect(licenseBtn).toBeDefined();

      // Expand Font Style independently
      const fontToggle = host.querySelector('button[aria-controls="radicals-font-style-panel"]') as HTMLButtonElement | null;
      expect(fontToggle).not.toBeNull();
      act(() => {
        fontToggle!.click();
      });
      expect(host.querySelector('#radicals-font-style-panel')).not.toBeNull();
      expect(host.querySelector('#radicals-placement-panel')).toBeNull();
      expect(localStorage.getItem(STORAGE_KEYS.RADICALS_FONT_STYLE_EXPANDED.primary)).toBe('true');

      // Remounting preserves persisted collapsed state
      act(() => {
        root.unmount();
      });
      const host2 = document.createElement('div');
      document.body.appendChild(host2);
      const root2 = createRoot(host2);
      try {
        act(() => {
          root2.render(
            <ModalProvider>
              <RadicalsDrawer
                isOpen
                onClose={() => {}}
                onInsertRadical={() => {}}
                currentContours={[]}
                selectedChar=""
                allGlyphs={{}}
                theme="light"
              />
            </ModalProvider>
          );
        });
        expect(host2.querySelector('#radicals-font-style-panel')).not.toBeNull();
        expect(host2.querySelector('#radicals-placement-panel')).toBeNull();
      } finally {
        act(() => {
          root2.unmount();
        });
        host2.remove();
      }
    } finally {
      host.remove();
    }
  });

  it('sets aside aria-label and increases drawer width when dragging right with dockSide="left"', async () => {
    const { useRadicalsResize } = await import('./useRadicalsResize');
    localStorage.removeItem(STORAGE_KEYS.RADICALS_WIDTH.primary);

    let hookApi!: ReturnType<typeof useRadicalsResize>;
    function ResizeHarness() {
      hookApi = useRadicalsResize({ dockSide: 'left' });
      return (
        <div
          data-testid="handle"
          onPointerDown={hookApi.handleResizeStart}
          data-width={hookApi.drawerWidth}
        />
      );
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      act(() => {
        root.render(
          <ModalProvider>
            <RadicalsDrawer
              isOpen
              dockSide="left"
              onClose={() => {}}
              onInsertRadical={() => {}}
              currentContours={[]}
              selectedChar=""
              allGlyphs={{}}
              theme="light"
            />
          </ModalProvider>
        );
      });
      const aside = host.querySelector('aside');
      expect(aside?.getAttribute('aria-label')).toBe('部首・フォントパーツ');

      act(() => {
        root.render(<ResizeHarness />);
      });
      const initialWidth = hookApi.drawerWidth;
      const handle = host.querySelector('[data-testid="handle"]') as HTMLDivElement;

      act(() => {
        const downEvent = {
          pointerId: 1,
          clientX: 300,
          currentTarget: handle,
          preventDefault: () => {},
          stopPropagation: () => {},
        } as unknown as React.PointerEvent;
        hookApi.handleResizeStart(downEvent);
      });
      act(() => {
        const upEvent = new Event('pointerup') as PointerEvent;
        Object.defineProperty(upEvent, 'pointerId', { value: 1 });
        Object.defineProperty(upEvent, 'clientX', { value: 380 });
        window.dispatchEvent(upEvent);
      });
      expect(hookApi.drawerWidth).toBe(initialWidth + 80);
    } finally {
      localStorage.removeItem(STORAGE_KEYS.RADICALS_WIDTH.primary);
      act(() => {
        root.unmount();
      });
      host.remove();
    }
  });
});

describe('FontExtractionTab & useCustomPartsPersistence regression checks', () => {
  it('avoids redundant immediate extraction on region click and passes previewCategory on insert', () => {
    const onPerformExtraction = vi.fn();
    const onInsertWithPlacement = vi.fn();
    const sampleContours: PathContour[] = [
      {
        id: 'r1',
        closed: true,
        nodes: [
          { id: 'n1', x: 100, y: 100, type: 'corner' },
          { id: 'n2', x: 400, y: 100, type: 'corner' },
          { id: 'n3', x: 400, y: 800, type: 'corner' },
          { id: 'n4', x: 100, y: 800, type: 'corner' },
        ],
      },
    ];

    function Harness() {
      const [region, setRegion] = useState<'full' | 'hen' | 'tsukuri' | 'kanmuri' | 'ashi'>('full');
      return (
        <FontExtractionTab
          isLight
          extractChar="木"
          setExtractChar={() => {}}
          extractFontFamily={RADICAL_FONT_OPTIONS[0].fontFamily}
          setExtractFontFamily={() => {}}
          extractWeight={500}
          setExtractWeight={() => {}}
          extractRegion={region}
          setExtractRegion={setRegion}
          extractSmoothing={0.5}
          setExtractSmoothing={() => {}}
          isExtracting={false}
          extractedContours={sampleContours}
          placement="auto"
          categoryFilter="all"
          setSelectedFontStyle={() => {}}
          onPerformExtraction={onPerformExtraction}
          onInsertWithPlacement={onInsertWithPlacement}
          onSaveContoursAsPart={() => {}}
        />
      );
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      act(() => {
        root.render(<Harness />);
      });

      const henBtn = Array.from(host.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '偏(左)'
      ) as HTMLButtonElement;
      act(() => {
        henBtn.click();
      });
      expect(onPerformExtraction).not.toHaveBeenCalled();

      const insertBtn = Array.from(host.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('キャンバス挿入')
      ) as HTMLButtonElement;
      act(() => {
        insertBtn.click();
      });
      expect(onInsertWithPlacement).toHaveBeenCalledTimes(1);
      expect(onInsertWithPlacement.mock.calls[0][1]).toBe('抽出_木_hen');
      expect(onInsertWithPlacement.mock.calls[0][2]).toBe('hen');
    } finally {
      act(() => {
        root.unmount();
      });
      host.remove();
    }
  });

  it('ignores draft newPartName when overwriteExisting is true', async () => {
    const { useCustomPartsPersistence } = await import('./useCustomPartsPersistence');
    const customPartsStorage = await import('../../utils/customPartsStorage');
    const saveSpy = vi
      .spyOn(customPartsStorage, 'saveCustomParts')
      .mockResolvedValue({ ok: true, fallbackSavedCount: 0, fallbackDroppedCount: 0 });
    vi.spyOn(customPartsStorage, 'loadCustomParts').mockResolvedValue([
      {
        id: 'frame-1',
        name: 'ターゲット枠',
        category: 'hen',
        contours: [],
        createdAt: 1,
        updatedAt: 1,
      },
    ]);

    let hookApi!: ReturnType<typeof useCustomPartsPersistence>;
    function PersistenceHarness() {
      hookApi = useCustomPartsPersistence({
        isOpen: true,
        baselineY: 800,
        unitsPerEm: 1000,
        selectedFontStyle: RADICAL_FONT_OPTIONS[0],
        showNotice: () => {},
      });
      return null;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(<PersistenceHarness />);
      });

      act(() => {
        hookApi.setNewPartName('無関係な下書き名');
      });

      const sample: PathContour[] = [
        {
          id: 'c1',
          closed: true,
          nodes: [
            { id: 'n1', x: 0, y: 0, type: 'corner' },
            { id: 'n2', x: 100, y: 0, type: 'corner' },
            { id: 'n3', x: 100, y: 100, type: 'corner' },
          ],
        },
      ];

      await act(async () => {
        hookApi.handleSaveContoursAsPart(sample, 'ターゲット枠', { overwriteExisting: true });
      });

      expect(saveSpy).toHaveBeenCalled();
      const savedParts = saveSpy.mock.calls[saveSpy.mock.calls.length - 1][0];
      expect(savedParts.some((p) => p.name === '無関係な下書き名')).toBe(false);
      expect(savedParts.find((p) => p.name === 'ターゲット枠')?.contours.length).toBe(1);
    } finally {
      act(() => {
        root.unmount();
      });
      host.remove();
    }
  });
});

