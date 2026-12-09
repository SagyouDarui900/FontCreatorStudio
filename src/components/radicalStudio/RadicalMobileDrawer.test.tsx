// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RadicalMobileDrawer } from './RadicalMobileDrawer';
import type { MobileSheetSnap } from './RadicalMobileDrawer';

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
