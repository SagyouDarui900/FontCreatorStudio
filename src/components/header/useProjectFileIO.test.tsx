// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { useProjectFileIO } from './useProjectFileIO';
import { createLocalSnapshot, exportProjectJsonFile } from '../../utils/storageManager';
import { FontProject } from '../../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../utils/storageManager', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/storageManager')>();
  return {
    ...actual,
    exportProjectJsonFile: vi.fn(),
    createLocalSnapshot: vi.fn(),
  };
});

const mockedExportProjectJsonFile = vi.mocked(exportProjectJsonFile);
const mockedCreateLocalSnapshot = vi.mocked(createLocalSnapshot);

function makeProject(): FontProject {
  return {
    id: 'proj-io-test',
    name: 'IOTest',
    metadata: {
      familyName: 'IOTest',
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
      0x3042: {
        unicode: 0x3042,
        char: 'あ',
        name: 'uni3042',
        advanceWidth: 1000,
        lsb: 200,
        contours: [
          {
            id: 'c-test',
            closed: true,
            nodes: [{ id: 'n1', x: 100, y: 100, type: 'corner' }],
          },
        ],
      },
    },
    createdAt: 1000,
    updatedAt: 1000,
  };
}

function renderHook(
  project: FontProject,
  options?: { onUpmScaled?: (oldUpm: number, newUpm: number) => void }
) {
  let currentProj = project;
  const setProject = vi.fn((updater: React.SetStateAction<FontProject>) => {
    currentProj = typeof updater === 'function' ? updater(currentProj) : updater;
  });
  const onShowToast = vi.fn();
  const onProjectReplaced = vi.fn();
  const onUpmScaled = options?.onUpmScaled ?? vi.fn();
  let api!: ReturnType<typeof useProjectFileIO>;

  function Harness() {
    api = useProjectFileIO({
      project: currentProj,
      setProject,
      onProjectReplaced,
      onUpmScaled,
      onShowToast,
    });
    return null;
  }

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<Harness />);
  });
  return {
    get api() {
      return api;
    },
    get currentProj() {
      return currentProj;
    },
    rerender: (nextProj: FontProject) => {
      currentProj = nextProj;
      act(() => {
        root.render(<Harness />);
      });
    },
    setProject,
    onShowToast,
    onProjectReplaced,
    onUpmScaled,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('useProjectFileIO backup-and-reset', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedExportProjectJsonFile.mockReturnValue({
      success: true,
      filename: '2026-11-24-IOTest.fontproj.json',
      sizeBytes: 10,
    });
    mockedCreateLocalSnapshot.mockReturnValue({ success: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('handleSaveProjectJson returns true on success and false when the export fails', () => {
    const h = renderHook(makeProject());

    let ok: boolean;
    act(() => {
      ok = h.api.handleSaveProjectJson();
    });
    expect(ok!).toBe(true);
    expect(h.onShowToast).toHaveBeenCalledWith(expect.stringContaining('保存しました'), 'success');

    mockedExportProjectJsonFile.mockReturnValue({ success: false, filename: '', sizeBytes: 0 });
    act(() => {
      ok = h.api.handleSaveProjectJson();
    });
    expect(ok!).toBe(false);
    expect(h.onShowToast).toHaveBeenCalledWith('プロジェクトの保存に失敗しました', 'error');
    h.unmount();
  });

  it('handleSaveProjectJson returns false when the export throws', () => {
    const h = renderHook(makeProject());
    mockedExportProjectJsonFile.mockImplementation(() => {
      throw new Error('disk full');
    });

    let ok: boolean;
    act(() => {
      ok = h.api.handleSaveProjectJson();
    });
    expect(ok!).toBe(false);
    expect(h.onShowToast).toHaveBeenCalledWith('プロジェクトの保存に失敗しました', 'error');
    h.unmount();
  });

  it('handleBackupAndResetProject aborts the reset when the JSON backup fails', () => {
    const h = renderHook(makeProject());
    mockedExportProjectJsonFile.mockReturnValue({ success: false, filename: '', sizeBytes: 0 });

    let ok: boolean;
    act(() => {
      ok = h.api.handleBackupAndResetProject('新しいフォント');
    });
    expect(ok!).toBe(false);
    // No snapshot attempt and, above all, no reset of the current project.
    expect(mockedCreateLocalSnapshot).not.toHaveBeenCalled();
    expect(h.setProject).not.toHaveBeenCalled();
    expect(h.onProjectReplaced).not.toHaveBeenCalled();
    expect(h.currentProj.id).toBe('proj-io-test');
    h.unmount();
  });

  it('handleBackupAndResetProject aborts the reset when the pre-reset snapshot fails', () => {
    const h = renderHook(makeProject());
    mockedCreateLocalSnapshot.mockReturnValue({
      success: false,
      error: 'スナップショットの作成に失敗しました。',
    });

    let ok: boolean;
    act(() => {
      ok = h.api.handleBackupAndResetProject('新しいフォント');
    });
    expect(ok!).toBe(false);
    expect(mockedExportProjectJsonFile).toHaveBeenCalledTimes(1);
    expect(h.setProject).not.toHaveBeenCalled();
    expect(h.onProjectReplaced).not.toHaveBeenCalled();
    expect(h.currentProj.id).toBe('proj-io-test');
    h.unmount();
  });

  it('handleBackupAndResetProject snapshots the current project, then resets with the given name', () => {
    const project = makeProject();
    const h = renderHook(project);

    let ok: boolean;
    act(() => {
      ok = h.api.handleBackupAndResetProject('新しいフォント');
    });
    expect(ok!).toBe(true);
    expect(mockedCreateLocalSnapshot).toHaveBeenCalledWith(
      project,
      'manual',
      expect.stringContaining('新規リセット前のバックアップ')
    );
    // Snapshot happens before the reset replaces the project.
    expect(
      mockedCreateLocalSnapshot.mock.invocationCallOrder[0]
    ).toBeLessThan(h.setProject.mock.invocationCallOrder[0]);
    expect(h.setProject).toHaveBeenCalledTimes(1);
    expect(h.onProjectReplaced).toHaveBeenCalledTimes(1);
    expect(h.currentProj.name).toBe('新しいフォント');
    expect(h.currentProj.metadata.familyName).toBe('新しいフォント');
    expect(h.currentProj.id).not.toBe('proj-io-test');
    h.unmount();
  });

  it('queues pendingProjectLoad on JSON upload, backs up before applying, and aborts if JSON backup fails', async () => {
    const project = makeProject();
    const h = renderHook(project);

    const loadedJson = JSON.stringify({
      ...makeProject(),
      id: 'proj-loaded',
      name: 'LoadedFont',
      metadata: {
        ...makeProject().metadata,
        familyName: 'LoadedFont',
      },
    });

    class MockFileReader {
      onload: ((ev: { target: { result: string } }) => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      readAsText() {
        this.onload?.({ target: { result: loadedJson } });
      }
    }
    vi.stubGlobal('FileReader', MockFileReader as unknown as typeof FileReader);

    const fakeEvent = {
      target: {
        files: [{ name: 'LoadedFont.fontproj.json' }],
        value: 'fakepath',
      },
    } as unknown as React.ChangeEvent<HTMLInputElement>;

    act(() => {
      h.api.handleLoadProjectJson(fakeEvent);
    });

    // Does not overwrite immediately; exposes pending summary for confirmation dialog
    expect(h.api.pendingProjectLoad).not.toBeNull();
    expect(h.api.pendingProjectLoad?.loadedName).toBe('LoadedFont');
    expect(h.setProject).not.toHaveBeenCalled();

    // Backup-first aborts when JSON export fails
    mockedExportProjectJsonFile.mockReturnValueOnce({ success: false, filename: '', sizeBytes: 0 });
    let applied = true;
    act(() => {
      applied = h.api.applyPendingProjectLoad(true);
    });
    expect(applied).toBe(false);
    expect(h.setProject).not.toHaveBeenCalled();
    expect(h.api.pendingProjectLoad).not.toBeNull();

    // Confirming load creates auto snapshot and replaces project
    act(() => {
      applied = h.api.applyPendingProjectLoad(false);
    });
    expect(applied).toBe(true);
    expect(mockedCreateLocalSnapshot).toHaveBeenCalledWith(
      project,
      'auto',
      expect.stringContaining('セーブ読込前の自動バックアップ')
    );
    expect(h.currentProj.id).toBe('proj-loaded');
    expect(h.onProjectReplaced).toHaveBeenCalledTimes(1);
    expect(h.api.pendingProjectLoad).toBeNull();

    vi.unstubAllGlobals();
    h.unmount();
  });

  it('resets newProjectName when opening New Project modal and auto-snapshots before non-backup reset', () => {
    const project = makeProject();
    const h = renderHook(project);

    act(() => {
      h.api.setNewProjectName('途中まで入力した名前');
    });
    expect(h.api.newProjectName).toBe('途中まで入力した名前');

    act(() => {
      h.api.setIsConfirmingNew(true);
    });
    expect(h.api.newProjectName).toBe('新規手書きフォント');

    act(() => {
      h.api.handleNewProjectWithCustomName('クリーンフォント');
    });
    expect(mockedCreateLocalSnapshot).toHaveBeenCalledWith(
      project,
      'auto',
      expect.stringContaining('新規リセット前の自動バックアップ')
    );
    expect(h.currentProj.metadata.familyName).toBe('クリーンフォント');
    h.unmount();
  });

  it('links a local file on open, commits link on applyPendingProjectLoad, writes directly, and unlinks cleanly', async () => {
    const project = makeProject();
    const h = renderHook(project);

    const writeMock = vi.fn().mockResolvedValue(undefined);
    const closeMock = vi.fn().mockResolvedValue(undefined);
    const mockHandle = {
      name: 'SyncedFont.fontproj.json',
      queryPermission: vi.fn().mockResolvedValue('granted'),
      requestPermission: vi.fn().mockResolvedValue('granted'),
      getFile: vi.fn().mockResolvedValue({
        text: vi.fn().mockResolvedValue(
          JSON.stringify({
            ...makeProject(),
            id: 'proj-synced',
            name: 'SyncedFont',
            metadata: { ...makeProject().metadata, familyName: 'SyncedFont' },
          })
        ),
      }),
      createWritable: vi.fn().mockResolvedValue({
        write: writeMock,
        close: closeMock,
      }),
    };

    vi.stubGlobal('showOpenFilePicker', vi.fn().mockResolvedValue([mockHandle]));
    vi.stubGlobal('showSaveFilePicker', vi.fn().mockResolvedValue(mockHandle));

    let opened = false;
    await act(async () => {
      opened = await h.api.handleOpenLinkedLocalFile();
    });
    expect(opened).toBe(true);
    expect(h.api.linkedLocalFileName).toBeNull(); // not linked until user confirms pending load

    // Cancel discards pending link
    act(() => {
      h.api.cancelPendingProjectLoad();
    });
    expect(h.api.linkedLocalFileName).toBeNull();

    // Open again and apply load
    await act(async () => {
      opened = await h.api.handleOpenLinkedLocalFile();
    });
    expect(opened).toBe(true);
    act(() => {
      h.api.applyPendingProjectLoad(false);
    });
    expect(h.api.linkedLocalFileName).toBe('SyncedFont.fontproj.json');
    expect(h.currentProj.id).toBe('proj-synced');

    // Direct local save overwrites linked handle without calling showSaveFilePicker
    let saved = false;
    await act(async () => {
      saved = await h.api.handleSaveToLocalFile(false);
    });
    expect(saved).toBe(true);
    expect(mockHandle.createWritable).toHaveBeenCalledTimes(1);
    expect(writeMock).toHaveBeenCalledTimes(1);
    expect(closeMock).toHaveBeenCalledTimes(1);

    // Unlink clears handle
    act(() => {
      h.api.handleUnlinkLocalFile();
    });
    expect(h.api.linkedLocalFileName).toBeNull();

    // Fallback when showSaveFilePicker is unavailable delegates to exportProjectJsonFile
    vi.stubGlobal('showSaveFilePicker', undefined);
    await act(async () => {
      saved = await h.api.handleSaveToLocalFile(false);
    });
    expect(saved).toBe(true);
    expect(mockedExportProjectJsonFile).toHaveBeenCalled();

    vi.unstubAllGlobals();
    h.unmount();
  });

  it('applyPendingFontImport proceeds cleanly with IndexedDB fallback and info toast when createLocalSnapshot hits quota', async () => {
    const project = makeProject();
    const h = renderHook(project);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const fontIo = await import('../../utils/font/io');
    vi.spyOn(fontIo, 'loadFontFromFile').mockResolvedValue({
      metadata: { familyName: 'ImportedCJK' },
      glyphs: {
        0x3042: {
          unicode: 0x3042,
          char: 'あ',
          name: 'uni3042',
          advanceWidth: 1000,
          lsb: 100,
          contours: [],
        },
        0x3044: {
          unicode: 0x3044,
          char: 'い',
          name: 'uni3044',
          advanceWidth: 1000,
          lsb: 100,
          contours: [],
        },
      },
      report: {
        noUnicodeGlyphs: 0,
        noUnicodeGlyphNames: [],
        duplicateUnicodes: 0,
        duplicateUnicodeLabels: [],
        kerningPairsImported: 0,
        kerningPairsSkipped: 0,
        kerningTablesPresent: false,
        verticalSubstitutionsImported: 0,
        ligaturesImported: 0,
        internalGlyphsImported: 0,
      },
    });

    mockedCreateLocalSnapshot.mockReturnValue({
      success: false,
      isQuotaExceeded: true,
      error: 'ブラウザの容量上限に達したため保存できませんでした。',
    });

    const fakeFontEvent = {
      target: {
        files: [{ name: 'ImportedCJK.ttf' }],
        value: 'fakepath',
      },
    } as unknown as React.ChangeEvent<HTMLInputElement>;

    await act(async () => {
      await h.api.handleImportTtf(fakeFontEvent);
    });

    expect(h.api.pendingFontImport).not.toBeNull();

    act(() => {
      h.api.applyPendingFontImport('overwrite');
    });

    expect(mockedCreateLocalSnapshot).toHaveBeenCalledWith(
      project,
      'auto',
      expect.stringContaining('フォント読込前の自動バックアップ')
    );
    expect(errorSpy).not.toHaveBeenCalled();
    expect(h.currentProj.metadata.familyName).toBe('ImportedCJK');
    expect(Object.keys(h.currentProj.glyphs)).toHaveLength(2);
    expect(h.onShowToast).toHaveBeenCalledWith(
      expect.stringContaining('インポートしました'),
      'success'
    );
    expect(h.onShowToast).toHaveBeenCalledWith(
      expect.stringContaining('ブラウザ容量上限のため読込前のローカルスナップショットは省略されました'),
      'info'
    );
    expect(h.api.pendingFontImport).toBeNull();

    h.unmount();
  });

  it('writes the latest project snapshot after awaiting showSaveFilePicker and serializes concurrent writes', async () => {
    vi.useFakeTimers();
    try {
      const initialProj = { ...makeProject(), name: 'BeforePick', updatedAt: 1000 };
      const h = renderHook(initialProj);

      let resolvePicker!: (handle: unknown) => void;
      const pickerPromise = new Promise((resolve) => {
        resolvePicker = resolve;
      });

      const writtenPayloads: string[] = [];
      let inFlightWrites = 0;
      let maxConcurrentWrites = 0;
      let resolveFirstWrite!: () => void;
      let writeCallIndex = 0;

      const mockHandle = {
        name: 'RaceTest.fontproj.json',
        queryPermission: vi.fn().mockResolvedValue('granted'),
        requestPermission: vi.fn().mockResolvedValue('granted'),
        createWritable: vi.fn().mockImplementation(async () => {
          inFlightWrites += 1;
          maxConcurrentWrites = Math.max(maxConcurrentWrites, inFlightWrites);
          const idx = writeCallIndex++;
          return {
            write: vi.fn().mockImplementation(async (data: string) => {
              writtenPayloads.push(data);
              if (idx === 1) {
                await new Promise<void>((res) => {
                  resolveFirstWrite = res;
                });
              }
            }),
            close: vi.fn().mockImplementation(async () => {
              inFlightWrites -= 1;
            }),
          };
        }),
      };

      vi.stubGlobal('showSaveFilePicker', vi.fn().mockReturnValue(pickerPromise));

      let savePromise!: Promise<boolean>;
      act(() => {
        savePromise = h.api.handleSaveToLocalFile(false);
      });

      // Project updates while file picker is open
      const updatedDuringPick = { ...initialProj, name: 'AfterPick', updatedAt: 2000 };
      h.rerender(updatedDuringPick);

      await act(async () => {
        resolvePicker(mockHandle);
        await savePromise;
      });

      expect(writtenPayloads).toHaveLength(1);
      expect(JSON.parse(writtenPayloads[0]).name).toBe('AfterPick');

      // Enable auto-sync and trigger debounced auto-save alongside a manual save
      act(() => {
        h.api.setLocalFileAutoSync(true);
      });
      h.rerender({ ...updatedDuringPick, name: 'AutoSyncEdit', updatedAt: 3000 });

      await act(async () => {
        vi.advanceTimersByTime(1500);
        await Promise.resolve();
      });
      expect(mockHandle.createWritable).toHaveBeenCalledTimes(2);
      expect(inFlightWrites).toBe(1);

      // Trigger manual save while auto-sync write is still in flight; it must queue behind it
      h.rerender({ ...updatedDuringPick, name: 'ManualQueuedEdit', updatedAt: 4000 });
      let queuedSavePromise!: Promise<boolean>;
      act(() => {
        queuedSavePromise = h.api.handleSaveToLocalFile(false);
      });
      await Promise.resolve();
      expect(mockHandle.createWritable).toHaveBeenCalledTimes(2);

      // Release first in-flight write so queued manual save proceeds
      resolveFirstWrite();
      await act(async () => {
        await queuedSavePromise;
      });

      expect(maxConcurrentWrites).toBe(1);
      expect(mockHandle.createWritable).toHaveBeenCalledTimes(3);
      expect(JSON.parse(writtenPayloads[2]).name).toBe('ManualQueuedEdit');

      vi.unstubAllGlobals();
      h.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('ignores completion of an in-flight local save after handleUnlinkLocalFile is called', async () => {
    const project = makeProject();
    const h = renderHook(project);

    let resolvePicker!: (handle: unknown) => void;
    const pickerPromise = new Promise((resolve) => {
      resolvePicker = resolve;
    });

    const mockHandle = {
      name: 'UnlinkedMidFlight.fontproj.json',
      queryPermission: vi.fn().mockResolvedValue('granted'),
      requestPermission: vi.fn().mockResolvedValue('granted'),
      createWritable: vi.fn().mockResolvedValue({
        write: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
      }),
    };

    vi.stubGlobal('showSaveFilePicker', vi.fn().mockReturnValue(pickerPromise));

    let savePromise!: Promise<boolean>;
    act(() => {
      savePromise = h.api.handleSaveToLocalFile(false);
    });

    // User unlinks while picker / save is still pending
    act(() => {
      h.api.handleUnlinkLocalFile();
    });

    let saved = true;
    await act(async () => {
      resolvePicker(mockHandle);
      saved = await savePromise;
    });

    expect(saved).toBe(false);
    expect(mockHandle.createWritable).not.toHaveBeenCalled();
    expect(h.api.linkedLocalFileName).toBeNull();
    expect(h.api.lastLocalSyncedAt).toBeNull();
    expect(h.onShowToast).not.toHaveBeenCalledWith(expect.stringContaining('直接保存しました'), 'success');

    vi.unstubAllGlobals();
    h.unmount();
  });

  it('protects locked IVS variants during overwrite font import and dedupes kerning keys by canonical glyph pair', async () => {
    const project: FontProject = {
      ...makeProject(),
      ivsVariants: {
        '9089_E0100': {
          id: '9089_E0100',
          baseUnicode: 0x9089,
          selectorCode: 0xe0100,
          glyph: {
            unicode: 0x9089,
            char: '邊',
            name: 'u9089_E0100',
            advanceWidth: 1000,
            lsb: 40,
            locked: true,
            contours: [{ id: 'locked-c', closed: true, nodes: [{ id: 'ln1', x: 11, y: 22, type: 'corner' }] }],
          },
        },
        '9089_E0101': {
          id: '9089_E0101',
          baseUnicode: 0x9089,
          selectorCode: 0xe0101,
          glyph: {
            unicode: 0x9089,
            char: '邊',
            name: 'u9089_E0101',
            advanceWidth: 1000,
            lsb: 40,
            locked: false,
            contours: [],
          },
        },
      },
      kerning: {
        AV: -40,
      },
    };
    const h = renderHook(project);

    const fontIo = await import('../../utils/font/io');
    vi.spyOn(fontIo, 'loadFontFromFile').mockResolvedValue({
      metadata: { familyName: 'MergeFont', unitsPerEm: 1000 },
      glyphs: {
        0x3044: {
          unicode: 0x3044,
          char: 'い',
          name: 'uni3044',
          advanceWidth: 1000,
          lsb: 50,
          contours: [],
        },
      },
      ivsVariants: {
        '9089_E0100': {
          id: '9089_E0100',
          baseUnicode: 0x9089,
          selectorCode: 0xe0100,
          glyph: {
            unicode: 0x9089,
            char: '邊',
            name: 'u9089_E0100',
            advanceWidth: 900,
            lsb: 10,
            contours: [],
          },
        },
        '9089_E0101': {
          id: '9089_E0101',
          baseUnicode: 0x9089,
          selectorCode: 0xe0101,
          glyph: {
            unicode: 0x9089,
            char: '邊',
            name: 'u9089_E0101',
            advanceWidth: 900,
            lsb: 10,
            contours: [{ id: 'new-c', closed: true, nodes: [{ id: 'nn1', x: 5, y: 5, type: 'corner' }] }],
          },
        },
      },
      kerning: {
        '65_86': -80,
        '65_87': -25,
      },
      report: {
        noUnicodeGlyphs: 0,
        noUnicodeGlyphNames: [],
        duplicateUnicodes: 0,
        duplicateUnicodeLabels: [],
        kerningPairsImported: 2,
        kerningPairsSkipped: 0,
        kerningTablesPresent: true,
        verticalSubstitutionsImported: 0,
        ligaturesImported: 0,
        internalGlyphsImported: 0,
      },
    });

    const fakeFontEvent = {
      target: { files: [{ name: 'MergeFont.ttf' }], value: 'fakepath' },
    } as unknown as React.ChangeEvent<HTMLInputElement>;

    await act(async () => {
      await h.api.handleImportTtf(fakeFontEvent);
    });

    // Test addOnly: '65_86' aliases existing 'AV', so only '65_87' is added
    act(() => {
      h.api.applyPendingFontImport('addOnly');
    });
    expect(h.currentProj.kerning).toEqual({ AV: -40, '65_87': -25 });
    expect(h.currentProj.ivsVariants?.['9089_E0100']?.glyph.advanceWidth).toBe(1000);

    // Re-import and test overwrite: locked IVS stays intact, unlocked IVS updates, stale 'AV' replaced by '65_86'
    await act(async () => {
      await h.api.handleImportTtf(fakeFontEvent);
    });
    act(() => {
      h.api.applyPendingFontImport('overwrite');
    });
    expect(h.currentProj.ivsVariants?.['9089_E0100']?.glyph.advanceWidth).toBe(1000);
    expect(h.currentProj.ivsVariants?.['9089_E0101']?.glyph.advanceWidth).toBe(900);
    expect(h.currentProj.kerning).toEqual({ '65_86': -80, '65_87': -25 });
    expect(h.onShowToast).toHaveBeenCalledWith(
      expect.stringContaining('ロック保護によりIVS異体字 1件をスキップ'),
      'success'
    );

    h.unmount();
  });

  it('calls onUpmScaled when an empty project imports a font with a different UPM', async () => {
    const emptyProj: FontProject = {
      ...makeProject(),
      glyphs: {},
      metadata: { ...makeProject().metadata, unitsPerEm: 1000 },
    };
    const onUpmScaled = vi.fn();
    const h = renderHook(emptyProj, { onUpmScaled });

    const fontIo = await import('../../utils/font/io');
    vi.spyOn(fontIo, 'loadFontFromFile').mockResolvedValue({
      metadata: { familyName: 'Upm2048Font', unitsPerEm: 2048 },
      glyphs: {
        0x3042: {
          unicode: 0x3042,
          char: 'あ',
          name: 'uni3042',
          advanceWidth: 2048,
          lsb: 100,
          contours: [],
        },
      },
      report: {
        noUnicodeGlyphs: 0,
        noUnicodeGlyphNames: [],
        duplicateUnicodes: 0,
        duplicateUnicodeLabels: [],
        kerningPairsImported: 0,
        kerningPairsSkipped: 0,
        kerningTablesPresent: false,
        verticalSubstitutionsImported: 0,
        ligaturesImported: 0,
        internalGlyphsImported: 0,
      },
    });

    await act(async () => {
      await h.api.handleImportTtf({
        target: { files: [{ name: 'Upm2048Font.ttf' }], value: 'fakepath' },
      } as unknown as React.ChangeEvent<HTMLInputElement>);
    });

    expect(onUpmScaled).toHaveBeenCalledWith(1000, 2048);
    expect(h.currentProj.metadata.unitsPerEm).toBe(2048);
    h.unmount();
  });

  it('ignores stale async font import and FileReader results after project reset', async () => {
    const h = renderHook(makeProject());
    let resolveLoad!: (val: Awaited<ReturnType<typeof fontIo.loadFontFromFile>>) => void;
    const fontIo = await import('../../utils/font/io');
    vi.spyOn(fontIo, 'loadFontFromFile').mockReturnValue(
      new Promise((res) => {
        resolveLoad = res;
      })
    );

    const importPromise = h.api.handleImportTtf({
      target: { files: [{ name: 'SlowFont.ttf' }], value: 'fakepath' },
    } as unknown as React.ChangeEvent<HTMLInputElement>);

    // Reset project before async import finishes
    act(() => {
      h.api.handleNewProjectWithCustomName('ResetProject');
    });

    await act(async () => {
      resolveLoad({
        metadata: { familyName: 'SlowFont' },
        glyphs: {},
        report: {
          noUnicodeGlyphs: 0,
          noUnicodeGlyphNames: [],
          duplicateUnicodes: 0,
          duplicateUnicodeLabels: [],
          kerningPairsImported: 0,
          kerningPairsSkipped: 0,
          kerningTablesPresent: false,
          verticalSubstitutionsImported: 0,
          ligaturesImported: 0,
          internalGlyphsImported: 0,
        },
      });
      await importPromise;
    });
    expect(h.api.pendingFontImport).toBeNull();

    // Delayed FileReader onload after project reset must also be ignored
    const savedReader: {
      onload: ((ev: { target: { result: string } }) => void) | null;
      onerror: (() => void) | null;
      onabort: (() => void) | null;
      readAsText: () => void;
    } = {
      onload: null,
      onerror: null,
      onabort: null,
      readAsText: () => {},
    };
    vi.stubGlobal(
      'FileReader',
      vi.fn(function () {
        return savedReader;
      }) as unknown as typeof FileReader
    );

    act(() => {
      h.api.handleLoadProjectJson({
        target: { files: [{ name: 'Slow.fontproj.json' }], value: 'fakepath' },
      } as unknown as React.ChangeEvent<HTMLInputElement>);
    });
    act(() => {
      h.api.handleNewProjectWithCustomName('NewerProject');
    });
    act(() => {
      savedReader.onload?.({ target: { result: JSON.stringify(makeProject()) } });
    });
    expect(h.api.pendingProjectLoad).toBeNull();

    vi.unstubAllGlobals();
    h.unmount();
  });

  it('does not loop auto-sync writes when project.updatedAt is undefined', async () => {
    vi.useFakeTimers();
    try {
      const noTimestampProj = { ...makeProject(), updatedAt: undefined } as unknown as FontProject;
      const h = renderHook(noTimestampProj);
      const mockHandle = {
        name: 'NoUpdatedAt.fontproj.json',
        queryPermission: vi.fn().mockResolvedValue('granted'),
        requestPermission: vi.fn().mockResolvedValue('granted'),
        createWritable: vi.fn().mockResolvedValue({
          write: vi.fn().mockResolvedValue(undefined),
          close: vi.fn().mockResolvedValue(undefined),
        }),
      };
      vi.stubGlobal('showSaveFilePicker', vi.fn().mockResolvedValue(mockHandle));

      await act(async () => {
        await h.api.handleSaveToLocalFile(false);
      });
      expect(mockHandle.createWritable).toHaveBeenCalledTimes(1);

      act(() => {
        h.api.setLocalFileAutoSync(true);
      });
      await act(async () => {
        vi.advanceTimersByTime(1600);
        await Promise.resolve();
      });
      expect(mockHandle.createWritable).toHaveBeenCalledTimes(1);

      vi.unstubAllGlobals();
      h.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});


