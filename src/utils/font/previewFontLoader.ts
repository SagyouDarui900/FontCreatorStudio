export interface PreviewFontLoadOptions {
  format?: 'opentype' | 'truetype';
  onApplied?: () => void;
}

export interface PreviewFontHandle {
  release: () => void;
  loadFromBlobUrl: (
    blobUrl: string,
    fontFamilyName: string,
    isCancelled: () => boolean,
    options?: PreviewFontLoadOptions
  ) => Promise<boolean>;
}

function safeRevokeBlobUrl(url: string | null | undefined): void {
  if (!url) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    // ignore URL revocation failures in restricted environments
  }
}

/**
 * Shared dynamic preview font lifecycle controller.
 * Keeps the previous font active until the replacement finishes loading,
 * handles both FontFace and <style> @font-face fallbacks, checks cancellation
 * after async boundaries, and guarantees Blob URL revocation on error/cancel.
 */
export function createPreviewFontHandle(styleElementId: string): PreviewFontHandle {
  let activeFontFace: FontFace | null = null;
  let activeBlobUrl: string | null = null;

  const release = (): void => {
    if (activeFontFace && typeof document !== 'undefined' && document.fonts) {
      try {
        document.fonts.delete(activeFontFace);
      } catch {
        // ignore delete failures
      }
      activeFontFace = null;
    }
    if (typeof document !== 'undefined') {
      document.getElementById(styleElementId)?.remove();
    }
    if (activeBlobUrl) {
      safeRevokeBlobUrl(activeBlobUrl);
      activeBlobUrl = null;
    }
  };

  const loadFromBlobUrl = (
    blobUrl: string,
    fontFamilyName: string,
    isCancelled: () => boolean,
    options?: PreviewFontLoadOptions
  ): Promise<boolean> => {
    const safeFamily =
      fontFamilyName.replace(/['"\\<>;{}\r\n]/g, '').trim() || 'PreviewFont';
    const cssFormat = options?.format === 'truetype' ? 'truetype' : 'opentype';

    try {
      if (isCancelled()) {
        if (blobUrl !== activeBlobUrl) safeRevokeBlobUrl(blobUrl);
        return Promise.resolve(false);
      }

      if (typeof FontFace !== 'undefined') {
        const ff = new FontFace(safeFamily, `url('${blobUrl}')`);
        return ff
          .load()
          .then((loaded) => {
            if (isCancelled()) {
              if (blobUrl !== activeBlobUrl) safeRevokeBlobUrl(blobUrl);
              return false;
            }
            release();
            if (typeof document !== 'undefined' && document.fonts) {
              document.fonts.add(loaded);
            }
            activeFontFace = loaded;
            activeBlobUrl = blobUrl;
            options?.onApplied?.();
            return true;
          })
          .catch((err) => {
            if (blobUrl !== activeBlobUrl) {
              safeRevokeBlobUrl(blobUrl);
            }
            throw err;
          });
      }

      release();
      activeBlobUrl = blobUrl;
      if (typeof document !== 'undefined') {
        let styleTag = document.getElementById(styleElementId) as HTMLStyleElement | null;
        if (!styleTag) {
          styleTag = document.createElement('style');
          styleTag.id = styleElementId;
          document.head.appendChild(styleTag);
        }
        styleTag.textContent = `
          @font-face {
            font-family: '${safeFamily}';
            src: url('${blobUrl}') format('${cssFormat}');
            font-weight: normal;
            font-style: normal;
          }
        `;
      }
      options?.onApplied?.();
      return Promise.resolve(true);
    } catch (err) {
      if (blobUrl !== activeBlobUrl) {
        safeRevokeBlobUrl(blobUrl);
      }
      return Promise.reject(err);
    }
  };

  return { release, loadFromBlobUrl };
}
