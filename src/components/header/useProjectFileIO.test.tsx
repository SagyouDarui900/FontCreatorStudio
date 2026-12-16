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

function renderHook(project: FontProject) {
  let currentProj = project;
  const setProject = vi.fn((updater: React.SetStateAction<FontProject>) => {
    currentProj = typeof updater === 'function' ? updater(currentProj) : updater;
  });
  const onShowToast = vi.fn();
  const onProjectReplaced = vi.fn();
  let api!: ReturnType<typeof useProjectFileIO>;

  function Harness() {
    api = useProjectFileIO({
      project: currentProj,
      setProject,
      onProjectReplaced,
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
    setProject,
    onShowToast,
    onProjectReplaced,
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
});


