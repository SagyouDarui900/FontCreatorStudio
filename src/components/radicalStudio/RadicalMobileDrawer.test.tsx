// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RadicalMobileDrawer } from './RadicalMobileDrawer';
import type { MobileSheetSnap } from './RadicalMobileDrawer';
import { loadKangxiRadicalDatabase } from '../../data/kanjiRadicalDatabase';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function dispatchPointer(
  target: HTMLElement,
  type: 'pointerdown' | 'pointerup' | 'pointercancel' | 'lostpointercapture',
  opts: { clientX: number; clientY: number; pointerId?: number }
) {
  const PointerEventCtor = window.PointerEvent || window.MouseEvent;
  const ev = new PointerEventCtor(type, {
    bubbles: true,
    cancelable: true,
    clientX: opts.clientX,
    clientY: opts.clientY,
  });
  Object.defineProperty(ev, 'pointerId', { value: opts.pointerId ?? 1 });
  target.dispatchEvent(ev);
}

function renderDrawer(setMobileSheetSnap: (snap: MobileSheetSnap) => void) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      <RadicalMobileDrawer
        mobileSheetSnap="peek"
        setMobileSheetSnap={setMobileSheetSnap}
        mobileSheetTab="radicals"
        setMobileSheetTab={() => {}}
        isLight
        leftSidebarTab="presets"
        setLeftSidebarTab={() => {}}
        searchQuery=""
        setSearchQuery={() => {}}
        activeCategory="all"
        filteredPresets={[]}
        parts={[]}
        activePart={null}
        selectedPartId=""
        setSelectedPartId={() => {}}
        handleLoadPreset={() => {}}
        selectedRadicalDbId=""
        setSelectedRadicalDbId={() => {}}
        handleCreateNewPart={() => {}}
        handleDuplicatePart={() => {}}
        handleDeletePart={() => {}}
        handleCenterPartInCanvas={() => {}}
        handleScalePart={() => {}}
        handleRotatePart={() => {}}
        handleSlantPart={() => {}}
        handleFlipHPart={() => {}}
        handleFlipVPart={() => {}}
        handleQuickInsertPlacement={() => {}}
        selectedChar="あ"
        contoursToSvgPath={() => ''}
        setWatermarkChar={() => {}}
        setShowWatermark={() => {}}
        notify={() => {}}
        commitPartChange={() => {}}
      />
    );
  });
  const grab = host.querySelector('.cursor-grab') as HTMLElement | null;
  return {
    grab,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      host.remove();
    },
  };
}

describe('RadicalMobileDrawer grab handle pointer capture', () => {
  let originalSetPointerCapture: unknown;

  beforeEach(() => {
    originalSetPointerCapture = Element.prototype.setPointerCapture;
    Element.prototype.setPointerCapture = vi.fn(() => {
      throw new Error('setPointerCapture failed');
    }) as unknown as typeof Element.prototype.setPointerCapture;
  });

  afterEach(() => {
    if (originalSetPointerCapture === undefined) {
      delete (Element.prototype as unknown as Record<string, unknown>).setPointerCapture;
    } else {
      Element.prototype.setPointerCapture = originalSetPointerCapture as typeof Element.prototype.setPointerCapture;
    }
    vi.restoreAllMocks();
  });

  it('does not throw when setPointerCapture throws, and the swipe still works', () => {
    const setMobileSheetSnap = vi.fn<(snap: MobileSheetSnap) => void>();
    const h = renderDrawer(setMobileSheetSnap);
    try {
      expect(h.grab).not.toBeNull();
      expect(() => {
        act(() => {
          dispatchPointer(h.grab!, 'pointerdown', { clientX: 100, clientY: 100 });
        });
      }).not.toThrow();
      act(() => {
        dispatchPointer(h.grab!, 'pointerup', { clientX: 100, clientY: 60 });
      });
      // Swipe up from 'peek' expands to 'half'.
      expect(setMobileSheetSnap).toHaveBeenCalledWith('half');
    } finally {
      h.unmount();
    }
  });

  it('resets the drag on lostpointercapture so a later pointerup does nothing', () => {
    const setMobileSheetSnap = vi.fn<(snap: MobileSheetSnap) => void>();
    const h = renderDrawer(setMobileSheetSnap);
    try {
      expect(h.grab).not.toBeNull();
      act(() => {
        dispatchPointer(h.grab!, 'pointerdown', { clientX: 100, clientY: 100 });
      });
      act(() => {
        h.grab!.dispatchEvent(new Event('lostpointercapture', { bubbles: true }));
      });
      act(() => {
        dispatchPointer(h.grab!, 'pointerup', { clientX: 100, clientY: 60 });
      });
      expect(setMobileSheetSnap).not.toHaveBeenCalled();
    } finally {
      h.unmount();
    }
  });
});

describe('RadicalMobileDrawer desktop feature parity', () => {
  it('supports kanji_db category filtering, pagination, and batch insert trigger', async () => {
    const setKanjiDbCategory = vi.fn();
    const onBatchInsertRadicalEntry = vi.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(
          <RadicalMobileDrawer
            mobileSheetSnap="half"
            setMobileSheetSnap={() => {}}
            mobileSheetTab="radicals"
            setMobileSheetTab={() => {}}
            isLight
            leftSidebarTab="kanji_db"
            setLeftSidebarTab={() => {}}
            searchQuery=""
            setSearchQuery={() => {}}
            activeCategory="all"
            filteredPresets={[]}
            parts={[]}
            activePart={null}
            selectedPartId=""
            setSelectedPartId={() => {}}
            handleLoadPreset={() => {}}
            selectedRadicalDbId="kangxi_9"
            setSelectedRadicalDbId={() => {}}
            handleCreateNewPart={() => {}}
            handleDuplicatePart={() => {}}
            handleDeletePart={() => {}}
            handleCenterPartInCanvas={() => {}}
            handleScalePart={() => {}}
            handleRotatePart={() => {}}
            handleSlantPart={() => {}}
            handleFlipHPart={() => {}}
            handleFlipVPart={() => {}}
            handleQuickInsertPlacement={() => {}}
            selectedChar="休"
            contoursToSvgPath={() => ''}
            setWatermarkChar={() => {}}
            setShowWatermark={() => {}}
            notify={() => {}}
            commitPartChange={() => {}}
            kanjiDbCategory="all"
            setKanjiDbCategory={setKanjiDbCategory}
            onBatchInsertRadicalEntry={onBatchInsertRadicalEntry}
          />
        );
        await loadKangxiRadicalDatabase();
      });

      const henCatBtn = Array.from(host.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('偏 (へん)')
      );
      expect(henCatBtn).toBeDefined();
      act(() => {
        henCatBtn!.click();
      });
      expect(setKanjiDbCategory).toHaveBeenCalledWith('hen');

      const loadMoreBtn = Array.from(host.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('さらに表示')
      );
      expect(loadMoreBtn).toBeDefined();

      const batchBtn = Array.from(host.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('文字に部首を一括配置')
      );
      expect(batchBtn).toBeDefined();
      act(() => {
        batchBtn!.click();
      });
      expect(onBatchInsertRadicalEntry).toHaveBeenCalledTimes(1);
    } finally {
      act(() => {
        root.unmount();
      });
      host.remove();
    }
  });

  it('filters custom parts by category and searchQuery and renders compose tare/nyo/center_small + link checkbox', () => {
    const setActiveCategory = vi.fn();
    const setLinkAsComponent = vi.fn();
    const handleQuickInsertPlacement = vi.fn();
    const parts = [
      {
        id: 'p1',
        name: 'にんべんA',
        category: 'hen' as const,
        contours: [
          {
            id: 'c1',
            closed: true,
            nodes: [
              { id: 'n1', x: 100, y: 100, handleIn: null, handleOut: null, type: 'corner' as const },
              { id: 'n2', x: 300, y: 100, handleIn: null, handleOut: null, type: 'corner' as const },
              { id: 'n3', x: 300, y: 400, handleIn: null, handleOut: null, type: 'corner' as const },
            ],
          },
        ],
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'p2',
        name: 'くさかんむりB',
        category: 'kanmuri' as const,
        contours: [],
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      act(() => {
        root.render(
          <RadicalMobileDrawer
            mobileSheetSnap="half"
            setMobileSheetSnap={() => {}}
            mobileSheetTab="radicals"
            setMobileSheetTab={() => {}}
            isLight
            leftSidebarTab="custom"
            setLeftSidebarTab={() => {}}
            searchQuery="にんべん"
            setSearchQuery={() => {}}
            activeCategory="hen"
            filteredPresets={[]}
            parts={parts}
            activePart={parts[0]}
            selectedPartId="p1"
            setSelectedPartId={() => {}}
            handleLoadPreset={() => {}}
            selectedRadicalDbId=""
            setSelectedRadicalDbId={() => {}}
            handleCreateNewPart={() => {}}
            handleDuplicatePart={() => {}}
            handleDeletePart={() => {}}
            handleCenterPartInCanvas={() => {}}
            handleScalePart={() => {}}
            handleRotatePart={() => {}}
            handleSlantPart={() => {}}
            handleFlipHPart={() => {}}
            handleFlipVPart={() => {}}
            handleQuickInsertPlacement={handleQuickInsertPlacement}
            selectedChar="休"
            contoursToSvgPath={() => ''}
            setWatermarkChar={() => {}}
            setShowWatermark={() => {}}
            notify={() => {}}
            commitPartChange={() => {}}
            setActiveCategory={setActiveCategory}
            linkAsComponent={false}
            setLinkAsComponent={setLinkAsComponent}
          />
        );
      });

      expect(host.textContent).toContain('にんべんA');
      expect(host.textContent).not.toContain('くさかんむりB');

      // Switch to compose tab to verify tare/nyo/center_small & link checkbox
      act(() => {
        root.render(
          <RadicalMobileDrawer
            mobileSheetSnap="half"
            setMobileSheetSnap={() => {}}
            mobileSheetTab="compose"
            setMobileSheetTab={() => {}}
            isLight
            leftSidebarTab="custom"
            setLeftSidebarTab={() => {}}
            searchQuery=""
            setSearchQuery={() => {}}
            activeCategory="all"
            filteredPresets={[]}
            parts={parts}
            activePart={parts[0]}
            selectedPartId="p1"
            setSelectedPartId={() => {}}
            handleLoadPreset={() => {}}
            selectedRadicalDbId=""
            setSelectedRadicalDbId={() => {}}
            handleCreateNewPart={() => {}}
            handleDuplicatePart={() => {}}
            handleDeletePart={() => {}}
            handleCenterPartInCanvas={() => {}}
            handleScalePart={() => {}}
            handleRotatePart={() => {}}
            handleSlantPart={() => {}}
            handleFlipHPart={() => {}}
            handleFlipVPart={() => {}}
            handleQuickInsertPlacement={handleQuickInsertPlacement}
            selectedChar="休"
            contoursToSvgPath={() => ''}
            setWatermarkChar={() => {}}
            setShowWatermark={() => {}}
            notify={() => {}}
            commitPartChange={() => {}}
            setActiveCategory={setActiveCategory}
            linkAsComponent={false}
            setLinkAsComponent={setLinkAsComponent}
          />
        );
      });

      expect(host.textContent).toContain('垂');
      expect(host.textContent).toContain('繞');
      expect(host.textContent).toContain('中央');

      const checkbox = host.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
      expect(checkbox).not.toBeNull();
      act(() => {
        checkbox!.click();
      });
      expect(setLinkAsComponent).toHaveBeenCalledWith(true);

      const tareBtn = Array.from(host.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('垂')
      );
      expect(tareBtn).toBeDefined();
      act(() => {
        tareBtn!.click();
      });
      expect(handleQuickInsertPlacement).toHaveBeenCalledWith('tare');
    } finally {
      act(() => {
        root.unmount();
      });
      host.remove();
    }
  });
});
