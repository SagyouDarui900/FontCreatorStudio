// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FontProject } from '../types';
import {
  ensureReadWritePermission,
  isFileSystemAccessSupported,
  isLocalOpenPickerSupported,
  LocalFileSyncHandle,
  pickLocalProjectOpenFile,
  pickLocalProjectSaveFile,
  writeProjectToLocalFile,
} from './localFileSync';

function makeProject(): FontProject {
  return {
    id: 'local-sync-test',
    name: 'LocalSyncFont',
    metadata: {
      familyName: 'LocalSyncFont',
      styleName: 'Regular',
      designer: 'Tester',
      copyright: 'Copyright 2026',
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
    glyphs: {},
    createdAt: 1000,
    updatedAt: 1000,
  };
}

afterEach(() => {
  delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker;
  delete (window as unknown as { showOpenFilePicker?: unknown }).showOpenFilePicker;
  vi.restoreAllMocks();
});

describe('localFileSync', () => {
  it('detects File System Access API availability accurately', () => {
    expect(isFileSystemAccessSupported()).toBe(false);
    expect(isLocalOpenPickerSupported()).toBe(false);

    (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker = vi.fn();
    (window as unknown as { showOpenFilePicker?: unknown }).showOpenFilePicker = vi.fn();
    expect(isFileSystemAccessSupported()).toBe(true);
    expect(isLocalOpenPickerSupported()).toBe(true);
  });

  it('handles user cancellation (AbortError) gracefully in pickers', async () => {
    const abortErr = Object.assign(new Error('cancelled'), { name: 'AbortError' });
    (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker = vi
      .fn()
      .mockRejectedValue(abortErr);
    (window as unknown as { showOpenFilePicker?: unknown }).showOpenFilePicker = vi
      .fn()
      .mockRejectedValue(abortErr);

    const saveRes = await pickLocalProjectSaveFile(makeProject());
    expect(saveRes).toEqual({ cancelled: true });

    const openRes = await pickLocalProjectOpenFile();
    expect(openRes).toEqual({ cancelled: true });
  });

  it('reads open file content and writes project JSON directly to FileSystemFileHandle', async () => {
    const writeMock = vi.fn().mockResolvedValue(undefined);
    const closeMock = vi.fn().mockResolvedValue(undefined);
    const handle: LocalFileSyncHandle = {
      name: 'MyFont.fontproj.json',
      getFile: async () => ({
        name: 'MyFont.fontproj.json',
        text: async () => '{"id":"p1"}',
      } as unknown as File),
      createWritable: async () => ({
        write: writeMock,
        close: closeMock,
      }),
      queryPermission: vi.fn().mockResolvedValue('prompt'),
      requestPermission: vi.fn().mockResolvedValue('granted'),
    };

    (window as unknown as { showOpenFilePicker?: unknown }).showOpenFilePicker = vi
      .fn()
      .mockResolvedValue([handle]);

    const opened = await pickLocalProjectOpenFile();
    expect(opened.cancelled).toBeUndefined();
    if (!opened.cancelled) {
      expect(opened.name).toBe('MyFont.fontproj.json');
      expect(opened.rawText).toBe('{"id":"p1"}');
    }

    const writeRes = await writeProjectToLocalFile(handle, makeProject());
    expect(writeRes.ok).toBe(true);
    expect(writeRes.filename).toBe('MyFont.fontproj.json');
    expect(writeRes.sizeBytes).toBeGreaterThan(20);
    expect(writeMock).toHaveBeenCalledTimes(1);
    expect(closeMock).toHaveBeenCalledTimes(1);
  });

  it('returns an error result when write permission is denied', async () => {
    const handle: LocalFileSyncHandle = {
      name: 'Locked.fontproj.json',
      getFile: async () => new File([], 'Locked.fontproj.json'),
      createWritable: vi.fn(),
      queryPermission: vi.fn().mockResolvedValue('denied'),
      requestPermission: vi.fn().mockResolvedValue('denied'),
    };

    expect(await ensureReadWritePermission(handle)).toBe(false);
    const writeRes = await writeProjectToLocalFile(handle, makeProject());
    expect(writeRes.ok).toBe(false);
    expect(writeRes.error).toContain('書き込み権限');
  });
});
