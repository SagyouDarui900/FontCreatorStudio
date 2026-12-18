// @vitest-environment jsdom
import React, { useState } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { KangxiRadicalsTab } from './KangxiRadicalsTab';
import { FontExtractionTab } from './FontExtractionTab';
import { RADICAL_FONT_OPTIONS, FontStyleOption } from '../../utils/radicalExtractor';
import * as radicalExtractor from '../../utils/radicalExtractor';
import type { PathContour } from '../../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.restoreAllMocks();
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
