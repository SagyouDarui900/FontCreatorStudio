import {
  FontWorkerOutgoingMessage,
  FontWorkerProgress,
  FontWorkerRequest,
  FontWorkerResultMap,
  WorkerCancelledError,
} from './fontWorkerTypes';

export type {
  FontWorkerProgress,
  FontWorkerRequest,
  FontWorkerResultMap,
} from './fontWorkerTypes';
export { WorkerCancelledError } from './fontWorkerTypes';

export function isWebWorkerSupported(): boolean {
  return typeof Worker !== 'undefined';
}

let workerRequestCounter = 0;

function nextWorkerRequestId(kind: string): string {
  workerRequestCounter += 1;
  return `${kind}-${Date.now()}-${workerRequestCounter}`;
}

async function instantiateFontWorker(): Promise<Worker> {
  const { default: FontWorker } = await import('./fontWorker?worker');
  return new FontWorker();
}

export interface RunFontWorkerOptions {
  signal?: AbortSignal;
  onProgress?: (progress: FontWorkerProgress) => void;
}

export async function runFontWorkerTask<K extends keyof FontWorkerResultMap>(
  kind: K,
  payload: Extract<FontWorkerRequest, { kind: K }>['payload'],
  options?: RunFontWorkerOptions
): Promise<FontWorkerResultMap[K]> {
  if (options?.signal?.aborted) {
    throw new WorkerCancelledError();
  }

  if (!isWebWorkerSupported()) {
    const { executeFontWorkerTask } = await import('./fontWorkerHandlers');
    const req = { id: nextWorkerRequestId(kind), kind, payload } as FontWorkerRequest;
    const { result } = await executeFontWorkerTask(req, options?.onProgress);
    if (options?.signal?.aborted) {
      throw new WorkerCancelledError();
    }
    return result as FontWorkerResultMap[K];
  }

  const requestId = nextWorkerRequestId(kind);
  const request = { id: requestId, kind, payload } as FontWorkerRequest;
  const worker = await instantiateFontWorker();

  return new Promise<FontWorkerResultMap[K]>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      if (options?.signal) {
        options.signal.removeEventListener('abort', handleAbort);
      }
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      try {
        worker.terminate();
      } catch {
        // Ignore termination failures
      }
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new WorkerCancelledError());
    };

    if (options?.signal) {
      if (options.signal.aborted) {
        handleAbort();
        return;
      }
      options.signal.addEventListener('abort', handleAbort, { once: true });
    }

    worker.onmessage = (event: MessageEvent<FontWorkerOutgoingMessage>) => {
      const msg = event.data;
      if (!msg || msg.id !== requestId) return;

      if (msg.type === 'progress') {
        options?.onProgress?.(msg.progress);
        return;
      }

      if (settled) return;
      settled = true;
      cleanup();

      if (msg.type === 'error') {
        reject(new Error(msg.error));
      } else {
        resolve(msg.result as FontWorkerResultMap[K]);
      }
    };

    worker.onerror = (event: ErrorEvent) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(event.message || 'Web Worker でエラーが発生しました'));
    };

    worker.onmessageerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Web Worker とのデータ通信に失敗しました'));
    };

    try {
      worker.postMessage(request);
    } catch (postErr) {
      if (!settled) {
        settled = true;
        cleanup();
        reject(postErr instanceof Error ? postErr : new Error(String(postErr)));
      }
    }
  });
}
