// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { useRadicalOperations } from './useRadicalOperations';
import { CustomPart, FontProject, PathContour, RadicalLinkSource } from '../../../types';
import { RADICAL_FONT_OPTIONS } from '../../../utils/radicalExtractor';
import { buildGlyphComponentRef, propagateComponentRefUpdates } from '../../../utils/componentRefs';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function makeSquareContour(minX: number, minY: number, maxX: number, maxY: number, nodeType: 'corner' | 'smooth' | 'symmetric' = 'corner'): PathContour {
  return {
    id: 'c1',
    closed: true,
    nodes: [
      { id: 'n1', x: minX, y: minY, handleIn: { x: minX - 20, y: minY }, handleOut: { x: minX + 20, y: minY }, type: nodeType },
      { id: 'n2', x: maxX, y: minY, handleIn: null, handleOut: null, type: 'corner' },
      { id: 'n3', x: maxX, y: maxY, handleIn: null, handleOut: null, type: 'corner' },
      { id: 'n4', x: minX, y: maxY, handleIn: null, handleOut: null, type: 'corner' },
    ],
  };
}

function makeProject(unitsPerEm = 2048): FontProject {
  return {
    id: 'proj-1',
    name: 'Test Font',
    createdAt: 1,
    updatedAt: 1,
    metadata: {
      familyName: 'Test',
      styleName: 'Regular',
      unitsPerEm,
      ascender: Math.round(unitsPerEm * 0.8),
      descender: Math.round(unitsPerEm * -0.2),
    } as any,
    glyphs: {
      [ '休'.codePointAt(0)! ]: {
        unicode: '休'.codePointAt(0)!,
        char: '休',
        name: 'uni4F11',
        contours: [makeSquareContour(512, 512, 1024, 1024)],
        advanceWidth: unitsPerEm,
        lsb: 100,
      },
    },
  };
}

function setupOperations(overrides?: {
  activePart?: CustomPart | null;
  parts?: CustomPart[];
  unitsPerEm?: number;
  linkAsComponent?: boolean;
  insertPlacement?: 'original' | 'hen';
}) {
  let partsState: CustomPart[] = overrides?.parts ?? [];
  const setParts: React.Dispatch<React.SetStateAction<CustomPart[]>> = (updater) => {
    partsState = typeof updater === 'function' ? updater(partsState) : updater;
  };
  const commitPartChange = vi.fn();
  const onInsertToCurrentGlyph = vi.fn();
  const onBatchInsertToGlyphs = vi.fn();
  const notify = vi.fn();
  const setSelectedPartId = vi.fn();
  const setLeftSidebarTab = vi.fn();

  let ops!: ReturnType<typeof useRadicalOperations>;
  function Harness() {
    ops = useRadicalOperations({
      activePart: overrides?.activePart ?? null,
      parts: partsState,
      setParts,
      selectedPartId: overrides?.activePart?.id ?? '',
      setSelectedPartId,
      selectedContourId: overrides?.activePart?.contours[0]?.id ?? null,
      setSelectedContourId: vi.fn(),
      selectedNodeId: overrides?.activePart?.contours[0]?.nodes[0]?.id ?? null,
      setSelectedNodeId: vi.fn(),
      commitPartChange,
      notify,
      activeBrushPathRef: { current: null },
      setActivePenContour: vi.fn(),
      linkAsComponent: overrides?.linkAsComponent ?? false,
      selectedChar: '休',
      selectedUnicode: '休'.codePointAt(0)!,
      insertPlacement: overrides?.insertPlacement ?? 'original',
      batchCharsInput: '',
      selectedBatchChars: [],
      selectedFontStyle: RADICAL_FONT_OPTIONS[0],
      insertingPresetId: null,
      setInsertingPresetId: vi.fn(),
      setIsLoadingPreset: vi.fn(),
      setIsImportingAll: vi.fn(),
      setShowExtractModal: vi.fn(),
      setLeftSidebarTab,
      onInsertToCurrentGlyph,
      onBatchInsertToGlyphs,
      onClose: vi.fn(),
      project: makeProject(overrides?.unitsPerEm ?? 2048),
    });
    return null;
  }

  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(<Harness />);
  });

  return {
    ops,
    getParts: () => partsState,
    commitPartChange,
    onInsertToCurrentGlyph,
    onBatchInsertToGlyphs,
    notify,
    cleanup: () => {
      act(() => {
        root.unmount();
      });
      host.remove();
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useRadicalOperations bugfixes', () => {
  it('toggles symmetric nodes to corner nodes instead of keeping them as curves', () => {
    const part: CustomPart = {
      id: 'p-sym',
      name: 'Symmetric Part',
      category: 'hen',
      contours: [makeSquareContour(100, 100, 300, 300, 'symmetric')],
      createdAt: 1,
      updatedAt: 1,
    };
    const h = setupOperations({ activePart: part });
    try {
      expect(h.ops.getSelectedNodeType()).toBe('smooth');
      h.ops.handleToggleSelectedNodeType();
      expect(h.commitPartChange).toHaveBeenCalledTimes(1);
      const updated = h.commitPartChange.mock.calls[0][0] as PathContour[];
      expect(updated[0].nodes[0].type).toBe('corner');
      expect(updated[0].nodes[0].handleIn).toBeNull();
      expect(updated[0].nodes[0].handleOut).toBeNull();
    } finally {
      h.cleanup();
    }
  });

  it('deduplicates imported part IDs against existing parts during JSON library import', async () => {
    const existing: CustomPart = {
      id: 'dup-id',
      name: 'Existing Part',
      category: 'hen',
      contours: [makeSquareContour(100, 100, 200, 200)],
      createdAt: 1,
      updatedAt: 1,
    };
    const h = setupOperations({ parts: [existing], activePart: existing });

    class MockFileReader {
      result: string | ArrayBuffer | null = null;
      onload: ((ev: { target: { result: string } }) => void) | null = null;
      onerror: (() => void) | null = null;
      readAsText() {
        const json = JSON.stringify([
          {
            id: 'dup-id',
            name: 'Imported Copy',
            category: 'hen',
            contours: [makeSquareContour(200, 200, 400, 400)],
            createdAt: 2,
            updatedAt: 2,
          },
        ]);
        this.result = json;
        this.onload?.({ target: { result: json } });
      }
    }
    vi.stubGlobal('FileReader', MockFileReader);

    try {
      const fakeFile = new File(['[]'], 'parts.json', { type: 'application/json' });
      const ev = {
        target: { files: [fakeFile], value: 'parts.json' },
      } as unknown as React.ChangeEvent<HTMLInputElement>;
      h.ops.handleImportLibraryJson(ev);
      const parts = h.getParts();
      expect(parts).toHaveLength(2);
      expect(new Set(parts.map((p) => p.id)).size).toBe(2);
    } finally {
      vi.unstubAllGlobals();
      h.cleanup();
    }
  });

  it('normalizes 2048-UPM glyph contours down to 1000-EM when extracting into studio parts', () => {
    const h = setupOperations({ unitsPerEm: 2048 });
    try {
      h.ops.handleExtractFromCurrentGlyph();
      const parts = h.getParts();
      expect(parts).toHaveLength(1);
      expect(parts[0].contours[0].nodes[0].x).toBe(250);
      expect(parts[0].contours[0].nodes[1].x).toBe(500);
    } finally {
      h.cleanup();
    }
  });

  it('scales studio 1000-EM part to 2048 UPM on glyph insert and preserves linked component propagation', () => {
    const part: CustomPart = {
      id: 'part-link',
      name: 'リンク部品',
      category: 'hen',
      contours: [makeSquareContour(250, 250, 500, 500)],
      createdAt: 1,
      updatedAt: 1,
    };
    const h = setupOperations({
      activePart: part,
      parts: [part],
      unitsPerEm: 2048,
      linkAsComponent: true,
      insertPlacement: 'original',
    });
    try {
      h.ops.handleInsertToGlyph(false);
      expect(h.onInsertToCurrentGlyph).toHaveBeenCalledTimes(1);
      const [insertedContours, linkSource] = h.onInsertToCurrentGlyph.mock.calls[0] as [
        PathContour[],
        RadicalLinkSource | undefined,
      ];
      expect(insertedContours[0].nodes[0].x).toBe(512);
      expect(insertedContours[0].nodes[1].x).toBe(1024);
      expect(linkSource).toBeDefined();
      expect(linkSource?.sourceContours[0].nodes[0].x).toBe(250);

      // Verify downstream propagation scales updated 1000-space part cleanly to 2048-UPM glyph space
      const ref = buildGlyphComponentRef(
        linkSource!.sourceType,
        linkSource!.sourceId,
        linkSource!.sourceContours,
        insertedContours,
        undefined
      );
      expect(ref.scale.x).toBeCloseTo(2.048, 3);
      const glyph = {
        unicode: '木'.codePointAt(0)!,
        char: '木',
        name: 'uni6728',
        contours: insertedContours.map((c) => ({ ...c, componentRefId: ref.id })),
        componentRefs: [ref],
        advanceWidth: 2048,
        lsb: 0,
      };
      const updatedSourceContours = [makeSquareContour(250, 250, 600, 500)];
      const propagated = propagateComponentRefUpdates(
        { glyphs: { 0x6728: glyph } } as any,
        'customPart',
        part.id,
        updatedSourceContours
      );
      const updatedGlyph = propagated.updatedProject.glyphs[0x6728];
      expect(updatedGlyph.contours[0].nodes[1].x).toBeCloseTo(600 * 2.048, 2);
    } finally {
      h.cleanup();
    }
  });

  it('imports SVG contours in 1000-EM studio space even when project UPM is 2048', () => {
    const part: CustomPart = {
      id: 'p-svg',
      name: 'SVG Part',
      category: 'hen',
      contours: [makeSquareContour(100, 100, 200, 200)],
      createdAt: 1,
      updatedAt: 1,
    };
    const h = setupOperations({ activePart: part, unitsPerEm: 2048 });
    class MockSvgReader {
      result: string | ArrayBuffer | null = null;
      onload: ((ev: { target: { result: string } }) => void) | null = null;
      onerror: (() => void) | null = null;
      readAsText() {
        const svg =
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><path d="M 100 100 L 400 100 L 400 400 L 100 400 Z" /></svg>';
        this.result = svg;
        this.onload?.({ target: { result: svg } });
      }
    }
    vi.stubGlobal('FileReader', MockSvgReader);
    try {
      const fakeSvg = new File(['<svg/>'], 'part.svg', { type: 'image/svg+xml' });
      const ev = {
        target: { files: [fakeSvg], value: 'part.svg' },
      } as unknown as React.ChangeEvent<HTMLInputElement>;
      h.ops.handleImportSvgFile(ev);
      expect(h.commitPartChange).toHaveBeenCalledTimes(1);
      const imported = h.commitPartChange.mock.calls[0][0] as PathContour[];
      const xs = imported[0].nodes.map((n) => n.x);
      expect(Math.max(...xs)).toBeLessThanOrEqual(1000);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    } finally {
      vi.unstubAllGlobals();
      h.cleanup();
    }
  });

  it('nudges only selectedNodeId (and clears spiroMeta) in handleNudgePart when a node is selected', () => {
    const contourWithSpiro: PathContour = {
      ...makeSquareContour(100, 100, 300, 300, 'smooth'),
      spiroMeta: {
        enabled: true,
        points: [
          { id: 'n1', x: 100, y: 100, type: 'g4' },
          { id: 'n2', x: 300, y: 100, type: 'corner' },
          { id: 'n3', x: 300, y: 300, type: 'corner' },
          { id: 'n4', x: 100, y: 300, type: 'corner' },
        ],
      },
    };
    const part: CustomPart = {
      id: 'p-nudge',
      name: 'Nudge Part',
      category: 'hen',
      contours: [contourWithSpiro],
      createdAt: 1,
      updatedAt: 1,
    };
    const h = setupOperations({ activePart: part });
    try {
      h.ops.handleNudgePart(10, -5);
      expect(h.commitPartChange).toHaveBeenCalledTimes(1);
      const updated = h.commitPartChange.mock.calls[0][0] as PathContour[];
      expect(updated[0].spiroMeta).toBeUndefined();
      // Only n1 and its handles move; n2..n4 stay fixed
      expect(updated[0].nodes[0].x).toBe(110);
      expect(updated[0].nodes[0].y).toBe(95);
      expect(updated[0].nodes[0].handleIn).toEqual({ x: 90, y: 95 });
      expect(updated[0].nodes[0].handleOut).toEqual({ x: 130, y: 95 });
      expect(updated[0].nodes[1].x).toBe(300);
      expect(updated[0].nodes[1].y).toBe(100);
    } finally {
      h.cleanup();
    }
  });
});
