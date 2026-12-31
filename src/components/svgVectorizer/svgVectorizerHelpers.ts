/** Maximum SVG text size accepted for parsing (1 MB). */
export const SVG_TEXT_MAX_BYTES = 1024 * 1024;
/** Maximum uploaded raster image size for vectorization (20 MB). */
export const VECTOR_IMAGE_MAX_BYTES = 20 * 1024 * 1024;

/**
 * Decodes an SVG file buffer, following the encoding declared in the XML
 * declaration when it is not UTF-8. Returns a warning when the declared
 * encoding cannot be used and UTF-8 fallback decoding is applied.
 */
export function decodeSvgFile(buffer: ArrayBuffer): { text: string; warning: string | null } {
  const head = new TextDecoder('utf-8').decode(new Uint8Array(buffer).slice(0, 2048));
  const match = head.match(/<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/i);
  const encoding = match?.[1]?.trim();
  if (encoding && !/^utf-?8$/i.test(encoding)) {
    try {
      return { text: new TextDecoder(encoding).decode(buffer), warning: null };
    } catch {
      return {
        text: new TextDecoder('utf-8').decode(buffer),
        warning: `XML宣言の encoding "${encoding}" でデコードできなかったため、UTF-8 として読み込みました。文字化けする場合は UTF-8 で保存し直してください。`,
      };
    }
  }
  return { text: new TextDecoder('utf-8').decode(buffer), warning: null };
}
