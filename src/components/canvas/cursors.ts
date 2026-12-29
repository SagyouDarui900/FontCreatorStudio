import { PathContour } from '../../types';
import { contoursToSvgPath } from '../../utils/path/svg';

// High-contrast dual-ring + center dot precision reticle SVG cursor (32x32, hotspot 16 16)
// Provides 100% visibility against white canvas, dark glyphs, and grid lines
export const HIGH_CONTRAST_RETICLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
  <circle cx="16" cy="16" r="7.5" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-opacity="0.95"/>
  <circle cx="16" cy="16" r="7.5" fill="none" stroke="#047857" stroke-width="1.6"/>
  <line x1="16" y1="1" x2="16" y2="6.5" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>
  <line x1="16" y1="25.5" x2="16" y2="31" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>
  <line x1="1" y1="16" x2="6.5" y2="16" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>
  <line x1="25.5" y1="16" x2="31" y2="16" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>
  <line x1="16" y1="1.5" x2="16" y2="6.5" stroke="#047857" stroke-width="1.5" stroke-linecap="round"/>
  <line x1="16" y1="25.5" x2="16" y2="30.5" stroke="#047857" stroke-width="1.5" stroke-linecap="round"/>
  <line x1="1.5" y1="16" x2="6.5" y2="16" stroke="#047857" stroke-width="1.5" stroke-linecap="round"/>
  <line x1="25.5" y1="16" x2="30.5" y2="16" stroke="#047857" stroke-width="1.5" stroke-linecap="round"/>
  <circle cx="16" cy="16" r="2.8" fill="#ffffff"/>
  <circle cx="16" cy="16" r="1.5" fill="#047857"/>
</svg>`;

export const HIGH_CONTRAST_NODE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">
  <path d="M4 2 L4 18 L8 14 L12 22 L14.5 21 L10.5 13 L16 13 Z" fill="#0f172a" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>
  <circle cx="18" cy="18" r="4.5" fill="none" stroke="#ffffff" stroke-width="2.5"/>
  <circle cx="18" cy="18" r="4.5" fill="none" stroke="#059669" stroke-width="1.4"/>
  <circle cx="18" cy="18" r="1.8" fill="#10b981"/>
</svg>`;

export const HIGH_CONTRAST_BUCKET_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">
  <path d="M5 17 L13 9 L21 17 L13 25 Z" fill="#0f172a" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M10 12 L10 6 C10 4 14 4 14 6 L14 9" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M10 12 L10 6 C10 4 14 4 14 6 L14 9" fill="none" stroke="#047857" stroke-width="1.4" stroke-linecap="round"/>
  <circle cx="4" cy="23" r="3" fill="#10b981" stroke="#ffffff" stroke-width="1.5"/>
</svg>`;

// High-contrast outlined hand cursors (28x28, hotspot 14 14)
// Double-layer outer white halo + dark slate border guarantees crisp visibility
// against both pure white/light canvases and dark themes or solid black glyphs.
export const HIGH_CONTRAST_GRAB_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">
  <path d="M8.5 16.5 L5.4 13.1 C4.4 12.1 5.6 10.4 6.9 11.2 L9.5 13.3 L9.5 7.4 C9.5 5.8 12.2 5.8 12.2 7.4 L12.2 12.1 L12.5 5.8 C12.5 4.2 15.3 4.2 15.3 5.8 L15.3 11.9 L15.7 7.1 C15.7 5.5 18.4 5.5 18.4 7.1 L18.4 12.6 L18.9 9.7 C18.9 8.2 21.6 8.3 21.6 9.9 L21.6 17.5 C21.6 21.2 19 23.8 15.4 23.8 L12.1 23.8 C9.4 23.8 7.5 21.8 7.5 19.2 C7.5 18.2 7.8 17.2 8.5 16.5 Z" fill="none" stroke="#ffffff" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"/>
  <path d="M8.5 16.5 L5.4 13.1 C4.4 12.1 5.6 10.4 6.9 11.2 L9.5 13.3 L9.5 7.4 C9.5 5.8 12.2 5.8 12.2 7.4 L12.2 12.1 L12.5 5.8 C12.5 4.2 15.3 4.2 15.3 5.8 L15.3 11.9 L15.7 7.1 C15.7 5.5 18.4 5.5 18.4 7.1 L18.4 12.6 L18.9 9.7 C18.9 8.2 21.6 8.3 21.6 9.9 L21.6 17.5 C21.6 21.2 19 23.8 15.4 23.8 L12.1 23.8 C9.4 23.8 7.5 21.8 7.5 19.2 C7.5 18.2 7.8 17.2 8.5 16.5 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
  <line x1="12.2" y1="12" x2="12.2" y2="14.2" stroke="#0f172a" stroke-width="1.3" stroke-linecap="round"/>
  <line x1="15.3" y1="11.8" x2="15.3" y2="14.2" stroke="#0f172a" stroke-width="1.3" stroke-linecap="round"/>
  <line x1="18.4" y1="12.5" x2="18.4" y2="14.6" stroke="#0f172a" stroke-width="1.3" stroke-linecap="round"/>
</svg>`;

export const HIGH_CONTRAST_GRABBING_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">
  <path d="M6.5 15.2 C6.5 13 8.1 11.9 9.6 12.4 C9.8 10.7 11.2 9.9 12.6 10.6 C13.2 9.2 14.8 9 15.8 10.2 C16.7 9.5 18.2 9.9 18.7 11.3 C20.1 11 21.5 12 21.5 13.8 L21.5 18.2 C21.5 21.5 19.1 23.8 15.6 23.8 L11.8 23.8 C8.8 23.8 6.5 21.6 6.5 18.7 Z" fill="none" stroke="#ffffff" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round"/>
  <path d="M6.5 15.2 C6.5 13 8.1 11.9 9.6 12.4 C9.8 10.7 11.2 9.9 12.6 10.6 C13.2 9.2 14.8 9 15.8 10.2 C16.7 9.5 18.2 9.9 18.7 11.3 C20.1 11 21.5 12 21.5 13.8 L21.5 18.2 C21.5 21.5 19.1 23.8 15.6 23.8 L11.8 23.8 C8.8 23.8 6.5 21.6 6.5 18.7 Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
  <path d="M9.6 12.4 L9.6 15.8 M12.6 10.6 L12.6 15.2 M15.8 10.2 L15.8 15 M18.7 11.3 L18.7 15.4" fill="none" stroke="#0f172a" stroke-width="1.4" stroke-linecap="round"/>
</svg>`;

export const HIGH_CONTRAST_GRAB_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(HIGH_CONTRAST_GRAB_SVG)}") 14 14, grab`;
export const HIGH_CONTRAST_GRABBING_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(HIGH_CONTRAST_GRABBING_SVG)}") 14 14, grabbing`;
export const HIGH_CONTRAST_PEN_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(HIGH_CONTRAST_RETICLE_SVG)}") 16 16, crosshair`;
export const HIGH_CONTRAST_NODE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(HIGH_CONTRAST_NODE_SVG)}") 4 2, default`;
export const HIGH_CONTRAST_ANCHOR_ERASER_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(HIGH_CONTRAST_RETICLE_SVG)}") 16 16, crosshair`;
export const HIGH_CONTRAST_ERASER_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(HIGH_CONTRAST_RETICLE_SVG)}") 16 16, crosshair`;
export const HIGH_CONTRAST_FILL_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(HIGH_CONTRAST_BUCKET_SVG)}") 4 23, crosshair`;
export const HIGH_CONTRAST_CROSSHAIR_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(HIGH_CONTRAST_RETICLE_SVG)}") 16 16, crosshair`;

export const CONTOUR_SVG_CACHE_MAX_ENTRIES = 500;

export const contourSvgCache = new Map<string, string>();

// contoursToSvgPath rounds every coordinate to 2 decimal places, so the
// key uses the same rounding: values differing by less than 0.01 would
// otherwise create separate entries for an identical path.
const fmtCoord = (v: number | undefined | null): string => {
  if (v === undefined || v === null || !Number.isFinite(v)) return '';
  return String(Number(v.toFixed(2)));
};

export const getCachedContourSvgPath = (c: PathContour): string => {
  // The key must cover every value that shapes the SVG path output
  // (contoursToSvgPath uses each node's x/y, handleIn and handleOut, plus
  // closed). The previous key only used the first node's x and the last
  // node's y, so editing any other coordinate or handle returned a stale
  // cached path for hit testing.
  const key = [
    c.id,
    c.closed ? '1' : '0',
    (c.nodes ?? [])
      .map(
        (n) =>
          `${fmtCoord(n.x)},${fmtCoord(n.y)},${fmtCoord(n.handleIn?.x)},${fmtCoord(n.handleIn?.y)},${fmtCoord(n.handleOut?.x)},${fmtCoord(n.handleOut?.y)}`
      )
      .join(';'),
  ].join('|');
  const cached = contourSvgCache.get(key);
  if (cached !== undefined) return cached;
  const path = contoursToSvgPath([c]);
  // Map keeps insertion order: evict the oldest entries first so the
  // cache stays bounded.
  while (contourSvgCache.size >= CONTOUR_SVG_CACHE_MAX_ENTRIES) {
    const oldest = contourSvgCache.keys().next();
    if (oldest.done) break;
    contourSvgCache.delete(oldest.value);
  }
  contourSvgCache.set(key, path);
  return path;
};
