import type JSZip from 'jszip';

export class UfoImportLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UfoImportLimitError';
  }
}

export interface UncompressedBudget {
  used: number;
  maxTotal: number;
}

const utf8Decoder = new TextDecoder('utf-8', { fatal: false });

interface JSZipStreamHelper {
  on(event: 'data', callback: (chunk: Uint8Array) => void): this;
  on(event: 'error', callback: (err: unknown) => void): this;
  on(event: 'end', callback: () => void): this;
  pause(): this;
  resume(): this;
}

type StreamableJSZipObject = JSZip.JSZipObject & {
  internalStream?: (type: 'uint8array') => JSZipStreamHelper;
  _data?: { uncompressedSize?: number };
};

/**
 * Read a JSZip entry as UTF-8 text while enforcing per-file and cumulative
 * uncompressed byte limits against the actual decompressed stream (not just
 * header metadata, which malicious archives can spoof).
 */
export async function readZipEntryTextWithLimit(
  entry: JSZip.JSZipObject,
  maxSingleFileBytes: number,
  budget: UncompressedBudget,
  label: string
): Promise<string> {
  const streamable = entry as StreamableJSZipObject;
  // Fast-fail if declared header size is already over limit; still enforce real byte counts below.
  const declaredSize = streamable._data?.uncompressedSize;
  if (typeof declaredSize === 'number' && Number.isFinite(declaredSize) && declaredSize > 0) {
    if (declaredSize > maxSingleFileBytes) {
      throw new UfoImportLimitError(
        `UFO内のファイルが大きすぎます (${label}: 上限 ${Math.round(maxSingleFileBytes / 1024 / 1024)}MB)`
      );
    }
    if (budget.used + declaredSize > budget.maxTotal) {
      throw new UfoImportLimitError(
        `UFOの展開合計サイズが上限 (${Math.round(budget.maxTotal / 1024 / 1024)}MB) を超えています`
      );
    }
  }

  if (typeof streamable.internalStream !== 'function') {
    const bytes = await entry.async('uint8array');
    const size = bytes.byteLength;
    budget.used += size;
    if (size > maxSingleFileBytes) {
      throw new UfoImportLimitError(
        `UFO内のファイルが大きすぎます (${label}: 上限 ${Math.round(maxSingleFileBytes / 1024 / 1024)}MB)`
      );
    }
    if (budget.used > budget.maxTotal) {
      throw new UfoImportLimitError(
        `UFOの展開合計サイズが上限 (${Math.round(budget.maxTotal / 1024 / 1024)}MB) を超えています`
      );
    }
    return utf8Decoder.decode(bytes);
  }

  const stream = streamable.internalStream('uint8array');
  const chunks = await new Promise<Uint8Array[]>((resolve, reject) => {
    const collected: Uint8Array[] = [];
    let entryBytes = 0;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      try {
        stream.pause();
      } catch {
        // Ignore pause errors on already-closed streams
      }
      reject(err);
    };

    stream
      .on('data', (chunk: Uint8Array) => {
        if (settled) return;
        const size = chunk.byteLength;
        entryBytes += size;
        budget.used += size;
        if (entryBytes > maxSingleFileBytes) {
          fail(
            new UfoImportLimitError(
              `UFO内のファイルが大きすぎます (${label}: 上限 ${Math.round(maxSingleFileBytes / 1024 / 1024)}MB)`
            )
          );
          return;
        }
        if (budget.used > budget.maxTotal) {
          fail(
            new UfoImportLimitError(
              `UFOの展開合計サイズが上限 (${Math.round(budget.maxTotal / 1024 / 1024)}MB) を超えています`
            )
          );
          return;
        }
        collected.push(chunk);
      })
      .on('error', (err: unknown) => {
        fail(err instanceof Error ? err : new Error(String(err)));
      })
      .on('end', () => {
        if (settled) return;
        settled = true;
        resolve(collected);
      })
      .resume();
  });

  let totalLength = 0;
  for (const c of chunks) totalLength += c.byteLength;
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return utf8Decoder.decode(merged);
}
