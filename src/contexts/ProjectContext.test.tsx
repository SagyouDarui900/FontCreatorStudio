// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  ProjectProvider,
  useProjectContext,
  useProjectHistory,
  useProjectSelection,
} from './ProjectContext';
import { FontProject, GlyphData, PathContour } from '../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const exportGlyphJsonFileMock = vi.hoisted(() =>
  vi.fn(() => ({ success: true, filename: 'TestFont_あ_U+3042.glyph.json', sizeBytes: 10 }))
);

vi.mock('../utils/storageManager', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/storageManager')>();
  return {
    ...actual,
    exportGlyphJsonFile: exportGlyphJsonFileMock,
  };
});

function makeGlyph(unicode: number, char: string): GlyphData {
  return {
    unicode,
    char,
    name: `uni${unicode.toString(16).toUpperCase().padStart(4, '0')}`,
    advanceWidth: 1000,
    lsb: 50,
    contours: [],
  };
}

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
    glyphs: { [0x3042]: makeGlyph(0x3042, 'あ') },
    createdAt: 1000,
    updatedAt: 1000,
  };
}

function mount(saveToIndexedDb: () => Promise<boolean>, project: FontProject = makeProject()) {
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
    const [projectState, setProject] = React.useState<FontProject>(project);
    const projectRef = React.useRef(projectState);
    projectRef.current = projectState;
    return (
      <ProjectProvider
        project={projectState}
        setProject={setProject}
        projectRef={projectRef}
        saveProjectToIndexedDbWhenIdle={saveToIndexedDb}
        showToast={(msg) => {
          toasts.push(msg);
        }}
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

describe('quick save no longer downloads a glyph JSON (M2)', () => {
  beforeEach(() => {
    exportGlyphJsonFileMock.mockClear();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('Ctrl+S handler saves to the browser and does not download a JSON file', async () => {
    const saveToIndexedDb = vi.fn(async () => true);
    const h = mount(saveToIndexedDb);
    try {
      await act(async () => {
        h.ctx.handleQuickSaveCurrentGlyph();
        await vi.waitFor(() => {
          expect(h.toasts.length).toBe(1);
        });
      });

      expect(exportGlyphJsonFileMock).not.toHaveBeenCalled();
      expect(saveToIndexedDb).toHaveBeenCalledTimes(1);
      const stored = window.localStorage.getItem('font_editor_project_data_v2');
      expect(stored).not.toBeNull();
      expect(JSON.parse(stored as string).id).toBe('proj-1');
      expect(h.toasts[0]).toContain('ブラウザに即時永続化しました');
    } finally {
      h.unmount();
    }
  });

  it('quick save reports a failure when neither browser destination works', async () => {
    const saveToIndexedDb = vi.fn(async () => false);
    const h = mount(saveToIndexedDb);
    // Spy on the prototype: jsdom's localStorage.setItem does not go
    // through a spy installed on the instance.
    const setItemSpy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('quota');
      });
    try {
      await act(async () => {
        h.ctx.handleQuickSaveCurrentGlyph();
        await vi.waitFor(() => {
          expect(h.toasts.length).toBe(1);
        });
      });

      expect(exportGlyphJsonFileMock).not.toHaveBeenCalled();
      expect(h.toasts[0]).toContain('保存できませんでした');
    } finally {
      setItemSpy.mockRestore();
      h.unmount();
    }
  });

  it('quick save reports a partial save when only LocalStorage succeeds (H5)', async () => {
    const saveToIndexedDb = vi.fn(async () => false);
    const h = mount(saveToIndexedDb);
    try {
      await act(async () => {
        h.ctx.handleQuickSaveCurrentGlyph();
        await vi.waitFor(() => {
          expect(h.toasts.length).toBe(1);
        });
      });

      expect(h.toasts[0]).toContain('IndexedDBへの保存は確認できていません');
      expect(h.toasts[0]).not.toContain('即時永続化しました');
    } finally {
      h.unmount();
    }
  });

  it('oversized quick save reports error (not LocalStorage saved) when IndexedDB fails', async () => {
    const oversizedProject = makeProject();
    const bigPixels = new Array(300 * 300).fill(0);
    for (let i = 0; i < 20; i++) {
      oversizedProject.glyphs[0x4e00 + i] = {
        ...makeGlyph(0x4e00 + i, '一'),
        pixelData: { width: 300, height: 300, data: bigPixels },
      };
    }

    const saveToIndexedDbFailed = vi.fn(async () => false);
    const hFail = mount(saveToIndexedDbFailed, oversizedProject);
    try {
      await act(async () => {
        hFail.ctx.handleQuickSaveCurrentGlyph();
        await vi.waitFor(() => {
          expect(hFail.toasts.length).toBe(1);
        });
      });

      expect(hFail.toasts[0]).toContain('ブラウザに保存できませんでした');
      expect(hFail.toasts[0]).not.toContain('LocalStorageに保存しました');
    } finally {
      hFail.unmount();
    }

    const saveToIndexedDbOk = vi.fn(async () => true);
    const hOk = mount(saveToIndexedDbOk, oversizedProject);
    try {
      await act(async () => {
        hOk.ctx.handleQuickSaveCurrentGlyph();
        await vi.waitFor(() => {
          expect(hOk.toasts.length).toBe(1);
        });
      });

      expect(hOk.toasts[0]).toContain('IndexedDBに永続化しました');
    } finally {
      hOk.unmount();
    }
  });

  it('the separate glyph JSON export still downloads the file', () => {
    const h = mount(async () => true);
    try {
      act(() => {
        h.ctx.handleExportCurrentGlyphJson();
      });

      expect(exportGlyphJsonFileMock).toHaveBeenCalledTimes(1);
      const args = exportGlyphJsonFileMock.mock.calls[0] as unknown as [unknown, number, string];
      expect(args[1]).toBe(0x3042);
      expect(args[2]).toBe('あ');
      expect(h.toasts[0]).toContain('ダウンロードしました');
      expect(h.toasts[0]).toContain('TestFont_あ_U+3042.glyph.json');
    } finally {
      h.unmount();
    }
  });

  it('the separate glyph JSON export reports a download failure', () => {
    exportGlyphJsonFileMock.mockReturnValueOnce({ success: false, filename: '', sizeBytes: 0 });
    const h = mount(async () => true);
    try {
      act(() => {
        h.ctx.handleExportCurrentGlyphJson();
      });

      expect(exportGlyphJsonFileMock).toHaveBeenCalledTimes(1);
      expect(h.toasts[0]).toContain('ダウンロードに失敗しました');
    } finally {
      h.unmount();
    }
  });
});

describe('contours+lsb combined update uses one setProject and one history commit (low3)', () => {
  const rectContours: PathContour[] = [
    {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'c1-1', x: 120, y: 100, type: 'corner' },
        { id: 'c1-2', x: 620, y: 100, type: 'corner' },
        { id: 'c1-3', x: 620, y: 800, type: 'corner' },
        { id: 'c1-4', x: 120, y: 800, type: 'corner' },
      ],
    },
  ];

  /** Same mount as above, but counts how many times setProject is called. */
  function mountCounting() {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    let setProjectCalls = 0;
    let ctx!: ReturnType<typeof useProjectContext>;
    function Consumer() {
      ctx = useProjectContext();
      return null;
    }
    function Wrapper() {
      const [project, setProjectState] = React.useState<FontProject>(makeProject());
      const projectRef = React.useRef(project);
      projectRef.current = project;
      const setProject: React.Dispatch<React.SetStateAction<FontProject>> = (updater) => {
        setProjectCalls += 1;
        setProjectState(updater);
      };
      return (
        <ProjectProvider
          project={project}
          setProject={setProject}
          projectRef={projectRef}
          saveProjectToIndexedDbWhenIdle={async () => true}
          showToast={() => {}}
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
      get setProjectCalls() {
        return setProjectCalls;
      },
      unmount() {
        act(() => {
          root.unmount();
        });
        container.remove();
      },
    };
  }

  it('updates contours and lsb together in one setProject with one history commit', () => {
    const h = mountCounting();
    try {
      act(() => {
        h.ctx.handleUpdateContoursAndLsb(rectContours, 120);
      });

      expect(h.setProjectCalls).toBe(1);
      const glyph = h.ctx.project.glyphs[0x3042];
      expect(glyph.contours).toEqual(rectContours);
      expect(glyph.lsb).toBe(120);
      // One history commit: the previous glyph state is on the undo stack once.
      expect(h.ctx.undoStack).toHaveLength(1);
      expect(h.ctx.undoStack[0].contours).toEqual([]);
      expect(h.ctx.undoStack[0].lsb).toBe(50);
    } finally {
      h.unmount();
    }
  });

  it('reaches the same final glyph as the separate contours and lsb updates', () => {
    const combined = mountCounting();
    const separate = mountCounting();
    try {
      act(() => {
        combined.ctx.handleUpdateContoursAndLsb(rectContours, 120, { skipHistory: true });
      });
      act(() => {
        separate.ctx.handleUpdateContours(rectContours, { skipHistory: true });
      });
      act(() => {
        separate.ctx.handleUpdateLsb(120, { skipHistory: true });
      });

      expect(combined.setProjectCalls).toBe(1);
      expect(separate.setProjectCalls).toBe(2);
      expect(separate.ctx.project.glyphs[0x3042]).toEqual(
        combined.ctx.project.glyphs[0x3042]
      );
      // Both paths skipped history, so neither committed.
      expect(combined.ctx.undoStack).toHaveLength(0);
      expect(separate.ctx.undoStack).toHaveLength(0);
    } finally {
      combined.unmount();
      separate.unmount();
    }
  });
});

describe('setSelectedChar selects the glyph for the given char', () => {
  it('changes selectedUnicode, selectedChar and currentGlyph', () => {
    const h = mount(async () => true);
    try {
      expect(h.ctx.selectedChar).toBe('あ');
      expect(h.ctx.selectedUnicode).toBe(0x3042);

      act(() => {
        h.ctx.setSelectedChar('い');
      });

      expect(h.ctx.selectedUnicode).toBe(0x3044);
      expect(h.ctx.selectedChar).toBe('い');
      expect(h.ctx.currentGlyph.unicode).toBe(0x3044);
      expect(h.ctx.currentGlyph.char).toBe('い');

      act(() => {
        h.ctx.setSelectedChar('あ');
      });
      expect(h.ctx.selectedUnicode).toBe(0x3042);
      expect(h.ctx.selectedChar).toBe('あ');
      expect(h.ctx.currentGlyph).toBe(h.ctx.project.glyphs[0x3042]);
    } finally {
      h.unmount();
    }
  });

  it('does nothing for an empty string', () => {
    const h = mount(async () => true);
    try {
      act(() => {
        h.ctx.setSelectedChar('');
      });
      expect(h.ctx.selectedUnicode).toBe(0x3042);
      expect(h.ctx.selectedChar).toBe('あ');
    } finally {
      h.unmount();
    }
  });

  it('handles a character outside the BMP via its full code point', () => {
    const h = mount(async () => true);
    try {
      act(() => {
        h.ctx.setSelectedChar('𠀀');
      });
      expect(h.ctx.selectedUnicode).toBe(0x20000);
      expect(h.ctx.selectedChar).toBe('𠀀');
    } finally {
      h.unmount();
    }
  });

  it('clears an active IVS variant selection', () => {
    const project = makeProject();
    project.glyphs[0x8fbb] = makeGlyph(0x8fbb, '辻');
    project.ivsVariants = {
      '8FBB_E0101': {
        id: '8FBB_E0101',
        baseUnicode: 0x8fbb,
        selectorCode: 0xe0101,
        glyph: makeGlyph(0x8fbb, '辻'),
      },
    };
    const h = mount(async () => true, project);
    try {
      act(() => {
        h.ctx.handleSelectIvsVariant('8FBB_E0101');
      });
      expect(h.ctx.activeIvsKey).toBe('8FBB_E0101');
      expect(h.ctx.selectedChar).toBe('辻');

      act(() => {
        h.ctx.setSelectedChar('あ');
      });

      expect(h.ctx.activeIvsKey).toBeNull();
      expect(h.ctx.selectedUnicode).toBe(0x3042);
      expect(h.ctx.selectedChar).toBe('あ');
    } finally {
      h.unmount();
    }
  });
});

describe('ProjectSelection and ProjectHistory context slices', () => {
  it('keeps selection consumers stable across contour edits and syncs history state cleanly', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    let selectionRenders = 0;
    let latestSelection!: ReturnType<typeof useProjectSelection>;
    let latestHistory!: ReturnType<typeof useProjectHistory>;
    let latestFull!: ReturnType<typeof useProjectContext>;

    const SelectionReader = React.memo(function SelectionReader() {
      selectionRenders += 1;
      latestSelection = useProjectSelection();
      return null;
    });
    function HistoryReader() {
      latestHistory = useProjectHistory();
      return null;
    }
    function FullReader() {
      latestFull = useProjectContext();
      return null;
    }
    function Wrapper() {
      const [projectState, setProject] = React.useState<FontProject>(makeProject);
      const projectRef = React.useRef(projectState);
      projectRef.current = projectState;
      return (
        <ProjectProvider
          project={projectState}
          setProject={setProject}
          projectRef={projectRef}
          saveProjectToIndexedDbWhenIdle={async () => true}
          showToast={() => {}}
        >
          <SelectionReader />
          <HistoryReader />
          <FullReader />
        </ProjectProvider>
      );
    }

    try {
      act(() => {
        root.render(<Wrapper />);
      });
      const rendersBeforeEdit = selectionRenders;
      const contour: PathContour = {
        id: 'c1',
        closed: true,
        nodes: [{ id: 'n1', x: 100, y: 100, handleIn: null, handleOut: null, type: 'corner' }],
      };
      act(() => {
        latestFull.handleUpdateContours([contour]);
      });

      expect(selectionRenders).toBe(rendersBeforeEdit);
      expect(latestHistory.canUndo).toBe(true);
      expect(latestSelection.selectedUnicode).toBe(0x3042);

      act(() => {
        latestSelection.setSelectedUnicode(0x3044);
      });
      expect(latestSelection.selectedUnicode).toBe(0x3044);
      expect(latestSelection.selectedChar).toBe('い');
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });
});
