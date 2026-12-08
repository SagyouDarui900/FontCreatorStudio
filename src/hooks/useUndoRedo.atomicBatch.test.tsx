// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cloneGlyph, useUndoRedo } from './useUndoRedo';
import { FontProject, GlyphData, PathContour } from '../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const GLYPH_A = 0x3042;
const GLYPH_B = 0x3044;

function makeContours(x: number): PathContour[] {
  return [
    {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'n1', x, y: 100, type: 'corner' },
        { id: 'n2', x: x + 100, y: 100, type: 'corner' },
        { id: 'n3', x: x + 100, y: 200, type: 'corner' },
      ],
    },
  ];
}

function makeGlyph(unicode: number, char: string, x: number): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase()}`,
    advanceWidth: 1000,
    lsb: 50,
    contours: makeContours(x),
  };
}

function makeProject(): FontProject {
  return {
    id: 'proj-atomic-batch-test',
    name: 'AtomicBatchTest',
    metadata: {
      familyName: 'AtomicBatchTest',
      styleName: 'Regular',
      designer: '',
      copyright: '',
      version: '1.0',
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      lineGap: 0,
      capHeight: 700,
      xHeight: 500,
    },
    glyphs: {
      [GLYPH_A]: makeGlyph(GLYPH_A, 'あ', 100),
      [GLYPH_B]: makeGlyph(GLYPH_B, 'い', 100),
    },
    ivsVariants: {
      '3042_E0100': {
        id: '3042_E0100',
        baseUnicode: GLYPH_A,
        selectorCode: 0xe0100,
        glyph: makeGlyph(GLYPH_A, 'あ', 100),
      },
    },
    createdAt: 1,
    updatedAt: 1,
  } as unknown as FontProject;
}

const IVS_KEY_A = '3042_E0100';

type HookApi = ReturnType<typeof useUndoRedo>;

interface Harness {
  api: HookApi;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  select: (unicode: number) => void;
  selectIvs: (ivsKey: string | null) => void;
}

let harness: Harness | null = null;

function Probe({ onToast }: { onToast: (text: string, type?: string) => void }) {
  const [project, setProject] = React.useState<FontProject>(() => makeProject());
  const projectRef = React.useRef(project);
  projectRef.current = project;
  const [selectedUnicode, setSelectedUnicode] = React.useState(GLYPH_A);
  const [activeIvsKey, setActiveIvsKey] = React.useState<string | null>(null);
  const currentGlyph =
    (activeIvsKey ? project.ivsVariants?.[activeIvsKey]?.glyph : undefined) ??
    project.glyphs[selectedUnicode] ?? makeGlyph(selectedUnicode, '?', 100);
  const currentGlyphRef = React.useRef(currentGlyph);
  currentGlyphRef.current = currentGlyph;
  const api = useUndoRedo({
    projectRef,
    currentGlyphRef,
    selectedUnicode,
    selectedChar: currentGlyph.char,
    activeIvsKey,
    setProject,
    onShowToast: onToast as (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void,
  });
  harness = { api, project, setProject, select: setSelectedUnicode, selectIvs: setActiveIvsKey };
  return null;
}

function setGlyphX(unicode: number, x: number) {
  act(() => {
    harness!.setProject((prev) => ({
      ...prev,
      glyphs: {
        ...prev.glyphs,
        [unicode]: { ...prev.glyphs[unicode], contours: makeContours(x) },
      },
      updatedAt: Date.now(),
    }));
  });
}

function setIvsGlyphX(ivsKey: string, x: number) {
  act(() => {
    harness!.setProject((prev) => ({
      ...prev,
      ivsVariants: {
        ...prev.ivsVariants,
        [ivsKey]: {
          ...prev.ivsVariants![ivsKey],
          glyph: { ...prev.ivsVariants![ivsKey].glyph, contours: makeContours(x) },
        },
      },
      updatedAt: Date.now(),
    }));
  });
}

function ivsGlyphX(ivsKey: string): number {
  return harness!.project.ivsVariants![ivsKey].glyph.contours[0].nodes[0].x;
}

describe('useUndoRedo commitAtomicBatch no-change rule (finding 6)', () => {
  let container: HTMLDivElement;
  let root: Root;
  const onToast = vi.fn();

  beforeEach(() => {
    onToast.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    harness = null;
    act(() => {
      root.render(<Probe onToast={onToast} />);
    });
    if (!harness) throw new Error('Probe did not render');
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    harness = null;
  });

  it('does not stack a second identical batch commit', () => {
    act(() => {
      harness!.api.commitAtomicBatch([GLYPH_A, GLYPH_B], undefined, { label: 'test' });
    });
    expect(harness!.api.undoStacks[GLYPH_A]).toHaveLength(1);
    expect(harness!.api.undoStacks[GLYPH_B]).toHaveLength(1);
    // Same state, no intervening change: nothing is added.
    act(() => {
      harness!.api.commitAtomicBatch([GLYPH_A, GLYPH_B], undefined, { label: 'test' });
    });
    expect(harness!.api.undoStacks[GLYPH_A]).toHaveLength(1);
    expect(harness!.api.undoStacks[GLYPH_B]).toHaveLength(1);
  });

  it('stacks a changed glyph but skips an unchanged one in the same batch, keeping the unchanged glyph Redo', () => {
    // Give glyph B a Redo stack while its undo top already equals its
    // current state: undo stack [B0] (installed directly) + redo [B1]
    // created by undoing an edit of B.
    act(() => {
      harness!.api.commitAtomicBatch([GLYPH_B], undefined, { label: 'setup' });
    });
    setGlyphX(GLYPH_B, 200);
    act(() => {
      harness!.select(GLYPH_B);
    });
    act(() => {
      harness!.api.handleUndo();
    });
    expect(harness!.project.glyphs[GLYPH_B].contours[0].nodes[0].x).toBe(100);
    expect(harness!.api.redoStacks[GLYPH_B]).toHaveLength(1);
    // Restore the undo top so it equals the current glyph again.
    act(() => {
      harness!.api.setUndoStack([cloneGlyph(harness!.project.glyphs[GLYPH_B])]);
    });
    expect(harness!.api.undoStacks[GLYPH_B]).toHaveLength(1);

    // Batch with a changed A and an unchanged B.
    setGlyphX(GLYPH_A, 200);
    act(() => {
      harness!.select(GLYPH_A);
    });
    act(() => {
      harness!.api.commitAtomicBatch([GLYPH_A, GLYPH_B], undefined, { label: 'test' });
    });
    expect(harness!.api.undoStacks[GLYPH_A]).toHaveLength(1);
    // B gained no entry and kept its Redo.
    expect(harness!.api.undoStacks[GLYPH_B]).toHaveLength(1);
    expect(harness!.api.redoStacks[GLYPH_B]).toHaveLength(1);
    expect(onToast).not.toHaveBeenCalled();
  });

  it('still stacks a changed glyph and clears its Redo', () => {
    act(() => {
      harness!.api.commitAtomicBatch([GLYPH_A], undefined, { label: 'setup' });
    });
    setGlyphX(GLYPH_A, 200);
    act(() => {
      harness!.api.handleUndo();
    });
    expect(harness!.api.redoStacks[GLYPH_A]).toHaveLength(1);
    // A new change: snapshot the current (restored) state, which differs
    // from the undo top, so an entry is added and Redo is cleared.
    setGlyphX(GLYPH_A, 300);
    act(() => {
      harness!.api.commitAtomicBatch([GLYPH_A], undefined, { label: 'test' });
    });
    expect(harness!.api.undoStacks[GLYPH_A]).toHaveLength(1);
    expect(harness!.api.redoStacks[GLYPH_A] ?? []).toHaveLength(0);
  });
});

describe('useUndoRedo batch Undo with an evicted target (finding 15)', () => {
  let container: HTMLDivElement;
  let root: Root;
  const onToast = vi.fn();

  beforeEach(() => {
    onToast.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    harness = null;
    act(() => {
      root.render(<Probe onToast={onToast} />);
    });
    if (!harness) throw new Error('Probe did not render');
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    harness = null;
  });

  it('restores the surviving targets, warns about the evicted one, and reports it from handleUndo/handleRedo', () => {
    act(() => {
      harness!.api.commitAtomicBatch([GLYPH_A, GLYPH_B], undefined, { label: 'batch' });
    });
    setGlyphX(GLYPH_A, 200);
    setGlyphX(GLYPH_B, 200);
    // Simulate eviction of B's batch entry (history cap / byte budget).
    act(() => {
      harness!.select(GLYPH_B);
    });
    act(() => {
      harness!.api.setUndoStack([]);
    });
    act(() => {
      harness!.select(GLYPH_A);
    });

    let undoResult: ReturnType<HookApi['handleUndo']> = null;
    act(() => {
      undoResult = harness!.api.handleUndo();
    });
    expect(undoResult).toEqual({
      missingUnicodes: [GLYPH_B],
      missingIvsKeys: [],
      missingProject: false,
    });
    expect(onToast).toHaveBeenCalledTimes(1);
    expect(onToast).toHaveBeenCalledWith(expect.stringContaining('い'), 'warning');
    // A was restored, B was left at its post-batch shape.
    expect(harness!.project.glyphs[GLYPH_A].contours[0].nodes[0].x).toBe(100);
    expect(harness!.project.glyphs[GLYPH_B].contours[0].nodes[0].x).toBe(200);

    let redoResult: ReturnType<HookApi['handleRedo']> = null;
    act(() => {
      redoResult = harness!.api.handleRedo();
    });
    expect(redoResult).toEqual({
      missingUnicodes: [GLYPH_B],
      missingIvsKeys: [],
      missingProject: false,
    });
    expect(onToast).toHaveBeenCalledTimes(2);
    expect(harness!.project.glyphs[GLYPH_A].contours[0].nodes[0].x).toBe(200);
    expect(harness!.project.glyphs[GLYPH_B].contours[0].nodes[0].x).toBe(200);
  });

  it('returns null and shows no warning when the whole batch is restored', () => {
    act(() => {
      harness!.api.commitAtomicBatch([GLYPH_A, GLYPH_B], undefined, { label: 'batch' });
    });
    setGlyphX(GLYPH_A, 200);
    setGlyphX(GLYPH_B, 200);
    let undoResult: ReturnType<HookApi['handleUndo']> = null;
    act(() => {
      undoResult = harness!.api.handleUndo();
    });
    expect(undoResult).toBeNull();
    expect(onToast).not.toHaveBeenCalled();
    expect(harness!.project.glyphs[GLYPH_A].contours[0].nodes[0].x).toBe(100);
    expect(harness!.project.glyphs[GLYPH_B].contours[0].nodes[0].x).toBe(100);
  });
});

describe('useUndoRedo batch Undo shows cross-boundary targets (finding 18)', () => {
  let container: HTMLDivElement;
  let root: Root;
  const onToast = vi.fn();

  beforeEach(() => {
    onToast.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    harness = null;
    act(() => {
      root.render(<Probe onToast={onToast} />);
    });
    if (!harness) throw new Error('Probe did not render');
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    harness = null;
  });

  it('names the base glyph when undoing a batch from an IVS variant, and again on Redo', () => {
    act(() => {
      harness!.api.commitAtomicBatch([GLYPH_A], [IVS_KEY_A], { label: 'batch' });
    });
    setGlyphX(GLYPH_A, 200);
    setIvsGlyphX(IVS_KEY_A, 200);
    act(() => {
      harness!.selectIvs(IVS_KEY_A);
    });
    act(() => {
      harness!.api.handleUndo();
    });
    expect(harness!.project.glyphs[GLYPH_A].contours[0].nodes[0].x).toBe(100);
    expect(ivsGlyphX(IVS_KEY_A)).toBe(100);
    expect(onToast).toHaveBeenCalledTimes(1);
    expect(onToast).toHaveBeenCalledWith(expect.stringContaining('あ（基底グリフ）'), 'info');
    expect(onToast).toHaveBeenCalledWith(expect.stringContaining('取り消し'), 'info');

    act(() => {
      harness!.api.handleRedo();
    });
    expect(harness!.project.glyphs[GLYPH_A].contours[0].nodes[0].x).toBe(200);
    expect(ivsGlyphX(IVS_KEY_A)).toBe(200);
    expect(onToast).toHaveBeenCalledTimes(2);
    expect(onToast).toHaveBeenCalledWith(expect.stringContaining('やり直し'), 'info');
  });

  it('shows no toast when the batch contains only the IVS variant on screen', () => {
    act(() => {
      harness!.api.commitAtomicBatch([], [IVS_KEY_A], { label: 'batch' });
    });
    setIvsGlyphX(IVS_KEY_A, 200);
    act(() => {
      harness!.selectIvs(IVS_KEY_A);
    });
    act(() => {
      harness!.api.handleUndo();
    });
    expect(ivsGlyphX(IVS_KEY_A)).toBe(100);
    expect(onToast).not.toHaveBeenCalled();
  });

  it('names the IVS variant when undoing a batch from the base glyph', () => {
    act(() => {
      harness!.api.commitAtomicBatch([GLYPH_A], [IVS_KEY_A], { label: 'batch' });
    });
    setGlyphX(GLYPH_A, 200);
    setIvsGlyphX(IVS_KEY_A, 200);
    act(() => {
      harness!.api.handleUndo();
    });
    expect(harness!.project.glyphs[GLYPH_A].contours[0].nodes[0].x).toBe(100);
    expect(ivsGlyphX(IVS_KEY_A)).toBe(100);
    expect(onToast).toHaveBeenCalledTimes(1);
    expect(onToast).toHaveBeenCalledWith(expect.stringContaining(`IVS:${IVS_KEY_A}`), 'info');
  });
});
