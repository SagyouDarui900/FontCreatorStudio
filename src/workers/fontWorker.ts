import { executeFontWorkerTask } from './fontWorkerHandlers';
import { FontWorkerOutgoingMessage, FontWorkerRequest } from './fontWorkerTypes';

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<FontWorkerRequest>) => void) | null;
  postMessage: (message: FontWorkerOutgoingMessage, transfer?: Transferable[]) => void;
};

workerScope.onmessage = async (event: MessageEvent<FontWorkerRequest>) => {
  const request = event.data;
  if (!request || typeof request.id !== 'string') return;

  try {
    const { result, transferables } = await executeFontWorkerTask(request, (progress) => {
      workerScope.postMessage({
        id: request.id,
        type: 'progress',
        progress,
      });
    });

    workerScope.postMessage(
      {
        id: request.id,
        type: 'result',
        result,
      },
      transferables
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err ?? 'Unknown worker error');
    workerScope.postMessage({
      id: request.id,
      type: 'error',
      error: message,
    });
  }
};
