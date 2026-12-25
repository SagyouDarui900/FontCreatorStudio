import { FontProject } from '../types';
import { generateSaveFileName, setLastBackupTimestamp } from './storageManager';
import { MAX_PROJECT_JSON_FILE_BYTES } from './jsonSafety';

export interface LocalFileWritableStream {
  write: (data: string | Blob | ArrayBuffer | Uint8Array) => Promise<void>;
  close: () => Promise<void>;
  abort?: (reason?: unknown) => Promise<void>;
}

export interface LocalFileSyncHandle {
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<LocalFileWritableStream>;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

interface PickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{
      description?: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<LocalFileSyncHandle>;
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: Array<{
      description?: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<LocalFileSyncHandle[]>;
}

function isCrossOriginIframe(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isFileSystemAccessSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (isCrossOriginIframe()) return false;
  return typeof (window as PickerWindow).showSaveFilePicker === 'function';
}

export function isLocalOpenPickerSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (isCrossOriginIframe()) return false;
  return typeof (window as PickerWindow).showOpenFilePicker === 'function';
}

function isAbortError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'name' in err &&
      (err as { name?: unknown }).name === 'AbortError'
  );
}

export async function ensureReadWritePermission(handle: LocalFileSyncHandle): Promise<boolean> {
  try {
    if (typeof handle.queryPermission === 'function') {
      const current = await handle.queryPermission({ mode: 'readwrite' });
      if (current === 'granted') return true;
      if (current === 'denied') return false;
    }
    if (typeof handle.requestPermission === 'function') {
      const requested = await handle.requestPermission({ mode: 'readwrite' });
      return requested === 'granted';
    }
    return true;
  } catch {
    return false;
  }
}

export async function pickLocalProjectSaveFile(
  project: FontProject
): Promise<{ handle: LocalFileSyncHandle; name: string; cancelled?: false } | { cancelled: true }> {
  const win = typeof window !== 'undefined' ? (window as PickerWindow) : null;
  if (!win || typeof win.showSaveFilePicker !== 'function') {
    throw new Error('このブラウザはローカルファイルへの直接保存（File System Access API）に対応していません');
  }
  const projectName = project.metadata?.familyName || project.name || '手書きフォント';
  const version = project.metadata?.version || '1.0';
  const suggestedName = generateSaveFileName(projectName, version, undefined, 'fontproj.json');

  try {
    const handle = await win.showSaveFilePicker({
      suggestedName,
      types: [
        {
          description: 'Font Creator Studio Project (.fontproj.json)',
          accept: { 'application/json': ['.json', '.fontproj.json'] },
        },
      ],
    });
    return { handle, name: handle.name || suggestedName };
  } catch (err) {
    if (isAbortError(err)) {
      return { cancelled: true };
    }
    throw err;
  }
}

export async function pickLocalProjectOpenFile(): Promise<
  | { handle: LocalFileSyncHandle; name: string; rawText: string; cancelled?: false }
  | { cancelled: true }
> {
  const win = typeof window !== 'undefined' ? (window as PickerWindow) : null;
  if (!win || typeof win.showOpenFilePicker !== 'function') {
    throw new Error('このブラウザはローカルファイル連携ピッカーに対応していません');
  }

  try {
    const handles = await win.showOpenFilePicker({
      multiple: false,
      types: [
        {
          description: 'Font Creator Studio Project (.fontproj.json / .json)',
          accept: { 'application/json': ['.json', '.fontproj.json'] },
        },
      ],
    });
    const handle = handles?.[0];
    if (!handle) {
      return { cancelled: true };
    }
    const file = await handle.getFile();
    if (file.size > MAX_PROJECT_JSON_FILE_BYTES) {
      throw new Error('セーブデータファイルが大きすぎます（最大 100MB まで）');
    }
    const rawText = await file.text();
    return {
      handle,
      name: handle.name || file.name || 'project.fontproj.json',
      rawText,
    };
  } catch (err) {
    if (isAbortError(err)) {
      return { cancelled: true };
    }
    throw err;
  }
}

export async function writeProjectToLocalFile(
  handle: LocalFileSyncHandle,
  project: FontProject
): Promise<{ ok: boolean; filename: string; sizeBytes: number; error?: string }> {
  try {
    const permitted = await ensureReadWritePermission(handle);
    if (!permitted) {
      return {
        ok: false,
        filename: handle.name || '',
        sizeBytes: 0,
        error: 'ローカルファイルへの書き込み権限が許可されませんでした',
      };
    }

    const jsonStr = JSON.stringify(project);
    const sizeBytes = new Blob([jsonStr]).size;
    const writable = await handle.createWritable();
    try {
      await writable.write(jsonStr);
      await writable.close();
    } catch (writeErr) {
      if (typeof writable.abort === 'function') {
        try {
          await writable.abort(writeErr);
        } catch {
          // Ignore secondary abort failures and surface original write error
        }
      }
      throw writeErr;
    }

    setLastBackupTimestamp(Date.now());
    return {
      ok: true,
      filename: handle.name || 'project.fontproj.json',
      sizeBytes,
    };
  } catch (err) {
    return {
      ok: false,
      filename: handle.name || '',
      sizeBytes: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
