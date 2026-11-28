// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ProjectProvider, useProjectContext } from '../contexts/ProjectContext';
import { FontProject, GlyphData, PathContour } from '../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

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

function makeGlyph(unicode: number, char: string, x: number, extra: Partial<GlyphData> = {}): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    advanceWidth: 1000,
    lsb: 50,
    contours: makeContours(x),
    ...extra,
  };
}

function makeProject(): FontProject {
  return {
    id: 'proj-test',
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
    glyphs: {
      [0x3042]: makeGlyph(0x3042, 'あ', 100),
      [0x3044]: makeGlyph(0x3044, 'い', 100),
    },
    ivsVariants: {
      '3042_E0101': {
        id: '3042_E0101',
        baseUnicode: 0x3042,
        selectorCode: 0xe0101,
        glyph: makeGlyph(0x3042, 'あ', 100),
      },
    },
    createdAt: 1000,
    updatedAt: 1000,
  };
}

function mount(projectFactory: () => FontProject = makeProject) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  let ctx!: ReturnType<typeof useProjectContext>;
  function Consumer() {
    ctx = useProjectContext();
    return null;
  }
  function Wrapper() {
    const [project, setProject] = React.useState<FontProject>(() => projectFactory());
    const projectRef = React.useRef(project);
    projectRef.current = project;
    return (
      <ProjectProvider
        project={project}
        setProject={setProject}
        projectRef={projectRef}
        saveProjectToIndexedDbWhenIdle={async () => true}
        showToast={vi.fn()}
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
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function setGlyphContours(ctx: ReturnType<typeof useProjectContext>, unicode: number, x: number) {
  act(() => {
    ctx.setProject((prev) => ({
      ...prev,
      glyphs: {
        ...prev.glyphs,
        [unicode]: { ...prev.glyphs[unicode], contours: makeContours(x) },
      },
      updatedAt: Date.now(),
    }));
  });
}

describe('state contradictions: UPM Undo, batch fallback, M4, L9, L7, M9', () => {
  it('H4/M6: a UPM change is undone glyph by glyph (including IVS) before the UPM itself', () => {
    const h = mount();
    try {
      // FontInfoModal order: project history first, then one glyph entry
      // per scaled glyph and IVS variant.
      act(() => {
        h.ctx.commitProjectHistory();
      });
      act(() => {
        h.ctx.commitBatchHistory([0x3042, 0x3044], ['3042_E0101']);
      });
      act(() => {
        h.ctx.setProject((prev) => ({
          ...prev,
          metadata: { ...prev.metadata, unitsPerEm: 2000, ascender: 1600 },
          glyphs: {
            [0x3042]: { ...prev.glyphs[0x3042], contours: makeContours(200), advanceWidth: 2000 },
            [0x3044]: { ...prev.glyphs[0x3044], contours: makeContours(200), advanceWidth: 2000 },
          },
          ivsVariants: {
            '3042_E0101': {
              ...prev.ivsVariants!['3042_E0101'],
              glyph: { ...prev.ivsVariants!['3042_E0101'].glyph, contours: makeContours(200) },
            },
          },
          updatedAt: Date.now(),
        }));
      });

      // Undo restores the newest glyph entries first; the UPM stays 2000
      // until every scaled glyph is back.
      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.ivsVariants!['3042_E0101'].glyph.contours[0].nodes[0].x).toBe(100);
      expect(h.ctx.project.metadata.unitsPerEm).toBe(2000);
      expect(h.ctx.canUndo).toBe(true);

      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.glyphs[0x3044].contours[0].nodes[0].x).toBe(100);
      expect(h.ctx.project.metadata.unitsPerEm).toBe(2000);

      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.glyphs[0x3042].contours[0].nodes[0].x).toBe(100);
      expect(h.ctx.project.metadata.unitsPerEm).toBe(2000);
      expect(h.ctx.canUndo).toBe(true);

      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.metadata.unitsPerEm).toBe(1000);
      expect(h.ctx.project.metadata.ascender).toBe(800);
      expect(h.ctx.canUndo).toBe(false);

      // Redo restores the project change first (it was undone last),
      // then the glyphs.
      act(() => {
        h.ctx.handleRedo();
      });
      expect(h.ctx.project.metadata.unitsPerEm).toBe(2000);
      expect(h.ctx.project.glyphs[0x3042].contours[0].nodes[0].x).toBe(100);
      act(() => {
        h.ctx.handleRedo();
      });
      expect(h.ctx.project.glyphs[0x3042].contours[0].nodes[0].x).toBe(200);
      act(() => {
        h.ctx.handleRedo();
      });
      expect(h.ctx.project.glyphs[0x3044].contours[0].nodes[0].x).toBe(200);
      act(() => {
        h.ctx.handleRedo();
      });
      expect(h.ctx.project.ivsVariants!['3042_E0101'].glyph.contours[0].nodes[0].x).toBe(200);
      expect(h.ctx.canRedo).toBe(false);
    } finally {
      h.unmount();
    }
  });

  it('M6: Undo falls back to another glyph when the selected glyph has no history, and the button stays enabled', () => {
    const h = mount();
    try {
      act(() => {
        h.ctx.commitHistory(0x3042);
      });
      setGlyphContours(h.ctx, 0x3042, 200);
      act(() => {
        h.ctx.handleSelectGlyph(0x3044, 'い');
      });
      expect(h.ctx.project.glyphs[0x3042].contours[0].nodes[0].x).toBe(200);
      expect(h.ctx.canUndo).toBe(true);

      // The selected glyph (い) has no history, but Undo still undoes
      // the most recent edit (あ).
      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.glyphs[0x3042].contours[0].nodes[0].x).toBe(100);
      expect(h.ctx.project.glyphs[0x3044].contours[0].nodes[0].x).toBe(100);
      expect(h.ctx.canUndo).toBe(false);

      // Undoing another glyph must not corrupt the selected glyph's
      // reference: editing い afterwards still undoes correctly.
      act(() => {
        h.ctx.commitHistory();
      });
      setGlyphContours(h.ctx, 0x3044, 300);
      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.glyphs[0x3044].contours[0].nodes[0].x).toBe(100);
    } finally {
      h.unmount();
    }
  });

  it('M4: a no-change commit (top entry already equals the glyph) keeps Redo', () => {
    const h = mount();
    try {
      act(() => {
        h.ctx.commitHistory();
      });
      setGlyphContours(h.ctx, 0x3042, 200);
      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.canRedo).toBe(true);
      // Install an undo stack whose top already equals the current
      // glyph: this is the state a repeated no-op commit sees (the
      // previous no-op call already stored the current glyph).
      act(() => {
        h.ctx.setUndoStack([h.ctx.currentGlyph]);
      });
      act(() => {
        h.ctx.commitHistory();
      });
      expect(h.ctx.undoStack.length).toBe(1);
      expect(h.ctx.canRedo).toBe(true);
      act(() => {
        h.ctx.handleRedo();
      });
      expect(h.ctx.project.glyphs[0x3042].contours[0].nodes[0].x).toBe(200);
    } finally {
      h.unmount();
    }
  });

  it('L9: undoing an add-only import deletes the added glyph, and redo restores it', () => {
    const h = mount();
    try {
      const addedUnicode = 0x3046;
      expect(h.ctx.project.glyphs[addedUnicode]).toBeUndefined();
      act(() => {
        h.ctx.commitHistory(addedUnicode);
      });
      act(() => {
        h.ctx.setProject((prev) => ({
          ...prev,
          glyphs: { ...prev.glyphs, [addedUnicode]: makeGlyph(addedUnicode, 'う', 100) },
          updatedAt: Date.now(),
        }));
      });
      expect(h.ctx.project.glyphs[addedUnicode]).toBeDefined();

      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.glyphs[addedUnicode]).toBeUndefined();

      act(() => {
        h.ctx.handleRedo();
      });
      expect(h.ctx.project.glyphs[addedUnicode]?.contours[0].nodes[0].x).toBe(100);

      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.glyphs[addedUnicode]).toBeUndefined();
    } finally {
      h.unmount();
    }
  });

  it('L7: Undo restores the contours but keeps the current lock state', () => {
    const lockedProject = () => {
      const p = makeProject();
      p.glyphs[0x3042] = { ...p.glyphs[0x3042], locked: true };
      return p;
    };
    const h = mount(lockedProject);
    try {
      expect(h.ctx.project.glyphs[0x3042].locked).toBe(true);
      act(() => {
        h.ctx.commitHistory();
      });
      setGlyphContours(h.ctx, 0x3042, 200);
      // Unlock after the edit: Undo must not lock the glyph again.
      act(() => {
        h.ctx.setProject((prev) => ({
          ...prev,
          glyphs: {
            ...prev.glyphs,
            [0x3042]: { ...prev.glyphs[0x3042], locked: false },
          },
          updatedAt: Date.now(),
        }));
      });
      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.glyphs[0x3042].contours[0].nodes[0].x).toBe(100);
      expect(h.ctx.project.glyphs[0x3042].locked).toBe(false);
      act(() => {
        h.ctx.handleRedo();
      });
      expect(h.ctx.project.glyphs[0x3042].contours[0].nodes[0].x).toBe(200);
      expect(h.ctx.project.glyphs[0x3042].locked).toBe(false);
    } finally {
      h.unmount();
    }
  });

  it('M9: a pixel font settings change is undone and redone through the project history', () => {
    const h = mount();
    try {
      expect(h.ctx.project.pixelFontSettings).toBeUndefined();
      act(() => {
        h.ctx.commitProjectHistory();
      });
      act(() => {
        h.ctx.setProject((prev) => ({
          ...prev,
          pixelFontSettings: {
            isPixelFontProject: true,
            defaultWidth: 16,
            defaultHeight: 16,
            dotShape: 'round',
            mergeContours: false,
          },
          updatedAt: Date.now(),
        }));
      });
      expect(h.ctx.project.pixelFontSettings?.dotShape).toBe('round');
      act(() => {
        h.ctx.handleUndo();
      });
      expect(h.ctx.project.pixelFontSettings).toBeUndefined();
      act(() => {
        h.ctx.handleRedo();
      });
      expect(h.ctx.project.pixelFontSettings?.dotShape).toBe('round');
      expect(h.ctx.project.pixelFontSettings?.mergeContours).toBe(false);
    } finally {
      h.unmount();
    }
  });
});
