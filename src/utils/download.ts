/**
 * Generic browser download helper.
 *
 * Pattern follows the repo's safe-download convention used by
 * `src/utils/font/io.ts` (`shareOrDownloadFont` / `downloadFont`) and
 * `src/components/ErrorBoundary.tsx`: the anchor is appended to the
 * document before `click()` (an unmounted anchor is ignored by some
 * browsers, notably iOS Safari), and the object URL / anchor are
 * released only after a 60,000 ms delay so the browser has time to
 * start the download even for large files.
 */

/** Delay before revoking a Blob URL and removing the anchor (60 s). */
export const DOWNLOAD_URL_REVOKE_DELAY_MS = 60000;

/**
 * Canvas area limit (16,777,216 px = 4096 x 4096), the iOS Safari
 * canvas backing-store limit used as the export guard in
 * `PixelFontStudioModal`. There is no such constant elsewhere in the
 * repo; this is the value given by the verification report.
 */
export const MAX_CANVAS_AREA_PX = 16777216;

/**
 * Download a URL (Blob URL or data URL) as a file.
 * Data URLs are not object URLs, so there is nothing to revoke for them.
 */
export function downloadUrl(url: string, filename: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    try {
      a.remove();
      if (url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    } catch (_) {
      // The anchor may already be gone; revocation is best-effort.
    }
  }, DOWNLOAD_URL_REVOKE_DELAY_MS);
}

/** Download a Blob as a file, via a temporary object URL. */
export function downloadBlob(blob: Blob, filename: string): void {
  let url: string;
  try {
    url = URL.createObjectURL(blob);
  } catch (_err) {
    url = `blob:fallback-${filename}`;
  }
  downloadUrl(url, filename);
}

/** Download text content as a file. */
export function downloadText(text: string, filename: string, mimeType = 'text/plain;charset=utf-8'): void {
  downloadBlob(new Blob([text], { type: mimeType }), filename);
}

/**
 * Halve `scale` (down to 1) until `width * scale` by `height * scale`
 * fits within {@link MAX_CANVAS_AREA_PX}. Returns the largest fitting
 * scale reachable by halving, or 1 when even scale 1 does not fit.
 * `width` / `height` are the unscaled dimensions.
 */
export function reduceScaleToFitCanvasArea(width: number, height: number, scale: number): number {
  let s = Math.max(1, Math.floor(scale));
  while (s > 1 && width * s * height * s > MAX_CANVAS_AREA_PX) {
    s = Math.floor(s / 2);
  }
  return s;
}

/** True when a `width * scale` by `height * scale` canvas fits the area limit. */
export function fitsCanvasArea(width: number, height: number, scale: number): boolean {
  return width * scale * height * scale <= MAX_CANVAS_AREA_PX;
}
