// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ProjectProvider, useProjectContext } from '../contexts/ProjectContext';
import { FontProject, GlyphData, PathContour } from '../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function makeContour(id: string, x: number): PathContour {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}-n1`, x, y: 100, type: 'corner' },
      { id: `${id}-n2`, x: x + 100, y: 100, type: 'corner' },
      { id: `${id}-n3`, x: x + 100, y: 200, type: 'corner' },
    ],
  };
}

function makeGlyph(unicode: number, char: string, overrides: Partial<GlyphData> = {}): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    advanceWidth: 1000,
    lsb: 50,
    contours: [],
    ...overrides,
  };
}

function makeProject(id: string, glyphs: Record<number, GlyphData>): FontProject {
  return {
    id,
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
    glyphs,
    createdAt: 1000,
    updatedAt: 1000,
  };
}

function mount(initial: FontProject, setToolMode?: (mode: any) => void) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const toasts: string[] = [];
  let ctx!: ReturnType<typeof useProjectContext>;
  function Consumer() {
    ctx = useProjectContext();
    return null;
  }
  function Wrapper() {
    const [project, setProject] = React.useState<FontProject>(initial);
    const projectRef = React.useRef(project);
    projectRef.current = project;
    return (
      <ProjectProvider
        project={project}
        setProject={setProject}
        projectRef={projectRef}
        saveProjectToIndexedDbWhenIdle={async () => true}
        showToast={(msg) => {
          toasts.push(msg);
        }}
        setToolMode={setToolMode}
      >
        <Consumer />
      </ProjectProvider>
    );
  }
  act(() => {
    root.render(<Wrapper />);
  });
  return {
    get ctx() {
      return ctx;
    },
    toasts,
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('glyph copy & paste (review H4, M16, M17, M18)', () => {
  it('regenerates contour and node ids on glyph paste and carries metrics and pixel data', () => {
    const source = makeGlyph(0x3042, 'あ', {
      advanceWidth: 800,
      lsb: 60,
      contours: [makeContour('c1', 100)],
      pixelData: { width: 2, height: 2, data: [1, 0, 0, 0], shape: 'square' },
    });
    const h = mount(makeProject('proj-1', { [0x3042]: source }));
    try {
      act(() => {
        h.ctx.handleCopyGlyph(0x3042);
      });
      act(() => {
        h.ctx.handlePasteGlyph(0x3044);
      });
      const pasted = h.ctx.project.glyphs[0x3044];
      expect(pasted).toBeDefined();
      expect(pasted.contours.length).toBe(1);
      expect(pasted.contours[0].id).not.toBe('c1');
      expect(pasted.contours[0].nodes.map((n) => n.id)).not.toContain('c1-n1');
      expect(pasted.contours[0].nodes[0].x).toBe(100);
      expect(pasted.advanceWidth).toBe(800);
      expect(pasted.lsb).toBe(60);
      expect(pasted.pixelData).toEqual({ width: 2, height: 2, data: [1, 0, 0, 0], shape: 'square' });
      expect(pasted.pixelData).not.toBe(source.pixelData);

      // Pasting the same copy again regenerates ids a second time.
      const firstIds = [pasted.contours[0].id, ...pasted.contours[0].nodes.map((n) => n.id)];
      act(() => {
        h.ctx.handlePasteGlyph(0x3044);
      });
      const repasted = h.ctx.project.glyphs[0x3044];
      const secondIds = [repasted.contours[0].id, ...repasted.contours[0].nodes.map((n) => n.id)];
      expect(secondIds).not.toEqual(firstIds);
    } finally {
      h.unmount();
    }
  });

  it('uses UPM-based defaults for a new glyph instead of fixed 1000/50', () => {
    const source = makeGlyph(0x3042, 'あ', {
      contours: [makeContour('c1', 100)],
    });
    const project = makeProject('proj-1', { [0x3042]: source });
    project.metadata.unitsPerEm = 2048;
    const h = mount(project);
    try {
      act(() => {
        h.ctx.handleCopySelectedContours(['c1']);
      });
      act(() => {
        h.ctx.handlePasteGlyph(0x3046);
      });
      const pasted = h.ctx.project.glyphs[0x3046];
      expect(pasted).toBeDefined();
      expect(pasted.contours.length).toBe(1);
      // UPM 2048 defaults: advanceWidth 2048, lsb 50 * 2048 / 1000 = 102.
      expect(pasted.advanceWidth).toBe(2048);
      expect(pasted.lsb).toBe(102);
    } finally {
      h.unmount();
    }
  });

  it('copies a pixel-only glyph, and a selected-contours copy appends instead of replacing', () => {
    const pixelOnly = makeGlyph(0x3042, 'あ', {
      contours: [],
      pixelData: { width: 2, height: 2, data: [0, 1, 0, 0], shape: 'square' },
    });
    const target = makeGlyph(0x3046, 'う', { contours: [makeContour('cU', 300)] });
    const h = mount(makeProject('proj-1', { [0x3042]: pixelOnly, [0x3046]: target }));
    try {
      act(() => {
        h.ctx.handleCopyGlyph(0x3042);
      });
      expect(h.toasts.some((t) => t.includes('ピクセルデータ'))).toBe(true);
      act(() => {
        h.ctx.handlePasteGlyph(0x3048);
      });
      const pixelPasted = h.ctx.project.glyphs[0x3048];
      expect(pixelPasted.pixelData).toEqual({ width: 2, height: 2, data: [0, 1, 0, 0], shape: 'square' });
      expect(pixelPasted.contours).toEqual([]);

      // Contour copy: paste appends to the target glyph, keeping its contour.
      act(() => {
        h.ctx.handleSelectGlyph(0x3046);
      });
      act(() => {
        h.ctx.handleCopySelectedContours(['cU']);
      });
      act(() => {
        h.ctx.handlePasteGlyph(0x3046);
      });
      const appended = h.ctx.project.glyphs[0x3046];
      expect(appended.contours.length).toBe(2);
      expect(appended.contours[0].id).toBe('cU');
      expect(appended.contours[1].id).not.toBe('cU');
      expect(appended.advanceWidth).toBe(1000);
    } finally {
      h.unmount();
    }
  });

  it('clears the clipboard when the project is replaced and refuses cross-project paste', () => {
    const source = makeGlyph(0x3042, 'あ', { contours: [makeContour('c1', 100)] });
    const h = mount(makeProject('proj-1', { [0x3042]: source }));
    try {
      act(() => {
        h.ctx.handleCopyGlyph(0x3042);
      });
      expect(h.ctx.clipboardContours).not.toBeNull();
      act(() => {
        h.ctx.setProject((prev) => ({ ...prev, id: 'proj-2' }));
      });
      expect(h.ctx.clipboardContours).toBeNull();
    } finally {
      h.unmount();
    }
  });

  it('creates only a single undo history entry when pasting contours onto the active glyph', () => {
    const target = makeGlyph(0x3046, 'う', { contours: [makeContour('cU', 300)] });
    const h = mount(makeProject('proj-1', { [0x3046]: target }));
    try {
      act(() => {
        h.ctx.handleSelectGlyph(0x3046);
      });
      act(() => {
        h.ctx.handleCopySelectedContours(['cU']);
      });
      act(() => {
        h.ctx.handlePasteGlyph(0x3046);
      });
      expect(h.ctx.project.glyphs[0x3046].contours.length).toBe(2);
      expect(h.ctx.undoStack.length).toBe(1);

      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.glyphs[0x3046].contours.length).toBe(1);
      expect(h.ctx.undoStack.length).toBe(0);
    } finally {
      h.unmount();
    }
  });
});

describe('glyph path optimization (grid context menu)', () => {
  // Closed square with a redundant node in the middle of the top edge:
  // (50, 100) lies exactly on the straight line from (0, 100) to (100, 100).
  function makeCollinearContour(): PathContour {
    return {
      id: 'c-opt',
      closed: true,
      nodes: [
        { id: 'c-opt-n1', x: 0, y: 100, type: 'corner' },
        { id: 'c-opt-n2', x: 50, y: 100, type: 'corner' },
        { id: 'c-opt-n3', x: 100, y: 100, type: 'corner' },
        { id: 'c-opt-n4', x: 100, y: 200, type: 'corner' },
        { id: 'c-opt-n5', x: 0, y: 200, type: 'corner' },
      ],
    };
  }

  it('removes the redundant node, marks the glyph modified, and records one undo entry', () => {
    const glyph = makeGlyph(0x3042, 'あ', { contours: [makeCollinearContour()] });
    const h = mount(makeProject('proj-1', { [0x3042]: glyph }));
    try {
      act(() => {
        h.ctx.handleOptimizeGlyph(0x3042);
      });
      const optimized = h.ctx.project.glyphs[0x3042];
      expect(optimized.contours[0].nodes.length).toBe(4);
      expect(optimized.contours[0].nodes.map((n) => n.x)).toEqual([0, 100, 100, 0]);
      expect(optimized.modified).toBe(true);
      expect(h.toasts).toContain(
        '文字「あ」のパスを最適化しました（5頂点 → 4頂点） (Ctrl+Zで復元可能)'
      );
      expect(h.ctx.undoStack.length).toBe(1);

      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.glyphs[0x3042].contours[0].nodes.length).toBe(5);
    } finally {
      h.unmount();
    }
  });

  it('changes nothing and reports no reducible nodes when the contours are already optimal', () => {
    const glyph = makeGlyph(0x3042, 'あ', { contours: [makeContour('c1', 100)] });
    const h = mount(makeProject('proj-1', { [0x3042]: glyph }));
    try {
      act(() => {
        h.ctx.handleOptimizeGlyph(0x3042);
      });
      const kept = h.ctx.project.glyphs[0x3042];
      expect(kept.contours[0].nodes.length).toBe(3);
      expect(kept.modified).not.toBe(true);
      expect(h.toasts).toContain('文字「あ」のパスに削減できる頂点はありませんでした');
      expect(h.ctx.undoStack.length).toBe(0);
    } finally {
      h.unmount();
    }
  });

  it('does not change a locked glyph', () => {
    const glyph = makeGlyph(0x3042, 'あ', {
      contours: [makeCollinearContour()],
      locked: true,
    });
    const h = mount(makeProject('proj-1', { [0x3042]: glyph }));
    try {
      act(() => {
        h.ctx.handleOptimizeGlyph(0x3042);
      });
      expect(h.ctx.project.glyphs[0x3042].contours[0].nodes.length).toBe(5);
      expect(h.toasts).toContain('この文字は編集ロックされています');
      expect(h.ctx.undoStack.length).toBe(0);
    } finally {
      h.unmount();
    }
  });

  it('does nothing for a glyph without contours', () => {
    const glyph = makeGlyph(0x3042, 'あ', { contours: [] });
    const h = mount(makeProject('proj-1', { [0x3042]: glyph }));
    try {
      act(() => {
        h.ctx.handleOptimizeGlyph(0x3042);
      });
      expect(h.ctx.project.glyphs[0x3042].contours).toEqual([]);
      expect(h.toasts.length).toBe(0);
      expect(h.ctx.undoStack.length).toBe(0);
    } finally {
      h.unmount();
    }
  });

  it('does nothing for a missing glyph', () => {
    const glyph = makeGlyph(0x3042, 'あ', { contours: [makeCollinearContour()] });
    const h = mount(makeProject('proj-1', { [0x3042]: glyph }));
    try {
      act(() => {
        h.ctx.handleOptimizeGlyph(0x9999);
      });
      expect(h.ctx.project.glyphs[0x3042].contours[0].nodes.length).toBe(5);
      expect(h.toasts.length).toBe(0);
    } finally {
      h.unmount();
    }
  });
});

describe('IVS variant actions and radical insertion (High fixes #2 & #3)', () => {
  it('switches toolMode to select and commits only one undo entry when inserting a radical', () => {
    const setToolModeSpy = vi.fn();
    const base = makeGlyph(0x3042, 'あ', { contours: [makeContour('base-c', 50)] });
    const h = mount(makeProject('proj-1', { [0x3042]: base }), setToolModeSpy);
    try {
      act(() => {
        h.ctx.handleInsertRadical([makeContour('rad-c', 250)]);
      });
      expect(setToolModeSpy).toHaveBeenCalledWith('select');
      expect(h.ctx.project.glyphs[0x3042].contours).toHaveLength(2);
      expect(h.ctx.undoStack).toHaveLength(1);

      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.glyphs[0x3042].contours).toHaveLength(1);
    } finally {
      h.unmount();
    }
  });

  it('auto-spaces and copies/pastes the active IVS variant without overwriting the base glyph', () => {
    const baseA = makeGlyph(0x3042, 'あ', {
      contours: [makeContour('base-a', 400)],
      advanceWidth: 1000,
      lsb: 50,
    });
    const baseI = makeGlyph(0x3044, 'い', {
      contours: [makeContour('base-i', 200)],
      advanceWidth: 850,
      lsb: 40,
    });
    const ivsKey = 'U+3042_E0100';
    const ivsGlyph = makeGlyph(0x3042, 'あ', {
      name: 'uni3042_uE0100',
      contours: [makeContour('ivs-a', 700)],
      advanceWidth: 1000,
      lsb: 700,
    });
    const proj = makeProject('proj-ivs', { [0x3042]: baseA, [0x3044]: baseI });
    proj.ivsVariants = {
      [ivsKey]: {
        id: ivsKey,
        baseUnicode: 0x3042,
        selectorCode: 0xe0100,
        glyph: ivsGlyph,
        updatedAt: 1000,
      },
    };

    const h = mount(proj);
    try {
      act(() => {
        h.ctx.handleSelectIvsVariant(ivsKey);
      });
      expect(h.ctx.activeIvsKey).toBe(ivsKey);

      act(() => {
        h.ctx.handleAutoSpaceCurrentGlyph('japanese-fullwidth');
      });
      const spacedIvs = h.ctx.project.ivsVariants![ivsKey].glyph;
      expect(spacedIvs.contours[0].nodes[0].x).toBe(450);
      expect(h.ctx.project.glyphs[0x3042].contours[0].nodes[0].x).toBe(400);
      expect(h.ctx.undoStack).toHaveLength(1);

      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.ivsVariants![ivsKey].glyph.contours[0].nodes[0].x).toBe(700);

      act(() => {
        h.ctx.handleCopyGlyph(0x3042);
      });
      expect(h.ctx.clipboardContours?.[0].nodes[0].x).toBe(700);

      act(() => {
        h.ctx.handleSelectGlyph(0x3044, 'い');
      });
      act(() => {
        h.ctx.handleCopyGlyph(0x3044);
      });
      act(() => {
        h.ctx.handleSelectIvsVariant(ivsKey);
      });
      act(() => {
        h.ctx.handlePasteGlyph(0x3042);
      });
      expect(h.ctx.project.ivsVariants![ivsKey].glyph.contours[0].nodes[0].x).toBe(200);
      expect(h.ctx.project.glyphs[0x3042].contours[0].nodes[0].x).toBe(400);

      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.ivsVariants![ivsKey].glyph.contours[0].nodes[0].x).toBe(700);
    } finally {
      h.unmount();
    }
  });

  it('clears activeIvsKey when duplicating small kana, generating dakuten, or clearing another glyph', () => {
    const ka = makeGlyph(0x304B, 'か', { contours: [makeContour('ka-c', 100)] });
    const tsu = makeGlyph(0x3064, 'つ', { contours: [makeContour('tsu-c', 100)] });
    const ha = makeGlyph(0x306F, 'は', { contours: [makeContour('ha-c', 100)] });
    const ivsKey = 'U+306F_E0100';
    const proj = makeProject('proj-ivs-switch', {
      [0x304B]: ka,
      [0x3064]: tsu,
      [0x306F]: ha,
    });
    proj.ivsVariants = {
      [ivsKey]: {
        id: ivsKey,
        baseUnicode: 0x306F,
        selectorCode: 0xe0100,
        glyph: makeGlyph(0x306F, 'は', { name: 'uni306F_uE0100', contours: [makeContour('ivs-ha', 150)] }),
        updatedAt: 1000,
      },
    };

    const h = mount(proj);
    try {
      act(() => {
        h.ctx.handleSelectIvsVariant(ivsKey);
      });
      expect(h.ctx.activeIvsKey).toBe(ivsKey);

      act(() => {
        h.ctx.handleDuplicateAsSmallKana(0x3064);
      });
      expect(h.ctx.selectedUnicode).toBe(0x3063);
      expect(h.ctx.activeIvsKey).toBeNull();

      act(() => {
        h.ctx.handleSelectIvsVariant(ivsKey);
      });
      expect(h.ctx.activeIvsKey).toBe(ivsKey);

      act(() => {
        h.ctx.handleGenerateDakutenTarget('が', false, 'か');
      });
      expect(h.ctx.selectedUnicode).toBe(0x304C);
      expect(h.ctx.activeIvsKey).toBeNull();

      act(() => {
        h.ctx.handleSelectIvsVariant(ivsKey);
      });
      act(() => {
        h.ctx.handleClearGlyph(0x304B);
      });
      expect(h.ctx.selectedUnicode).toBe(0x304b);
      expect(h.ctx.activeIvsKey).toBeNull();
    } finally {
      h.unmount();
    }
  });
});

describe('component reference linking & propagation integration', () => {
  function makeRect(id: string, x: number, y: number, w: number, h: number): PathContour {
    return {
      id,
      closed: true,
      nodes: [
        { id: `${id}-1`, x, y, type: 'corner', handleIn: null, handleOut: null },
        { id: `${id}-2`, x: x + w, y, type: 'corner', handleIn: null, handleOut: null },
        { id: `${id}-3`, x: x + w, y: y + h, type: 'corner', handleIn: null, handleOut: null },
        { id: `${id}-4`, x, y: y + h, type: 'corner', handleIn: null, handleOut: null },
      ],
    };
  }

  it('records componentRefs on linked radical insertion and rolls back cleanly on undo', () => {
    const base = makeGlyph(0x677e, '松', { contours: [makeRect('tsukuri', 450, 100, 350, 600)] });
    const h = mount(makeProject('proj-link-1', { [0x677e]: base }));
    try {
      act(() => {
        h.ctx.handleSelectGlyph(0x677e, '松');
      });
      const srcPart = [makeRect('ki-src', 100, 100, 200, 600)];
      const placedPart = [makeRect('ki-placed', 100, 100, 150, 600)];
      act(() => {
        h.ctx.handleInsertRadical(placedPart, {
          sourceType: 'customPart',
          sourceId: 'part-ki',
          sourceContours: srcPart,
          name: '木偏',
        });
      });

      const inserted = h.ctx.project.glyphs[0x677e];
      expect(inserted.contours).toHaveLength(2);
      expect(inserted.componentRefs).toHaveLength(1);
      expect(inserted.componentRefs?.[0].sourceType).toBe('customPart');
      expect(inserted.componentRefs?.[0].sourceId).toBe('part-ki');
      expect(inserted.componentRefs?.[0].contourIds).toEqual([inserted.contours[1].id]);
      expect(inserted.componentRefs?.[0].scale.x).toBeCloseTo(0.75, 4);

      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.glyphs[0x677e].contours).toHaveLength(1);
      expect(h.ctx.project.glyphs[0x677e].componentRefs).toBeUndefined();
    } finally {
      h.unmount();
    }
  });

  it('propagates parent updates across multiple glyphs and IVS variants in one atomic undo batch while skipping locked glyphs', () => {
    const srcPart = [makeRect('ki-src', 100, 100, 200, 600)];
    const g1 = makeGlyph(0x677e, '松', { contours: [makeRect('g1-body', 450, 100, 350, 600)] });
    const g2 = makeGlyph(0x6749, '杉', { contours: [makeRect('g2-body', 450, 100, 350, 600)] });
    const gLocked = makeGlyph(0x6885, '梅', { contours: [makeRect('g3-body', 450, 100, 350, 600)] });

    const ivsKey = 'U+677E_E0100';
    const proj = makeProject('proj-link-2', {
      [0x677e]: g1,
      [0x6749]: g2,
      [0x6885]: gLocked,
    });
    proj.ivsVariants = {
      [ivsKey]: {
        id: ivsKey,
        baseUnicode: 0x677e,
        selectorCode: 0xe0100,
        glyph: makeGlyph(0x677e, '松', {
          name: 'uni677E.uE0100',
          contours: [makeRect('ivs-body', 450, 100, 350, 600)],
        }),
        updatedAt: 1000,
      },
    };

    const h = mount(proj);
    try {
      const linkMeta = {
        sourceType: 'customPart' as const,
        sourceId: 'part-ki',
        sourceContours: srcPart,
        name: '木偏',
      };

      // Insert linked radical into 松, 杉, 梅, and IVS variant
      act(() => {
        h.ctx.handleSelectGlyph(0x677e, '松');
      });
      act(() => {
        h.ctx.handleInsertRadical([makeRect('p1', 100, 100, 100, 600)], linkMeta);
      });
      act(() => {
        h.ctx.handleSelectGlyph(0x6749, '杉');
      });
      act(() => {
        h.ctx.handleInsertRadical([makeRect('p2', 100, 100, 100, 600)], linkMeta);
      });
      act(() => {
        h.ctx.handleSelectGlyph(0x6885, '梅');
      });
      act(() => {
        h.ctx.handleInsertRadical([makeRect('p3', 100, 100, 100, 600)], linkMeta);
      });
      act(() => {
        h.ctx.handleSelectIvsVariant(ivsKey);
      });
      act(() => {
        h.ctx.handleInsertRadical([makeRect('p4', 120, 100, 100, 600)], linkMeta);
      });

      // Lock 梅 after insertion
      act(() => {
        h.ctx.handleSelectGlyph(0x6885, '梅');
      });
      act(() => {
        h.ctx.handleToggleLockGlyph();
      });

      // Propagate edited parent part (width doubled: 200 -> 300 => scaled 0.5x => 150)
      const updatedSrc = [makeRect('ki-src', 100, 100, 300, 600)];
      let summary!: ReturnType<typeof h.ctx.propagateComponentUpdates>;
      act(() => {
        summary = h.ctx.propagateComponentUpdates('customPart', 'part-ki', updatedSrc, '木偏');
      });

      expect(summary.updatedCount).toBe(3); // 松 + 杉 + IVS
      expect(summary.lockedSkippedCount).toBe(1); // 梅

      const getRadWidth = (glyph: GlyphData) => {
        const refId = glyph.componentRefs?.[0]?.contourIds[0];
        const c = glyph.contours.find((item) => item.id === refId)!;
        return c.nodes[1].x - c.nodes[0].x;
      };

      expect(getRadWidth(h.ctx.project.glyphs[0x677e])).toBeCloseTo(150, 2);
      expect(getRadWidth(h.ctx.project.glyphs[0x6749])).toBeCloseTo(150, 2);
      expect(getRadWidth(h.ctx.project.ivsVariants![ivsKey].glyph)).toBeCloseTo(150, 2);
      expect(getRadWidth(h.ctx.project.glyphs[0x6885])).toBeCloseTo(100, 2);

      // One atomic Undo reverts all 3 unlocked targets together
      act(() => {
        h.ctx.handleUndo();
      });
      expect(getRadWidth(h.ctx.project.glyphs[0x677e])).toBeCloseTo(100, 2);
      expect(getRadWidth(h.ctx.project.glyphs[0x6749])).toBeCloseTo(100, 2);
      expect(getRadWidth(h.ctx.project.ivsVariants![ivsKey].glyph)).toBeCloseTo(100, 2);
    } finally {
      h.unmount();
    }
  });

  it('auto-detaches componentRef on direct contour edit and flushes parent glyph propagation on glyph switch', () => {
    const dakuSrc = [makeRect('daku-1', 500, 600, 100, 120)];
    const ka = makeGlyph(0x304b, 'か', { contours: [makeRect('ka-body', 150, 150, 400, 500)] });
    const daku = makeGlyph(0x309b, '゛', { contours: dakuSrc });
    const h = mount(makeProject('proj-link-3', { [0x304b]: ka, [0x309b]: daku }));
    try {
      // Create が with linked ゛ contour
      const placedDaku = makeRect('ga-daku', 600, 620, 100, 120);
      act(() => {
        h.ctx.handleSelectGlyph(0x304c, 'が');
      });
      act(() => {
        h.ctx.handleUpdateContours([makeRect('ga-ka', 150, 150, 400, 500)]);
      });
      act(() => {
        h.ctx.handleInsertRadical([placedDaku], {
          sourceType: 'glyph',
          sourceId: String(0x309b),
          sourceContours: dakuSrc,
          name: '゛',
        });
      });

      const gaLinkedId = h.ctx.project.glyphs[0x304c].componentRefs?.[0]?.contourIds[0];
      expect(gaLinkedId).toBeDefined();

      // Switch to ゛, edit its contour, then switch away (flushes propagation automatically)
      act(() => {
        h.ctx.handleSelectGlyph(0x309b, '゛');
      });
      act(() => {
        h.ctx.handleUpdateContours([makeRect('daku-1', 500, 600, 160, 120)]);
      });
      act(() => {
        h.ctx.handleSelectGlyph(0x304c, 'が');
      });

      const updatedGa = h.ctx.project.glyphs[0x304c];
      const nextGaLinkedId = updatedGa.componentRefs?.[0]?.contourIds[0];
      const updatedDakuContour = updatedGa.contours.find((c) => c.id === nextGaLinkedId)!;
      expect(updatedDakuContour.nodes[1].x - updatedDakuContour.nodes[0].x).toBeCloseTo(160, 2);

      // Directly edit the linked contour in が -> auto-detaches componentRef
      const editedContours = updatedGa.contours.map((c) =>
        c.id === nextGaLinkedId
          ? {
              ...c,
              nodes: c.nodes.map((n, idx) => (idx === 0 ? { ...n, x: n.x + 25 } : n)),
            }
          : c
      );
      act(() => {
        h.ctx.handleUpdateContours(editedContours);
      });
      expect(h.ctx.project.glyphs[0x304c].componentRefs).toBeUndefined();

      // Further edits to ゛ no longer overwrite the detached が
      act(() => {
        h.ctx.handleSelectGlyph(0x309b, '゛');
      });
      act(() => {
        h.ctx.handleUpdateContours([makeRect('daku-1', 500, 600, 220, 120)]);
      });
      act(() => {
        h.ctx.handleSelectGlyph(0x304c, 'が');
      });
      const detachedDaku = h.ctx.project.glyphs[0x304c].contours.find(
        (c) => c.id === nextGaLinkedId
      )!;
      expect(detachedDaku.nodes[1].x - detachedDaku.nodes[0].x).toBeCloseTo(135, 2);
    } finally {
      h.unmount();
    }
  });
});


